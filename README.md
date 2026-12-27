# Zombie Waves

Original browser 3D co-op zombie wave shooter. Static files, Three.js and PeerJS bundled in `lib/`, no build step.

## Run locally
    python -m http.server 8765
Open http://localhost:8765 (ES modules do not load over `file://`).

## Offline LAN play (no internet)
    node lan-server.js            # port 8766, or: node lan-server.js 9000
Needs only Node (no npm install). It prints the address; every device on the same Wi-Fi opens it, then Host / Join as usual.
This server does the signaling itself and hands the game its own config, so `js/config.js` stays unchanged.
Allow it on Private networks if Windows Firewall asks. While it runs, other devices on that network can fetch the game files.
The Wi-Fi must let devices talk to each other (guest networks and some hotspots block this).

## Deploy to GitHub Pages
1. Push this folder to a GitHub repo (`.gitignore` skips local backups).
2. Settings → Pages → Deploy from a branch → `main`, folder `/ (root)`.
3. Open `https://<user>.github.io/<repo>/`.

## Online co-op (2–4)
Host clicks **Host online**, shares the 5-letter code (or **Copy invite link**). Friends enter the code, pick a
character, press Ready; host starts. Disconnected players rejoin with the same code from the same tab.

WebRTC peer-to-peer; a signaling service only introduces players. Set it in `js/config.js`:

| Value | Meaning |
|---|---|
| `{}` | free PeerJS cloud (default, third-party, no uptime promise) |
| `{host, port, path, secure}` | your own PeerServer (`npx peer --port 9000`; Pages needs HTTPS, so use `secure:true`) |
| `null` | online off; solo works |

No TURN server is configured. Players behind strict NAT/firewalls may fail to connect. To add one, pass
`config:{iceServers:[...]}` in `SIGNALING`.

The host runs the game. Guests move their own character and report the position (no anti-cheat); zombies, hits,
points and purchases are decided by the host. If the host leaves, the match ends.

## Controls
- **PC:** WASD, mouse, LMB shoot, RMB aim, R reload, Space jump, Shift sprint, V knife, G grenade,
  F use/buy (hold: repair/revive), 1–3 or wheel weapon, Esc menu.
- **Touch:** joystick, right-side drag to look, buttons. Settings → Edit touch layout (position, size, opacity).
- **Gamepad (standard mapping):** sticks move/look, R2 shoot, L2 aim, ✕/A jump, □/X reload, R1 knife,
  L1 bomb, △/Y use, ○/B swap, L3 sprint, Start menu.
- Keyboard and gamepad buttons are remappable in Settings.

## Content
- **Characters:** Alex, Maya (fast revive), Kyle (fast, SMG), Old Ben (high HP, shotgun).
- **Maps:** Orange City Bus Depot, Iron Jail Island, Misty Farm & Temple Ruins, Sunset Hotel. The first three are the old area plus a district on
  its east and west side, about 112–124 m wide in all, with 8 buildings you can enter: 1 or 2 storeys, some with an open
  roof. Zombies climb the stairs too, and also dig themselves out of the ground near you.
- **Sunset Hotel:** one building in a walled yard: three storeys and a roof, 6 rooms per floor, balconies, two fire
  escapes from the yard. No paid doors.
- **Windows:** face a building window, balcony railing or roof edge and press jump to go through or down, both ways,
  also room to room in the hotel. No fall damage. Zombies use doors and stairs only. Boarded zombie windows stay shut.
- **Guns in buildings:** 12 tables per map, free to take with F. Your old gun stays on the table; a gun you already own
  gives ammo. Empty tables refill every second round.
- **Music:** generated in the browser, calmer between rounds, heavier when zombies close in. Settings → Music.
- **Shouts:** players and the bot shout short Hinglish lines on their own ("Bhot hai yaar!", "Bachao!") with captions.
  Spoken by the browser's Hindi or Indian English voice; without one you get a wordless yell plus the caption.
  Settings → Voice shouts. In Chrome the "Google हिन्दी" voice needs internet. Lines are in `js/voice.js`.
- **Weapons:** everyone carries two from the start: P-9 Sidearm plus a primary (Viper SMG; Old Ben gets the Thunder
  Shotgun). A new gun replaces the one in hand; the Third Gun perk adds a third slot. Others: Ranger AR (wall or crate),
  Hawk Sniper, Storm LMG, Volt Plasma (crate). The Iron Forge upgrades a gun for 5000.
- **Perks:** Iron Health, Quick Hands, Rapid Fire, Storm Stride, Third Gun, Fast Medic, Blast Shield.
- **Power-ups:** Max Ammo, Insta-Kill, Double Points, Nuke, Carpenter.

| Zombie | From round | What it does |
|---|---|---|
| Normal Zombie | 1 | basic walker |
| Sprinter | 2 | fast, weak |
| Fire Zombie | 2 | explodes when killed or next to you, leaves burning ground; the blast also hurts zombies |
| Crawler | 3 | low and fast, aim down |
| Chemical Zombie | 3 | winds up and spits acid (sidestep it), leaves a gas cloud when killed |
| Riot Zombie | 4 | body shots do 40%, aim for the head |
| Tank Zombie | 5 | slow, big, high HP |

## UI
Liquid glass panels: Chromium browsers bend the scene at the panel rim, others show plain blur. In-match blur is on
only at High graphics. Reduced-motion and reduced-transparency system settings are respected.

## Rules
Bleed-out 30 s; dead players return next round. Perks are lost when downed. The solo bot revives you at most once
per round. Grenades refill to 2 each round.

## Known gaps
- Characters are procedural models with vertex colours, not scanned or hand-textured art.
- FPS was measured on one laptop only (see evidence/QA.md). No real phone tested.
- Multiplayer tested only with two tabs on one PC, not across real networks.
- Sound was checked by signal level, not by ear. Real mouse-look and a physical gamepad were not tried.
- Jail watchtowers are scenery; they cannot be climbed.
- The shout voice is the device's text-to-speech, so it differs per device and sounds synthetic.
- No minimap; the mystery crate does not relocate.

`?debug` exposes `window.ZW` for testing.
