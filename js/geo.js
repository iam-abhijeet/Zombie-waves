// shape helpers: bevelled boxes and rounded extrusions, so nothing has razor-sharp cube edges
import * as THREE from 'three';

/* Box with chamfered edges. Normals blend across the chamfer, so edges catch light like rounded ones.
   UVs are planar and world-scaled (1 repeat = 2 m). */
export function bevelBox(w, h, d, c = Math.min(.035, Math.min(w,h,d)*.22)) {
  const H=[w/2,h/2,d/2], P=[], N=[], U=[];
  const vert = (s,a) => { const p=[0,1,2].map(k => s[k]*(k===a ? H[k] : H[k]-c)), n=[0,0,0]; n[a]=s[a]; return {p,n}; };
  const tri = (a,b,e,ax) => {
    const u=b.p.map((v,i)=>v-a.p[i]), v=e.p.map((q,i)=>q-a.p[i]), g=[u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
    if (g.reduce((s,q,i)=>s+q*(a.n[i]+b.n[i]+e.n[i]),0) < 0) [b,e]=[e,b];
    for (const q of [a,b,e]) { P.push(...q.p); N.push(...q.n); const [i,j]=[[2,1],[0,2],[0,1]][ax]; U.push((q.p[i]+H[i])/2, (q.p[j]+H[j])/2); }
  };
  const quad = (a,b,e,f,ax) => { tri(a,b,e,ax); tri(a,e,f,ax); };
  const S = (o) => [0,1,2].map(k=>o[k]);
  for (let a=0;a<3;a++) { const b=(a+1)%3, t=(a+2)%3;
    for (const s of [-1,1]) {
      quad(...[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>vert(S({[a]:s,[b]:x,[t]:y}),a)), a);
      for (const r of [-1,1]) { const lo=S({[a]:s,[b]:r,[t]:-1}), hi=S({[a]:s,[b]:r,[t]:1}); quad(vert(lo,a),vert(lo,b),vert(hi,b),vert(hi,a),a); }
    } }
  for (const x of [-1,1]) for (const y of [-1,1]) for (const z of [-1,1]) tri(vert([x,y,z],0),vert([x,y,z],1),vert([x,y,z],2),0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P,3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N,3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U,2));
  return g;
}

/* polygon with rounded corners; points are [x, y, radius?] */
export function roundPoly(pts, r=.006) {
  const s = new THREE.Shape(), n = pts.length;
  pts.forEach((p,i) => {
    const a=pts[(i+n-1)%n], b=pts[(i+1)%n], la=Math.hypot(a[0]-p[0],a[1]-p[1]), lb=Math.hypot(b[0]-p[0],b[1]-p[1]), k=Math.min(p[2]??r, la*.48, lb*.48);
    const x0=p[0]+(a[0]-p[0])/la*k, y0=p[1]+(a[1]-p[1])/la*k, x1=p[0]+(b[0]-p[0])/lb*k, y1=p[1]+(b[1]-p[1])/lb*k;
    i ? s.lineTo(x0,y0) : s.moveTo(x0,y0); s.quadraticCurveTo(p[0],p[1],x1,y1);
  });
  s.closePath(); return s;
}
export const roundRect = (w,h,r,y=0) => roundPoly([[-w/2,y],[w/2,y],[w/2,y+h],[-w/2,y+h]].map((p,i)=>[...p, Array.isArray(r)?r[i]:r]));

/* extrude along z, centred on z=0, bevel kept inside the outline */
export function extrude(shape, depth, bevel=.004, curve=5, seg=2) {
  const b = Math.min(bevel, depth*.45);
  const g = new THREE.ExtrudeGeometry(shape, {depth:depth-2*b, bevelEnabled:b>0, bevelThickness:b, bevelSize:b, bevelOffset:-b, bevelSegments:seg, curveSegments:curve});
  g.translate(0,0,-depth/2+b); const uv=g.attributes.uv; for (let i=0;i<uv.count;i++) uv.setXY(i, uv.getX(i)/2, uv.getY(i)/2);
  return g;
}

/* lumpy rock / foliage blob */
export function blob(r, detail=2, rough=.25, seed=Math.random()*99) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
  for (let i=0;i<p.count;i++) { const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    const k = r*(1 + rough*(Math.sin(x*3.1+seed)*Math.sin(y*2.7+seed*2)*Math.sin(z*3.3+seed*3) + .5*Math.sin(x*7+seed)*Math.sin(z*6.1-seed) ));
    p.setXYZ(i,x*k,y*k,z*k); const n=g.attributes.normal; n.setXYZ(i,x,y,z); }
  return g;
}
