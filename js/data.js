// all balance numbers in one place
export const CHARS = {
  aarav:{name:'Aarav', role:'Hero · all-rounder', hp:100, speed:1, revive:1, melee:1, sleeve:0x4e5432, skin:0xb98562},
  meera:{name:'Meera', role:'Fast reviver', hp:90, speed:1.06, revive:1.8, melee:1, sleeve:0x5c2430, skin:0xc28e6c},
  kabir:{name:'Kabir', role:'Scout · SMG specialist', hp:80, speed:1.16, revive:1, melee:.9, fav:'smg', sleeve:0x1f6a6a, skin:0xbd8a66},
  baba:{name:'Baba Ramdas', role:'Tank · shotgun specialist', hp:160, speed:.85, revive:.9, melee:1.8, fav:'shotgun', sleeve:0x4a3423, skin:0xa87656},
};
export const GUNS = {
  pistol: {name:'P-9 Sidearm', dmg:34, rate:.16, auto:false, mag:12, res:96, reload:1.3, spread:.012, kick:.022, snd:'pistol', pellets:1},
  smg:    {name:'Chakri SMG', dmg:30, rate:.07, auto:true, mag:32, res:320, reload:1.8, spread:.032, kick:.012, snd:'smg', pellets:1, price:1000},
  ar:     {name:'Sher AR', dmg:46, rate:.1, auto:true, mag:30, res:360, reload:2.2, spread:.018, kick:.017, snd:'ar', pellets:1, price:1500},
  shotgun:{name:'Dhamaka Shotgun', dmg:34, rate:.85, auto:false, mag:6, res:60, reload:2.6, spread:.075, kick:.07, snd:'shotgun', pellets:8, price:1500},
  sniper: {name:'Nazar Sniper', dmg:420, rate:1.1, auto:false, mag:5, res:50, reload:2.8, spread:.06, kick:.09, snd:'sniper', pellets:1, scope:true, pierce:3},
  lmg:    {name:'Toofan LMG', dmg:52, rate:.095, auto:true, mag:100, res:500, reload:4.4, spread:.03, kick:.016, snd:'ar', pellets:1},
  plasma: {name:'Bijli Plasma', dmg:700, rate:.34, auto:true, mag:20, res:160, reload:3, spread:.008, kick:.035, snd:'plasma', pellets:1, chain:5},
};
export const CRATE_POOL = ['smg','smg','ar','ar','shotgun','shotgun','sniper','sniper','lmg','lmg','plasma'];
export const PRICE = {crate:950, forge:5000};
export const PERKS = {
  jaan:   {name:'Loha Jaan', icon:'♥', color:'#a3231c', price:2500, desc:'health double'},
  haath:  {name:'Bijli Haath', icon:'⚡', color:'#c56a12', price:3000, desc:'reload aadha'},
  aag:    {name:'Do Guna Aag', icon:'◎', color:'#12807a', price:2000, desc:'fire rate double'},
  kadam:  {name:'Toofan Kadam', icon:'❦', color:'#2f7d32', price:2000, desc:'endless sprint, tez aim'},
  bandook:{name:'Teesri Banduk', icon:'✦', color:'#6a3a9a', price:4000, desc:'3 guns'},
  uth:    {name:'Jaldi Uth', icon:'☀', color:'#b59416', price:1500, desc:'tez revive'},
  kavach: {name:'Thanda Kavach', icon:'❄', color:'#2a5fa8', price:2000, desc:'blast damage nahi'},
};
export const DROPS = {
  maxammo:{name:'MAX AMMO', color:0x58c26a}, insta:{name:'INSTA-KILL', color:0xd9453a}, double:{name:'DOUBLE POINTS', color:0xe8c14a},
  nuke:{name:'NUKE', color:0x7ae0e0}, carpenter:{name:'CARPENTER', color:0xb07a46},
};
export const gunStats = g => { const s = GUNS[g.id]; return g.up ? {...s, name:'Forge-Fired '+s.name, dmg:s.dmg*2, mag:Math.round(s.mag*1.5), res:Math.round(s.res*1.5)} : s; };
