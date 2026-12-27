// authoritative simulation (runs solo or on the host). No rendering: visible/audible effects go out as events.
import * as THREE from 'three';
import { rand, clamp, pick, settings } from './core.js';
import { CHARS, GUNS, PERKS, DROPS, PRICE, CRATE_POOL, gunStats } from './data.js';
import { map, flowField, pushOut, rayWalls, setDoor, setPower, zoneOpen } from './world.js';

export const newGun = (id, up=false) => { const s = gunStats({id,up}); return {id, up, mag:s.mag, res:s.res}; };
export const blankInput = () => ({mx:0, my:0, yaw:0, pitch:0, held:{}, pressed:{}});

export let S = null;          // whole match state (also what gets sent to clients)
let events = [], nextId = 1;
export const takeEvents = () => { const e = events; events = []; return e; };
const ev = (k, o) => events.push({k, ...o});
const sfx = (n, x, z, v=1, to) => ev('sfx', {n, x, z, v, to});
const banner = (t, s=2, to) => ev('banner', {t, s, to});
const burst = (x,y,z,c,n,sp) => ev('burst', {x:+x.toFixed(2), y:+y.toFixed(2), z:+z.toFixed(2), c, n, sp});

export function newMatch() {
  S = {players:[], zombies:[], drops:[], grenades:[], round:0, toSpawn:0, spawnT:0, breakT:3, navT:0, dropsThisRound:0,
    timers:{insta:0, double:0}, power:false, doors:map.doors.map(()=>false), barriers:map.barriers.map(()=>5), crate:null, over:false};
  events = []; map.doors.forEach((d,i)=>setDoor(i,false)); map.barriers.forEach(b=>b.set(5)); setPower(false);
  return S;
}
export function addPlayer({id, name, char, bot=false, remote=false}) {
  const c = CHARS[char], n = S.players.length;
  const p = {id, name, char, bot, remote, gone:false, x:map.start.x+[0,1.6,-1.6,.8][n%4], z:map.start.z+[0,.6,.6,-1.4][n%4], y:0, vy:0, yaw:0, pitch:0, tp:1,
    hp:c.hp, max:c.hp, points:500, kills:0, perks:{}, guns:[newGun(bot?'ar':'pistol')], cur:0, fireT:0, reloadT:0, reloadDur:1, meleeT:0, swapT:0, sprintBlock:0, stamina:1,
    nades:2, ads:0, moving:false, sprinting:false, down:false, out:false, bleed:0, rev:0, hurtT:0, repairT:0, revivedRound:0, prompt:'', input:blankInput()};
  p.field = flowField();
  S.players.push(p);
  if (S.round>0) { p.out = true; banner(`${name} agle round mein aayega`, 3); }
  return p;
}
export function removeFromRound(p) { p.gone = true; }
export function rejoin(p) { p.gone = false; p.input = blankInput(); p.tp++; banner(`${p.name} wapas aa gaya`, 2); }

const active = () => S.players.filter(p=>!p.gone && !p.out);
const standing = () => active().filter(p=>!p.down);
export const curGun = p => p.guns[p.cur];
const stats = p => {
  const s = gunStats(curGun(p)), fav = CHARS[p.char].fav===curGun(p).id;
  return {...s, dmg:s.dmg*(fav?1.2:1)*(p.bot?.7:1), rate:s.rate*(p.perks.aag?.5:1), reload:s.reload*(p.perks.haath?.5:1)*(fav?.85:1)};
};

function equip(p, i) { p.cur=i; p.reloadT=0; p.swapT=.3; }
function giveGun(p, id) {
  const have = p.guns.findIndex(g=>g.id===id);
  if (have>=0) { p.guns[have] = newGun(id, p.guns[have].up); return equip(p, have); }
  if (p.guns.length < (p.perks.bandook?3:2)) { p.guns.push(newGun(id)); equip(p, p.guns.length-1); }
  else { p.guns[p.cur] = newGun(id); equip(p, p.cur); }
}
const addPoints = (p,n) => p.points += S.timers.double>0 ? n*2 : n;
function spend(p, n) {
  if (p.points<n) { sfx('deny',p.x,p.z,1,p.id); banner('Points kam hain', 1, p.id); return false; }
  p.points-=n; sfx('buy',p.x,p.z,1,p.id); return true;
}

/* ---------- movement (also used by clients to predict their own player) ---------- */
export function move(p, inp, dt) {
  const c = CHARS[p.char];
  p.yaw = inp.yaw; p.pitch = inp.pitch;
  let mx=inp.mx, mz=inp.my; const ml=Math.hypot(mx,mz); if(ml>1){mx/=ml;mz/=ml;}
  const can = !p.down && !p.out;
  p.moving = can && ml>.1;
  p.sprintBlock = (p.sprintBlock||0)-dt;
  p.sprinting = can && !!inp.held.sprint && mz>.5 && !inp.held.ads && p.sprintBlock<=0 && p.reloadT<=0 && p.stamina>0.02;
  if (!p.perks.kadam) { p.stamina = clamp(p.stamina + (p.sprinting?-dt/5:dt/6), 0, 1); if (p.stamina<=0.02) p.sprintBlock=1.5; } else p.stamina=1;
  const speed = !can?0 : (p.sprinting?(p.perks.kadam?6.9:6) : inp.held.ads?2.3 : 3.8) * c.speed;
  const fx=-Math.sin(p.yaw), fz=-Math.cos(p.yaw);
  p.x += (fx*mz - fz*mx)*speed*dt; p.z += (fz*mz + fx*mx)*speed*dt;
  pushOut(p,.35);
  if (inp.pressed.jump && p.y===0 && can) p.vy=4.4;
  p.vy-=13*dt; p.y=Math.max(0,p.y+p.vy*dt); if(p.y===0)p.vy=0;
}

/* ---------- damage to zombies ---------- */
function damageZombie(z, dmg, by, {head=false, pts=true}={}) {
  if (z.dead) return;
  if (S.timers.insta>0) dmg = z.hp;
  z.hp -= dmg; z.flinch=(z.flinch||0)+1;
  if (by && pts) addPoints(by,10);
  if (z.hp>0) return;
  z.dead=true; z.deadT=0;
  if (by) { by.kills++; addPoints(by, head?100:60); }
  if (z.mode==='chase' && S.dropsThisRound<3 && Math.random()<.06) { S.dropsThisRound++; spawnDrop(pick(Object.keys(DROPS)), z.x, z.z); }
  if (z.type==='exploder') explode(z.x, .9, z.z, 3, 320, 45, by);
}
function explode(x,y,z,radius,zDmg,pDmg,by) {
  sfx('boom',x,z); burst(x,y,z,0xff9a3c,60,6); burst(x,y,z,0x444444,40,3); ev('flash',{x,z,i:60});
  for (const o of S.zombies) { const d=Math.hypot(o.x-x,o.z-z); if (d<radius+1) damageZombie(o, zDmg*(1-d/(radius+2)), by, {pts:false}); }
  for (const p of standing()) { const d=Math.hypot(p.x-x,p.z-z); if (d<radius && !p.perks.kavach) hurt(p, pDmg*(1-d/radius*.6), x, z); }
}
export function spawnDrop(type, x, z) { S.drops.push({id:nextId++, type, x, z, t:25}); }
function takeDrop(type) {
  ev('sfx',{n:'powerup'}); banner(DROPS[type].name, 2);
  if (type==='maxammo') for (const p of active()) { p.guns.forEach(g=>g.res=gunStats(g).res); p.nades=2; }
  if (type==='insta') S.timers.insta=20;
  if (type==='double') S.timers.double=20;
  if (type==='nuke') { for (const z of S.zombies) if(!z.dead){ burst(z.x,1,z.z,0x9ff0ff,14,2); damageZombie(z,1e9,null); } for (const p of active()) addPoints(p,400); ev('sfx',{n:'boom'}); }
  if (type==='carpenter') { map.barriers.forEach((b,i)=>setBarrier(i,5)); for (const p of active()) addPoints(p,200); }
}
function setBarrier(i,n) { map.barriers[i].set(n); S.barriers[i]=map.barriers[i].count; }

/* ---------- shooting ---------- */
const tmp = new THREE.Vector3();
// ray vs head sphere and body cylinder; returns {t, head}
function rayZombie(o, d, z) {
  if (z.dead) return null;
  const s = z.scale;
  let best = null;
  tmp.set(z.x + Math.sin(z.yaw)*.07*s, z.headY, z.z + Math.cos(z.yaw)*.07*s).sub(o);
  const t = tmp.dot(d);
  if (t>0 && tmp.lengthSq()-t*t < (.15*s)**2) best = {t, head:true};
  const h = Math.hypot(d.x,d.z);
  if (h>1e-4) {
    const dx=d.x/h, dz=d.z/h, ox=z.x-o.x, oz=z.z-o.z, proj=ox*dx+oz*dz, side=Math.abs(ox*dz-oz*dx), r=.27*s*(z.type==='brute'||z.type==='exploder'?1.25:1);
    if (proj>0 && side<r) { const tt=(proj-Math.sqrt(r*r-side*side))/h, y=o.y+d.y*tt; if (y>z.y && y<z.y+1.5*s && (!best || tt<best.t)) best={t:tt, head:false}; }
  }
  return best;
}
const r2 = v => [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)];
function fire(p) {
  const g = curGun(p), s = stats(p);
  if (p.reloadT>0 || p.fireT>0 || p.swapT>0) return;
  if (g.mag<=0) { if (g.res>0) reload(p); else { sfx('empty',p.x,p.z,1,p.id); p.fireT=.3; } return; }
  g.mag--; p.fireT=s.rate; p.sprintBlock=Math.max(p.sprintBlock,.25);
  const eye = new THREE.Vector3(p.x, 1.66+p.y, p.z), cp=Math.cos(p.pitch), fwd = new THREE.Vector3(-Math.sin(p.yaw)*cp, Math.sin(p.pitch), -Math.cos(p.yaw)*cp);
  const aimed = p.ads>.5, spread = s.pellets>1 ? s.spread : s.scope ? (aimed?0:s.spread) : s.spread*(aimed?.25:1)*(p.moving?1.8:1);
  const hits = new Map(), ends = []; let gotHead=false;
  for (let k=0;k<s.pellets;k++) {
    const d = fwd.clone().add(tmp.set(rand(-1,1),rand(-1,1),rand(-1,1)).multiplyScalar(spread)).normalize();
    const wall = rayWalls(eye,d,60), line = [];
    for (const z of S.zombies) { const r = rayZombie(eye,d,z); if (r && r.t<wall) line.push({z, ...r}); }
    line.sort((a,b)=>a.t-b.t);
    const through = line.slice(0, s.pierce||1);
    through.forEach((h,i) => {
      const e = hits.get(h.z) || {dmg:0, head:false}, far = s.pellets>1 ? clamp(1.4-h.t/14, .2, 1) : 1;
      e.dmg += s.dmg*far*(h.head?2.5:1)*(1-i*.25); e.head ||= h.head; hits.set(h.z,e); gotHead ||= h.head;
      burst(eye.x+d.x*h.t, eye.y+d.y*h.t, eye.z+d.z*h.t, 0x5a0d0a, h.head?12:6, 1.6);
    });
    const stop = through.length && !(s.pierce>through.length) ? through[through.length-1].t : wall;
    const end = eye.clone().addScaledVector(d, stop);
    if (!through.length && wall<60) burst(end.x,end.y,end.z, s.chain?0x6fd0ff:0xc9a878, 4, 1.2);
    if (k<3) ends.push(r2(end));
  }
  if (s.chain && hits.size) { // lightning jumps between nearby zombies
    let from = hits.keys().next().value; const pts=[r2({x:from.x,y:1.2,z:from.z})];
    for (let i=0;i<s.chain;i++) {
      let next=null, bd=4.2;
      for (const z of S.zombies) { if (z.dead || hits.has(z)) continue; const d=Math.hypot(z.x-from.x,z.z-from.z); if (d<bd) { bd=d; next=z; } }
      if (!next) break;
      hits.set(next,{dmg:s.dmg*.75, head:false}); pts.push(r2({x:next.x,y:1.2,z:next.z})); burst(next.x,1.2,next.z,0x6fd0ff,10,2); from=next;
    }
    ev('arc',{pts});
  }
  for (const [z,e] of hits) damageZombie(z, e.dmg, p, {head:e.head});
  if (hits.size) { ev('hit',{to:p.id, head:gotHead}); sfx('hit',p.x,p.z,.7,p.id); }
  ev('shot', {p:p.id, g:g.id, ends});
  if (g.mag===0 && g.res>0 && !p.bot) reload(p); // auto reload
}
function reload(p) {
  const g=curGun(p), s=stats(p);
  if (p.reloadT>0 || g.mag>=s.mag || g.res<=0) return;
  p.reloadT = p.reloadDur = s.reload; sfx('reload',p.x,p.z,.9);
}
function melee(p) {
  if (p.meleeT>0) return; p.meleeT=.6; sfx('knife',p.x,p.z);
  const fx=-Math.sin(p.yaw), fz=-Math.cos(p.yaw);
  let best=null, bd=1.9;
  for (const z of S.zombies) { if(z.dead)continue; const dx=z.x-p.x, dz=z.z-p.z, d=Math.hypot(dx,dz); if(d<bd && (dx*fx+dz*fz)/(d||1)>.55){bd=d;best=z;} }
  if (best) { damageZombie(best,150*CHARS[p.char].melee,p); burst(best.x,1.3,best.z,0x5a0d0a,10,2); ev('hit',{to:p.id}); sfx('hit',p.x,p.z); }
}
function throwNade(p) {
  if (p.nades<=0 || p.meleeT>0) return; p.nades--; p.meleeT=.5;
  const cp=Math.cos(p.pitch);
  S.grenades.push({id:nextId++, by:p.id, x:p.x, y:1.5, z:p.z, vx:-Math.sin(p.yaw)*cp*11, vy:Math.sin(p.pitch)*11+3, vz:-Math.cos(p.yaw)*cp*11, t:1.8});
}
function updateGrenades(dt) {
  for (const g of S.grenades) {
    g.t-=dt; g.vy-=12*dt;
    const sp=Math.hypot(g.vx,g.vy,g.vz);
    if (sp>.5 && rayWalls(g, {x:g.vx/sp,y:g.vy/sp,z:g.vz/sp}, sp*dt+.1) < sp*dt+.1 && g.y>.15) { g.vx*=-.35; g.vz*=-.35; }
    g.x+=g.vx*dt; g.y+=g.vy*dt; g.z+=g.vz*dt;
    if (g.y<.09) { g.y=.09; g.vy*=-.3; g.vx*=.6; g.vz*=.6; }
    if (g.t<=0) explode(g.x, g.y+.2, g.z, 3.8, 560, 60, S.players.find(p=>p.id===g.by));
  }
  S.grenades = S.grenades.filter(g=>g.t>0);
}

/* ---------- players ---------- */
function hurt(p, n, sx, sz) {
  if (p.down || p.out) return;
  p.hp-=n; p.hurtT=4; sfx('hurt',p.x,p.z,1,p.id); ev('dmg',{to:p.id, x:sx, z:sz});
  if (p.hp>0) return;
  p.hp=0; p.down=true; p.bleed=30; p.rev=0; p.reloadT=0; p.perks={}; p.max=CHARS[p.char].hp;
  if (p.guns.length>2) { p.guns.length=2; p.cur=Math.min(p.cur,1); }
  banner(`${p.name} down hai`, 3);
}
function playerActions(p, dt) {
  const inp = p.input;
  p.fireT-=dt; p.meleeT-=dt; p.swapT-=dt;
  if (p.reloadT>0) { p.reloadT-=dt; if (p.reloadT<=0) { const g=curGun(p), n=Math.min(gunStats(g).mag-g.mag, g.res); g.mag+=n; g.res-=n; } }
  p.ads += ((inp.held.ads && !p.down && p.reloadT<=0 ? 1:0) - p.ads)*Math.min(1,dt*(p.perks.kadam?26:12));
  for (let i=0;i<3;i++) if (inp.pressed['weapon'+(i+1)] && p.guns[i] && p.cur!==i) equip(p,i);
  if (inp.pressed.swap && p.guns.length>1) equip(p,(p.cur+1)%p.guns.length);
  if (!p.down) {
    if (inp.pressed.reload) reload(p);
    if (inp.pressed.melee) melee(p);
    if (inp.pressed.grenade) throwNade(p);
    if (inp.pressed.fire || (inp.held.fire && GUNS[curGun(p).id].auto)) fire(p);
  }
  p.hurtT-=dt; if (!p.down && p.hurtT<=0) p.hp=Math.min(p.max, p.hp+45*dt);
  if (p.bot) curGun(p).res = gunStats(curGun(p)).res;
}

/* ---------- interactions ---------- */
function interact(p, dt) {
  const held=p.input.held.interact, tap=p.input.pressed.interact;
  if (p.down) return '';
  // revive a teammate
  const friend = active().find(o=>o!==p && o.down && Math.hypot(o.x-p.x,o.z-p.z)<1.8);
  if (friend) {
    if (held && !(p.bot && !friend.bot && friend.revivedRound===S.round)) {
      const need = 4/CHARS[p.char].revive*(p.perks.uth?.5:1);
      friend.rev += dt/need; friend.helped = true;
      if (friend.rev>=1) { friend.down=false; friend.hp=friend.max; friend.rev=0; if (p.bot) friend.revivedRound=S.round; else addPoints(p,100); banner(`${p.name} ne ${friend.name} ko utha diya`, 2); }
      return `${friend.name} ko utha rahe ho… ${Math.min(100,friend.rev*100|0)}%`;
    }
    return `[F] Hold — ${friend.name} ko revive karo`;
  }
  for (const s of map.stations) {
    if (Math.hypot(s.x-p.x, s.z-p.z) > (s.r||1.5)) continue;
    if (s.type==='door') {
      if (S.doors[s.door]) continue;
      if (tap && spend(p,s.price)) { S.doors[s.door]=true; setDoor(s.door,true); sfx('plank',s.x,s.z); }
      return `[F] Raasta kholo — ${s.price}`;
    }
    if (s.type==='power') {
      if (S.power) continue;
      if (tap) { S.power=true; setPower(true); ev('sfx',{n:'jingle'}); banner('BIJLI ON', 2); }
      return '[F] Power ON karo';
    }
    if (s.type==='wallbuy') {
      const have = p.guns.find(g=>g.id===s.gun), price = have ? (have.up?4500:s.price/2) : s.price;
      if (tap && spend(p,price)) { if (have) have.res=gunStats(have).res; else giveGun(p,s.gun); }
      return `[F] ${GUNS[s.gun].name}${have?' ammo':''} — ${price}`;
    }
    if (s.type==='perk') {
      const k=PERKS[s.perk];
      if (p.perks[s.perk]) return `${k.name} already hai`;
      if (!S.power) return `${k.name} — power chahiye`;
      if (tap && spend(p,s.price)) { p.perks[s.perk]=true; if (s.perk==='jaan') { p.max=CHARS[p.char].hp*2; p.hp=p.max; } sfx('jingle',s.x,s.z,1,p.id); }
      return `[F] ${k.name} (${k.desc}) — ${s.price}`;
    }
    if (s.type==='forge') {
      const g = curGun(p);
      if (g.up) return `${gunStats(g).name} already upgraded`;
      if (!S.power) return 'Loha Bhatti — power chahiye';
      if (tap && spend(p,s.price)) { p.guns[p.cur]=newGun(g.id,true); equip(p,p.cur); p.swapT=1; sfx('jingle',s.x,s.z); burst(s.x,1.2,s.z,0xff8a30,50,3); }
      return `[F] Loha Bhatti: ${GUNS[g.id].name} upgrade — ${s.price}`;
    }
    if (s.type==='crate') {
      const c = S.crate;
      if (c && c.by===p.id && c.t>=2.8) { if (tap) { giveGun(p,c.result); S.crate=null; sfx('buy',p.x,p.z,1,p.id); return ''; } return `[F] ${GUNS[c.result].name} lo`; }
      if (c) return '…';
      if (tap && spend(p,s.price)) { sfx('crate',s.x,s.z); S.crate={t:0, by:p.id, result:pick(CRATE_POOL.filter(id=>!p.guns.some(g=>g.id===id)))}; }
      return `[F] Mystery Crate — ${s.price}`;
    }
  }
  // repair
  for (let i=0;i<map.barriers.length;i++) {
    const b=map.barriers[i];
    if (b.count>=5 || Math.hypot(b.inside.x-p.x,b.inside.z-p.z)>1.4) continue;
    if (held) { p.repairT+=dt; if (p.repairT>.7) { p.repairT=0; setBarrier(i,b.count+1); addPoints(p,10); sfx('plank',b.x,b.z,.6); } }
    else p.repairT=0;
    return '[F] Hold — takhta lagao (+10)';
  }
  return '';
}

/* ---------- bot: produces the same input a human would ---------- */
const dir = {x:0,z:0};
function botThink(p, dt) {
  const inp = p.input; inp.pressed = {}; inp.held = {}; inp.mx = inp.my = 0;
  if (p.down || p.out) return;
  const eye = new THREE.Vector3(p.x,1.66,p.z);
  let target=null, td=18;
  for (const z of S.zombies) {
    if (z.dead) continue; const d=Math.hypot(z.x-p.x,z.z-p.z); if (d>=td) continue;
    const v = new THREE.Vector3(z.x-p.x, z.headY-.35-1.66, z.z-p.z), len=v.length(); v.divideScalar(len);
    if (rayWalls(eye,v,len) >= len-.05) { target=z; td=d; }
  }
  const humans = active().filter(o=>!o.bot);
  const fallen = humans.find(o=>o.down && o.revivedRound!==S.round);
  const lead = fallen || humans.sort((a,b)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(b.x-p.x,b.z-p.z))[0];
  let goal = null;
  if (lead && Math.hypot(lead.x-p.x,lead.z-p.z) > (fallen?1.2:3.2)) goal = lead.field.dir(p.x,p.z,dir);
  let yaw = p.yaw, pitch = 0;
  const reviving = fallen && Math.hypot(fallen.x-p.x,fallen.z-p.z)<1.7;
  if (reviving) inp.held.interact = true;
  else if (target) {
    yaw = Math.atan2(-(target.x-p.x), -(target.z-p.z)) + rand(-.02,.02);
    pitch = Math.atan2(target.headY-.35-1.66, td) + rand(-.02,.02);
    p.botT = (p.botT||0)-dt;
    if (p.botT<=0) { p.botT = td<6?.26:.45; inp.pressed.fire = true; }
    if (curGun(p).mag===0) inp.pressed.reload = true;
  } else {
    if (goal) yaw = Math.atan2(-goal.x,-goal.z);
    const i = map.barriers.findIndex(b=>b.count<5 && Math.hypot(b.inside.x-p.x,b.inside.z-p.z)<1.4);
    if (i>=0 && !goal) { inp.held.interact = true; yaw = Math.atan2(-map.barriers[i].nx, -map.barriers[i].nz); }
  }
  if (goal) { const fx=-Math.sin(yaw), fz=-Math.cos(yaw); inp.my = goal.x*fx+goal.z*fz; inp.mx = goal.z*fx-goal.x*fz; }
  inp.yaw=yaw; inp.pitch=pitch;
}

/* ---------- zombies ---------- */
function spawnZombie() {
  const b = pick(map.barriers.filter(b=>zoneOpen(b.zone)));
  const R = S.round, x = Math.random();
  const type = R>=4 && x<.07 ? 'brute' : R>=5 && x<.13 ? 'exploder' : Math.random()<clamp((R-2)*.12,0,.6) ? 'runner' : 'walker';
  let hp = 90 + (R-1)*55; if (R>9) hp *= 1.1**(R-9);
  hp *= 1 + (active().length-1)*.12;
  if (type==='brute') hp*=3; if (type==='exploder') hp*=.8;
  const speed = type==='runner' ? clamp(2.4+R*.12,2.4,4.4) : type==='brute' ? 1.1 : type==='exploder' ? 1.3 : clamp(rand(.75,1.1)+R*.09,.75,2.2);
  const look = type==='brute'||type==='exploder' ? 0 : Math.random()*4|0, scale = type==='brute'?1.17:type==='exploder'?.98:[.97,1.02,.94,1][look];
  S.zombies.push({id:nextId++, type, look, scale, x:b.spawn.x+rand(-1.5,1.5)*Math.abs(b.nz), y:0, z:b.spawn.z+rand(-1.5,1.5)*Math.abs(b.nx), yaw:0, hp, speed,
    bi:map.barriers.indexOf(b), mode:'approach', t:0, attackT:0, flinch:0, dead:false, deadT:0, headY:1.65*scale});
}
function moveToward(z, tx, tz, dt, sp) {
  const dx=tx-z.x, dz=tz-z.z, d=Math.hypot(dx,dz);
  if (d>.01) { const k=Math.min(d,sp*dt)/d; z.x+=dx*k; z.z+=dz*k; z.yaw=Math.atan2(dx,dz); }
  return d;
}
function updateZombies(dt) {
  const targets = standing();
  for (const z of S.zombies) {
    if (z.dead) { z.deadT+=dt; continue; }
    z.attackT=Math.max(0,z.attackT-dt);
    if (Math.random()<dt*.1) sfx('groan', z.x, z.z);
    const b=map.barriers[z.bi]; z.y=0;
    if (z.mode==='approach') {
      if (moveToward(z, b.outside.x, b.outside.z, dt, z.speed) < .25) { z.mode='tear'; z.t=0; }
    } else if (z.mode==='tear') {
      z.yaw=Math.atan2(-b.nx,-b.nz);
      if (b.count===0) { z.mode='vault'; z.t=0; z.fx=z.x; z.fz=z.z; }
      else { z.t+=dt; if (z.attackT<=0) z.attackT=1; if (z.t>1.7) { z.t=0; setBarrier(z.bi,b.count-1); sfx('plank',b.x,b.z); burst(b.x,1.4,b.z,0x8a6238,10,2); } }
    } else if (z.mode==='vault') {
      z.t+=dt/1.1; const k=Math.min(1,z.t);
      z.x=z.fx+(b.inside.x-z.fx)*k; z.z=z.fz+(b.inside.z-z.fz)*k; z.y=Math.sin(k*Math.PI)*.8;
      if (k>=1) z.mode='chase';
    } else {
      let target=null, td=1e9;
      for (const p of targets) { const d=Math.hypot(p.x-z.x,p.z-z.z); if (d<td) { target=p; td=d; } }
      if (target && td>1.15) {
        const d = td<1.8 ? null : target.field.dir(z.x,z.z,dir);
        if (d) { z.x+=d.x*z.speed*dt; z.z+=d.z*z.speed*dt; z.yaw=Math.atan2(d.x,d.z); }
        else moveToward(z, target.x, target.z, dt, z.speed);
      } else if (target) {
        z.yaw=Math.atan2(target.x-z.x, target.z-z.z);
        if (z.type==='exploder') { damageZombie(z,1e9,null); continue; }
        if (z.attackT<=0) { z.attackT=1.15; z.struck=false; }
        if (!z.struck && z.attackT<.7) { z.struck=true; hurt(target, (z.type==='brute'?55:34)*(target.bot?.6:1), z.x, z.z); }
      }
      for (const o of S.zombies) { if (o===z||o.dead||o.mode!=='chase') continue; const dx=z.x-o.x, dz=z.z-o.z, d2=dx*dx+dz*dz; if (d2<.49 && d2>1e-4) { const d=Math.sqrt(d2), k=(.7-d)*.6; z.x+=dx/d*k*dt*6; z.z+=dz/d*k*dt*6; } }
      // crowd pressure must not shove a zombie inside a player's camera (kept under the 1.15 attack range)
      const gap=Math.min(1.1, .95*z.scale);
      for (const p of targets) { const dx=z.x-p.x, dz=z.z-p.z, d=Math.hypot(dx,dz); if (d<gap && d>1e-3) { z.x=p.x+dx/d*gap; z.z=p.z+dz/d*gap; } }
      pushOut(z,.28);
    }
    z.headY = 1.645*z.scale + z.y - (z.type==='runner'?.07:.03);
  }
  S.zombies = S.zombies.filter(z => !(z.dead && z.deadT>4.5));
}

/* ---------- main step ---------- */
function newRound() {
  S.round++; const n = active().length + S.players.filter(p=>p.out && !p.gone).length;
  S.toSpawn = Math.round((5+S.round*3 + Math.max(0,S.round-6)*2) * (.6+.4*n)); S.spawnT=1.5; S.dropsThisRound=0;
  ev('sfx',{n:'round'}); banner('ROUND '+S.round, 3);
  for (const p of S.players) {
    p.nades=2;
    if (p.out && !p.gone) { // back from the dead with the starting kit
      p.out=false; p.down=false; p.hp=p.max=CHARS[p.char].hp; p.perks={}; p.guns=[newGun(p.bot?'ar':'pistol')]; p.cur=0;
      const host = standing().find(o=>o!==p); p.x=host?host.x:map.start.x; p.z=host?host.z:map.start.z; p.y=0; p.tp++;
    }
  }
}
function gameOver() {
  S.over=true;
  S.result = {round:S.round, players:S.players.map(p=>({name:p.name, kills:p.kills, points:p.points}))};
}
export function update(dt) {
  if (!S || S.over) return;
  if (S.breakT>0) { S.breakT-=dt; if (S.breakT<=0) newRound(); }
  else {
    S.spawnT-=dt;
    const alive = S.zombies.filter(z=>!z.dead).length, cap = settings.quality==='low'?18:24;
    if (S.toSpawn>0 && S.spawnT<=0 && alive<cap) { spawnZombie(); S.toSpawn--; S.spawnT=Math.max(.45, 2.2-S.round*.17); }
    if (S.toSpawn===0 && alive===0) S.breakT=7;
  }
  S.timers.insta=Math.max(0,S.timers.insta-dt); S.timers.double=Math.max(0,S.timers.double-dt);
  S.navT-=dt; if (S.navT<=0) { S.navT=.3; for (const p of active()) p.field.update(p.x,p.z); }
  if (S.crate) { S.crate.t+=dt; if (S.crate.t>11) S.crate=null; }
  for (const p of S.players) { p.helped=false; if (p.bot) botThink(p,dt); }
  for (const p of active()) {
    if (!p.remote) move(p, p.input, dt);
    playerActions(p, dt);
    p.prompt = interact(p, dt);
    p.input.pressed = {};
  }
  for (const p of active()) {
    if (!p.down) continue;
    if (!p.helped) { p.rev=Math.max(0,p.rev-dt*.5); p.bleed-=dt; }
    if (p.bleed<=0) { p.out=true; p.down=false; banner(`${p.name} agle round mein wapas`, 3); }
  }
  updateZombies(dt); updateGrenades(dt);
  for (const d of S.drops) {
    d.t-=dt;
    if (standing().some(p=>Math.hypot(d.x-p.x,d.z-p.z)<1)) { takeDrop(d.type); d.t=0; }
  }
  S.drops=S.drops.filter(d=>d.t>0);
  // over when nobody can get back up
  const up = standing();
  const humanUp = up.some(p=>!p.bot);
  const botCanSave = up.some(p=>p.bot) && active().some(p=>!p.bot && p.down && p.revivedRound!==S.round);
  if (active().length===0 || (!humanUp && !botCanSave)) gameOver();
}

/* ---------- network snapshot ---------- */
const f = v => Math.round(v*100)/100;
export function snapshot() {
  return {round:S.round, left:S.toSpawn+S.zombies.filter(z=>!z.dead).length, timers:S.timers, power:S.power, doors:S.doors, barriers:S.barriers, crate:S.crate, over:S.over, result:S.result,
    players:S.players.map(p=>({id:p.id, name:p.name, char:p.char, bot:p.bot, gone:p.gone, out:p.out, down:p.down, x:f(p.x), y:f(p.y), z:f(p.z), yaw:f(p.yaw), pitch:f(p.pitch), tp:p.tp,
      hp:Math.round(p.hp), max:p.max, points:p.points, kills:p.kills, perks:p.perks, guns:p.guns, cur:p.cur, reloadT:f(p.reloadT), reloadDur:p.reloadDur, meleeT:f(p.meleeT), swapT:f(p.swapT),
      nades:p.nades, ads:f(p.ads), moving:p.moving, sprinting:p.sprinting, stamina:f(p.stamina), bleed:f(p.bleed), rev:f(p.rev), prompt:p.prompt})),
    zombies:S.zombies.map(z=>({id:z.id, type:z.type, look:z.look, scale:z.scale, x:f(z.x), y:f(z.y), z:f(z.z), yaw:f(z.yaw), mode:z.mode, dead:z.dead, attackT:f(z.attackT), flinch:z.flinch, speed:f(z.speed)})),
    drops:S.drops.map(d=>({id:d.id, type:d.type, x:f(d.x), z:f(d.z), t:f(d.t)})),
    grenades:S.grenades.map(g=>({id:g.id, x:f(g.x), y:f(g.y), z:f(g.z)})),
  };
}
