import * as THREE from 'three';
import './style.css';
import { Sfx } from './audio';
import { Effects, createStarfield } from './effects';
import { Game } from './game';
import { PUZZLES, type Group } from './puzzles';
import { ScoreBoard, scoreFor, type BoardState, type ScoreRow } from './scores';
import { Banner, GRID_H, GRID_W, TILE_H, Tile, colX, rowY } from './tiles';

// ---------- DOM ----------
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('scene');
const ui = {
  timer: $('timer'),
  found: $('found'),
  mistakes: $('mistakes'),
  puzzleName: $('puzzle-name'),
  count: $('count'),
  submit: $<HTMLButtonElement>('submit'),
  shuffle: $<HTMLButtonElement>('shuffle'),
  clear: $<HTMLButtonElement>('clear'),
  mute: $<HTMLButtonElement>('mute'),
  start: $<HTMLButtonElement>('start'),
  next: $<HTMLButtonElement>('next'),
  intro: $('intro'),
  win: $('win'),
  finalTime: $('final-time'),
  finalMistakes: $('final-mistakes'),
  finalScore: $('final-score'),
  nameForm: $<HTMLFormElement>('name-form'),
  nameInput: $<HTMLInputElement>('player-name'),
  saveBtn: $<HTMLButtonElement>('save-score'),
  saveStatus: $('save-status'),
  scoresBtn: $<HTMLButtonElement>('scores-btn'),
  scoresPanel: $('scores-panel'),
  scoresClose: $<HTMLButtonElement>('scores-close'),
  toast: $('toast'),
  flash: $('flash'),
};

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOTION = reducedMotion ? 0.25 : 1;

// ---------- Three.js scene ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x070614, 0.012);

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
const cameraHome = new THREE.Vector3(0, 0, 14);

scene.add(new THREE.HemisphereLight(0xa78bfa, 0x0b1020, 1.4));
const key = new THREE.DirectionalLight(0xffffff, 2.2);
key.position.set(4, 6, 10);
scene.add(key);
const cyanLight = new THREE.PointLight(0x22d3ee, 30, 30);
const pinkLight = new THREE.PointLight(0xf472b6, 30, 30);
scene.add(cyanLight, pinkLight);

const stars = createStarfield();
scene.add(stars);

const board = new THREE.Group();
scene.add(board);

const effects = new Effects(scene);
const sfx = new Sfx();

// ---------- Game state ----------
type Phase = 'intro' | 'playing' | 'animating' | 'won';
let phase: Phase = 'intro';
let puzzleIndex = 0;
let game = new Game(PUZZLES[puzzleIndex]);
let tiles = new Map<string, Tile>();
let banners: Banner[] = [];
let startTime = 0;
let elapsed = 0;

function buildBoard() {
  tiles.forEach((t) => t.dispose());
  banners.forEach((b) => b.dispose());
  tiles = new Map();
  banners = [];
  game.remaining.forEach((word, i) => {
    // Tiles fly in from deep space to their slot.
    const start = new THREE.Vector3((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 20, -25 - Math.random() * 15);
    const tile = new Tile(word, start);
    tile.scaleTarget = 0;
    tiles.set(word, tile);
    board.add(tile.root);
    window.setTimeout(() => (tile.scaleTarget = 1), 60 * i);
  });
  layout();
  ui.puzzleName.textContent = game.puzzle.name;
  updateHud();
}

/** Solved banners take the top rows; unsolved tiles fill the rest in order. */
function layout() {
  const solvedRows = game.solved.length;
  game.remaining.forEach((word, i) => {
    const tile = tiles.get(word);
    if (!tile) return;
    tile.target.set(colX(i % 4), rowY(solvedRows + Math.floor(i / 4)), 0);
  });
}

function updateHud() {
  ui.found.textContent = `${game.solved.length}/4`;
  ui.mistakes.textContent = String(game.mistakes);
  ui.count.textContent = `${game.selected.size}/4`;
  ui.submit.disabled = phase !== 'playing' || game.selected.size !== 4;
  ui.shuffle.disabled = phase !== 'playing';
  ui.clear.disabled = phase !== 'playing' || game.selected.size === 0;
}

const formatTime = (secs: number) => {
  const s = Math.round(secs); // same rounding as the saved score
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

let toastTimer = 0;
function toast(message: string) {
  ui.toast.textContent = message;
  ui.toast.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => ui.toast.classList.remove('show'), 1800);
}

function flash(color: string | null) {
  ui.flash.classList.remove('on', 'bad');
  void ui.flash.offsetWidth; // restart the CSS animation
  if (color) {
    ui.flash.style.setProperty('--flash', color);
    ui.flash.classList.add('on');
  } else {
    ui.flash.classList.add('bad');
  }
}

// ---------- Actions ----------
function startGame() {
  sfx.unlock();
  ui.intro.classList.add('hidden');
  ui.win.classList.add('hidden');
  phase = 'playing';
  startTime = performance.now();
  elapsed = 0;
  updateHud();
}

function nextPuzzle() {
  puzzleIndex = (puzzleIndex + 1) % PUZZLES.length;
  game = new Game(PUZZLES[puzzleIndex]);
  phase = 'intro';
  buildBoard();
  watchScores();
  startGame();
}

// ---------- High scores ----------
const scores = new ScoreBoard();
const NAME_KEY = 'hello-world-player-name';
const puzzleId = () => puzzleIndex + 1;
let stopWatching: (() => void) | null = null;

function watchScores() {
  stopWatching?.();
  stopWatching = scores.watch(puzzleId(), renderBoards);
}

const NOTES: Record<BoardState, string> = {
  connecting: 'Loading scores…',
  slow: 'Can’t reach the shared scores yet. Still trying…',
  live: 'Live: updates as other players finish.',
  local: 'Test mode: scores are only kept in this browser. The published game shares them with everyone.',
  unavailable: 'Shared scores need the published game and a Claude sign-in.',
};

function renderBoards(rows: ScoreRow[], state: BoardState) {
  document.querySelectorAll<HTMLElement>('.board-wrap').forEach((wrap) => {
    wrap.querySelector('.board-puzzle')!.textContent = `· ${game.puzzle.name}`;
    wrap.querySelector('.board-note')!.textContent = NOTES[state];
    const list = wrap.querySelector('.leaderboard')!;
    list.replaceChildren();
    if (rows.length === 0) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = state === 'connecting' ? 'Loading…' : 'No scores yet. Be the first!';
      list.append(li);
      return;
    }
    rows.forEach((r, i) => {
      const li = document.createElement('li');
      if (r.isMe) li.className = 'me';
      // Names come from other players: always set as text, never HTML.
      const cells: [string, string][] = [
        ['rank', `${i + 1}`],
        ['who', r.isMe ? `${r.name} (you)` : r.name],
        ['detail', `${formatTime(r.time)} · ${r.mistakes} ${r.mistakes === 1 ? 'mistake' : 'mistakes'}`],
        ['pts', String(r.score)],
      ];
      for (const [cls, text] of cells) {
        const span = document.createElement('span');
        span.className = cls;
        span.textContent = text;
        li.append(span);
      }
      list.append(li);
    });
  });
}

function setSaveStatus(message: string, error = false) {
  ui.saveStatus.textContent = message;
  ui.saveStatus.classList.toggle('error', error);
}

ui.nameForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (phase !== 'won') return;
  ui.saveBtn.disabled = true;
  setSaveStatus('Saving…');
  const outcome = await scores.submit(puzzleId(), ui.nameInput.value, { time: elapsed, mistakes: game.mistakes });
  ui.saveBtn.disabled = false;
  setSaveStatus(outcome.message, !outcome.ok);
  if (outcome.ok) {
    try {
      localStorage.setItem(NAME_KEY, ui.nameInput.value.trim());
    } catch {
      /* not remembered: fine */
    }
    ui.nameForm.classList.add('done');
    ui.next.focus();
  } else {
    ui.nameInput.focus();
  }
});

function openScores() {
  ui.scoresPanel.classList.remove('hidden');
  ui.scoresClose.focus();
}
function closeScores() {
  ui.scoresPanel.classList.add('hidden');
}
ui.scoresBtn.addEventListener('click', openScores);
ui.scoresClose.addEventListener('click', closeScores);

function toggleTile(tile: Tile) {
  if (phase !== 'playing') return;
  if (!game.toggle(tile.word)) {
    if (game.selected.size >= 4) toast('Four tiles max. Deselect one first');
    return;
  }
  tile.selected = game.selected.has(tile.word);
  if (tile.selected) sfx.select();
  else sfx.deselect();
  updateHud();
}

function clearSelection() {
  if (phase !== 'playing') return;
  game.clearSelection();
  tiles.forEach((t) => (t.selected = false));
  sfx.deselect();
  updateHud();
}

function shuffleTiles() {
  if (phase !== 'playing') return;
  game.shuffleRemaining();
  layout();
  sfx.shuffle();
}

function submit() {
  if (phase !== 'playing') return;
  const picked = [...game.selected].map((w) => tiles.get(w)!);
  const result = game.submit();
  switch (result.kind) {
    case 'incomplete':
      toast('Pick four tiles first');
      break;
    case 'repeat':
      toast('You already tried that group');
      break;
    case 'wrong':
      picked.forEach((t) => (t.shake = 1));
      effects.shake(0.25);
      flash(null);
      sfx.wrong();
      toast('Not a group. Try again');
      break;
    case 'correct':
      celebrate(result.group, picked, result.won);
      break;
  }
  updateHud();
}

/** Found a group: gather the tiles into their row, then burst into a banner. */
function celebrate(group: Group, picked: Tile[], won: boolean) {
  phase = 'animating';
  const row = game.solved.length - 1;
  const ordered = group.words.map((w) => picked.find((t) => t.word === w)!);
  ordered.forEach((t, i) => t.target.set(colX(i), rowY(row), 0.6));
  layout();
  updateHud();

  window.setTimeout(() => {
    const color = new THREE.Color(group.color);
    const rowCentre = new THREE.Vector3(0, rowY(row), 0);
    ordered.forEach((t) => {
      effects.burst(t.worldPosition(), color, 120, 7);
      t.scaleTarget = 0;
    });
    effects.burst(rowCentre, 0xffffff, 60, 4, 1, 2);
    effects.shockwave(rowCentre, color, 8);
    effects.shake(0.45);
    flash(`#${color.getHexString()}`);
    sfx.correct(row);

    const banner = new Banner(group.title, group.words, group.color, new THREE.Vector3(0, rowY(row), 0));
    banners.push(banner);
    board.add(banner.root);

    window.setTimeout(() => {
      ordered.forEach((t) => {
        tiles.delete(t.word);
        t.dispose();
      });
    }, 500);

    window.setTimeout(() => {
      if (won) {
        winGame();
      } else {
        phase = 'playing';
        toast(`${group.title}!`);
        updateHud();
      }
    }, 650);
  }, 520);
}

function winGame() {
  phase = 'won';
  elapsed = (performance.now() - startTime) / 1000;
  ui.timer.textContent = formatTime(elapsed);
  sfx.win();
  // Fireworks across the board in every group colour.
  game.solved.forEach((g, i) => {
    window.setTimeout(() => {
      const p = new THREE.Vector3((Math.random() - 0.5) * GRID_W, rowY(i), 1);
      effects.burst(p, g.color, 220, 9, 2, 3);
      effects.shockwave(p, g.color, 10);
      effects.shake(0.3);
    }, i * 180);
  });
  window.setTimeout(() => {
    ui.finalTime.textContent = formatTime(elapsed);
    ui.finalMistakes.textContent = String(game.mistakes);
    ui.finalScore.textContent = String(scoreFor({ time: elapsed, mistakes: game.mistakes }));
    ui.nameForm.classList.remove('done');
    setSaveStatus('');
    try {
      ui.nameInput.value = localStorage.getItem(NAME_KEY) ?? '';
    } catch {
      ui.nameInput.value = '';
    }
    ui.win.classList.remove('hidden');
    ui.nameInput.focus();
  }, 1500);
  updateHud();
}

// ---------- Input ----------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2(10, 10);
const parallax = new THREE.Vector2();
let hovered: Tile | null = null;

function tileAt(clientX: number, clientY: number): Tile | null {
  const rect = canvas.getBoundingClientRect();
  pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const bodies = [...tiles.values()].filter((t) => t.scaleTarget > 0).map((t) => t.body);
  const hit = raycaster.intersectObjects(bodies, false)[0];
  return (hit?.object.userData.tile as Tile | undefined) ?? null;
}

canvas.addEventListener('pointermove', (e) => {
  parallax.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  if (e.pointerType !== 'mouse') return;
  const tile = phase === 'playing' ? tileAt(e.clientX, e.clientY) : null;
  if (hovered && hovered !== tile) hovered.hovered = false;
  hovered = tile;
  if (tile) tile.hovered = true;
  canvas.style.cursor = tile ? 'pointer' : 'default';
});

canvas.addEventListener('pointerleave', () => {
  if (hovered) hovered.hovered = false;
  hovered = null;
});

canvas.addEventListener('click', (e) => {
  const tile = tileAt(e.clientX, e.clientY);
  if (tile) toggleTile(tile);
});

ui.submit.addEventListener('click', submit);
ui.shuffle.addEventListener('click', shuffleTiles);
ui.clear.addEventListener('click', clearSelection);
ui.start.addEventListener('click', startGame);
ui.next.addEventListener('click', nextPuzzle);
ui.mute.addEventListener('click', toggleMute);

function toggleMute() {
  sfx.muted = !sfx.muted;
  ui.mute.classList.toggle('muted', sfx.muted);
  ui.mute.setAttribute('aria-label', sfx.muted ? 'Unmute sound' : 'Mute sound');
}

window.addEventListener('keydown', (e) => {
  // Typing a name must not shuffle, mute or submit the game.
  if (e.target instanceof HTMLInputElement) return;
  if (e.key === 'Escape' && !ui.scoresPanel.classList.contains('hidden')) return closeScores();
  if (e.key === 'Enter' && phase === 'intro') return startGame();
  if (e.target instanceof HTMLButtonElement && (e.key === 'Enter' || e.key === ' ')) return;
  if (e.key === 'Enter') submit();
  else if (e.key === 'Escape') clearSelection();
  else if (e.key.toLowerCase() === 's') shuffleTiles();
  else if (e.key.toLowerCase() === 'm') toggleMute();
});

// ---------- Sizing ----------
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // Keep the whole 4×4 grid in view, leaving room for the HUD and buttons.
  const hudFraction = Math.min(0.45, (w < 600 ? 230 : 190) / h);
  const needH = (GRID_H + TILE_H * 0.9) / (1 - hudFraction);
  const needW = GRID_W + 1.2;
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const dist = Math.max(needH / (2 * tan), needW / (2 * tan * camera.aspect)) + 0.8;
  cameraHome.set(0, 0, dist);
  // Nudge the grid down slightly on phones where the HUD is taller.
  board.position.y = w < 600 ? -0.25 : -0.1;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------- Loop ----------
const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  const t = clock.elapsedTime;

  if (phase === 'playing' || phase === 'animating') {
    elapsed = (performance.now() - startTime) / 1000;
    ui.timer.textContent = formatTime(elapsed);
  }

  tiles.forEach((tile) => tile.update(dt, t, MOTION));
  banners.forEach((b) => b.update(dt, t, MOTION));
  effects.update(dt);

  stars.rotation.y = t * 0.01;
  stars.rotation.x = Math.sin(t * 0.05) * 0.05;
  cyanLight.position.set(Math.sin(t * 0.6) * 7, Math.cos(t * 0.4) * 4, 5);
  pinkLight.position.set(Math.cos(t * 0.5) * 7, Math.sin(t * 0.7) * 4, 5);

  // Gentle parallax with the pointer, plus camera shake from effects.
  const shake = effects.trauma * effects.trauma * (reducedMotion ? 0.1 : 0.35);
  camera.position.set(
    cameraHome.x + parallax.x * 0.6 * MOTION + (Math.random() - 0.5) * shake,
    cameraHome.y - parallax.y * 0.4 * MOTION + (Math.random() - 0.5) * shake,
    cameraHome.z,
  );
  camera.lookAt(0, 0, 0);

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

buildBoard();
updateHud();
watchScores();
void scores.connect();
requestAnimationFrame(frame);

// Test hook for automated play-testing. Only in `npm run dev`, never in the
// published build, so players can't read the answers from the console.
declare global {
  interface Window {
    __helloWorld?: { game: () => Game; phase: () => Phase };
  }
}
if (import.meta.env.DEV) window.__helloWorld = { game: () => game, phase: () => phase };
