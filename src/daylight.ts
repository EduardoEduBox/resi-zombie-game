import * as THREE from 'three';
import type { DayMoment, DayPart } from './sim/daytime.ts';
import { look, shared } from './surfaces.ts';
import { clamp, lerp, type Point } from './sim/util.ts';

/** How a time of day looks. A light is a colour and a strength; the hemisphere has one colour from above and one from below. */
interface Look {
  /** From straight up over the horizon to straight down, at the heights in SKY. The fog takes the fourth, just below the horizon. */
  sky: [string, string, string, string, string];
  fog: number;
  hemi: [string, string, number];
  /** The sun or the moon, whichever is up. */
  light: [string, number];
  stars: number;
  /** The flashlight, which is hard to see in the sun. */
  torch: number;
  /** How much of the condo shows on the minimap, from 0 to 1. Its dots stay bright. */
  map: number;
}

const DAY: Look = { sky: ['#3d7cc0', '#79aede', '#c3dbea', '#b6cddb', '#8c9fa9'], fog: 0.006, hemi: ['#cfe2f7', '#9a8b74', 2], light: ['#fff0d4', 3.2], stars: 0, torch: 1, map: 0.62 };
const SUNSET: Look = { sky: ['#2c3c6b', '#8a6a86', '#f0955a', '#c98263', '#5c4a55'], fog: 0.009, hemi: ['#c99aa0', '#6e5a50', 1.7], light: ['#ff9a52', 3], stars: 0, torch: 3, map: 0.5 };
/** Between sun and moon, when neither shines: the light changes places without anyone seeing it. */
const DUSK: Look = { sky: ['#121a35', '#333a60', '#8a6478', '#57506b', '#2c2e44'], fog: 0.011, hemi: ['#8288b5', '#6a5f5a', 1.9], light: ['#000000', 0], stars: 0.35, torch: 5, map: 0.36 };
const NIGHT: Look = { sky: ['#020306', '#05080e', '#0f131b', '#0c0f16', '#080a0f'], fog: 0.0125, hemi: ['#5f7fc4', '#454c60', 0.95], light: ['#b4c4e6', 0], stars: 1, torch: 5, map: 0.18 };
const DAWN: Look = { sky: ['#3a5688', '#9a92b4', '#f3b79a', '#cfa39a', '#6d6670'], fog: 0.0115, hemi: ['#b9a9c4', '#75655c', 1.8], light: ['#ffbd8a', 2.6], stars: 0, torch: 3, map: 0.5 };

const SET = 0.7, RISE = 0.3; // when the sun goes in the sunset, and comes in the dawn
/** The colour rain turns the sky into: dark slate, under clouds that hide the sun. */
const OVERCAST = new THREE.Color().setStyle('#2c323b', THREE.LinearSRGBColorSpace);
/** The weather over the condo. `rain` from 0 to 1, `flash` is the lightning lighting the sky now, and `clock` moves the clouds. */
/** clouds: how far they have moved in, which is before the rain; the light goes by them. */
export interface Storm { rain: number; clouds: number; flash: number; clock: number }
export const CALM: Storm = { rain: 0, clouds: 0, flash: 0, clock: 0 };
/** What each part of the day passes through, and when, from 0 to 1. Each has to begin as the one before it ends. */
const LOOKS: Record<DayPart, [number, Look][]> = {
  day: [[0, DAY], [1, DAY]],
  sunset: [[0, DAY], [0.4, SUNSET], [SET, DUSK], [1, NIGHT]],
  night: [[0, NIGHT], [1, NIGHT]],
  dawn: [[0, NIGHT], [RISE, DUSK], [0.6, DAWN], [1, DAY]],
};

const MOON = new THREE.Vector3(-34, 62, 26).normalize();
const UP = new THREE.Vector3(0, 1, 0), _side = new THREE.Vector3(), _tall = new THREE.Vector3(), _way = new THREE.Vector3();
const FAR = 75, WIDE = 42; // metres from the player to the light, for its shadows, and how far those reach to each side
const SKY = [0, 0.34, 0.49, 0.52, 1]; // 0 is straight up, 0.5 the horizon

/** Colours times their strength, so that a light that fades in does not bring the colour of the last one. */
const lit = (color: string, strength: number) => new THREE.Color(color).multiplyScalar(strength);
const prepare = (l: Look) => ({
  sky: l.sky.map((c) => new THREE.Color().setStyle(c, THREE.LinearSRGBColorSpace)), // kept as written: the sky is blended and drawn in screen colours
  above: lit(l.hemi[0], l.hemi[2]), below: lit(l.hemi[1], l.hemi[2]), light: lit(...l.light), fog: l.fog, stars: l.stars, torch: l.torch, map: l.map,
});
const ready = new Map([DAY, SUNSET, DUSK, NIGHT, DAWN].map((l) => [l, prepare(l)]));
/** The night of the plain look, whose picture is not made brighter afterwards. */
const PLAIN_NIGHT = prepare({ ...NIGHT, hemi: ['#7387b0', '#6e6254', 0.35] });
const readyFor = (l: Look) => (look.plain && l === NIGHT ? PLAIN_NIGHT : ready.get(l)!);

/** Which way the sun is: low at both ends of its way, high at noon. */
function sunAt(part: DayPart, share: number, out: THREE.Vector3) {
  const way = part === 'day' ? lerp(0.15, 0.85, share) : part === 'dawn' ? 0.15 * clamp((share - RISE) / (1 - RISE), 0, 1) : lerp(0.85, 1, clamp(share / SET, 0, 1));
  return out.set(Math.cos(way * Math.PI) * 0.9, 0.06 + Math.sin(way * Math.PI) * 1.05, 0.45).normalize();
}

function starMap() {
  const w = 2048, h = 1024, data = new Uint8Array(w * h);
  for (let i = 0; i < 420; i++) data[Math.floor(h * (0.55 + Math.random() * 0.36)) * w + Math.floor(Math.random() * w)] = 60 + Math.random() * 195;
  const tex = new THREE.DataTexture(data, w, h, THREE.RedFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Sky, fog, sun and moon over the condo, for every time of day: only light and air, no added scenery. Rain is clouds and dark sky. */
export class Daylight {
  /** Sun and moon take turns: a second light with shadows would cost too much. */
  light = new THREE.DirectionalLight('#fff', 1);
  hemi = new THREE.HemisphereLight('#fff', '#fff', 1);
  fog = new THREE.FogExp2('#fff', 0.01);
  /** How strong the flashlight looks at this time of day. */
  torch = 0;
  /** How bright the minimap is at this time of day. */
  map = 0;
  /** How dark the time of day is, from 0 to 1, whatever the weather: clouds and fog hide the stars, but no lamp goes by that. */
  dark = 0;
  /** How bright it is outside. */
  bright = new THREE.Color();
  #frame = 0;
  #rest = 3; // frames between two looks at the shadows
  uniforms = {
    sky: { value: SKY.map(() => new THREE.Color()) }, at: { value: SKY },
    body: { value: new THREE.Vector3() }, glow: { value: new THREE.Color() }, // the sun or the moon
    stars: { value: 0 }, starMap: { value: starMap() },
    cover: { value: 0 }, flash: { value: 0 }, drift: { value: 0 }, octaves: { value: 2 }, // clouds, lightning and how finely the clouds are drawn
    plain: { value: false }, // whether it goes straight to the screen, in screen colours
  };

  constructor(scene: THREE.Scene) {
    const { light } = this, c = light.shadow.camera;
    light.shadow.mapSize.set(2048, 2048);
    c.left = c.bottom = -WIDE; c.right = c.top = WIDE; c.near = 1; c.far = 150;
    light.shadow.bias = -0.0012;
    light.shadow.normalBias = 0.14;
    const sky = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial({
      uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww; // behind everything
        }`,
      fragmentShader: /* glsl */`
        #include <common>
        uniform vec3 sky[5], body, glow;
        uniform float at[5], stars, cover, flash, drift, octaves;
        uniform sampler2D starMap;
        uniform bool plain;
        varying vec3 vDir;
        float cloudHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float cloudNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(cloudHash(i), cloudHash(i + vec2(1.0, 0.0)), f.x), mix(cloudHash(i + vec2(0.0, 1.0)), cloudHash(i + 1.0), f.x), f.y);
        }
        void main() {
          vec3 d = normalize(vDir);
          float up = asin(clamp(d.y, -1.0, 1.0)) / PI + 0.5;
          vec3 c = sky[0];
          for (int i = 1; i < 5; i++) c = mix(c, sky[i], clamp((1.0 - up - at[i - 1]) / (at[i] - at[i - 1]), 0.0, 1.0));
          c = mix(c, vec3(0.86, 0.9, 1.0), texture2D(starMap, vec2(atan(d.z, d.x) / PI2 + 0.5, up)).r * stars);
          if (cover > 0.0 && d.y > 0.0) { // the clouds of rain: fewer octaves where the picture has to be quick
            vec2 q = d.xz / (d.y + 0.1) * 1.3 + drift * vec2(0.012, 0.004);
            float n = 0.0, amp = 0.5, here = cloudNoise(q * 0.7 + 31.0);
            for (int i = 0; i < 5; i++) { if (float(i) >= octaves) break; n += amp * cloudNoise(q); q = q * 2.03 + 17.0; amp *= 0.5; }
            // They come from where the wind does, with a ragged edge, and each begins as pale haze that thickens and darkens.
            float far = 0.5 - 0.5 * dot(normalize(d.xz + 1e-5), vec2(0.95, 0.31)) * (1.0 - 0.6 * d.y);
            float come = clamp(cover * 2.5 - far * 0.9 - here * 0.6, 0.0, 1.0);
            float thick = mix(0.3, 0.38, come);
            float k = smoothstep(thick, thick + mix(0.6, 0.2, come), n) * smoothstep(0.02, 0.2, d.y) * smoothstep(0.0, 0.8, come);
            vec3 cloud = mix(vec3(0.07, 0.075, 0.085), vec3(0.34, 0.36, 0.4), smoothstep(thick + 0.05, thick + 0.35, n));
            cloud = mix(c * 0.8 + 0.06, cloud, smoothstep(0.1, 1.0, come));
            c = mix(c, cloud + vec3(0.8, 0.85, 1.0) * flash, k * 0.95);
          }
          c += vec3(0.5, 0.56, 0.7) * flash * smoothstep(0.0, 0.6, d.y); // the whole sky lights up for a moment
          float s = max(dot(d, body), 0.0);
          c += glow * (pow(s, 10.0) * 0.05 + pow(s, 250.0) * 0.12 + smoothstep(0.9992, 0.9996, s)) * smoothstep(-0.02, 0.03, d.y);
          gl_FragColor = vec4(plain ? c + (rand(gl_FragCoord.xy) - 0.5) / 255.0 : pow(max(c, 0.0), vec3(2.2)), 1.0); // the noise hides steps in the colours
        }`,
    }));
    sky.frustumCulled = false;
    sky.renderOrder = 1; // after the map, which hides most of it
    scene.fog = this.fog;
    scene.add(this.hemi, light, light.target, sky);
  }

  /** From 0, fast, to 2. */
  set quality(level: number) {
    const { shadow } = this.light, size = level > 1 ? 2048 : 1024;
    this.#rest = level > 1 ? 3 : 4;
    this.uniforms.octaves.value = [2, 3, 5][level];
    if (shadow.mapSize.x === size) return;
    shadow.mapSize.set(size, size);
    shadow.map?.dispose();
    shadow.map = null;
  }

  /**
   * @param moment the time of day, from dayPart()
   * @param focus where shadows are needed
   * @param mist how much fog hides the view, from 0 to 1
   * @param storm the weather; CALM when it is clear
   */
  update({ part, share }: DayMoment, focus: Point, mist = 0, { rain, clouds, flash, clock }: Storm = CALM) {
    const stops = LOOKS[part], { uniforms: u, light, hemi, fog } = this;
    const i = stops.findIndex(([at], n) => n > 0 && share <= at);
    const [from, lookA] = stops[i - 1], [to, lookB] = stops[i];
    const a = readyFor(lookA), b = readyFor(lookB), k = THREE.MathUtils.smoothstep(share, from, to);
    u.sky.value.forEach((c, n) => c.lerpColors(a.sky[n], b.sky[n], k));
    u.sky.value.forEach((c) => c.lerp(u.sky.value[3], mist * 0.9).lerp(OVERCAST, clouds * 0.6));
    this.dark = lerp(a.stars, b.stars, k);
    u.stars.value = this.dark * (1 - mist) * (1 - clouds);
    fog.color.copy(u.sky.value[3]).convertSRGBToLinear();
    fog.density = lerp(lerp(a.fog, b.fog, k), 0.13, mist) * (1 + 0.6 * rain);
    hemi.color.lerpColors(a.above, b.above, k).multiplyScalar(1 - 0.3 * clouds);
    hemi.groundColor.lerpColors(a.below, b.below, k).multiplyScalar(1 - 0.3 * clouds);
    hemi.intensity = 1 + 2 * flash + (look.plain ? clouds * this.dark : 0); // lightning lights everything outside for a moment; the plain night has no lamps, so rain must not take the rest
    light.color.lerpColors(a.light, b.light, k).multiplyScalar(1 - 0.7 * clouds);
    shared.envHigh.value.copy(u.sky.value[1]).convertSRGBToLinear();
    shared.envLow.value.copy(u.sky.value[2]).convertSRGBToLinear();
    shared.envFloor.value.copy(hemi.groundColor).multiplyScalar(0.12);
    shared.wet.value = rain;
    u.cover.value = clouds; u.flash.value = flash; u.drift.value = clock;
    light.shadow.autoUpdate = false;
    if (light.color.r > 0.002 && this.#frame++ % this.#rest === 0) light.shadow.needsUpdate = true; // at night there is nothing to see of them
    this.bright.copy(light.color).multiplyScalar(0.4).add(hemi.color).multiplyScalar(0.3);
    u.glow.value.copy(light.color).multiplyScalar(1 - mist);
    this.torch = lerp(a.torch, b.torch, k);
    this.map = lerp(a.map, b.map, k);

    const moon = part === 'night' || (part === 'sunset' && share > SET) || (part === 'dawn' && share < RISE);
    if (moon) u.body.value.copy(MOON); else sunAt(part, share, u.body.value);
    // It moves by whole pixels of the shadow, along the sides of its picture. Otherwise every edge flickers as the player walks.
    // They are counted from where it was last, so that the pixels turn about the player as the sun moves. Counted from the
    // middle of the condo they would rush past anyone far from there, and every edge would tremble.
    const pixel = (2 * WIDE) / light.shadow.mapSize.x, at = light.target.position;
    _side.crossVectors(UP, u.body.value).normalize(); _tall.crossVectors(u.body.value, _side).normalize();
    _way.set(focus.x, 0, focus.z).sub(at);
    const right = _way.dot(_side), up = _way.dot(_tall);
    at.addScaledVector(_side, Math.round(right / pixel) * pixel).addScaledVector(_tall, Math.round(up / pixel) * pixel).addScaledVector(u.body.value, _way.dot(u.body.value));
    light.position.copy(light.target.position).addScaledVector(u.body.value, FAR);
  }
}
