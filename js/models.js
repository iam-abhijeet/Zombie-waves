// procedural humanoids (one skinned draw call each) and guns
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rand } from './core.js';
import { bevelBox, roundPoly, extrude } from './geo.js';

export const charMat = new THREE.MeshStandardMaterial({vertexColors:true, roughness:0.88, metalness:0});
// per-vertex "glow" makes burning cracks and toxic sores light up without extra draw calls
charMat.onBeforeCompile = sh => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb*vGlow;');
};
const V = (x,y,z) => new THREE.Vector3(x,y,z);

// bone index -> [parent, x, y, z] in bind pose (metres, adult 1.76). Character faces +Z.
const BONES = [
  [-1,0,0.96,0],      //0 hips
  [0,0,1.12,0],       //1 spine
  [1,0,1.50,0],       //2 neck/head
  [1,-0.20,1.43,0],   //3 upperArm L
  [3,-0.23,1.13,0],   //4 foreArm L
  [1,0.20,1.43,0],    //5 upperArm R
  [5,0.23,1.13,0],    //6 foreArm R
  [0,-0.10,0.92,0],   //7 thigh L
  [7,-0.10,0.50,0],   //8 shin L
  [0,0.10,0.92,0],    //9 thigh R
  [9,0.10,0.50,0],    //10 shin R
];

const smooth = (a,b,v) => { const t=Math.max(0,Math.min(1,(v-a)/(b-a))); return t*t*(3-2*t); };
const gauss = (v,s) => Math.exp(-(v*v)/(s*s));

// colour: hex or fn(x,y,z)->hex. bone: index or fn(x,y,z)->[boneA, boneB, weightB]
function paint(geo, color, bone, noise=0.04, gore=0, glow=0, burnt=false) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const n = g.attributes.position.count, gl = new Float32Array(n).fill(glow), col = new Float32Array(n*3), si = new Uint16Array(n*4), sw = new Float32Array(n*4);
  const c = new THREE.Color(), p = g.attributes.position;
  for (let i=0;i<n;i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    c.set(typeof color==='function' ? color(x,y,z) : color);
    // stable per-position grime so cloth and skin are not flat
    const h = Math.sin(x*91.7 + y*47.3 + z*67.1)*43758.5;
    const k = 1 - noise + (h-Math.floor(h))*noise*2 + Math.sin(x*61)*Math.sin(y*43)*Math.sin(z*53)*noise;
    let r=c.r*k, gr=c.g*k, b=c.b*k;
    if (gore) { // blotchy dried blood and dirt
      const n1=Math.sin(x*19+y*7+gore)*Math.sin(y*13-z*11+gore*2) + .55*Math.sin(x*57+z*31+gore*3)*Math.sin(y*49+x*23) + .3*Math.sin(x*131)*Math.sin(y*117)*Math.sin(z*123);
      const m=smooth(.55,1.05,n1)*.85; r+=(.055-r)*m; gr+=(.006-gr)*m; b+=(.003-b)*m;
    }
    if (burnt) { // charred skin with ember cracks
      const e=Math.abs(Math.sin(x*23+Math.sin(y*17+gore)*1.7)+Math.sin(y*19+Math.sin(z*21+x*9)*1.6)+Math.sin(z*25+gore)*.6), m=1-smooth(.03,.17,e);
      r+=(1-r)*m; gr+=(.2-gr)*m; b+=(.015-b)*m; gl[i]=m*2.6;
    }
    col[i*3]=r; col[i*3+1]=gr; col[i*3+2]=b;
    const [b0,b1,w] = typeof bone==='function' ? bone(x,y,z) : [bone,bone,0];
    si[i*4]=b0; si[i*4+1]=b1; sw[i*4]=1-w; sw[i*4+1]=w;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col,3));
  g.setAttribute('glow', new THREE.BufferAttribute(gl,1));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si,4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw,4));
  return g;
}

/* smooth tube through elliptical rings [y, cx, cz, rx, rz], ascending y, ends closed. fold(y, angle) adds cloth creases */
function loft(rings, seg=14, sub=3, fold) {
  const R = [];
  for (let k=0;k<rings.length-1;k++) for (let s=0;s<sub;s++) {
    const t=s/sub, p0=rings[Math.max(0,k-1)], p1=rings[k], p2=rings[k+1], p3=rings[Math.min(rings.length-1,k+2)];
    R.push(p1.map((v,i) => { const a=v, b=p2[i], m1=(b-p0[i])/2, m2=(p3[i]-a)/2, t2=t*t, t3=t2*t;
      return (2*t3-3*t2+1)*a + (t3-2*t2+t)*m1 + (-2*t3+3*t2)*b + (t3-t2)*m2; }));
  }
  R.push(rings[rings.length-1]);
  const pos=[], idx=[];
  for (const [y,cx,cz,rx,rz] of R) for (let s=0;s<seg;s++) { const a=s/seg*Math.PI*2, e=fold?fold(y,a):0; pos.push(cx+Math.cos(a)*Math.max(rx+e,0), y, cz+Math.sin(a)*Math.max(rz+e,0)); }
  for (let k=0;k<R.length-1;k++) for (let s=0;s<seg;s++) { const a=k*seg+s, b=k*seg+(s+1)%seg, c=a+seg, d=b+seg; idx.push(a,c,b, b,c,d); }
  const bottom=pos.length/3; pos.push(R[0][1],R[0][0],R[0][2]); const top=bottom+1, last=R[R.length-1]; pos.push(last[1],last[0],last[2]);
  for (let s=0;s<seg;s++) { idx.push(bottom,s,(s+1)%seg); const o=(R.length-1)*seg; idx.push(top,o+(s+1)%seg,o+s); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// diagonal wrinkles gathered around the given heights: [[y, spread], ...]
const creases = (amp, at, k=1) => (y,a) => { let w=0; for (const [c,s] of at) w=Math.max(w,gauss(y-c,s)); const v=Math.sin(y*62+2.1*Math.sin(a*2+k)+a*k); return amp*w*(v>0?v:v*.35); };
// rounded rod between points, tapered
function rod(a, b, r0, r1, seg=8) {
  const len = a.distanceTo(b);
  const g = loft([[-r0*.8,0,0,0,0],[0,0,0,r0,r0],[len,0,0,r1,r1],[len+r1*.8,0,0,0,0]], seg, 2);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0,1,0), b.clone().sub(a).normalize()));
  return g.translate(a.x,a.y,a.z);
}
const ball = (x,y,z,r,sx=1,sy=1,sz=1,ws=12,hs=9) => new THREE.SphereGeometry(r,ws,hs).scale(sx,sy,sz).translate(x,y,z);
const box = (x,y,z,w,h,d,c) => bevelBox(w,h,d,c).translate(x,y,z);

/* ---- head: one sculpted surface, centre (0, 1.652, 0) ---- */
const HC = 1.652, HRX = .079, HRY = .11, HRZ = .096;
// forward displacement of the face at (x, y)
function faceZ(x,y,z_) {
  const ax=Math.abs(x);
  let d = 0;
  d -= .017*gauss(ax-.031,.017)*gauss(y-1.66,.012);                  // eye sockets
  d += .007*gauss(y-1.679,.008)*(1-smooth(.045,.065,ax));            // brow ridge
  const bridge = smooth(1.672,1.625,y)*smooth(1.612,1.624,y);
  d += (.006*gauss(y-1.66,.02)+.022*bridge)*gauss(x,.0085+.004*bridge);  // nose
  d += .007*gauss(ax-.012,.007)*gauss(y-1.624,.007);                 // nostrils
  d += .006*gauss(ax-.047,.018)*gauss(y-1.638,.014);                 // cheekbones
  d -= .004*gauss(ax-.042,.018)*gauss(y-1.605,.018);                 // cheek hollow
  d += .007*gauss(x,.022)*gauss(y-1.601,.0045) + .0065*gauss(x,.018)*gauss(y-1.588,.005); // lips
  d -= .0045*gauss(x,.026)*gauss(y-1.595,.0026);                     // mouth line
  d += .008*gauss(x,.022)*gauss(y-1.562,.012);                       // chin
  return d;
}
const surfZ = (x,y) => HRZ*Math.sqrt(Math.max(0, 1-(x/HRX)**2-((y-HC)/HRY)**2)) * jawZ(y) + faceZ(x,y);
const jawZ = y => 1 - .08*smooth(1.62,1.55,y);
function headGeo(o) {
  const g = new THREE.SphereGeometry(1, o.zombie?40:80, o.zombie?32:64), p = g.attributes.position;
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  for (let i=0;i<p.count;i++) {
    const nx=p.getX(i), ny=p.getY(i), nz=p.getZ(i);
    let x=nx*HRX, y=HC+ny*HRY, z=nz*HRZ;
    x *= 1 - .2*smooth(-.2,-.95,ny)*(nz>-.2?1:.4);       // jaw taper
    z *= jawZ(y);
    if (nz>0) z += faceZ(x,y)*smooth(0,.35,nz);
    const h = hairAt(o,x,y,z);
    if (h>0) { const vol = o.hairStyle==='styled' ? .009+.02*smooth(1.71,1.75,y)*smooth(-.02,.06,z) : .008; x+=nx*vol*h; y+=ny*vol*h; z+=nz*vol*h; }
    p.setXYZ(i,x,y,z);
  }
  const m = mergeVertices(g); m.computeVertexNormals();
  return m;
}
// 0..1 hair coverage; hairline is high at the forehead and drops toward the nape
function hairAt(o,x,y,z) {
  if (o.hairStyle==='bald') return 0;
  const line = z>.055 ? 1.722 - .012*gauss(Math.abs(x)-.045,.02) : z>.01 ? 1.722-(.055-z)*1.25 : z>-.035 ? 1.668 : 1.612;
  return smooth(line-.016, line+.016, y);
}
function headColour(o) {
  const skin=new THREE.Color(o.skin), hair=new THREE.Color(o.hair), c=new THREE.Color();
  const lip=new THREE.Color(o.zombie?0x3b2420:o.female?0x9c4f4a:0x8f5648), dark=new THREE.Color(o.zombie?0x2a2418:0x6b3f2c);
  return (x,y,z) => {
    const ax=Math.abs(x), front=z>.04;
    c.copy(skin);
    if (front) {
      c.lerp(dark, (o.zombie?.85:.28)*gauss(ax-.031,.018)*gauss(y-1.66,.013));                     // eye shadow
      if (!o.female && !o.zombie) c.lerp(hair, .22*smooth(1.615,1.585,y)*smooth(1.54,1.56,y));       // stubble
      c.lerp(lip, smooth(.35,.75, gauss(x/1.2,.019)*(gauss(y-1.601,.0055)+gauss(y-1.588,.006))));    // lips
      c.lerp(dark, .7*gauss(x,.022)*gauss(y-1.595,.0022));
      if (o.zombie) { // slack open mouth, blood down the chin
        c.lerp(new THREE.Color(0x140403), smooth(.3,.6, gauss(x,.022)*gauss(y-1.592,.008)));
        c.lerp(new THREE.Color(0x3a0906), .85*gauss(x-.008,.018)*smooth(1.59,1.578,y)*smooth(1.545,1.565,y));
      }
      const brow = 1.678 - (ax-.033)*(ax-.033)*4;
      if (ax>.011 && ax<.055) c.lerp(hair, (o.zombie?.45:.92)*gauss(y-brow,o.female?.0028:.0038));
      if (o.moustache) c.lerp(hair, .95*smooth(.2,.55, gauss(x,.026)*gauss(y-1.609+ax*ax*9,.005)));
    }
    c.lerp(hair, smooth(0,.35,hairAt(o,x,y,z)));
    return c.getHex();
  };
}

/* strip lying on the torso front, between left(y) and right(y) */
function ribbon(rings, left, right, y0, y1, lift, nx=10, ny=24) {
  const at = y => { let k=0; while (k<rings.length-2 && y>rings[k+1][0]) k++; const a=rings[k], b=rings[k+1], t=(y-a[0])/(b[0]-a[0]); return a.map((v,i)=>v+(b[i]-v)*t); };
  const pos=[], idx=[];
  for (let j=0;j<=ny;j++) { const y=y0+(y1-y0)*j/ny, [,,cz,rx,rz]=at(y), l=left(y), r=right(y);
    for (let i=0;i<=nx;i++) { const x=l+(r-l)*i/nx; pos.push(x, y, cz+rz*Math.sqrt(Math.max(0,1-(x/rx)**2))+lift); } }
  for (let j=0;j<ny;j++) for (let i=0;i<nx;i++) { const a=j*(nx+1)+i, b=a+1, c=a+nx+1, d=c+1; idx.push(a,b,c, b,d,c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/* opts: skin, top, inner, pants, shoes, hair, hairStyle, glasses, moustache, dupatta, backpack, female, zombie, bulk, height */
function buildGeo(o) {
  const parts = [], gore = o.zombie ? 1+Math.random()*50 : 0;
  const add = (g,c,b,n,glow=0) => parts.push(paint(g,c,b,n,gore,glow,o.burnt && !glow));
  const hi = !o.zombie, w = o.bulk || 1, sk = o.skin, noise = o.zombie ? .16 : .035, f = o.female;
  const blend = (lo,hi,y0,y1) => (x,y) => [lo,hi,smooth(y0,y1,y)];

  // torso: pelvis to collar in one surface
  const rings = [[.87,0,0,.03,.02],[.9,0,0,.105,.072],[.95,0,-.006,(f?.158:.148)*w,.094*w],[1.04,0,0,(f?.122:.138)*w,.092*w],
    [1.12,0,0,(f?.118:.134)*w,.09*w],[1.22,0,.004,.148*w,.103*w],[1.32,0,.006,.168*w,(f?.122:.116)*w],[1.40,0,0,(f?.165:.185)*w,.1*w],
    [1.45,0,-.006,(f?.145:.165)*w,.08*w],[1.49,0,-.006,.092,.062],[1.525,0,0,.05,.048]];
  const torso = loft(rings, hi?48:28, hi?6:4, creases(.0055,[[1.12,.07],[1.36,.05]],1));
  const top=new THREE.Color(o.top), tc=new THREE.Color();
  add(torso, (x,y,z) => {
    if (y<1.035) return o.pants;
    if (y<1.07) return 0x241b14; // belt
    return o.top;
  }, blend(0,1,1.0,1.14), noise);
  if (!o.coat && !o.vest) { // untucked hem hanging over the belt, uneven on zombies
    const rag = o.zombie ? .016 : .003, h = f ? .97 : .985;
    const g = loft([[.862,0,-.006,h*.178*w,h*.112*w],[.875,0,-.006,h*.18*w,h*.115*w],[.95,0,-.004,h*.172*w,h*.112*w],[1.03,0,0,h*.154*w,.105*w],[1.1,0,0,.112*w,.078*w]], hi?40:28, 3, creases(.006,[[.9,.08]],2)), q=g.attributes.position;
    for (let i=0;i<q.count;i++) { const y=q.getY(i); if (y<.9) q.setY(i, y+rag*(Math.sin(Math.atan2(q.getZ(i),q.getX(i))*7+gore)+.6*Math.sin(Math.atan2(q.getZ(i),q.getX(i))*13))); }
    add(g, o.top, blend(0,1,1.0,1.14), noise);
  }
  if (o.inner) {
    const edge = y => .004+Math.max(0,y-1.14)*.17;
    add(ribbon(rings, y=>-edge(y), edge, 1.1, 1.49, .009), o.inner, blend(0,1,1.0,1.14), .02);
    for (const s of [-1,1]) add(ribbon(rings, y=>s<0?-edge(y)-.02:edge(y), y=>s<0?-edge(y):edge(y)+.02, 1.1, 1.49, .013, 3), tc.copy(top).multiplyScalar(.62).getHex(), blend(0,1,1.0,1.14), .02);
  }
  add(new THREE.TorusGeometry(Math.min(.062*w,.074),.011,8,28).scale(1,.95,1).rotateX(Math.PI/2+.12).translate(0,1.508,-.002), tc.copy(top).multiplyScalar(.72).getHex(), 1, noise);

  add(loft([[1.46,0,-.004,.064*w,.06*w],[1.52,0,0,.052,.053],[1.58,0,.002,.05,.051],[1.62,0,.002,.05,.052]],18), sk, blend(1,2,1.49,1.57), noise);
  add(headGeo(o), headColour(o), 2, o.zombie?.14:.025);

  // eyes sit inside the sockets
  for (const s of [-1,1]) {
    const ex=s*.031, ez=surfZ(ex,1.66)-.0046;
    add(ball(ex,1.66,ez,.0095,1.15,.82,.9,16,12), o.zombie?0x9d9b7c:0xd8d0c4, 2, 0);
    add(ball(ex,1.66,ez+.0078,.0043,1,1,.45,12,8), o.zombie?(Math.random()<.5?0x6b6a52:0x241008):0x2a1a10, 2, 0);
    add(ball(ex,1.66,ez+.0093,.0019,1,1,.4,8,6), 0x0a0705, 2, 0);
    // upper and lower lid
    add(new THREE.TorusGeometry(.0103,.0022,6,16,Math.PI).scale(1.15,.72,1).translate(ex,1.6605,ez+.0058), o.zombie?0x4a3f30:tc.set(sk).multiplyScalar(.62).getHex(), 2, 0);
    add(new THREE.TorusGeometry(.0103,.0015,6,16,Math.PI).rotateZ(Math.PI).scale(1.12,.6,1).translate(ex,1.66,ez+.0055), sk, 2, 0);
    // ear
    add(ball(s*.079,1.645,-.004,.022,.38,1.25,.8,14,10), sk, 2, noise);
    add(ball(s*.0845,1.645,.001,.011,.3,1.3,.8), tc.set(sk).multiplyScalar(.7).getHex(), 2, noise);
  }
  if (o.hairStyle==='long') {
    add(loft([[1.27,0,-.105,.03,.012],[1.34,0,-.11,.085,.028],[1.47,0,-.095,.078,.033],[1.58,0,-.062,.082,.045],[1.68,0,-.035,.088,.072],[1.73,0,-.015,.06,.055]],24), o.hair, blend(1,2,1.45,1.58), .14);
    if (!o.zombie) for (const s of [-1,1]) add(loft([[1.45,s*.07,-.02,.004,.006],[1.54,s*.079,-.022,.016,.032],[1.64,s*.076,-.022,.014,.048],[1.71,s*.064,-.012,.016,.052],[1.745,s*.038,-.004,.012,.034]],10), o.hair, 2, .14);
  }
  if (o.glasses) {
    const z = Math.max(surfZ(.031,1.682), surfZ(.05,1.64), surfZ(.02,1.645))+.008;
    for (const s of [-1,1]) {
      add(new THREE.TorusGeometry(.0215,.0022,6,28).scale(1.18,.86,1).translate(s*.033,1.659,z), 0x14100e, 2, 0);
      add(rod(V(s*.056,1.665,z-.002), V(s*.084,1.662,.01), .0019,.0019,6), 0x14100e, 2, 0);
    }
    add(box(0,1.665,z,.018,.0035,.0035), 0x14100e, 2, 0);
  }
  if (o.moustache) for (const s of [-1,1]) add(rod(V(0,1.6105,surfZ(0,1.61)+.001), V(s*.031,1.601,surfZ(.031,1.601)+.001), .0052,.0016,8), o.hair, 2, .18);
  if (o.dupatta) {
    add(new THREE.TorusGeometry(.098,.015,10,40).scale(1.4,1,1).rotateX(Math.PI/2+.42).scale(1,1.15,1).translate(0,1.452,.01), o.dupatta, 1);
    add(loft([[1.02,-.075,.11,.038,.004],[1.2,-.085,.118,.034,.008],[1.34,-.09,.125,.03,.009],[1.46,-.09,.075,.028,.012]],10), o.dupatta, blend(0,1,1.02,1.14));
    add(loft([[.96,.07,-.13,.05,.004],[1.2,.075,-.138,.042,.008],[1.44,.085,-.09,.032,.012]],10), o.dupatta, blend(0,1,1.02,1.14));
  }
  if (o.backpack) {
    add(box(0,1.27,-.17,.25,.33,.13,.045), o.backpack, 1); add(box(0,1.2,-.245,.18,.15,.05,.02), o.backpack, 1);
    for (const s of [-1,1]) add(rod(V(s*.09,1.43,-.09), V(s*.1,1.4,.085), .014,.014,8), o.backpack, 1);
  }
  if (o.vest) { // riot armour: plate carrier, shoulder and knee pads, cracked helmet
    const R=rings.filter(r=>r[0]>1.05&&r[0]<1.45).map(([y,x,z,a,b])=>[y,x,z,a*(y>1.38?.8:1.1),b*1.24]);
    add(loft(R,28,3), o.vest, blend(0,1,1.0,1.14), .08);
    for (const y of [1.16,1.24]) for (const x of [-.07,0,.07]) add(box(x,y,.128*w,.055,.062,.04,.012), 0x23272b, 1, .08);
    for (const s of [-1,1]) { add(ball(s*.2*w,1.425,0,.078,1,.72,1.05,16,10), o.vest, s<0?3:5, .08); add(ball(s*.1,.5,.045,.06,1,1.25,.6,14,10), o.vest, s<0?8:10, .08); }
    add(new THREE.SphereGeometry(1,32,20,0,Math.PI*2,0,Math.PI*.56).scale(.099,.128,.119).translate(0,1.668,-.008), o.vest, 2, .06);
    add(new THREE.TorusGeometry(.1,.008,8,32).scale(1,1.2,1).rotateX(Math.PI/2).translate(0,1.648,-.006), 0x16181a, 2, .05);
  }
  if (o.toxic) { // chemical tank, hoses and glowing sores
    for (const s of [-1,1]) { add(new THREE.CapsuleGeometry(.055,.24,6,16).translate(s*.062,1.28,-.17), 0x8f8a2c, 1, .1); add(new THREE.CylinderGeometry(.056,.056,.05,16).translate(s*.062,1.29,-.17), 0x7dff3a, 1, 0, 1.3); add(rod(V(s*.062,1.44,-.16), V(s*.05,1.5,.03), .011,.011,8), 0x1b1d18, 1); }
    for (const [x,y,z,r,b] of [[.09,1.36,.088,.026,1],[-.05,1.25,.1,.03,1],[.03,1.17,.092,.021,1],[-.13,1.4,.06,.022,1],[.055,1.585,.066,.012,2],[-.05,1.7,.075,.013,2],[-.236,1.05,.03,.02,4],[.238,1.22,.03,.022,5],[-.1,.66,.07,.022,7],[.1,.8,.075,.02,9]]) add(ball(x*(b===1?w:1),y,z*(b===1?w:1),r,1,1,.8), 0x86ff3c, b, 0, .9);
  }
  if (o.hump) for (const [x,y,z,r] of [[-.1,1.47,-.07,.1],[.12,1.45,-.08,.115],[0,1.4,-.12,.11]]) add(ball(x*w,y,z*w,r,1.1,.8,.9,18,12), sk, 1, noise);

  // arms: shoulder to wrist in one surface, elbow blended
  const torn = o.zombie && Math.random()<.5;
  for (const [s,up,fo] of [[-1,3,4],[1,5,6]]) {
    const a = (y,cx,r,cz=0) => [y, s*cx*(1+(w-1)*.7), cz, r*w*1.1, r*w*1.1];
    add(loft([a(.853,.243,.019,.012),a(.9,.242,.025,.01),a(.99,.238,.033,.006),a(1.07,.234,.038),a(1.13,.231,.033,-.004),
      a(1.2,.226,.039),a(1.29,.214,.047),a(1.37,.197,.05),a(1.425,.172,.047),a(1.462,.135,.022)], 20, 4, creases(.0055,[[1.14,.07],[.95,.04],[1.36,.05]],s)),
      (x,y) => (o.sleeveless || (torn && s>0)) && y<1.13 || y<.875 ? sk : y<.9 ? tc.set(o.top).multiplyScalar(.65).getHex() : o.top,
      (x,y) => y>1.36 ? [up,1,smooth(1.4,1.47,y)] : [fo,up,smooth(1.08,1.18,y)], noise);
    // hand: palm, four jointed fingers, thumb
    const hx=s*.245, claw = o.zombie ? 1.7 : 1, len = o.zombie ? 1.12 : 1;
    add(loft([[.772,hx,.014,.01,.028],[.79,hx,.015,.014,.036],[.825,hx,.014,.016,.031],[.857,s*.243,.012,.019,.022],[.878,s*.243,.012,.016,.018]],14), sk, fo, noise);
    for (let i=0;i<4;i++) {
      const fz=.014+(i-1.5)*.0165, L=[.03,.036,.034,.027][i]*len;
      const k0=V(hx,.779,fz), k1=V(hx-s*.008*claw,.779-L,fz+(i-1.5)*.002), k2=V(hx-s*.022*claw,.779-L*1.72,fz+(i-1.5)*.003);
      add(rod(k0,k1,.0082,.0072), sk, fo, noise); add(rod(k1,k2,.0072,.0055), sk, fo, noise);
      add(ball(k2.x,k2.y,k2.z,.0052), o.zombie?0x2e241a:tc.set(sk).multiplyScalar(.9).getHex(), fo, 0);
    }
    const t0=V(hx-s*.004,.832,.036), t1=V(hx-s*.012,.8,.058), t2=V(hx-s*.022*claw,.775,.064);
    add(rod(t0,t1,.012,.0085), sk, fo, noise); add(rod(t1,t2,.0085,.006), sk, fo, noise);
  }
  // legs: hip to ankle, knee blended
  if (o.crawler) for (const [s,th] of [[-1,7],[1,9]]) {
    const l=(y,r)=>[y,s*.092,0,r,r]; add(loft([l(.56,.02),l(.6,.05),l(.72,.068),l(.86,.077),l(.94,.066),l(.985,.035)],18,4), (x,y)=>y<.63?0x4a0a08:o.pants, th, noise);
    add(rod(V(s*.092,.5,0),V(s*.092,.6,0),.013,.016), 0xb9ab8e, th, .1);
  } else for (const [s,th,sh] of [[-1,7,8],[1,9,10]]) {
    const l = (y,r,cz=0,zk=1) => [y, s*.092, cz, r*w*1.1, r*w*1.1*zk];
    add(loft([l(.085,.043,-.008),l(.16,.041,-.01),l(.3,.052,-.012),l(.41,.056,-.008),l(.5,.051,.002),l(.58,.056),l(.72,.068),l(.86,.077,-.004,.92),l(.94,.066,-.008,.82),l(.985,.035,-.008,.8)], 20, 4, creases(.007,[[.5,.07],[.19,.05],[.84,.05]],s)),
      (x,y) => y<.135 ? tc.set(o.pants).multiplyScalar(.7).getHex() : o.pants, (x,y) => [sh,th,smooth(.45,.56,y)], noise);
    add(loft([[.012,s*.1,.048,.052,.128],[.045,s*.1,.048,.056,.132],[.075,s*.1,.035,.048,.112],[.105,s*.1,.0,.043,.062],[.125,s*.097,-.008,.035,.045]],18), o.shoes, sh);
    add(loft([[0,s*.1,.048,.05,.126],[.018,s*.1,.048,.056,.134]],18,1), 0x14110f, sh);
  }

  if (o.beard) {
    add(loft([[1.43,0,.078,.012,.008],[1.48,0,.082,.038,.018],[1.54,0,.078,.058,.028],[1.585,0,.07,.062,.03],[1.6,0,.078,.035,.016]],20), o.hair, 2, .2);
    for (const s of [-1,1]) add(rod(V(s*.055,1.585,.07), V(s*.076,1.65,.02), .016,.007,8), o.hair, 2, .2);
  }
  if (o.hood) add(new THREE.TorusGeometry(.085,.035,10,28).scale(1.15,1,1).rotateX(Math.PI/2+.55).translate(0,1.465,-.05), o.top, 1, noise);
  if (o.coat) add(loft([[.66,0,-.012,.19,.128],[.8,0,-.012,.178,.122],[.95,0,-.008,.166,.112],[1.06,0,0,.148,.1]],30), o.top, (x,y)=>[0,1,smooth(.98,1.08,y)], noise);
  const geo = mergeGeometries(parts);
  return geo;
}

const cache = new Map();
/* key: characters with the same key share one geometry */
export function makeHuman(o, key) {
  let geo = key && cache.get(key);
  if (!geo) { geo = buildGeo(o); if (key) cache.set(key, geo); }
  const bones = BONES.map(()=>new THREE.Bone());
  BONES.forEach(([p,x,y,z],i) => {
    if (p<0) bones[i].position.set(x,y,z);
    else { bones[i].position.set(x-BONES[p][1], y-BONES[p][2], z-BONES[p][3]); bones[p].add(bones[i]); }
  });
  const mesh = new THREE.SkinnedMesh(geo, charMat);
  mesh.add(bones[0]); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones));
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  const root = new THREE.Group(); root.add(mesh); root.scale.setScalar(o.height||1);
  root.userData = {bones, mesh};
  return root;
}

export const AARAV = {skin:0xb98562, top:0x4e5432, inner:0xd9d6cc, pants:0x2e3440, shoes:0x2b2119, hair:0x140e0a, hairStyle:'styled', glasses:true, moustache:true};
export const KABIR = {skin:0xbd8a66, top:0x1f6a6a, pants:0x4a4f58, shoes:0xb8b4aa, hair:0x100b08, hairStyle:'styled', hood:true, backpack:0x2a2f36, height:.87};
export const BABA = {skin:0xa87656, top:0x4a3423, inner:0xb9ae99, pants:0x6d665a, shoes:0x1d1712, hair:0xd9d6ce, hairStyle:'short', beard:true, moustache:true, coat:true, bulk:1.08, height:.96};
export const MEERA = {skin:0xc28e6c, top:0x5c2430, inner:0xcfc6b8, pants:0x23262e, shoes:0x2b2b2e, hair:0x120c09, hairStyle:'long', female:true, dupatta:0xb3121f, height:0.95};

export function zombieLook(type) {
  if (type==='fire') return {zombie:true, burnt:true, skin:0x2b1c16, top:0x1a1310, pants:0x14110f, shoes:0x0d0b0a, hair:0x0c0a09, hairStyle:'bald', bulk:1.05, height:1};
  if (type==='toxic') return {zombie:true, toxic:true, skin:0x6f8a42, top:0x6e6426, pants:0x4e4a22, shoes:0x26281c, hair:0x1d1812, hairStyle:'bald', bulk:1.16, height:1};
  if (type==='armored') return {zombie:true, vest:0x2f3a46, skin:0x71795f, top:0x20262d, pants:0x1d2228, shoes:0x111213, hair:0x1d1812, hairStyle:'bald', bulk:1.1, height:1.03};
  const skins=[0x71795f,0x6a735f,0x807a62,0x5f6e66], tops=[0x4a4238,0x3d4650,0x5a2f28,0x6b665a,0x39402f,0x7a5a30], pants=[0x2b2d30,0x3b332a,0x25303a];
  const r = a=>a[Math.random()*a.length|0];
  return {zombie:true, skin:r(skins), top:r(tops), pants:r(pants), shoes:0x221c17, hair:0x1d1812,
    crawler:type==='crawler', hump:type==='brute', hairStyle:type==='brute'||Math.random()<0.3?'bald':(Math.random()<0.2?'long':'short'),
    bulk:type==='brute'?1.4:rand(0.9,1.05), height:type==='brute'?1.17:rand(0.93,1.04)};
}

/* ---- guns: barrel points -Z ---- */
const steel = new THREE.MeshStandardMaterial({color:0x62686f, roughness:.36, metalness:.92});
const dark  = new THREE.MeshStandardMaterial({color:0x26292c, roughness:.62, metalness:.25});
const wood  = new THREE.MeshStandardMaterial({color:0x6a3f20, roughness:.5});
const tan   = new THREE.MeshStandardMaterial({color:0x6d6148, roughness:.7, metalness:.05});
const lens  = new THREE.MeshStandardMaterial({color:0x10202c, roughness:.06, metalness:.9});
const brass = new THREE.MeshStandardMaterial({color:0xb08a3a, roughness:.35, metalness:.95});
export function setEnv(tex) { for (const [m,k] of [[steel,1.1],[dark,.5],[wood,.35],[tan,.3],[lens,1.6],[brass,1.1],[forgeM,.8],[glowM,.6]]) { m.envMap=tex; m.envMapIntensity=k; m.needsUpdate=true; } }

const armMats = new Map();
const armMat = c => { if (!armMats.has(c)) armMats.set(c, new THREE.MeshStandardMaterial({color:c, roughness:.9})); return armMats.get(c); };
const glowM = new THREE.MeshStandardMaterial({color:0x123a55, emissive:0x2fb4ff, emissiveIntensity:1.1, roughness:.5});
const shellM = new THREE.MeshStandardMaterial({color:0x8e1f18, roughness:.55});
const forgeM = new THREE.MeshStandardMaterial({color:0x3a1c10, emissive:0x9a3a10, emissiveIntensity:.45, roughness:.5, metalness:.6});

/* opts: arms {skin, sleeve} for the first-person hands, none for a bare gun; up = forged */
export function makeGun(id, arms, up) {
  const skinM = armMat(arms?.skin ?? 0xb98562), sleeve = armMat(arms?.sleeve ?? 0x4e5432);
  const g = new THREE.Group(), by = new Map();
  const put = (geo,m) => { if(!by.has(m)) by.set(m,[]); by.get(m).push(geo.index?geo.toNonIndexed():geo); };
  const b = (w,h,d,x,y,z,m,rx=0) => put(bevelBox(w,h,d,Math.min(w,h,d)*.24).rotateX(rx).translate(x,y,z), m);
  const c = (r,len,x,y,z,m,r2=r) => put(new THREE.CylinderGeometry(r,r2,len,20).rotateX(Math.PI/2).translate(x,y,z), m);
  // side profile [z, y] extruded across the gun with rounded edges
  const p = (pts,w,m,r=.008,x=0,holes) => { const sh=roundPoly(pts,r); if (holes) sh.holes.push(roundPoly(holes,r)); put(extrude(sh,w,Math.min(.006,w*.3)).rotateY(-Math.PI/2).translate(x,0,0), m); };
  const ring = (r,t,y,z,m,arc=Math.PI*2,x=0) => put(new THREE.TorusGeometry(r,t,8,24,arc).translate(x,y,z), m);
  const guard = (z,y=-.048) => { put(new THREE.TorusGeometry(.023,.0035,8,20,Math.PI*1.1).rotateZ(Math.PI*.95).rotateY(-Math.PI/2).translate(0,y+.008,z), dark); p([[z-.004,y+.016],[z+.004,y+.016],[z+.001,y-.008],[z-.006,y-.004]],.007,steel,.003); };
  const rail = (z0,z1,y,w=.022) => { b(w*.8,.006,z1-z0,0,y,(z0+z1)/2,dark); for (let z=z0+.008;z<z1;z+=.017) b(w,.006,.009,0,y+.005,z,dark); };
  const post = (z,y0) => p([[z-.012,y0],[z+.012,y0],[z+.003,.062],[z-.003,.062]],.005,dark,.002);
  const peep = (z,y0) => { ring(.0105,.0028,.0625,z,dark); p([[z-.01,y0],[z+.01,y0],[z+.004,.053],[z-.004,.053]],.012,dark,.002); };
  const grip = (z,m=dark,w=.032) => p([[z-.024,-.024],[z+.02,-.024],[z+.026,-.05],[z+.037,-.122],[z-.004,-.13],[z-.012,-.075]],w,m,.012);
  let len;
  if (id==='pistol') {
    p([[-.168,.002],[-.166,.036],[-.156,.044],[.036,.044],[.047,.034],[.047,.002]],.031,steel,.006);
    for (let i=0;i<6;i++) b(.0325,.026,.0028,0,.023,.012+i*.0055,dark);
    b(.012,.012,.05,.0125,.032,-.055,dark); c(.0075,.02,0,.024,-.172,dark); c(.0045,.021,0,.024,-.173,lens);
    p([[-.158,.004],[-.156,-.014],[-.06,-.02],[-.035,-.02],[.03,-.02],[.048,.004]],.028,dark,.005);
    p([[-.012,-.012],[.038,-.012],[.036,-.05],[.05,-.122],[.004,-.128],[-.004,-.075]],.031,dark,.011); guard(-.032,-.03);
    post(-.152,.04); for (const x of [-.0075,.0075]) b(.006,.014,.008,x,.05,.036,dark); len=.2;
  } else if (id==='ar') {
    p([[-.205,-.034],[-.205,.028],[-.19,.034],[.055,.034],[.082,.022],[.084,-.006],[.05,-.034],[-.09,-.04]],.044,steel,.01);
    b(.004,.018,.07,.0225,.012,-.05,dark); c(.006,.018,.027,.014,.03,steel);
    p([[-.455,-.02],[-.455,.02],[-.44,.027],[-.2,.031],[-.2,-.036],[-.3,-.034]],.05,tan,.012);
    for (let i=0;i<5;i++) for (const x of [-.0255,.0255]) put(new THREE.CapsuleGeometry(.0055,.018,4,8).rotateX(Math.PI/2).scale(.3,1,1).translate(x,.004,-.42+i*.045), dark);
    c(.0105,.2,0,.005,-.54,steel); c(.0165,.03,0,.005,-.47,dark); c(.016,.06,0,.005,-.65,dark); for (let i=0;i<3;i++) ring(.0162,.002,.005,-.665+i*.014,steel);
    p([[-.165,-.03],[-.1,-.03],[-.104,-.09],[-.126,-.15],[-.186,-.138],[-.17,-.085]],.026,dark,.007);
    grip(.028); guard(-.03); rail(-.19,.045,.037);
    p([[.07,.024],[.25,.03],[.268,.018],[.268,-.078],[.245,-.084],[.2,-.045],[.085,-.022]],.036,tan,.016); b(.034,.1,.014,0,-.026,.272,dark);
    post(-.42,.024); peep(.02,.036); len=.68;
  } else if (id==='smg') {
    p([[-.215,-.02],[-.212,.026],[-.2,.034],[.03,.034],[.052,.02],[.052,-.02],[.03,-.032],[-.1,-.034]],.044,dark,.012);
    c(.0205,.13,0,.006,-.275,steel); for (let i=0;i<4;i++) for (const a of [0,1,2,3]) put(new THREE.SphereGeometry(.0065,8,6).scale(1,1,1.6).translate(Math.cos(a*1.57+.78)*.0185,.006+Math.sin(a*1.57+.78)*.0185,-.325+i*.032), dark);
    c(.0085,.07,0,.006,-.365,steel); c(.0125,.022,0,.006,-.392,dark);
    p([[-.142,-.03],[-.1,-.03],[-.1,-.2],[-.112,-.212],[-.142,-.206]],.026,steel,.005); p([[-.15,-.026],[-.092,-.026],[-.095,-.064],[-.147,-.064]],.034,dark,.006);
    grip(.028); guard(-.03); c(.006,.022,.026,.018,-.08,steel);
    for (const x of [-.017,.017]) c(.0055,.17,x,.016,.13,steel); p([[.2,.026],[.214,.026],[.222,-.02],[.214,-.075],[.2,-.07],[.206,-.02]],.042,dark,.006);
    post(-.2,.03); peep(.015,.034); len=.4;
  } else if (id==='sniper') {
    p([[-.33,-.012],[-.32,.014],[-.06,.018],[.07,.018],[.1,.008],[.2,.022],[.285,.018],[.3,.0],[.298,-.088],[.27,-.09],[.18,-.052],[.108,-.05],[.078,-.128],[.04,-.13],[.032,-.066],[.01,-.046],[-.1,-.044],[-.24,-.036]],.044,wood,.018);
    b(.036,.1,.016,0,-.036,.303,dark); p([[-.16,.012],[-.16,.04],[.05,.04],[.062,.026],[.062,.012]],.034,steel,.008);
    c(.0135,.56,0,.026,-.44,steel,.0105); c(.019,.075,0,.026,-.74,dark); for (let i=0;i<3;i++) ring(.0192,.002,.026,-.765+i*.02,steel);
    c(.015,.26,0,.076,-.06,dark); c(.0245,.06,0,.076,-.2,dark,.016); c(.0215,.045,0,.076,.075,dark,.024); c(.022,.004,0,.076,-.231,lens); c(.019,.004,0,.076,.099,lens);
    put(new THREE.CylinderGeometry(.009,.009,.016,14).translate(0,.096,-.06), dark); for (const z of [-.12,.0]) { ring(.0165,.004,.076,z,steel); b(.014,.028,.018,0,.05,z,steel); }
    c(.0045,.05,.028,.03,.035,steel); put(new THREE.SphereGeometry(.0105,14,10).translate(.05,.012,.055), steel); put(new THREE.CylinderGeometry(.0045,.0045,.038,10).rotateZ(1.1).translate(.036,.02,.055), steel);
    b(.026,.045,.07,0,-.062,-.08,dark); guard(-.02,-.056); len=.79;
  } else if (id==='lmg') {
    p([[-.26,-.036],[-.26,.034],[-.24,.046],[.07,.046],[.092,.03],[.092,-.024],[.06,-.044]],.062,dark,.012);
    p([[-.24,.044],[-.235,.056],[-.02,.056],[.0,.044]],.05,steel,.006);
    c(.0145,.32,0,.012,-.42,steel); c(.026,.2,0,.012,-.35,dark); for (let i=0;i<7;i++) ring(.0262,.0028,.012,-.435+i*.026,steel); c(.02,.05,0,.012,-.585,dark,.014);
    p([[-.19,-.034],[-.06,-.034],[-.058,-.125],[-.075,-.142],[-.175,-.142],[-.192,-.125]],.085,tan,.02,-.03); for (let i=0;i<5;i++) put(new THREE.CapsuleGeometry(.0055,.03,4,8).rotateZ(Math.PI/2).translate(-.045+i*.0045,-.02+i*.013,-.115), brass);
    grip(.046,dark,.034); guard(-.012,-.056); p([[.085,.03],[.26,.034],[.275,.02],[.275,-.085],[.25,-.09],[.2,-.048],[.09,-.026]],.044,dark,.016);
    for (const x of [-1,1]) { const L=new THREE.CapsuleGeometry(.0055,.15,4,10).rotateX(1.25).rotateY(x*.12).translate(x*.022,-.022,-.4); put(L, steel); }
    put(new THREE.TorusGeometry(.035,.0055,8,18,Math.PI).rotateY(Math.PI/2).translate(0,.052,-.27), steel); post(-.5,.024); peep(.02,.05); len=.61;
  } else if (id==='plasma') {
    p([[-.22,-.028],[-.24,.0],[-.21,.036],[-.16,.05],[.03,.05],[.075,.028],[.08,-.014],[.04,-.038],[-.14,-.044]],.062,steel,.022);
    c(.024,.18,0,.008,-.3,dark,.03); for (const z of [-.24,-.285,-.33,-.37]) ring(.031,.0062,.008,z,glowM); c(.011,.03,0,.008,-.395,glowM); ring(.021,.005,.008,-.392,steel);
    for (const x of [-.032,.032]) put(new THREE.CapsuleGeometry(.0085,.11,6,12).rotateX(Math.PI/2).translate(x,.018,-.07), glowM);
    p([[-.15,-.036],[-.06,-.036],[-.07,-.1],[-.092,-.112],[-.13,-.108],[-.146,-.09]],.036,dark,.014); c(.013,.05,0,-.078,-.105,glowM);
    grip(.046,dark,.034); guard(-.012,-.05); p([[.07,.03],[.2,.034],[.222,.016],[.222,-.06],[.2,-.066],[.16,-.03],[.08,-.018]],.044,dark,.018,0,[[.1,.014],[.185,.016],[.185,-.018],[.155,-.008],[.1,-.006]]);
    post(-.2,.036); peep(.02,.05); len=.43;
  } else {
    p([[-.185,-.034],[-.185,.03],[-.165,.04],[.05,.04],[.078,.018],[.08,-.012],[.05,-.036]],.046,steel,.012); b(.004,.02,.075,.0235,.012,-.07,dark); for (let i=0;i<3;i++) c(.0085,.048,-.028,.012-i*.02,-.1,shellM);
    c(.0155,.43,0,.02,-.39,steel); c(.0135,.36,0,-.016,-.355,dark); c(.0165,.02,0,-.016,-.54,steel); b(.012,.036,.016,0,.002,-.545,steel);
    p([[-.42,-.036],[-.425,.0],[-.41,.006],[-.255,.006],[-.24,-.0],[-.245,-.036],[-.33,-.043]],.05,wood,.014); for (let i=0;i<7;i++) p([[-.4+i*.021,-.043],[-.392+i*.021,-.043],[-.392+i*.021,.002],[-.4+i*.021,.002]],.053,dark,.002);
    p([[.06,.018],[.12,.006],[.25,.012],[.285,.004],[.292,-.01],[.29,-.1],[.262,-.104],[.17,-.062],[.112,-.062],[.09,-.118],[.05,-.122],[.044,-.05],[.05,-.024]],.04,wood,.016); b(.036,.1,.016,0,-.05,.294,dark);
    guard(-.01,-.052); put(new THREE.SphereGeometry(.0045,10,8).translate(0,.06,-.59), brass); b(.006,.022,.014,0,.045,-.59,dark); b(.004,.008,.04,-.008,.052,.0,dark); b(.004,.008,.04,.008,.052,.0,dark); len=.61;
  }
  if (up) { for (const x of [-1,1]) put(new THREE.CapsuleGeometry(.004,.13,4,8).rotateX(Math.PI/2).translate(x*(id==='pistol'?.016:.026),id==='pistol'?.012:.0,-.06), forgeM); ring(id==='pistol'?.014:.021,.004,id==='shotgun'||id==='sniper'?.022:.01,-len+.04,forgeM); }
  // hands (curled fingers) + forearms
  if (arms) {
  const R = .0078;
  const cap = (x,y,z) => put(new THREE.SphereGeometry(R,8,6).translate(x,y,z), skinM);
  const finger = (rad,arc,start,x,y,z,tilt=0) => { // arc in the XY plane, then tilted about X
    put(new THREE.TorusGeometry(rad,R,8,18,arc).rotateZ(start).rotateX(tilt).translate(x,y,z), skinM);
    for (const t of [start,start+arc]) { const v=new THREE.Vector3(Math.cos(t)*rad,Math.sin(t)*rad,0).applyAxisAngle(new THREE.Vector3(1,0,0),tilt); cap(x+v.x,y+v.y,z+v.z); }
  };
  const rod2 = (a,b,r0,r1,m) => { const d=b.clone().sub(a); put(new THREE.CylinderGeometry(r1,r0,d.length(),14).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.clone().normalize())).translate((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2), m); put(new THREE.SphereGeometry(r1,10,8).translate(b.x,b.y,b.z), m); };
  const P3 = (x,y,z) => new THREE.Vector3(x,y,z);
  // right hand wraps the grip, fingers across its front
  const hold = id==='pistol' ? [-.052,.016] : id==='shotgun' ? [-.062,.048] : [-.064,.028];
  for (let i=0;i<3;i++) finger(.024, Math.PI*1.08, -.04*Math.PI, 0, hold[0]-i*.0165, hold[1]+i*.004, -Math.PI/2);
  put(new THREE.SphereGeometry(.026,14,10).scale(.8,1.35,.95).translate(.013,hold[0]-.014,hold[1]+.022), skinM);
  rod2(P3(.02,hold[0]+.012,hold[1]+.02), P3(.02,hold[0]+.016,hold[1]-.028), R*1.05, R, skinM);   // trigger finger
  rod2(P3(-.006,hold[0]+.016,hold[1]+.03), P3(-.024,hold[0]+.018,hold[1]-.012), R*1.4, R, skinM); // thumb
  const wrist = P3(.022,hold[0]-.04,hold[1]+.05);
  rod2(P3(.014,hold[0]-.016,hold[1]+.028), wrist, .024, .022, skinM);
  rod2(wrist, P3(.15,hold[0]-.31,hold[1]+.55), .027, .048, sleeve);
  // left hand: under the fore-end for long guns, cupping the grip for the pistol
  const fz = id==='pistol' ? .018 : id==='smg' ? -.21 : -.3;
  const fy = id==='pistol' ? -.062 : id==='shotgun' ? -.02 : id==='smg' ? .002 : -.004;
  if (id==='pistol') for (let i=0;i<3;i++) finger(.033, Math.PI*.95, Math.PI*.2, -.002, fy-.008-i*.0165, fz+.002+i*.004, -Math.PI/2);
  else for (let i=0;i<4;i++) finger(.032, Math.PI*1.12, Math.PI*.9, 0, fy, fz-.03+i*.019);
  const palm = P3(id==='pistol'?-.026:-.018, fy-(id==='pistol'?.03:.033), fz+(id==='pistol'?.02:0));
  put(new THREE.SphereGeometry(.024,14,10).scale(1.05,.75,1.55).translate(palm.x,palm.y,palm.z), skinM);
  const w2 = P3(palm.x-.028,palm.y-.022,palm.z+.045);
  rod2(palm, w2, .022, .021, skinM);
  rod2(w2, P3(palm.x-.32,palm.y-.21,palm.z+.52), .026, .048, sleeve);
  }
  for (const [m,list] of by) g.add(new THREE.Mesh(mergeGeometries(list), m));
  g.userData.len = len;
  return g;
}
