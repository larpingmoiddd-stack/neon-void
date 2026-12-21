# NEON VOID

A fast, juicy arcade space shooter built with **vanilla JavaScript**, **Canvas 2D** and **WebAudio** — zero dependencies, zero build step, one folder.

Survive endless waves of neon enemies, grab powerups, chain kills for a score multiplier, and take down the **VOID SENTINEL** boss every 5th wave. All sound effects are synthesized live in the browser; the game loads no external assets.

![NEON VOID — arcade space shooter](screenshot.svg)

## Play

1. Clone or download this repository
2. Open `index.html` in any modern browser — that is it

Or serve it locally (nicer if you want to test on a phone over your LAN):

    python3 -m http.server 8000
    # then visit http://localhost:8000

To publish it free with GitHub Pages: **Settings → Pages → Source: Deploy from a branch → main / root**.

## Controls

| Action | Input |
| --- | --- |
| Move | WASD / Arrow keys / mouse / touch drag |
| Fire | Space (hold) or hold click (auto-fire on touch) |
| Pause | P or Esc |
| Mute | M |
| Start / restart | Enter / click / tap |

## Features

- Endless waves with 3 enemy types (drone, weaver, tank) and a boss every 5th wave
- Boss fight with aimed fans of bullets that get angrier at low health
- Powerups: Spread, Rapid Fire, Shield, extra Life
- Combo multiplier up to x5 for aggressive play
- Screen shake, particle explosions, floating score text, parallax starfield
- Fully synthesized WebAudio sound — no audio files
- Local high score persistence
- Desktop and mobile ready (pointer events, touch drag with auto-fire, auto-pause on tab switch)

## Project structure

    index.html        entry point
    css/style.css     page and canvas layout
    js/audio.js       WebAudio synth (Sound module)
    js/game.js        game logic and rendering

## Tech notes

- Fixed 900x600 logical resolution, scaled to fit the window and rendered at devicePixelRatio for crisp visuals
- Single requestAnimationFrame loop with delta-time updates (clamped to 50 ms)
- Circle-based collision, a simple state machine (menu / playing / paused / game over)
- No frameworks, no build tools, no external requests

## License

MIT — see [LICENSE](LICENSE).
