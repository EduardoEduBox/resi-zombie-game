import * as THREE from 'three';
import { seeded } from './sim/util.ts';
import { shared } from './surfaces.ts';

// The textures of src/surfaces.ts, drawn once by the graphics card while the game loads: nothing to download. Each of the
// layers starts over without a seam. The highest graphics have a set of their own, twice as fine and closer to the real
// thing: looking up a finer texture takes no longer, so it costs memory, but no frames. One texture has the colour of what shows through where a surface is worn
// (as its square root, for finer dark tones) and how early it wears. The other has relief, roughness and shade.

const LAYERS = 10;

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
  /** Things strewn about, n from side to side, the upper ones over the lower: how high, which one, and where on it, from -1 to 1. Long and pointed like leaves, or round like pebbles. */
  vec4 strewn(vec2 p, float n, float size, float slim, float seed) {
    p *= n; vec2 i = floor(p), f = fract(p); vec4 top = vec4(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y), c = mod(i + g, n) + seed; float id = hash(c + 5.3), turn = hash(c + 51.7) * 6.2832;
      vec2 q = f - g - vec2(hash(c + 3.7), hash(c + 91.3)); q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * q / (size * (0.65 + 0.5 * hash(c + 23.1)));
      float wide = slim < 1.0 ? slim * (1.0 - q.x * q.x) : sqrt(max(1.0 - q.x * q.x, 0.0)) * (0.7 + 0.3 * id);
      if (abs(q.x) < 1.0 && abs(q.y) < wide && id + 0.05 > top.x) top = vec4(id + 0.05, id, q.x, q.y / wide);
    }
    return top;
  }
  vec2 bend(vec2 p, float n, float k) { return p + (vec2(cloud(p, n), cloud(p + 0.37, n)) - 0.5) * k; }
`;

/** What all of these begin with. */
const START = /* glsl */`float c = cloud(p, 4.0), fine = cloud(p, 32.0), grain = soft(p, vec2(256.0)), mid = cloud(p + 0.5, 9.0);`;
const RICH_START = /* glsl */`float c = cloud(p, 4.0), mid = cloud(p + 0.5, 9.0), fine = cloud(p, 48.0), grit = hash(floor(p * 1024.0) + 7.0), grain = soft(p, vec2(360.0)) * 0.6 + soft(p + 0.3, vec2(190.0)) * 0.4;`;
/** What each layer looks like: colour underneath, how early it shows, height, roughness, shade. Each becomes a shader of its own, as one for all of them took the graphics card half a minute to build. */
const LOOKS: Record<number, string> = {
  0: /* glsl */`// cracked concrete
    float crack = 1.0 - smoothstep(0.0, 0.035, cells(bend(p, 6.0, 0.16), 4.0)), where = smoothstep(0.42, 0.56, c);
    float hair = (1.0 - smoothstep(0.0, 0.05, cells(bend(p, 8.0, 0.1), 11.0))) * smoothstep(0.5, 0.62, mid);
    float pit = smoothstep(0.78, 0.86, soft(p, vec2(70.0)));
    crack = max(crack * where, hair * 0.7);
    o.high = 0.5 + 0.22 * fine + 0.06 * grain - crack * 0.5 - pit * 0.3;
    o.shade = 0.52 + 0.4 * (c - 0.5) + 0.35 * (fine - 0.5) - crack * 0.42 - pit * 0.18;
    o.under = mix(vec3(0.075, 0.07, 0.06), vec3(0.2, 0.17, 0.13), fine); o.early = 0.1 + 0.62 * mid + crack * 0.35; o.rough = 0.45 + 0.3 * fine;`,
  1: /* glsl */`// plaster that peels, with mould
    vec2 q = bend(p, 10.0, 0.05); float loose = cloud(q, 5.0), off = smoothstep(0.615, 0.63, loose), lip = smoothstep(0.59, 0.62, loose) * (1.0 - off);
    float mould = smoothstep(0.5, 0.74, cloud(p + 0.21, 7.0)) * smoothstep(0.36, 0.6, cloud(p, 40.0));
    float run = cloud(p, vec2(40.0, 3.0));
    o.high = 0.6 + 0.08 * fine + lip * 0.12 - off * (0.34 - 0.2 * fine);
    o.shade = 0.55 + 0.22 * (c - 0.5) + 0.12 * (grain - 0.5) + 0.26 * (run - 0.5) + lip * 0.12 - off * 0.05;
    o.under = mix(vec3(0.27, 0.23, 0.185) * (0.7 + 0.6 * fine), vec3(0.035, 0.045, 0.024), max(mould * (1.0 - off), off * mould * 0.7));
    o.early = max(off * 0.95, mould * 0.9); o.rough = 0.5 + 0.25 * off + 0.1 * grain;`,
  2: /* glsl */`// asphalt: stones in tar, cracks, darker repairs
    float stone = cells(p, 90.0), tar = smoothstep(0.5, 0.62, cloud(p + 0.13, 3.0));
    float crack = (1.0 - smoothstep(0.0, 0.05, cells(bend(p, 7.0, 0.14), 5.0))) * smoothstep(0.45, 0.6, mid);
    o.high = 0.4 + 0.4 * smoothstep(0.0, 0.35, stone) * (1.0 - tar * 0.5) - crack * 0.5;
    o.shade = 0.44 + 0.3 * (c - 0.5) + 0.3 * (soft(p, vec2(128.0)) - 0.5) - tar * 0.12 - crack * 0.35;
    o.under = vec3(0.035, 0.034, 0.036) * (0.7 + fine); o.early = 0.1 + 0.42 * tar + 0.36 * fine + crack * 0.4; o.rough = 0.62 - tar * 0.25 + 0.2 * (fine - 0.5);`,
  3: /* glsl */`// metal with rust
    float eaten = cloud(bend(p, 14.0, 0.06), 6.0), rust = smoothstep(0.52, 0.6, eaten), run = cloud(p, vec2(60.0, 4.0));
    float scratch = smoothstep(0.86, 0.9, soft(p + vec2(p.y * 0.0, 0.0), vec2(8.0, 220.0))) * smoothstep(0.5, 0.7, mid);
    o.high = 0.55 + rust * (0.25 * fine - 0.02) + 0.04 * fine - scratch * 0.12;
    o.shade = 0.56 + 0.3 * (c - 0.5) + 0.2 * (run - 0.5) + scratch * 0.2;
    o.under = mix(vec3(0.16, 0.055, 0.02), vec3(0.42, 0.17, 0.055), fine * 1.1) * (0.6 + 0.8 * grain * 0.5 + 0.3 * run); o.early = rust * 0.82 + 0.12 * eaten + 0.12 * run; o.rough = 0.4 + 0.35 * fine - scratch * 0.15;`,
  4: /* glsl */`// rotten wood, the grain upwards
    vec2 q = bend(p, 3.0, 0.05); float line = cloud(q, vec2(48.0, 3.0)), split = smoothstep(0.66, 0.72, cloud(q, vec2(24.0, 2.0)));
    float rot = smoothstep(0.52, 0.68, cloud(p + 0.4, 5.0));
    o.high = 0.55 + 0.3 * (line - 0.5) - split * 0.5 - rot * 0.25 * fine;
    o.shade = 0.5 + 0.7 * (line - 0.5) - split * 0.35 - rot * 0.1;
    o.under = mix(vec3(0.05, 0.034, 0.022), vec3(0.09, 0.09, 0.05), fine); o.early = rot * 0.75 + 0.2 * mid; o.rough = 0.55 + 0.2 * line;`,
  5: /* glsl */`// dirty cloth
    vec2 w = p * 96.0 * 6.28318; float weave = 0.5 + 0.25 * (sin(w.x) * sign(sin(w.y * 0.5)) + sin(w.y) * sign(sin(w.x * 0.5)));
    float fold = cloud(bend(p, 3.0, 0.2), vec2(6.0, 3.0));
    o.high = 0.35 + 0.6 * fold + 0.05 * weave; o.shade = 0.5 + 0.5 * (fold - 0.5) + 0.1 * (weave - 0.5) + 0.2 * (c - 0.5);
    o.under = mix(vec3(0.06, 0.042, 0.026), vec3(0.13, 0.1, 0.066), fine); o.early = 0.08 + 0.9 * cloud(p + 0.7, 5.0); o.rough = 0.55 + 0.15 * weave;`,
  6: /* glsl */`// dead skin: pores, veins, rot
    float pore = cells(p, 60.0), vein = (1.0 - smoothstep(0.0, 0.06, cells(bend(p, 5.0, 0.3), 4.0))) * smoothstep(0.42, 0.62, mid), rot = smoothstep(0.5, 0.68, cloud(p + 0.63, 5.0));
    o.high = 0.4 + 0.2 * smoothstep(0.0, 0.3, pore) + 0.25 * fine + vein * 0.12 - rot * 0.2 * fine;
    o.shade = 0.52 + 0.3 * (c - 0.5) + 0.16 * (fine - 0.5) - 0.1 * (1.0 - smoothstep(0.0, 0.2, pore));
    o.under = mix(vec3(0.17, 0.05, 0.075), vec3(0.075, 0.07, 0.035), rot); o.early = max(vein * 0.72, rot * 0.7) + 0.12 * mid; o.rough = 0.3 + 0.5 * c;`,
  8: /* glsl */`// paving stones: rows of blocks, none quite straight, with sand between them
    vec2 q = bend(p, 9.0, 0.022); float row = floor(q.y * 30.0), n = 20.0, y = fract(q.y * 30.0), x = q.x * n + hash(vec2(mod(row, 30.0), 5.0)), i = floor(x);
    float l = (hash(vec2(mod(i, n), mod(row, 30.0))) - 0.5) * 0.36, r = (hash(vec2(mod(i + 1.0, n), mod(row, 30.0))) - 0.5) * 0.36, f = fract(x);
    float one = f < l ? i - 1.0 : f > 1.0 + r ? i + 1.0 : i, side = min(abs(f - l), abs(1.0 + r - f)) / n * 30.0, gap = min(side, min(y, 1.0 - y)) + (fine - 0.5) * 0.16;
    float stone = smoothstep(0.1, 0.24, gap), tone = hash(vec2(mod(one, n), mod(row, 30.0)) + 17.0);
    o.high = 0.25 + stone * (0.5 + 0.16 * (tone - 0.5)) + 0.12 * fine; o.shade = 0.42 + 0.34 * (tone - 0.5) + 0.2 * (fine - 0.5);
    o.under = mix(vec3(0.42, 0.36, 0.27), vec3(0.6, 0.53, 0.41), fine); o.early = (1.0 - stone) * 0.95; o.rough = 0.6 - 0.15 * stone + 0.2 * (fine - 0.5);`,
  7: /* glsl */`// earth and leaves
    float clump = cells(p, 22.0), blade = cloud(p, vec2(70.0));
    o.high = 0.3 + 0.35 * blade + 0.3 * smoothstep(0.0, 0.5, clump); o.shade = 0.42 + 0.7 * (blade - 0.5) + 0.35 * (c - 0.5) + 0.12 * smoothstep(0.0, 0.4, clump);
    o.under = mix(vec3(0.06, 0.042, 0.025), vec3(0.1, 0.09, 0.04), fine); o.early = 0.1 + 0.8 * mid; o.rough = 0.55 + 0.2 * blade;`,
};
LOOKS[9] = LOOKS[7]; // only the highest graphics tell leaves from earth
/** What walls, ground and plants look like on the highest graphics. */
const RICH: Record<number, string> = {
  0: /* glsl */`// concrete: sand and small stones in it, holes from bubbles, thin cracks
    float crack = (1.0 - smoothstep(0.0, 0.016, cells(bend(p, 9.0, 0.12) + (fine - 0.5) * 0.012, 4.0))) * smoothstep(0.46, 0.58, c);
    vec4 hole = strewn(p, 46.0, 0.16, 2.0, 11.0), stone = strewn(p, 90.0, 0.42, 2.0, 40.0);
    float pit = hole.x > 0.75 ? 1.0 - dot(hole.zw, hole.zw) * 0.6 : 0.0, bare = smoothstep(0.52, 0.66, mid);
    o.high = 0.5 + 0.1 * (grain - 0.5) + 0.16 * (fine - 0.5) - crack * 0.4 - max(pit, 0.0) * 0.35 + bare * stone.x * 0.09;
    o.shade = 0.55 + 0.5 * (c - 0.5) + 0.3 * (fine - 0.5) + 0.22 * (grain - 0.5) + 0.08 * (grit - 0.5) - crack * 0.4 - max(pit, 0.0) * 0.25 + bare * (stone.x > 0.0 ? 0.24 * (stone.y - 0.4) : -0.05);
    o.under = mix(vec3(0.085, 0.08, 0.07), vec3(0.23, 0.2, 0.16), fine); o.early = 0.06 + 0.62 * mid + crack * 0.3; o.rough = 0.6 + 0.3 * (grain - 0.5);`,
  1: /* glsl */`// render, rolled on in thick paint, that chips off down to the mortar, and where water runs down
    vec2 q = p + (vec2(fine, cloud(p + 0.37, 48.0)) - 0.5) * 0.03; float loose = cloud(q, 6.0) * 0.8 + cloud(q + 0.6, 30.0) * 0.2;
    float off = smoothstep(0.622, 0.627, loose), lip = smoothstep(0.606, 0.62, loose) * (1.0 - off);
    float hair = (1.0 - smoothstep(0.0, 0.012, cells(bend(p, 7.0, 0.2) + (fine - 0.5) * 0.02, 3.0))) * smoothstep(0.47, 0.6, cloud(p + 0.71, 4.0)) * (1.0 - off);
    float bump = smoothstep(0.0, 0.7, cells(p, 170.0)) * 0.5 + fine * 0.5, run = cloud(p, vec2(56.0, 2.0)), mould = smoothstep(0.56, 0.76, cloud(p + 0.21, 7.0)) * smoothstep(0.42, 0.62, cloud(p, 60.0));
    o.high = 0.62 + (1.0 - off) * 0.1 * (bump - 0.5) + lip * 0.035 - off * (0.16 - 0.12 * grain - 0.1 * fine) - hair * 0.2;
    o.shade = 0.6 + 0.3 * (c - 0.5) + (1.0 - off) * 0.2 * (bump - 0.5) + 0.3 * (run - 0.5) + 0.07 * (grit - 0.5) + lip * 0.06 - hair * 0.3 - off * 0.12 * smoothstep(0.65, 0.625, loose);
    o.under = mix(mix(vec3(0.3, 0.265, 0.215), vec3(0.47, 0.43, 0.37), grain * 0.6 + fine * 0.4) * (0.85 + 0.3 * grit), vec3(0.05, 0.055, 0.035), mould * (1.0 - off * 0.6));
    o.early = max(off * 0.95, mould * 0.8); o.rough = 0.55 + 0.25 * off + 0.12 * (bump - 0.5);`,
  2: /* glsl */`// asphalt: stones of all sizes in tar
    vec4 big = strewn(p, 110.0, 0.55, 2.0, 3.0), small = strewn(p, 230.0, 0.6, 2.0, 60.0); float tar = smoothstep(0.52, 0.64, cloud(p + 0.13, 3.0));
    float crack = (1.0 - smoothstep(0.0, 0.03, cells(bend(p, 9.0, 0.12) + (fine - 0.5) * 0.015, 5.0))) * smoothstep(0.45, 0.6, mid), stone = big.x > 0.35 ? big.y : small.y * 0.7;
    o.high = 0.35 + 0.4 * (1.0 - tar * 0.6) * max(big.x > 0.35 ? 1.0 - dot(big.zw, big.zw) * 0.5 : 0.0, small.x * 0.6) - crack * 0.4;
    o.shade = 0.4 + 0.3 * (c - 0.5) + 0.5 * (stone - 0.4) * (1.0 - tar * 0.6) + 0.1 * (grit - 0.5) - tar * 0.1 - crack * 0.35;
    o.under = vec3(0.035, 0.034, 0.036) * (0.7 + fine); o.early = 0.1 + 0.42 * tar + 0.36 * fine + crack * 0.4; o.rough = 0.62 - tar * 0.25 + 0.2 * (fine - 0.5);`,
  4: /* glsl */`// bark and old boards: long ridges with splits between them
    vec2 q = bend(p, 3.0, 0.03); float line = cloud(q, vec2(110.0, 5.0)), across = cloud(q + 0.4, vec2(20.0, 26.0));
    float split = smoothstep(0.62, 0.7, cloud(q, vec2(36.0, 2.0))), rot = smoothstep(0.55, 0.7, cloud(p + 0.4, 5.0));
    o.high = 0.4 + 0.3 * (line - 0.5) + 0.24 * across - split * 0.4 + 0.05 * grain; o.shade = 0.52 + 0.85 * (line - 0.5) + 0.35 * (across - 0.5) - split * 0.36 + 0.1 * (grit - 0.5);
    o.under = mix(vec3(0.06, 0.042, 0.028), vec3(0.1, 0.105, 0.06), fine); o.early = rot * 0.7 + 0.2 * mid; o.rough = 0.6 + 0.2 * line;`,
  8: /* glsl */`// paving stones: hewn by hand, rounded off by cars, with sand, grit and some moss between them
    vec2 q = bend(p, 9.0, 0.022); float row = floor(q.y * 30.0), n = 20.0, y = fract(q.y * 30.0), x = q.x * n + hash(vec2(mod(row, 30.0), 5.0)), i = floor(x);
    float l = (hash(vec2(mod(i, n), mod(row, 30.0))) - 0.5) * 0.36, r = (hash(vec2(mod(i + 1.0, n), mod(row, 30.0))) - 0.5) * 0.36, f = fract(x);
    float one = f < l ? i - 1.0 : f > 1.0 + r ? i + 1.0 : i, side = min(abs(f - l), abs(1.0 + r - f)) / n * 30.0, up = min(y, 1.0 - y), k = 0.32, h = max(k - abs(side - up), 0.0) / k;
    float gap = min(side, up) - h * h * k * 0.25 + (fine - 0.5) * 0.14 + (grain - 0.5) * 0.05, id = hash(vec2(mod(one, n), mod(row, 30.0)) + 17.0), other = hash(vec2(mod(one, n), mod(row, 30.0)) + 63.0);
    float stone = smoothstep(0.075, 0.13, gap), dome = smoothstep(0.06, 0.42, gap), chip = smoothstep(0.6, 0.72, cloud(p + id, 26.0)), moss = smoothstep(0.55, 0.68, cloud(p + 0.3, 5.0)); vec4 bit = strewn(p, 170.0, 0.5, 2.0, 9.0);
    o.high = mix(0.2 + 0.06 * bit.x + 0.05 * grain, 0.3 + 0.3 * dome + 0.12 * (id - 0.5) + 0.09 * (fine - 0.5) + 0.06 * (grain - 0.5) - 0.07 * chip, stone);
    o.shade = 0.36 + 0.24 * dome + 0.42 * (id - 0.5) + 0.26 * (fine - 0.5) + 0.2 * (grain - 0.5) + 0.12 * (grit - 0.5) - 0.1 * chip;
    o.under = mix(mix(vec3(0.3, 0.25, 0.18), vec3(0.52, 0.45, 0.34), fine * 0.5 + 0.5 * bit.y) * (0.75 + 0.4 * grit), vec3(0.09, 0.12, 0.045) * (0.7 + 0.6 * grain), moss * 0.85) * (0.72 + 0.28 * smoothstep(0.1, 0.0, gap));
    o.early = (1.0 - stone) * 0.95; o.rough = 0.62 - 0.16 * stone * other + 0.2 * (fine - 0.5);`,
  9: /* glsl */`// leaves over leaves, each with its own tone and a vein down the middle
    vec4 a = strewn(p, 11.0, 0.98, 0.42, 3.0), b = strewn(p + 0.13, 15.0, 1.0, 0.44, 30.0); bool top = a.x > 0.36; vec4 e = top ? a : b;
    float vein = 1.0 - smoothstep(0.0, 0.12, abs(e.w)), rib = 0.5 + 0.5 * sin((e.z * 9.0 - abs(e.w) * 4.0) * 3.14159), on = step(0.01, e.x), fold = 1.0 - abs(e.w);
    o.high = on * ((top ? 0.5 : 0.18) + 0.2 * e.x + 0.16 * fold - 0.05 * vein) + 0.015 * rib;
    o.shade = on * ((top ? 0.62 : 0.26) + 0.6 * (e.y - 0.55) + 0.12 * (0.5 - abs(e.z)) + 0.14 * vein + 0.05 * (rib - 0.5) + 0.1 * (fine - 0.5));
    o.under = mix(vec3(0.02, 0.028, 0.012), vec3(0.2, 0.17, 0.05), on * step(0.9, e.y)); o.early = on > 0.5 ? step(0.9, e.y) * 0.8 : 0.9; o.rough = 0.62 - 0.2 * on * e.y;`,
  7: /* glsl */`// sandy earth: grains, pebbles, bits of dry leaves and soft hollows where people walked
    vec4 stone = strewn(p, 30.0, 0.24, 2.0, 5.0), bit = strewn(p, 110.0, 0.42, 2.0, 70.0), leaf = strewn(p + 0.4, 13.0, 0.34, 0.4, 20.0); bool pebble = stone.x > 0.5 + 0.4 * smoothstep(0.62, 0.4, cloud(p + 0.17, 5.0)), litter = !pebble && leaf.x > 0.76;
    float ball = pebble ? sqrt(max(1.0 - dot(stone.zw, stone.zw) * 0.8, 0.0)) : 0.0, tiny = bit.x > 0.6 ? 1.0 - 0.5 * dot(bit.zw, bit.zw) : 0.0, dent = cloud(bend(p, 5.0, 0.1), 7.0), damp = smoothstep(0.5, 0.68, cloud(p + 0.81, 4.0));
    o.high = 0.3 + 0.3 * dent + 0.1 * (grain - 0.5) + 0.1 * (fine - 0.5) + 0.06 * tiny + ball * 0.24 + (litter ? 0.07 + 0.03 * (1.0 - abs(leaf.w)) : 0.0);
    o.shade = 0.5 + 0.4 * (dent - 0.5) + 0.42 * (grain - 0.5) + 0.3 * (grit - 0.5) + 0.6 * (fine - 0.5) + (pebble ? 1.3 * (hash(vec2(stone.y, 4.0)) - 0.5) + 0.25 * (ball - 0.6) : 0.0) + (bit.x > 0.5 ? 0.9 * (hash(vec2(bit.y, 9.0)) - 0.5) : 0.0) - (litter ? 0.2 : 0.0) - damp * 0.14;
    o.under = litter ? mix(vec3(0.16, 0.08, 0.035), vec3(0.27, 0.16, 0.06), leaf.y) : mix(vec3(0.075, 0.055, 0.035), vec3(0.14, 0.11, 0.07), fine); o.early = litter ? 0.86 : 0.1 + 0.55 * mid + 0.15 * damp; o.rough = 0.6 + 0.2 * grain - 0.12 * damp;`,
};
const RISE = [2.6, 2.2, 3.4, 1.8, 2.6, 3, 2.4, 4, 3, 4], RICHER = [3.2, 4.4, 3.4, 1.8, 3.4, 3, 2.4, 4.2, 5, 5]; // how steep the relief of each layer looks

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

const VERTEX = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** One layer: first what shows through and how early, then height (in two bytes), roughness and shade. */
const layerShader = (size: number, layer: number, rich: boolean) => /* glsl */`
  uniform bool second;
  ${NOISE}
  void main() {
    vec2 p = gl_FragCoord.xy / ${size}.0; struct Look { vec3 under; float early; float high; float rough; float shade; } o;
    ${rich && RICH[layer] ? RICH_START : START}
    ${(rich && RICH[layer]) || LOOKS[layer]}
    float high = clamp(o.high * 0.5 + 0.1, 0.0, 0.999) * 255.0;
    gl_FragColor = second ? vec4(floor(high) / 255.0, fract(high), clamp(o.rough, 0.0, 1.0), clamp(o.shade, 0.0, 1.0)) : vec4(sqrt(clamp(o.under, 0.0, 1.0)), clamp(o.early, 0.0, 1.0));
  }`;
/** Which way a layer slopes, from its heights. */
const slopeShader = (size: number) => /* glsl */`
  uniform sampler2D heights; uniform float rise;
  float high(ivec2 p) { vec2 v = texelFetch(heights, p % ${size}, 0).rg; return (v.x * 255.0 + v.y) / 127.5; }
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy); float here = high(p);
    gl_FragColor = vec4(clamp(vec2(high(p + ivec2(1, 0)) - here, high(p + ivec2(0, 1)) - here) * rise * 2.0, -1.0, 1.0) * 0.5 + 0.5, texelFetch(heights, p, 0).ba);
  }`;

type Pair = [color: THREE.WebGLArrayRenderTarget, relief: THREE.WebGLArrayRenderTarget];
async function bake(renderer: THREE.WebGLRenderer, rich: boolean): Promise<Pair> {
  const size = rich ? 1024 : 512, anisotropy = Math.min(rich ? 8 : 4, renderer.capabilities.getMaxAnisotropy());
  const scene = new THREE.Scene(), camera = new THREE.Camera(), whole = new THREE.BufferGeometry(), heights = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  whole.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const add = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => {
    const m = new THREE.Mesh(whole, new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false }));
    m.frustumCulled = false;
    scene.add(m);
    return m;
  };
  const second = { value: false }, rise = { value: 1 }, layers = Array.from({ length: LAYERS }, (_, i) => add(layerShader(size, i, rich), { second })), slope = add(slopeShader(size), { heights: { value: heights.texture }, rise });
  renderer.setRenderTarget(heights);
  const built = renderer.compileAsync(scene, camera); // all at the same time, while the page goes on
  renderer.setRenderTarget(null);
  await built;
  const pair = [0, 1].map(() => {
    const t = new THREE.WebGLArrayRenderTarget(size, size, LAYERS, { depthBuffer: false });
    Object.assign(t.texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, anisotropy });
    return t;
  }) as Pair;
  const draw = (one: THREE.Mesh, to: THREE.WebGLRenderTarget, layer = 0) => { for (const m of scene.children) m.visible = m === one; renderer.setRenderTarget(to, layer); renderer.render(scene, camera); };
  layers.forEach((m, i) => {
    if (i === LAYERS - 1) for (const t of pair) t.texture.generateMipmaps = true; // which takes all layers at once
    second.value = false; draw(m, pair[0], i);
    second.value = true; draw(m, heights);
    rise.value = (rich ? RICHER : RISE)[i]; draw(slope, pair[1], i);
  });
  renderer.setRenderTarget(null);
  for (const m of [...layers, slope]) (m.material as THREE.Material).dispose();
  whole.dispose(); heights.dispose();
  return pair;
}

const baked = new Map<boolean, Promise<Pair>>();
let wanted = false;
/** Makes the textures for these graphics, unless they are there already. Very low graphics never need any. */
export async function bakeSurfaces(renderer: THREE.WebGLRenderer, rich = false) {
  wanted = rich;
  let job = baked.get(rich);
  if (!job) baked.set(rich, (job = bake(renderer, rich)));
  const [color, relief] = await job;
  if (wanted !== rich) return; // chosen again meanwhile
  shared.surfColor.value = color.texture;
  shared.surfRelief.value = relief.texture;
  shared.surfSize.value = color.width;
  shared.surfDrift.value ??= drift();
  const other = baked.get(!rich); // graphics are seldom changed, and two sets would take memory for nothing
  baked.delete(!rich);
  for (const t of (await other) ?? []) t.dispose();
}
