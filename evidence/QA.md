# Zombie Waves: QA report (2026-12-27, window jumping and Sunset Hotel)

Status: **not signed off**. Script tests pass; human and real-device play is still pending.

## Smoothness (visible Chrome, GTX 1050, 1280x720, High quality)

| Scene | Avg FPS | Median frame | p95 frame | Stalls over 100 ms |
|---|---|---|---|---|
| Menu | 60.1 | 16.7 ms | 16.8 ms | 0 |
| Menu with Settings open | 60.1 | 16.7 ms | 16.8 ms | 0 |
| Depot street, round 8, 24 zombies, LMG firing | 57.9 | 16.7 ms | 16.8 ms | 0 |
| Jail street, same | 60.1 | 16.7 ms | 16.8 ms | 0 |
| Farm street, same | 59.4 | 16.7 ms | 16.8 ms | 0 |
| Hotel yard, same | 58.2 | 16.7 ms | 16.9 ms | 0 |
| Hotel corridor, same, first seconds | 52.7 | 16.7 ms | 33.3 ms | 1 |
| Hotel corridor, after about 10 s | 58.2–60.0 | 16.7 ms | 16.8 ms | 0 |

The display caps at 60. In 34,270 per-frame samples no zombie moved more than 0.5 m in one frame.
The depot, jail and farm rows are from before window jumping was added; the menu rows and the zombie movement samples are from before the maps were enlarged. An older version fell to 34.5 FPS while Blender used the whole GPU.

## Checked by script (console errors 0)
- Windows: every building window, railing and roof edge jumped from each side that has a floor: 93 of 93 in the hotel,
  136 of 136 on each other map, each landing on ground connected to the start. None of the 45 boarded windows can be jumped.
- Full wave online, hotel, two tabs aiming and shooting by script: round 1 cleared; the guest left a room by the window,
  then dropped from the balcony, and the host saw the same positions.
- Big maps: on all 4, a player and a zombie walked from the start to all 12 gun tables, upper floors and roofs included.
- Depot and jail: with the player upstairs, the first zombies arrived after about 20 s and attacked; the bot followed.
- Gun table: take, swap (old gun stays), shoot; no prompt from the floor below.
- Shouts: captions appear unprompted for player and bot, and on both screens in co-op. Voices used here: Google Hindi
  and Microsoft Ravi; without internet the first one stalls for 3 s, then Microsoft Heera takes over.
- Music: signal present, dips during shouts (0.043 to 0.016 RMS), silent at 0.
- Solo, all 3 maps: stations and barriers reachable, doors, power, 7 perks, wall-buys, Forge, crate, 7 guns, round 8, down, bot revive, game over.
- Two weapons from the start, switching by key and wheel.
- Fire zombie: explodes on death and when close, hurts other zombies, burning ground; no damage with Blast Shield.
- Chemical zombie: acid does 22 damage, 0 after a sidestep; gas on death. Riot zombie: body 18, head 115 from the same shot.
- Crawler: standing-height shots miss, low shots hit. Nuke does not set off fire zombies. Spawn mix per round as in README.
- Multiplayer, two tabs, over PeerJS cloud and over `lan-server.js` with internet blocked: join, ready, move, shoot, door, revive, hidden host, rejoin, restart, host leaves, guest climbing stairs and taking a gun upstairs.
- Gamepad (faked), touch (emulated 844x390): move, look, fire, remap, layout editor. Main menu fits without scrolling at 1280x720 and 844x390.
- Audio: all 27 effects produce signal; busy-mix peak 0.72 without music.

## Not tested
Human play, real phone, physical gamepad, real mouse pointer lock, listening to the sound, music or voices, multiplayer across separate
devices or networks, Firefox and Safari (they should show plain blur instead of the bent rim).

Screenshots: big-street.jpg, big-upstairs.jpg (script-arranged), and from the previous version ui-menu.jpg, ui-touch.jpg, ui-fight.jpg (script-arranged scene).
