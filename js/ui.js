// liquid glass: panels bend the scene behind their rim (Chromium), other browsers get plain blur
const NS='http://www.w3.org/2000/svg', calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canLens = !!window.chrome && CSS.supports('backdrop-filter','url(#a)');
let svg, n=0;

function lens(el) {
  if (!svg) { svg=document.createElementNS(NS,'svg'); svg.setAttribute('width',0); svg.setAttribute('height',0); svg.style.position='absolute'; document.body.appendChild(svg); }
  const id='lens'+(n++); let size='';
  const build = () => {
    const w=el.offsetWidth, h=el.offsetHeight; if (!w || !h || size===w+'x'+h) return; size=w+'x'+h;
    const q=2, W=Math.ceil(w/q), H=Math.ceil(h/q), r=(parseFloat(getComputedStyle(el).borderTopLeftRadius)||24)/q, rim=26/q;
    const c=document.createElement('canvas'); c.width=W; c.height=H; const x=c.getContext('2d'), d=x.createImageData(W,H), p=d.data;
    for (let j=0,i=0;j<H;j++) for (let k=0;k<W;k++,i+=4) {
      const px=k+.5-W/2, py=j+.5-H/2, qx=Math.abs(px)-W/2+r, qy=Math.abs(py)-H/2+r, l=Math.hypot(Math.max(qx,0),Math.max(qy,0)), dist=r-l-Math.min(Math.max(qx,qy),0);
      let nx=0, ny=0; if (qx>0&&qy>0) { nx=qx/l; ny=qy/l; } else if (qx>qy) nx=1; else ny=1;
      const t=Math.max(0,1-Math.max(0,dist)/rim), k2=t*t*127;
      p[i]=128-Math.sign(px)*nx*k2; p[i+1]=128-Math.sign(py)*ny*k2; p[i+2]=128; p[i+3]=255;
    }
    x.putImageData(d,0,0);
    document.getElementById(id)?.remove();
    const f=document.createElementNS(NS,'filter'); f.id=id;
    for (const [a,v] of [['filterUnits','userSpaceOnUse'],['primitiveUnits','userSpaceOnUse'],['x',0],['y',0],['width',w],['height',h],['color-interpolation-filters','sRGB']]) f.setAttribute(a,v);
    f.innerHTML=`<feImage href="${c.toDataURL()}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="70" xChannelSelector="R" yChannelSelector="G"/>`;
    svg.appendChild(f); el.style.backdropFilter=`blur(5px) url(#${id}) saturate(1.5)`;
  };
  let t; new ResizeObserver(()=>{ clearTimeout(t); t=setTimeout(build,60); }).observe(el);
}
export function initUi() {
  if (canLens) document.querySelectorAll('.panel').forEach(lens);
  // light follows the pointer across a panel
  document.querySelectorAll('.panel').forEach(el => el.addEventListener('pointermove', e => { const b=el.getBoundingClientRect(); el.style.setProperty('--mx',e.clientX-b.left+'px'); el.style.setProperty('--my',e.clientY-b.top+el.scrollTop+'px'); }));
}
const fade = document.getElementById('fade');
export const curtain = (ms=450) => fade.animate([{opacity:1},{opacity:0}], {duration:ms, easing:'ease-out'});
export const pop = (el, k=1.18) => { if (!calm) el.animate([{transform:`scale(${k})`},{transform:'scale(1)'}], {duration:260, easing:'cubic-bezier(.2,.9,.3,1)'}); };
export function gain(box, v) {
  if (calm || box.childElementCount>5) return;
  const s=document.createElement('span'); s.textContent='+'+v; box.appendChild(s);
  s.animate([{transform:'translateY(6px)',opacity:0},{transform:'none',opacity:1,offset:.2},{transform:'translateY(-26px)',opacity:0}], {duration:900, easing:'ease-out'}).onfinish=()=>s.remove();
}
// menu camera drifts a little with the pointer
const ptr={x:0,y:0,sx:0,sy:0}; addEventListener('pointermove', e=>{ ptr.x=e.clientX/innerWidth-.5; ptr.y=e.clientY/innerHeight-.5; });
export function drift(dt) { const k=calm?0:1-Math.exp(-dt*4); ptr.sx+=(ptr.x-ptr.sx)*k; ptr.sy+=(ptr.y-ptr.sy)*k; return ptr; }
