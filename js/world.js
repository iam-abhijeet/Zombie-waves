// map toolkit + three maps: geometry, colliders, barriers, nav flow fields
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rand } from './core.js';
import { PERKS, GUNS, PRICE } from './data.js';

export const scene = new THREE.Scene();
export const colliders = [];   // {x0,x1,z0,z1,h,off}
export let map = null;         // {id,name,barriers,stations,doors,crate,...}

function tex(base, draw, rx=1, ry=1) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'); x.fillStyle = base; x.fillRect(0,0,256,256);
  for (let i=0;i<5000;i++) { x.fillStyle = `rgba(${Math.random()<.5?0:255},${Math.random()<.5?0:240},200,${rand(.01,.07)})`; x.fillRect(rand(0,256),rand(0,256),rand(1,5),rand(1,5)); }
  for (let i=0;i<14;i++) { const g = x.createRadialGradient(0,0,0,0,0,1); g.addColorStop(0,`rgba(15,10,5,${rand(.04,.14)})`); g.addColorStop(1,'rgba(15,10,5,0)');
    x.save(); x.translate(rand(0,256),rand(0,256)); x.scale(rand(10,50),rand(10,50)); x.fillStyle=g; x.beginPath(); x.arc(0,0,1,0,7); x.fill(); x.restore(); }
  draw?.(x);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx,ry); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const std = o => new THREE.MeshStandardMaterial({roughness:.92, metalness:0, ...o});
const bricks = x => { x.strokeStyle='rgba(30,18,12,.55)'; x.lineWidth=3; for(let r=0;r<8;r++){ x.strokeRect(-2,r*32,260,32); for(let k=0;k<5;k++){ x.beginPath(); x.moveTo(k*64+(r%2)*32,r*32); x.lineTo(k*64+(r%2)*32,r*32+32); x.stroke(); } } };
const grain = x => { x.strokeStyle='rgba(20,10,0,.5)'; for(let i=0;i<40;i++){ const y=rand(0,256); x.beginPath(); x.moveTo(0,y); x.bezierCurveTo(80,y+rand(-9,9),170,y+rand(-9,9),256,y); x.stroke(); } };
const tiles = x => { x.strokeStyle='rgba(0,0,0,.4)'; x.lineWidth=3; for(let i=0;i<=256;i+=64){ x.strokeRect(i,0,1,256); x.strokeRect(0,i,256,1); } };
const stones = x => { x.strokeStyle='rgba(10,10,12,.6)'; x.lineWidth=4; for(let r=0;r<5;r++){ let px=rand(-20,0); x.strokeRect(-2,r*51,260,51); while(px<256){ px+=rand(40,90); x.beginPath(); x.moveTo(px,r*51); x.lineTo(px+rand(-6,6),r*51+51); x.stroke(); } } };

let M;
function materials() {
  if (M) return M;
  return M = {
    ground: std({map:tex('#4a453d', null, 16, 16)}), soil: std({map:tex('#3f3a26', null, 18, 18)}), rock: std({map:tex('#45474a', null, 14, 14)}),
    floor: std({map:tex('#6a6258', tiles, 5, 4)}), brick: std({map:tex('#86513a', bricks)}), plaster: std({map:tex('#a8773f')}),
    concrete: std({map:tex('#6d6a63')}), stone: std({map:tex('#5f6468', stones)}), sand: std({map:tex('#8d7a5c', stones)}),
    wood: std({map:tex('#7a5230', grain)}), rust: std({map:tex('#7a3f26'), roughness:.7, metalness:.35}),
    orange: std({map:tex('#b0561f'), roughness:.65, metalness:.2}), cream: std({map:tex('#b9ac8c'), roughness:.65, metalness:.2}),
    glass: std({color:0x141c22, roughness:.2, metalness:.5}), tyre: std({color:0x121212}), metal: std({color:0x4a4e52, roughness:.5, metalness:.7}),
    cloth: std({color:0x8a2a20, side:THREE.DoubleSide}), water: std({color:0x0d2230, roughness:.25, metalness:.3}), leaf: std({color:0x33401f}), crop: std({color:0x8c7f3a}), hay: std({map:tex('#a88a3c', grain)}),
  };
}

let group, batches;
const addGeo = (geo, mat) => { if(!batches.has(mat)) batches.set(mat,[]); batches.get(mat).push(geo.index?geo.toNonIndexed():geo); };
// box with world-scaled UVs so textures keep the same texel size everywhere
function boxGeo(w,h,d,x,y,z,ry=0) {
  const g = new THREE.BoxGeometry(w,h,d), uv = g.attributes.uv, dims=[[d,h],[d,h],[w,d],[w,d],[w,h],[w,h]];
  for (let f=0;f<6;f++) for (let i=0;i<4;i++) { const k=f*4+i; uv.setXY(k, uv.getX(k)*dims[f][0]/2, uv.getY(k)*dims[f][1]/2); }
  return g.rotateY(ry).translate(x,y,z);
}
const box = (w,h,d,x,y,z,m,ry=0) => addGeo(boxGeo(w,h,d,x,y,z,ry), m);
const cyl = (r,h,x,y,z,m,rx=0,rz=0,seg=14) => addGeo(new THREE.CylinderGeometry(r,r,h,seg).rotateX(rx).rotateZ(rz).translate(x,y,z), m);
function collide(x0,x1,z0,z1,h=3) { const c={x0,x1,z0,z1,h}; colliders.push(c); return c; }
function solid(w,h,d,x,y,z,m) { box(w,h,d,x,y,z,m); return collide(x-w/2,x+w/2,z-d/2,z+d/2,y+h/2); }
const add = o => { group.add(o); return o; };
const place = (o,x,y,z,ry=0) => { o.position.set(x,y,z); o.rotation.y=ry; return add(o); };

// straight wall along x or z with gaps [centre, width, 'window'|'door']
function wall(axis, at, from, to, gaps, mat, h=3) {
  let s = from;
  const seg = (a,b,hh,y) => axis==='x' ? box(b-a,hh,.4,(a+b)/2,y,at,mat) : box(.4,hh,b-a,at,y,(a+b)/2,mat);
  const col = (a,b,hh) => axis==='x' ? collide(a,b,at-.2,at+.2,hh) : collide(at-.2,at+.2,a,b,hh);
  for (const [c,w,kind] of [...gaps].sort((p,q)=>p[0]-q[0])) {
    const a=c-w/2, b=c+w/2; seg(s,a,h,h/2); col(s,a,h); s=b;
    if (h>2.4) seg(a,b,h-2.3,2.3+(h-2.3)/2);
    if (kind==='window') { seg(a,b,.85,.425); col(a,b,.85); }
  }
  seg(s,to,h,h/2); col(s,to,h);
}

function barrier(x, z, nx, nz, zone) { // n = outward normal
  const planks = [], g = new THREE.Group(); g.position.set(x,0,z); g.rotation.y = Math.atan2(nx,nz);
  const geo = boxGeo(1.95,.17,.07,0,0,0);
  for (let i=0;i<5;i++) { const p = new THREE.Mesh(geo, M.wood); p.position.set(rand(-.04,.04), .98+i*.29, -.24); p.rotation.z = rand(-.09,.09); p.castShadow = true; g.add(p); planks.push(p); }
  add(g);
  map.barriers.push({x,z,nx,nz,zone,planks,count:5,
    inside:{x:x-nx*.9, z:z-nz*.9}, outside:{x:x+nx*.75, z:z+nz*.75}, spawn:{x:x+nx*7, z:z+nz*7},
    set(n){ this.count=Math.max(0,Math.min(5,n)); this.planks.forEach((p,i)=>p.visible=i<this.count); }});
}

function sign(text, sub, color, w=2, h=.6) {
  const c = document.createElement('canvas'); c.width=512; c.height=Math.round(512*h/w);
  const x = c.getContext('2d'); x.fillStyle='#17130f'; x.fillRect(0,0,c.width,c.height); x.strokeStyle=color; x.lineWidth=10; x.strokeRect(5,5,c.width-10,c.height-10);
  x.fillStyle=color; x.textAlign='center'; x.textBaseline='middle'; x.font=`bold ${c.height*.42}px system-ui`; x.fillText(text,256,c.height*(sub?.36:.5),480);
  if(sub){ x.fillStyle='#e8e2d4'; x.font=`${c.height*.24}px system-ui`; x.fillText(sub,256,c.height*.75,480); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w,h), new THREE.MeshBasicMaterial({map:t, color:0x999999}));
}
const front = (x,z,ry,d) => ({x:x+Math.sin(ry)*d, z:z+Math.cos(ry)*d});

function perk(id, x, z, ry) {
  const k = PERKS[id], g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1,1.9,.7), std({color:k.color, roughness:.55, metalness:.3})); body.position.y=.95; body.castShadow=true; g.add(body);
  const s = sign(k.name.toUpperCase(), k.price+' pts', '#'+new THREE.Color(k.color).offsetHSL(0,0,.25).getHexString(), .9,.55); s.position.set(0,1.5,.356); g.add(s);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(.8,.08,.03), new THREE.MeshStandardMaterial({color:0, emissive:k.color, emissiveIntensity:0})); glow.position.set(0,1.1,.36); g.add(glow);
  const slot = new THREE.Mesh(new THREE.BoxGeometry(.6,.35,.05), M.glass); slot.position.set(0,.65,.35); g.add(slot);
  place(g,x,0,z,ry); collide(x-.5,x+.5,z-.45,z+.45,1.9);
  map.glows.push(glow);
  map.stations.push({type:'perk', perk:id, price:k.price, ...front(x,z,ry,.95)});
}
function wallbuy(gunId, x, z, ry) { // x,z on the wall face, ry = facing into the room
  const g = GUNS[gunId];
  place(sign(g.name.toUpperCase(), `${g.price} pts · ammo ${g.price/2}`, '#cfd6d0', 1.7,.55), x+Math.sin(ry)*.03, 2.0, z+Math.cos(ry)*.03, ry);
  map.stations.push({type:'wallbuy', gun:gunId, price:g.price, ...front(x,z,ry,.7)});
}
function power(x,z,ry) {
  const ps = new THREE.Group();
  ps.add(new THREE.Mesh(new THREE.BoxGeometry(.9,1.1,.2), M.metal));
  const lever = new THREE.Mesh(new THREE.BoxGeometry(.1,.55,.12), M.cloth); lever.position.set(0,0,.16); lever.rotation.x=.7; ps.add(lever);
  const s = sign('BIJLI — POWER','','#ffd23f',1.1,.3); s.position.y=.8; ps.add(s);
  place(ps,x,1.35,z,ry); map.lever = lever;
  map.stations.push({type:'power', ...front(x,z,ry,.7)});
}
function forge(x,z,ry) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(boxGeo(1.5,.9,.9,0,.45,0), M.stone); b.castShadow=true; g.add(b);
  const hood = new THREE.Mesh(new THREE.CylinderGeometry(.18,.62,.9,4).rotateY(Math.PI/4), M.rust); hood.position.y=2.05; g.add(hood);
  for (const sx of [-.6,.6]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.1,1.0,.1), M.metal); p.position.set(sx,1.35,-.3); g.add(p); }
  const fire = new THREE.Mesh(new THREE.BoxGeometry(.9,.08,.5), new THREE.MeshStandardMaterial({color:0x220800, emissive:0xff6a1a, emissiveIntensity:0})); fire.position.y=.93; g.add(fire);
  const s = sign('LOHA BHATTI', PRICE.forge+' pts · upgrade', '#ff9a4a', 1.3,.45); s.position.set(0,.55,.46); g.add(s);
  place(g,x,0,z,ry); collide(x-.75,x+.75,z-.6,z+.6,.95);
  map.glows.push(fire);
  map.stations.push({type:'forge', price:PRICE.forge, ...front(x,z,ry,1.05)});
}
function crateAt(x,z) { // faces +z
  const cg = new THREE.Group(), gold = std({color:0x8a6a24, roughness:.45, metalness:.7});
  cg.add(new THREE.Mesh(boxGeo(1.6,.55,.75,0,.28,0), M.wood));
  const lid = new THREE.Group(); lid.position.set(0,.56,-.375); lid.add(new THREE.Mesh(boxGeo(1.64,.14,.78,0,.07,.39), M.wood));
  for (const sx of [-.65,0,.65]) { const a=new THREE.Mesh(new THREE.BoxGeometry(.09,.57,.79),gold); a.position.set(sx,.28,0); cg.add(a); const b=new THREE.Mesh(new THREE.BoxGeometry(.09,.16,.81),gold); b.position.set(sx,.07,.39); lid.add(b); }
  cg.add(lid); const q=sign('?','','#f1c45a',.4,.4); q.position.set(0,.28,.4); cg.add(q);
  cg.traverse(o=>{if(o.isMesh)o.castShadow=true;});
  place(cg,x,0,z); collide(x-.8,x+.8,z-.4,z+.4,.7);
  map.crate = {lid, x, z};
  map.stations.push({type:'crate', price:PRICE.crate, x, z:z+.85});
}
function door(x, z, w, price, zone, mat, label='SHUTTER', axis='x') {
  const dm = new THREE.Mesh(boxGeo(w,2.3,.18,0,0,0), mat); dm.position.set(x,1.15,z); if (axis==='z') dm.rotation.y=Math.PI/2; dm.castShadow=true;
  for (const [s,ry] of [[1,0],[-1,Math.PI]]) { const t = sign(label, price+' pts','#e0913f',1.4,.5); t.position.set(0,.35,.1*s); t.rotation.y=ry; dm.add(t); }
  add(dm);
  const col = axis==='x' ? collide(x-w/2,x+w/2,z-.2,z+.2,2.3) : collide(x-.2,x+.2,z-w/2,z+w/2,2.3);
  const i = map.doors.length;
  map.doors.push({mesh:dm, col, zone, open:false});
  map.stations.push({type:'door', door:i, price, x, z, r:2});
}
function light(x,y,z,color,i,dist=15) {
  const l = new THREE.PointLight(color,i,dist,1.6); l.position.set(x,y,z); add(l); map.lamps.push({light:l, base:i});
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.07,8,6), new THREE.MeshBasicMaterial({color})); bulb.position.set(x,y+.02,z); add(bulb);
}
function atmosphere(sky, fog, hemiSky, hemiGround, moonColor, moonI, span) {
  scene.background = new THREE.Color(sky); scene.fog = new THREE.FogExp2(sky, fog);
  add(new THREE.HemisphereLight(hemiSky, hemiGround, 1.15));
  const moon = new THREE.DirectionalLight(moonColor, moonI); moon.position.set(-14,26,6); add(moon); add(moon.target); moon.target.position.set(0,0,-2);
  moon.castShadow = true; moon.shadow.mapSize.set(2048,2048); Object.assign(moon.shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:2,far:80}); moon.shadow.bias=-.0004; moon.shadow.normalBias=.04;
  map.moon = moon;
}
const ground = (mat, size=110) => addGeo(new THREE.PlaneGeometry(size,size).rotateX(-Math.PI/2), mat);
const floorPatch = (w,d,x,z,mat) => addGeo(new THREE.PlaneGeometry(w,d).rotateX(-Math.PI/2).translate(x,.012,z), mat);
const barrel = (x,z) => { cyl(.42,1.1,x,.55,z,M.rust); collide(x-.42,x+.42,z-.42,z+.42,1.1); };
const crateBox = (x,z,s) => solid(s,s,s,x,s/2,z,M.wood);
const rubble = (n,x0,x1,z0,z1,a,b) => { for (let i=0;i<n;i++) box(rand(.08,.3),.04,rand(.08,.3),rand(x0,x1),.02,rand(z0,z1),Math.random()<.5?a:b,rand(0,3)); };

function bus(x,z,ry,bodyMat) {
  const q = new THREE.Matrix4().makeRotationY(ry).setPosition(x,0,z);
  const b = (w,h,d,lx,ly,lz,m) => addGeo(boxGeo(w,h,d,lx,ly,lz).applyMatrix4(q), m);
  b(2.5,1.1,7.2,0,1.05,0,bodyMat); b(2.44,.95,7.1,0,2.05,0,M.glass); b(2.5,.28,7.2,0,2.66,0,M.cream); b(2.52,.12,7.22,0,1.62,0,M.cream);
  for (let i=-3.5;i<=3.5;i+=1.17) b(2.52,.95,.1,0,2.05,i,bodyMat);
  for (const sx of [-1.15,1.15]) for (const sz of [-2.4,2.4]) addGeo(new THREE.CylinderGeometry(.5,.5,.32,18).rotateZ(Math.PI/2).translate(sx,.5,sz).applyMatrix4(q), M.tyre);
  for (const sx of [-.85,.85]) b(.3,.16,.05,sx,.85,3.62,M.metal);
  b(1.6,.3,.06,0,2.38,3.61,M.rust);
  const c=Math.cos(ry), s=Math.sin(ry), hw=Math.abs(c)*1.3+Math.abs(s)*3.65, hd=Math.abs(s)*1.3+Math.abs(c)*3.65;
  collide(x-hw,x+hw,z-hd,z+hd,2.8);
}
function skyline(r0,r1,a,b) { for (let i=0;i<34;i++) { const t=i/34*Math.PI*2, r=rand(r0,r1), h=rand(5,13); box(rand(4,8),h,rand(3,6),Math.sin(t)*r,h/2,Math.cos(t)*r,i%2?a:b,t); } }

/* ================= maps ================= */
function busAdda() {
  atmosphere(0x1a2129, .026, 0x8fa4bf, 0x3a2c1c, 0xb9ccf0, 1.5, 24);
  ground(M.ground); floorPatch(16,12,0,8,M.floor);
  wall('z',-8,2,14,[[8,1.9,'window']],M.plaster); wall('z',8,2,14,[[8,1.9,'window']],M.plaster);
  wall('x',14,-8.2,8.2,[[0,1.9,'window']],M.plaster); wall('x',2,-8.2,8.2,[[0,2.5,'door']],M.brick);
  box(16.4,.2,4,0,3.1,12,M.concrete); for (const x of [-5,0,5]) box(.22,.25,12,x,2.95,8,M.wood);
  for (const x of [-5.6,5.6]) { solid(1.8,.5,.55,x,.25,12.6,M.wood); box(1.8,.55,.1,x,.8,12.85,M.wood); }
  solid(2.6,1.05,.7,-5,.525,3.1,M.wood); box(2.8,.08,.9,-5,1.1,3.1,M.concrete);
  place(sign('TICKET COUNTER','Orange City Transport','#e0913f',2.4,.6), -5,2.2,2.22);
  wall('z',-16,-20,2,[[-9,1.9,'window']],M.brick); wall('z',16,-20,2,[[-9,1.9,'window']],M.brick);
  wall('x',-20,-16.2,16.2,[[0,1.9,'window']],M.brick); wall('x',2,-16.2,-8.2,[],M.brick); wall('x',2,8.2,16.2,[],M.brick);
  place(sign('ORANGE CITY BUS ADDA','Platform 1 — 4','#e0913f',5,1), 0,3.6,1.75, Math.PI); box(5.2,1.2,.15,0,3.6,1.9,M.wood);
  bus(-9,-12,0,M.orange); bus(8.5,-14.5,Math.PI/2,M.cream); bus(11,-3.5,0,M.orange);
  solid(3,1,1,-11.5,.5,-3.4,M.wood); box(3.2,.08,1.2,-11.5,1.04,-3.4,M.metal);
  for (const x of [-13,-10]) for (const z of [-4.2,-2.6]) cyl(.05,2.4,x,1.2,z,M.metal);
  addGeo(new THREE.PlaneGeometry(3.4,2.2,8,1).rotateX(-Math.PI/2+.12).translate(-11.5,2.42,-3.4), M.cloth);
  for (let i=0;i<5;i++) cyl(.07,.18,-12.6+i*.35,1.17,-3.3,M.metal);
  place(sign('CHAI — ₹10','Gupta Tea Stall','#d8b25a',1.8,.5), -11.5,2.1,-2.55);
  for (const x of [-4.5,4.5]) { box(.5,.14,9,x,.07,-10,M.concrete); for (const z of [-14,-6]) { cyl(.06,3.2,x,1.6,z,M.metal); box(1.6,.06,.06,x,3.2,z,M.metal); collide(x-.12,x+.12,z-.12,z+.12,3); } }
  for (const [x,z] of [[-14.5,-18.5],[-13.6,-18.8],[14.5,.6],[14.6,-.4]]) barrel(x,z);
  for (const [x,z,s] of [[-14.6,.6,1.1],[-13.4,.8,.8],[6.8,12.9,.9],[13,-18.6,1.2]]) crateBox(x,z,s);
  rubble(90,-15,15,-19,1,M.concrete,M.rust); skyline(34,42,M.brick,M.concrete);
  barrier(-8,8,-1,0,0); barrier(8,8,1,0,0); barrier(0,14,0,1,0); barrier(-16,-9,-1,0,1); barrier(16,-9,1,0,1); barrier(0,-20,0,-1,1);
  door(0,2,2.5,750,1,M.rust);
  wallbuy('smg',-7.8,4.6,Math.PI/2); wallbuy('ar',4.6,13.8,Math.PI); wallbuy('shotgun',-15.8,-4,Math.PI/2);
  perk('jaan',7.35,3.6,-Math.PI/2); perk('uth',-7.35,11.4,Math.PI/2);
  perk('haath',-15.3,-15,Math.PI/2); perk('aag',15.3,-6,-Math.PI/2); perk('kadam',-5,-19.3,0); perk('bandook',9,-19.3,0); perk('kavach',15.3,-12,-Math.PI/2);
  power(15.7,-16,-Math.PI/2); crateAt(3.6,-19.2); forge(-15,-8,Math.PI/2);
  light(0,2.7,9,0xffa95a,14); light(-11.5,2.1,-3.4,0xffb366,9); light(-4.5,3,-14,0xffc680,16); light(4.5,3,-6,0xffc680,16);
}

function jail() {
  atmosphere(0x0f1a26, .03, 0x7d98c4, 0x26282c, 0xa8c4ff, 1.6, 26);
  addGeo(new THREE.PlaneGeometry(200,200).rotateX(-Math.PI/2).translate(0,-.3,0), M.water);
  addGeo(new THREE.PlaneGeometry(52,52).rotateX(-Math.PI/2), M.rock);
  floorPatch(20,12,0,12,M.floor); floorPatch(16,10,0,-13,M.floor);
  // cell block (start)
  wall('z',-10,6,18,[[12,1.9,'window']],M.stone,3.2); wall('z',10,6,18,[[12,1.9,'window']],M.stone,3.2);
  wall('x',18,-10.2,10.2,[[0,1.9,'window']],M.stone,3.2); wall('x',6,-10.2,10.2,[[0,2.5,'door']],M.stone,3.2);
  box(20.4,.2,3.5,0,3.3,16.25,M.concrete); box(20.4,.2,2.5,0,3.3,7.2,M.concrete);
  for (const x of [-6,-2.6,2.6,6]) { solid(.25,2.6,2.6,x,1.3,16.6,M.stone); }
  for (let x=-9.6;x<=9.6;x+=.3) if (Math.abs(x)>1.3 && Math.abs(Math.abs(x)-4.3)>.8) cyl(.025,2.5,x,1.25,15.35,M.metal);
  for (const x of [-8,8]) { solid(1.9,.35,.8,x,.3,17.2,M.metal); box(1.8,.12,.7,x,.55,17.2,M.cloth); }
  place(sign('BLOCK C','Loha Jail','#b8c6d8',2,.6), -5,2.5,6.25);
  // courtyard
  wall('z',-18,-8,6,[[-1,1.9,'window']],M.stone,3.4); wall('z',18,-8,6,[[-1,1.9,'window']],M.stone,3.4);
  wall('x',6,-18.2,-10.2,[],M.stone,3.4); wall('x',6,10.2,18.2,[],M.stone,3.4);
  wall('x',-8,-18.2,-8.2,[[-13,1.9,'window']],M.stone,3.4); wall('x',-8,8.2,18.2,[[13,1.9,'window']],M.stone,3.4);
  wall('x',-8,-8.2,8.2,[[0,2.5,'door']],M.stone,3.4);
  // forge room
  wall('z',-8,-18,-8,[[-13,1.9,'window']],M.brick); wall('z',8,-18,-8,[[-13,1.9,'window']],M.brick);
  wall('x',-18,-8.2,8.2,[[0,1.9,'window']],M.brick);
  // watchtowers
  for (const [x,z] of [[-20,8],[20,8],[-20,-12],[20,-12]]) { box(2.2,6,2.2,x,3,z,M.stone); box(3,.25,3,x,6.1,z,M.wood); for (const a of [-1.3,1.3]) for (const b of [-1.3,1.3]) cyl(.07,1.6,x+a,7,z+b,M.wood); addGeo(new THREE.ConeGeometry(2.4,1.2,4).rotateY(Math.PI/4).translate(x,8.4,z), M.rust); }
  // yard props
  for (const x of [-6,6]) solid(3.2,1,1,x,.5,-1,M.stone);
  cyl(.12,7,0,3.5,-1,M.metal); collide(-.15,.15,-1.15,-.85,3); box(1.8,.9,.05,.95,6.4,-1,M.cloth);
  for (const [x,z] of [[-16.5,4.4],[-15.6,4.6],[16.5,-6.4],[9.4,4.6]]) barrel(x,z);
  for (const [x,z,s] of [[16,4.4,1.3],[14.6,4.7,.8],[-16.6,-6.6,1.1],[6.4,-16.8,1],[-6.6,16,.0001]]) if (s>.1) crateBox(x,z,s);
  for (let i=0;i<60;i++) { const a=rand(0,6.28), r=rand(27,40); addGeo(new THREE.DodecahedronGeometry(rand(.6,2.2)).translate(Math.cos(a)*r,0,Math.sin(a)*r), M.rock); }
  rubble(70,-17,17,-7,5,M.concrete,M.rust);
  barrier(-10,12,-1,0,0); barrier(10,12,1,0,0); barrier(0,18,0,1,0);
  barrier(-18,-1,-1,0,1); barrier(18,-1,1,0,1); barrier(-13,-8,0,-1,1); barrier(13,-8,0,-1,1);
  barrier(-8,-13,-1,0,2); barrier(8,-13,1,0,2); barrier(0,-18,0,-1,2);
  door(0,6,2.5,750,1,M.metal,'GATE'); door(0,-8,2.5,1250,2,M.rust,'BHATTI');
  wallbuy('smg',-9.8,8.6,Math.PI/2); wallbuy('shotgun',17.8,3,-Math.PI/2); wallbuy('ar',-17.8,-4.6,Math.PI/2);
  perk('jaan',9.35,8,-Math.PI/2); perk('uth',-9.35,15,Math.PI/2);
  perk('haath',-11,5.3,Math.PI); perk('kadam',11,5.3,Math.PI); perk('aag',-7.3,-16,Math.PI/2); perk('bandook',7.3,-10,-Math.PI/2); perk('kavach',17.3,-5,-Math.PI/2);
  power(-17.7,2.8,Math.PI/2); crateAt(12,-1.5); forge(3.6,-17.1,0);
  light(0,2.9,11,0xcfe0ff,14); light(-9,3.2,-1,0xffd9a0,18,18); light(9,3.2,-1,0xffd9a0,18,18); light(0,2.8,-13,0xff8a3c,16);
}

function farm() {
  atmosphere(0x3a4440, .048, 0xaebfae, 0x343420, 0xd8e4cc, 1.15, 28);
  ground(M.soil, 130); floorPatch(18,12,0,14,M.ground); floorPatch(20,14,0,-14,M.sand);
  const fence = (axis,at,from,to,gaps) => wall(axis,at,from,to,gaps,M.wood,2.3);
  // farmhouse courtyard (start)
  fence('z',-9,8,20,[[14,1.9,'window']]); fence('z',9,8,20,[[14,1.9,'window']]); fence('x',20,-9.2,9.2,[[0,1.9,'window']]);
  wall('x',8,-9.2,9.2,[[0,2.5,'door']],M.brick);
  solid(5,3,2.6,-6,1.5,18.3,M.plaster); addGeo(new THREE.ConeGeometry(3.9,1.5,4).rotateY(Math.PI/4).scale(1,1,.65).translate(-6,3.7,18.3), M.rust);
  place(sign('SHARMA FARM','Dhundh gaon','#cbd8a8',2,.6), -6,2.2,16.95, Math.PI);
  cyl(.7,.8,5.5,.4,17.5,M.stone); collide(4.8,6.2,16.8,18.2,.8);
  // fields
  fence('z',-22,-6,8,[[1,1.9,'window']]); fence('z',22,-6,8,[[1,1.9,'window']]);
  fence('x',8,-22.2,-9.2,[[-16,1.9,'window']]); fence('x',8,9.2,22.2,[[16,1.9,'window']]);
  fence('x',-6,-22.2,-10.2,[]); fence('x',-6,10.2,22.2,[]); fence('x',-6,-10.2,10.2,[[0,2.5,'door']]);
  for (const [x,z] of [[-12,2],[-9.5,-2.5],[13,3.5],[9,-3]]) { cyl(.75,1.3,x,.65,z,M.hay,0,Math.PI/2); collide(x-.65,x+.65,z-.75,z+.75,1.4); }
  { // tractor
    solid(1.6,.9,2.8,16,.95,-2,M.cloth); solid(1.4,1,1.1,16,1.9,-1.2,M.glass); for (const [sx,sz,r] of [[-.95,-1.1,.8],[.95,-1.1,.8],[-.85,1,.45],[.85,1,.45]]) cyl(r,.35,16+sx,r,-2+sz,M.tyre,0,Math.PI/2,18);
  }
  { // crops, one draw call
    const blade = (a,h,lean) => new THREE.ConeGeometry(.018,h,3).translate(0,h/2,0).rotateZ(lean).rotateY(a);
    const geo = mergeGeometries([blade(0,.8,.12),blade(1.3,.66,.3),blade(2.6,.72,.24),blade(3.9,.6,.4),blade(5.2,.76,.18), new THREE.SphereGeometry(.03,6,5).scale(1,2.6,1).translate(-.09,.76,0)]), inst = new THREE.InstancedMesh(geo, M.crop, 620), m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
    let n=0; for (const [x0,x1] of [[-20.5,-13.5],[2,7.5],[-7,-2]]) for (let x=x0;x<=x1;x+=.75) for (let z=-4.5;z<=6.5 && n<620;z+=.55) { const k=rand(.7,1.25); m.compose(v.set(x+rand(-.15,.15),0,z+rand(-.15,.15)), q.setFromEuler(new THREE.Euler(rand(-.15,.15),rand(0,3),rand(-.15,.15))), s.set(k,k,k)); inst.setMatrixAt(n++,m); }
    inst.count=n; inst.receiveShadow=true; add(inst);
  }
  // mandir ruins
  wall('z',-10,-22,-6,[[-14,1.9,'window']],M.sand,2.8); wall('z',10,-22,-6,[[-14,1.9,'window']],M.sand,2.8);
  wall('x',-22,-10.2,10.2,[[-6,1.9,'window'],[6,1.9,'window']],M.sand,2.8);
  const pillar = (x,z,h) => { box(.9,.25,.9,x,.125,z,M.sand); cyl(.26,h,x,h/2+.25,z,M.sand,0,0,8); if (h>2) box(.8,.22,.8,x,h+.36,z,M.sand); collide(x-.4,x+.4,z-.4,z+.4,h); };
  for (const [x,z,h] of [[-4,-10,2.6],[4,-10,1.3],[-4,-14,1.8],[4,-14,2.6],[-7,-18,2.6],[7,-18,1]]) pillar(x,z,h);
  box(5,.5,4,0,.25,-19.4,M.sand); collide(-2.5,2.5,-21.4,-17.4,.5);
  { let y=.5; for (const [w,h] of [[3.2,2],[2.6,.7],[2.1,.7],[1.6,.7],[1,.7]]) { box(w,h,w*.8,0,y+h/2,-20,M.sand); y+=h; } addGeo(new THREE.SphereGeometry(.45,12,8).translate(0,y+.2,-20), M.sand); box(1.1,1.5,.1,0,1.35,-18.7,M.tyre); }
  for (let i=0;i<14;i++) { const x=rand(-9,9), z=rand(-21,-8); if (Math.abs(x)>2.6) box(rand(.3,.9),rand(.15,.4),rand(.3,.9),x,.1,z,M.sand,rand(0,3)); }
  for (let i=0;i<80;i++) { const a=rand(0,6.28), r=rand(31,46), h=rand(1.6,3); const x=Math.cos(a)*r, z=Math.sin(a)*r; cyl(.22,h,x,h/2,z,M.wood); addGeo(new THREE.DodecahedronGeometry(rand(1.2,2.4)).translate(x,h+1,z), M.leaf); }
  rubble(80,-21,21,-5,7,M.hay,M.leaf);
  barrier(-9,14,-1,0,0); barrier(9,14,1,0,0); barrier(0,20,0,1,0);
  barrier(-22,1,-1,0,1); barrier(22,1,1,0,1); barrier(-16,8,0,1,1); barrier(16,8,0,1,1);
  barrier(-10,-14,-1,0,2); barrier(10,-14,1,0,2); barrier(-6,-22,0,-1,2); barrier(6,-22,0,-1,2);
  door(0,8,2.5,750,1,M.wood,'PHATAK'); door(0,-6,2.5,1250,2,M.wood,'MANDIR');
  wallbuy('smg',-8.8,10.6,Math.PI/2); wallbuy('shotgun',-21.8,-3.4,Math.PI/2); wallbuy('ar',9.8,-9,-Math.PI/2);
  perk('jaan',8.3,10,-Math.PI/2); perk('uth',-8.3,15.9,Math.PI/2);
  perk('haath',-19,-5.2,0); perk('kadam',21.3,5,-Math.PI/2); perk('aag',-21.3,5,Math.PI/2); perk('bandook',-9.3,-19,Math.PI/2); perk('kavach',9.3,-19,-Math.PI/2);
  power(20,-5.7,0); crateAt(-9,6); forge(5,-7.1,Math.PI);
  light(0,2.8,13,0xffb060,16); light(-14,3,2,0xc8e0c0,14,18); light(14,3,2,0xc8e0c0,14,18); light(0,3.4,-13,0xff9a4a,20,18);
}

export const MAPS = {
  adda:{name:'Orange City Bus Adda', level:'Easy', build:busAdda, bounds:[-16,16,-20,14], start:[0,9]},
  jail:{name:'Loha Jail Island', level:'Medium', build:jail, bounds:[-18,18,-18,18], start:[0,11]},
  farm:{name:'Dhundh Farm & Mandir Ruins', level:'Hard', build:farm, bounds:[-22,22,-22,20], start:[0,12]},
};

export function loadMap(id) {
  if (group) {
    scene.remove(group);
    group.traverse(o => { o.geometry?.dispose(); if (o.isDirectionalLight) o.shadow.map?.dispose(); if (o.material && !Object.values(M).includes(o.material)) { o.material.map?.dispose(); o.material.dispose(); } });
  }
  materials(); colliders.length = 0; batches = new Map(); group = new THREE.Group(); scene.add(group);
  const def = MAPS[id];
  map = {id, name:def.name, bounds:def.bounds, start:{x:def.start[0], z:def.start[1]}, barriers:[], stations:[], doors:[], glows:[], lamps:[], crate:null, lever:null, moon:null, powered:false};
  def.build();
  const flat = new Set([M.ground,M.soil,M.rock,M.floor,M.water]);
  for (const [mat,list] of batches) { const mesh = new THREE.Mesh(mergeGeometries(list), mat); mesh.castShadow = !flat.has(mat); mesh.receiveShadow = true; group.add(mesh); }
  buildNav();
  return map;
}
export function setDoor(i, open) {
  const d = map.doors[i]; if (d.open===open) return false;
  d.open=open; d.col.off=open; d.mesh.visible=!open; buildNav(); return true;
}
export function setPower(on) {
  if (map.powered===on) return; map.powered=on;
  map.lever.rotation.x = on?-.7:.7;
  for (const g of map.glows) g.material.emissiveIntensity = on?1.4:0;
  for (const l of map.lamps) l.light.intensity = l.base*(on?1.35:1);
}
export const zoneOpen = z => z===0 || map.doors.some(d=>d.zone===z && d.open);

/* ---- nav grid + flow field ---- */
const CELL=.5;
let X0=0, Z0=0, W=1, H=1, blocked = new Uint8Array(1);
export function buildNav() {
  const [x0,x1,z0,z1] = map.bounds; X0=x0; Z0=z0; W=Math.ceil((x1-x0)/CELL); H=Math.ceil((z1-z0)/CELL); blocked = new Uint8Array(W*H);
  for (let j=0;j<H;j++) for (let i=0;i<W;i++) {
    const x=X0+(i+.5)*CELL, z=Z0+(j+.5)*CELL;
    blocked[j*W+i] = colliders.some(c=>!c.off && x>c.x0-.3 && x<c.x1+.3 && z>c.z0-.3 && z<c.z1+.3) ? 1 : 0;
  }
}
const cellOf = (x,z) => Math.max(0,Math.min(H-1,Math.floor((z-Z0)/CELL)))*W + Math.max(0,Math.min(W-1,Math.floor((x-X0)/CELL)));
const DIRS = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
export function flowField() {
  let dist = new Int16Array(1), queue = new Int32Array(1);
  return {
    update(x,z) {
      if (dist.length!==W*H) { dist = new Int16Array(W*H); queue = new Int32Array(W*H); }
      dist.fill(-1); const start = cellOf(x,z); let head=0, tail=0; dist[start]=0; queue[tail++]=start;
      while (head<tail) {
        const c=queue[head++], i=c%W, j=c/W|0;
        for (let k=0;k<4;k++) { const a=i+DIRS[k][0], b=j+DIRS[k][1]; if(a<0||b<0||a>=W||b>=H) continue; const n=b*W+a; if(dist[n]<0 && !blocked[n]) { dist[n]=dist[c]+1; queue[tail++]=n; } }
      }
    },
    // direction toward the field's target from (x,z); null if unreachable
    dir(x,z,out) {
      if (dist.length!==W*H) return null;
      const c=cellOf(x,z), i=c%W, j=c/W|0; let best = dist[c]<0?32000:dist[c], bi=-1, bj=-1;
      for (const [di,dj] of DIRS) {
        const a=i+di, b=j+dj; if(a<0||b<0||a>=W||b>=H) continue; const d=dist[b*W+a];
        if (d<0 || d>=best) continue; if (di&&dj&&(blocked[j*W+a]||blocked[b*W+i])) continue;
        best=d; bi=a; bj=b;
      }
      if (bi<0) return null;
      out.x = X0+(bi+.5)*CELL-x; out.z = Z0+(bj+.5)*CELL-z; const l=Math.hypot(out.x,out.z)||1; out.x/=l; out.z/=l; return out;
    },
  };
}

// circle vs wall boxes
export function pushOut(p, r) {
  for (const c of colliders) {
    if (c.off) continue;
    const nx = Math.max(c.x0, Math.min(p.x, c.x1)), nz = Math.max(c.z0, Math.min(p.z, c.z1));
    const dx = p.x-nx, dz = p.z-nz, d2 = dx*dx+dz*dz;
    if (d2 >= r*r) continue;
    if (d2 > 1e-8) { const d=Math.sqrt(d2); p.x = nx+dx/d*r; p.z = nz+dz/d*r; }
    else { const l=p.x-c.x0, rr=c.x1-p.x, t=p.z-c.z0, b=c.z1-p.z, m=Math.min(l,rr,t,b);
      if(m===l)p.x=c.x0-r; else if(m===rr)p.x=c.x1+r; else if(m===t)p.z=c.z0-r; else p.z=c.z1+r; }
  }
}
// distance along ray to first wall box (slab test)
export function rayWalls(o, d, max) {
  let best = max;
  for (const c of colliders) {
    if (c.off) continue;
    let t0=0, t1=best;
    for (let k=0;k<3;k++) {
      const p = k===0?o.x:k===1?o.y:o.z, v = k===0?d.x:k===1?d.y:d.z, a = k===0?c.x0:k===1?0:c.z0, b = k===0?c.x1:k===1?c.h:c.z1;
      if (Math.abs(v)<1e-8) { if(p<a||p>b){ t1=-1; break; } continue; }
      let u=(a-p)/v, w=(b-p)/v; if(u>w){const s=u;u=w;w=s;}
      if(u>t0)t0=u; if(w<t1)t1=w; if(t0>t1)break;
    }
    if (t0<=t1 && t0<best) best=t0;
  }
  if (d.y<0) best = Math.min(best, -o.y/d.y);
  return best;
}
