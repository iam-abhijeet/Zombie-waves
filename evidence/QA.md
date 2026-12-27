# Zombie Waves: QA report (2026-12-27)

Status: **not signed off**. Script tests pass; human and real-device play is still pending.

## FPS (visible Chrome, GTX 1050, high quality, round 8, 24 zombies alive, LMG firing, 15 s)

| Scene | Other GPU load (Blender) | Avg | Median frame | p95 frame |
|---|---|---|---|---|
| adda 720p | ~50% | 54.2 | 16.7 ms | 33.3 ms |
| jail 720p | ~50% | 53.2 | 16.7 ms | 49.9 ms |
| farm 720p | ~50% | 54.2 | 16.7 ms | 33.4 ms |
| jail 1080p | ~50% | 54.5 | 16.7 ms | 33.4 ms |
| jail 720p (after fixes) | ~100% | 34.5 | 16.7 ms | 150.3 ms |

No run on an idle GPU. The first four rows were taken before the fixes below and possibly with cached JS.

## Checked by script, browser cache off (console errors 0 in completed runs)
- Solo, all 3 maps: stations and barriers reachable, doors, power, 7 perks, wall-buys, Forge, crate, 7 guns, round 8, down, bot revive, game over.
- Multiplayer, two tabs over PeerJS cloud: join, ready, move, shoot, door, revive, hidden host, rejoin, restart, host leaves.
- Gamepad (faked) and touch (emulated 844x390): move, look, fire, remap; layout editor drag, size, save, reset.
- Audio: all 20 effects produce signal; busy-mix peak 0.64.

One run failed to load: the Three.js CDN closed the connection (net::ERR_CONNECTION_CLOSED). The rerun passed.

## Fixed in this pass
- Crowding zombies pushed into the camera.
- Nearby blood particles drew as large discs.
- Loud fights clipped (mix peak about 5 before the limiter).

## Not tested
Human play, real phone, physical gamepad, real mouse pointer lock, listening to the sound, multiplayer across separate networks.

Live site https://iam-abhijeet.github.io/Zombie-waves/ (2026-12-27): all files load; the two-tab host/join run above passed there with 0 console errors.

Screenshot: qa-busy-jail.jpg (script-arranged scene).
