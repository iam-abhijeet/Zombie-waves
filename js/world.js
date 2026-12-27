// map toolkit + three maps: geometry, colliders, barriers, nav flow fields
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rand, shared } from './core.js';
import { bevelBox, roundRect, roundPoly, extrude, blob } from './geo.js';
import { PERKS, GUNS, PRICE } from './data.js';

export const scene = new THREE.Scene();
export const colliders = [];   // {x0,x1,z0,z1,y0,h,off,ray}: a box from y0 up to h; ray = stops bullets only
export const FLOOR = 3.2;       // storey height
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
// the colour canvas doubles as a height map, so mortar lines and grain have depth
const std = ({bump=0, env=0, ...o}) => { const m = new THREE.MeshStandardMaterial({roughness:.92, metalness:0, ...o}); if (bump && m.map) { m.bumpMap=m.map; m.bumpScale=bump; } if (env) { m.envMap=shared.env; m.envMapIntensity=env; } return m; };
const bricks = x => { x.strokeStyle='rgba(30,18,12,.55)'; x.lineWidth=3; for(let r=0;r<8;r++){ x.strokeRect(-2,r*32,260,32); for(let k=0;k<5;k++){ x.beginPath(); x.moveTo(k*64+(r%2)*32,r*32); x.lineTo(k*64+(r%2)*32,r*32+32); x.stroke(); } } };
const grain = x => { x.strokeStyle='rgba(20,10,0,.5)'; for(let i=0;i<40;i++){ const y=rand(0,256); x.beginPath(); x.moveTo(0,y); x.bezierCurveTo(80,y+rand(-9,9),170,y+rand(-9,9),256,y); x.stroke(); } };
const tiles = x => { x.strokeStyle='rgba(0,0,0,.4)'; x.lineWidth=3; for(let i=0;i<=256;i+=64){ x.strokeRect(i,0,1,256); x.strokeRect(0,i,256,1); } };
const stones = x => { x.strokeStyle='rgba(10,10,12,.6)'; x.lineWidth=4; for(let r=0;r<5;r++){ let px=rand(-20,0); x.strokeRect(-2,r*51,260,51); while(px<256){ px+=rand(40,90); x.beginPath(); x.moveTo(px,r*51); x.lineTo(px+rand(-6,6),r*51+51); x.stroke(); } } };

// far buildings: rows of windows, some lit
function cityTex(lit) {
  const c=document.createElement('canvas'); c.width=c.height=256; const x=c.getContext('2d'); x.fillStyle=lit?'#000':'#2a2d33'; x.fillRect(0,0,256,256);
  for (let j=0;j<8;j++) for (let i=0;i<8;i++) { const on=(i*7+j*13+i*j*5)%11<2; x.fillStyle = lit ? (on?((i+j)%3?'#c98f45':'#8fa6bf'):'#000') : '#14171b'; if (!lit||on) x.fillRect(i*32+8,j*32+7,16,18); }
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(.25,.25); t.colorSpace=THREE.SRGBColorSpace; return t;
}

let M;
function materials() {
  if (M) return M;
  return M = {
    ground: std({map:tex('#4a453d', null, 16, 16), bump:2}), soil: std({map:tex('#3f3a26', null, 18, 18), bump:3}), rock: std({map:tex('#45474a', null, 14, 14), bump:3}),
    floor: std({map:tex('#6a6258', tiles, 5, 4), bump:2, roughness:.7}), brick: std({map:tex('#86513a', bricks), bump:3}), plaster: std({map:tex('#a8773f'), bump:1.5}),
    concrete: std({map:tex('#6d6a63'), bump:1.5}), stone: std({map:tex('#5f6468', stones), bump:3.5}), sand: std({map:tex('#8d7a5c', stones), bump:3.5}),
    wood: std({map:tex('#7a5230', grain), bump:3}), rust: std({map:tex('#7a3f26'), bump:1.5, roughness:.6, metalness:.45, env:.7}),
    orange: std({map:tex('#b0561f'), roughness:.42, metalness:.35, env:.9}), cream: std({map:tex('#b9ac8c'), roughness:.45, metalness:.3, env:.8}),
    glass: std({color:0x2c3a44, roughness:.12, metalness:.7, env:1.5}), tyre: std({color:0x121212}), metal: std({color:0x565b60, roughness:.4, metalness:.85, env:1}),
    chrome: std({color:0x9a9ea2, roughness:.2, metalness:.95, env:1.2}), lamp: std({color:0x5a4a30, emissive:0xffcf8a, emissiveIntensity:.8}),
    cloth: std({color:0x8a2a20, side:THREE.DoubleSide}), water: std({color:0x0d2230, roughness:.18, metalness:.5, env:.8}), leaf: std({color:0x33401f}), crop: std({color:0x8c7f3a}), hay: std({map:tex('#a88a3c', grain), bump:4}),
    asphalt: std({map:tex('#26282b', null, 10, 3), bump:1.5}), teal: std({map:tex('#2f6266'), bump:1}), pink: std({map:tex('#8a5550'), bump:1}), white: std({map:tex('#a5a195'), bump:1}), blue: std({map:tex('#38506e'), roughness:.4, metalness:.35, env:.9}),
    city: std({map:cityTex(false), emissiveMap:cityTex(true), emissive:0xffffff, emissiveIntensity:.55}),
  };
}

let climb = false;   // windows built while true can be jumped through (never the boarded zombie windows)
let group, batches, chunk = 0;   // chunk: map area being built, so far areas can be culled
const addGeo = (geo, mat) => { const k=chunk+mat.uuid; if(!batches.has(k)) batches.set(k,{mat,list:[]}); batches.get(k).list.push(geo.index?geo.toNonIndexed():geo); };
const boxGeo = (w,h,d,x,y,z,ry=0,c) => bevelBox(w,h,d,c).rotateY(ry).translate(x,y,z);
const box = (w,h,d,x,y,z,m,ry=0) => addGeo(boxGeo(w,h,d,x,y,z,ry), m);
const cyl = (r,h,x,y,z,m,rx=0,rz=0,seg=20) => addGeo(new THREE.CylinderGeometry(r,r,h,seg).rotateX(rx).rotateZ(rz).translate(x,y,z), m);
const ring = (r,t,x,y,z,m,rx=Math.PI/2,ry=0) => addGeo(new THREE.TorusGeometry(r,t,8,26).rotateX(rx).rotateY(ry).translate(x,y,z), m);
const lathe = (pts,x,y,z,m,seg=24) => addGeo(new THREE.LatheGeometry(pts.map(p=>new THREE.Vector2(p[0],p[1])),seg).translate(x,y,z), m);
function collide(x0,x1,z0,z1,h=3,y0=0) { const c={x0,x1,z0,z1,h,y0}; colliders.push(c); return c; }
function solid(w,h,d,x,y,z,m) { box(w,h,d,x,y,z,m); return collide(x-w/2,x+w/2,z-d/2,z+d/2,y+h/2,Math.max(0,y-h/2)); }
const add = o => { group.add(o); return o; };
const place = (o,x,y,z,ry=0) => { o.position.set(x,y,z); o.rotation.y=ry; return add(o); };

// straight wall along x or z with gaps [centre, width, 'window'|'door'], dressed with coping, skirting and frames
function wall(axis, at, from, to, gaps, mat, h=3, oy=0, cope=true) {
  let s = from; const fence = mat===M.wood, trim = fence ? M.wood : mat===M.stone||mat===M.sand ? mat : M.concrete;
  const put = (a,b,hh,y,t,m,c) => axis==='x' ? addGeo(boxGeo(b-a,hh,t,(a+b)/2,y+oy,at,0,c),m) : addGeo(boxGeo(t,hh,b-a,at,y+oy,(a+b)/2,0,c),m);
  const seg = (a,b,hh,y) => put(a,b,hh,y,fence?.16:.4,mat,.004);
  const col = (a,b,hh) => axis==='x' ? collide(a,b,at-.2,at+.2,hh+oy,oy) : collide(at-.2,at+.2,a,b,hh+oy,oy);
  const base = (a,b) => { if (b-a>.1) { if (fence) { for (const y of [.45,h-.45]) put(a,b,.14,y,.26,mat,.03); for (let p=a+.1;p<=b;p+=Math.max(1.4,(b-a-.2)/Math.max(1,Math.round((b-a)/2))-.001)) put(p-.1,p+.1,h+.18,(h+.18)/2,.3,mat,.04); } else put(a,b,.24,.12,.47,trim,.035); } };
  for (const [c,w,kind] of [...gaps].sort((p,q)=>p[0]-q[0])) {
    const a=c-w/2, b=c+w/2; seg(s,a,h,h/2); base(s,a); col(s,a,h); s=b;
    if (h>2.4) { seg(a,b,h-2.3,2.3+(h-2.3)/2); put(a-.16,b+.16,.17,2.3,.5,M.wood,.03); }
    for (const e of [a,b]) put(e-.07,e+.07,2.3,1.15,.48,M.wood,.03);
    if (kind==='window') { if (climb) map.vaults.push({axis,at,a,b,y:oy}); seg(a,b,.85,.425); if (!fence) base(a,b); put(a-.14,b+.14,.1,.88,.56,fence?M.wood:M.concrete,.03); col(a,b,.85); }
  }
  seg(s,to,h,h/2); base(s,to); col(s,to,h);
  if (!fence && cope) for (let a=from;a<to-.01;) { const b=Math.min(to,a+rand(1.3,2.1)); put(a+.008,b-.008,.16,h+.06+rand(-.015,.015),.54,trim,.045); a=b; }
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
  // rounded vending machine: arched cabinet, glowing tube around the front, bottle window, chrome feet
  const shape = roundRect(1,1.95,[.06,.06,.42,.42]), mesh = (geo,m,x=0,y=0,z=0) => { const o=new THREE.Mesh(geo,m); o.position.set(x,y,z); g.add(o); return o; };
  mesh(extrude(shape,.68,.06,12,3), std({color:k.color, roughness:.32, metalness:.35, env:.9}),0,.06).castShadow=true;
  mesh(extrude(roundRect(.86,1.72,[.05,.05,.36,.36]),.05,.02,12), M.chrome,0,.17,.335);
  mesh(extrude(roundRect(.8,1.64,[.04,.04,.33,.33]),.05,.012,12), std({color:new THREE.Color(k.color).multiplyScalar(.45), roughness:.4, metalness:.3, env:.6}),0,.21,.35);
  const s = sign(k.name.toUpperCase(), k.price+' pts', '#'+new THREE.Color(k.color).offsetHSL(0,0,.25).getHexString(), .7,.4); s.position.set(0,1.42,.379); g.add(s);
  const pts = roundRect(.92,1.8,[.04,.04,.38,.38],.14).getSpacedPoints(60).map(p=>new THREE.Vector3(p.x,p.y,.362));
  const glow = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.slice(0,-1),true),90,.016,8,true), new THREE.MeshStandardMaterial({color:0x222222, emissive:k.color, emissiveIntensity:0})); g.add(glow);
  mesh(extrude(roundRect(.62,.52,.05),.03,.008), M.glass,0,.55,.375);
  for (let i=0;i<5;i++) { const b=new THREE.Mesh(new THREE.LatheGeometry([[0,0],[.036,0],[.038,.12],[.014,.19],[.016,.235],[0,.235]].map(p=>new THREE.Vector2(...p)),14), std({color:k.color, roughness:.2, metalness:.2, env:1})); b.position.set(-.22+i*.11,.62,.395); g.add(b); }
  for (const a of [-.38,.38]) for (const b of [-.24,.24]) mesh(new THREE.CylinderGeometry(.045,.055,.08,14), M.chrome,a,.04,b);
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
  ps.add(new THREE.Mesh(extrude(roundRect(.9,1.1,.08,-.55),.2,.03), M.metal));
  for (const [a,b] of [[-.36,-.46],[.36,-.46],[-.36,.46],[.36,.46]]) { const o=new THREE.Mesh(new THREE.SphereGeometry(.025,12,8), M.chrome); o.position.set(a,b,.1); ps.add(o); }
  for (const a of [-.25,.25]) { const o=new THREE.Mesh(new THREE.CylinderGeometry(.03,.03,1.3,12), M.chrome); o.position.set(a,-1.1,-.02); ps.add(o); }
  const lever = new THREE.Group(); lever.position.set(0,0,.13); lever.rotation.x=.7; ps.add(lever);
  { const rod=new THREE.Mesh(new THREE.CapsuleGeometry(.025,.42,6,12), M.chrome), knob=new THREE.Mesh(new THREE.SphereGeometry(.065,18,12), std({color:0xb02018, roughness:.3, env:.8})), hub=new THREE.Mesh(new THREE.CylinderGeometry(.09,.09,.16,18).rotateZ(Math.PI/2), M.tyre); rod.position.y=.2; knob.position.y=.44; lever.add(rod,knob,hub); }
  const s = sign('MAIN POWER','','#ffd23f',1.1,.3); s.position.y=.8; ps.add(s);
  place(ps,x,1.35,z,ry); map.lever = lever;
  map.stations.push({type:'power', ...front(x,z,ry,.7)});
}
function forge(x,z,ry) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(boxGeo(1.5,.9,.9,0,.45,0), M.stone); b.castShadow=true; g.add(b);
  const hood = new THREE.Mesh(new THREE.LatheGeometry([[.72,0],[.74,.06],[.6,.28],[.34,.55],[.24,.75],[.22,1.4]].map(p=>new THREE.Vector2(...p)),28), M.rust); hood.material.side=THREE.DoubleSide; hood.position.y=1.72; hood.scale.z=.72; g.add(hood);
  for (const sx of [-.62,.62]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.045,.055,.95,14), M.metal); p.position.set(sx,1.35,-.2); g.add(p); }
  { const anvil=new THREE.Mesh(extrude(roundPoly([[-.3,.2],[-.1,.12],[-.08,.05],[-.14,0],[.14,0],[.08,.05],[.1,.12],[.2,.13],[.2,.22],[-.12,.22]],.02),.13,.02), M.metal); anvil.position.set(.5,.92,.2); anvil.castShadow=true; g.add(anvil); }
  const fire = new THREE.Mesh(blob(.3,3,.3,4).scale(1.35,.3,.75), new THREE.MeshStandardMaterial({color:0x220800, emissive:0xff6a1a, emissiveIntensity:0})); fire.position.y=.93; g.add(fire);
  const s = sign('IRON FORGE', PRICE.forge+' pts · upgrade', '#ff9a4a', 1.3,.45); s.position.set(0,.55,.46); g.add(s);
  place(g,x,0,z,ry); collide(x-.75,x+.75,z-.6,z+.6,.95);
  map.glows.push(fire);
  map.stations.push({type:'forge', price:PRICE.forge, ...front(x,z,ry,1.05)});
}
function crateAt(x,z) { // faces +z
  const cg = new THREE.Group(), gold = std({color:0xa8842c, roughness:.32, metalness:.85, env:1});
  cg.add(new THREE.Mesh(boxGeo(1.6,.55,.75,0,.28,0), M.wood));
  const lid = new THREE.Group(); lid.position.set(0,.56,-.375); lid.add(new THREE.Mesh(boxGeo(1.64,.14,.78,0,.07,.39), M.wood));
  for (const sx of [-.65,0,.65]) { const a=new THREE.Mesh(bevelBox(.09,.57,.79),gold); a.position.set(sx,.28,0); cg.add(a); const b=new THREE.Mesh(bevelBox(.09,.16,.81),gold); b.position.set(sx,.07,.39); lid.add(b); }
  cg.add(lid); const q=sign('?','','#f1c45a',.4,.4); q.position.set(0,.28,.4); cg.add(q);
  cg.traverse(o=>{if(o.isMesh)o.castShadow=true;});
  place(cg,x,0,z); collide(x-.8,x+.8,z-.4,z+.4,.7);
  map.crate = {lid, x, z};
  map.stations.push({type:'crate', price:PRICE.crate, x, z:z+.85});
}
function door(x, z, w, price, zone, mat, label='SHUTTER', axis='x') {
  const dm = new THREE.Mesh(boxGeo(w,2.3,.18,0,0,0), mat); dm.position.set(x,1.15,z); if (axis==='z') dm.rotation.y=Math.PI/2; dm.castShadow=true;
  for (const [s,ry] of [[1,0],[-1,Math.PI]]) { const t = sign(label, price+' pts','#e0913f',1.4,.5); t.position.set(0,.35,.125*s); t.rotation.y=ry; dm.add(t); }
  for (let i=0;i<9;i++) { const r=new THREE.Mesh(new THREE.CylinderGeometry(.022,.022,w-.06,10).rotateZ(Math.PI/2), mat); r.position.set(0,-1.02+i*.255,.09); dm.add(r); const q=r.clone(); q.position.z=-.09; dm.add(q); }
  add(dm);
  const col = axis==='x' ? collide(x-w/2,x+w/2,z-.2,z+.2,2.3) : collide(x-.2,x+.2,z-w/2,z+w/2,2.3);
  const i = map.doors.length;
  map.doors.push({mesh:dm, col, zone, open:false});
  map.stations.push({type:'door', door:i, price, x, z, r:2});
}
function light(x,y,z,color,i,dist=15) {   // only the lamps nearest the camera get a real light, see updateLamps
  map.lamps.push({x,y,z,color:new THREE.Color(color),base:i,dist});
  addGeo(new THREE.SphereGeometry(.08,12,8).translate(x,y+.02,z), M.lamp);
}
function atmosphere(sky, fog, hemiSky, hemiGround, moonColor, moonI, span) {
  scene.background = new THREE.Color(sky);
  add(new THREE.Mesh(new THREE.SphereGeometry(125,32,20), new THREE.ShaderMaterial({side:THREE.BackSide, depthWrite:false, uniforms:{lo:{value:new THREE.Color(sky)}, hi:{value:new THREE.Color(sky).multiplyScalar(.35)}, mc:{value:new THREE.Color(moonColor)}, md:{value:new THREE.Vector3(-14,26,6).normalize()}, stars:{value:fog>.04?0:1}},
    vertexShader:'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader:'varying vec3 d; uniform vec3 lo,hi,mc,md; uniform float stars; float h(vec3 p){ return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5); } void main(){ vec3 n=normalize(d); vec3 c=mix(lo,hi,smoothstep(.0,.55,n.y)); vec3 g=floor(n*150.); float s=step(.9965,h(g))*(1.-smoothstep(.12,.45,length(fract(n*150.)-.5)))*smoothstep(.12,.4,n.y); c+=vec3(.75,.8,.9)*s*stars*h(g+3.); float m=dot(n,md); c+=mc*(smoothstep(.9985,.9989,m)*.95+pow(max(m,0.),220.)*.22+pow(max(m,0.),18.)*.05); gl_FragColor=vec4(c,1.);\n#include <colorspace_fragment>\n }'}))); scene.fog = new THREE.FogExp2(sky, fog);
  add(new THREE.HemisphereLight(hemiSky, hemiGround, 1.15));
  const moon = new THREE.DirectionalLight(moonColor, moonI); moon.position.set(-14,26,6); add(moon); add(moon.target); moon.target.position.set(0,0,-2);
  moon.castShadow = true; moon.shadow.mapSize.set(2048,2048); Object.assign(moon.shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:2,far:80}); moon.shadow.bias=-.0004; moon.shadow.normalBias=.04;
  map.moon = moon;
}
const ground = (mat, size=190) => addGeo(new THREE.PlaneGeometry(size,size).rotateX(-Math.PI/2), mat);
const floorPatch = (w,d,x,z,mat,y=0) => addGeo(new THREE.PlaneGeometry(w,d).rotateX(-Math.PI/2).translate(x,y+.012,z), mat);
const barrel = (x,z) => { lathe([[0,0],[.4,0],[.42,.03],[.42,.36],[.44,.39],[.42,.42],[.42,.7],[.44,.73],[.42,.76],[.42,1.07],[.4,1.1],[.38,1.07],[0,1.07]],x,0,z,M.rust,26); cyl(.05,.03,x+.2,1.09,z,M.metal); collide(x-.42,x+.42,z-.42,z+.42,1.1); };
const crateBox = (x,z,s) => { solid(s*.94,s*.94,s*.94,x,s/2,z,M.wood); for (const a of [-1,1]) for (const b of [-1,1]) { const e=s/2-.045; box(.1,s,.1,x+a*e,s/2,z+b*e,M.wood); for (const y of [.05,s-.05]) { box(s,.1,.1,x,y,z+a*e,M.wood); box(.1,.1,s,x+a*e,y,z,M.wood); } } };
const rubble = (n,x0,x1,z0,z1,a,b) => { for (let i=0;i<n;i++) addGeo(blob(rand(.04,.17),1,.4).scale(1.2,.45,1).translate(rand(x0,x1),.02,rand(z0,z1)), Math.random()<.5?a:b); };

function bus(x,z,ry,bodyMat) {
  const q = new THREE.Matrix4().makeRotationY(ry).setPosition(x,0,z), put = (g,m) => addGeo(g.applyMatrix4(q), m);
  const side = (g,sx,y,z) => g.rotateY(sx*Math.PI/2).translate(sx*1.235,y,z);
  put(extrude(roundRect(2.5,2.3,[.14,.14,.42,.42],.52),7.2,.2,10,4), bodyMat);
  put(extrude(roundRect(2.52,.1,.04,1.62),7.1,.04), M.cream); put(extrude(roundRect(2.52,.07,.03,1.06),7.1,.03), M.cream); put(extrude(roundRect(1.9,.12,.05,2.8),6.2,.05), M.cream);
  for (const sx of [-1,1]) { for (let i=0;i<5;i++) { const z=-2.75+i*1.17; if (sx>0&&i===4) continue; put(side(extrude(roundRect(1.04,.8,.12,-.4),.06,.015),sx,2.14,z), M.chrome); put(side(extrude(roundRect(.96,.72,.1,-.36),.075,.01),sx,2.14,z), M.glass); }
    put(side(extrude(roundRect(.8,.62,.12,-.31),.07,.012),sx,2.14,3.0), M.glass); }
  put(side(extrude(roundRect(.86,1.92,.1,-.96),.07,.02),1,1.6,1.93), M.chrome); put(side(extrude(roundRect(.36,1.76,.07,-.88),.085,.01),1,1.6,1.73), M.glass); put(side(extrude(roundRect(.36,1.76,.07,-.88),.085,.01),1,1.6,2.13), M.glass);
  for (const sz of [-1,1]) { put(extrude(roundRect(2.1,.86,.18,1.68),.06,.02).translate(0,0,sz*3.59), M.glass); put(extrude(roundRect(2.54,.26,.1,.5),.2,.06).translate(0,0,sz*3.6), M.chrome);
    for (const sx of [-.92,.92]) { put(new THREE.CylinderGeometry(.16,.16,.1,24).rotateX(Math.PI/2).translate(sx,1.12,sz*3.58), M.chrome); put(new THREE.SphereGeometry(.13,18,12).scale(1,1,.4).translate(sx,1.12,sz*3.63), sz>0?M.lamp:M.cloth); } }
  put(extrude(roundRect(1.5,.24,.06,2.52),.08,.02).translate(0,0,3.6), M.tyre);
  for (const sx of [-1,1]) { put(new THREE.CylinderGeometry(.62,.62,.12,28).rotateZ(Math.PI/2).translate(sx*1.2,.62,-2.35), M.tyre); put(new THREE.CylinderGeometry(.62,.62,.12,28).rotateZ(Math.PI/2).translate(sx*1.2,.62,2.75-.1), M.tyre);
    for (const sz of [-2.35,2.65]) { put(new THREE.TorusGeometry(.36,.14,12,28).rotateY(Math.PI/2).translate(sx*1.17,.5,sz), M.tyre); put(new THREE.LatheGeometry([[0,.09],[.1,.09],[.13,.03],[.24,.03],[.27,.07],[.29,0]].map(p=>new THREE.Vector2(...p)),24).rotateZ(-sx*Math.PI/2).translate(sx*1.25,.5,sz), M.chrome); }
    put(new THREE.CapsuleGeometry(.045,.22,6,12).translate(sx*1.42,2.05,3.62), M.tyre); }
  const c=Math.cos(ry), s=Math.sin(ry), hw=Math.abs(c)*1.3+Math.abs(s)*3.65, hd=Math.abs(s)*1.3+Math.abs(c)*3.65;
  collide(x-hw,x+hw,z-hd,z+hd,2.8);
}
// random point outside the playable rectangle, lo..hi metres from its edge
function outside(lo, hi) {
  const [x0,x1,z0,z1]=map.bounds, w=x1-x0, d=z1-z0, t=rand(0,2*(w+d)), o=rand(lo,hi);
  return t<w ? [x0+t,z0-o] : t<w+d ? [x1+o,z0+t-w] : t<2*w+d ? [x1-(t-w-d),z1+o] : [x0-o,z1-(t-2*w-d)];
}
function skyline(b) { for (let i=0;i<54;i++) { const [x,z]=outside(13,24), h=rand(6,16), w=rand(4,8), d=rand(4,7); box(w,h,d,x,h/2,z,M.city); if (i%3===0) cyl(rand(.8,1.3),1.6,x,h+.8,z,b); } }

/* ---- buildings you can walk into ---- */
const pole = (x,z,y0,y1,r=.03,m=M.metal) => cyl(r,y1-y0,x,(y0+y1)/2,z,m,0,0,10);
function lootTable(x, z, y, pool) {
  box(1.5,.07,.65,x,y+.8,z,M.wood); for (const a of [-.62,.62]) for (const b of [-.22,.22]) box(.08,.78,.08,x+a,y+.39,z+b,M.wood);
  collide(x-.75,x+.75,z-.33,z+.33,y+.84,y);
  map.stations.push({type:'loot', loot:map.loots.length, x, z, y, r:1.5}); map.loots.push({x, y:y+1.08, z, pool});
}
function shelf(x, z, y, len=2.2, goods=true) {   // runs along z
  for (const b of [-len/2,len/2]) box(.42,1.9,.06,x,y+.95,z+b,M.metal);
  for (let i=0;i<4;i++) { box(.42,.05,len,x,y+.12+i*.56,z,M.metal); if (goods&&i<3) for (let k=-len/2+.2;k<len/2-.15;k+=rand(.2,.42)) { const h=rand(.14,.36), m=[M.orange,M.cream,M.teal,M.cloth,M.wood,M.blue][Math.random()*6|0]; Math.random()<.5 ? cyl(rand(.05,.09),h,x+rand(-.08,.08),y+.15+i*.56+h/2,z+k,m,0,0,12) : box(.2,h,.16,x+rand(-.08,.08),y+.15+i*.56+h/2,z+k,m); } }
  collide(x-.21,x+.21,z-len/2,z+len/2,y+1.9,y);
}
function counter(x, z, y, w=2.4) { box(w,.95,.6,x,y+.475,z,M.wood); box(w+.14,.07,.74,x,y+.98,z,M.concrete); addGeo(extrude(roundRect(.42,.3,.04),.05,.015).translate(x+w*.25,y+1.05,z),M.tyre); collide(x-w/2,x+w/2,z-.3,z+.3,y+1,y); }
function bed(x, z, y) { box(1.1,.3,2,x,y+.22,z,M.wood); addGeo(extrude(roundRect(1.02,.22,.09),1.9,.05).translate(x,y+.36,z),M.cream); addGeo(extrude(roundRect(1.06,.12,.05),1.2,.04).translate(x,y+.52,z+.36),M.teal); box(1.1,.9,.08,x,y+.45,z-1,M.wood); collide(x-.55,x+.55,z-1.02,z+1,y+.6,y); }
function sofa(x, z, y) { addGeo(extrude(roundRect(1.9,.42,.1),.8,.05).translate(x,y+.04,z),M.cloth); addGeo(extrude(roundRect(1.9,.85,.12),.2,.05).translate(x,y+.08,z-.36),M.cloth); for (const a of [-.9,.9]) addGeo(extrude(roundRect(.22,.62,.09),.8,.05).translate(x+a,y+.04,z),M.cloth); collide(x-1.02,x+1.02,z-.48,z+.42,y+.85,y); }

/* flight of stairs along z, low end at za. Enclosed below, railed above. Walkable surface is a smooth ramp. */
const RUN=4.8, SW=1.7;
function stairs(x0, za, y, side, inner) {   // side: 1 = the open long side faces +x
  const x1=x0+SW, zb=za+RUN, xo=side>0?x1+.05:x0-.05, xc=(x0+x1)/2;
  for (let i=0;i<16;i++) box(SW,.2,.36,xc,y+(i+1)*.2-.1,za+(i+.5)*.3,M.concrete);
  map.surfaces.push({x0,x1,z0:za,z1:zb,y0:y,y1:y+FLOOR});
  box(.1,FLOOR-.2,RUN-.1,xo,y+(FLOOR-.2)/2,za+RUN/2+.05,inner); collide(xo-.05,xo+.05,za+.1,zb,y+2.8,y);
  box(SW+.1,FLOOR-.2,.1,xc,y+(FLOOR-.2)/2,zb+.05,inner); collide(x0,x1,zb,zb+.1,y+2.8,y);
  for (let i=0;i<4;i++) collide(x0,x1,za+i*RUN/4,za+(i+1)*RUN/4,y+(i+.5)*FLOOR/4,y).ray=true;
  const t=y+FLOOR;   // railing round the hole
  for (let k=0;k<=5;k++) pole(xo,za+k*RUN/5,t,t+1); for (let k=0;k<3;k++) pole(x0+k*SW/2,za-.05,t,t+1);
  for (const h of [.5,1]) { box(.06,.06,RUN,xo,t+h,za+RUN/2,M.wood); box(SW,.06,.06,xc,t+h,za-.05,M.wood); }
  collide(xo-.05,xo+.05,za,zb,t+1.05,t); collide(x0,x1,za-.1,za,t+1.05,t);
}
const edge = (x0,x1,z0,z1,y) => { for (const z of [z0,z1]) map.vaults.push({axis:'x',at:z,a:x0,b:x1,y}); for (const x of [x0,x1]) map.vaults.push({axis:'z',at:x,a:z0,b:z1,y}); };   // low roof wall: can be jumped
/* kind: shop | home | office | hall. face: z side with the main door (-1 or 1). roof: the terrace can be reached. */
function building(x0, x1, z0, z1, {name, levels=2, roof=false, mat, inner=M.white, kind='shop', face=1, glow=0xffc58a}) {
  const xc=(x0+x1)/2, zc=(z0+z1)/2, flights=levels-1+(roof?1:0), wide=x1-x0;
  floorPatch(wide,z1-z0,xc,zc,M.floor); climb=true;
  for (let k=0;k<levels;k++) {
    const y=k*FLOOR, win=wide>11?[[xc-3.6,1.5,'window'],[xc+3.6,1.5,'window']]:[[xc+3.1,1.4,'window']];
    for (const z of [z0,z1]) wall('x',z,x0-.2,x1+.2, k ? [...win,[xc,1.5,'window']] : [...win,[xc,2.1,'door']], mat, FLOOR-.2, y, false);
    wall('z',x0,z0,z1, k?[[z1-2,1.5,'window']]:[], mat, FLOOR-.2, y, false);
    wall('z',x1,z0,z1, k%2?[]:[[zc+2.6,1.5,'window']], mat, FLOOR-.2, y, false);
    light(xc+.6,y+2.7,zc,glow,13,13);
  }
  for (let k=1;k<=levels;k++) {   // slabs, with a hole over each flight
    const y=k*FLOOR, open=k<=flights, west=(k-1)%2===0, za=z0+1.8, zb=za+RUN, hx0=west?x0+.2:x1-.2-SW, hx1=hx0+SW, X0=x0-.28, X1=x1+.28, Z0=z0-.28, Z1=z1+.28;
    const parts = open ? [west?[hx1,X1,Z0,Z1]:[X0,hx0,Z0,Z1], west?[X0,hx1,Z0,za]:[hx0,X1,Z0,za], west?[X0,hx1,zb,Z1]:[hx0,X1,zb,Z1]] : [[X0,X1,Z0,Z1]];
    for (const [a,b,c,d] of parts) { box(b-a,.2,d-c,(a+b)/2,y-.1,(c+d)/2,M.concrete); collide(a,b,c,d,y,y-.2).ray=true;
      if (k<levels) floorPatch(b-a-.5,d-c-.05,(a+b)/2,(c+d)/2,M.floor,y); map.surfaces.push({x0:a,x1:b,z0:c,z1:d,y0:y,y1:y}); }
    if (open) stairs(hx0,za,y-FLOOR,west?1:-1,inner);
  }
  climb=false; const top=levels*FLOOR;
  if (roof) edge(x0,x1,z0,z1,top);
  if (roof) { for (const z of [z0,z1]) wall('x',z,x0-.2,x1+.2,[],mat,1,top); for (const x of [x0,x1]) wall('z',x,z0,z1,[],mat,1,top); cyl(.8,1.5,x0+1.4,top+.95,z1-1.4,M.tyre,0,0,26); for (const a of [-.5,.5]) box(.12,.3,1.4,x0+1.4+a,top+.15,z1-1.4,M.metal); collide(x0+.6,x0+2.2,z1-2.2,z1-.6,top+1.7,top); }
  else { for (const z of [z0,z1]) box(wide+.6,.35,.3,xc,top+.17,z,M.concrete); for (const x of [x0,x1]) box(.3,.35,z1-z0,x,top+.17,zc,M.concrete); for (const a of [0,1]) box(1,.7,.8,xc+a*1.6,top+.35,zc,M.metal); }
  const zf=face>0?z1:z0; place(sign(name,'','#f0c987',3.6,.55), xc,2.74,zf+face*.24, face>0?0:Math.PI);
  box(3.4,.1,1.1,xc,2.42,zf+face*.75,mat===M.brick?M.rust:M.cloth);   // awning over the main door
  // furniture stays clear of doors, stairs and landings
  const zb=face>0?z0:z1, in1=face>0?1:-1;
  if (kind==='hall') { for (const a of [-3.4,3.4]) shelf(xc+a,zc-.4,0,3); crateBox(x1-1.1,z0+1.1,1); crateBox(x1-1.2,z0+2.3,.8); barrel(x0+.9,z1-.9); lootTable(xc+2,z0+.8,0,['smg','ar','shotgun']); lootTable(x0+1.4,z0+.9,0,['ar','shotgun','sniper']); }
  else {
    counter(xc+3,zb+in1*3.4,0); shelf(x1-.5,zc-1.2,0,2.4); if (kind==='home') sofa(xc+.4,zc-.2,0);
    for (let k=1;k<levels;k++) { const y=k*FLOOR; lootTable(xc-1.8,z1-.75,y,k>1?['sniper','lmg']:['ar','shotgun','smg','ar','sniper']);
      if (kind==='home') { bed(xc+1.2,z0+1.6,y); shelf(xc-1.6,zc+.6,y,1.6); } else { counter(xc+.6,zc-.6,y,2); shelf(xc-1.8,zc-1.6,y,1.8); } }
  }
  if (roof) { lootTable(xc,zc+1.4,top,['sniper','lmg','sniper','plasma']); crateBox(xc+1.6,z0+1,.9); light(xc,top+2.6,zc,0xbcd0ff,9,12); pole(xc,zc,top,top+2.6,.05); }
}
function car(x, z, turn, mat) {
  const at=(g,m)=>addGeo((turn?g.rotateY(Math.PI/2):g).translate(x,0,z),m);
  at(extrude(roundPoly([[-2.05,.38],[2.05,.38],[2.12,.72],[1.95,.9],[-1.9,.98],[-2.12,.82]],.12),1.62,.07,6),mat);
  at(extrude(roundPoly([[-1.55,.9],[1.05,.86],[.5,1.38],[-1.15,1.42]],.12),1.42,.06,6),M.glass); at(extrude(roundPoly([[-1.12,1.36],[.48,1.33],[.4,1.45],[-1.05,1.48]],.04),1.4,.04,4),mat);
  for (const a of [-1.3,1.32]) for (const b of [-.8,.8]) { at(new THREE.TorusGeometry(.23,.11,10,22).translate(a,.34,b),M.tyre); at(new THREE.CylinderGeometry(.17,.17,.12,18).rotateX(Math.PI/2).translate(a,.34,b),M.chrome); }
  for (const b of [-.55,.55]) { at(new THREE.SphereGeometry(.11,14,10).scale(.5,1,1).translate(2.12,.68,b),M.lamp); at(bevelBox(.05,.1,.26).translate(-2.13,.76,b),M.cloth); }
  const hx=turn?.92:2.18, hz=turn?2.18:.92; collide(x-hx,x+hx,z-hz,z+hz,1.4);
}
function streetLamp(x, z, sx, color) { pole(x,z,0,4.2,.07); box(1.3,.07,.12,x+sx*.6,4.2,z,M.metal); collide(x-.1,x+.1,z-.1,z+.1,4); light(x+sx*1.1,4.05,z,color,20,16); }

/* 40 x 46 m area on one side of the old map: a road, four buildings, alleys. from..to is the old wall it joins. */
const DU=40, DV=23;
function district(sx, X, e, from, to, T) {
  chunk++; const ux=u=>sx*(X+u), span=(a,b)=>a<b?[a,b]:[b,a], [xa,xb]=span(ux(0),ux(DU));
  floorPatch(DU,5,ux(DU/2),e,T.road); floorPatch(4,2*DV-1,ux(21),e,T.road,.004);
  if (T.road===M.asphalt) for (let u=2;u<DU-1;u+=3.2) if (Math.abs(u-21)>3) floorPatch(1.6,.14,ux(u),e,M.cream,.01);
  wall('z',ux(DU),e-DV,e+DV,[[e,1.9,'window']],T.wall,T.h); for (const v of [-DV,DV]) wall('x',e+v,xa,xb,[[ux(21),1.9,'window']],T.wall,T.h);
  if (from>e-DV) wall('z',sx*X,e-DV,from,[],T.wall,T.h); if (to<e+DV) wall('z',sx*X,to,e+DV,[],T.wall,T.h);
  barrier(ux(DU),e,sx,0,1); barrier(ux(21),e-DV,0,-1,1); barrier(ux(21),e+DV,0,1,1);
  const spots=[[4.5,18,4.5,15],[4.5,18,-15.5,-4.5],[24.5,37.5,4.5,15],[24.5,37.5,-15.5,-4.5]];
  T.list.forEach((b,i)=>{ const [u0,u1,v0,v1]=spots[i], [a,c]=span(ux(u0),ux(u1)); building(a,c,e+v0,e+v1,{face:i%2?1:-1,...b}); });
  for (const [u,v] of [[2,3.2],[20,-3.4],[33,3.3]]) streetLamp(ux(u),e+v,sx,T.lamp);
  for (const [u,v] of [[21,-13],[21,13],[21,6],[13,0],[31,0],[2.2,12],[2.2,-12],[11,18.5],[31,18.5],[11,-19],[31,-19],[39,-8],[39,9]]) map.graves.push({x:ux(u),z:e+v,zone:1});
  for (const [u,v] of [[1.2,17],[2,17.6],[38.6,-20],[19.2,-20.5]]) barrel(ux(u),e+v); for (const [u,v,s] of [[38.4,18.5,1.1],[3.6,-17.5,1],[23,20.6,.9],[14,20,1.2]]) crateBox(ux(u),e+v,s);
  T.props?.(ux,e);
  rubble(70,xa+1,xb-1,e-DV+1,e+DV-1,M.concrete,T.bit||M.rust); chunk++;
}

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
  wall('z',-16,-20,2,[[-9,3.6,'door']],M.brick); wall('z',16,-20,2,[[-9,3.6,'door']],M.brick);
  wall('x',-20,-16.2,16.2,[[0,1.9,'window']],M.brick); wall('x',2,-16.2,-8.2,[],M.brick); wall('x',2,8.2,16.2,[],M.brick);
  place(sign('ORANGE CITY BUS DEPOT','Platform 1 — 4','#e0913f',5,1), 0,3.6,1.75, Math.PI); box(5.2,1.2,.15,0,3.6,1.9,M.wood);
  bus(-9,-12,0,M.orange); bus(8.5,-14.5,Math.PI/2,M.cream); bus(11,-3.5,0,M.orange);
  solid(3,1,1,-11.5,.5,-3.4,M.wood); box(3.2,.08,1.2,-11.5,1.04,-3.4,M.metal);
  for (const x of [-13,-10]) for (const z of [-4.2,-2.6]) cyl(.05,2.4,x,1.2,z,M.metal);
  addGeo(new THREE.PlaneGeometry(3.4,2.2,8,1).rotateX(-Math.PI/2+.12).translate(-11.5,2.42,-3.4), M.cloth);
  for (let i=0;i<5;i++) lathe([[0,0],[.06,0],[.085,.06],[.07,.15],[.05,.17],[.055,.2]],-12.6+i*.35,1.08,-3.3,i%2?M.chrome:M.rust,18);
  for (let i=0;i<4;i++) { cyl(.17,.05,-12.6+i*.75,.52,-2.1,M.wood); cyl(.03,.5,-12.6+i*.75,.25,-2.1,M.metal); }
  place(sign('HOT TEA','Corner Tea Stall','#d8b25a',1.8,.5), -11.5,2.1,-2.55);
  for (const x of [-4.5,4.5]) { box(.5,.14,9,x,.07,-10,M.concrete); for (const z of [-14,-6]) { cyl(.06,3.2,x,1.6,z,M.metal); box(1.6,.06,.06,x,3.2,z,M.metal); collide(x-.12,x+.12,z-.12,z+.12,3); } }
  for (const [x,z] of [[-14.5,-18.5],[-13.6,-18.8],[14.5,.6],[14.6,-.4]]) barrel(x,z);
  for (const [x,z,s] of [[-14.6,.6,1.1],[-13.4,.8,.8],[6.8,12.9,.9],[13,-18.6,1.2]]) crateBox(x,z,s);
  rubble(90,-15,15,-19,1,M.concrete,M.rust); skyline(M.concrete);
  barrier(-8,8,-1,0,0); barrier(8,8,1,0,0); barrier(0,14,0,1,0); barrier(0,-20,0,-1,1);
  door(0,2,2.5,500,1,M.rust);
  const gate=(x,t,sub)=>{ for (const s of [1,-1]) place(sign(t,sub,'#8fd0c0',3,.6), x+s*.24,2.68,-9, s*Math.PI/2); };
  gate(-16,'MARKET ROAD','shops, hotel, cinema'); gate(16,'STATION ROAD','police, garage, flats');
  district(-1,16,-9,-20,2,{road:M.asphalt,wall:M.brick,h:3,lamp:0xffc680, props:(u,e)=>{ car(u(10),e+1.4,false,M.blue); car(u(29),e-1.3,false,M.cream); car(u(21.2),e+17,true,M.orange); },
    list:[{name:'CITY HOTEL',levels:2,roof:true,mat:M.plaster,kind:'home'},{name:'MEDICAL STORE',levels:2,mat:M.teal,kind:'shop'},{name:'GALAXY CINEMA',levels:2,mat:M.pink,kind:'office'},{name:'SUPER MARKET',levels:1,mat:M.white,kind:'hall'}]});
  district(1,16,-9,-20,2,{road:M.asphalt,wall:M.brick,h:3,lamp:0xffc680, props:(u,e)=>{ car(u(11),e-1.4,false,M.white); car(u(21),e-16.5,true,M.blue); bus(u(30),e+1.2,Math.PI/2,M.cream); },
    list:[{name:'POLICE STATION',levels:2,mat:M.white,kind:'office',glow:0xcfe0ff},{name:'CITY GARAGE',levels:1,mat:M.brick,kind:'hall'},{name:'SUNRISE FLATS',levels:2,roof:true,mat:M.pink,kind:'home'},{name:'GUN HOUSE',levels:2,mat:M.plaster,kind:'shop'}]});
  chunk=0;
  wallbuy('smg',-7.8,4.6,Math.PI/2); wallbuy('ar',4.6,13.8,Math.PI); wallbuy('shotgun',-15.8,-4,Math.PI/2);
  perk('jaan',7.35,3.6,-Math.PI/2); perk('uth',-7.35,11.4,Math.PI/2);
  perk('haath',-15.3,-15,Math.PI/2); perk('aag',15.3,-6,-Math.PI/2); perk('kadam',-5,-19.3,0); perk('bandook',9,-19.3,0); perk('kavach',15.3,-12,-Math.PI/2);
  power(15.7,-16,-Math.PI/2); crateAt(3.6,-19.2); forge(-15,-12.5,Math.PI/2);
  light(0,2.7,9,0xffa95a,14); light(-11.5,2.1,-3.4,0xffb366,9); light(-4.5,3,-14,0xffc680,16); light(4.5,3,-6,0xffc680,16);
}

function jail() {
  atmosphere(0x0f1a26, .03, 0x7d98c4, 0x26282c, 0xa8c4ff, 1.6, 26);
  addGeo(new THREE.PlaneGeometry(300,240).rotateX(-Math.PI/2).translate(0,-.3,0), M.water);
  addGeo(new THREE.PlaneGeometry(128,58).rotateX(-Math.PI/2).translate(0,0,-1), M.rock);
  floorPatch(20,12,0,12,M.floor); floorPatch(16,10,0,-13,M.floor);
  // cell block (start)
  wall('z',-10,6,18,[[12,1.9,'window']],M.stone,3.2); wall('z',10,6,18,[[12,1.9,'window']],M.stone,3.2);
  wall('x',18,-10.2,10.2,[[0,1.9,'window']],M.stone,3.2); wall('x',6,-10.2,10.2,[[0,2.5,'door']],M.stone,3.2);
  box(20.4,.2,3.5,0,3.3,16.25,M.concrete); box(20.4,.2,2.5,0,3.3,7.2,M.concrete);
  for (const x of [-6,-2.6,2.6,6]) { solid(.25,2.6,2.6,x,1.3,16.6,M.stone); }
  for (let x=-9.6;x<=9.6;x+=.3) if (Math.abs(x)>1.3 && Math.abs(Math.abs(x)-4.3)>.8) cyl(.025,2.5,x,1.25,15.35,M.metal);
  for (const x of [-8,8]) { solid(1.9,.35,.8,x,.3,17.2,M.metal); box(1.8,.12,.7,x,.55,17.2,M.cloth); }
  place(sign('BLOCK C','Iron Jail','#b8c6d8',2,.6), -5,2.5,6.25);
  // courtyard
  wall('z',-18,-8,6,[[-1,3.6,'door']],M.stone,3.4); wall('z',18,-8,6,[[-1,3.6,'door']],M.stone,3.4);
  wall('x',6,-18.2,-10.2,[],M.stone,3.4); wall('x',6,10.2,18.2,[],M.stone,3.4);
  wall('x',-8,-18.2,-8.2,[[-13,1.9,'window']],M.stone,3.4); wall('x',-8,8.2,18.2,[[13,1.9,'window']],M.stone,3.4);
  wall('x',-8,-8.2,8.2,[[0,2.5,'door']],M.stone,3.4);
  // forge room
  wall('z',-8,-18,-8,[[-13,1.9,'window']],M.brick); wall('z',8,-18,-8,[[-13,1.9,'window']],M.brick);
  wall('x',-18,-8.2,8.2,[[0,1.9,'window']],M.brick);
  // watchtowers
  for (const [x,z] of [[-60.5,24],[60.5,24],[-60.5,-26],[60.5,-26]]) { lathe([[1.55,0],[1.45,.4],[1.2,.6],[1.12,5.4],[1.7,5.9],[1.75,6.15],[0,6.15]],x,0,z,M.stone,26); lathe([[1.62,0],[1.62,.8],[1.5,.8],[1.5,0]],x,6.15,z,M.stone,26); for (let i=0;i<6;i++) cyl(.06,1.7,x+Math.cos(i*1.047)*1.45,7.4,z+Math.sin(i*1.047)*1.45,M.wood); lathe([[2.05,0],[2.0,.08],[1.2,.65],[.35,1.35],[.06,1.75],[0,2.1]],x,8.2,z,M.rust,26); addGeo(new THREE.SphereGeometry(.28,16,12).translate(x,7.4,z), M.lamp); }
  // yard props
  for (const x of [-6,6]) solid(3.2,1,1,x,.5,-1,M.stone);
  cyl(.12,7,0,3.5,-1,M.metal); collide(-.15,.15,-1.15,-.85,3); box(1.8,.9,.05,.95,6.4,-1,M.cloth);
  for (const [x,z] of [[-16.5,4.4],[-15.6,4.6],[16.5,-6.4],[9.4,4.6]]) barrel(x,z);
  for (const [x,z,s] of [[16,4.4,1.3],[14.6,4.7,.8],[-16.6,-6.6,1.1],[6.4,-16.8,1],[-6.6,16,.0001]]) if (s>.1) crateBox(x,z,s);
  for (let i=0;i<90;i++) { const [x,z]=outside(3,16); addGeo(blob(rand(.6,2.4),2,.3).scale(1,.75,1).translate(x,-.1,z), M.rock); }
  rubble(70,-17,17,-7,5,M.concrete,M.rust);
  barrier(-10,12,-1,0,0); barrier(10,12,1,0,0); barrier(0,18,0,1,0);
  barrier(-13,-8,0,-1,1); barrier(13,-8,0,-1,1);
  barrier(-8,-13,-1,0,2); barrier(8,-13,1,0,2); barrier(0,-18,0,-1,2);
  door(0,6,2.5,500,1,M.metal,'GATE');
  const gate=(x,t,sub)=>{ for (const s of [1,-1]) place(sign(t,sub,'#b8c6d8',3,.6), x+s*.24,2.74,-1, s*Math.PI/2); };
  gate(-18,'STAFF QUARTERS','hospital, armory'); gate(18,'HARBOR SIDE','docks, lighthouse office');
  district(-1,18,-1,-8,6,{road:M.concrete,wall:M.stone,h:3.4,lamp:0xffd9a0, props:(u,e)=>{ car(u(12),e+1.3,false,M.metal); car(u(21),e+17,true,M.white); },
    list:[{name:'WARDEN HOUSE',levels:2,mat:M.stone,kind:'home'},{name:'PRISON HOSPITAL',levels:2,roof:true,mat:M.white,kind:'office',glow:0xd6f0ff},{name:'ARMORY',levels:2,mat:M.concrete,kind:'shop'},{name:'CANTEEN',levels:1,mat:M.brick,kind:'hall'}]});
  district(1,18,-1,-8,6,{road:M.concrete,wall:M.stone,h:3.4,lamp:0xffd9a0, props:(u,e)=>{ car(u(30),e-1.3,false,M.rust); for (const [a,b,m] of [[11.5,1.2,M.orange],[21,-16,M.blue]]) solid(4.2,2.3,2.2,u(a),1.15,e+b,m); },
    list:[{name:'HARBOR OFFICE',levels:2,roof:true,mat:M.teal,kind:'office'},{name:'BOAT HOUSE',levels:1,mat:M.rust,kind:'hall'},{name:'GUARD BARRACKS',levels:2,mat:M.concrete,kind:'home'},{name:'CONTROL ROOM',levels:2,mat:M.stone,kind:'office',glow:0xcfe0ff}]});
  chunk=0; door(0,-8,2.5,1250,2,M.rust,'FORGE');
  wallbuy('smg',-9.8,8.6,Math.PI/2); wallbuy('shotgun',17.8,3,-Math.PI/2); wallbuy('ar',-17.8,-4.6,Math.PI/2);
  perk('jaan',9.35,8,-Math.PI/2); perk('uth',-9.35,15,Math.PI/2);
  perk('haath',-11,5.3,Math.PI); perk('kadam',11,5.3,Math.PI); perk('aag',-7.3,-16,Math.PI/2); perk('bandook',7.3,-10,-Math.PI/2); perk('kavach',17.3,-5,-Math.PI/2);
  power(-17.7,2.8,Math.PI/2); crateAt(12,-1.5); forge(3.6,-17.1,0);
  light(0,2.9,11,0xcfe0ff,14); light(-9,3.2,-1,0xffd9a0,18,18); light(9,3.2,-1,0xffd9a0,18,18); light(0,2.8,-13,0xff8a3c,16);
}

function farm() {
  atmosphere(0x3a4440, .048, 0xaebfae, 0x343420, 0xd8e4cc, 1.15, 28);
  ground(M.soil, 200); floorPatch(18,12,0,14,M.ground); floorPatch(20,14,0,-14,M.sand);
  const fence = (axis,at,from,to,gaps) => wall(axis,at,from,to,gaps,M.wood,2.3);
  // farmhouse courtyard (start)
  fence('z',-9,8,20,[[14,1.9,'window']]); fence('z',9,8,20,[[14,1.9,'window']]); fence('x',20,-9.2,9.2,[[0,1.9,'window']]);
  wall('x',8,-9.2,9.2,[[0,2.5,'door']],M.brick);
  solid(5,3,2.6,-6,1.5,18.3,M.plaster); addGeo(extrude(roundPoly([[-1.75,0],[1.75,0],[1.75,.12],[0,1.5],[-1.75,.12]],.06),5.7,.05).rotateY(Math.PI/2).translate(-6,2.98,18.3), M.rust); for (const x of [-7.4,-4.6]) { box(.9,.9,.1,x,1.7,16.97,M.glass); box(1.06,.1,.18,x,1.2,16.95,M.wood); box(.07,.9,.14,x,1.7,16.95,M.wood); }
  place(sign('MISTY FARM','Misty Village','#cbd8a8',2,.6), -6,2.2,16.95, Math.PI);
  lathe([[.55,0],[.72,0],[.74,.7],[.8,.74],[.78,.86],[.56,.86],[.55,.3],[0,.3]],5.5,0,17.5,M.stone,28); for (const a of [-.7,.7]) cyl(.05,1.9,5.5+a,.95,17.5,M.wood); cyl(.05,1.5,5.5,1.85,17.5,M.wood,0,Math.PI/2); lathe([[0,0],[.13,0],[.17,.26],[.15,.26],[.12,.03]],5.5,1.15,17.5,M.rust,18); collide(4.8,6.2,16.8,18.2,.8);
  // fields
  fence('z',-22,-6,8,[[1,3.6,'door']]); fence('z',22,-6,8,[[1,3.6,'door']]);
  fence('x',8,-22.2,-9.2,[[-16,1.9,'window']]); fence('x',8,9.2,22.2,[[16,1.9,'window']]);
  fence('x',-6,-22.2,-10.2,[]); fence('x',-6,10.2,22.2,[]); fence('x',-6,-10.2,10.2,[[0,2.5,'door']]);
  for (const [x,z] of [[-12,2],[-9.5,-2.5],[13,3.5],[9,-3]]) { cyl(.74,1.3,x,.7,z,M.hay,0,Math.PI/2,30); for (const o of [-.35,.35]) ring(.745,.018,x+o,.7,z,M.wood,0,Math.PI/2); collide(x-.65,x+.65,z-.75,z+.75,1.4); }
  { // tractor
    collide(15.2,16.8,-3.4,-.6,1.4); collide(15.3,16.7,-1.75,-.65,2.4); const at=(g,m)=>addGeo(g.translate(16,0,-2),m);
    at(extrude(roundRect(.86,.72,[.08,.08,.24,.24],.85),1.9,.12,8,3).translate(0,0,.75), M.cloth); at(extrude(roundRect(.6,.5,.08,.92),.06,.02).translate(0,0,1.71), M.tyre); at(extrude(roundRect(.7,.3,.08,.6),2.6,.06).translate(0,0,.2), M.metal);
    for (const x of [-.55,.55]) for (const z of [-1.35,-.35]) at(new THREE.CylinderGeometry(.035,.035,1.35,12).translate(x,1.85,z), M.tyre); at(extrude(roundRect(1.35,.1,.05,2.5),1.35,.05).translate(0,0,-.85), M.cloth);
    at(extrude(roundRect(.55,.16,.06,1.2),.5,.05).translate(0,0,-1.1), M.tyre); at(extrude(roundRect(.55,.5,.1,1.3),.1,.04).rotateX(-.15).translate(0,0,-1.5), M.tyre); at(new THREE.TorusGeometry(.2,.02,8,24).rotateX(-.9).translate(0,1.62,-.35), M.tyre); at(new THREE.CylinderGeometry(.04,.04,.9,12).translate(.3,1.95,1.2), M.chrome);
    for (const x of [-.3,.3]) at(new THREE.SphereGeometry(.1,16,10).translate(x,1.35,1.7), M.lamp);
    for (const [sx,sz,r] of [[-.85,-1.1,.78],[.85,-1.1,.78],[-.75,1.1,.44],[.75,1.1,.44]]) { at(new THREE.TorusGeometry(r*.76,r*.24,12,30).rotateY(Math.PI/2).translate(sx,r,sz), M.tyre); at(new THREE.CylinderGeometry(r*.55,r*.55,.16,24).rotateZ(Math.PI/2).translate(sx,r,sz), M.orange); for (let i=0;i<18;i++) { const a=i/18*6.283; at(bevelBox(r*.42,.07,.09).rotateX(-a).translate(sx,r+Math.cos(a)*r*.99,sz+Math.sin(-a)*r*.99), M.tyre); } }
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
  const pillar = (x,z,h) => { box(.9,.25,.9,x,.125,z,M.sand); const top=h>2?[[.25,h-.3],[.36,h-.16],[.27,h-.08],[.42,h+.1],[.42,h+.22],[0,h+.22]]:[[.27,h-.15],[.2,h],[0,h-.05]]; lathe([[.4,0],[.4,.1],[.3,.2],[.34,.28],[.27,.36],[.25,h*.45],[.29,h*.5],[.25,h*.55],...top],x,.25,z,M.sand,16); collide(x-.4,x+.4,z-.4,z+.4,h); };
  for (const [x,z,h] of [[-4,-10,2.6],[4,-10,1.3],[-4,-14,1.8],[4,-14,2.6],[-7,-18,2.6],[7,-18,1]]) pillar(x,z,h);
  box(5,.5,4,0,.25,-19.4,M.sand); collide(-2.5,2.5,-21.4,-17.4,.5);
  { // sanctum: curved ribbed tower with a stone finial and a dark doorway
    box(3.2,2,2.6,0,1.5,-20,M.sand); for (const x of [-1.5,1.5]) lathe([[.2,0],[.2,.12],[.13,.2],[.13,1.6],[.2,1.72],[.24,1.9]],x,.5,-18.75,M.sand,16);
    const g=new THREE.LatheGeometry([[1.62,0],[1.66,.14],[1.5,.24],[1.5,.5],[1.42,1],[1.22,1.7],[.9,2.4],[.52,2.95],[.45,3.05],[.62,3.15],[.62,3.3],[.3,3.42],[.12,3.6],[.16,3.75],[0,4]].map(p=>new THREE.Vector2(...p)),64), p=g.attributes.position;
    for (let i=0;i<p.count;i++) { const a=Math.atan2(p.getZ(i),p.getX(i)), k=1+.045*Math.cos(a*16); p.setX(i,p.getX(i)*k); p.setZ(i,p.getZ(i)*k*.82); } g.computeVertexNormals(); addGeo(g.translate(0,2.5,-20), M.sand);
    addGeo(extrude(roundRect(1.1,1.65,[.02,.02,.5,.5],.5),.12,.02,12).translate(0,0,-18.68), M.tyre); addGeo(new THREE.TorusGeometry(.56,.07,8,24,Math.PI).translate(0,1.62,-18.66), M.sand); }
  for (let i=0;i<14;i++) { const x=rand(-9,9), z=rand(-21,-8); if (Math.abs(x)>2.6) addGeo(blob(rand(.2,.42),1,.35).scale(1.2,.6,1).translate(x,.08,z), M.sand); }
  for (let i=0;i<110;i++) { const [x,z]=outside(4,16), h=rand(1.6,3); lathe([[.34,0],[.2,.4],[.15,h],[.08,h+.8]],x,0,z,M.wood,8); const k=rand(1,1.8); for (let j=0;j<3;j++) addGeo(blob(k*rand(.65,.95),2,.4).translate(x+rand(-.8,.8)*k,h+.6+j*.55*k,z+rand(-.8,.8)*k), M.leaf); }
  rubble(80,-21,21,-5,7,M.hay,M.leaf);
  barrier(-9,14,-1,0,0); barrier(9,14,1,0,0); barrier(0,20,0,1,0);
  barrier(-16,8,0,1,1); barrier(16,8,0,1,1);
  barrier(-10,-14,-1,0,2); barrier(10,-14,1,0,2); barrier(-6,-22,0,-1,2); barrier(6,-22,0,-1,2);
  door(0,8,2.5,500,1,M.wood,'FARM GATE');
  for (const [x,t] of [[-22,'VILLAGE'],[22,'OLD MILL']]) for (const s of [1,-1]) place(sign(t,'','#cbd8a8',2.4,.5), x+s*.24,2.6,1, s*Math.PI/2);
  district(-1,22,1,-6,8,{road:M.ground,wall:M.wood,h:2.3,lamp:0xffb060,bit:M.leaf, props:(u,e)=>{ car(u(21),e+17,true,M.rust); cyl(.74,1.3,u(12),.7,e+1.4,M.hay,0,Math.PI/2,30); collide(u(12)-.65,u(12)+.65,e+.65,e+2.15,1.4); },
    list:[{name:'VILLAGE HOUSE',levels:2,mat:M.plaster,kind:'home'},{name:'GENERAL STORE',levels:2,mat:M.teal,kind:'shop'},{name:'OLD MANSION',levels:2,roof:true,mat:M.brick,kind:'home'},{name:'GRAIN BARN',levels:1,mat:M.rust,kind:'hall'}]});
  district(1,22,1,-6,8,{road:M.ground,wall:M.wood,h:2.3,lamp:0xffb060,bit:M.leaf, props:(u,e)=>{ car(u(31),e+1.3,false,M.cloth); for (const [a,b] of [[10,-1.4],[21,-17]]) { cyl(.74,1.3,u(a),.7,e+b,M.hay,0,Math.PI/2,30); collide(u(a)-.65,u(a)+.65,e+b-.75,e+b+.75,1.4); } },
    list:[{name:'FLOUR MILL',levels:2,roof:true,mat:M.sand,kind:'office'},{name:'TOOL SHED',levels:1,mat:M.rust,kind:'hall'},{name:'VILLAGE SCHOOL',levels:2,mat:M.pink,kind:'office'},{name:'HUNTER LODGE',levels:2,mat:M.brick,kind:'shop'}]});
  chunk=0; door(0,-6,2.5,1250,2,M.wood,'TEMPLE');
  wallbuy('smg',-8.8,10.6,Math.PI/2); wallbuy('shotgun',-21.8,-3.4,Math.PI/2); wallbuy('ar',9.8,-9,-Math.PI/2);
  perk('jaan',8.3,10,-Math.PI/2); perk('uth',-8.3,15.9,Math.PI/2);
  perk('haath',-19,-5.2,0); perk('kadam',21.3,5,-Math.PI/2); perk('aag',-21.3,5,Math.PI/2); perk('bandook',-9.3,-19,Math.PI/2); perk('kavach',9.3,-19,-Math.PI/2);
  power(20,-5.7,0); crateAt(-9,6); forge(5,-7.1,Math.PI);
  light(0,2.8,13,0xffb060,16); light(-14,3,2,0xc8e0c0,14,18); light(14,3,2,0xc8e0c0,14,18); light(0,3.4,-13,0xff9a4a,20,18);
}

// one big hotel in a walled yard: three storeys and a roof, inner stairs, two fire escapes, balconies, windows everywhere
function slab(x0,x1,z0,z1,y,hole,top) {
  for (const [a,b,c,d] of hole ? [[x0,hole[0],z0,z1],[hole[1],x1,z0,z1],[hole[0],hole[1],z0,hole[2]],[hole[0],hole[1],hole[3],z1]] : [[x0,x1,z0,z1]]) {
    box(b-a,.2,d-c,(a+b)/2,y-.1,(c+d)/2,M.concrete); collide(a,b,c,d,y,y-.2).ray=true; map.surfaces.push({x0:a,x1:b,z0:c,z1:d,y0:y,y1:y}); if (top) floorPatch(b-a,d-c,(a+b)/2,(c+d)/2,top,y);
  }
}
function rail(axis, at, a, b, y) {
  const n=Math.max(1,Math.round((b-a)/1.6)), X=axis==='x'; for (let i=0;i<=n;i++) { const t=a+(b-a)*i/n; X?pole(t,at,y,y+1):pole(at,t,y,y+1); }
  for (const h of [.35,.68,1]) X ? box(b-a,.05,.05,(a+b)/2,y+h,at,M.metal) : box(.05,.05,b-a,at,y+h,(a+b)/2,M.metal);
  X ? collide(a,b,at-.05,at+.05,y+1.05,y) : collide(at-.05,at+.05,a,b,y+1.05,y); map.vaults.push({axis,at,a,b,y});
}
function hotel() {
  atmosphere(0x2a2130, .02, 0xa892b4, 0x3a2a20, 0xffcfa8, 1.6, 26);
  ground(M.ground); floorPatch(7,13,0,17.5,M.asphalt); floorPatch(50,4.5,0,20.8,M.asphalt,.004);
  wall('x',24,-28.2,28.2,[[-13,1.9,'window'],[13,1.9,'window']],M.brick); wall('x',-22,-28.2,28.2,[[-13,1.9,'window'],[13,1.9,'window']],M.brick);
  for (const x of [-28,28]) wall('z',x,-22,24,[[0,1.9,'window']],M.brick);
  barrier(-13,24,0,1,0); barrier(13,24,0,1,0); barrier(-13,-22,0,-1,0); barrier(13,-22,0,-1,0); barrier(-28,0,-1,0,0); barrier(28,0,1,0,0);
  const RX=[-6.67,0,6.67], H=FLOOR-.2;
  floorPatch(28,18,0,0,M.floor);
  chunk++;
  for (let k=0;k<3;k++) {
    const y=k*FLOOR; climb=true;
    for (const z of [-9,9]) wall('x',z,-14.2,14.2,RX.map(x=>k||x?[x,1.5,'window']:[x,2.2,'door']),M.plaster,H,y,false);
    wall('z',-14,-9,9,[[-6,1.5,'window']],M.plaster,H,y,false); wall('z',14,-9,9,[[6,1.5,'window']],M.plaster,H,y,false);
    for (const x of [-3.33,3.33]) for (const [a,b] of [[-9,-1.4],[1.4,9]]) wall('z',x,a,b,[[(a+b)/2,1.5,'window']],M.white,H,y,false);   // room to room
    climb=false;
    for (const z of [-1.4,1.4]) wall('x',z,-10,10,RX.map(x=>[x,k||x?1.6:2.2,'door']),M.white,H,y,false);
    for (const x of [-10,10]) wall('z',x,-9,9,[[0,2.2,'door']],M.white,H,y,false);
    for (const x of RX) for (const z of [-5.2,5.2]) light(x,y+2.7,z,k===1?0xffd9a8:0xffc58a,12,11);
    for (const x of [-11.2,-3.4,3.4,11.2]) light(x,y+2.7,0,0xffe2bd,9,10);
    RX.forEach((x,i)=>{ if (k) for (const f of [-1,1]) { const t=sign('ROOM '+(k+1)+'0'+(i+1+(f>0?0:3)),'','#f0c987',.8,.26); place(t,x+1.25,y+1.75,f*1.17,f>0?Math.PI:0); } });
  }
  const A=[-13.8,-12.1,-2.4,2.4], B=[12.1,13.8,-2.4,2.4], T=3*FLOOR;
  slab(-14.2,14.2,-9.2,9.2,FLOOR,A,M.floor); slab(-14.2,14.2,-9.2,9.2,2*FLOOR,B,M.floor); slab(-14.2,14.2,-9.2,9.2,T,A);
  stairs(-13.8,-2.4,0,1,M.white); stairs(12.1,-2.4,FLOOR,-1,M.white); stairs(-13.8,-2.4,2*FLOOR,1,M.white);
  for (const [x,y,t] of [[-10.23,0,'STAIRS UP'],[10.23,FLOOR,'STAIRS UP'],[-10.23,2*FLOOR,'ROOF']]) place(sign(t,'','#8fd0c0',1.3,.3),x+(x<0?.46:-.46),y+2.62,0,x<0?Math.PI/2:-Math.PI/2);
  chunk++;
  // fire escapes: yard to 1st floor on the west and north, 1st to 2nd floor on the east
  stairs(-15.95,4.2,0,-1,M.rust); stairs(14.25,-9,FLOOR,1,M.rust); stairs(4,-15.8,0,1,M.rust); solid(.1,H,4.7,3.95,H/2,-13.35,M.rust);
  slab(-16,14.2,9,11,FLOOR); slab(-14.2,16,-11,-9,FLOOR);
  slab(-16,16,9,11,2*FLOOR); slab(-16,16,-11,-9,2*FLOOR); slab(-16,-14.2,-9,9,2*FLOOR); slab(14.2,16,-4.2,9,2*FLOOR);
  rail('x',10.95,-16,14.15,FLOOR); rail('z',-15.95,9.05,10.95,FLOOR); rail('z',14.15,9.2,10.95,FLOOR);
  rail('x',-10.95,-14.15,3.95,FLOOR); rail('x',-10.95,5.8,16,FLOOR); rail('z',-14.15,-10.95,-9.2,FLOOR); rail('z',15.95,-10.95,-9.05,FLOOR);
  for (const z of [-10.95,10.95]) rail('x',z,-15.95,15.95,2*FLOOR); rail('z',-15.95,-10.95,10.95,2*FLOOR); rail('z',15.95,-10.95,-9.05,2*FLOOR); rail('z',15.95,-4.1,10.95,2*FLOOR);
  for (const x of [-15.8,-7.5,7.5,15.8]) for (const z of [-10.8,10.8]) { cyl(.11,2*FLOOR-.2,x,FLOOR-.1,z,M.metal); collide(x-.11,x+.11,z-.11,z+.11,2*FLOOR-.2); }
  for (const [x,z,ry] of [[-14.9,3.9,Math.PI],[4.85,-16.1,Math.PI]]) place(sign('FIRE ESCAPE','','#ff8a5a',1.5,.36),x,2.95,z,ry);
  // ground floor: lobby, perks, power, forge, crate
  counter(-1.9,6.9,0,2.2); sofa(2,7.9,0);
  perk('jaan',-9.1,8.3,Math.PI); perk('haath',-4.3,8.3,Math.PI); perk('uth',4.3,8.3,Math.PI); perk('aag',9.1,8.3,Math.PI);
  perk('kadam',-9.1,-8.3,0); forge(-4.7,-8.1,0); perk('bandook',4.3,-8.3,0); perk('kavach',9.1,-8.3,0);
  power(-2,-8.76,0); crateAt(2.1,-8.3);
  wallbuy('smg',11.9,9.22,0); wallbuy('ar',-3.33,-1.18,0); wallbuy('shotgun',3.33,1.18,Math.PI);
  lootTable(-8.8,2.1,0,['shotgun','smg','ar']); lootTable(8.8,-2.1,0,['ar','smg','shotgun']);
  // rooms upstairs: everything stands in a corner, clear of the door and the three windows
  for (const k of [1,2]) RX.forEach((x,i)=>[-1,1].forEach((f,j)=>{ const y=k*FLOOR, gun=k===1?(i+j)%2===0:(i+j)%2===1||x===0;
    if (gun) lootTable(x+2.2,f*8.25,y,k===1?['ar','shotgun','smg','sniper']:['ar','lmg','sniper','plasma']); else shelf(x+2.85,f*2.7,y,1.5);
    bed(x-2.45,f*7.6,y); if ((i+j+k)%2) sofa(x-1.95,f*2.45,y); }));
  // roof
  for (const z of [-9,9]) wall('x',z,-14.2,14.2,[],M.plaster,1,T); for (const x of [-14,14]) wall('z',x,-9,9,[],M.plaster,1,T); edge(-14,14,-9,9,T);
  lootTable(-4,4,T,['lmg','sniper','plasma']); lootTable(4,-5,T,['plasma','lmg']); lootTable(10.5,5,T,['sniper','lmg']);
  ring(2.6,.06,4.5,T+.03,2,M.cream); for (const a of [-.8,.8]) floorPatch(.28,2.6,4.5+a,2,M.cream,T+.01); floorPatch(1.4,.28,4.5,2,M.cream,T+.01);
  cyl(1,1.7,10.5,T+1.1,-5.5,M.tyre,0,0,28); for (const a of [-.6,.6]) box(.12,.3,1.8,10.5+a,T+.15,-5.5,M.metal); collide(9.5,11.5,-6.5,-4.5,T+2,T);
  for (const [x,z] of [[-6,-5],[-3.6,-5]]) { box(1.5,1,1.1,x,T+.5,z,M.metal); collide(x-.75,x+.75,z-.55,z+.55,T+1,T); }
  for (const [x,z] of [[-7,1.5],[8.5,-1.5]]) { pole(x,z,T,T+2.7,.05); light(x,T+2.7,z,0xbcd0ff,12,15); }
  { const t=sign('SUNSET HOTEL','','#ffb15a',9,1.5); t.material.color.setHex(0xffffff); place(t,0,T+2,9.3); const u=sign('SUNSET HOTEL','','#ffb15a',9,1.5); place(u,0,T+2,9.24,Math.PI); for (const x of [-4,0,4]) pole(x,9.27,T+.9,T+1.4,.05); }
  place(sign('SUNSET HOTEL','Reception','#f0c987',3.4,.7),0,2.72,9.26); chunk++;
  // yard
  box(6.4,.35,12.4,21,.17,-1,M.white); floorPatch(5.6,11.6,21,-1,M.water,.36); collide(17.8,24.2,-7.2,5.2,.5);
  car(-9,20.2,false,M.blue); car(8,21.4,false,M.orange); car(-22,-8,true,M.white); car(-21.5,8,true,M.teal);
  for (const [x,z,d] of [[-6,15,1],[6,15,-1],[-20,-15,1],[20,-15,-1],[-19,3,1],[19,14,-1]]) streetLamp(x,z,d,0xffc680);
  for (const [x,z] of [[-26.8,-20.8],[-25.9,-21],[26.9,22.6],[-10,-20.6]]) barrel(x,z); for (const [x,z,q] of [[26.6,-20.6,1.2],[-26.7,22.5,1.1],[-25.4,22.7,.8],[9.5,-20.5,1]]) crateBox(x,z,q);
  for (const [x,z] of [[-20,18],[20,18],[-24,-2],[-19,-13],[19,-13],[25.8,8],[0,-19],[-10,-16],[11,-16],[-10,15],[11,15],[-21,13],[17,8],[-18,-5]]) map.graves.push({x,z,zone:0});
  rubble(90,-27,27,-21,23,M.concrete,M.leaf); skyline(M.concrete); chunk=0;
}

export const MAPS = {
  adda:{name:'Orange City Bus Depot', level:'Easy', build:busAdda, bounds:[-56,56,-32,14], start:[0,9]},
  jail:{name:'Iron Jail Island', level:'Medium', build:jail, bounds:[-58,58,-24,22], start:[0,11]},
  farm:{name:'Misty Farm & Temple Ruins', level:'Hard', build:farm, bounds:[-62,62,-22,24], start:[0,12]},
  hotel:{name:'Sunset Hotel', level:'Hard', build:hotel, bounds:[-28,28,-22,24], start:[0,18]},
};

export function loadMap(id) {
  if (group) {
    scene.remove(group);
    group.traverse(o => { o.geometry?.dispose(); if (o.isDirectionalLight) o.shadow.map?.dispose(); if (o.material && !Object.values(M).includes(o.material)) { o.material.map?.dispose(); o.material.dispose(); } });
  }
  materials(); colliders.length = 0; batches = new Map(); group = new THREE.Group(); scene.add(group);
  const def = MAPS[id];
  map = {id, name:def.name, bounds:def.bounds, start:{x:def.start[0], z:def.start[1]}, barriers:[], stations:[], doors:[], glows:[], lamps:[], surfaces:[], vaults:[], loots:[], graves:[], pool:[], crate:null, lever:null, moon:null, powered:false};
  chunk=0; def.build();
  const flat = new Set([M.ground,M.soil,M.rock,M.floor,M.water]);
  for (const {mat,list} of batches.values()) { const mesh = new THREE.Mesh(mergeGeometries(list), mat); mesh.castShadow = !flat.has(mat); mesh.receiveShadow = true; group.add(mesh); }
  for (let i=0;i<4;i++) { const l=new THREE.PointLight(0xffffff,0,14,1.6); add(l); map.pool.push({l,lamp:null,k:0}); }
  updateLamps(map.start.x,1.6,map.start.z,9);
  buildNav(); map.graves = map.graves.filter(g=>!blocked[cellOf(g.x,g.z,0)]);
  return map;
}
// four real lights hop between the lamps nearest the viewer, fading out before they move; moon shadows follow too
export function updateLamps(x, y, z, dt) {
  const near = map.lamps.map(a=>[Math.hypot(a.x-x,a.z-z)+Math.abs(a.y-1-y)*2.2,a]).sort((a,b)=>a[0]-b[0]).slice(0,map.pool.length).map(a=>a[1]);
  for (const p of map.pool) {
    const keep = near.includes(p.lamp); p.k = Math.max(0, Math.min(1, p.k+(keep?dt:-dt)*4));
    if (!keep && (p.k<=0 || !p.lamp)) { const n = near.find(a=>!map.pool.some(q=>q.lamp===a)); if (n) { p.lamp=n; p.l.position.set(n.x,n.y-.12,n.z); p.l.color.copy(n.color); p.l.distance=n.dist; p.k=dt>5?1:0; } }
    p.l.intensity = p.lamp ? p.lamp.base*p.k*(map.powered?1.35:1) : 0;
  }
  const m=map.moon, sx=Math.round(x/2)*2, sz=Math.round(z/2)*2; if (m.target.position.x!==sx || m.target.position.z!==sz) { m.target.position.set(sx,0,sz); m.position.set(sx-14,26,sz+6); }
}
export function setDoor(i, open) {
  const d = map.doors[i]; if (d.open===open) return false;
  d.open=open; d.col.off=open; d.mesh.visible=!open; buildNav(); return true;
}
export function setPower(on) {
  if (map.powered===on) return; map.powered=on;
  map.lever.rotation.x = on?-.7:.7;
  for (const g of map.glows) g.material.emissiveIntensity = on?1.4:0;
}
export const zoneOpen = z => z===0 || map.doors.some(d=>d.zone===z && d.open);

/* ---- floors: height of the walkable surface under (x,z) for something whose feet are at y ---- */
export function groundAt(x, z, y=0) {
  let best=0;
  for (const s of map.surfaces) { if (x<s.x0||x>s.x1||z<s.z0||z>s.z1) continue; const h=s.y0+(s.y1-s.y0)*(z-s.z0)/(s.z1-s.z0); if (h<=y+.55 && h>best) best=h; }
  return best;
}
/* ---- nav: one grid per storey, joined along the stairs, and a flow field over all of them ---- */
const CELL=.5; let LAYERS=3;
let X0=0, Z0=0, W=1, H=1, A=1, blocked = new Uint8Array(1), link = new Uint8Array(1);
const layerOf = g => Math.max(0,Math.min(LAYERS-1,Math.floor(((g||0)+FLOOR/2)/FLOOR)));
export function buildNav() {
  const [x0,x1,z0,z1] = map.bounds; X0=x0; Z0=z0; W=Math.ceil((x1-x0)/CELL); H=Math.ceil((z1-z0)/CELL); A=W*H; LAYERS=Math.max(3,1+Math.round(Math.max(0,...map.surfaces.map(s=>s.y1))/FLOOR)); blocked = new Uint8Array(A*LAYERS).fill(1,A); link = new Uint8Array(A*LAYERS);
  // cells whose centre lies strictly inside the rectangle
  const cells = (a,b,c,d,fn) => { const i0=Math.max(0,Math.ceil((a-X0)/CELL-.5)), i1=Math.min(W-1,Math.floor((b-X0)/CELL-.5)), j0=Math.max(0,Math.ceil((c-Z0)/CELL-.5)), j1=Math.min(H-1,Math.floor((d-Z0)/CELL-.5)); for (let j=j0;j<=j1;j++) for (let i=i0;i<=i1;i++) fn(j*W+i); };
  for (const s of map.surfaces) { const l=Math.round(s.y0/FLOOR), ramp=s.y1>s.y0; cells(s.x0,s.x1,s.z0,s.z1,c=>{ blocked[l*A+c]=0; if (ramp) { blocked[(l+1)*A+c]=0; link[l*A+c]=1; } }); }
  for (const c of colliders) if (!c.off && !c.ray) for (let l=0;l<LAYERS;l++) { const y=l*FLOOR; if (c.y0<y+1.6 && c.h>y+.1) cells(c.x0-.3,c.x1+.3,c.z0-.3,c.z1+.3,n=>{ blocked[l*A+n]=1; }); }
}
const cellOf = (x,z,g) => layerOf(g)*A + Math.max(0,Math.min(H-1,Math.floor((z-Z0)/CELL)))*W + Math.max(0,Math.min(W-1,Math.floor((x-X0)/CELL)));
const DIRS = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
export function flowField() {
  let dist = new Int16Array(1), queue = new Int32Array(1);
  return {
    update(x,z,g=0) {
      if (dist.length!==A*LAYERS) { dist = new Int16Array(A*LAYERS); queue = new Int32Array(A*LAYERS); }
      dist.fill(-1); const start = cellOf(x,z,g); let head=0, tail=0; dist[start]=0; queue[tail++]=start;
      while (head<tail) {
        const c=queue[head++], d=dist[c]+1, f=c%A, i=f%W, j=f/W|0;
        const go = n => { if (dist[n]<0 && !blocked[n]) { dist[n]=d; queue[tail++]=n; } };
        if (i<W-1) go(c+1); if (i>0) go(c-1); if (j<H-1) go(c+W); if (j>0) go(c-W);
        if (link[c]) go(c+A); if (c>=A && link[c-A]) go(c-A);
      }
    },
    // steps to the target, -1 if there is no way
    steps(x,z,g=0) { return dist.length!==A*LAYERS ? -1 : dist[cellOf(x,z,g)]; },
    // direction toward the field's target from (x,z); null if unreachable
    dir(x,z,out,g=0) {
      if (dist.length!==A*LAYERS) return null;
      const c=cellOf(x,z,g), o=c-c%A, f=c%A, i=f%W, j=f/W|0; let best = dist[c]<0?32000:dist[c], bi=-1, bj=-1;
      for (const [di,dj] of DIRS) {
        const a=i+di, b=j+dj; if(a<0||b<0||a>=W||b>=H) continue; const d=dist[o+b*W+a];
        if (d<0 || d>=best) continue; if (di&&dj&&(blocked[o+j*W+a]||blocked[o+b*W+i])) continue;
        best=d; bi=a; bj=b;
      }
      if (bi<0) return null;
      out.x = X0+(bi+.5)*CELL-x; out.z = Z0+(bj+.5)*CELL-z; const l=Math.hypot(out.x,out.z)||1; out.x/=l; out.z/=l; return out;
    },
  };
}

/* window, railing or roof edge in front of someone who faces it: where a jump takes them, or null */
export function vaultAt(p) {
  const fx=-Math.sin(p.yaw), fz=-Math.cos(p.yaw), g=p.gy||0; let best=null, bd=1.15;
  for (const v of map.vaults) {
    if (Math.abs(g-v.y)>.3) continue;
    const X=v.axis==='x', off=(X?p.z:p.x)-v.at, along=X?p.x:p.z, d=Math.abs(off), dir=-Math.sign(off);
    if (d>=bd || along<v.a-.2 || along>v.b+.2 || (X?fz:fx)*dir<.5) continue;
    const t=Math.max(v.a+.4,Math.min(v.b-.4,along)), q=X?{x:t,z:v.at+dir*.85}:{x:v.at+dir*.85,z:t}, c={...q,gy:v.y};
    pushOut(c,.3); if (Math.hypot(c.x-q.x,c.z-q.z)>.12) continue;   // something stands right behind it
    bd=d; best={x0:p.x,z0:p.z,x1:q.x,z1:q.z,y:v.y,t:0,drop:v.y-groundAt(q.x,q.z,v.y)};
  }
  return best;
}
// circle vs wall boxes
export function pushOut(p, r) {
  const g = p.gy||0;
  for (const c of colliders) {
    if (c.off || c.ray || p.x<c.x0-r || p.x>c.x1+r || g>=c.h-.05 || g+1.7<=c.y0) continue;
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
      const p = k===0?o.x:k===1?o.y:o.z, v = k===0?d.x:k===1?d.y:d.z, a = k===0?c.x0:k===1?c.y0:c.z0, b = k===0?c.x1:k===1?c.h:c.z1;
      if (Math.abs(v)<1e-8) { if(p<a||p>b){ t1=-1; break; } continue; }
      let u=(a-p)/v, w=(b-p)/v; if(u>w){const s=u;u=w;w=s;}
      if(u>t0)t0=u; if(w<t1)t1=w; if(t0>t1)break;
    }
    if (t0<=t1 && t0<best) best=t0;
  }
  if (d.y<0) best = Math.min(best, -o.y/d.y);
  return best;
}
