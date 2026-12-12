<div align="center">

<a href="https://brawlverse.vercel.app"><img src="assets/logo.svg" width="88" alt="Brawlverse logo" /></a>

# Brawlverse

[![CI](https://github.com/JayDev-27/Brawlverse/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/JayDev-27/Brawlverse/actions/workflows/ci.yml)
[![CodeQL](https://github.com/JayDev-27/Brawlverse/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/JayDev-27/Brawlverse/actions/workflows/codeql.yml)

**Pick a fighter, grab the gold orb and launch your rival off the stage.**

[Play in your browser](https://brawlverse.vercel.app/play/) · [Explore the roster](https://brawlverse.vercel.app/#fighters) · [Run locally](#quick-start) · [Controls](#controls)

<a href="https://brawlverse.vercel.app"><img src="assets/gameplay/landing.jpg" width="100%" alt="Brawlverse home screen with Kael and Nyx clashing above the arena" /></a>

</div>

## One-on-one platform fighting

- **Solo and local** — Practice in training mode, fight a CPU opponent or share a keyboard with a friend.
- **Private online matches** — Send a link or five-character room code. WebRTC carries inputs with rollback and a WebSocket relay fallback.
- **Five 3D arenas** — Fight across Proving Grounds, Cinder Forge, Neon Abyss, Sunken Colosseum and Frostspire Summit. Jump through the upper platforms, land on top or drop through to escape.
- **Four ultimates** — Collect an orb to upgrade your next power. Timing and position determine which hits land.

<div align="center">
<img src="assets/gameplay/ultimates.gif" width="560" alt="Gameplay montage showing Solar Rupture, Phantom Divide, Jade Cataclysm and Tempest Ascension" />
<br /><sub>Selected frames from four in-browser attacks. The gallery lets you scrub each move in either direction.</sub>
</div>

## Inside the game

| Choose your fighters | Choose an arena |
| --- | --- |
| <img src="assets/gameplay/select.jpg" width="100%" alt="Four full-body portraits with fighter stats and separate player lock-in buttons" /> | <img src="assets/gameplay/arena-select.jpg" width="100%" alt="All five stage previews with Sunken Colosseum selected" /> |
| **Race for the charge orb** | **Time a ground attack** |
| <img src="assets/gameplay/charge-orb.jpg" width="100%" alt="Nyx and Bramm on either side of the gold orb" /> | <img src="assets/gameplay/rift-break.jpg" width="100%" alt="Bramm strikes the floor and green crystals erupt behind him" /> |

## Quick start

Use Node.js 24 and npm. Run these commands from a terminal.

```bash
git clone https://github.com/JayDev-27/Brawlverse.git
cd Brawlverse
npm ci
npm --prefix server ci
npm run dev
```

Open [the game](http://localhost:5173/play/) or [start a solo battle](http://localhost:5173/play/?cpu). Use the port printed by Vite if 5173 is busy. For local online matches, run `npm --prefix server run dev` in another terminal. The development client connects to port 8787. Set `VITE_ROOMS_URL` to use another room service.

## Controls

In Solo battle, choose your fighter and then the CPU fighter. Cycle stocks with Q and difficulty with E before choosing the arena. Build up damage and launch your opponent out of bounds. Use Rise to recover once per airtime. Catching a ledge or landing refreshes Rise.

| Action | Player 1 | Player 2 |
|---|---|---|
| Move and aim | WASD | Arrow keys |
| Jump | Space | Right Shift |
| Attack | F | Comma |
| Charge smash | Hold G | Hold period |
| Shield or dodge | H | Slash |
| Rise | J | Semicolon |
| Fighter power | K | Apostrophe |

Fighter powers also use Y on a standard gamepad or Power on touchscreens. A coloured meter under the fighter portrait shows when the move is ready again.

| Fighter | Power | Effect | Cooldown |
|---|---|---|---|
| Kael | Ember Bolt | Fires a blockable projectile | 3 s |
| Nyx | Flash Cut | Dashes forward with a slash | 2.6 s |
| Bramm | Rift Break | Sends crystals out on both sides from the ground | 4 s |
| Zephra | Cyclone | Pulls opponents in and launches them upward | 3.5 s |

The gold orb first appears at center stage eight seconds into a match. Touch it to clear your cooldown and charge one ultimate. The next successful Power input spends the charge, even if the attack misses. Each ultimate has a separate attack sequence. Opponents can shield the hits or interrupt the windup. A KO clears an unused charge. The orb returns 15 seconds after pickup, rotating through the five platforms and the main floor.

| Fighter | Ultimate | Sequence | Full damage |
|---|---|---|---|
| Kael | Solar Rupture | Three beam pulses along a horizontal line | 23% |
| Nyx | Phantom Divide | Forward dash, reverse cut and upward strike | 24% |
| Bramm | Jade Cataclysm | Ground stagger and two-sided crystal eruption | 28% |
| Zephra | Tempest Ascension | Inward pull, two lifts and a vertical launch | 23% |

Scroll through the fighter gallery to scrub the selected ultimate forward or backward. Click the ultimate name to replay it, or the regular power button to preview a normal cast. Scroll through the arena gallery to orbit the selected stage. Reduced motion keeps both sections stationary. During play, pause to cycle graphics between Auto, Ultra and Fast, or turn camera zoom off. The local camera slows the opening frames of powers and follows heavy impacts. Online matches keep both players in frame at normal speed. Reduced motion disables automatic close-ups by default. Ultra uses a depth-based focus effect during special moves and planar reflections on the wet helipad and ice bridge on GPUs supporting floating-point render targets. Fast reduces resolution and skips both effects.

Press Escape to pause local matches, adjust the music or remap controls. Online matches continue when the menu is open. Touch controls are available for solo, training and online play. Local versus uses keyboards or controllers.

## Code quality

Run `npm run quality` from the repository root after installing both dependency sets. CI and CodeQL are configured for every push and for opened, reopened or updated pull requests. You can also start either workflow from the Actions tab. The CI job summary includes bundle sizes.

| Command | What it checks |
| --- | --- |
| `npm run lint` | ESLint checks the game, site, room service and tools. Warnings fail the run. |
| `npm run check` | JavaScript syntax, local links, static assets and README image descriptions |
| `npm test` | Combat, powers, CPUs, rollback, camera and stage rendering |
| `npm --prefix server test` | Room admission, signalling and packet relay against a temporary local Worker |
| `npm run build` | Production bundles for the site and game in `dist/` |

### Browser performance checks

With Chrome installed and the dev server running on port 5173, install the optional test runner using `npm install --no-save --package-lock=false playwright` and run `node tools/benchmark.cjs`. It benchmarks all 20 combinations at Ultra in a 1280 × 720 viewport. Set `QUALITY`, `WIDTH`, `STAGES`, `FIGHTERS` or `BASE_URL` to narrow a run. For example, `STAGES=24 FIGHTERS=1 node tools/benchmark.cjs` checks Nyx on the two reflective stages.

The benchmark logs the GPU, frame rates, 95th-percentile and maximum frame intervals, and frames exceeding 25 ms. It runs scripted movement and a complete orb-powered attack through the real renderer. It excludes loading, pauses the regular input loop, and checks damage and camera release. Run it without competing GPU workloads.

For a longer Ultra run, use `node tools/endurance.cjs` with the same setup. Each of the 20 pairings runs three sequences of at least 5.5 seconds in one Chrome session. The live match loop handles keyboard input, HUD updates, timing and camera interpolation. Each sequence resets the fighters and schedules an orb for a repeatable hit. The test checks damage and camera recovery and logs frame times plus system load. Set `HEADED=1` for a visible Chrome window and `ROUNDS` to repeat more sequences, or use `STAGES` and `FIGHTERS` to change the order. The viewport stays at 1280 × 720 with a 1920 × 1080 drawing buffer.

### Measured performance

The simulation runs at **60 Hz**. Display frame rate varies with the GPU, resolution, stage and system load. In a visible Chrome test on Apple M2 with a 1280 × 720 viewport and 1920 × 1080 Ultra render target, 14 of 20 fighter–arena pairs averaged at least 59.5 FPS during both movement and ultimates. All 40 attacks passed damage and camera recovery checks. The slowest cinematic average was 25.5 FPS for Zephra on Neon Abyss. These measurements precede the latest floor-contact adjustment.

To repeat that test, run `HEADED=1 ROUNDS=2 FIGHTERS=3210 node tools/endurance.cjs` with the dev server running. Use the default three rounds for a longer session.

## Deployment

The Vercel project `brawlverse` tracks `JayDev-27/Brawlverse` on GitHub. Pushes to `main` trigger a production build for [the landing page](https://brawlverse.vercel.app/) and [the game](https://brawlverse.vercel.app/play/). Vercel builds the Vite project from the repository root. The multiplayer room service runs separately on Cloudflare Workers.

## Architecture

| System | Entry point |
| --- | --- |
| Fixed-step movement, hit detection and stock rules | [Simulation](game/sim/sim.js) |
| Input prediction and rollback | [Network code](game/net) |
| Arena geometry, animation, lighting and camera | [Three.js renderer](game/view/view.js) · [Shot director](game/view/director.js) |
| Scroll interaction, fighter studio and arena tour | [Landing page](src/main.js) |
| Cloudflare Worker and room state | [Room service](server/src/index.js) |

## Roadmap

- [ ] Let each online player choose their own fighter and request a rematch.
- [ ] Add a TURN relay for networks that restrict peer-to-peer traffic.
- [ ] Improve sustained Ultra frame times on reflective arenas.

## 🤝 Contributing

Issues and ideas are welcome — open one at [github.com/JayDev-27/Brawlverse/issues](https://github.com/JayDev-27/Brawlverse/issues). For code changes, fork, branch, and open a pull request with a short description and a screenshot or clip if it's visual.

## 👥 Contributors

Brawlverse is built in the open. Thanks to everyone who has pushed to this repo:

- **[@Mxhi-04](https://github.com/Mxhi-04)** — documentation, asset references and repo upkeep
- **[@satiricalguru](https://github.com/satiricalguru)** — direction, design and the build
- **[Copilot](https://github.com/apps/copilot-swe-agent)**, **[Cursor Agent](https://github.com/cursoragent)** and **[Codex](https://github.com/codex)** — agent-assisted code, refactors and tooling
- **[dependabot[bot]](https://github.com/apps/dependabot)** and **[github-actions[bot]](https://github.com/actions)** — dependency bumps and CI

Every commit is attributed, so the full list also lives in the [contributors graph](https://github.com/JayDev-27/Brawlverse/graphs/contributors).

## Credits

Arena materials come from [Poly Haven](https://polyhaven.com/license) under CC0. See the [individual artist credits](public/terrain/credits.txt).

- **Characters:** rigged source models and animations from [Adobe Mixamo](https://www.mixamo.com). The higher-density meshes, 2K textures and custom skinned costume pieces in `public/models/ascendant` are exported by `tools/forge_roster.py` using Blender and the local source FBXs. Motion libraries remain in `public/models/mixamo`.
- **Imagery and video:** generated with ChatGPT image generation and Google Flow (Veo).
- **Depth maps:** [Depth Anything V2](https://github.com/DepthAnything/Depth-Anything-V2) via Transformers.js.
- **Fonts:** Clash Display and General Sans from [Fontshare](https://www.fontshare.com).
- **Built with:** [three.js](https://threejs.org), [GSAP](https://gsap.com), [Vite](https://vite.dev), [Blender](https://www.blender.org).

Brawlverse is an original game and has no affiliation with any other game.

[Back to top](#brawlverse) · [Star Brawlverse](https://github.com/JayDev-27/Brawlverse)
