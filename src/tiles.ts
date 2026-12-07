import * as THREE from 'three';

export const TILE_W = 2;
export const TILE_H = 1.05;
export const TILE_D = 0.28;
export const GAP = 0.24;
export const GRID_W = TILE_W * 4 + GAP * 3;
export const GRID_H = TILE_H * 4 + GAP * 3;

export const colX = (col: number) => (col - 1.5) * (TILE_W + GAP);
export const rowY = (row: number) => (1.5 - row) * (TILE_H + GAP);

const FONT = 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace';
const BASE_COLOR = new THREE.Color(0x1b1846);
const HOVER_COLOR = new THREE.Color(0x2a2566);
const SELECT_COLOR = new THREE.Color(0x5b21b6);
const EDGE_IDLE = new THREE.Color(0x818cf8);
const EDGE_SELECT = new THREE.Color(0xf0abfc);

// Shared geometry: every tile uses the same shapes, only textures differ.
const boxGeo = new THREE.BoxGeometry(TILE_W, TILE_H, TILE_D);
const edgeGeo = new THREE.EdgesGeometry(boxGeo);
const labelGeo = new THREE.PlaneGeometry(TILE_W * 0.94, TILE_H * 0.86);

function makeLabelTexture(text: string, width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.name = text;
  return tex;
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, start: number, weight = 800) {
  let size = start;
  do {
    ctx.font = `${weight} ${size}px ${FONT}`;
    size -= 4;
  } while (ctx.measureText(text).width > maxWidth && size > 20);
}

const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export class Tile {
  readonly word: string;
  readonly root = new THREE.Group();
  readonly body: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  private readonly edges: THREE.LineSegments<THREE.EdgesGeometry, THREE.LineBasicMaterial>;
  private readonly label: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

  readonly target = new THREE.Vector3();
  hovered = false;
  selected = false;
  /** 0..1, decays: horizontal wobble after a wrong guess. */
  shake = 0;
  /** Target scale; set to 0 to shrink away. */
  scaleTarget = 1;
  private readonly phase = Math.random() * Math.PI * 2;
  private readonly base = new THREE.Vector3();
  private lift = 0;

  constructor(word: string, start: THREE.Vector3) {
    this.word = word;
    this.body = new THREE.Mesh(
      boxGeo,
      new THREE.MeshStandardMaterial({ color: BASE_COLOR.clone(), roughness: 0.55, metalness: 0.15, emissive: 0x000000 }),
    );
    this.body.userData.tile = this;
    this.edges = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: EDGE_IDLE.clone(), transparent: true, opacity: 0.7 }));

    const tex = makeLabelTexture(word, 512, 224, (ctx) => {
      fitFont(ctx, word, 450, 112);
      // Dark outline keeps the word readable when the tile lights up.
      ctx.lineJoin = 'round';
      ctx.lineWidth = 12;
      ctx.strokeStyle = 'rgba(12, 8, 36, 0.85)';
      ctx.strokeText(word, 256, 118);
      ctx.shadowColor = 'rgba(165, 180, 252, 0.9)';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#eef2ff';
      ctx.fillText(word, 256, 118);
    });
    this.label = new THREE.Mesh(labelGeo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    this.label.position.z = TILE_D / 2 + 0.003;

    this.root.add(this.body, this.edges, this.label);
    this.base.copy(start);
    this.target.copy(start);
    this.root.position.copy(start);
    this.root.scale.setScalar(0.001);
  }

  /** World-space centre of the tile, for spawning effects. */
  worldPosition(out = new THREE.Vector3()) {
    return this.root.getWorldPosition(out);
  }

  update(dt: number, time: number, motion: number) {
    // Glide towards the grid slot.
    this.base.lerp(this.target, damp(9, dt));

    const liftTarget = this.selected ? 0.55 : this.hovered ? 0.18 : 0;
    this.lift += (liftTarget - this.lift) * damp(14, dt);

    this.shake = Math.max(0, this.shake - dt * 1.8);
    const wobble = Math.sin(time * 48) * this.shake * this.shake * 0.22;

    const bob = Math.sin(time * 1.3 + this.phase) * 0.07 * motion;
    this.root.position.set(this.base.x + wobble, this.base.y + bob, this.base.z + this.lift);
    this.root.rotation.x = Math.sin(time * 0.9 + this.phase) * 0.06 * motion - this.lift * 0.12;
    this.root.rotation.y = Math.cos(time * 0.7 + this.phase) * 0.08 * motion;
    this.root.rotation.z = wobble * 0.4;

    const s = this.root.scale.x + (this.scaleTarget - this.root.scale.x) * damp(this.scaleTarget === 0 ? 16 : 7, dt);
    this.root.scale.setScalar(Math.max(s, 0.0001));

    const mat = this.body.material;
    const want = this.selected ? SELECT_COLOR : this.hovered ? HOVER_COLOR : BASE_COLOR;
    mat.color.lerp(want, damp(12, dt));
    mat.emissive.copy(mat.color).multiplyScalar(this.selected ? 0.4 : 0.12);
    this.edges.material.color.lerp(this.selected ? EDGE_SELECT : EDGE_IDLE, damp(12, dt));
    this.edges.material.opacity = this.selected ? 1 : 0.55 + Math.sin(time * 2 + this.phase) * 0.15;
  }

  dispose() {
    this.root.removeFromParent();
    this.body.material.dispose();
    this.edges.material.dispose();
    this.label.material.map?.dispose();
    this.label.material.dispose();
  }
}

/** A solved-group bar that spans a whole row. */
export class Banner {
  readonly root = new THREE.Group();
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private age = 0;
  private readonly target: THREE.Vector3;
  private readonly phase = Math.random() * Math.PI * 2;

  constructor(title: string, words: readonly string[], color: number, position: THREE.Vector3) {
    this.target = position.clone();
    const geo = new THREE.BoxGeometry(GRID_W, TILE_H, TILE_D);
    const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.18, roughness: 0.6, metalness: 0.05 });
    const body = new THREE.Mesh(geo, mat);

    const hex = `#${new THREE.Color(color).getHexString()}`;
    const tex = makeLabelTexture(title, 2048, 256, (ctx) => {
      ctx.fillStyle = '#0b0a1f';
      fitFont(ctx, title.toUpperCase(), 1800, 96, 900);
      ctx.fillText(title.toUpperCase(), 1024, 88);
      fitFont(ctx, words.join('  ·  '), 1800, 72, 600);
      ctx.fillStyle = 'rgba(11, 10, 31, 0.78)';
      ctx.fillText(words.join('  ·  '), 1024, 182);
    });
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(GRID_W * 0.96, TILE_H * 0.9),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
    );
    label.position.z = TILE_D / 2 + 0.003;

    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(GRID_W + 0.6, TILE_H + 0.6),
      new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    glow.position.z = -TILE_D / 2 - 0.01;

    this.root.add(glow, body, label);
    this.root.position.copy(position);
    this.root.scale.setScalar(0.001);
    this.materials.push(mat, label.material, glow.material);
    this.textures.push(tex);
    this.geometries.push(geo, label.geometry, glow.geometry);
  }

  update(dt: number, time: number, motion: number) {
    this.age += dt;
    // Ease-out-back pop-in over ~0.6s.
    const t = Math.min(this.age / 0.6, 1);
    const c = 1.9;
    const s = 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
    this.root.scale.set(Math.max(s, 0.001), Math.max(s, 0.001), 1);
    this.root.position.set(this.target.x, this.target.y + Math.sin(time * 1.1 + this.phase) * 0.05 * motion, this.target.z);
    this.root.rotation.x = Math.sin(time * 0.8 + this.phase) * 0.03 * motion;
  }

  dispose() {
    this.root.removeFromParent();
    this.materials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
    this.geometries.forEach((g) => g.dispose());
  }
}
