import * as THREE from 'three';

/** Soft round dot used for every particle, so points look like glowing sparks. */
function makeSparkTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const sparkTexture = makeSparkTexture();

interface Effect {
  /** Returns false when finished. */
  update(dt: number): boolean;
  dispose(): void;
}

class Burst implements Effect {
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly velocities: Float32Array;
  private age = 0;

  constructor(
    scene: THREE.Scene,
    origin: THREE.Vector3,
    color: THREE.ColorRepresentation,
    count: number,
    speed: number,
    private readonly life: number,
    private readonly gravity: number,
  ) {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);
    const base = new THREE.Color(color);
    const white = new THREE.Color(0xffffff);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      positions.set([origin.x, origin.y, origin.z], i * 3);
      // Random direction on a sphere, biased forward towards the camera.
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const v = speed * (0.35 + Math.random() * 0.65);
      this.velocities.set([r * Math.cos(a) * v, r * Math.sin(a) * v + speed * 0.25, (Math.abs(u) * 0.8 + 0.2) * v], i * 3);
      c.copy(base).lerp(white, Math.random() * 0.45);
      colors.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 0.22,
        map: sparkTexture,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    scene.add(this.points);
  }

  update(dt: number) {
    this.age += dt;
    const pos = this.points.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const drag = Math.exp(-2.2 * dt);
    for (let i = 0; i < arr.length; i += 3) {
      this.velocities[i] *= drag;
      this.velocities[i + 1] = this.velocities[i + 1] * drag - this.gravity * dt;
      this.velocities[i + 2] *= drag;
      arr[i] += this.velocities[i] * dt;
      arr[i + 1] += this.velocities[i + 1] * dt;
      arr[i + 2] += this.velocities[i + 2] * dt;
    }
    pos.needsUpdate = true;
    const t = this.age / this.life;
    this.points.material.opacity = 1 - t * t;
    this.points.material.size = 0.22 * (1 - t * 0.5);
    return t < 1;
  }

  dispose() {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

class Shockwave implements Effect {
  private readonly mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private age = 0;

  constructor(scene: THREE.Scene, origin: THREE.Vector3, color: THREE.ColorRepresentation, private readonly maxScale: number) {
    this.mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 1, 96),
      new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.mesh.position.copy(origin);
    this.mesh.position.z += 0.3;
    scene.add(this.mesh);
  }

  update(dt: number) {
    this.age += dt;
    const t = Math.min(this.age / 0.85, 1);
    const ease = 1 - Math.pow(1 - t, 3);
    this.mesh.scale.set(0.5 + ease * this.maxScale, (0.5 + ease * this.maxScale) * 0.45, 1);
    this.mesh.material.opacity = (1 - t) * 0.9;
    return t < 1;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

export class Effects {
  private readonly active: Effect[] = [];
  /** Camera shake strength, 0..1. */
  trauma = 0;

  constructor(private readonly scene: THREE.Scene) {}

  burst(origin: THREE.Vector3, color: THREE.ColorRepresentation, count = 140, speed = 6, life = 1.4, gravity = 5) {
    this.active.push(new Burst(this.scene, origin, color, count, speed, life, gravity));
  }

  shockwave(origin: THREE.Vector3, color: THREE.ColorRepresentation, maxScale = 7) {
    this.active.push(new Shockwave(this.scene, origin, color, maxScale));
  }

  shake(amount: number) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(dt: number) {
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    for (let i = this.active.length - 1; i >= 0; i--) {
      if (!this.active[i].update(dt)) {
        this.active[i].dispose();
        this.active.splice(i, 1);
      }
    }
  }
}

/** Slowly drifting background stars. */
export function createStarfield(count = 1600) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [0xffffff, 0xa5b4fc, 0xf0abfc, 0x67e8f9].map((h) => new THREE.Color(h));
  for (let i = 0; i < count; i++) {
    const r = 25 + Math.random() * 45;
    const u = Math.random() * 2 - 1;
    const a = Math.random() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    positions.set([r * s * Math.cos(a), r * s * Math.sin(a), r * u - 20], i * 3);
    const c = palette[i % palette.length];
    colors.set([c.r, c.g, c.b], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      size: 0.35,
      map: sparkTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
}
