import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { LIT, look } from './surfaces.ts';

// From the scene, as light, to the picture on the screen: shade in corners, bloom around what shines, exposure that
// follows the light like an eye, colours, lens and grain. All of it works on fewer pixels than the screen has when the
// computer cannot keep up.

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
type Uniforms = Record<string, THREE.IUniform>;
const quad = (fragmentShader: string, uniforms: Uniforms, defines = {}, vertexShader = VERTEX) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false }));
const target = (type: THREE.TextureDataType = THREE.HalfFloatType, format: THREE.PixelFormat = THREE.RGBAFormat) => new THREE.WebGLRenderTarget(1, 1, { type, format, depthBuffer: false });

const DEPTH = /* glsl */`
  uniform sampler2D depth; uniform vec4 lens; // half the width and height of the view at 1 m, near and far
  float away(vec2 uv) { float d = texture2D(depth, uv).r * 2.0 - 1.0; return 2.0 * lens.z * lens.w / (lens.w + lens.z - d * (lens.w - lens.z)); }
`;
/** Shade where little of the surroundings can be seen: corners, under cars and furniture, along the foot of walls. */
const SHADE = /* glsl */`
  varying vec2 vUv; ${DEPTH} uniform vec2 size;
  vec3 at(vec2 uv) { float z = away(uv); return vec3((uv * 2.0 - 1.0) * lens.xy * z, -z); }
  void main() {
    vec3 p = at(vUv); float z = -p.z;
    if (z > 45.0) { gl_FragColor = vec4(1.0, z / 340.0, 0.0, 1.0); return; }
    vec3 n = normalize(cross(dFdx(p), dFdy(p)));
    float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), turn = noise * 6.2832, dark = 0.0;
    float reach = 0.75, wide = min(reach / (z * lens.x * 2.0), 0.09);
    for (int i = 0; i < TAPS; i++) {
      float k = (float(i) + 0.3 + noise * 0.7) / float(TAPS), a = turn + float(i) * 2.4;
      vec3 v = at(vUv + vec2(cos(a), sin(a) * lens.x / lens.y) * wide * k) - p; float d = dot(v, v);
      dark += max(0.0, dot(v, n) - 0.02 - z * 0.002) / (d + 0.02) * max(0.0, 1.0 - d / (reach * reach)) ;
    }
    gl_FragColor = vec4(clamp(1.0 - dark * 0.62 / float(TAPS) * smoothstep(45.0, 25.0, z), 0.0, 1.0), z / 340.0, 0.0, 1.0);
  }
`;
const BRIGHT = /* glsl */`
  varying vec2 vUv; uniform sampler2D tex; uniform vec2 size;
  vec3 only(vec2 o) { vec3 c = texture2D(tex, vUv + o * size).rgb; float m = max(c.r, max(c.g, c.b)); return min(c * smoothstep(${LIT.toFixed(1)}, ${(LIT + 1).toFixed(1)}, m), 14.0); }
  void main() { gl_FragColor = vec4((only(vec2(-1.0)) + only(vec2(1.0, -1.0)) + only(vec2(-1.0, 1.0)) + only(vec2(1.0))) * 0.25, 1.0); }
`;
const SPREAD = /* glsl */`
  varying vec2 vUv; uniform sampler2D tex; uniform vec2 size;
  void main() {
    vec3 c = texture2D(tex, vUv).rgb * 4.0;
    for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, i % 2 == 0 ? -1.0 : 1.0); c += texture2D(tex, vUv + o * size).rgb * 2.0 + texture2D(tex, vUv + (i < 2 ? vec2(o.y, 0.0) : vec2(0.0, o.y)) * size * 2.0).rgb; }
    gl_FragColor = vec4(c / 16.0, 1.0);
  }
`;
/** One pixel: how bright the picture is, following slowly. */
const EYE = /* glsl */`
  uniform sampler2D tex, before; uniform float speed;
  void main() {
    float sum = 0.0;
    for (int y = 0; y < 5; y++) for (int x = 0; x < 7; x++) sum += log(clamp(dot(texture2D(tex, vec2(0.12 + float(x) * 0.127, 0.14 + float(y) * 0.18)).rgb, vec3(0.2126, 0.7152, 0.0722)), 0.004, 3.0));
    float now = exp(sum / 35.0), was = texture2D(before, vec2(0.5)).r;
    gl_FragColor = vec4(mix(was > 0.0 ? was : now, now, was > 0.0 ? speed : 1.0), 0.0, 0.0, 1.0);
  }
`;
/** How far the eye has opened is the same for all pixels, so it is worked out only at the corners. */
const OPEN = /* glsl */`
  varying vec2 vUv; flat varying float open; uniform sampler2D eye; uniform float key;
  void main() { vUv = uv; open = 1.2 * clamp(pow(key / max(texture2D(eye, vec2(0.5)).r, 0.001), 0.35), 0.72, 1.7); gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const FINISH = /* glsl */`
  varying vec2 vUv; flat varying float open;
  uniform sampler2D tex, shade, bloom, wide; uniform lowp sampler3D lut;
  uniform vec2 size, shadeSize; uniform vec4 lens; uniform mat3 turned; uniform float blur, hurt, time, rough;
  uniform sampler2D depth; uniform vec3 shift; uniform vec4 own; uniform vec3 up;
  #ifdef SHADED
  vec3 at(vec2 uv) { float d = texture2D(depth, uv).r * 2.0 - 1.0, z = 2.0 * lens.z * lens.w / (lens.w + lens.z - d * (lens.w - lens.z)); return vec3((uv * 2.0 - 1.0) * lens.xy * z, -z); }
  /** The gun in the hand, or the player seen from behind: they go along with the camera. */
  bool still(vec3 p) { if (own.w < 0.5) return p.z > -0.9; vec3 d = p - own.xyz; float h = dot(d, up); return h > 0.06 && h < 2.1 && length(d - up * h) < 0.75; }
  #endif
  vec3 aces(vec3 c) {
    c = mat3(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * (c / 0.6);
    c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
    return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
  }
  void main() {
    vec2 mid = vUv - 0.5, uv = vUv; float out2 = dot(mid, mid);
    vec3 c = texture2D(tex, uv).rgb;
    #ifdef SHADED
      vec4 s = vec4(0.0); // the four around it, which takes the noise away
      float a = 0.0, z = texture2D(shade, uv).g, w = 0.0;
      for (int i = 0; i < 4; i++) { vec2 q = texture2D(shade, uv + (vec2(i % 2, i / 2) * 2.0 - 1.0) * shadeSize).rg; float k = 0.001 + max(0.0, 1.0 - abs(q.g - z) * 340.0 / (0.25 + z * 14.0)); a += q.r * k; w += k; }
      a /= w;
    #endif
    #ifdef SHADED // low graphics have no time for this either
    // The picture of the last moment lies elsewhere when the camera turns.
    if (blur > 0.0) {
      vec3 p = at(uv), was = turned * p + shift;
      vec2 move = was.z < -0.05 ? ((was.xy / -was.z) / lens.xy * 0.5 + 0.5 - uv) * blur : vec2(0.0);
      float speed = length(move);
      if (speed > 0.0015 && !still(p)) {
        move *= min(1.0, 0.03 / speed);
        float n = 1.0, jump = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); // no two pixels look at the same places, or copies of every edge would show
        for (int i = 0; i < 7; i++) { vec2 q = uv + move * ((float(i) + jump) / 7.0 - 0.5); if (!still(at(q))) { c += texture2D(tex, q).rgb; n++; } }
        c /= n;
      }
    }
    #endif
    float split = (0.0012 + hurt * 0.012) * out2 * 4.0;
    if (split > 0.0009) { c.r = mix(c.r, texture2D(tex, uv + mid * split * 2.0).r, 0.85); c.b = mix(c.b, texture2D(tex, uv - mid * split * 2.0).b, 0.85); }
    #ifdef SHADED
      c *= mix(a, 1.0, smoothstep(${LIT.toFixed(1)}, ${(LIT + 1).toFixed(1)}, max(c.r, max(c.g, c.b))));
    #endif
    c += texture2D(bloom, uv).rgb * 0.16 + texture2D(wide, uv).rgb * 0.13;
    c = aces(c * open);
    vec3 r1 = sqrt(c), r2 = sqrt(r1);
    c = max(0.662002687 * r1 + 0.68412206 * r2 - 0.323583601 * sqrt(r2) - 0.022541147 * c, 0.0); // the curve of a screen, without the slow pow()
    c = texture(lut, c * (31.0 / 32.0) + 0.5 / 32.0).rgb;
    c *= 1.0 - smoothstep(0.12, 0.62, out2) * 0.55;
    vec2 seed = fract((gl_FragCoord.xy + fract(time) * 71.0) * vec2(0.1031, 0.1137)); seed += dot(seed, seed.yx + 33.33);
    float grain = fract((seed.x + seed.y) * seed.x) - 0.5;
    gl_FragColor = vec4(c + grain * mix(1.0 / 255.0, 0.035 - 0.02 * dot(c, vec3(0.33)), rough), 1.0) /* a trace always stays: it hides steps between dark colours */;
  }
`;

/** Cold and pale, darker in the shadows, while skin, fire and blood keep most of their warmth. */
function colours() {
  const n = 32, data = new Uint8Array(n ** 3 * 4);
  for (let b = 0, o = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++, o += 4) {
    const c = [r, g, b].map((v) => v / (n - 1)), light = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, warm = Math.max(0, c[0] - Math.max(c[1], c[2]) * 0.92), keep = Math.min(1, 0.74 + warm * 0.9);
    const cold = [-0.012, 0.004, 0.026], high = [0.012, 0.004, -0.012];
    c.forEach((v, i) => {
      let k = light + (v - light) * keep;
      k += cold[i] * (1 - light) * Math.min(1, light * 6) + high[i] * light;
      k = k + (k * k * (3 - 2 * k) - k) * 0.28; // a little more contrast
      data[o + i] = Math.round(Math.min(1, Math.max(0, k)) * 255);
    });
    data[o + 3] = 255;
  }
  const t = new THREE.Data3DTexture(data, n, n, n);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** Everything that is worked out from the finished scene: shade, bloom and exposure. */
class Gather extends Pass {
  shade = target(THREE.HalfFloatType, THREE.RGFormat);
  halo = [target(), target(), target(), target()];
  eyes = [target(), target()];
  lens = new THREE.Vector4();
  shaded = true;
  #shade: FullScreenQuad; #bright: FullScreenQuad; #spread: FullScreenQuad; #eye: FullScreenQuad;
  constructor() {
    super();
    this.needsSwap = false;
    this.#shade = quad(SHADE, { depth: { value: null }, lens: { value: this.lens }, size: { value: new THREE.Vector2() } }, { TAPS: 7 });
    this.#bright = quad(BRIGHT, { tex: { value: null }, size: { value: new THREE.Vector2() } });
    this.#spread = quad(SPREAD, { tex: { value: null }, size: { value: new THREE.Vector2() } });
    this.#eye = quad(EYE, { tex: { value: null }, before: { value: null }, speed: { value: 0 } });
  }
  override setSize(w: number, h: number) {
    const part = (t: THREE.WebGLRenderTarget, n: number) => t.setSize(Math.max(1, Math.round(w / n)), Math.max(1, Math.round(h / n)));
    part(this.shade, 2); part(this.halo[0], 4); part(this.halo[1], 4); part(this.halo[2], 16); part(this.halo[3], 16);
  }
  override render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget, dt: number) {
    const run = (q: FullScreenQuad, to: THREE.WebGLRenderTarget, set: Record<string, unknown>, from?: THREE.WebGLRenderTarget) => {
      const { uniforms: u } = q.material as THREE.ShaderMaterial;
      for (const [k, v] of Object.entries(set)) u[k].value = v;
      if (from) { u.tex.value = from.texture; u.size?.value.set(1 / from.width, 1 / from.height); }
      renderer.setRenderTarget(to);
      q.render(renderer);
    };
    if (this.shaded) run(this.#shade, this.shade, { depth: read.depthTexture });
    const [a, b, c, d] = this.halo;
    run(this.#bright, a, {}, read); run(this.#spread, b, {}, a); run(this.#spread, c, {}, b); run(this.#spread, d, {}, c);
    const [now, before] = this.eyes;
    run(this.#eye, now, { tex: read.texture, before: before.texture, speed: 1 - Math.exp(-dt * 1.6) });
    this.eyes.reverse();
  }
  get level() { return this.eyes[1].texture; }
}

class Finish extends Pass {
  uniforms: Uniforms;
  quad: FullScreenQuad;
  constructor(uniforms: Uniforms) { super(); this.uniforms = uniforms; this.quad = quad(FINISH, uniforms, { SHADED: '' }, OPEN); }
  override render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    this.uniforms.tex.value = read.texture; this.uniforms.depth.value = read.depthTexture;
    renderer.setRenderTarget(this.renderToScreen ? null : write);
    this.quad.render(renderer);
  }
}

/** Shares of the size of the screen that are drawn, from sharp to fast. The first also has the better, slower smoothing of edges. */
const SCALES = [1, 1, 0.85, 0.72, 0.6, 0.5];
const GOAL = 1000 / 60;

export class Picture {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  composer: EffectComposer;
  gather = new Gather();
  finish: Finish;
  smooth = new SMAAPass();
  /** Smooths edges as well, faster and less sharp. */
  rough = new FXAAPass();
  /** From 0 to 1, how much the last blow still hurts. */
  hurt = 0;
  scale = 1;
  /** How many pixels of the screen there are for one of the page, before any of this. */
  ratio = 1;
  #level = 0;
  #best = 0; // the sharpest of SCALES it may use
  #size = new THREE.Vector2(1, 1);
  #sharp = { value: 0 };
  #turn = new THREE.Matrix4();
  #was = new THREE.Matrix4();
  // The pace of the last frames, and how long to wait before trying a sharper picture again.
  #slow = 0; #count = 0; #sum = 0; #calm = 0; #patience = 4; #tried = false;

  /** Smears the picture when the view turns. */
  motion = true;
  /** Where the player stands who is seen from behind; missing in first person. */
  own?: THREE.Vector3;
  #from = new THREE.Vector3();
  /** Grain like that of a film. */
  grain = true;
  scene: THREE.Scene;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.scene = scene;
    this.renderer = renderer;
    this.camera = camera;
    const v = () => ({ value: new THREE.Vector2() });
    // The scene needs light brighter than white and its depth. The finished picture does not, and takes half the memory.
    const { composer } = (this.composer = new EffectComposer(renderer, target(THREE.UnsignedByteType)), this);
    composer.renderTarget2.dispose();
    composer.renderTarget2 = composer.readBuffer = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
    this.composer.setPixelRatio(1);
    const smooth = this.smooth as unknown as Record<'_edgesRT' | '_weightsRT', THREE.WebGLRenderTarget>;
    smooth._edgesRT.texture.type = smooth._weightsRT.texture.type = THREE.UnsignedByteType; // as its shaders were made for
    this.finish = new Finish({
      tex: { value: null }, shade: { value: this.gather.shade.texture }, bloom: { value: this.gather.halo[1].texture }, wide: { value: this.gather.halo[3].texture }, eye: { value: null }, lut: { value: colours() },
      size: v(), shadeSize: v(), lens: { value: this.gather.lens }, turned: { value: new THREE.Matrix3() }, depth: { value: null }, shift: { value: new THREE.Vector3() }, own: { value: new THREE.Vector4() }, up: { value: new THREE.Vector3() }, blur: { value: 0 }, hurt: { value: 0 }, time: { value: 0 }, key: { value: 0.18 }, rough: { value: 1 },
    });
    // Drawn on fewer pixels, the picture gets back some of its edges.
    const { material } = this.rough;
    material.uniforms.sharp = this.#sharp;
    material.fragmentShader = material.fragmentShader.replace('uniform vec2 resolution;', 'uniform vec2 resolution; uniform float sharp;').replace(/(gl_FragColor = )([^;]+);/, `vec4 done = $2;
      if (sharp > 0.0) {
        vec3 a = texture2D(tDiffuse, vUv + vec2(resolution.x, 0.0)).rgb, b = texture2D(tDiffuse, vUv - vec2(resolution.x, 0.0)).rgb, c = texture2D(tDiffuse, vUv + vec2(0.0, resolution.y)).rgb, d = texture2D(tDiffuse, vUv - vec2(0.0, resolution.y)).rgb;
        vec3 low = min(min(a, b), min(c, d)), high = max(max(a, b), max(c, d)); // never beyond what lies around it, so that no edge gets a halo
        done.rgb = clamp(done.rgb + (done.rgb * 4.0 - a - b - c - d) * sharp, min(low, done.rgb), max(high, done.rgb));
      }
      $1done;`);
    for (const p of [new RenderPass(scene, camera), this.gather, this.finish, this.smooth, this.rough]) this.composer.addPass(p);
  }

  /** From 0, fast, to 2. The plain look goes straight to the screen, with nothing but the tone mapping of three.js. */
  set quality(level: number) {
    const on = level > 0, { renderer } = this;
    renderer.toneMapping = look.plain ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    renderer.toneMappingExposure = look.plain ? 1.2 : 1;
    this.gather.shaded = on;
    // Half the memory to fill and to read for each pixel, with steps between dark colours that only show on a calm picture.
    const { texture } = this.composer.renderTarget2, small = level < 2 && renderer.extensions.has('EXT_color_buffer_float'), type = small ? THREE.UnsignedInt101111Type : THREE.HalfFloatType;
    if (texture.type !== type) { this.composer.renderTarget2.dispose(); texture.type = type; texture.format = small ? THREE.RGBFormat : THREE.RGBAFormat; }
    this.#best = level > 1 ? 0 : on || look.plain ? 1 : 2;
    this.#use(this.#best); // resize() comes next
    const m = this.finish.quad.material as THREE.ShaderMaterial;
    if (on === 'SHADED' in m.defines) return;
    if (on) m.defines.SHADED = ''; else delete m.defines.SHADED;
    m.needsUpdate = true;
  }

  /** Builds all shaders of the scene, for the kind of picture that render() draws into: for another kind they would be built again. */
  async prepare() {
    this.renderer.setRenderTarget(look.plain ? null : this.composer.readBuffer);
    const built = this.renderer.compileAsync(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    await built;
    if (!this.renderer.shadowMap.enabled) return;
    // Those for the shadows are not among them. Without this the first lamp one comes by would stop the game for a moment.
    this.scene.traverseVisible((o) => { const { shadow } = o as THREE.PointLight; if (shadow) shadow.needsUpdate = true; });
    this.renderer.setRenderTarget(this.composer.readBuffer);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
  }

  /** In pixels of the screen. */
  setSize(w: number, h: number) {
    this.#size.set(w, h);
    if (look.plain) w = h = 0; // the memory is better used elsewhere
    this.composer.setSize(Math.max(2, Math.round(w * this.scale)), Math.max(2, Math.round(h * this.scale)));
    this.finish.uniforms.shadeSize.value.set(1 / this.gather.shade.width, 1 / this.gather.shade.height);
  }
  #use(level: number) {
    this.#level = level;
    this.scale = SCALES[level];
    this.#sharp.value = (1 - this.scale) * 0.6;
    this.smooth.enabled = level === 0;
    this.rough.enabled = level > 0;
  }
  setScale(k: number) {
    this.scale = k;
    if (look.plain) this.renderer.setPixelRatio(this.ratio * k); // it draws straight to the screen, so that has fewer pixels then
    this.setSize(this.#size.x, this.#size.y);
  }

  /** Draws fewer pixels when frames take too long, and more again once there is time to spare. */
  pace(ms: number) {
    if (ms <= 0 || ms > 200) return; // the page was in the background
    this.#count++;
    this.#sum += ms;
    if (ms > GOAL * 1.18) this.#slow++;
    if (this.#count < 40) return;
    const share = this.#slow / this.#count, far = this.#sum / this.#count > GOAL * 1.6 ? 2 : 1; // much too slow: no time to lose
    this.#calm = share < 0.08 ? this.#calm + (this.#count * GOAL) / 1000 : 0;
    this.#slow = this.#count = this.#sum = 0;
    if (share > 0.35 && this.#level < SCALES.length - 1) {
      if (this.#tried) this.#patience = Math.min(60, this.#patience * 2); // the sharper picture was too much
      this.#tried = false;
      this.#use(Math.min(SCALES.length - 1, this.#level + far));
      this.setScale(this.scale);
    } else if (this.#calm > this.#patience && this.#level > this.#best) { this.#calm = 0; this.#tried = true; this.#use(this.#level - 1); this.setScale(this.scale); }
  }

  render(dt: number, time: number) {
    if (look.plain) { this.hurt = 0; this.renderer.setRenderTarget(null); this.renderer.render(this.scene, this.camera); return; }
    const { camera, finish: { uniforms: u }, gather } = this, up = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    gather.lens.set(up * camera.aspect, up, camera.near, camera.far);
    camera.updateMatrixWorld();
    // How the camera has turned and moved since the last frame. A long way is not a movement, but another place.
    const at = _v.setFromMatrixPosition(camera.matrixWorld), moved = u.shift.value.subVectors(at, this.#from);
    if (moved.lengthSq() > 1) moved.set(0, 0, 0);
    moved.applyMatrix4(_m.copy(this.#was).transpose());
    this.#from.copy(at);
    if (this.own) { const p = _v.copy(this.own).applyMatrix4(camera.matrixWorldInverse); u.own.value.set(p.x, p.y, p.z, 1); } else u.own.value.w = 0;
    u.up.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
    this.#turn.copy(this.#was).transpose().multiply(_m.extractRotation(camera.matrixWorld));
    u.turned.value.setFromMatrix4(this.#turn);
    this.#was.extractRotation(camera.matrixWorld);
    u.blur.value = this.motion && dt > 0 ? Math.min(1, 0.008 / dt) : 0; // as if the shutter were open for that long
    this.hurt *= Math.exp(-dt * 2.6);
    u.hurt.value = this.hurt; u.time.value = time; u.rough.value = this.grain ? 1 : 0; u.eye.value = gather.level;
    const { composer } = this;
    composer.readBuffer = composer.renderTarget2; composer.writeBuffer = composer.renderTarget1; // some passes leave them the other way round
    composer.render(dt);
  }
}
const _m = new THREE.Matrix4(), _v = new THREE.Vector3();
