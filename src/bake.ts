import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { seeded } from './sim/util.ts';
import { shared } from './surfaces.ts';

// The textures of src/surfaces.ts, drawn once by the graphics card while the game loads: nothing to download. Each of the
// nine layers starts over without a seam. One texture has the colour of what shows through where a surface is worn
// (as its square root, for finer dark tones) and how early it wears. The other has relief, roughness and shade.

const SIZE = 512, LAYERS = 9;

const NOISE = /* glsl */`
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  /** Soft spots, n of them from side to side. */
  float soft(vec2 p, vec2 n) {
    p *= n; vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    vec2 a = mod(i, n), b = mod(i + 1.0, n); float s = n.x * 7.0 + n.y;
    return mix(mix(hash(a + s), hash(vec2(b.x, a.y) + s), f.x), mix(hash(vec2(a.x, b.y) + s), hash(b + s), f.x), f.y);
  }
  float cloud(vec2 p, vec2 n) { float v = 0.0, k = 0.5; for (int i = 0; i < 5; i++) { v += k * soft(p, n); n *= 2.0; k *= 0.5; } return v / 0.97; }
  float cloud(vec2 p, float n) { return cloud(p, vec2(n)); }
  /** How far it is to the border between cells: thin lines that meet, like cracks. */
  float cells(vec2 p, float n) {
    p *= n; vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y), c = mod(i + g, n); vec2 r = g + vec2(hash(c + 3.7), hash(c + 91.3)) - f; float d = dot(r, r);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return sqrt(b) - sqrt(a);
  }
  vec2 bend(vec2 p, float n, float k) { return p + (vec2(cloud(p, n), cloud(p + 0.37, n)) - 0.5) * k; }
`;

/** For a layer: colour underneath, how early it shows, height, roughness, shade. */
const LOOKS = /* glsl */`
  struct Look { vec3 under; float early; float high; float rough; float shade; };
  Look look(int layer, vec2 p) {
    Look o;
    float c = cloud(p, 4.0), fine = cloud(p, 32.0), grain = soft(p, vec2(256.0)), mid = cloud(p + 0.5, 9.0);
    if (layer == 0) { // cracked concrete
      float crack = 1.0 - smoothstep(0.0, 0.035, cells(bend(p, 6.0, 0.16), 4.0)), where = smoothstep(0.42, 0.56, c);
      float hair = (1.0 - smoothstep(0.0, 0.05, cells(bend(p, 8.0, 0.1), 11.0))) * smoothstep(0.5, 0.62, mid);
      float pit = smoothstep(0.78, 0.86, soft(p, vec2(70.0)));
      crack = max(crack * where, hair * 0.7);
      o.high = 0.5 + 0.22 * fine + 0.06 * grain - crack * 0.5 - pit * 0.3;
      o.shade = 0.52 + 0.4 * (c - 0.5) + 0.35 * (fine - 0.5) - crack * 0.42 - pit * 0.18;
      o.under = mix(vec3(0.075, 0.07, 0.06), vec3(0.2, 0.17, 0.13), fine); o.early = 0.1 + 0.62 * mid + crack * 0.35; o.rough = 0.45 + 0.3 * fine;
    } else if (layer == 1) { // plaster that peels, with mould
      vec2 q = bend(p, 10.0, 0.05); float loose = cloud(q, 5.0), off = smoothstep(0.615, 0.63, loose), lip = smoothstep(0.59, 0.62, loose) * (1.0 - off);
      float mould = smoothstep(0.5, 0.74, cloud(p + 0.21, 7.0)) * smoothstep(0.36, 0.6, cloud(p, 40.0));
      float run = cloud(p, vec2(40.0, 3.0));
      o.high = 0.6 + 0.08 * fine + lip * 0.12 - off * (0.34 - 0.2 * fine);
      o.shade = 0.55 + 0.22 * (c - 0.5) + 0.12 * (grain - 0.5) + 0.26 * (run - 0.5) + lip * 0.12 - off * 0.05;
      o.under = mix(vec3(0.27, 0.23, 0.185) * (0.7 + 0.6 * fine), vec3(0.035, 0.045, 0.024), max(mould * (1.0 - off), off * mould * 0.7));
      o.early = max(off * 0.95, mould * 0.9); o.rough = 0.5 + 0.25 * off + 0.1 * grain;
    } else if (layer == 2) { // asphalt: stones in tar, cracks, darker repairs
      float stone = cells(p, 90.0), tar = smoothstep(0.5, 0.62, cloud(p + 0.13, 3.0));
      float crack = (1.0 - smoothstep(0.0, 0.05, cells(bend(p, 7.0, 0.14), 5.0))) * smoothstep(0.45, 0.6, mid);
      o.high = 0.4 + 0.4 * smoothstep(0.0, 0.35, stone) * (1.0 - tar * 0.5) - crack * 0.5;
      o.shade = 0.44 + 0.3 * (c - 0.5) + 0.3 * (soft(p, vec2(128.0)) - 0.5) - tar * 0.12 - crack * 0.35;
      o.under = vec3(0.035, 0.034, 0.036) * (0.7 + fine); o.early = 0.1 + 0.42 * tar + 0.36 * fine + crack * 0.4; o.rough = 0.62 - tar * 0.25 + 0.2 * (fine - 0.5);
    } else if (layer == 3) { // metal with rust
      float eaten = cloud(bend(p, 14.0, 0.06), 6.0), rust = smoothstep(0.52, 0.6, eaten), run = cloud(p, vec2(60.0, 4.0));
      float scratch = smoothstep(0.86, 0.9, soft(p + vec2(p.y * 0.0, 0.0), vec2(8.0, 220.0))) * smoothstep(0.5, 0.7, mid);
      o.high = 0.55 + rust * (0.25 * fine - 0.02) + 0.04 * fine - scratch * 0.12;
      o.shade = 0.56 + 0.3 * (c - 0.5) + 0.2 * (run - 0.5) + scratch * 0.2;
      o.under = mix(vec3(0.16, 0.055, 0.02), vec3(0.42, 0.17, 0.055), fine * 1.1) * (0.6 + 0.8 * grain * 0.5 + 0.3 * run); o.early = rust * 0.82 + 0.12 * eaten + 0.12 * run; o.rough = 0.4 + 0.35 * fine - scratch * 0.15;
    } else if (layer == 4) { // rotten wood, the grain upwards
      vec2 q = bend(p, 3.0, 0.05); float line = cloud(q, vec2(48.0, 3.0)), split = smoothstep(0.66, 0.72, cloud(q, vec2(24.0, 2.0)));
      float rot = smoothstep(0.52, 0.68, cloud(p + 0.4, 5.0));
      o.high = 0.55 + 0.3 * (line - 0.5) - split * 0.5 - rot * 0.25 * fine;
      o.shade = 0.5 + 0.7 * (line - 0.5) - split * 0.35 - rot * 0.1;
      o.under = mix(vec3(0.05, 0.034, 0.022), vec3(0.09, 0.09, 0.05), fine); o.early = rot * 0.75 + 0.2 * mid; o.rough = 0.55 + 0.2 * line;
    } else if (layer == 5) { // dirty cloth
      vec2 w = p * 96.0 * 6.28318; float weave = 0.5 + 0.25 * (sin(w.x) * sign(sin(w.y * 0.5)) + sin(w.y) * sign(sin(w.x * 0.5)));
      float fold = cloud(bend(p, 3.0, 0.2), vec2(6.0, 3.0));
      o.high = 0.35 + 0.6 * fold + 0.05 * weave; o.shade = 0.5 + 0.5 * (fold - 0.5) + 0.1 * (weave - 0.5) + 0.2 * (c - 0.5);
      o.under = mix(vec3(0.06, 0.042, 0.026), vec3(0.13, 0.1, 0.066), fine); o.early = 0.08 + 0.9 * cloud(p + 0.7, 5.0); o.rough = 0.55 + 0.15 * weave;
    } else if (layer == 6) { // dead skin: pores, veins, rot
      float pore = cells(p, 60.0), vein = (1.0 - smoothstep(0.0, 0.06, cells(bend(p, 5.0, 0.3), 4.0))) * smoothstep(0.42, 0.62, mid), rot = smoothstep(0.5, 0.68, cloud(p + 0.63, 5.0));
      o.high = 0.4 + 0.2 * smoothstep(0.0, 0.3, pore) + 0.25 * fine + vein * 0.12 - rot * 0.2 * fine;
      o.shade = 0.52 + 0.3 * (c - 0.5) + 0.16 * (fine - 0.5) - 0.1 * (1.0 - smoothstep(0.0, 0.2, pore));
      o.under = mix(vec3(0.17, 0.05, 0.075), vec3(0.075, 0.07, 0.035), rot); o.early = max(vein * 0.72, rot * 0.7) + 0.12 * mid; o.rough = 0.3 + 0.5 * c;
    } else if (layer == 8) { // paving stones: rows of blocks, none quite straight, with sand between them
      vec2 q = bend(p, 9.0, 0.022); float row = floor(q.y * 30.0), n = 20.0, y = fract(q.y * 30.0), x = q.x * n + hash(vec2(mod(row, 30.0), 5.0)), i = floor(x);
      float l = (hash(vec2(mod(i, n), mod(row, 30.0))) - 0.5) * 0.36, r = (hash(vec2(mod(i + 1.0, n), mod(row, 30.0))) - 0.5) * 0.36, f = fract(x);
      float one = f < l ? i - 1.0 : f > 1.0 + r ? i + 1.0 : i, side = min(abs(f - l), abs(1.0 + r - f)) / n * 30.0, gap = min(side, min(y, 1.0 - y)) + (fine - 0.5) * 0.16;
      float stone = smoothstep(0.1, 0.24, gap), tone = hash(vec2(mod(one, n), mod(row, 30.0)) + 17.0);
      o.high = 0.25 + stone * (0.5 + 0.16 * (tone - 0.5)) + 0.12 * fine; o.shade = 0.42 + 0.34 * (tone - 0.5) + 0.2 * (fine - 0.5);
      o.under = mix(vec3(0.42, 0.36, 0.27), vec3(0.6, 0.53, 0.41), fine); o.early = (1.0 - stone) * 0.95; o.rough = 0.6 - 0.15 * stone + 0.2 * (fine - 0.5);
    } else { // earth and leaves
      float clump = cells(p, 22.0), blade = cloud(p, vec2(70.0));
      o.high = 0.3 + 0.35 * blade + 0.3 * smoothstep(0.0, 0.5, clump); o.shade = 0.42 + 0.7 * (blade - 0.5) + 0.35 * (c - 0.5) + 0.12 * smoothstep(0.0, 0.4, clump);
      o.under = mix(vec3(0.06, 0.042, 0.025), vec3(0.1, 0.09, 0.04), fine); o.early = 0.1 + 0.8 * mid; o.rough = 0.55 + 0.2 * blade;
    }
    return o;
  }
`;

const RISE = [2.6, 2.2, 3.4, 1.8, 2.6, 3, 2.4, 4, 3]; // how steep the relief of each layer looks

/** Soft noise without any order: 64 by 64 random numbers and four steps from each to the next. */
function drift() {
  const n = 64, k = 4, side = n * k, at = Array.from({ length: n * n }, seeded(4711)), data = new Uint8Array(side * side), ease = (f: number) => f * f * (3 - 2 * f);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const i = Math.floor(x / k), j = Math.floor(y / k), a = ease((x % k) / k), b = ease((y % k) / k), v = (p: number, q: number) => at[((j + q) % n) * n + ((i + p) % n)];
    data[y * side + x] = 255 * ((v(0, 0) * (1 - a) + v(1, 0) * a) * (1 - b) + (v(0, 1) * (1 - a) + v(1, 1) * a) * b);
  }
  const t = new THREE.DataTexture(data, side, side, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Only the first call does anything, and very low graphics never need it. */
export function bakeSurfaces(renderer: THREE.WebGLRenderer) {
  if (shared.surfColor.value) return;
  const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const target = () => {
    const t = new THREE.WebGLArrayRenderTarget(SIZE, SIZE, LAYERS, { depthBuffer: false });
    Object.assign(t.texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy });
    return t;
  };
  const material = new THREE.ShaderMaterial({
    uniforms: { layer: { value: 0 }, relief: { value: false }, rise: { value: 1 } }, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      varying vec2 vUv; uniform int layer; uniform bool relief; uniform float rise;
      ${NOISE}${LOOKS}
      void main() {
        Look o = look(layer, vUv);
        if (!relief) { gl_FragColor = vec4(sqrt(clamp(o.under, 0.0, 1.0)), clamp(o.early, 0.0, 1.0)); return; }
        float e = 1.0 / ${SIZE}.0;
        vec2 slope = vec2(look(layer, vUv + vec2(e, 0.0)).high - o.high, look(layer, vUv + vec2(0.0, e)).high - o.high) * rise * 2.0;
        gl_FragColor = vec4(clamp(slope, -1.0, 1.0) * 0.5 + 0.5, clamp(o.rough, 0.0, 1.0), clamp(o.shade, 0.0, 1.0));
      }`,
  });
  const quad = new FullScreenQuad(material), color = target(), relief = target(), { uniforms: u } = material;
  for (const t of [color, relief]) for (let i = 0; i < LAYERS; i++) {
    u.layer.value = i;
    u.relief.value = t === relief;
    u.rise.value = RISE[i];
    renderer.setRenderTarget(t, i);
    quad.render(renderer);
  }
  renderer.setRenderTarget(null);
  quad.dispose();
  material.dispose();
  shared.surfColor.value = color.texture;
  shared.surfRelief.value = relief.texture;
  shared.surfDrift.value = drift();
}
