import * as THREE from 'three';
import { SHELL, SITES } from './sim/building.ts';
import { CELL } from './sim/nav.ts';

// The rain that is seen: drops in a box around the eye, splashes where they land, and the lightning that lights the sky.
// The shaders place every drop and splash from its random seed, so the eye can move without any work on the CPU.
// A splash is a tiny crown: droplets thrown up where a drop lands, and one straight up in the middle.

/** Drops and splashes by graphics level, from low to high. */
const DROPS = [700, 1400, 2400], SPLASHES = [120, 280, 550];
const BOX = new THREE.Vector3(24, 16, 24); // the drops are placed in a box that follows the eye
const WIND = new THREE.Vector3(1.4, 0, 0.7); // which way they slant
const REACH = 20; // metres: beyond this the rain fades out
const AROUND = 16; // metres: the side of the square around the eye that splashes
const BEADS = 7; // droplets of one splash

/** No drop falls inside the building next to the eye, but one sees the rain through its windows. */
const DRY = /* glsl */`
  uniform vec4 shelter; uniform vec3 roofed;
  float dry(vec3 p) {
    p.xz -= shelter.xy;
    vec2 at = abs(vec2(p.x * shelter.z - p.z * shelter.w, p.x * shelter.w + p.z * shelter.z));
    return at.x < roofed.x && at.y < roofed.y && p.y < roofed.z ? 0.0 : 1.0;
  }`;
const STREAK_VERTEX = /* glsl */`${DRY}
  uniform vec3 eye, box, wind;
  uniform float time, amount, reach;
  attribute float end; attribute vec2 seed;
  varying float vA;
  void main() {
    vec3 v = vec3(wind.x, -(10.0 + 4.0 * seed.x), wind.z); // falls faster or slower
    vec3 p = position * box + v * time;
    vec3 q = p - box * floor((p - eye) / box + 0.5); // the same drop, always in the box around the eye
    vec3 w = q - normalize(v) * 0.04 * length(v) * end; // a streak: its head, and a fainter tail
    vec4 m = viewMatrix * vec4(w, 1.0);
    vA = smoothstep(seed.y - 0.05, seed.y, amount) * smoothstep(reach, reach * 0.4, length(q.xz - eye.xz)) * smoothstep(0.3, 1.5, -m.z) * (1.0 - 0.6 * end) * dry(q);
    gl_Position = projectionMatrix * m;
  }`;
/** Very low graphics: tiny blue blocks that fall straight down, all of them solid, so that they cost next to nothing. */
const BLOCKS = 3500;
const BLOCK_VERTEX = /* glsl */`${DRY}
  uniform vec3 eye, box;
  uniform float time, amount, reach, pixels;
  attribute vec2 seed;
  void main() {
    vec3 p = position * box - vec3(0.0, (9.0 + 4.0 * seed.x) * time, 0.0);
    p -= box * floor((p - eye) / box + 0.5); // always in the box around the eye
    vec4 m = viewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(0.13 * pixels / max(-m.z, 0.1), 4.0, 18.0);
    bool seen = seed.y < amount && -m.z > 1.0 && -m.z < reach && dry(p) > 0.5;
    gl_Position = seen ? projectionMatrix * m : vec4(2.0, 2.0, 2.0, 1.0);
  }`;
const SPLASH_VERTEX = /* glsl */`
  uniform vec3 eye; uniform vec4 grid;
  uniform float time, amount, reach, pixels, around;
  uniform sampler2D ground;
  attribute vec3 corner; // which droplet, which side of it, and head or tail
  varying float vA, vSide;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    float rate = 2.2 + 1.2 * position.y, clock = time * rate + position.y * 37.0;
    float age = fract(clock) / rate, spot = mod(floor(clock), 61.0); // each time it lands somewhere else
    vec2 at = vec2(hash(position.xz + spot * 0.137), hash(position.zx + spot * 0.291)) * around;
    at -= around * floor((at - eye.xz) / around + 0.5);
    float floorY = texelFetch(ground, clamp(ivec2((at - grid.xy) * grid.z), ivec2(0), textureSize(ground, 0) - 1), 0).r;

    float n = corner.x, turn = 6.2832 * (n + 2.4 * hash(vec2(spot, n) + position.xz)) / 6.0; // unevenly: never a neat flower
    float jet = step(5.5, n); // the last one goes straight up
    float out_ = (0.1 + 0.55 * hash(vec2(n, spot + 3.0) + position.zx)) * (1.0 - jet);
    float up = mix(0.55 + 0.9 * hash(vec2(n + 7.0, spot) + position.xy), 1.4, jet);
    float kept = step(0.25, hash(vec2(spot + 11.0, n) + position.yz)); // not every droplet of every splash
    vec3 v = vec3(cos(turn) * out_, up, sin(turn) * out_), base = vec3(at.x, floorY + 0.02, at.y);
    float then = max(age - 0.022, 0.0); // the tail is where the droplet was a moment ago
    vec3 head = base + v * age - vec3(0.0, 4.9 * age * age, 0.0), tail = base + v * then - vec3(0.0, 4.9 * then * then, 0.0);
    head.y = max(head.y, base.y); tail.y = max(tail.y, base.y);

    vec4 h = viewMatrix * vec4(head, 1.0), t = viewMatrix * vec4(tail, 1.0);
    vec2 along = h.xy - t.xy;
    along = length(along) > 0.0001 ? normalize(along) : vec2(0.0, 1.0);
    float wide = max(0.004, 0.7 * -h.z / pixels); // never thinner than a pixel and a half
    vec4 m = corner.z < 0.5 ? h : t;
    m.xy += (vec2(-along.y, along.x) * corner.y + along * (corner.z < 0.5 ? 1.0 : -1.0)) * wide;

    float life = age / 0.22;
    vA = kept * step(life, 1.0) * (1.0 - life * life) * smoothstep(position.x - 0.05, position.x, amount)
      * smoothstep(reach * 0.5, reach * 0.2, length(at - eye.xz)) * smoothstep(0.4, 1.4, -h.z) * (corner.z < 0.5 ? 1.0 : 0.25);
    vSide = corner.y;
    gl_Position = vA > 0.0 ? projectionMatrix * m : vec4(2.0, 2.0, 2.0, 1.0);
  }`;

/** A flash, and a second, weaker one a moment later. Seconds since the lightning. */
const bolt = (t: number) => Math.min(1, Math.exp(-t * 12) + (t > 0.3 ? 0.6 * Math.exp(-(t - 0.3) * 12) : 0));

/** What the rain makes heard: the rain itself, and the thunder, which can be called off. Audio has them. */
interface Sounds { rain(level: number): void; thunder(after: number, far: number): void; hushThunder(): void }
/** The height of the ground, cell by cell, as the navigation grid has it. */
interface Ground { ground: ArrayLike<number>; w: number; h: number; x0: number; z0: number }

export class RainView {
  /** All of it. Very low graphics show only the blocks. */
  group = new THREE.Group();
  /** How much the sky is lit by lightning now, from 0 to 1. */
  flash = 0;
  #streaks: THREE.LineSegments;
  #splashes: THREE.Mesh;
  #blocks: THREE.Points;
  /** Very low graphics: blue blocks instead of streaks and splashes. */
  plain = false;
  #uniforms = {
    eye: { value: new THREE.Vector3() }, box: { value: BOX }, wind: { value: WIND }, reach: { value: REACH },
    time: { value: 0 }, amount: { value: 0 }, pixels: { value: 1 }, light: { value: new THREE.Color() },
    shelter: { value: new THREE.Vector4() }, roofed: { value: new THREE.Vector3() }, // which building that is, and how large
    around: { value: AROUND }, grid: { value: new THREE.Vector4(0, 0, 1 / CELL) }, ground: { value: null as THREE.DataTexture | null },
  };
  /** How much of the rain is heard: little inside the buildings. */
  #open = 1;
  #bolt = 99; // seconds since the lightning
  #peak = 1;
  #strikeIn = 6; // seconds until the next lightning, while it rains hard
  #audio: Sounds;

  constructor(audio: Sounds) {
    this.#audio = audio;
    const n = DROPS[2] * 2, at = new Float32Array(n * 3), end = new Float32Array(n), seed = new Float32Array(n * 2);
    for (let d = 0; d < DROPS[2]; d++) {
      const r = [Math.random(), Math.random(), Math.random()], s = [Math.random(), Math.random()];
      for (let e = 0; e < 2; e++) { const i = d * 2 + e; at.set(r, i * 3); end[i] = e; seed.set(s, i * 2); }
    }
    const streaks = new THREE.BufferGeometry();
    streaks.setAttribute('position', new THREE.BufferAttribute(at, 3));
    streaks.setAttribute('end', new THREE.BufferAttribute(end, 1));
    streaks.setAttribute('seed', new THREE.BufferAttribute(seed, 2));
    this.#streaks = new THREE.LineSegments(streaks, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.#uniforms,
      vertexShader: STREAK_VERTEX,
      fragmentShader: /* glsl */`
        uniform vec3 light; varying float vA;
        void main() { gl_FragColor = vec4(vec3(0.77, 0.83, 0.92) * (0.35 + light), vA * 0.5); }`,
    }));
    this.#streaks.frustumCulled = false;
    this.#streaks.renderOrder = 8;

    const quads = SPLASHES[2] * BEADS, spot = new Float32Array(quads * 12), corner = new Float32Array(quads * 12), index = new Uint32Array(quads * 6);
    for (let q = 0; q < quads; q++) {
      const s = q % BEADS ? spot.subarray((q - 1) * 12, (q - 1) * 12 + 3) : [Math.random(), Math.random(), Math.random()];
      for (let v = 0; v < 4; v++) { spot.set(s, q * 12 + v * 3); corner.set([q % BEADS, v & 1 ? 1 : -1, v >> 1], q * 12 + v * 3); }
      index.set([0, 1, 2, 2, 1, 3].map((v) => q * 4 + v), q * 6);
    }
    const crowns = new THREE.BufferGeometry();
    crowns.setAttribute('position', new THREE.BufferAttribute(spot, 3));
    crowns.setAttribute('corner', new THREE.BufferAttribute(corner, 3));
    crowns.setIndex(new THREE.BufferAttribute(index, 1));
    this.#splashes = new THREE.Mesh(crowns, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, uniforms: this.#uniforms,
      vertexShader: SPLASH_VERTEX,
      fragmentShader: /* glsl */`
        uniform vec3 light; varying float vA, vSide;
        void main() { gl_FragColor = vec4(vec3(0.82, 0.88, 0.97) * (0.4 + light), vA * (1.0 - vSide * vSide) * 0.6); }`,
    }));
    this.#splashes.frustumCulled = false;
    this.#splashes.renderOrder = 8;

    const blocks = new THREE.BufferGeometry();
    blocks.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: BLOCKS * 3 }, Math.random), 3));
    blocks.setAttribute('seed', new THREE.BufferAttribute(Float32Array.from({ length: BLOCKS * 2 }, Math.random), 2));
    this.#blocks = new THREE.Points(blocks, new THREE.ShaderMaterial({
      uniforms: this.#uniforms,
      vertexShader: BLOCK_VERTEX,
      fragmentShader: /* glsl */`
        uniform vec3 light;
        void main() {
          if (abs(gl_PointCoord.x - 0.5) > 0.16) discard; // taller than wide
          gl_FragColor = vec4(vec3(0.25, 0.45, 0.95) * min(vec3(0.6) + light, vec3(1.0)), 1.0);
        }`,
    }));
    this.#blocks.frustumCulled = false;
    this.group.add(this.#streaks, this.#splashes, this.#blocks);
  }

  /** From 0, fast, to 2. */
  set quality(level: number) {
    this.#streaks.geometry.setDrawRange(0, DROPS[level] * 2);
    this.#splashes.geometry.setDrawRange(0, SPLASHES[level] * BEADS * 6);
  }

  /** Where the splashes land: without it, nowhere. */
  set ground({ ground, w, h, x0, z0 }: Ground) {
    const heights = Float32Array.from({ length: w * h }, (_, c) => (Number.isFinite(ground[c]) ? ground[c] : -100));
    const texture = new THREE.DataTexture(heights, w, h, THREE.RedFormat, THREE.FloatType);
    texture.needsUpdate = true;
    this.#uniforms.ground.value = texture;
    this.#uniforms.grid.value.set(x0, z0, 1 / CELL, 0);
  }

  /** A new game: no lightning is left over, and no thunder of the last one is heard. */
  reset() {
    this.#bolt = 99;
    this.#strikeIn = 6;
    this.flash = 0;
    this.#audio.hushThunder();
  }

  /**
   * @param dt 0 while the game is paused: nothing moves on, and nothing new is heard
   * @param time the game's clock, which the drops fall by
   * @param eye where the player's eye is
   * @param amount how hard it rains now, from 0 to 1
   * @param bright how bright it is outside, from the daylight
   * @param pixels how many pixels one metre is at a distance of one metre
   * @param indoors whether the player is inside a building, where the rain is only heard from afar
   */
  update(dt: number, time: number, eye: THREE.Vector3, amount: number, bright: THREE.Color, pixels: number, indoors: boolean) {
    this.#open += ((indoors ? 0 : 1) - this.#open) * (1 - Math.exp(-dt * 3));
    this.#bolt += dt;
    if (amount > 0.4 && (this.#strikeIn -= dt) <= 0) this.#strike(); // at once full: the flash is where the strike is
    this.flash = this.#open * this.#peak * bolt(this.#bolt);
    if (dt > 0) this.#audio.rain(amount * (0.35 + 0.65 * this.#open));
    const u = this.#uniforms, rain = amount, near = SITES.reduce((a, b) => (Math.hypot(b.x - eye.x, b.z - eye.z) < Math.hypot(a.x - eye.x, a.z - eye.z) ? b : a));
    u.shelter.value.set(near.x, near.z, Math.cos(near.turn), Math.sin(near.turn));
    u.roofed.value.set(SHELL.hw, SHELL.hl, near.y + SHELL.roof);
    u.time.value = time; u.eye.value.copy(eye); u.amount.value = rain; u.pixels.value = pixels; u.light.value.copy(bright);
    this.#streaks.visible = this.#splashes.visible = rain > 0.001 && !this.plain;
    this.#blocks.visible = rain > 0.001 && this.plain;
  }

  /** Lightning so close that the thunder comes with it. */
  crack() { this.#bolt = 0; this.#peak = 1; this.#strikeIn = 12; this.#audio.thunder(0.04, 0); }

  #strike() {
    this.#bolt = 0;
    this.#peak = 0.7 + 0.3 * Math.random();
    this.#strikeIn = 7 + 14 * Math.random();
    const far = Math.random(); // a crack close by comes at once; a far one rumbles after a while
    this.#audio.thunder(0.5 + 3.5 * far, far);
  }
}
