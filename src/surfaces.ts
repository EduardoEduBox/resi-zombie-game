import * as THREE from 'three';
import './lighting.ts';

// What things are made of. Every material of the game is a MeshStandardMaterial that takes its colour from the shape
// (vertex colours or a photo) and its relief, roughness and wear from one set of layered textures, made in src/bake.ts.
// Shapes need no texture coordinates: the texture is laid on from whichever side a face looks at. The server loads this
// file too, along with the shapes, so nothing here may touch a page or a renderer.

/** Each surface: its layer in the textures, metres until it starts over, roughness, metalness, how worn, how deep its relief. */
const TABLE = {
  concrete: [0, 2.6, 0.9, 0, 1, 1],
  plaster: [1, 3.4, 0.88, 0, 0.8, 1],
  asphalt: [2, 2.2, 0.82, 0, 1, 1],
  metal: [3, 1.3, 0.42, 0.85, 0.8, 0.7],
  paint: [3, 2.3, 0.38, 0.15, 0.32, 0.5], // painted sheet metal, such as cars and doors
  wood: [4, 1.1, 0.8, 0, 1, 1],
  cloth: [5, 0.7, 0.95, 0, 0.9, 1],
  flesh: [6, 0.6, 0.5, 0, 0.8, 0.8],
  raw: [6, 0.4, 0.24, 0, 0.5, 1.2], // open flesh
  earth: [7, 2.4, 0.97, 0, 0.8, 1],
  leaf: [9, 1.3, 0.85, 0, 0.35, 1.2],
  glass: [3, 3, 0.1, 0, 0.12, 0.1],
  bone: [0, 0.5, 0.6, 0, 0.5, 0.4],
  tile: [0, 1.7, 0.28, 0, 0.55, 0.25],
  rubber: [2, 0.5, 0.9, 0, 0.4, 0.6],
  cobble: [8, 4, 0.85, 0, 1, 1.2], // paving stones with sand between them
} as const;
/** How worn things are where people lived until not long ago, compared to what stands in the rain. */
export const INDOORS = 0.42;
/** The brightest that light on a surface gets. */
export const LIT = 2.2;
export type Surface = keyof typeof TABLE;
export const SURFACES = Object.keys(TABLE) as Surface[];
/** The number a vertex carries to say what it is made of. */
export const surfaceId = (s: Surface) => SURFACES.indexOf(s);

const rows = Object.values(TABLE);
/** Shared by all materials, so that setting one here sets it everywhere. Colours are light, not screen colours. */
export const shared = {
  surfColor: { value: null as THREE.Texture | null },
  surfRelief: { value: null as THREE.Texture | null },
  /** How many pixels these are wide. */
  surfSize: { value: 512 },
  /** Random numbers, 64 by 64, with what lies between them: looking them up is far faster than working them out for every pixel. */
  surfDrift: { value: null as THREE.Texture | null },
  /** How finely they are drawn, from 0 to 2. Not a #define, so that nothing has to be built again. */
  fine: { value: 2 },
  /** How wet the ground is, from 0 to 1: rain makes puddles grow, and the ground shine. */
  wet: { value: 0 },
  /** What smooth things mirror: the sky above, at the horizon, and the ground. */
  envHigh: { value: new THREE.Color() }, envLow: { value: new THREE.Color() }, envFloor: { value: new THREE.Color() },
};

/** The look the game began with, for very low graphics: colours and light, without any of the textures and wear below, only the stones of the car park. */
export const look = {
  plain: false,
  /** Low graphics: the same look with a shader that works out less. Nothing is glossy there but puddles. */
  lean: false,
};

const VERTEX_PARS = /* glsl */`
  const vec4 surfA[${rows.length}] = vec4[](${rows.map(([layer, size, rough, metal]) => `vec4(${[layer, 1 / size, rough, metal].map((v) => v.toFixed(4)).join()})`)});
  const vec2 surfB[${rows.length}] = vec2[](${rows.map(([, , , , wear, relief]) => `vec2(${wear.toFixed(4)},${relief.toFixed(4)})`)}); // not uniforms, which would be sent again for every material
  attribute float surf;
  attribute vec4 edge;
  #ifdef OWN_SPOT
    attribute float spot;
  #endif
  #ifdef LAMPS
    uniform vec3 lampLight[LAMPS]; attribute float lamp; flat varying vec3 vLamp;
  #endif
  flat varying vec4 vSurf;
  flat varying vec3 vWear;
  varying vec3 vPlace;
  varying vec4 vEdge;
`;
const VERTEX = /* glsl */`
  #ifdef MADE_OF
    int made = MADE_OF;
  #else
    int made = int(surf + 0.5);
  #endif
  vSurf = surfA[made];
  vWear = vec3(surfB[made], 0.0);
  vEdge = edge;
  #ifdef LAMPS
    vLamp = lampLight[int(lamp + 0.5)];
  #endif
  #ifdef OWN_SPOT
    vWear.z = spot;
  #elif defined(USE_INSTANCING)
    vWear.z = fract(instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.73);
  #endif
  #ifdef PLACE_WORLD
    vPlace = (modelMatrix * vec4(position, 1.0)).xyz; // every place in the world looks different
  #else
    vPlace = position * DETAIL;
  #endif
`;
const FRAGMENT_PARS = /* glsl */`
  uniform highp sampler2DArray surfColor, surfRelief; uniform sampler2D surfDrift;
  uniform vec3 envHigh, envLow, envFloor; uniform float fine, wet, surfSize;
  #ifdef LAMPS
    flat varying vec3 vLamp;
    #define lampLight vLamp
  #elif defined(LAMPLIT)
    uniform vec3 lampLight;
  #endif
  flat varying vec4 vSurf;
  flat varying vec3 vWear;
  varying vec3 vPlace;
  varying vec4 vEdge;
  vec2 any2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  float drift(vec2 p) { return textureLod(surfDrift, p / 64.0, 0.0).r; }
  /** One look at the texture, moved, turned and resized for patch number n. */
  void peek(float n, vec2 at, float layer, float lod, float flatter, out vec4 over, out vec4 relief) {
    vec2 r = any2(vec2(n, layer * 7.0 + 3.0));
    float turn = r.x * 6.2832, size = 0.8 + 0.45 * r.y;
    mat2 m = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * size;
    vec3 uv = vec3(m * at + r * 17.0, layer);
    over = textureLod(surfColor, uv, lod); relief = textureLod(surfRelief, uv, flatter);
    relief.rg = ((relief.rg * 2.0 - 1.0) * m) / size * 0.5 + 0.5;
  }
  /** Tilts a normal: uv says which way is across and up on the face. */
  vec3 tilt(vec3 n, vec2 uv, vec2 by) {
    vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
    vec2 s0 = dFdx(uv), s1 = dFdy(uv);
    vec3 a = cross(q1, n), b = cross(n, q0);
    vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y;
    float d = max(dot(T, T), dot(B, B));
    return d == 0.0 ? n : normalize(n - (T * by.x + B * by.y) * inversesqrt(d));
  }
`;

/** After the colour is known: wear, and what the light will need. */
const FRAGMENT_COLOR = /* glsl */`
  vec3 facing = abs(cross(dFdx(vPlace), dFdy(vPlace)));
  vec2 lay = facing.y > facing.x && facing.y > facing.z ? vPlace.xz : facing.x > facing.z ? vPlace.zy : vPlace.xy;
  vec4 made = vSurf;
  vec2 worn = vWear.xy;
  vec2 spot = lay * made.y + vWear.z * vec2(17.3, 9.1);
  float broad = texture(surfRelief, vec3(spot.yx * 0.173 + 0.31, made.x)).a; // the same texture, much larger, so that no two spots are alike
  vec4 over, relief;
  float slant = 1.0; // of the relief, less where the ground is seen from the side
  bool laid = abs(made.x - 8.0) < 0.5; // stones in rows, which may not be turned
  #ifdef PLACE_WORLD // patches without order, each with the texture laid another way, so that it never seems to start over
    float zone = drift(lay * 0.31 + made.x * 5.0 + floor(vPlace.y * 0.05)) * 0.7 + (fine > 0.5 ? drift(lay.yx * 0.83 + 40.0) * 0.3 : 0.15);
    float wide = length(dFdx(spot)), high = length(dFdy(spot)), lod = log2(surfSize * sqrt(wide * high) + 1e-6) * 0.95;
    float flatter = mix(lod, log2(surfSize * max(wide, high) + 1e-6) + 0.35, 0.9); slant = smoothstep(0.04, 0.6, min(wide, high) / max(max(wide, high), 1e-9)) * 0.7 + 0.3; // ground seen at a slant has no room for bumps: a flashlight would light every other row of pixels
    float nr = zone * 14.0, soft = smoothstep(3.5, 1.5, lod) * (fine > 1.5 ? 0.12 : fine > 0.5 ? 0.07 : 0.03) + 0.004, edgeOf = smoothstep(0.5 - soft, 0.5 + soft, fract(nr)); // both are only looked up where they meet, which is a thin line far away, where they look the same
    if (laid) {
      over = textureLod(surfColor, vec3(spot, made.x), lod); relief = textureLod(surfRelief, vec3(spot, made.x), flatter);
      edgeOf = -1.0;
    }
    if (edgeOf >= 0.0 && edgeOf < 1.0) peek(floor(nr), spot, made.x, lod, flatter, over, relief);
    if (edgeOf > 0.0) {
      vec4 o, r;
      peek(floor(nr) + 1.0, spot, made.x, lod, flatter, o, r);
      over = edgeOf < 1.0 ? mix(over, o, edgeOf) : o; relief = edgeOf < 1.0 ? mix(relief, r, edgeOf) : r;
    }
    broad = mix(broad, fine > 0.5 ? drift(lay * 0.117 + 9.0) * 0.6 + drift(lay * 0.47) * 0.4 : drift(lay * 0.21 + 9.0), 0.65); // a size of its own, that never repeats
  #else
    over = texture(surfColor, vec3(spot, made.x)); relief = texture(surfRelief, vec3(spot, made.x));
  #endif
  float wear = smoothstep(0.56, 0.86, over.a + (broad - 0.55) * 1.1) * worn.x * WEAR;
  #ifdef PUDDLES
    wear *= 1.0 - 0.95 * smoothstep(0.6, 0.9, facing.y / max(length(facing), 1e-9)); // on the ground it would be dark blots without a reason
  #endif
  if (laid) wear = clamp(over.a + (broad - 0.62) * 0.9 * step(0.1, over.a), 0.0, 1.0); // here it is the sand, more of it in some places
  vec3 aged = over.rgb * over.rgb;
  float rim = 1.0; // from 0 at the edge of a box to 1 where the edge ends
  vec2 bend = vec2(0.0);
  if (vEdge.z > 0.0) {
    vec2 near = min(vEdge.xy, vEdge.zw - vEdge.xy), side = sign(vEdge.xy * 2.0 - vEdge.zw);
    float r = min(0.022, 0.22 * min(vEdge.z, vEdge.w));
    vec2 k = clamp(1.0 - near / r, 0.0, 1.0);
    bend = side * k * k * 0.75;
    rim = clamp(min(near.x, near.y) / (r * 0.8) + (relief.a - 0.5) * 1.2, 0.0, 1.0);
  }
  diffuseColor.rgb *= 0.5 + relief.a * 0.62 + (broad - 0.5) * 0.45;
  diffuseColor.rgb = mix(diffuseColor.rgb, aged * (0.55 + 0.9 * dot(diffuseColor.rgb, vec3(0.33))), wear);
  float bare = (1.0 - rim) * step(0.4, made.w); // worn to bright metal along the edges
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.42, 0.44), bare * 0.55);
  if (made.w < 0.4) diffuseColor.rgb *= 0.8 + 0.2 * rim;
  float wetness = 0.0;
  #if defined(PLACE_WORLD) && defined(PUDDLES)
    if (facing.y > 6.0 * max(facing.x, facing.z) && vPlace.y < 4.0 && diffuseColor.g < max(diffuseColor.r, diffuseColor.b) * 1.05) {
      float pool = drift(lay * 0.21 + 70.0) * 0.72 + drift(lay * 0.9) * 0.2 + relief.a * 0.08;
      wetness = smoothstep(0.62 - 0.12 * wet, 0.72 - 0.12 * wet, pool) * 0.8; // in the rain the puddles spread
      diffuseColor.rgb *= (1.0 - 0.45 * smoothstep(0.54, 0.7, pool)) * (1.0 - 0.22 * wet);
    }
  #endif
`;
/** The same for low graphics: fewer looks at the textures, no patches that fade into each other, no bumps. */
const LEAN_COLOR = /* glsl */`
  vec3 facing = abs(cross(dFdx(vPlace), dFdy(vPlace)));
  vec2 lay = facing.y > facing.x && facing.y > facing.z ? vPlace.xz : facing.x > facing.z ? vPlace.zy : vPlace.xy;
  vec4 made = vSurf;
  vec2 worn = vWear.xy;
  vec2 spot = lay * made.y + vWear.z * vec2(17.3, 9.1);
  bool laid = abs(made.x - 8.0) < 0.5;
  float roughnessFactor = 1.0, wetness = 0.0; // that other shaders ask for
  vec4 over, relief;
  #ifdef PLACE_WORLD
    vec4 broads = textureLod(surfDrift, lay * 0.0033 + 0.14, 0.0);
    float broad = broads.r, lod = log2(surfSize * sqrt(length(dFdx(spot)) * length(dFdy(spot))) + 1e-6) * 0.95;
    vec2 at = spot;
    if (!laid) { // another part of the texture, turned another way, for each patch of ground or wall
      float n = floor((drift(lay * 0.31 + made.x * 5.0 + floor(vPlace.y * 0.05)) * 0.7 + 0.15) * 14.0);
      vec2 r = any2(vec2(n, made.x * 7.0 + 3.0)), t = vec2(cos(r.x * 6.2832), sin(r.x * 6.2832)) * (0.8 + 0.45 * r.y);
      at = mat2(t.x, t.y, -t.y, t.x) * spot + r * 17.0;
    }
    over = textureLod(surfColor, vec3(at, made.x), lod); relief.a = textureLod(surfRelief, vec3(at, made.x), lod).a;
  #else
    over = texture(surfColor, vec3(spot, made.x)); relief.a = texture(surfRelief, vec3(spot, made.x)).a;
    float broad = drift(spot.yx * 3.1 + made.x * 5.0);
  #endif
  float wear = smoothstep(0.56, 0.86, over.a + (broad - 0.55) * 1.1) * worn.x * WEAR;
  #ifdef PUDDLES
    wear *= 1.0 - 0.95 * smoothstep(0.6, 0.9, facing.y / max(length(facing), 1e-9));
  #endif
  if (laid) wear = clamp(over.a + (broad - 0.62) * 0.9 * step(0.1, over.a), 0.0, 1.0);
  diffuseColor.rgb *= 0.5 + relief.a * 0.62 + (broad - 0.5) * 0.45;
  diffuseColor.rgb = mix(diffuseColor.rgb, over.rgb * over.rgb * (0.55 + 0.9 * dot(diffuseColor.rgb, vec3(0.33))), wear);
  if (vEdge.z > 0.0) {
    vec2 near = min(vEdge.xy, vEdge.zw - vEdge.xy);
    float rim = clamp(min(near.x, near.y) / min(0.0176, 0.176 * min(vEdge.z, vEdge.w)) + (relief.a - 0.5) * 1.2, 0.0, 1.0);
    diffuseColor.rgb = made.w < 0.4 ? diffuseColor.rgb * (0.8 + 0.2 * rim) : mix(vec3(0.42, 0.42, 0.44), diffuseColor.rgb, 0.45 + 0.55 * rim);
  }
  #if defined(PLACE_WORLD) && defined(PUDDLES)
    if (facing.y > 6.0 * max(facing.x, facing.z) && vPlace.y < 4.0 && diffuseColor.g < max(diffuseColor.r, diffuseColor.b) * 1.05) {
      float pool = drift(lay * 0.21 + 70.0) * 0.72 + drift(lay * 0.9) * 0.2 + relief.a * 0.08;
      wetness = smoothstep(0.62 - 0.12 * wet, 0.72 - 0.12 * wet, pool) * 0.8;
      diffuseColor.rgb *= (1.0 - 0.45 * smoothstep(0.54, 0.7, pool)) * (1.0 - 0.22 * wet);
    }
  #endif
`;
const FRAGMENT_ROUGH = /* glsl */`
  float roughnessFactor = clamp(mix(made.z * (0.62 + 0.76 * relief.b), 0.93, wear * step(2.5, made.x) * step(made.x, 4.5)) - bare * 0.12, 0.05, 1.0);
  roughnessFactor = mix(roughnessFactor, 0.16, wetness);
  roughnessFactor *= made.x > 8.5 ? 1.0 : 1.0 - 0.5 * wet; // rain makes everything a little glossy, but leaves would look like tin
`;
const FRAGMENT_METAL = /* glsl */`
  float metalnessFactor = clamp(made.w * (1.0 - wear) + bare * 0.2, 0.0, 1.0);
`;
const FRAGMENT_NORMAL = /* glsl */`
  if (fine > 0.5) normal = tilt(normal, vEdge.z > 0.0 ? vEdge.xy : lay, (relief.rg * 2.0 - 1.0) * worn.y * 1.1 * slant * (1.0 - 0.94 * wetness) - bend);
`;
/** A soft reflection of the surroundings, worked out instead of looked up. */
const FRAGMENT_ENV = /* glsl */`
  {
    vec3 mirror = (vec4(reflect(-geometryViewDir, normal), 0.0) * viewMatrix).xyz;
    float soft = 0.06 + 0.7 * material.roughness;
    vec3 seen = mix(envFloor, envLow, smoothstep(-soft, soft * 0.6, mirror.y));
    seen = mix(seen, envHigh, smoothstep(0.02, 0.35 + soft, mirror.y));
    radiance += seen * REFLECT * (made.x > 8.5 ? 0.3 : 1.0 - wetness * 1.2); // at a low angle water would mirror the bright horizon, and look like snow
  }
`;

export interface SurfaceOptions {
  /** Its photo, if it has one. */
  map?: THREE.Texture | null;
  color?: THREE.ColorRepresentation;
  /** Made of one thing only, for shapes whose vertices do not say. */
  of?: Surface;
  /** Never moves: the pattern goes by the place in the world. */
  fixed?: boolean;
  /** One of many that moves: where on the pattern each is stands in the attribute `spot`, or else it would go by where they are now. */
  moves?: boolean;
  /** How much finer the pattern is, for small things. */
  detail?: number;
  /** How worn it is, compared to others of its kind. */
  wear?: number;
  /** How much of the sky it mirrors: less indoors. */
  reflect?: number;
  /** Rain stands in the hollows of its floor. */
  puddles?: boolean;
  /** Held in the hand: never vanishes in the dark. */
  held?: boolean;
  /** The light of lamps that are not there: what a room is lit by as a whole, which costs next to nothing. Of several, the attribute `lamp` says which. */
  lamp?: { value: THREE.Color | THREE.Color[] };
  /** Neither sun nor moon get to it. */
  sunless?: boolean;
  vertexColors?: boolean;
  flat?: boolean;
  side?: THREE.Side;
}

export type SurfaceMaterial = THREE.MeshStandardMaterial;

export function surfaceMaterial({ map = null, color = '#fff', of, fixed, moves, detail = 1, wear = 1, reflect = 1, puddles, held, lamp, sunless, vertexColors = true, flat = true, side = THREE.FrontSide }: SurfaceOptions = {}) {
  const m = new THREE.MeshStandardMaterial({ map, color, vertexColors, flatShading: flat, side });
  Object.assign((m.defines ??= {}), { DETAIL: detail.toFixed(3), REFLECT: reflect.toFixed(3), WEAR: wear.toFixed(3) }, fixed && { PLACE_WORLD: '' }, moves && { OWN_SPOT: '' }, puddles && { PUDDLES: '' }, held && { HELD: '' }, lamp && { LAMPLIT: '' }, Array.isArray(lamp?.value) && { LAMPS: lamp.value.length }, sunless && { SUNLESS: '' }, of && { MADE_OF: surfaceId(of) });
  m.onBeforeCompile = lamp ? (s) => { weave(s); s.uniforms.lampLight = lamp; } : weave;
  m.customProgramCacheKey = () => `${m.onBeforeCompile}${look.plain}${look.lean}`;
  return m;
}

// The one pattern of the plain look: without its stones the car park is a bare sheet of one colour. No two rows have stones of the same length.
const PAVED_PARS = /* glsl */`#if defined(PUDDLES) && !defined(MADE_OF)
  flat varying float vPaved; varying vec2 vGround;
`;
const PAVED_VERTEX = /* glsl */`#if defined(PUDDLES) && !defined(MADE_OF)
  vPaved = 1.0 - min(abs(surf - ${surfaceId('cobble')}.0), 1.0); vGround = (modelMatrix * vec4(position, 1.0)).xz;
#endif`;
const PAVED = /* glsl */`#if defined(PUDDLES) && !defined(MADE_OF)
  vec2 laid = vGround * vec2(3.1, 4.6) + 0.08 * sin(vGround.yx * vec2(1.3, 1.9)), blur = fwidth(laid);
  if (vPaved > 0.5) {
    float row = floor(laid.y), any = fract(sin(row * 12.9898) * 437.585); laid.x = laid.x * (0.8 + 0.4 * any) + any * 7.0;
    vec3 one = fract(vec3(floor(laid.x), row, floor(laid.x)) * vec3(0.1031, 0.1030, 0.0973)); one += dot(one, one.yzx + 33.33);
    vec2 side = abs(fract(laid) - 0.5), gap = smoothstep(vec2(0.45, 0.43) - blur, vec2(0.45, 0.43) + blur, side);
    diffuseColor.rgb *= mix((0.74 + 0.24 * fract((one.x + one.y) * one.z)) * (1.0 - 0.4 * max(gap.x, gap.y)), 0.77, clamp(max(blur.x, blur.y) * 1.6 - 0.35, 0.0, 1.0)); // from afar only their colour is left
  }
#endif`;

/** Puts all of the above into the shader of a material. */
export function weave(s: THREE.WebGLProgramParametersWithUniforms) {
  Object.assign(s.uniforms, shared); // for the plain look as well: three.js keeps them when it goes back to a shader it has already built
  if (look.plain) {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.lambert, simple = '#undef STANDARD\n'; // which the material defines, and which asks for more than this has
    s.vertexShader = simple + vertexShader.replace('#include <common>', `#include <common>\n${PAVED_PARS}attribute float surf;\n#endif`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${PAVED_VERTEX}`);
    s.fragmentShader = simple + fragmentShader.replace('#include <common>', `#include <common>\n${PAVED_PARS}#endif`).replace('#include <color_fragment>', `#include <color_fragment>\n${PAVED}`);
    return;
  }
  if (look.lean) {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.lambert, simple = '#undef STANDARD\n';
    s.vertexShader = simple + vertexShader; s.fragmentShader = simple + fragmentShader;
  }
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX_PARS}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX}`);
  s.fragmentShader = s.fragmentShader
    .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${FRAGMENT_PARS}`)
    .replace('#include <color_fragment>', `#include <color_fragment>\n${look.lean ? LEAN_COLOR : FRAGMENT_COLOR}`)
    .replace('#include <roughnessmap_fragment>', FRAGMENT_ROUGH)
    .replace('#include <metalnessmap_fragment>', FRAGMENT_METAL)
    .replace('#include <normal_fragment_maps>', look.lean ? '' : FRAGMENT_NORMAL)
    // Nothing that is only lit gets this bright. What shines by itself does, and that is what the bloom goes by.
    .replace('#include <opaque_fragment>', `#ifdef LAMPLIT\n outgoingLight += diffuseColor.rgb * lampLight * (0.8 + 0.2 * dot(normal, viewMatrix[1].xyz));\n#endif\n#ifdef HELD\n outgoingLight += (diffuseColor.rgb * 0.055 + 0.006) * (0.5 + 0.5 * normal.y) + vec3(0.02, 0.025, 0.035) * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);\n#endif\noutgoingLight = min(outgoingLight - totalEmissiveRadiance, vec3(${LIT.toFixed(1)})) + totalEmissiveRadiance;\n#include <opaque_fragment>`)
    .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${look.lean ? '' : FRAGMENT_ENV}`);
}
