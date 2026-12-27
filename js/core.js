// settings, key bindings, procedural audio
export const DEFAULT_KEYS = {forward:'KeyW',back:'KeyS',left:'KeyA',right:'KeyD',jump:'Space',sprint:'ShiftLeft',reload:'KeyR',melee:'KeyV',grenade:'KeyG',interact:'KeyF',weapon1:'Digit1',weapon2:'Digit2'};
const DEF = {sens:1,deadzone:.15,padSens:1,aimAssist:.5,pad:{},name:'',char:'aarav',map:'adda',botChar:'meera',fov:75,vol:0.7,invert:false,showFps:true,quality:'high',bot:true,keys:{},layout:{},tsize:1,topac:0.6};
let saved = {};
try { saved = JSON.parse(localStorage.getItem('zw_settings')) || {}; } catch {}
export const DEFAULT_PAD = {fire:7, ads:6, jump:0, reload:2, melee:5, grenade:4, interact:3, swap:1, sprint:10};
export const settings = {...DEF, ...saved, keys:{...DEFAULT_KEYS, ...saved.keys}, pad:{...DEFAULT_PAD, ...saved.pad}};
export const save = () => { try { localStorage.setItem('zw_settings', JSON.stringify(settings)); } catch {} };

export const rand = (a,b) => a + Math.random()*(b-a);
export const clamp = (v,a,b) => v<a?a:v>b?b:v;
export const pick = a => a[Math.random()*a.length|0];

let ac, master, noiseBuf;
export function initAudio() {
  if (ac) { ac.resume(); return; }
  ac = new AudioContext();
  master = ac.createGain(); master.gain.value = settings.vol;
  // limiter so a crowded fight (many guns + explosions) doesn't clip
  const lim = ac.createDynamicsCompressor(), out = ac.createGain();
  lim.threshold.value=-12; lim.knee.value=6; lim.ratio.value=20; lim.attack.value=.002; lim.release.value=.2; out.gain.value=.8;
  master.connect(lim).connect(out).connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate*2, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i=0;i<d.length;i++) d[i] = Math.random()*2-1;
  // ambient wind
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type='lowpass'; f.frequency.value=260; g.gain.value=0.12;
  l.frequency.value=0.09; lg.gain.value=140; l.connect(lg).connect(f.frequency);
  s.connect(f).connect(g).connect(master); s.start(); l.start();
}
export const setVolume = v => { if (master) master.gain.value = v; };

function noise(dur, freq, vol, type='lowpass', delay=0) {
  const t = ac.currentTime+delay, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.001,t+dur);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t+dur);
}
function tone(f0, f1, dur, vol, type='sine', delay=0, cut=0) {
  const t = ac.currentTime+delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0,t); o.frequency.exponentialRampToValueAtTime(Math.max(f1,1),t+dur);
  g.gain.setValueAtTime(0.001,t); g.gain.exponentialRampToValueAtTime(Math.max(vol,0.002),t+0.01); g.gain.exponentialRampToValueAtTime(0.001,t+dur);
  if (cut) { const f = ac.createBiquadFilter(); f.type='lowpass'; f.frequency.value=cut; o.connect(f).connect(g); } else o.connect(g);
  g.connect(master); o.start(t); o.stop(t+dur);
}
const SOUNDS = {
  pistol:v=>{noise(.14,2600,.5*v); tone(180,50,.12,.4*v,'triangle');},
  ar:v=>{noise(.12,1900,.5*v); tone(140,45,.1,.45*v,'square',0,900);},
  smg:v=>{noise(.08,3200,.35*v); tone(220,70,.06,.25*v,'triangle');},
  sniper:v=>{noise(.5,1500,.9*v); tone(130,35,.4,.55*v,'square',0,800); noise(.1,5000,.3*v,'highpass');},
  plasma:v=>{tone(900,120,.22,.3*v,'sawtooth',0,2600); tone(1400,300,.12,.2*v,'square'); noise(.12,3000,.25*v,'bandpass');},
  shotgun:v=>{noise(.4,1100,.9*v); tone(100,30,.3,.6*v,'triangle');},
  reload:v=>{noise(.05,3000,.3*v,'highpass'); noise(.06,2000,.3*v,'highpass',.35); noise(.07,4000,.35*v,'highpass',.7);},
  empty:v=>noise(.04,3500,.25*v,'highpass'),
  groan:v=>{const f=rand(70,120); tone(f,f*rand(.6,1.3),rand(.5,1.1),.16*v,'sawtooth',0,rand(350,800));},
  hit:v=>noise(.09,600,.4*v),
  knife:v=>noise(.15,1500,.4*v,'bandpass'),
  hurt:v=>{tone(220,90,.25,.3*v,'sawtooth',0,700); noise(.15,500,.4*v);},
  plank:v=>{noise(.18,800,.6*v); tone(160,60,.15,.3*v,'square',0,500);},
  buy:v=>{tone(660,660,.09,.2*v); tone(990,990,.14,.2*v,'sine',.08);},
  deny:v=>tone(140,110,.2,.2*v,'square',0,600),
  jingle:v=>[523,659,784,1047,784,1047].forEach((f,i)=>tone(f,f,.22,.2*v,'triangle',i*.13)),
  crate:v=>{for(let i=0;i<20;i++) tone(400+(i%5)*130,400+(i%5)*130,.1,.15*v,'sine',i*.13);},
  round:v=>{tone(98,92,1.8,.35*v,'sawtooth',0,500); tone(147,138,1.8,.25*v,'sawtooth',.1,600); tone(392,370,1.2,.12*v,'triangle',.5);},
  powerup:v=>[440,554,659,880].forEach((f,i)=>tone(f,f*1.01,.2,.2*v,'square',i*.07,2000)),
  boom:v=>{noise(.9,500,1*v); tone(90,25,.7,.7*v,'sine');},
};
export function sfx(name, vol=1) { if (ac && vol>0.02) SOUNDS[name]?.(vol); }
