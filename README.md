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
Host clicks **Online: Host**, shares the 5-letter code (or **Share link copy**). Friends enter the code, pick a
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
- **Touch:** joystick, right-side drag to look, buttons. Settings → Touch layout edit (position, size, opacity).
- **Gamepad (standard mapping):** sticks move/look, R2 shoot, L2 aim, ✕/A jump, □/X reload, R1 knife,
  L1 bomb, △/Y use, ○/B swap, L3 sprint, Start menu.
- Keyboard and gamepad buttons are remappable in Settings.

## Content
- **Characters:** Aarav, Meera (fast revive), Kabir (fast, SMG bonus), Baba Ramdas (high HP, shotgun bonus).
- **Maps:** Orange City Bus Adda, Loha Jail Island, Dhundh Farm & Mandir Ruins.
- **Guns:** P-9, Chakri SMG, Sher AR, Dhamaka Shotgun (wall or crate); Nazar Sniper, Toofan LMG,
  Bijli Plasma (crate). Loha Bhatti Forge upgrades a gun for 5000.
- **Perks:** Loha Jaan, Bijli Haath, Do Guna Aag, Toofan Kadam, Teesri Banduk, Jaldi Uth, Thanda Kavach.
- **Zombies:** walker, runner, brute, exploder. **Power-ups:** Max Ammo, Insta-Kill, Double Points, Nuke, Carpenter.

## Rules
Bleed-out 30 s; dead players return next round. Perks are lost when downed. The solo bot revives you at most once
per round. Grenades refill to 2 each round.

## Known gaps
- Characters are procedural models with vertex colours: no textures or cloth folds.
- FPS was measured on one laptop only (see evidence/QA.md). No real phone tested.
- Multiplayer tested only with two tabs on one PC, not across real networks.
- Sound was checked by signal level, not by ear. Real mouse-look and a physical gamepad were not tried.
- Jail watchtowers are scenery; they cannot be climbed.
- No minimap; the mystery crate does not relocate.

`?debug` exposes `window.ZW` for testing.
