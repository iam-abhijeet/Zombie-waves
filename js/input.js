// keyboard, mouse, touch and gamepad all write into one `input`
import { settings, save, initAudio } from './core.js';

export const input = {held:{}, pressed:{}, moveX:0, moveY:0, yaw:0, pitch:0, zoom:1, source:'mouse'};
export const isTouch = matchMedia('(pointer:coarse)').matches || new URLSearchParams(location.search).has('touch');
let playing = () => false, onPause = () => {}, rebind = null, redraw = () => {};
const clampPitch = () => input.pitch = Math.max(-1.4, Math.min(1.4, input.pitch));
function look(dx,dy) { input.yaw -= dx; input.pitch -= dy*(settings.invert?-1:1); clampPitch(); }
const down = a => { if (!input.held[a]) input.pressed[a]=true; input.held[a]=true; };
const release = a => { input.held[a]=false; };
export function clearInput() { input.held={}; input.pressed={}; input.moveX=input.moveY=0; }
export function startRebind(kind, action, done) { rebind={kind, action}; redraw=done; }
export const rebinding = () => rebind;

const keys = {x:0,y:0}, stickV = {x:0,y:0}, padV = {x:0,y:0};
const merge = () => { input.moveX = keys.x||stickV.x||padV.x; input.moveY = keys.y||stickV.y||padV.y; };
const keyMove = () => { keys.x = (input.held.right?1:0)-(input.held.left?1:0); keys.y = (input.held.forward?1:0)-(input.held.back?1:0); merge(); };
const actionFor = code => Object.keys(settings.keys).find(a => settings.keys[a]===code);

export function initInput(canvas, isPlaying, pause) {
  playing = isPlaying; onPause = pause;
  addEventListener('keydown', e => {
    if (rebind?.kind==='key') { e.preventDefault(); if (e.code!=='Escape') settings.keys[rebind.action]=e.code; rebind=null; save(); redraw(); return; }
    if ((e.code==='Escape' || e.code==='KeyP') && playing(true)) return onPause(e.code==='Escape');
    const a = actionFor(e.code); if (!a || !playing()) return;
    e.preventDefault(); input.source='mouse'; down(a); keyMove();
  });
  addEventListener('keyup', e => { const a = actionFor(e.code); if (a) { release(a); keyMove(); } });
  canvas.addEventListener('mousedown', e => {
    if (!playing() || isTouch) return;
    if (document.pointerLockElement !== canvas) lock(canvas);
    input.source='mouse'; down(e.button===2?'ads':'fire');
  });
  addEventListener('mouseup', e => release(e.button===2?'ads':'fire'));
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('mousemove', e => {
    if (document.pointerLockElement!==canvas || !playing()) return;
    const k = .0022*settings.sens*(input.zoom||1); look(e.movementX*k, e.movementY*k);
  });
  addEventListener('wheel', () => { if (playing()) input.pressed.swap = true; }, {passive:true});
  let wasLocked = false;
  document.addEventListener('pointerlockchange', () => { const l = document.pointerLockElement===canvas; if (wasLocked && !l && playing()) onPause(true); wasLocked = l; });
  initTouch(canvas);
}
export function lock(canvas) { if (!isTouch) try { canvas.requestPointerLock()?.catch?.(()=>{}); } catch {} }

/* ---------- touch ---------- */
const DEFAULT_LAYOUT = {stick:[13,72], fire:[88,68], ads:[88,45], jump:[95,86], reload:[77,84], melee:[72,66], grenade:[77,47], interact:[60,80], swap:[66,90], sprint:[24,48]};
const $ = s => document.querySelector(s);
let editing = false, ctl;
export function applyLayout() {
  for (const [k,el] of Object.entries(ctl)) { const [x,y] = settings.layout[k] || DEFAULT_LAYOUT[k]; el.style.left=x+'%'; el.style.top=y+'%'; }
  const t = $('#touch'); t.style.setProperty('--sz', settings.tsize); t.style.setProperty('--op', settings.topac);
  $('#tsize').value = settings.tsize; $('#topac').value = settings.topac;
}
function initTouch(canvas) {
  const touchEl = $('#touch'), stick = $('#stick'), knob = stick.firstElementChild;
  ctl = {stick}; touchEl.querySelectorAll('button[data-a]').forEach(b => ctl[b.dataset.a]=b);
  for (const [k,el] of Object.entries(ctl)) {
    let sx, sy;
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId); initAudio(); input.source='touch';
      sx=e.clientX; sy=e.clientY;
      if (editing) return;
      if (k==='sprint') input.held.sprint ? release('sprint') : down('sprint');
      else if (k!=='stick') down(k);
    });
    el.addEventListener('pointermove', e => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      if (editing) { settings.layout[k]=[Math.round(e.clientX/innerWidth*100), Math.round(e.clientY/innerHeight*100)]; applyLayout(); return; }
      if (k==='stick') {
        const R=55*settings.tsize; let dx=(e.clientX-sx)/R, dy=(e.clientY-sy)/R; const l=Math.hypot(dx,dy); if(l>1){dx/=l;dy/=l;}
        stickV.x=dx; stickV.y=-dy; merge(); knob.style.transform=`translate(${dx*40}px,${dy*40}px)`;
      } else if (k==='fire') { const s=.005*settings.sens; look((e.clientX-sx)*s, (e.clientY-sy)*s); sx=e.clientX; sy=e.clientY; }
    });
    const end = () => {
      if (editing) return save();
      if (k==='stick') { stickV.x=stickV.y=0; merge(); knob.style.transform=''; }
      else if (k!=='sprint') release(k);
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }
  const drags = new Map();
  canvas.addEventListener('pointerdown', e => { if (isTouch && e.clientX>innerWidth*.35) { drags.set(e.pointerId,[e.clientX,e.clientY]); canvas.setPointerCapture(e.pointerId); } });
  canvas.addEventListener('pointermove', e => { const p=drags.get(e.pointerId); if (!p) return; const s=.005*settings.sens; look((e.clientX-p[0])*s, (e.clientY-p[1])*s); p[0]=e.clientX; p[1]=e.clientY; });
  for (const ev of ['pointerup','pointercancel']) canvas.addEventListener(ev, e => drags.delete(e.pointerId));
}
export function setEditing(on) { editing=on; $('#touch').classList.toggle('edit',on); $('#editbar').classList.toggle('hidden',!on); }

/* ---------- gamepad (PlayStation, Xbox and generic "standard" mapping) ---------- */
const prev = [];
export function pollPad(dt) {
  const pad = [...(navigator.getGamepads?.() || [])].find(p=>p && p.connected);
  padV.x = padV.y = 0;
  if (!pad) return false;
  const dz = v => Math.abs(v)<settings.deadzone ? 0 : (v - Math.sign(v)*settings.deadzone)/(1-settings.deadzone);
  const pressed = pad.buttons.map(b=>b.pressed || b.value>.4);
  if (rebind?.kind==='pad') {
    const i = pressed.findIndex((p,i)=>p && !prev[i]);
    if (i>=0) { settings.pad[rebind.action]=i; rebind=null; save(); redraw(); }
  } else if (pressed[9] && !prev[9] && playing(true)) onPause(false);
  if (playing()) {
    for (const [action,i] of Object.entries(settings.pad)) {
      if (pressed[i] && !prev[i]) { input.source='pad'; down(action); }
      else if (!pressed[i] && prev[i]) release(action);
    }
    padV.x = dz(pad.axes[0]||0); padV.y = -dz(pad.axes[1]||0);
    const rx = dz(pad.axes[2]||0), ry = dz(pad.axes[3]||0);
    if (rx||ry||padV.x||padV.y) input.source='pad';
    const k = 3.2*settings.padSens*(input.held.ads?.5:1)*dt; look(rx*Math.abs(rx)*k, ry*Math.abs(ry)*k*.75);
  }
  merge();
  pressed.forEach((p,i)=>prev[i]=p);
  return true;
}
