// automatic Hinglish shouts: lines, captions and speech. game.js decides when; every player hears and reads them.
import { settings, sfx, audioDuck } from './core.js';

// [shown in the caption, same line in Devanagari for a Hindi voice, optional pair for a female speaker]
export const LINES = {
  start:  [['Maaro saalon ko!','मारो सालों को!'],['Aa jao, sabko dekh lenge!','आ जाओ, सबको देख लेंगे!'],['Chalo bhai log, shuru ho jao!','चलो भाई लोग, शुरू हो जाओ!']],
  many:   [['Bhot hai yaar, bhot hai!','बहुत हैं यार, बहुत हैं!'],['Arre baap re, itne saare!','अरे बाप रे, इतने सारे!'],['Chaaron taraf se aa rahe hain!','चारों तरफ से आ रहे हैं!']],
  attack: [['Maaro saalon ko!','मारो सालों को!'],['Thok do sabko!','ठोक दो सबको!'],['Chhodna mat kisi ko!','छोड़ना मत किसी को!']],
  run:    [['Bhaag! Goti kalti maar!','भाग! गोटी कल्टी मार!'],['Nikal yahan se, jaldi!','निकल यहाँ से, जल्दी!'],['Bhaago bhaago!','भागो भागो!']],
  help:   [['Bachao! Koi bachao!','बचाओ! कोई बचाओ!'],['Bachao yaar, gir gaya main!','बचाओ यार, गिर गया मैं!','Bachao yaar, gir gayi main!','बचाओ यार, गिर गई मैं!'],['Jaldi aao, mar jaunga!','जल्दी आओ, मर जाऊँगा!','Jaldi aao, mar jaungi!','जल्दी आओ, मर जाऊँगी!']],
  streak: [['Khatam! Tata, bye bye!','खतम! टाटा, बाय बाय!'],['Ek ke baad ek, maza aa gaya!','एक के बाद एक, मज़ा आ गया!'],['Aur koi hai? Aa jao!','और कोई है? आ जाओ!']],
  reload: [['Cover do, reload kar raha hoon!','कवर दो, रीलोड कर रहा हूँ!','Cover do, reload kar rahi hoon!','कवर दो, रीलोड कर रही हूँ!'],['Ruko ruko, goli bhar raha hoon!','रुको रुको, गोली भर रहा हूँ!','Ruko ruko, goli bhar rahi hoon!','रुको रुको, गोली भर रही हूँ!']],
  empty:  [['Goli khatam ho gayi yaar!','गोली खतम हो गई यार!']],
  bomb:   [['Bomb phek raha hoon, hato!','बम फेंक रहा हूँ, हटो!','Bomb phek rahi hoon, hato!','बम फेंक रही हूँ, हटो!'],['Ye lo, Diwali manao!','ये लो, दिवाली मनाओ!']],
  fire:   [['Aag wala aaya, door raho!','आग वाला आया, दूर रहो!'],['Paas mat jaana, phatega ye!','पास मत जाना, फटेगा ये!']],
  gas:    [['Chemical wala hai, sambhal ke!','केमिकल वाला है, संभल के!'],['Gas hai, saans mat lena!','गैस है, साँस मत लेना!']],
  tank:   [['Arre, ye mota kahan se aaya!','अरे, ये मोटा कहाँ से आया!']],
  revive: [['Uth ja mere sher!','उठ जा मेरे शेर!'],['Main hoon na, tension mat le!','मैं हूँ ना, टेंशन मत ले!']],
  thanks: [['Thank you yaar, bach gaya!','थैंक यू यार, बच गया!','Thank you yaar, bach gayi!','थैंक यू यार, बच गई!']],
  gun:    [['Oho, mast gun mili hai!','ओहो, मस्त गन मिली है!'],['Ab aayega maza!','अब आएगा मज़ा!']],
  upar:   [['Upar aa jao, yahan se maarte hain!','ऊपर आ जाओ, यहाँ से मारते हैं!']],
  power:  [['Light aa gayi!','लाइट आ गई!']],
  clear:  [['Ho gaya kaam, thoda saans le lo!','हो गया काम, थोड़ा साँस ले लो!'],['Bach gaye yaar! Goli bhar lo!','बच गए यार! गोली भर लो!']],
};
const WHO = {aarav:{pitch:1.05,rate:1.15}, meera:{f:true,pitch:1.15,rate:1.15}, kabir:{pitch:1.3,rate:1.25}, baba:{pitch:.65,rate:1}};
const COLOR = {aarav:'#c5dc8c', meera:'#ff9fb0', kabir:'#7fe0d8', baba:'#f0b27a'};
const FEMALE = /female|heera|kalpana|swara|neerja|google हिन्दी|lekha|veena/i;

const synth = window.speechSynthesis, broken = new Set(); let voices = [];
const load = () => { voices = synth?.getVoices() || []; }; load(); synth?.addEventListener?.('voiceschanged', load);
// first a voice of the right sex that knows Hindi, then Indian English, then any Hindi voice
export function chooseVoice(list, female) {
  const hi=list.filter(v=>/^hi/i.test(v.lang) && (v.localService!==false || navigator.onLine)), en=list.filter(v=>/^en[-_]IN/i.test(v.lang)), fit=v=>FEMALE.test(v.name)===!!female;
  const v = hi.find(fit) || en.find(fit) || hi[0] || en[0]; return v ? {voice:v, hindi:/^hi/i.test(v.lang)} : null;
}
// phones only allow speech after it was first used inside a tap
export function unlockVoice() { if (!synth || !settings.voice) return; load(); const u=new SpeechSynthesisUtterance(' '); u.volume=0; synth.speak(u); }
export function stopVoice() { synth?.cancel(); const b=document.getElementById('caps'); if (b) b.innerHTML=''; }

export function say(e, vol=1) {
  const l = LINES[e.c]?.[e.i], who = WHO[e.ch]||WHO.aarav; if (!l) return;
  const f = who.f && l[2] ? 2 : 0, text = l[f], urgent = e.c==='help'||e.c==='run';
  const box = document.getElementById('caps'), d = document.createElement('div'), b = document.createElement('b');
  b.textContent = e.name; b.style.color = COLOR[e.ch]||'#fff'; d.append(b, ' '+text); box.appendChild(d); while (box.childElementCount>3) box.firstChild.remove();
  setTimeout(()=>{ d.classList.add('out'); setTimeout(()=>d.remove(),350); }, 1600+text.length*55);
  const v = settings.voice*settings.vol*vol; if (v<.02) return;
  sfx('radio', settings.voice);
  const pick = synth && chooseVoice(voices.filter(v=>!broken.has(v.name)), who.f);
  if (!pick) { sfx('shout'+(who.f?'F':who.pitch<.8?'L':''), settings.voice*vol); return; }   // no Indian voice on this device: a wordless yell plus the caption
  if (synth.speaking || synth.pending) { if (!urgent) return; synth.cancel(); }
  const u = new SpeechSynthesisUtterance(pick.hindi ? l[f+1] : text); u.voice=pick.voice; u.lang=pick.voice.lang; u.pitch=who.pitch; u.rate=who.rate; u.volume=Math.min(1,v*1.25);
  // online voices can hang or fail without internet: give up on that voice and use the next one
  let started=false; const fail=()=>{ broken.add(pick.voice.name); audioDuck(false); synth.cancel(); }, dog=setTimeout(()=>{ if (!started) fail(); },3000), cap=setTimeout(()=>{ audioDuck(false); synth.cancel(); },9000);
  const done=()=>{ clearTimeout(dog); clearTimeout(cap); audioDuck(false); };
  u.onstart=()=>{ started=true; audioDuck(true); }; u.onend=done;
  u.onerror=e=>{ done(); if (!['interrupted','canceled','not-allowed'].includes(e.error)) broken.add(pick.voice.name); };
  synth.speak(u);
}
