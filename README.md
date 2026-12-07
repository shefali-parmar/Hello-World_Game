# Hello World

A 3D word puzzle in the browser. Sixteen coding words float on glowing tiles; find the four hidden groups of four as fast as you can. Each group you find bursts into colour and becomes a banner. Finish a puzzle to enter your name on a shared high score table.

Built with TypeScript, Vite and Three.js.

## Run it

You need Node.js 20 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## How to play

- Click four tiles you think belong together, then press **Submit** (or Enter).
- Watch for red herrings: some words seem to fit two groups.
- Shortcuts: Enter submits, Esc deselects, S shuffles, M mutes.
- Score = seconds + 10 for each mistake. Lowest wins.

## High scores

When the game is published as a Claude artifact, scores are saved in the artifact's shared database so every player sees the same table. When run locally with `npm run dev`, scores are kept in your browser only.

## Project layout

| File | What it does |
|---|---|
| `src/puzzles.ts` | The word groups. Add or change puzzles here. |
| `src/game.ts` | Game rules: selecting, checking guesses, counting mistakes. |
| `src/tiles.ts` | The floating 3D tiles and solved-group banners. |
| `src/effects.ts` | Spark bursts, shockwave rings, camera shake, starfield. |
| `src/audio.ts` | Synthesised sound effects (no audio files). |
| `src/scores.ts` | Shared high score table. |
| `src/main.ts` | Scene setup, timer, controls and game flow. |

## Build

```bash
npm run build
```

Outputs a static site to `dist/`.
