// background score, generated live: D minor, 104 bpm. Layers fade in and out with the danger level (0..1).
import { settings, audioGraph } from './core.js';

const STEP = 60/104/4, hz = n => 440*2**((n-69)/12);
const CHORDS = [[38,[62,65,69]],[34,[58,62,65]],[31,[58,62,67]],[33,[57,61,64]]];   // Dm Bb Gm A: bass note, chord
const RIFF = [0,-1,-1,0,-1,2,-1,-1,1,-1,-1,1,-1,2,-1,-1], BELL = [[0,2],[6,1],[12,0]];
let bus, lay, step=0, next=0, level=0, want=0, noise;

function build({ac, master}) {
  bus = ac.createGain(); bus.gain.value=0; bus.connect(master);
  const echo=ac.createDelay(1), fb=ac.createGain(), wet=ac.createGain(); echo.delayTime.value=STEP*3; fb.gain.value=.38; wet.gain.value=.4; echo.connect(fb).connect(echo); echo.connect(wet).connect(bus);
  lay = {}; for (const k of ['pad','bass','drum','hat','lead','bell']) { lay[k]=ac.createGain(); lay[k].gain.value=0; lay[k].connect(bus); }
  lay.lead.connect(echo); lay.bell.connect(echo);
  noise = ac.createBuffer(1, ac.sampleRate/2, ac.sampleRate); const d=noise.getChannelData(0); for (let i=0;i<d.length;i++) d[i]=Math.random()*2-1;
}
function note(ac, out, type, f, t, len, vol, cut, det=0) {
  const o=ac.createOscillator(), g=ac.createGain(), q=ac.createBiquadFilter(); o.type=type; o.frequency.value=f; o.detune.value=det; q.type='lowpass'; q.frequency.setValueAtTime(cut,t); q.frequency.exponentialRampToValueAtTime(Math.max(80,cut*.35),t+len);
  g.gain.setValueAtTime(.0001,t); g.gain.linearRampToValueAtTime(vol,t+Math.min(.02,len*.2)); g.gain.exponentialRampToValueAtTime(.0001,t+len); o.connect(q).connect(g).connect(out); o.start(t); o.stop(t+len+.02);
}
function hit(ac, out, t, len, vol, type, f) { const s=ac.createBufferSource(), q=ac.createBiquadFilter(), g=ac.createGain(); s.buffer=noise; q.type=type; q.frequency.value=f; g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(.0001,t+len); s.connect(q).connect(g).connect(out); s.start(t); s.stop(t+len); }
function kick(ac, out, t, vol, f=120) { const o=ac.createOscillator(), g=ac.createGain(); o.frequency.setValueAtTime(f,t); o.frequency.exponentialRampToValueAtTime(38,t+.12); g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(.0001,t+.32); o.connect(g).connect(out); o.start(t); o.stop(t+.34); }

function play(ac, n, t) {
  const s=n%16, bar=(n>>4)%8, [root,ch]=CHORDS[bar%4];
  if (s===0) { for (const c of ch) for (const d of [-9,8]) { const o=ac.createOscillator(), g=ac.createGain(), q=ac.createBiquadFilter(), len=STEP*17; o.type='sawtooth'; o.frequency.value=hz(c-12); o.detune.value=d; q.type='lowpass'; q.frequency.value=420; g.gain.setValueAtTime(.0001,t); g.gain.linearRampToValueAtTime(.045,t+.7); g.gain.linearRampToValueAtTime(.0001,t+len); o.connect(q).connect(g).connect(lay.pad); o.start(t); o.stop(t+len); } note(ac,lay.pad,'sine',hz(root),t,STEP*15,.2,300); }
  if (s%2===0) note(ac,lay.bass,'sawtooth',hz(root+(s===6||s===14?12:0)),t,STEP*1.7,.24,s%8?420:700);
  if (s===0||s===8||(s===10&&bar%2)) kick(ac,lay.drum,t,.75); if (s===4||s===12) { hit(ac,lay.drum,t,.17,.34,'bandpass',1700); kick(ac,lay.drum,t,.22,220); }
  if (bar%4===3 && s>11) kick(ac,lay.drum,t,.4,90+s*14);
  if (s%2===0) hit(ac,lay.hat,t,s%4===2?.09:.035,.14,'highpass',7800);
  if (RIFF[s]>=0) note(ac,lay.lead,'square',hz(ch[RIFF[s]]+(bar>3?12:0)),t,STEP*1.6,.075,1500,5);
  for (const [k,i] of BELL) if (s===k && bar%2===0) note(ac,lay.bell,'triangle',hz(ch[i]+12),t,1.5,.11,2600);
}
// call often; danger 0 = menu or quiet, 1 = overrun
export function music(danger) {
  const a=audioGraph(); if (!a || a.ac.state!=='running') return; const {ac}=a; want=danger;
  if (!bus) build(a);
  const now=ac.currentTime; if (next<now-.2) { next=now+.06; level=want; } level+=(want-level)*.02;
  bus.gain.setTargetAtTime(settings.music*2.2*(a.duck?.35:1), now, .12);
  const on=(x,lo,hi)=>Math.max(0,Math.min(1,(x-lo)/(hi-lo)));
  const v={pad:1-.45*on(level,.4,.9), bass:on(level,.18,.4), drum:on(level,.3,.5), hat:on(level,.45,.65)*.8, lead:on(level,.55,.8), bell:1-on(level,.3,.55)};
  for (const k in v) lay[k].gain.setTargetAtTime(v[k], now, .3);
  while (next<now+.22) { if (settings.music>0) play(ac, step, next); step=(step+1)%128; next+=STEP; }
}
export const dangerOf = (S, p) => !S || S.over ? 0 : S.breakT>0 || S.left===0 ? .12 : Math.min(1, .3 + Math.min(.45, S.zombies.filter(z=>!z.dead && (!p || Math.hypot(z.x-p.x,z.z-p.z)<22)).length*.035) + Math.min(.12,S.round*.015) + (p && p.hp<p.max*.35 ? .18 : 0));
