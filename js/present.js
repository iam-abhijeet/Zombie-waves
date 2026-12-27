// draws the match state (host's own, or snapshots on a client) and plays events
import * as THREE from 'three';
import { settings, sfx, clamp, rand } from './core.js';
import { CHARS, DROPS } from './data.js';
import { scene, map, setDoor, setPower } from './world.js';
import { makeHuman, makeGun, zombieLook, AARAV, MEERA, KABIR, BABA } from './models.js';

export const LOOKS = {aarav:AARAV, meera:MEERA, kabir:KABIR, baba:BABA};
export const makeChar = id => makeHuman(LOOKS[id], 'char-'+id);
const looks = new Map();
const zombieMesh = (type, look) => { const key = type+look; if (!looks.has(key)) looks.set(key, zombieLook(type)); return makeHuman(looks.get(key), 'z-'+key); };
export function warmup() { for (let i=0;i<4;i++) { zombieMesh('walker',i); zombieMesh('runner',i); } zombieMesh('brute',0); zombieMesh('exploder',0); }

export const hud = {bannerT:0, hitT:0, dmgT:0, dmgA:0, banner:'', headshot:false};
let camera, view, viewGun, viewKey='', flash, flashLight, particles, tracers=[], recoil=0, bob=0;
const zViews = new Map(), pViews = new Map(), dViews = new Map(), gViews = new Map();
let crateGun = null, crateId = '';

const disposeRig = o => { scene.remove(o); o.userData.mesh?.skeleton.dispose(); };
export function reset() {
  for (const v of zViews.values()) disposeRig(v.obj);
  for (const v of pViews.values()) disposeRig(v.obj);
  for (const v of [...dViews.values(), ...gViews.values()]) scene.remove(v);
  zViews.clear(); pViews.clear(); dViews.clear(); gViews.clear();
  if (crateGun) { scene.remove(crateGun); crateGun=null; crateId=''; }
  if (viewGun) { view.remove(viewGun); viewGun=null; viewKey=''; }
  recoil=0; Object.assign(hud,{bannerT:0, hitT:0, dmgT:0});
}

const PN = 500;
function dotTex(glow) {
  const c=document.createElement('canvas'); c.width=c.height=64; const x=c.getContext('2d');
  if (glow) { const g=x.createRadialGradient(32,32,0,32,32,32); g.addColorStop(0,'#fff'); g.addColorStop(.3,'#ffc25a'); g.addColorStop(1,'rgba(255,120,0,0)'); x.fillStyle=g; x.fillRect(0,0,64,64); }
  else { x.fillStyle='#fff'; x.beginPath(); x.arc(32,32,26,0,7); x.fill(); }
  return new THREE.CanvasTexture(c);
}
export function init(cam) {
  camera = cam;
  view = new THREE.Group(); camera.add(view); view.scale.setScalar(.45); scene.add(camera);
  flash = new THREE.Sprite(new THREE.SpriteMaterial({map:dotTex(true), blending:THREE.AdditiveBlending, depthWrite:false, color:0xffc070})); flash.visible=false; view.add(flash);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PN*3).fill(-99),3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(PN*3),3));
  particles = new THREE.Points(g, new THREE.PointsMaterial({size:.04, vertexColors:true, map:dotTex(), alphaTest:.5}));
  // cap on-screen size so hits right in front of the camera don't become big discs
  particles.material.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n\tgl_PointSize = min(gl_PointSize, 12.0);'); };
  particles.frustumCulled = false; particles.userData = {v:new Float32Array(PN*3), life:new Float32Array(PN), i:0}; scene.add(particles);
  for (let i=0;i<20;i++) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({transparent:true, opacity:.6})); l.visible=false; l.frustumCulled=false; scene.add(l); tracers.push({l,t:0}); }
  flashLight = new THREE.PointLight(0xffb060, 0, 9, 2); scene.add(flashLight);
}
function burst(x,y,z,color,n,speed=2) {
  const u = particles.userData, p = particles.geometry.attributes.position, c = particles.geometry.attributes.color, col = new THREE.Color(color);
  for (let k=0;k<n;k++) { const i = u.i = (u.i+1)%PN; p.setXYZ(i,x,y,z); c.setXYZ(i,col.r,col.g,col.b);
    u.v[i*3]=rand(-speed,speed); u.v[i*3+1]=rand(0,speed*1.4); u.v[i*3+2]=rand(-speed,speed); u.life[i]=rand(.25,.7); }
  c.needsUpdate = true;
}
function tracer(a,b,color=0xffd9a0,life=.05) {
  const t = tracers.find(t=>t.t<=0) || tracers[0];
  const p = t.l.geometry.attributes.position; p.setXYZ(0,a.x,a.y,a.z); p.setXYZ(1,b.x,b.y,b.z); p.needsUpdate=true;
  t.l.material.color.set(color); t.l.visible=true; t.t=life;
}
const V = a => new THREE.Vector3(a[0],a[1],a[2]);

/* me = local player state, input = local look angles (recoil is applied to them) */
export function handle(e, me, input) {
  if (e.to!==undefined && e.to!==me?.id) return;
  const near = (x,z) => x===undefined || !me ? 1 : clamp(1.1-Math.hypot(x-me.x,z-me.z)/24, 0, 1);
  if (e.k==='sfx') sfx(e.n, near(e.x,e.z)*(e.v??1));
  if (e.k==='banner') { hud.banner=e.t; hud.bannerT=e.s; }
  if (e.k==='burst') burst(e.x,e.y,e.z,e.c,e.n,e.sp);
  if (e.k==='hit') { hud.hitT=.12; hud.headshot=!!e.head; }
  if (e.k==='dmg' && me) { hud.dmgT=.9; hud.dmgA=Math.atan2(-(e.x-me.x), -(e.z-me.z)) - input.yaw; }
  if (e.k==='flash') { flashLight.position.set(e.x,1,e.z); flashLight.intensity=e.i; }
  if (e.k==='arc') for (let i=1;i<e.pts.length;i++) { const a=V(e.pts[i-1]), b=V(e.pts[i]), m=a.clone().lerp(b,.5).add(new THREE.Vector3(rand(-.3,.3),rand(-.3,.3),rand(-.3,.3))); tracer(a,m,0x7fdcff,.14); tracer(m,b,0x7fdcff,.14); }
  if (e.k==='shot') {
    const snd = {pistol:'pistol',smg:'smg',ar:'ar',shotgun:'shotgun',sniper:'sniper',lmg:'ar',plasma:'plasma'}[e.g], col = e.g==='plasma'?0x7fdcff:0xffd9a0;
    if (me && e.p===me.id) {
      sfx(snd);
      const s = {pistol:.022,smg:.012,ar:.017,shotgun:.07,sniper:.09,lmg:.016,plasma:.035}[e.g];
      recoil += s; input.pitch = clamp(input.pitch + s*(me.ads>.5?.35:.55), -1.4, 1.4); input.yaw += rand(-.3,.3)*s;
      flash.visible=true; flash.userData.t=.045; flash.material.rotation=rand(0,6); flash.material.color.set(e.g==='plasma'?0x60c8ff:0xffc070); flash.scale.setScalar(rand(.14,.22));
      if (viewGun) flash.position.set(viewGun.position.x, viewGun.position.y+.015, viewGun.position.z-viewGun.userData.len);
      const from = new THREE.Vector3(.1,-.12,-1.2).applyQuaternion(camera.quaternion).add(camera.position);
      flashLight.position.copy(from); flashLight.intensity=12;
      for (const end of e.ends) tracer(from, V(end), col);
    } else {
      const v = pViews.get(e.p); if (!v) return;
      const o = v.obj.position, from = new THREE.Vector3(o.x+Math.sin(v.obj.rotation.y)*.8, 1.25, o.z+Math.cos(v.obj.rotation.y)*.8);
      sfx(snd, near(o.x,o.z)*.45); burst(from.x,from.y,from.z,col,3,.6); for (const end of e.ends) tracer(from, V(end), col);
    }
  }
}

function animateZombie(v, z, dt) {
  const [hips,spine,head,al,fl,ar,fr,tl,sl,tr,sr] = v.obj.userData.bones;
  const moving = z.mode!=='tear', run = z.type==='runner';
  v.phase += dt*(moving?z.speed*(run?2.6:3.6):1.2);
  v.flinch = Math.max(0, v.flinch-dt);
  const s=Math.sin(v.phase), c=Math.cos(v.phase), amp=moving?(run?.85:.45):.03;
  tl.rotation.x = -s*amp; tr.rotation.x = s*amp*(run?1:.7);
  sl.rotation.x = Math.max(0,c)*amp*1.5; sr.rotation.x = Math.max(0,-c)*amp*1.2;
  hips.position.y = .96 - .03*(moving?Math.abs(c):0);
  spine.rotation.set((run?.2:0)+v.hunch, s*.1+v.lean*.3, Math.sin(v.phase*.5)*.07 - v.flinch*1.2);
  head.rotation.set(-v.hunch*.6, Math.sin(v.phase*.37)*.25, v.lean);
  const atk = z.attackT>.5 ? Math.sin((1-z.attackT)*2*Math.PI) : 0;
  if (run && moving) { al.rotation.x=-.5+s*.9; ar.rotation.x=-.5-s*.9; fl.rotation.x=fr.rotation.x=-.9; }
  else { al.rotation.x=-1.25+s*.12-atk*.7; ar.rotation.x=-1.05-s*.12-atk*.7; fl.rotation.x=-.25-atk*.3; fr.rotation.x=-.45; }
  if (v.droop && !atk) { al.rotation.x=-.15+s*.2; fl.rotation.x=-.15; }
  al.rotation.z=-.08; ar.rotation.z=.08;
}
function animatePlayer(v, p, dt) {
  const [hips,spine,head,al,fl,ar,fr,tl,sl,tr,sr] = v.obj.userData.bones;
  const moved = Math.hypot(p.x-v.obj.position.x, p.z-v.obj.position.z) > .004;
  v.phase += dt*(moved?(p.sprinting?13:10):2);
  const s=Math.sin(v.phase), c=Math.cos(v.phase), amp=moved?(p.sprinting?.9:.65):0;
  const reviving = p.prompt?.includes('utha rahe');
  v.gun.visible = !p.down;
  if (p.down) { hips.position.y=.3; tl.rotation.x=tr.rotation.x=-1.5; sl.rotation.x=.2; sr.rotation.x=1.3; spine.rotation.x=-.5; al.rotation.set(-.3,0,.3); ar.rotation.set(-1.2,0,-.2); fl.rotation.set(-.8,0,0); fr.rotation.set(-.4,0,0); return; }
  tl.rotation.x=-s*amp; tr.rotation.x=s*amp; sl.rotation.x=Math.max(0,c)*amp*1.6; sr.rotation.x=Math.max(0,-c)*amp*1.6;
  hips.position.y = reviving? .55 : (p.y>0?1:.96-Math.abs(c)*.035*(moved?1:0));
  if (p.y>0) { tl.rotation.x=-.7; sl.rotation.x=1.2; tr.rotation.x=-.2; sr.rotation.x=.7; }
  if (reviving) { tl.rotation.x=-1.4; sl.rotation.x=1.5; tr.rotation.x=.1; sr.rotation.x=1.7; }
  spine.rotation.x = reviving?.5 : (p.sprinting?.25:moved?.12:Math.sin(v.phase)*.015) - p.pitch*.3; head.rotation.x = reviving?.25:-p.pitch*.4;
  const rl = p.reloadT>0?1:0, knife = p.meleeT>.3?1:0;
  al.rotation.set(reviving?-.7:-1.0+rl*.4, 0, .5); fl.rotation.set(-.55-rl*.5,0,.25);
  ar.rotation.set(reviving?-.7:knife?-1.7:-.35, 0, -.05); fr.rotation.set(knife?-.2:-1.15,0,-.15);
}
function nameTag(name) {
  const c=document.createElement('canvas'); c.width=256; c.height=48; const x=c.getContext('2d'); x.font='bold 30px system-ui'; x.textAlign='center'; x.lineWidth=5; x.strokeStyle='#000'; x.strokeText(name,128,34); x.fillStyle='#9fe39f'; x.fillText(name,128,34);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c), depthTest:false, transparent:true})); s.scale.set(1.1,.21,1); s.position.y=2.08; return s;
}

function sync(store, list, make, drop) {
  const seen = new Set();
  for (const item of list) { seen.add(item.id); if (!store.has(item.id)) store.set(item.id, make(item)); }
  for (const [id,v] of store) if (!seen.has(id)) { drop(v); store.delete(id); }
}

export function render(S, me, input, dt, lerpK) {
  // world flags (no-ops on the host, which already applied them)
  S.doors.forEach((o,i)=>setDoor(i,o)); setPower(S.power); S.barriers.forEach((n,i)=>{ if (map.barriers[i].count!==n) map.barriers[i].set(n); });

  sync(zViews, S.zombies, z => { const obj=zombieMesh(z.type,z.look); obj.position.set(z.x,z.y,z.z); obj.rotation.y=z.yaw; scene.add(obj);
    return {obj, phase:rand(0,6), hunch:rand(.18,.5), lean:rand(-.3,.3), droop:Math.random()<.3, fall:Math.random()<.5?-1:1, deadT:0, flinch:0, hits:z.flinch||0}; }, v=>disposeRig(v.obj));
  for (const z of S.zombies) {
    const v = zViews.get(z.id), o = v.obj, b = o.userData.bones;
    if ((z.flinch||0)>v.hits) { v.hits=z.flinch; v.flinch=.12; }
    if (z.dead) {
      v.deadT+=dt; const k=Math.min(1,v.deadT*2.2);
      o.rotation.x = v.fall*k*k*1.5; o.position.y = k*.12 - Math.max(0,v.deadT-3)*.35; o.visible = !(z.type==='exploder');
      b[3].rotation.x = b[5].rotation.x = -.4*(1-k); continue;
    }
    o.position.x += (z.x-o.position.x)*lerpK; o.position.z += (z.z-o.position.z)*lerpK; o.position.y = z.y; o.rotation.y = z.yaw;
    animateZombie(v, z, dt);
  }

  const others = S.players.filter(p=>!p.gone && !p.out && p.id!==me?.id);
  sync(pViews, others, p => { const obj=makeChar(p.char), gun=new THREE.Group(); gun.position.set(.1,1.24,.3); gun.rotation.y=Math.PI; obj.add(gun); obj.add(nameTag(p.name)); obj.position.set(p.x,p.y,p.z); scene.add(obj); return {obj, gun, key:'', phase:0}; }, v=>disposeRig(v.obj));
  for (const p of others) {
    const v = pViews.get(p.id), g = p.guns[p.cur], key = g.id+g.up;
    if (v.key!==key) { v.key=key; v.gun.clear(); v.gun.add(makeGun(g.id,null,g.up)); }
    animatePlayer(v, p, dt);
    v.obj.position.x += (p.x-v.obj.position.x)*lerpK; v.obj.position.z += (p.z-v.obj.position.z)*lerpK; v.obj.position.y=p.y; v.obj.rotation.y = p.yaw+Math.PI;
  }

  sync(dViews, S.drops, d => { const m=new THREE.Mesh(new THREE.OctahedronGeometry(.24), new THREE.MeshStandardMaterial({color:DROPS[d.type].color, emissive:DROPS[d.type].color, emissiveIntensity:.55, roughness:.6})); scene.add(m); return m; }, m=>scene.remove(m));
  for (const d of S.drops) { const m=dViews.get(d.id); m.rotation.y+=dt*2; m.position.set(d.x,.85+Math.sin(d.t*3)*.1,d.z); m.visible = d.t>6 || (d.t*5|0)%2===0; }
  sync(gViews, S.grenades, () => { const m=new THREE.Mesh(new THREE.SphereGeometry(.09,10,8), new THREE.MeshStandardMaterial({color:0x35402a, roughness:.7})); scene.add(m); return m; }, m=>scene.remove(m));
  for (const g of S.grenades) gViews.get(g.id).position.set(g.x,g.y,g.z);

  // crate: rolling guns, then the result
  const c = S.crate, lid = map.crate.lid;
  if (c) {
    lid.rotation.x = -Math.min(1,c.t*3)*1.9;
    const roll = ['ar','smg','shotgun','sniper','lmg','plasma'], id = c.t<2.8 ? roll[Math.floor(Math.sqrt(c.t)*14)%roll.length] : c.result;
    if (id!==crateId || !crateGun) { if (crateGun) scene.remove(crateGun); crateId=id; crateGun=makeGun(id); crateGun.scale.setScalar(1.3); scene.add(crateGun); }
    crateGun.position.set(map.crate.x, .75+Math.min(1,c.t/2)*.55, map.crate.z); crateGun.rotation.y = c.t<2.8?Math.PI/2:c.t*.8;
  } else { lid.rotation.x=0; if (crateGun) { scene.remove(crateGun); crateGun=null; crateId=''; } }

  // particles + tracers
  const u = particles.userData, pa = particles.geometry.attributes.position;
  for (let i=0;i<PN;i++) {
    if (u.life[i]<=0) continue;
    u.life[i]-=dt; u.v[i*3+1]-=9*dt;
    if (u.life[i]<=0) pa.setXYZ(i,0,-99,0);
    else pa.setXYZ(i, pa.getX(i)+u.v[i*3]*dt, Math.max(.02,pa.getY(i)+u.v[i*3+1]*dt), pa.getZ(i)+u.v[i*3+2]*dt);
  }
  pa.needsUpdate = true;
  for (const t of tracers) if (t.t>0) { t.t-=dt; if(t.t<=0) t.l.visible=false; }
  flashLight.intensity *= Math.exp(-dt*28);
  if (flash.visible) { flash.userData.t-=dt; if(flash.userData.t<=0) flash.visible=false; }
  hud.bannerT-=dt; hud.hitT-=dt; hud.dmgT-=dt;
  if (me) viewCamera(S, me, input, dt);
}

function viewCamera(S, me, input, dt) {
  const g = me.guns[me.cur], ch = CHARS[me.char], key = g.id+g.up+me.char;
  if (viewKey!==key) { viewKey=key; if (viewGun) view.remove(viewGun); viewGun = makeGun(g.id, {skin:ch.skin, sleeve:ch.sleeve}, g.up); view.add(viewGun); }
  // dead players watch a teammate
  if (me.out) {
    const t = S.players.find(p=>!p.gone && !p.out && p.id!==me.id);
    viewGun.visible=false;
    if (t) { camera.position.set(t.x+Math.sin(input.yaw)*3, 2.6, t.z+Math.cos(input.yaw)*3); camera.rotation.set(-.35,input.yaw,0,'YXZ'); }
    return;
  }
  recoil *= Math.exp(-dt*12);
  if (me.moving && me.y===0 && !me.down) bob += dt*(me.sprinting?13:9);
  const h = {kabir:1.5, baba:1.6, meera:1.6}[me.char] || 1.66;
  camera.position.set(me.x, (me.down?.55:h) + me.y + Math.sin(bob*2)*.022*(1-me.ads), me.z);
  camera.rotation.set(input.pitch, input.yaw, me.down?.22:0, 'YXZ');
  const scoped = g.id==='sniper' && me.ads>.85;
  const fov = scoped ? 24 : settings.fov*(1-me.ads*.28) + (me.sprinting?5:0);
  if (Math.abs(camera.fov-fov)>.05) { camera.fov += (fov-camera.fov)*Math.min(1,dt*12); camera.updateProjectionMatrix(); }
  viewGun.visible = !scoped;
  const k = Math.tan(camera.fov*Math.PI/360)/Math.tan(75*Math.PI/360);   // same screen size at any FOV
  const a = me.ads, rel = me.reloadT>0 ? Math.sin(Math.PI*clamp(1-me.reloadT/me.reloadDur,0,1)) : 0;
  const knife = me.meleeT>.3 ? Math.sin((.6-me.meleeT)/.3*Math.PI) : 0;
  viewGun.position.set((.21*(1-a) + Math.cos(bob)*.008*(1-a))*k, (-.19*(1-a) - (g.id==='sniper'?.082:.062)*a - rel*.13 - (me.swapT>0?me.swapT*.6:0))*k + Math.abs(Math.sin(bob))*.008*(1-a), -.52 + recoil*1.6 - knife*.18);
  viewGun.rotation.set(recoil*2 - rel*.5 - (me.sprinting?.25:0), (me.sprinting?.6:0) + knife*.9 + .02*(1-a), rel*.6);
}
