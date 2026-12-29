import * as THREE from 'three';
import { Rig, VARIANTS } from '/src/characters.ts';
import { HordeView } from '/src/horde.ts';
import { bakeSurfaces } from '/src/bake.ts';
import { shared } from '/src/surfaces.ts';
import { poseZombie } from '/src/sim/pose.ts';
import { TYPES } from '/src/sim/types.ts';
const TAU = Math.PI * 2, { sin, cos, max, min, abs } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x)), lerp = (a, b, k) => a + (b - a) * k, ease = (k) => k * k * (3 - 2 * k), seg = (t, a, b) => ease(clamp((t - a) / (b - a)));
/** valores ao longo do tempo: keys(t, [[0,a],[.3,b],...]) */
const keys = (t, ks) => { let v = ks[0][1]; for (let i = 1; i < ks.length; i++) v = lerp(v, ks[i][1], seg(t, ks[i - 1][0], ks[i][0])); return v; };
/** passo com apoio firme: pé anda reto para trás no chão e volta pelo ar */
const step = (ph, st = 0.55) => { const u = ((ph / TAU) % 1 + 1) % 1; if (u < st) return [1 - 2 * u / st, 0]; const v = (u - st) / (1 - st); return [-1 + 2 * ease(v), sin(Math.PI * v)]; };
const V = new THREE.Vector3();
/** abaixa ou levanta o quadril até o pé mais baixo tocar o chão */
function ground(r, sole, only) { r.root.updateMatrixWorld(true); let lo = 9; for (const s of [r.shinL, r.shinR]) for (const z of [-0.07, 0.16]) lo = min(lo, s.localToWorld(V.set(0, -sole, z)).y); lo /= r.root.scale.y; if (!only || lo < 0) r.hips.position.y -= lo; }
function hooves(r) { r.root.updateMatrixWorld(true); let lo = 9; for (const [s, y] of [[r.foreL, -0.57], [r.foreR, -0.57], [r.shinL, -0.53], [r.shinR, -0.53]]) lo = min(lo, s.localToWorld(V.set(0, y, 0.07)).y); lo /= r.root.scale.y; if (lo < 0) r.hips.position.y -= lo; }
const legs = (r, ph, S, knee, st, flex = 0.12) => { for (const [leg, shin, p] of [[r.legL, r.shinL, ph], [r.legR, r.shinR, ph + Math.PI]]) { const [x, l] = step(p, st); leg.rotation.x = -S * x - l * knee * 0.35 - flex; shin.rotation.x = l * knee + flex * 1.8; } };

// ---------- ideias ----------
function walkerIdea(r, z, ph, T, kind) {
  const s = sin(ph), c = cos(ph), n = sin(T * 1.7 + z.id * 2), j = sin(T * 5.3 + z.id) * max(0, sin(T * 1.1 + z.id * 3));
  legs(r, ph, 0.52, 0.95, 0.56);
  if (kind === 0) { // manco: perna dura arrastada, tomba para o lado bom
    r.legR.rotation.x *= 0.75; r.shinR.rotation.x = 0.05; r.legR.rotation.z = -0.2; r.legL.rotation.x -= 0.1; r.shinL.rotation.x += 0.15;
    r.torso.rotation.set(0.22 + c * 0.1, -0.2 + s * 0.16, 0.16 + s * 0.17); r.head.rotation.set(-0.1, 0.2, -0.35 - s * 0.12);
    r.armL.rotation.set(-1.25 - c * 0.12, 0, 0.12); r.foreL.rotation.set(-0.35 + s * 0.1, 0, 0); r.armR.rotation.set(-0.25 + c * 0.3, 0, -0.12); r.foreR.rotation.set(-0.15 + s * 0.14, 0, 0);
  } else if (kind === 1) { // curvado: braços pendurados balançam atrasados
    r.torso.rotation.set(0.62 + c * 0.05, s * 0.2, s * 0.08); r.head.rotation.set(-0.42 + j * 0.15, n * 0.25, 0.1);
    r.armL.rotation.set(-0.62 + sin(ph - 0.9) * 0.36, 0, 0.1); r.armR.rotation.set(-0.62 - sin(ph - 0.9) * 0.36, 0, -0.1); r.foreL.rotation.set(-0.12 + sin(ph - 1.7) * 0.14, 0, 0); r.foreR.rotation.set(-0.12 - sin(ph - 1.7) * 0.14, 0, 0);
  } else if (kind === 2) { // torto: pescoço caído, um braço recolhido
    r.torso.rotation.set(0.1 + c * 0.05, 0.42 + s * 0.12, -0.2 + s * 0.1); r.head.rotation.set(0.12, -0.3 + n * 0.1, -0.72 + j * 0.25);
    r.armL.rotation.set(-0.55 + c * 0.08, 0, -0.18); r.foreL.rotation.set(-1.75 + j * 0.3, 0, -0.35); r.armR.rotation.set(0.12 + sin(ph - 0.8) * 0.3, 0, -0.2); r.foreR.rotation.set(-0.3, 0, 0);
  } else { // faminto: se joga para a frente, tenta agarrar
    const g = sin(ph * 0.5 + 1), h = sin(ph * 0.5 + 2.6);
    r.torso.rotation.set(0.4 + c * 0.07, s * 0.24, s * 0.06); r.head.rotation.set(-0.5 + j * 0.2, -s * 0.2, j * 0.3);
    r.armL.rotation.set(-1.75 - g * 0.35, 0, 0.16); r.armR.rotation.set(-1.75 + h * 0.35, 0, -0.16); r.foreL.rotation.set(-0.5 + g * 0.45, 0, 0); r.foreR.rotation.set(-0.5 - h * 0.45, 0, 0);
  }
  ground(r, 0.45);
}
function bruteWalk(r, ph, T, hurt) {
  const lean = hurt ? 0.78 : 0.94, s = sin(ph), late = sin(ph - 0.7), thud = Math.pow(max(0, cos(2 * ph - 0.5)), 3);
  legs(r, ph, 0.6, 0.9, 0.52, 0.16);
  r.torso.rotation.set(lean + thud * 0.07, late * 0.24, -late * 0.13); r.head.rotation.set(-lean * 0.85 + sin(2 * ph - 1.4) * 0.07, -late * 0.2, late * 0.16);
  for (const [arm, fore, p, side] of [[r.armL, r.foreL, ph + Math.PI, 1], [r.armR, r.foreR, ph, -1]]) { const [x, l] = step(p, 0.55); arm.rotation.set(-lean - 0.4 * x - l * 0.25, 0, side * (0.16 + l * 0.2)); fore.rotation.set(-0.1 - l * 0.85, 0, -side * 0.1); }
  if (hurt) { // mão na ferida, perna arrastada
    r.armR.rotation.set(-0.15 + s * 0.06, 0, 0.28); r.foreR.rotation.set(-1.95, 0, 1.0); r.torso.rotation.z += -0.16 + s * 0.1; r.torso.rotation.y -= 0.22;
    r.legR.rotation.x *= 0.6; r.shinR.rotation.x *= 0.3; r.head.rotation.z += 0.2 + sin(T * 3) * 0.05; r.head.rotation.x += 0.18;
  }
  ground(r, 0.4); r.rock.visible = false;
}
function punchIdea(r, t, T) {
  const k = (...a) => keys(t, a), lean = 0.8, wob = sin((t - 0.6) * 16) * Math.exp(-(t - 0.6) * 6) * (t > 0.6 ? 1 : 0);
  r.rock.visible = false;
  r.torso.rotation.set(k([0, lean], [0.4, 0.42], [0.53, 0.84], [0.75, 0.88], [1.12, lean]) + wob * 0.08, k([0, 0], [0.4, -1.2], [0.54, 0.9], [0.72, 0.98], [1.12, 0]), k([0, 0], [0.4, -0.22], [0.54, 0.2], [1.12, 0]));
  r.head.rotation.set(-r.torso.rotation.x * 0.8, clamp(-r.torso.rotation.y * 0.8, -0.8, 0.8), 0);
  r.armR.rotation.set(k([0, -lean], [0.4, 1.05], [0.53, -2.05], [0.72, -1.75], [1.12, -lean]), 0, k([0, -0.16], [0.4, -0.75], [0.53, 0.12], [0.74, 0.5], [1.12, -0.16]));
  r.foreR.rotation.set(k([0, -0.18], [0.4, -1.75], [0.53, -0.02], [0.72, -0.2], [1.12, -0.18]), 0, 0);
  r.armL.rotation.set(k([0, -lean], [0.4, -1.35], [0.53, 0.35], [0.75, 0.3], [1.12, -lean]), 0, k([0, 0.16], [0.4, 0.4], [0.53, 0.6], [1.12, 0.16])); r.foreL.rotation.set(k([0, -0.18], [0.4, -0.35], [0.53, -1.0], [1.12, -0.18]), 0, 0);
  const a = k([0, 0], [0.4, 1], [0.53, 0], [1.12, 0]), b = k([0, 0], [0.38, 0], [0.53, 1], [0.8, 1], [1.12, 0]); // peso atrás, peso na frente
  r.legL.rotation.set(-0.15 - 0.35 * a - 0.95 * b, 0, 0.08); r.shinL.rotation.set(0.25 + 0.35 * a + 0.75 * b, 0, 0); r.legR.rotation.set(-0.15 - 0.45 * a + 0.55 * b, 0, -0.12); r.shinR.rotation.set(0.25 + 0.75 * a + 0.2 * b, 0, 0);
  r.hips.position.z = -0.12 * a + 0.3 * b; ground(r, 0.4);
}
function throwIdea(r, t) {
  const k = (...a) => keys(t, a), strain = (t > 0.2 && t < 0.5 ? 1 : 0) * sin(t * 90) * 0.025, sway = t > 0.7 && t < 0.92 ? sin(t * 40) * 0.03 : 0;
  const x = k([0, -0.8], [0.28, -1.2], [0.46, -1.12], [0.82, -3.05], [0.94, -3.2], [1.07, -1.05], [1.25, -0.75], [1.5, -0.8]);
  r.torso.rotation.set(k([0, 0.8], [0.28, 1.35], [0.46, 1.25], [0.82, -0.12], [0.94, -0.32], [1.07, 1.05], [1.22, 1.22], [1.5, 0.8]) + strain, 0, strain + sway);
  r.head.rotation.set(-r.torso.rotation.x * 0.7, 0, 0); const near = k([0, -0.16], [0.28, 0.12], [1.0, 0.12], [1.15, -0.25], [1.5, -0.16]);
  r.armL.rotation.set(x, 0, -near); r.armR.rotation.set(x, 0, near); r.foreL.rotation.set(k([0, -0.18], [0.28, 0], [1, 0], [1.2, -0.35], [1.5, -0.18]), 0, 0); r.foreR.rotation.copy(r.foreL.rotation);
  const sq = k([0, 0.1], [0.28, 1], [0.46, 0.95], [0.8, 0.12], [0.94, 0.3], [1.07, 0.35], [1.5, 0.1]), st = k([0, 0], [0.9, 0], [1.07, 1], [1.25, 1], [1.5, 0]);
  r.legL.rotation.set(-1.15 * sq - 0.5 * st, 0, 0.18 * sq); r.shinL.rotation.set(1.75 * sq - 0.1 * st, 0, 0); r.legR.rotation.set(-1.15 * sq + 0.7 * st, 0, -0.18 * sq); r.shinR.rotation.set(1.75 * sq, 0, 0);
  r.hips.position.z = -0.15 * sq + 0.35 * st; ground(r, 0.4);
  r.rock.visible = t > 0.2 && t < 1; const reach = r.dims.arm + 0.72; r.rock.position.set(0, r.dims.torso - 0.08 - cos(x) * reach, -sin(x) * reach); r.rock.rotation.set(x, 0.4, strain * 3);
}
function roarIdea(r, t) {
  const up = seg(t, 0, 0.4) * (1 - seg(t, 2.0, 2.4)), pound = seg(t, 0.45, 0.6) * (1 - seg(t, 1.3, 1.45)), roar = seg(t, 1.35, 1.55) * (1 - seg(t, 1.95, 2.3)), p = t * 15, L = max(0, sin(p)), R = max(0, -sin(p));
  const lean = lerp(0.8, -0.1, up) - roar * 0.2; r.rock.visible = false;
  r.torso.rotation.set(lean + pound * 0.06 * sin(p * 2), pound * 0.16 * sin(p), roar * sin(t * 47) * 0.015); r.head.rotation.set(-lean * 0.8 - roar * 0.5 - up * 0.1, roar * sin(t * 9) * 0.22, roar * sin(t * 38) * 0.05);
  const arm = (a, f, side, hit) => { a.rotation.set(lerp(-lean, -0.12, pound) + roar * -0.45, 0, side * (lerp(0.16, 0.62 - hit * 0.16, pound) + roar * 1.05)); f.rotation.set(lerp(-0.18, -1.95 - hit * 0.42, pound) - roar * 0.35, 0, -side * lerp(0.1, 0.75, pound)); };
  arm(r.armL, r.foreL, 1, L); arm(r.armR, r.foreR, -1, R);
  const w = 0.12 + up * 0.14; r.legL.rotation.set(-w * 1.4, 0, 0.22 * up); r.legR.rotation.set(-w * 1.4, 0, -0.22 * up); r.shinL.rotation.x = r.shinR.rotation.x = w * 2; ground(r, 0.4);
}
function bullRun(r, ph, fast) {
  const g = fast ? 1 : 0.85, pit = sin(ph + 0.9) * 0.13 * g + (fast ? 0.08 : 0), flex = sin(ph + 2.5) * 0.17 * g;
  const o = { p: r.hips.rotation.x, f: r.torso.rotation.x }; const d = pit - o.p, e = flex - o.f;
  r.hips.rotation.x = pit; r.torso.rotation.x = flex; r.hips.rotation.z = sin(ph) * 0.06; r.torso.rotation.z = -sin(ph - 0.6) * 0.07;
  for (const a of [r.armL, r.armR]) a.rotation.x -= d + e; for (const a of [r.legL, r.legR]) a.rotation.x -= d;
  for (const [leg, low, p, way] of [[r.armL, r.foreL, ph, 1], [r.armR, r.foreR, ph - 0.75, 1], [r.legL, r.shinL, ph + 2.7, -1], [r.legR, r.shinR, ph + 2.1, -1]]) { leg.rotation.x -= sin(p) * 0.2; low.rotation.x = Math.pow(max(0, cos(p)), 0.8) * (way > 0 ? 1.6 : -1.1); }
  r.hips.position.y += 0.07 * sin(ph - 1.2) * g; r.neck.rotation.x -= d + e; r.neck.rotation.x += sin(ph + 0.4) * 0.09 - 0.1; r.head.rotation.x -= sin(ph + 0.4) * 0.07 + sin(ph - 0.3) * 0.06;
  r.limb.rotation.x += sin(ph - 1) * 0.28; r.limb.rotation.z += sin(ph - 0.5) * 0.15; r.claw.rotation.x += sin(ph - 1.9) * 0.45; r.tail.rotation.x += sin(ph - 1.6) * 0.3; r.tail.rotation.z += sin(ph - 0.9) * 0.3; hooves(r);
}
function stompIdea(r, t) {
  const k = (...a) => keys(t, a), dp = k([0, 0], [0.17, 0.2], [0.42, -0.05], [0.7, -0.17], [1.1, -0.2], [1.3, 0.07], [1.42, 0.06], [2.1, 0]), up = seg(t, 0.3, 0.6) * (1 - seg(t, 1.12, 1.28)), hit = seg(t, 1.24, 1.31) * (1 - seg(t, 1.45, 2.05)), shiver = hit * sin((t - 1.3) * 34) * Math.exp(-max(0, t - 1.3) * 5);
  r.hips.rotation.x += dp; r.legL.rotation.x -= dp; r.legR.rotation.x -= dp; r.hips.rotation.y = up * sin(t * 5) * 0.12; r.torso.rotation.set(-0.13 * up + 0.1 * hit, 0, up * sin(t * 9.5) * 0.1 + shiver * 0.06);
  const heave = up * (0.16 + 0.1 * sin(t * 9)); r.legL.rotation.x -= heave; r.shinL.rotation.x -= heave * 1.3; r.legR.rotation.x += up * 0.14; // procura equilíbrio nas patas de trás
  r.neck.rotation.x += -0.22 * up - 0.38 * hit + shiver * 0.12; r.neck.rotation.y = up * sin(t * 7) * 0.32; r.head.rotation.x += -0.3 * up - 0.45 * hit; r.head.rotation.z = up * sin(t * 11) * 0.25;
  r.limb.rotation.z += up * sin(t * 13) * 0.4; r.claw.rotation.x += up * sin(t * 13 - 1) * 0.5 + hit * 0.5; r.tail.rotation.x += up * 0.5; r.tail.rotation.z += sin(t * 8) * 0.4 * up;
  for (const [a, f] of [[r.armL, r.foreL], [r.armR, r.foreR]]) { a.rotation.x -= 0.28 * hit; f.rotation.x += 0.55 * hit; } hooves(r);
}
function dizzyIdea(r, t) {
  const down = seg(t, 0, 0.16) * (1 - seg(t, 0.6, 1.05)), L = seg(t, 0, 0.14) * (1 - seg(t, 0.8, 1.15)), R = seg(t, 0, 0.12) * (1 - seg(t, 0.5, 0.85)), sway = sin(t * 7) * down, p = 0.5 * down;
  r.hips.rotation.set(p, 0, sway * 0.07); r.hips.position.y = r.dims.hip - 0.04 * down; r.torso.rotation.set(0.05 * down, 0, sway * 0.09);
  for (const [a, f, k] of [[r.armL, r.foreL, L], [r.armR, r.foreR, R]]) { a.rotation.x = -p - 0.05 * down - 0.35 * k; f.rotation.x = 1.75 * k; }
  r.legL.rotation.x = -p - 0.14 * down; r.legR.rotation.x = -p + 0.16 * down; r.shinL.rotation.x = r.shinR.rotation.x = 0; r.legL.rotation.z = 0.12 * down; r.legR.rotation.z = -0.16 * down;
  const shake = sin(t * 20) * seg(t, 0.8, 0.92) * (1 - seg(t, 1.12, 1.3)); r.neck.rotation.set(lerp(0.45, -0.38, down), sway * 0.45 + shake * 0.3, 0); r.head.rotation.set(lerp(-0.35, -1.2, down), 0, sway * 0.5 + shake * 0.35);
  r.limb.rotation.set(lerp(-0.95, 0.55, down), 0, -0.22 + shake * 0.4); r.claw.rotation.set(lerp(1.15, 0.6, down), 0, 0);
  r.root.updateMatrixWorld(true); let lo = 9; for (const [o, y] of [[r.foreL, -0.06], [r.foreR, -0.06], [r.foreL, -0.57], [r.foreR, -0.57], [r.shinL, -0.53], [r.shinR, -0.53]]) lo = min(lo, o.localToWorld(V.set(0, y, 0.05)).y / 3); r.hips.position.y -= lo;
}
function runnerIdea(r, ph, T) { // de quatro, aos saltos
  const s = sin(ph), fl = sin(ph + 0.6), body = 1.22 + fl * 0.2;
  r.hips.position.y = 0.66 + 0.1 * sin(ph - 0.9); r.hips.rotation.x = -fl * 0.12; r.torso.rotation.set(body, s * 0.08, sin(ph * 0.5) * 0.08); r.head.rotation.set(-body + 0.12, 0, sin(T * 9) * 0.1);
  for (const [a, f, d, side] of [[r.armL, r.foreL, 0, 1], [r.armR, r.foreR, 0.55, -1]]) { const q = ph - d; a.rotation.set(-body - 0.15 - sin(q) * 0.95, 0, side * 0.16); f.rotation.set(-0.12 - max(0, cos(q)) * 1.1, 0, 0); }
  for (const [l, k, d, side] of [[r.legL, r.shinL, 0, 1], [r.legR, r.shinR, 0.5, -1]]) { const q = ph + 2.6 - d; l.rotation.set(-0.45 - sin(q) * 0.95, 0, side * 0.14); k.rotation.set(0.7 + max(0, cos(q)) * 1.1 - sin(q) * -0.1, 0, 0); }
  ground(r, 0.45, true);
}
function bloaterIdea(r, ph, T) {
  const s = sin(ph), late = sin(ph - 0.8), later = sin(ph - 1.5), b = sin(2 * ph - 0.9);
  legs(r, ph, 0.36, 0.5, 0.58, 0.08); r.legL.rotation.z = 0.12; r.legR.rotation.z = -0.12; r.hips.rotation.z = -s * 0.09; r.hips.position.x = s * 0.07;
  r.torso.rotation.set(0.0 + b * 0.05, late * 0.2, -late * 0.13); r.torso.scale.set(1 + b * 0.045 + 0.02 * later, 1 - b * 0.05, 1 + b * 0.06); r.head.rotation.set(0.1 + b * 0.06, -late * 0.15, later * 0.24);
  r.armL.rotation.set(-0.2 - later * 0.35, 0, 0.5 + b * 0.12); r.armR.rotation.set(-0.2 + later * 0.35, 0, -0.5 - b * 0.12); r.foreL.rotation.set(-0.45 + sin(ph - 2.2) * 0.2, 0, -0.25); r.foreR.rotation.set(-0.45 - sin(ph - 2.2) * 0.2, 0, 0.25); ground(r, r.sole);
}
function flyerIdea(r, ph) { // desce forte e rápido, sobe recolhendo; ponta da asa atrasada
  const w = ph + 0.55 * cos(ph), b = sin(w), late = sin(w - 1.05), lift = max(0, cos(w)), pit = 0.62 + b * 0.09;
  r.hips.position.y = r.dims.hip - sin(w - 0.5) * 0.17; r.hips.rotation.x = pit; r.hips.rotation.z = sin(ph / 3) * 0.12; r.torso.rotation.set(0.1 - b * 0.1, 0, 0); r.head.rotation.set(-pit * 0.8 + b * 0.05, sin(ph / 3 + 1) * 0.25, 0);
  const sp = 1.5 + b * 0.95, tw = -pit - 0.35 - cos(w) * 0.35, f = -0.35 + late * -0.2 - lift * 0.55 + max(0, -late) * 0.35;
  r.armL.rotation.set(tw, 0, sp); r.armR.rotation.set(tw, 0, -sp); r.foreL.rotation.set(0, 0, f); r.foreR.rotation.set(0, 0, -f);
  r.legL.rotation.set(0.35 + sin(w - 1.4) * 0.22, 0, 0.1); r.legR.rotation.set(0.5 + sin(w - 1.8) * 0.22, 0, -0.1); r.shinL.rotation.x = 0.55 + sin(w - 2.2) * 0.25; r.shinR.rotation.x = 0.7 + sin(w - 2.5) * 0.25;
}
function spawnIdea(r, t, z) {
  const k = (...a) => keys(t, a); // uma mão, a outra, dois puxões, joelho, em pé
  const y = k([0, -1.95], [0.22, -1.72], [0.42, -1.45], [0.55, -1.38], [0.78, -0.72], [0.88, -0.75], [1.25, 0]), up = seg(t, 0.8, 1.35); r.root.position.y = y;
  r.torso.rotation.set(k([0, 0], [0.45, -0.1], [0.78, 0.75], [1.0, 0.85], [1.4, 0.2]), k([0, 0.35], [0.22, -0.3], [0.45, 0.3], [0.8, -0.1], [1.4, 0]), k([0, 0.2], [0.25, -0.2], [0.5, 0.15], [1.2, 0]));
  r.head.rotation.set(k([0, 0.2], [0.5, -0.5], [1, -0.7], [1.4, 0.05]), 0, k([0, 0.3], [0.5, -0.2], [1.4, 0.22]) + sin(t * 24) * 0.08 * (1 - up));
  r.armR.rotation.set(k([0, -2.9], [0.2, -3.1], [0.36, -2.2], [0.78, -1.2], [1.05, -0.9], [1.4, -1.1]), 0, -0.15); r.foreR.rotation.x = k([0, -0.1], [0.2, 0], [0.36, -0.9], [0.8, -0.1], [1.4, -0.35]);
  r.armL.rotation.set(k([0, -1.6], [0.25, -2.0], [0.42, -3.1], [0.56, -2.1], [0.8, -1.25], [1.05, -0.8], [1.4, -1.35]), 0, 0.15); r.foreL.rotation.x = k([0, -1.6], [0.42, 0], [0.56, -0.9], [0.8, -0.1], [1.4, -0.2]);
  const kn = seg(t, 0.72, 0.95) * (1 - seg(t, 1.05, 1.4)); r.legL.rotation.x = -1.35 * kn; r.shinL.rotation.x = 1.5 * kn; r.legR.rotation.x = 0.35 * kn; r.shinR.rotation.x = 0.8 * kn;
}
const flinch = (r, t) => { const a = t < 0 ? 0 : seg(t, 0, 0.06) * Math.exp(-max(0, t - 0.06) * 6.5); r.torso.rotation.x -= 0.42 * a; r.torso.rotation.y += 0.75 * a; r.torso.rotation.z += 0.18 * a; r.head.rotation.x += 0.3 * a; r.head.rotation.z -= 0.45 * a; r.armL.rotation.x += 1.0 * a; r.armL.rotation.z += 0.6 * a; r.foreL.rotation.x -= 0.6 * a; };

// ---------- clipes ----------
const P = (id, type, o = {}) => ({ id, type, state: 'chase', t: 0, pos: new THREE.Vector3(...(o.at ?? [0, 0, 0])), yaw: o.yaw ?? 0, gait: 0, phase: 0, climb: false, fall: 1, size: 1, speed: 2, health: 1, look: o.look ?? 0, ...o.z });
const RATE = { walker: 2.7, bloater: 2.7, runner: 2, brute: 1.5, bull: 0.9 };
/** anda parado no lugar com o chão correndo por baixo; `per` passos da ideia para cada `now` de hoje */
const walk = (type, v, now, per, idea, more = {}) => { const D = now * TAU / RATE[type]; return { type, dur: D / v, dist: D, v, list: more.list ?? [P(3, type)], pose(r, z, t, T, isIdea, i) { z.gait = z.speed = v; const off = (more.off ?? [0])[i % 9] ?? 0; z.phase = off + RATE[type] * v * t; poseZombie(r, z, T); if (isIdea) idea(r, z, off + TAU * per * t / (D / v), T, i); }, ...more }; };
const act = (type, state, len, lead, tail, idea, more = {}) => ({ type, dur: lead + len + tail, dist: 0, list: [P(3, type)], pose(r, z, t, T, isIdea) { const u = t - lead, on = u >= 0 && u < len; z.phase = 0.6; z.speed = 3; z.state = on ? state : 'chase'; z.t = on ? u : 0; poseZombie(r, z, T); if (isIdea) idea(r, clamp(u, 0, len), T, on, z); }, ...more });
const CLIPS = {
  andarilhos: walk('walker', 1.9, 2, 3, (r, z, ph, T, i) => walkerIdea(r, z, ph, T, i), { list: [P(1, 'walker', { at: [-1.5, 0, 0.5], look: 1 }), P(2, 'walker', { at: [-0.5, 0, -0.3], look: 5 }), P(3, 'walker', { at: [0.5, 0, 0.4], look: 9 }), P(4, 'walker', { at: [1.5, 0, -0.2], look: 2 })], off: [0, 1.7, 3.6, 5], cam: [1.9, 1.75, 4.9, 0, 0.88, 0, 42] }),
  brutamontes_andando: walk('brute', 3.4, 2, 3, (r, z, ph, T) => bruteWalk(r, ph, T), { cam: [5.6, 1.7, 2.6, 0, 1.1, 0.1, 40] }),
  brutamontes_ferido: walk('brute', 2.4, 2, 3, (r, z, ph, T) => bruteWalk(r, ph, T, true), { cam: [-3.2, 1.9, 5.0, 0, 1.15, 0, 42] }),
  brutamontes_soco: act('brute', 'punch', 1.15, 0.35, 0.4, (r, t, T) => punchIdea(r, t, T), { cam: [-4.6, 2, 3.9, 0, 1.2, 0.5, 44], hit: 0.5 }),
  brutamontes_pedra: act('brute', 'throw', 1.5, 0.3, 0.4, (r, t) => throwIdea(r, t), { cam: [5.8, 2.2, 3.6, 0, 1.95, 0.3, 52], hit: 1 }),
  brutamontes_rugido: act('brute', 'chase', 2.4, 0.2, 0.3, (r, t) => roarIdea(r, t), { cam: [2.2, 1.7, 5.4, 0, 1.45, 0, 44] }),
  touro_correndo: walk('bull', 6.5, 2, 2, (r, z, ph) => bullRun(r, ph, false), { cam: [12.5, 3.2, 3.6, 0, 2.4, 0.9, 42] }),
  touro_pisada: act('bull', 'stomp', 2.1, 0.25, 0.35, (r, t) => stompIdea(r, t), { cam: [13.5, 3.4, 6.5, 0, 3.3, 0.4, 46], hit: 1.3 }),
  touro_tonto: act('bull', 'recover', 1.3, 0, 0.8, (r, t) => dizzyIdea(r, t), { cam: [10.5, 3.6, 7.5, 0, 2.0, 1.2, 42], from: 'charge' }),
  saltador: walk('runner', 5.4, 3, 3, (r, z, ph, T) => runnerIdea(r, ph, T), { cam: [3.6, 1.2, 2.4, 0, 0.72, 0, 40] }),
  inchado: walk('bloater', 1.5, 1, 1, (r, z, ph, T) => bloaterIdea(r, ph, T), { cam: [1.6, 1.7, 4.2, 0, 1.05, 0, 44] }),
  harpia: { type: 'flyer', dur: 6 * Math.PI / 10, dist: 7, v: 3.7, list: [P(3, 'flyer', { at: [0, 1.3, 0] })], pose(r, z, t, T, i) { z.phase = t * 10; z.gait = z.speed = 5; poseZombie(r, z, T); if (i) flyerIdea(r, t * 10); }, cam: [2.7, 2.6, 4.2, 0, 2.15, 0, 44] },
  nascendo: { type: 'walker', dur: 2.0, dist: 0, list: [P(3, 'walker', { look: 5 })], pose(r, z, t, T, i) { z.state = t < 1.05 ? 'spawn' : 'chase'; z.t = t; z.phase = 0.5; z.speed = 2; poseZombie(r, z, T); if (i && t < 1.05) spawnIdea(r, t * 1.333, z); }, cam: [1.7, 1.25, 3.3, 0, 0.75, 0, 42] },
  tiro: walk('walker', 1.9, 2, 3, (r, z, ph, T, i) => { }, { cam: [1.9, 1.6, 3.4, 0, 0.95, 0, 40], shots: [0.45, 1.5] }),
};
{ const c = CLIPS.tiro, p = c.pose; c.pose = (r, z, t, T, idea, i) => { p(r, z, t, T, idea, i); r.heat = 0; for (const s of c.shots) { if (t >= s) r.heat = max(r.heat, 1 - (t - s) * 7); if (idea) flinch(r, t - s); } }; }

const W = 640, H = 480, R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setSize(W, H); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.15; document.body.append(R.domElement);
bakeSurfaces(R); shared.envHigh.value.set('#5d6f86'); shared.envLow.value.set('#8d8f8c'); shared.envFloor.value.set('#2b2a26');
const scene = new THREE.Scene(); scene.background = new THREE.Color('#39434c'); scene.fog = new THREE.Fog('#39434c', 14, 34); scene.add(new THREE.HemisphereLight('#c3d4ea', '#5b5144', 1.5));
const sun = new THREE.DirectionalLight('#ffe3bd', 3.4), rim = new THREE.DirectionalLight('#9cc4ff', 1.6); sun.position.set(6, 10, 7); rim.position.set(-6, 6, -8); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, far: 40 }); sun.shadow.bias = -0.0008; scene.add(sun, rim);
const tile = document.createElement('canvas'); tile.width = tile.height = 128; { const x = tile.getContext('2d'); x.fillStyle = '#6c706b'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#5d615c'; x.fillRect(0, 0, 128, 64); x.fillStyle = '#4a4e4a'; x.fillRect(0, 0, 128, 3); x.fillRect(0, 64, 128, 3); }
const tex = new THREE.CanvasTexture(tile); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const horde = new HordeView(); horde.far = 99; horde.shade = 99; scene.add(horde.group); const cam = new THREE.PerspectiveCamera(42, W / H, 0.1, 80);
const color = (i) => ({ skin: new THREE.Color(1.05 - i * 0.06, 1, 0.95 + i * 0.03), cloth: new THREE.Color().setHSL((i * 0.29) % 1, 0.2, 0.75).multiplyScalar(1.4), blood: new THREE.Color('#5a0d0c'), offset: i * 2.1, dirt: 0.35 + i * 0.1, bulk: 1 });
window.nomes = Object.fromEntries(Object.entries(CLIPS).map(([k, c]) => [k, c.dur]));
const out = document.createElement('canvas'); out.width = W * 2; out.height = H; const x = out.getContext('2d');
export { R, W, H, scene, cam, horde, floor, tex, out, x, color, CLIPS, P, keys, seg, clamp, lerp, ease, poseZombie, Rig, VARIANTS, sun };
