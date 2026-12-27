// host/join over WebRTC (PeerJS). The signaling service only introduces the peers.
import { SIGNALING } from './config.js';

const PREFIX = 'zombiewaves-v1-';
export const enabled = SIGNALING !== null;
let Peer;
async function lib() {
  if (!enabled) throw new Error('Multiplayer band hai (js/config.js)');
  Peer ||= window.Peer || await new Promise((ok,no) => {
    const s = document.createElement('script'); s.src = new URL('../lib/peerjs.min.js', import.meta.url).href;
    s.onload = () => ok(window.Peer); s.onerror = () => { s.remove(); no(new Error('Multiplayer library load nahi hui')); };
    document.head.append(s);
  });
  return Peer;
}
const why = e => e?.type==='peer-unavailable' ? 'Room nahi mila — code check karo'
  : ['network','server-error','socket-error','socket-closed'].includes(e?.type) ? 'Signaling server se connect nahi hua'
  : e?.type==='browser-incompatible' ? 'Is browser mein WebRTC nahi chalta' : (e?.message || 'Connection fail');
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), v=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[v%32]).join('');

/* handlers: message(conn,data), close(conn), error(text) */
export async function host(on) {
  const P = await lib();
  const room = code(), peer = new P(PREFIX+room, {...SIGNALING});
  await new Promise((ok,no) => { peer.on('open', ok); peer.on('error', e=>no(new Error(why(e)))); setTimeout(()=>no(new Error('Signaling timeout')), 12000); });
  const conns = new Set();
  peer.on('connection', c => {
    c.on('open', ()=>conns.add(c));
    c.on('data', d=>on.message(c,d));
    c.on('close', ()=>{ conns.delete(c); on.close(c); });
    c.on('iceStateChanged', s=>{ if ((s==='failed'||s==='disconnected'||s==='closed') && conns.delete(c)) on.close(c); });
  });
  peer.on('disconnected', ()=>{ if (!peer.destroyed) peer.reconnect(); });   // keep the room joinable
  return {room, conns, send:(c,d)=>{ if (c.open) c.send(d); }, broadcast:d=>{ for (const c of conns) if (c.open && (c.dataChannel?.bufferedAmount??0)<256e3) c.send(d); }, close:()=>peer.destroy()};
}
export async function join(room, on) {
  const P = await lib();
  const peer = new P({...SIGNALING});
  const conn = await new Promise((ok,no) => {
    const fail = e => { peer.destroy(); no(new Error(why(e))); };
    const timer = setTimeout(()=>fail({message:'Connect timeout — network WebRTC block kar sakta hai'}), 15000);
    peer.on('error', e=>{ clearTimeout(timer); fail(e); });
    peer.on('open', ()=>{ const c = peer.connect(PREFIX+room, {reliable:true, serialization:'json'}); c.on('open', ()=>{ clearTimeout(timer); ok(c); }); });
  });
  let dead = false; const lost = ()=>{ if (!dead) { dead=true; on.close(); } };
  conn.on('data', d=>on.message(d));
  conn.on('close', lost);
  conn.on('iceStateChanged', s=>{ if (s==='failed'||s==='closed') lost(); });
  return {room, send:d=>{ if (conn.open) conn.send(d); }, close:()=>{ dead=true; peer.destroy(); }};
}
