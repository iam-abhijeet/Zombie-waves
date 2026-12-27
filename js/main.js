// renderer, loop, menus, lobby, networking glue
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { shared, settings, save, DEFAULT_KEYS, DEFAULT_PAD, initAudio, setVolume, clamp } from './core.js';
import { CHARS, PERKS, GUNS, gunStats } from './data.js';
import { setEnv } from './models.js';
import { scene, map, MAPS, loadMap, rayWalls, updateLamps } from './world.js';
import { music, dangerOf } from './music.js';
import { unlockVoice, stopVoice } from './voice.js';
import * as game from './game.js';
import * as view from './present.js';
import * as net from './net.js';
import { input, isTouch, initInput, clearInput, pollPad, lock, setEditing, applyLayout, startRebind, rebinding } from './input.js';
import { initUi, curtain, pop, gain, drift } from './ui.js';

const $ = s => document.querySelector(s);
const show = (id,on=true) => $(id).classList.toggle('hidden', !on);
const esc = t => String(t).replace(/[&<>"']/g, c=>`&#${c.charCodeAt(0)};`);
addEventListener('error', e => { $('#err').textContent = 'Error: '+e.message; show('#err'); });
document.body.classList.toggle('touch', isTouch);

const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance'});
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.25;
// small procedural night environment so metal and glass have something to reflect
{
  const env = new THREE.Scene(), wall = (c,i,x,y,z,w,h) => { const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h), new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(i), side:THREE.DoubleSide})); m.position.set(x,y,z); m.lookAt(0,0,0); env.add(m); };
  env.add(new THREE.Mesh(new THREE.SphereGeometry(20,24,16), new THREE.MeshBasicMaterial({color:0x1b2430, side:THREE.BackSide})));
  wall(0xbfd4ff,5,-6,10,3,7,4); wall(0xffb066,5,9,3,-5,2,5); wall(0xffc88a,3,-9,2,-7,2,4); wall(0x5a4a38,1,0,-9,0,24,24); wall(0x9fb8dd,2,3,6,11,8,2);
  const pm = new THREE.PMREMGenerator(renderer); shared.env = pm.fromScene(env,.03).texture; pm.dispose(); setEnv(shared.env);
}
const camera = new THREE.PerspectiveCamera(settings.fov, 1, .02, 140);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256,256), .28, .35, .9);
composer.addPass(bloom); composer.addPass(new OutputPass());

let autoNote = '';
function applyQuality() {
  const q = settings.quality, pr = Math.min(devicePixelRatio, q==='high'?(isTouch?1.5:1.75):q==='medium'?1.25:1);
  renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false);
  composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight);
  bloom.enabled = q==='high';
  renderer.shadowMap.enabled = q!=='low';
  const size = q==='high'?2048:1024, moon = map?.moon;
  if (moon) { moon.castShadow = q!=='low'; if (moon.shadow.mapSize.x!==size) { moon.shadow.mapSize.set(size,size); moon.shadow.map?.dispose(); moon.shadow.map=null; } }
  scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m=>m.needsUpdate=true); });
  camera.aspect = innerWidth/innerHeight; camera.updateProjectionMatrix();
  $('#qnote').textContent = autoNote; document.body.dataset.q = q; if (mode==='menu'||mode==='lobby') { if (hero) hero.position.x = heroX(); }
}
addEventListener('resize', applyQuality);

/* ---------- session state ---------- */
let mode = 'menu';            // menu | lobby | play | over
let role = 'solo';            // solo | host | client
let session = null, lobby = null, myId = 'me', menuOpen = false, S = null, sendT = 0, snapT = 0, lastTp = 0, netEvents = [];
const token = sessionStorage.zw_token || (sessionStorage.zw_token = Array.from(crypto.getRandomValues(new Uint8Array(4)), v=>v.toString(16).padStart(2,'0')).join(''));
const me = () => S?.players.find(p=>p.id===myId);
const playing = includeMenu => mode==='play' && (includeMenu || !menuOpen);
const myName = () => (settings.name || CHARS[settings.char].name).slice(0,12);

/* ---------- menu preview ---------- */
let hero = null, heroT = 0; const heroX = () => map.start.x + 1.42*Math.min(1.25, innerWidth/innerHeight/1.778); const heroLight = new THREE.PointLight(0xffe0bd, 7, 7, 1.6);
function preview() {
  if (hero) scene.remove(hero);
  const s = map.start;
  hero = view.makeChar(settings.char); hero.position.set(heroX(), 0, s.z-3.6); hero.rotation.y=-.25; heroT=0; scene.add(hero);
  const [,,,al,fl,ar,fr] = hero.userData.bones; al.rotation.z=-.06; ar.rotation.z=.06; fl.rotation.x=fr.rotation.x=-.18;
  heroLight.position.set(s.x+1.5, 2.3, s.z-2.2); scene.add(heroLight); heroLight.visible = true;
}
// idle breathing, a turn-in when a character is picked, and a slow pointer drift
function animateMenu(dt) {
  const p = drift(dt); heroT += dt; if (!hero) return;
  camera.position.set(map.start.x+p.sx*.22, 1.45-p.sy*.1, map.start.z-1); camera.rotation.set(-.08-p.sy*.02, -p.sx*.05, 0);
  const b = hero.userData.bones, w = Math.sin(heroT*1.7), slow = Math.sin(heroT*.6);
  hero.rotation.y = -.25 + slow*.05 - .9*Math.exp(-heroT*6);
  b[1].rotation.x = w*.012; b[2].rotation.y = slow*.14; b[3].rotation.z = -.06-w*.012; b[5].rotation.z = .06+w*.012;
}
function menuCamera() { camera.position.set(map.start.x,1.45,map.start.z-1); camera.rotation.set(-.08,0,0); camera.fov=62; camera.updateProjectionMatrix(); }
function changeMap(id) { if (!map || map.id!==id) { loadMap(id); applyQuality(); curtain(); } if (mode==='menu'||mode==='lobby') { preview(); menuCamera(); } }

function screen(name) {
  mode = name; menuOpen = false;
  for (const s of ['menu','lobby','pause','settings','over']) show('#'+s, s===name);
  show('#hud', name==='play'); show('#touch', name==='play' && isTouch);
}
function toMenu(msg='') {
  session?.close(); session=null; lobby=null; role='solo'; S=null; view.reset(); stopVoice(); screen('menu'); document.exitPointerLock?.(); changeMap(settings.map); $('#netmsg').textContent=msg;
}

/* ---------- cards ---------- */
function cards(el, items, selected, pickFn) {
  items.forEach(([id,html],i) => {
    let b = el.children[i]; if (!b) { b=document.createElement('button'); el.appendChild(b); }
    if (b.dataset.h!==html) { b.innerHTML=html; b.dataset.h=html; }
    b.classList.toggle('sel', id===selected); b.setAttribute('aria-pressed', id===selected); b.onclick=()=>pickFn(id);
  });
}
const charItems = () => Object.entries(CHARS).map(([id,c])=>[id, `<img src="img/${id}.jpg" alt=""><b>${c.name}</b><span>${c.role}</span>`]);
const bar = (name,v,txt) => `<div><span>${name}</span><i><u style="transform:scaleX(${v})"></u></i><em>${txt}</em></div>`;
function drawStats() {
  const c = CHARS[settings.char], v = [c.hp/160, c.speed/1.2, c.revive/1.8], t = [c.hp, Math.round(c.speed*100), c.revive+'×'], el = $('#cstats');
  if (!el.firstChild) el.innerHTML = ['Health','Speed','Revive'].map(n=>bar(n,0,'')).join('');
  [...el.children].forEach((d,i)=>{ d.querySelector('u').style.transform=`scaleX(${v[i]})`; d.querySelector('em').textContent=t[i]; });
}
function drawMenu() {
  drawStats();
  cards($('#chars'), charItems(), settings.char, id=>{ settings.char=id; if (settings.botChar===id) settings.botChar=Object.keys(CHARS).find(k=>k!==id); save(); drawMenu(); preview(); });
  cards($('#maps'), Object.entries(MAPS).map(([id,m])=>[id, `<img src="img/${id}.jpg" alt=""><b>${m.name}</b><span>${m.level}</span>`]), settings.map, id=>{ settings.map=id; save(); drawMenu(); changeMap(id); });
  $('#botChar').innerHTML = Object.entries(CHARS).filter(([id])=>id!==settings.char).map(([id,c])=>`<option value="${id}">${c.name}</option>`).join('');
  $('#botChar').value = settings.botChar; $('#botToggle').checked = settings.bot;
}
$('#botToggle').onchange = e => { settings.bot=e.target.checked; save(); };
$('#botChar').onchange = e => { settings.botChar=e.target.value; save(); };
$('#pname').value = settings.name; $('#pname').oninput = e => { settings.name=e.target.value.trim(); save(); };

/* ---------- starting a match ---------- */
function enter() {
  view.reset(); stopVoice(); clearInput(); netEvents=[]; lastTp=0;
  if (hero) { scene.remove(hero); hero=null; } heroLight.visible=false;
  input.yaw=0; input.pitch=0; screen('play'); lock(canvas);
}
function startHostMatch(mapId) {
  changeMap(mapId); game.newMatch(); view.warmup(); S = game.S; enter();
}
function startSolo() {
  initAudio(); unlockVoice(); role='solo'; myId='me'; startHostMatch(settings.map);
  game.addPlayer({id:'me', name:myName(), char:settings.char});
  if (settings.bot) game.addPlayer({id:'bot', name:CHARS[settings.botChar].name+' (bot)', char:settings.botChar, bot:true});
}

/* ---------- host ---------- */
async function hostRoom() {
  initAudio(); unlockVoice(); $('#netmsg').textContent='Creating room…'; $('#hostBtn').disabled=true;
  try {
    session = await net.host({message:onClientMessage, close:onClientGone});
    role='host'; myId='host';
    lobby = {map:settings.map, players:[{id:'host', name:myName(), char:settings.char, ready:true}]};
    screen('lobby'); drawLobby(); $('#netmsg').textContent='';
  } catch (e) { $('#netmsg').textContent=e.message; }
  $('#hostBtn').disabled=false;
}
const lobbyMsg = () => ({t:'lobby', lobby, room:session.room});
function pushLobby() { session.broadcast(lobbyMsg()); if (mode==='lobby') drawLobby(); }
const clean = (v,d) => typeof v==='string' && v.trim() ? v.trim().slice(0,12) : d;
function onClientMessage(c, d) {
  if (!d || typeof d!=='object') return;
  if (d.t==='hello') {
    const id = 'p-'+String(d.token).slice(0,8), char = CHARS[d.char]?d.char:'aarav', name = clean(d.name, CHARS[char].name);
    for (const other of session.conns) if (other!==c && other.pid===id) { other.pid=null; other.close(); }
    c.pid = id;
    const inMatch = mode==='play'||mode==='over';
    const known = lobby.players.find(p=>p.id===id);
    if (!known && lobby.players.length>=4) { session.send(c,{t:'full'}); c.pid=null; return; }
    if (!known) lobby.players.push({id, name, char, ready:false}); else Object.assign(known,{name, gone:false});
    session.send(c,{t:'welcome', id});
    if (inMatch) {
      const p = S.players.find(p=>p.id===id);
      if (p) game.rejoin(p); else game.addPlayer({id, name, char, remote:true});
      session.send(c,{t:'start', map:map.id});
    }
    pushLobby(); return;
  }
  const lp = lobby?.players.find(p=>p.id===c.pid); if (!lp) return;
  if (d.t==='set') { if (CHARS[d.char]) lp.char=d.char; lp.ready=!!d.ready; pushLobby(); }
  if (d.t==='in') {
    const p = S?.players.find(p=>p.id===c.pid); if (!p || p.out) return;
    const i = d.i||{}, num = v => Number.isFinite(v)?v:0;
    Object.assign(p.input, {yaw:num(i.yaw), pitch:clamp(num(i.pitch),-1.4,1.4), mx:num(i.mx), my:num(i.my), held:i.held||{}});
    Object.assign(p.input.pressed, i.pressed||{});
    p.yaw=p.input.yaw; p.pitch=p.input.pitch;
    // the client moves its own player; ignore stale positions from before a respawn
    if (d.tp===p.tp && !p.down) { p.x=num(i.x); p.z=num(i.z); p.y=clamp(num(i.y),0,14); p.moving=!!i.moving; p.sprinting=!!i.sprinting; }
  }
}
function onClientGone(c) {
  if (!c.pid || !lobby) return;
  const lp = lobby.players.find(p=>p.id===c.pid);
  if (mode==='play') { const p=S.players.find(p=>p.id===c.pid); if (p) game.removeFromRound(p); if (lp) lp.gone=true; view.handle({k:'banner', t:`${lp?.name} disconnected, can rejoin with the code`, s:3}, me(), input); }
  else lobby.players = lobby.players.filter(p=>p.id!==c.pid);
  pushLobby();
}
function hostStart() {
  lobby.players = lobby.players.filter(p=>!p.gone);
  if (lobby.players.some(p=>!p.ready)) return;
  startHostMatch(lobby.map);
  for (const p of lobby.players) game.addPlayer({id:p.id, name:p.name, char:p.char, remote:p.id!=='host'});
  session.broadcast({t:'start', map:lobby.map});
}

/* ---------- client ---------- */
async function joinRoom() {
  initAudio(); unlockVoice();
  const code = $('#code').value.trim().toUpperCase(); if (code.length!==5) { $('#netmsg').textContent='Enter the 5-letter code'; return; }
  $('#netmsg').textContent='Connecting…'; $('#joinBtn').disabled=true;
  try {
    session = await net.join(code, {message:onHostMessage, close:()=>toMenu('Lost connection to the host. Press Join with the same code to rejoin.')});
    role='client'; session.send({t:'hello', token, name:myName(), char:settings.char});
  } catch (e) { $('#netmsg').textContent=e.message; }
  $('#joinBtn').disabled=false;
}
function onHostMessage(d) {
  if (d.t==='full') return toMenu('Room is full (4/4)');
  if (d.t==='welcome') myId=d.id;
  if (d.t==='lobby') { lobby=d.lobby; if (mode==='menu'||mode==='lobby') { if (mode==='menu') { screen('lobby'); $('#netmsg').textContent=''; } changeMap(lobby.map); drawLobby(); } }
  if (d.t==='start') { changeMap(d.map); view.warmup(); S=null; enter(); }
  if (d.t==='snap') {
    const s = d.s, prev = me(), mine = s.players.find(p=>p.id===myId);
    if (mine && prev && mine.tp===lastTp) Object.assign(mine, {x:prev.x, z:prev.z, y:prev.y, vy:prev.vy, moving:prev.moving, sprinting:prev.sprinting, stamina:prev.stamina, sprintBlock:prev.sprintBlock, gy:prev.gy, grounded:prev.grounded, vault:prev.vault});
    if (mine) { if (mine.down && prev) Object.assign(mine,{x:prev.x,z:prev.z,y:prev.gy||0}); lastTp=mine.tp; mine.vy ||= 0; }
    S = s; netEvents.push(...d.e);
    if (mode==='over' && !s.over) enter();
  }
}

/* ---------- lobby ui ---------- */
function drawLobby() {
  if (!lobby) return;
  $('#roomcode').textContent = session.room;
  $('#plist').innerHTML = lobby.players.map(p=>`<li class="${p.ready?'ok':''}"><img src="img/${p.char}.jpg" alt=""><span><b>${esc(p.name)}</b> ${CHARS[p.char].name}${p.id==='host'?' · host':''}</span><em>${p.ready?'Ready':'Waiting'}</em></li>`).join('');
  const mine = lobby.players.find(p=>p.id===myId);
  cards($('#lchars'), charItems(), mine?.char, id=>{ settings.char=id; save(); if (role==='host') { mine.char=id; pushLobby(); } else session.send({t:'set', char:id, ready:mine?.ready}); preview(); });
  $('#lmap').textContent = 'Map: '+MAPS[lobby.map].name+(role==='host'?' (chosen in the main menu)':'');
  show('#ready', role==='client'); $('#ready').textContent = mine?.ready?'Ready ✓ (tap to cancel)':'Ready';
  show('#go', role==='host'); $('#go').disabled = lobby.players.some(p=>!p.ready);
}
$('#hostBtn').onclick = hostRoom; $('#joinBtn').onclick = joinRoom;
$('#ready').onclick = () => { const mine=lobby.players.find(p=>p.id===myId); session.send({t:'set', char:mine.char, ready:!mine.ready}); };
$('#go').onclick = hostStart; $('#leave').onclick = () => toMenu();
$('#share').onclick = async () => {
  const url = `${location.origin}${location.pathname}?room=${session.room}`;
  try { await navigator.clipboard.writeText(url); $('#share').textContent='Copied ✓'; } catch { prompt('Send this link', url); }
};

/* ---------- pause / over ---------- */
function setPause(on) {
  if (mode!=='play') return;
  menuOpen = on; clearInput(); show('#pause',on); show('#settings',false);
  $('#pnote').textContent = role==='solo' ? '' : 'The online match keeps running';
  if (on) document.exitPointerLock?.(); else lock(canvas);
}
function showOver() {
  screen('over'); document.exitPointerLock?.(); clearInput();
  const r = S.result || {round:S.round, players:[]};
  $('#result').innerHTML = `<p class="big"><b>${r.round}</b> ${r.round===1?'round':'rounds'}</p><table class="scoreboard"><tr><th>Player</th><th>Kills</th><th>Points</th></tr>${r.players.map(p=>`<tr><td>${esc(p.name)}</td><td>${p.kills}</td><td>${p.points}</td></tr>`).join('')}</table>`;
  show('#restart', role!=='client');
}
$('#start').onclick = startSolo;
$('#restart').onclick = () => { if (role==='host') { lobby.players.forEach(p=>p.ready=true); hostStart(); } else startSolo(); };
$('#resume').onclick = () => setPause(false); $('#pausebtn').onclick = () => setPause(true);
$('#quit').onclick = $('#overMenu').onclick = () => toMenu();

/* ---------- settings ---------- */
function drawKeys() {
  for (const [box,defs,kind,label] of [['#keys',DEFAULT_KEYS,'key',v=>String(v).replace(/^Key|^Digit/,'').replace(/^(Shift|Control|Alt)(Left|Right)$/,(_,k,d)=>d[0]+' '+k)], ['#padkeys',DEFAULT_PAD,'pad',v=>'btn '+v]]) {
    $(box).innerHTML='';
    for (const a of Object.keys(defs)) {
      const r = rebinding(), b=document.createElement('button');
      const nice = a==='ads' ? 'aim' : a.replace(/([A-Z0-9])/g,' $1').toLowerCase(), wait = r?.kind===kind&&r.action===a;
      b.classList.toggle('wait', wait); b.innerHTML = `<span>${nice[0].toUpperCase()+nice.slice(1)}</span><kbd>${wait ? 'press…' : esc(String(label(settings[kind==='key'?'keys':'pad'][a])))}</kbd>`;
      b.onclick = () => { startRebind(kind,a,drawKeys); drawKeys(); }; $(box).appendChild(b);
    }
  }
}
document.querySelectorAll('[data-open="settings"]').forEach(b => b.onclick = () => { drawKeys(); show('#settings'); });
$('#closeSettings').onclick = () => show('#settings',false);
document.querySelectorAll('[data-s]').forEach(el => {
  const k=el.dataset.s;
  if (el.type==='checkbox') el.checked=settings[k]; else el.value=settings[k];
  el.oninput = () => {
    settings[k] = el.type==='checkbox'?el.checked : el.type==='range'?+el.value : el.value; save();
    if (k==='vol') setVolume(settings.vol);
    if (k==='quality') { autoNote=''; applyQuality(); }
    if (k==='showFps') show('#fps', settings.showFps);
  };
});
$('#editLayout').onclick = () => { setEditing(true); show('#settings',false); show('#touch'); };
const doneEdit = () => { save(); setEditing(false); show('#touch', mode==='play'&&isTouch); show('#settings'); };
$('#tdone').onclick = doneEdit;
$('#treset').onclick = () => { settings.layout={}; settings.tsize=1; settings.topac=.6; applyLayout(); save(); };
$('#tsize').oninput = e => { settings.tsize=+e.target.value; applyLayout(); };
$('#topac').oninput = e => { settings.topac=+e.target.value; applyLayout(); };

/* ---------- HUD ---------- */
let last={};
const els={}, el = id => els[id] ||= $(id);
const set = (id,v) => { if (last[id]===v) return false; const had = last[id]!==undefined; last[id]=v; el(id).innerHTML=v; return had; };
const css = (id,k,v) => { const key=id+k; if (last[key]!==v) { last[key]=v; el(id).style.setProperty(k,v); } };
const flag = (id,c,on) => { const key=id+'.'+c; if (last[key]!==on) { last[key]=on; el(id).classList.toggle(c,on); } };
function drawHud() {
  const p = me(); if (!p) return;
  const g = p.guns[p.cur], h = view.hud;
  if (set('#round', ''+S.round)) pop(el('#round'),1.6);
  set('#left', (S.left ?? S.toSpawn+S.zombies.filter(z=>!z.dead).length)+' zombies');
  const before = +last['#points']; if (set('#points', ''+p.points)) { if (p.points>before) gain(el('#gains'), p.points-before); pop(el('#points'),1.12); }
  set('#slots', p.guns.map((w,i)=>`<div class="${i===p.cur?'on':''}"><kbd>${i+1}</kbd><span>${gunStats(w).name}</span>${i===p.cur?'':`<em>${w.mag}/${w.res}</em>`}</div>`).join(''));
  set('#wname', p.reloadT>0?'Reloading…':g.mag===0&&g.res===0?'No ammo':''); if (set('#ammo', `${g.mag}<small>/${g.res}</small>`)) pop(el('#ammo'),1.05);
  flag('#gunbox','low', g.mag<=gunStats(g).mag*.25);
  set('#nades', '<i></i>'.repeat(p.nades)+(p.nades?'':'No')+' <span>grenade'+(p.nades===1?'':'s')+'</span>');
  set('#perks', Object.keys(p.perks).map(k=>`<span style="background:${PERKS[k].color}" title="${PERKS[k].name}">${PERKS[k].icon}</span>`).join(''));
  set('#prompt', p.prompt ? `<span>${p.prompt.replace('[F]', `<kbd>${isTouch?'USE':input.source==='pad'?'△/Y':'F'}</kbd>`).replace('[JUMP]', `<kbd>${isTouch?'JUMP':input.source==='pad'?'✕/A':'Space'}</kbd>`)}</span>` : '');
  set('#down', p.out ? 'You are out. Back next round.' : p.down ? `DOWN — bleed out ${Math.ceil(p.bleed)}s${p.rev>0?` · revive ${Math.min(100,p.rev*100|0)}%`:''}` : '');
  set('#team', S.players.filter(o=>o.id!==myId).map(o=>`<div class="${o.down||o.out||o.gone?'dn':''}">${esc(o.name)} · ${o.gone?'offline':o.out?'out':o.down?'DOWN '+Math.ceil(o.bleed)+'s':o.points}</div>`).join(''));
  set('#timers', (S.timers.insta>0?`<div>INSTA-KILL ${Math.ceil(S.timers.insta)}</div>`:'')+(S.timers.double>0?`<div>DOUBLE POINTS ${Math.ceil(S.timers.double)}</div>`:''));
  { const k='scaleX('+Math.max(0,p.hp/p.max).toFixed(3)+')'; css('#hpbar i','transform',k); css('#hpbar s','transform',k); css('#stbar i','transform','scaleX('+p.stamina.toFixed(3)+')'); set('#hpn', Math.max(0,Math.ceil(p.hp))+' HP'); flag('#vitals','low', p.hp<p.max*.35); }
  css('#vignette','opacity', p.down ? .9 : +Math.max(0, 1-p.hp/p.max*1.3).toFixed(2));
  const scoped = g.id==='sniper' && p.ads>.85 && !p.down;
  css('#scope','display',scoped?'block':'none');
  css('#cross','--g', 14+GUNS[g.id].spread*(p.moving?1.8:1)*400+'px'); css('#cross','opacity', p.ads>.5?0:.85);
  if (h.bannerT>0) set('#banner', h.banner); flag('#banner','on', h.bannerT>0);
  flag('#hit','on', h.hitT>0); flag('#hit','head', !!h.headshot);
  css('#dmgdir','opacity', +Math.max(0,h.dmgT).toFixed(2)); css('#dmgdir','transform', `rotate(${(-h.dmgA).toFixed(3)}rad)`);
}

/* ---------- per-frame ---------- */
// gentle pull toward a visible zombie near the crosshair (pad and touch only)
function aimAssist(p, dt) {
  if (input.source==='mouse' || !settings.aimAssist || !(input.held.fire||input.held.ads) || p.down) return;
  const eye = camera.position, fwd = camera.getWorldDirection(new THREE.Vector3());
  let best=null, bd=.14;
  for (const z of S.zombies) {
    if (z.dead) continue;
    const v = new THREE.Vector3(z.x-eye.x, z.y+(z.type==='crawler'?.35:1.3)*z.scale-eye.y, z.z-eye.z), len=v.length(); if (len>25) continue; v.divideScalar(len);
    const a = fwd.angleTo(v); if (a<bd && rayWalls(eye,v,len)>=len-.05) { bd=a; best=v; }
  }
  if (!best) return;
  const k = Math.min(1, dt*5*settings.aimAssist);
  let dy = Math.atan2(-best.x,-best.z)-input.yaw; dy = Math.atan2(Math.sin(dy),Math.cos(dy));
  input.yaw += dy*k; input.pitch += (Math.asin(best.y)-input.pitch)*k;
}
const localInput = () => ({mx:input.moveX, my:input.moveY, yaw:input.yaw, pitch:input.pitch, held:{...input.held}, pressed:{...input.pressed}});

function step(dt) {
  pollPad(dt);
  if (mode==='menu'||mode==='lobby') animateMenu(dt);
  if (mode!=='play' && !(mode==='over' && role!=='solo')) return;
  if (role==='solo' && menuOpen) return;
  let lerp = 1;
  if (mode==='play' && S) {
    const p = me(); if (p) aimAssist(p, dt);
  }
  if (role!=='client') {
    const p = me();
    if (p && mode==='play') { const i = localInput(); Object.assign(p.input, i, {pressed:{...p.input.pressed, ...i.pressed}}); input.pressed={}; }
    game.update(dt); S = game.S;
    const ev = game.takeEvents();
    for (const e of ev) view.handle(e, me(), input);
    if (role==='host') {
      netEvents.push(...ev); snapT-=dt;
      if (snapT<=0) { snapT=1/15; session.broadcast({t:'snap', s:game.snapshot(), e:netEvents}); netEvents=[]; }
    }
  } else if (S) {
    const p = me();
    if (p) {
      const i = localInput();
      if (!p.out && mode==='play') game.move(p, i, dt);
      p.ads += ((i.held.ads && !p.down && p.reloadT<=0?1:0)-p.ads)*Math.min(1,dt*12);
      sendT-=dt;
      if (sendT<=0 || Object.keys(input.pressed).length) {
        sendT=1/30; session.send({t:'in', tp:p.tp, i:{...i, x:p.x, y:p.y, z:p.z, moving:p.moving, sprinting:p.sprinting}});
        input.pressed={};
      }
      p.reloadT = Math.max(0,p.reloadT-dt); p.meleeT-=dt; p.swapT=Math.max(0,p.swapT-dt);
    }
    for (const e of netEvents) view.handle(e, p, input);
    netEvents=[]; lerp = Math.min(1, dt*14);
  }
  if (S) {
    view.render(S, me(), input, dt, lerp);
    if (mode==='play') { drawHud(); if (S.over) showOver(); }
    else if (mode==='over' && role==='host' && !S.over) screen('play');
  }
}

/* ---------- loop ---------- */
initUi();
addEventListener('pointerdown', ()=>initAudio(), {once:true});
view.init(camera);
initInput(canvas, playing, escOnly => setPause(escOnly ? true : !menuOpen));
changeMap(settings.map); drawMenu(); applyQuality(); applyLayout(); show('#fps', settings.showFps);
let prev=performance.now(), frames=0, acc=0, lowT=0, fps=0, manual=false;
function frame(now) {
  requestAnimationFrame(frame);
  const raw=Math.max(0,(now-prev)/1000); prev=now; // the first frame can be stamped before prev
  if (!manual) step(Math.min(raw,.05));
  updateLamps(camera.position.x, camera.position.y, camera.position.z, Math.min(raw,.05));
  music(mode==='play' && !(role==='solo'&&menuOpen) ? dangerOf(S,me()) : 0);
  composer.render();
  frames++; acc+=raw;
  if (acc>=.5) {
    fps=frames/acc; $('#fps').textContent = Math.round(fps)+' FPS · '+settings.quality;
    // step quality down only after 5 s continuously under 30 FPS
    if (mode==='play' && !menuOpen && !document.hidden && raw<.5 && fps<30) lowT+=acc; else lowT=0;
    if (lowT>=5 && settings.quality!=='low') {
      settings.quality = settings.quality==='high'?'medium':'low'; lowT=0;
      autoNote = `FPS stayed below 30 for 5 s, so quality was set to "${settings.quality}".`; applyQuality();
      document.querySelector('[data-s="quality"]').value=settings.quality;
    }
    frames=0; acc=0;
  }
}
requestAnimationFrame(frame);
// a hidden host tab gets no animation frames; a worker timer keeps the match running for everyone
const ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'],{type:'text/javascript'})));
ticker.onmessage = () => { if (document.hidden && role==='host' && !manual) step(1/30); };

$('#start').disabled=false; $('#start').textContent='Play solo';
$('#hostBtn').disabled = $('#joinBtn').disabled = !net.enabled;
if (!net.enabled) $('#netmsg').textContent='Online is off: signaling is not configured';
const roomParam = new URLSearchParams(location.search).get('room');
if (roomParam) { $('#code').value = roomParam.slice(0,5).toUpperCase(); $('#netmsg').textContent='Code filled in. Enter your name and press Join.'; }
if (new URLSearchParams(location.search).has('debug')) window.ZW = {game, view, input, scene, camera, renderer, settings, THREE,
  state:()=>S, me, fps:()=>fps, set manual(v){manual=v;}, step(sec) { for (let i=0;i<Math.round(sec*60);i++) { this.onStep?.(); step(1/60); } }};
