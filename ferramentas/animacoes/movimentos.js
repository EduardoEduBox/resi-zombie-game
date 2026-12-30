import * as THREE from 'three';
import { R, W, H, scene, cam, horde, floor, tex, out, x, color, P, keys, seg, clamp, lerp, poseZombie, Rig, VARIANTS } from './palco.js';
import { Body, MOVES } from './corpo.js';
import { Bull } from './bicho.js';
const { sin, cos, PI, max, min, abs, floor: fl } = Math, TAU = PI * 2, pool = {}, V = (x, y, z) => new THREE.Vector3(x, y, z);
const body = (kind, v, key) => { const b = (pool[key] ??= (() => { const b = kind === 'bull' ? new Bull(v) : new Body(kind, v); scene.add(b.group); return b; })()); b.group.visible = true; b.group.position.set(0, 0, 0); b.group.rotation.set(0, 0, 0); return b; };
const chain = (t, list) => { const o = []; let left = 1; for (let i = list.length - 1; i >= 0; i--) { const [name, from, rate, start = 0, fade = 0.15] = list[i]; if (t < from && i) continue; const k = i ? seg(t, from, from + fade) * left : left; if (k > 0.001) o.push([name, start + (t - from) * rate, k, name + i]); left -= k; if (left <= 0.001) break; } return o; };
const hash = (i, s) => { const v = sin(i * 127.1 + s * 311.7) * 43758.5453; return (v - fl(v)) * 2 - 1; };
/** solavancos: fica parado e muda de repente; N valores que se repetem a cada volta */
const jit = (t, dur, N, s, snap = 0.18) => { const u = t / dur * N, i = fl(u), f = u - i, a = hash(((i - 1) % N + N) % N, s), b = hash(((i % N) + N) % N, s); return lerp(a, b, seg(f, 0, snap)); };
const pulse = (x) => max(0, sin(x)) ** 3, step = (ph, st) => { const u = ((ph / TAU) % 1 + 1) % 1; if (u < st) return [1 - 2 * u / st, 0]; const v = (u - st) / (1 - st); return [-1 + 2 * v * v * (3 - 2 * v), sin(PI * v)]; };
const win = (t, a, b, c, d) => seg(t, a, b) * (1 - seg(t, c, d));
/** quanto anda, de verdade, uma volta da mistura */
const stride = (kind, key, mix) => { const b = body(kind, 0, key), N = 80; let s = 0, n = 0, was; for (let i = 0; i <= N; i++) { b.pose(mix(i / N * 0.999)); const f = ['l', 'r'].map((q) => b.at(`foot_${q}`)), m = f[0].y < f[1].y ? 0 : 1; if (was?.m === m) { s -= f[m].z - was.f[m].z; n++; } was = { m, f }; } return s / n * N; };
const D = (n) => MOVES[n].duration, runMix = (u) => [['Jog_Fwd_Loop', u * D('Jog_Fwd_Loop'), 0.8], ['Zombie_Walk_Fwd_Loop', u * D('Zombie_Walk_Fwd_Loop'), 0.2]], bcyc = stride('brute', 'b', runMix) / 3.4;
const catMix = (u) => [['Sprint_Loop', u * D('Sprint_Loop'), 1]], rcyc = stride('runner', 'r', catMix) / 5.4, fatMix = (u) => [['Zombie_Walk_Fwd_Loop', u * D('Zombie_Walk_Fwd_Loop'), 0.6], ['Walk_Loop', u * D('Walk_Loop'), 0.4]], fcyc = stride('bloater', 'f', fatMix) / 1.45, BC = 0.74;

// ---------- as pernas: cada pé pisa, fica parado no chão enquanto o corpo passa por cima, e só então dá o passo ----------
const leads = {}, lead = (kind, key, id, mix) => (leads[id] ??= (() => { const b = body(kind, 0, key); let best = -9, at = 0; for (let i = 0; i < 120; i++) { b.pose(mix(i / 120)); const d = b.at('foot_l').z - b.at('foot_r').z; if (d > best) { best = d; at = i / 120; } } return at; })());
const soleQ = (b) => (b.flat ??= (() => { const was = Object.entries(b.b).map(([k, o]) => [o, o.quaternion.clone()]); for (const [k, o] of Object.entries(b.b)) o.quaternion.copy(b.rest[k][1]); b.group.updateMatrixWorld(true); const g = b.group.getWorldQuaternion(new THREE.Quaternion()).invert(), q = ['l', 'r'].map((k) => g.clone().multiply(b.b[`foot_${k}`].getWorldQuaternion(new THREE.Quaternion()))), th = ['l', 'r'].map((k) => b.group.worldToLocal(b.at(`thigh_${k}`))), L = b.at('thigh_l').distanceTo(b.at('calf_l')) + b.at('calf_l').distanceTo(b.at('foot_l')); for (const [o, x] of was) o.quaternion.copy(x); b.group.updateMatrixWorld(true); return { q, x: abs(th[0].x), hip: b.group.worldToLocal(b.at('pelvis')).y, thigh: th[0].y, L: L / b.group.scale.x }; })());
const herm = (a, b, m, v) => { const v2 = v * v, v3 = v2 * v; return a * (2 * v3 - 3 * v2 + 1) + b * (3 * v2 - 2 * v3) + m * (v3 - 2 * v2 + v) + m * (v3 - v2); };
/** onde está o tornozelo, e quanto o pé inclina, numa parte da volta. C: quanto anda numa volta, st: parte da volta em que pisa */
function foot(o, p, back, front) {
  p = ((p % 1) + 1) % 1; const { C, st, lift, off = 0.75, on = 0.25, ahead = 0 } = o, half = C * st / 2, H = 0.1;
  const roll = (a, piv) => [piv - piv * cos(a) + H * sin(a), H * cos(a) + piv * sin(a)]; // o tornozelo quando o pé gira na ponta ou no calcanhar
  const stand = (q) => { const a = q < 0.16 ? -on * (1 - q / 0.16) ** 1.5 : off * seg(q, 0.52, 1) ** 1.25, [z, y] = roll(a, a < 0 ? -back : front); return [half * (1 - 2 * q) + ahead + z, y, a]; };
  if (p < st) return stand(p / st);
  const v = (p - st) / (1 - st), A = stand(1), B = stand(0), m = -C * (1 - st); return [herm(A[0], B[0], m, v), lerp(A[1], B[1], seg(v, 0, 1)) + lift * sin(PI * v ** 0.85), lerp(A[2] + 0.25 * sin(PI * min(1, v * 2)), B[2], seg(v, 0.15, 0.95))];
}
/** dá o passo. u: voltas; o.lame: quanto manca da direita, sem arrastar */
function stepping(b, u, o) {
  const f = soleQ(b), s = b.group.scale.x, big = b.L.big, back = big ? 0.12 : 0.07, front = big ? 0.24 : 0.17, { lame = 0, wide = 1, sway = 0.03, bob = 0.02, yaw = 0.12, tip = 0.05, out = 0.12, run = false } = o, lap = fl(u + 1e-6);
  const legs = (u) => [['l', 1, 0], ['r', -1, 0.5 - lame * 0.05]].map(([k, m, d]) => { const p = u + d, e = k === 'r' ? { ...o, C: o.C / s, lift: o.lift * (1 - 0.3 * lame), off: (o.off ?? 0.75) * (1 - 0.35 * lame) } : { ...o, C: o.C / s }; return [k, m, ...foot(e, p, back, front)]; });
  const hipAt = (u, drop) => f.thigh - drop + (run ? -1 : 1) * bob * -cos(2 * TAU * (u + (run ? 0 : -0.02))) - lame * 0.02 * max(0, cos(TAU * (u + 0.25))), far = 0.985 * f.L;
  const drop = (o.drop ??= {})[b.L.scale] ??= (() => { let d = o.crouch ?? 0.015; for (let i = 0; i < 90; i++) for (const [, , z, y] of legs(i / 90)) d = max(d, hipAt(i / 90, 0) - y - Math.sqrt(max(0, far * far - z * z - 0.004))); return d; })();
  const c = cos(TAU * (u - o.st / 2)), P = b.b.pelvis; b.up = 0; b.group.position.y = 0; b.group.updateMatrixWorld(true);
  P.position.copy(P.parent.worldToLocal(b.group.localToWorld(V(c * sway, f.hip - f.thigh + hipAt(u, drop), 0)))); P.updateMatrixWorld(true); b.turn('pelvis', 0, -yaw * cos(TAU * u), tip * c);
  const g = b.group.getWorldQuaternion(new THREE.Quaternion()), wob = (n) => hash(((lap % 6) + 6) % 6, n) * 0.012;
  legs(u).forEach(([k, m, z, y, a], i) => { const F = b.b[`foot_${k}`], x = m * f.x * wide, T = b.group.localToWorld(V(x, y, z)); b.ik(b.b[`thigh_${k}`], b.b[`calf_${k}`], F, T, V(m * (o.knee ?? 0.12), 0, 1)); const q = g.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(a, m * out, 0, 'YXZ'))).multiply(f.q[i]); F.quaternion.copy(F.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q)); F.updateMatrixWorld(true); });
}

// ---------- andarilhos: quatro jeitos de ser ----------
const WD = 1.3333 / 1.7 * 6;
const WHO = [
  { nome: 'faminto', look: 1, go(b, t, s) { // quer morder já: braços à frente, investidas, dentes batendo
    const g = pulse(s * 0.5), bite = abs(sin(t / WD * TAU * 9)); b.turn('spine_01', -0.03 + g * 0.1); b.turn('spine_02', -0.03 + g * 0.08, sin(s) * 0.08); b.turn('neck_01', -0.12 + g * 0.08); b.turn('Head', -0.12 - g * 0.1, 0, sin(s * 0.5) * 0.14); b.settle();
    b.reach('l', b.pt('l', 0.26 + 0.05 * sin(s), 1.08 + 0.12 * sin(s * 1.5), 0.6 + g * 0.24), 0.95); b.reach('r', b.pt('r', 0.24, 1.0 + 0.14 * sin(s * 1.5 + 2), 0.5 + g * 0.3), 0.95); b.jaw(0.1 + 0.6 * bite * (0.45 + g)); } },
  { nome: 'quebrado', look: 5, go(b, t, s) { // perna dura arrastada, braço morto pendurado, tomba a cada passo
    const c = cos(s + 0.4); b.turn('spine_01', -0.04, 0.08, 0.1 + c * 0.09); b.turn('spine_02', -0.03, 0.08, 0.07 + c * 0.06); b.turn('neck_01', -0.12, 0, -0.14 - c * 0.07); b.turn('Head', -0.12, 0.08, -0.18 - c * 0.09);
    b.turn('upperarm_l', 0.25 + sin(s - 0.9) * 0.35, 0, 0.1); b.turn('lowerarm_l', 0.35 + sin(s - 1.7) * 0.3); b.settle(); b.reach('r', b.pt('r', 0.16, 0.98, 0.2), 0.9, [0.8, 0.1, -0.6]); b.jaw(0.22 + 0.06 * c); } },
  { nome: 'espasmos', look: 6, go(b, t, s) { // trava e destrava: a cabeça pula de um lado para o outro
    const a = jit(t, WD, 7, 1, 0.3), c = jit(t, WD, 7, 2, 0.3), d = jit(t, WD, 5, 3, 0.4), e = jit(t, WD, 5, 4, 0.4), tr = 0; b.turn('spine_01', -0.04, d * 0.07); b.turn('spine_02', -0.03 + e * 0.05, d * 0.12, e * 0.07); b.turn('neck_01', -0.1 + c * 0.06, a * 0.2, c * 0.14); b.turn('Head', -0.1 + tr, a * 0.32, c * 0.28 + tr);
    b.turn('clavicle_l', 0, 0, max(0, e) * 0.35); b.turn('clavicle_r', 0, 0, -max(0, -e) * 0.35); b.settle(); b.reach('l', b.pt('l', 0.28 + d * 0.05, 1.08 + a * 0.08, 0.3 + c * 0.05), 0.8); b.reach('r', b.pt('r', 0.34 + c * 0.04, 0.88 + e * 0.08, 0.12 - sin(s) * 0.12), 0.7); b.jaw(0.15 + 0.35 * max(0, a)); } },
  { nome: 'pescoço mole', look: 3, go(b, t, s) { // peito para a frente, cabeça caída para trás, balança como boneco
    const w = sin(s - 0.7), q = sin(s * 0.5); b.turn('spine_01', -0.02, 0, w * 0.06); b.turn('spine_02', -0.03, w * 0.1, w * 0.05); b.turn('spine_03', 0, w * 0.08); b.turn('neck_01', 0.08 + sin(2 * s - 1) * 0.05, 0, 0.2 * w); b.turn('Head', 0.12 + sin(2 * s - 1.6) * 0.07, 0, 0.26 * sin(s - 1.3) + 0.06 * q);
    for (const [k, m] of [['l', 1], ['r', -1]]) { b.turn(`upperarm_${k}`, 0.05 + m * sin(s - 1) * 0.12, 0, m * 0.06); b.turn(`lowerarm_${k}`, -0.1 + m * sin(s - 1.8) * 0.12); } b.settle(); b.jaw(0.4 + 0.08 * w); } },
];
const STILL = [
  { nome: 'faminto', look: 1, go(b, t, s) { // quer morder já: braços à frente, investidas, dentes batendo
    const g = pulse(s * 0.5), bite = abs(sin(t / WD * TAU * 9)); b.turn('spine_01', -0.08 + g * 0.24); b.turn('spine_02', -0.05 + g * 0.12, sin(s) * 0.12); b.turn('neck_01', -0.38 + g * 0.2); b.turn('Head', -0.5 - g * 0.1, 0, sin(s * 0.5) * 0.18); b.settle();
    b.reach('l', b.pt('l', 0.26 + 0.05 * sin(s), 1.08 + 0.12 * sin(s * 1.5), 0.6 + g * 0.24), 0.95); b.reach('r', b.pt('r', 0.24, 1.0 + 0.14 * sin(s * 1.5 + 2), 0.5 + g * 0.3), 0.95); b.jaw(0.1 + 0.6 * bite * (0.45 + g)); } },
  { nome: 'quebrado', look: 5, go(b, t, s) { // perna dura arrastada, braço morto pendurado, tomba a cada passo
    const c = cos(s + 0.4); b.b.calf_r.quaternion.slerp(b.rest.calf_r[1], 0.85); b.b.thigh_r.quaternion.slerp(b.rest.thigh_r[1], 0.35); b.group.updateMatrixWorld(true); b.turn('thigh_r', 0, -0.35, -0.16); b.turn('spine_01', -0.14, 0.15, 0.2 + c * 0.17); b.turn('spine_02', -0.02, 0.12, 0.12 + c * 0.1); b.turn('neck_01', -0.35, 0, -0.3 - c * 0.1); b.turn('Head', -0.42, 0.1, -0.3 - c * 0.14);
    b.turn('upperarm_l', 0.25 + sin(s - 0.9) * 0.35, 0, 0.1); b.turn('lowerarm_l', 0.35 + sin(s - 1.7) * 0.3); b.settle(); b.reach('r', b.pt('r', 0.16, 0.98, 0.2), 0.9, [0.8, 0.1, -0.6]); b.jaw(0.22 + 0.06 * c); } },
  { nome: 'espasmos', look: 6, go(b, t, s) { // trava e destrava: a cabeça pula de um lado para o outro
    const a = jit(t, WD, 14, 1), c = jit(t, WD, 14, 2), d = jit(t, WD, 11, 3), e = jit(t, WD, 9, 4), tr = sin(t / WD * TAU * 60) * 0.035; b.turn('spine_01', -0.15, d * 0.14); b.turn('spine_02', -0.12 + e * 0.12, d * 0.25, e * 0.15); b.turn('neck_01', -0.25 + c * 0.12, a * 0.35, c * 0.25); b.turn('Head', -0.35 + tr, a * 0.55, c * 0.5 + tr);
    b.turn('clavicle_l', 0, 0, max(0, e) * 0.35); b.turn('clavicle_r', 0, 0, -max(0, -e) * 0.35); b.settle(); b.reach('l', b.pt('l', 0.3 + d * 0.1, 1.2 + a * 0.2, 0.22 + c * 0.1), 0.9); b.reach('r', b.pt('r', 0.36 + c * 0.1, 0.95 + e * 0.25, 0.1 + d * 0.2), 0.8); b.jaw(0.15 + 0.35 * max(0, a)); } },
  { nome: 'pescoço mole', look: 3, go(b, t, s) { // peito para a frente, cabeça caída para trás, balança como boneco
    const w = sin(s - 0.7), q = sin(s * 0.5); b.turn('spine_01', -0.34, 0, w * 0.08); b.turn('spine_02', -0.3, w * 0.2, w * 0.06); b.turn('spine_03', -0.22, w * 0.15); b.turn('neck_01', -0.3 + sin(2 * s - 1) * 0.08, 0, 0.35 * w); b.turn('Head', -0.3 + sin(2 * s - 1.6) * 0.12, 0, 0.45 * sin(s - 1.3) + 0.1 * q);
    for (const [k, m] of [['l', 1], ['r', -1]]) { b.turn(`upperarm_${k}`, 0.55 + m * sin(s - 1) * 0.3, 0, m * 0.12); b.turn(`lowerarm_${k}`, 0.45 + m * sin(s - 1.8) * 0.25); } b.settle(); b.jaw(0.62 + 0.1 * w); } },
];
const AT = [[-1.65, 0.3], [-0.55, -0.3], [0.55, 0.4], [1.65, -0.2]];
/** ataques: todos acertam em 0,45 s, como hoje */
const HIT = [
  (b, t, u) => { // agarra e morde
    const g = keys(u, [[0, 0], [0.3, 0.35], [0.45, 1], [0.95, 0.8], [1.35, 0]]), pull = win(u, 0.5, 0.62, 1.0, 1.3), lun = win(u, 0.22, 0.45, 0.95, 1.35), gn = pull * sin(u * 26); b.turn('spine_01', -0.12 * win(u, 0, 0.2, 0.22, 0.4) + 0.22 * lun - 0.1 + gn * 0.05); b.turn('spine_02', 0.16 * lun); b.turn('neck_01', -0.3 - 0.2 * lun + 0.35 * pull + gn * 0.12); b.turn('Head', -0.45 - 0.3 * lun + 0.3 * pull, gn * 0.25, gn * 0.3); b.group.position.z += 0.28 * lun; b.settle(); if (lun > 0) b.sink(0.1 * lun, 0.12 * lun);
    for (const k of ['l', 'r']) b.reach(k, b.pt(k, lerp(0.42, 0.2, g), 1.0, lerp(0.3, 0.98, g) - pull * 0.26), max(0.55 * seg(u, -0.4, 0), g)); b.jaw(0.15 + 0.8 * win(u, 0.15, 0.4, 0.46, 0.54) + pull * (0.3 + 0.3 * sin(u * 26))); },
  (b, t, u) => { // gira o tronco e chicoteia o braço morto
    const y = keys(u, [[0, 0], [0.3, -1], [0.47, 1], [0.7, 1.12], [1.25, 0]]), out = win(u, 0.12, 0.42, 0.6, 1.1), late = keys(u - 0.07, [[0, 0], [0.3, -1], [0.47, 1], [0.7, 1.12], [1.25, 0]]); b.turn('pelvis', 0, y * 0.3); b.turn('spine_01', 0.12, y * 0.35, 0.14); b.turn('spine_02', 0.1, y * 0.4, 0.1); b.turn('spine_03', 0.05, y * 0.3); b.turn('neck_01', -0.25, -y * 0.5, -0.3); b.turn('Head', -0.25, -y * 0.45, -0.25 + late * 0.25); b.settle();
    const a = 1.25 - late * 1.35 - 0.1; b.reach('l', b.pt('l', 0.27 + 0.6 * sin(a), 1.1 + out * 0.18, 0.62 * cos(a)), out, [0.3, -0.6, -0.5]); b.jaw(0.2 + 0.4 * out); },
  (b, t, u) => { // unhadas rápidas, uma atrás da outra
    const on = win(u, 0.08, 0.3, 1.0, 1.3), c = sin(u * 21 - 1.6), d = sin(u * 21 - 1.6 + PI), j = on * sin(u * 33); b.turn('spine_01', 0.2 * on, c * 0.2 * on); b.turn('spine_02', 0.12 * on, c * 0.28 * on, j * 0.05); b.turn('neck_01', -0.35, -c * 0.2 * on, j * 0.12); b.turn('Head', -0.45 + j * 0.08, -c * 0.2 * on, j * 0.22 + 0.2); b.group.position.z += 0.18 * on; b.settle();
    b.reach('l', b.pt('l', 0.18, 1.25 + 0.38 * c, 0.52 - 0.12 * c), max(0.4, on)); b.reach('r', b.pt('r', 0.18, 1.25 + 0.38 * d, 0.52 - 0.12 * d), max(0.4, on)); b.jaw(0.2 + on * (0.35 + 0.25 * c)); },
  (b, t, u) => { // joga a cabeça para trás e dá uma cabeçada
    const q = keys(u, [[0, 0], [0.32, -1], [0.46, 1], [0.7, 0.85], [1.35, 0]]), up = max(0, -q), dn = max(0, q), wob = u > 0.46 ? sin((u - 0.46) * 18) * Math.exp(-(u - 0.46) * 5) : 0; b.turn('spine_01', -0.3 * up + 0.36 * dn - 0.12); b.turn('spine_02', -0.3 * up + 0.3 * dn - 0.12); b.turn('spine_03', -0.25 * up + 0.2 * dn - 0.1); b.turn('neck_01', -0.35 * up + 0.12 * dn - 0.3, 0, wob * 0.4); b.turn('Head', -0.4 * up + 0.15 * dn - 0.3, 0, wob * 0.6); b.group.position.z += 0.3 * dn; for (const [k, m] of [['l', 1], ['r', -1]]) { b.turn(`upperarm_${k}`, 0.35 * dn + 0.4, 0, m * (0.3 * up + 0.35 * dn)); b.turn(`lowerarm_${k}`, 0.3); } b.settle(); b.jaw(0.55 + 0.35 * up - 0.4 * dn); },
];
// ---------- os outros ----------
function cat(b, t, T, dur) { // corre quase de quatro, sem parar de olhar em volta
  const u = t / rcyc, s = u * TAU, j = jit(t, dur, 9, 5), k2 = jit(t, dur, 7, 6), flex = sin(s * 2 + 0.6); b.pose(catMix(u - fl(u))); b.turn('spine_01', 0.42 + flex * 0.08, 0, sin(s) * 0.07); b.turn('spine_02', 0.28 + flex * 0.1, sin(s) * 0.12); b.turn('spine_03', 0.16); b.turn('neck_01', -0.6, j * 0.18); b.turn('Head', -0.62 - flex * 0.08, j * 0.4, k2 * 0.45); b.settle(); b.sink(0.2);
  for (const [k, off] of [['l', PI + 0.5], ['r', 0.5]]) { const [z, up] = step(s + off, 0.42); b.reach(k, b.pt(k, 0.2 + up * 0.08, 0.2 + up * 0.32, 0.62 + z * 0.36), 1, [0.5, 0.5, -0.8]); } b.hands(); b.jaw(0.25 + 0.25 * max(0, j));
}
const LEAP = 0.55, arc = (u) => { const k = clamp((u - 0.42) / LEAP); return [k, 5.2 * k - 2.6, 9.5 * LEAP * LEAP * k * (1 - k) * 0.95]; };
function pounce(b, t, u) {
  const [k, z, y] = arc(u), air = seg(u, 0.4, 0.5) * (1 - seg(u, 0.92, 1.0)), pre = win(u, -0.1, 0.22, 0.4, 0.47), wig = pre * sin(u * 34), land = win(u, 0.95, 1.02, 1.25, 1.75), sh = win(u, 1.15, 1.25, 1.55, 1.75) * sin(u * 38);
  b.pose(chain(t, [['Zombie_Idle_Loop', 0, 1]])); b.group.position.z = z;
  const low = max(pre, land), q = 1 - air; b.turn('pelvis', 0.75 * air, wig * 0.14, wig * 0.05); b.turn('spine_01', 0.35 + 0.35 * low - 0.35 * air); b.turn('spine_02', 0.25 + 0.2 * low - 0.35 * air); b.turn('neck_01', -0.55 - 0.15 * low - 0.35 * air, sh * 0.4); b.turn('Head', -0.55 - 0.2 * low - 0.25 * air, sh * 0.6, sh * 0.4 + wig * 0.1);
  if (air > 0) for (const [f, m] of [['l', 1], ['r', -1]]) { b.turn(`thigh_${f}`, air * (0.9 + m * 0.25 - 1.6 * seg(k, 0.6, 1))); b.turn(`calf_${f}`, air * (0.35 + 0.5 * seg(k, 0.55, 1))); }
  b.settle(y); if (q > 0.02) b.sink((0.2 + 0.26 * low) * q, -0.1 * low);
  const flat = max(0.55, low) * q; for (const f of ['l', 'r']) { b.reach(f, b.pt(f, 0.26 + 0.12 * land, 0.24 + 0.4 * (1 - max(low, 0.0)), 0.6 - 0.12 * pre + 0.15 * land), flat); b.reach(f, b.pt(f, 0.34 - 0.2 * seg(k, 0.5, 1), 1.32, 1.05), air, [0.6, 0.4, -0.3]); } if (y < 0.05) b.hands(); b.jaw(0.2 + pre * (0.25 + 0.2 * sin(u * 50)) + 0.75 * air);
}
function fat(b, t, T, dur) { // passa mal a cada passo: segura a barriga e quase vomita
  const u = t / fcyc, s = u * TAU, r = sin(s + 0.3), late = sin(s - 0.7), sick = pulse(t / dur * TAU - 0.9); b.pose(fatMix(u - fl(u))); stepping(b, u - lead('bloater', 'bakebloater', 'fat', fatMix), FAT); b.turn('spine_01', -0.16 + sick * 0.2, r * 0.06, r * 0.13); b.turn('spine_02', -0.08 + sick * 0.2, late * 0.1, late * 0.08); b.turn('neck_01', -0.15 + sick * 0.25, 0, -late * 0.2); b.turn('Head', -0.2 - sick * 0.1, 0, -late * 0.28 + 0.1); b.settle();
  b.belly(sin(2 * s - 1.2) * 0.075 - 0.02, sin(2 * s - 2) * 0.03 + 0.02, 1 + 0.03 * sin(t / dur * TAU * 3) + sick * 0.05, late * 0.16); b.reach('l', b.pt('l', 0.34, 1.12 + sin(2 * s - 1.2) * 0.05, 0.66), 1, [1, -0.2, -0.1]); b.reach('r', b.pt('r', lerp(0.78, 0.3, sick), lerp(0.95 + late * 0.08, 1.5, sick), lerp(0.15 - r * 0.22, 0.62, sick)), 0.9, [1, -0.1, -0.2]); b.jaw(0.15 + sick * 0.7 + 0.06 * r);
}
const GOO = new THREE.MeshBasicMaterial({ color: '#b7f23c' }), goo = Array.from({ length: 9 }, (_, i) => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(i ? 0.05 + (i * 37 % 5) * 0.012 : 0.17, 0), GOO); m.visible = false; scene.add(m); return m; });
function vomit(b, t, u) { // a barriga sobe em ondas até a garganta, e ele se joga para a frente
  const w = win(u, 0, 0.6, 0.76, 0.86), out = win(u, 0.78, 0.87, 1.1, 1.5), after = win(u, 1.15, 1.35, 1.7, 2.1), gag = win(u, 0.05, 0.2, 0.7, 0.8) * sin(u * 24), shake = out * sin(u * 60) * 0.03; b.pose([['Zombie_Idle_Loop', t]]); b.turn('spine_01', -0.28 - 0.16 * w + 0.4 * out + 0.12 * after + gag * 0.05); b.turn('spine_02', -0.22 - 0.12 * w + 0.26 * out + shake); b.turn('neck_01', -0.2 + 0.2 * w - 0.3 * out + 0.2 * after - gag * 0.1); b.turn('Head', -0.3 + 0.25 * w - 0.4 * out + 0.1 * after - gag * 0.12, after * sin(u * 16) * 0.25); b.settle(); b.sink(0.08 * w + 0.12 * out, -0.08 * w + 0.1 * out);
  b.belly(0.12 * w - 0.05 * out + gag * 0.04 + Math.exp(-max(0, u - 0.9) * 4) * (u > 0.9 ? sin((u - 0.9) * 22) * 0.08 : 0), 0.04 * w, 1 + 0.13 * w + gag * 0.03 - 0.12 * out, gag * 0.05);
  for (const k of ['l', 'r']) { const m = k === 'l' ? 0 : after; b.reach(k, b.pt(k, lerp(0.36, 0.8, out), lerp(1.12 + 0.12 * w, 0.95, out), lerp(0.62, 0.2, out)), 1, [1, -0.2, -0.1]); if (m) b.reach(k, b.pt(k, 0.05, 1.72, 0.42), m, [1, 0.1, 0]); } b.jaw(0.1 + 0.2 * w + 1.0 * out + 0.1 * after);
  const m0 = b.at('Head').add(V(0, 0, 0.35)); if (u < 0.87) goo.p = m0.clone(); goo.forEach((m, i) => { const q = u - 0.87 - i * 0.022; m.visible = q > 0 && q < 0.9; if (m.visible) { m.position.copy(goo.p).add(V(hash(i, 1) * 0.35 * q * (i ? 1 : 0), 1.8 * q - 4.9 * q * q, (6.2 - i * 0.55) * q)); m.scale.setScalar(1 + 0.15 * sin(q * 30 + i)); if (m.position.y < 0.03) m.visible = false; } });
}
function gorilla(b, t) { // junta, bate no peito e ruge
  const T0 = 0.35, beat = win(t, 0.55, 0.8, 1.75, 1.95), roar = win(t, 1.8, 2.05, 2.85, 3.25), up = win(t, 0.3, 0.75, 2.9, 3.35), g = win(t, 0.1, 0.35, 0.4, 0.7), slam = 0, w = (t - 0.62) * TAU * 3.4, sh = roar * sin(t * 47) * 0.02, hitv = beat * pulse(w * 2); b.pose([['Zombie_Idle_Loop', t]]);
  b.turn('spine_01', 0.2 * g - 0.42 * up - 0.1 * roar + sh); b.turn('spine_02', 0.16 * g - 0.36 * up - 0.12 * roar - hitv * 0.04, sin(t * 5.5) * 0.12 * roar + sin(w) * 0.1 * beat); b.turn('spine_03', 0.1 * g - 0.22 * up + sh, sin(w) * 0.06 * beat); b.turn('neck_01', -0.35 + 0.35 * up - 0.1 * roar - sh, sin(t * 5.5) * 0.2 * roar); b.turn('Head', -0.35 + 0.3 * up - 0.25 * roar + hitv * 0.08, sin(t * 5.5 - 0.5) * 0.3 * roar, sh * 3); b.settle(); b.sink(0.05 + 0.08 * g + 0.06 * roar);
  for (const [k, off] of [['l', 0], ['r', PI]]) { const c = 0.5 + 0.5 * cos(w + off), far = 1 - (1 - c) ** 3; b.reach(k, b.pt(k, lerp(0.44, 0.8, far), lerp(1.16, 1.12, far), lerp(0.46, 0.74, far)), beat, [1, -0.25, -0.1]); b.reach(k, b.pt(k, 1.28, 0.78 + sin(t * 47 + off) * 0.02, 0.42), roar, [1, 0.6, -0.4]); } b.hands(); b.jaw(0.12 + 0.35 * beat + 0.95 * roar + sh * 2);
}
function smash(b, t, u) { // os dois punhos no chão, no mesmo tempo do soco
  const up = win(u, 0, 0.34, 0.36, 0.5), hit = win(u, 0.38, 0.5, 0.8, 1.2), reb = u > 0.5 ? Math.exp(-(u - 0.5) * 9) * sin((u - 0.5) * 34) : 0; b.pose([['Zombie_Idle_Loop', t]]); b.turn('spine_01', -0.42 * up + 0.32 * hit + reb * 0.05); b.turn('spine_02', -0.4 * up + 0.24 * hit); b.turn('spine_03', -0.3 * up + 0.12 * hit); b.turn('neck_01', -0.35 + 0.15 * up - 0.25 * hit); b.turn('Head', -0.35 + 0.15 * up - 0.3 * hit, 0, reb * 0.2); b.group.position.z = 0.35 * hit; b.settle(max(0, 0.22 * win(u, 0.16, 0.34, 0.36, 0.48))); if (up < 0.5) b.sink(0.16 * hit + reb * 0.03, 0.05 * hit);
  for (const k of ['l', 'r']) { b.reach(k, b.pt(k, 0.26, 2.45, -0.1), up, [1, 0.1, -0.3]); b.reach(k, b.pt(k, 0.24, 0.36 + max(0, reb) * 0.12, 1.1), hit, [1, 0.4, -0.2]); } b.hands(); b.jaw(0.12 + 0.4 * up + 0.85 * hit);
}
function rage(b, t, dur) { // corre bufando, cabeça baixa, ombro na frente
  const u = t / bcyc, s = u * TAU, late = sin(s - 0.9), thud = max(0, cos(2 * s - 0.6)) ** 2, r = pulse(t / dur * TAU - 1); b.pose(runMix(u - fl(u))); stepping(b, u - lead('brute', 'bakebrute', 'big', runMix), BIG); b.turn('spine_01', 0.18 + thud * 0.07, late * 0.1, -late * 0.1); b.turn('spine_02', 0.18 + thud * 0.06, late * 0.16, -late * 0.06); b.turn('spine_03', 0.12, late * 0.06); b.turn('neck_01', -0.28 - thud * 0.05, -late * 0.18); b.turn('Head', -0.3 - thud * 0.1 - r * 0.2, -late * 0.12, late * 0.16); b.settle(); b.sink(0.05 + 0.06 * thud);
  for (const [k, off] of [['l', PI + 0.35], ['r', 0.35]]) { const [z, up] = step(s + off, 0.5); b.reach(k, b.pt(k, 0.62 + up * 0.18, 0.36 + up * 0.5, 0.55 + z * 0.55), 1, [1, 0.3, -0.5]); } b.hands(); b.jaw(0.12 + thud * 0.18 + r * 0.7);
}
const still = { FL: [0, 0.6], FR: [0, 0.56], HL: [0, -0.6], HR: [0, -0.54] };
function bullRun(b, t) { // galope torto: a coluna chicoteia, a cabeça bate solta e o braço cavalga
  const s = t / BC * TAU, r = 2.12 * BC * 0.4 / 2, f = (off, z0, lift = 0.3) => { const [z, up] = step(s + off, 0.4); return [up * lift, z0 + z * r]; }, w = (o) => sin(s + o); b.pose({ y: 0.99 + 0.07 * w(2.2), pitch: 0.13 * w(0.7), roll: 0.05 * w(0), s: [[0.13 * w(2.6), 0.05 * w(0.5)], [0.17 * w(2.4), 0.05 * w(0)], [0.1 * w(2.0), 0]], n: [[0.24 + 0.14 * w(1.3), 0.08 * w(0)], [0.08 + 0.14 * w(0.6), 0.1 * w(-0.6)], [0.02 + 0.14 * w(-0.1), 0.1 * w(-1.2)]], face: -0.25 + 0.5 * w(-0.7), spin: 0.35 * w(-1.5), tilt: 0.2 * w(-1), raise: -0.75 + 0.45 * w(0.4), hang: 0.5 + 0.8 * w(-0.4), sway: -0.2 + 0.2 * w(1), grip: 0.3 * w(0), tail: [0.7 + 0.2 * w(2), 0.25 * w(1.2), 0.3 * w(0.4)], wag: 0.2 * w(0.5), gut: 0.45 * w(1.4), feet: { FL: f(0, 0.62), FR: f(0.95, 0.62), HL: f(3.1, -0.42), HR: f(3.8, -0.42) } });
}
function bullBrace(b, t, u) { // escolhe a vítima: aponta, gira a cabeça aos estalos, e só então dispara
  const k = seg(u, 0, 0.4), last = seg(u, 1.6, 1.9), go = seg(u, 2.0, 2.18), sn = [0.45, 0.7, 0.95, 1.2].reduce((a, q) => a + seg(u, q, q + 0.07), 0) / 4, crack = [0.45, 0.7, 0.95, 1.2].reduce((a, q) => a + (u > q ? Math.exp(-(u - q) * 16) * sin((u - q) * 60) : 0), 0), paw = win(u, 0.35, 0.5, 1.45, 1.6), [pz, pu] = step(u * 9, 0.55), tr = k * (1 - go) * sin(t * 61) * (0.006 + 0.012 * last), run = max(0, u - 2.0);
  b.pose({ y: 1.03 - 0.07 * k - 0.14 * last * (1 - go), z: -0.55 - 0.2 * last * (1 - go) + tr, pitch: 0.12 * k + 0.05 * last - 0.12 * go, roll: tr * 2, yaw: tr, s: [[-0.12 * last, 0], [0.04 * k - 0.14 * last * (1 - go), 0], [0.06 * k, 0]], n: [[0.3 + 0.12 * k + 0.1 * last * (1 - go), sin(t) * 0.08 * (1 - k) + crack * 0.12], [0.08 * (1 - k), crack * 0.1], [0.02 - 0.25 * k, 0]], face: lerp(0.1, -1.32, k) + crack * 0.12, spin: sn * TAU + crack * 0.2, tilt: crack * 0.15,
    raise: lerp(lerp(-0.9, 1.15, seg(u, 0.1, 0.5)), -1.2, go) + tr * 3, hang: lerp(lerp(0.2, -1.5, seg(u, 0.25, 0.6)), 0.7, go), sway: -0.2 * (1 - k), grip: win(u, 0.8, 1, 1.7, 1.9) * sin(t * 15) * 0.35, tail: [0.2 + 0.5 * k, 0.2 * k, 0.2 * k], wag: sin(t * 5) * 0.3, gut: sin(t * 3) * 0.12, feet: { FL: [0, 0.72], FR: paw > 0.02 ? [pu * 0.3 * paw, lerp(0.6, 0.62 + pz * 0.3, paw)] : [0, 0.6], HL: [0, -0.62 - 0.12 * last], HR: [0, -0.54 - 0.12 * last] } });
  b.group.position.z = 0; if (run > 0) { const s0 = -0.6; bullRun(b, t - 2.0 + s0); b.group.position.z = 19 * run * run * 1.2; }
}
function bullStomp(b, t, u) { // empina com o corpo todo, abre o braço das costas, e desaba
  const k = keys(u, [[0, 0], [0.55, 1], [1.02, 1.08], [1.3, 0], [2.1, 0]]), hit = u > 1.3 ? Math.exp(-(u - 1.3) * 3.2) : 0, reb = hit * cos((u - 1.3) * 15), kick = k * sin(u * 15), wind = win(u, 0, 0.12, 0.14, 0.4), up = u > 0.12 && u < 1.29 ? min(1, k * 1.6) : 0, foot = (z, m) => (up > 0 ? [lerp(0, max(0.0, 1.55 * k - 0.35 + kick * m * 0.28), up), lerp(z, 0.35 + kick * m * 0.12, up)] : [0, z]);
  b.pose({ y: 1.03 - 0.1 * wind - 0.13 * k - 0.16 * reb, z: -0.55 - 0.12 * k, pitch: -0.78 * k + 0.08 * wind + 0.1 * hit, roll: kick * 0.05, s: [[-0.12 * k + 0.05 * reb, 0], [-0.16 * k + 0.08 * reb, kick * 0.08], [-0.1 * k, kick * 0.08]], n: [[0.3 - 0.1 * k + 0.35 * reb, kick * 0.1], [0.08 + 0.12 * k + 0.25 * reb, 0], [0.02 + 0.3 * k + 0.2 * reb, 0]], face: lerp(0.05, -0.75, k) + 0.9 * hit * sin((u - 1.3) * 13), spin: kick * 0.5 + hit * sin((u - 1.3) * 11) * 0.5, tilt: kick * 0.25, raise: lerp(-0.85, 0.35 + sin(u * 19) * 0.3, k) + 1.3 * hit, hang: lerp(0.2, -0.9 + sin(u * 19 - 1) * 0.6, k) + 1.0 * hit, sway: lerp(-0.2, -0.5, k), grip: kick * 0.6, tail: [0.2 + 0.7 * k, 0.3 * k, 0.3 * k], wag: sin(u * 9) * 0.35, gut: 0.4 * k + 0.7 * hit * sin((u - 1.3) * 14), feet: { FL: u < 1.3 ? foot(0.6, 1) : [0, 0.66], FR: u < 1.3 ? foot(0.56, -1) : [0, 0.6], HL: [0, -0.6], HR: [0, -0.5] } });
}
const HD = 2 * TAU / 10 * 2; // quatro batidas parada, depois o rasante
function harpy(r, z, t, T) { // pássaro nervoso: a cabeça salta, o corpo sobe na batida, grita antes de descer
  const u = t - HD, s = t * 10, hov = 1 - seg(u, 0, 0.2), sc = win(u, 0.05, 0.2, 0.5, 0.62), dive = seg(u, 0.6, 0.75), a = jit(t, HD, 8, 7, 0.12), c = jit(t, HD, 8, 8, 0.12), sw = sin(s), dn = max(0, cos(s));
  r.hips.position.y += hov * (-sw * 0.09); r.hips.rotation.x += hov * (0.1 * cos(s)) - sc * 0.35; r.torso.rotation.set(0.1 + hov * 0.1 * cos(s + 0.6) - sc * 0.3, hov * a * 0.1, 0); r.head.rotation.x += -0.1 + hov * c * 0.18 + sc * (-0.35 + sin(t * 70) * 0.06); r.head.rotation.y = hov * a * 0.95; r.head.rotation.z = hov * c * 0.6 + sc * sin(t * 70) * 0.08;
  if (hov > 0) for (const [A, F, m] of [[r.armL, r.foreL, 1], [r.armR, r.foreR, -1]]) { A.rotation.z = lerp(A.rotation.z, m * (1.6 + sw * 0.85), hov); F.rotation.z = lerp(F.rotation.z, m * (-0.35 + sin(s - 1.25) * 0.75), hov); A.rotation.x += hov * dn * -0.3; }
  if (sc > 0) for (const [A, m] of [[r.armL, 1], [r.armR, -1]]) A.rotation.z += m * sc * (0.15 + sin(t * 60) * 0.06); const cl = 0.35 * sin(t * 13); r.legL.rotation.x += hov * (-0.35 + cl * 0.6); r.legR.rotation.x += hov * (-0.15 - cl * 0.6); r.shinL.rotation.x += hov * cl; r.shinR.rotation.x -= hov * cl; r.torso.rotation.z = dive * 0.25 * sin((u - 0.6) * 4);
}
const old = (kind, z, pose) => ({ kind, z, pose }), one = (kind, id, o, pose) => [old(kind, P(id, kind, o), pose)], RUN = (v, rate, n, dur) => (z, t) => { z.gait = z.speed = v; z.phase = t / dur * n * TAU; };
const act = (state, lead, len, sp = 3) => (z, t) => { const u = t - lead; z.state = u > 0 && u < len ? state : 'chase'; z.t = max(0, u); z.speed = sp; z.phase = 0.6; };
const RD = rcyc * 6, FD = fcyc * 3, GD = bcyc * 5;
const SC = {
  andarilhos: { v: 1.7, dur: WD, cam: [1.5, 1.6, 5.2, 0, 0.88, 0, 41], hoje: WHO.map((w, i) => old('walker', P(i + 1, 'walker', { at: [AT[i][0], 0, AT[i][1]], look: w.look }), (z, t) => { z.gait = z.speed = 1.7; z.phase = i * 1.7 + t / WD * 4 * TAU; })), nova(t, T) { WHO.forEach((w, i) => { const b = body('walker', w.look, 'w' + i); b.group.position.set(AT[i][0], 0, AT[i][1]); const u = t / WD * 6 + i * 0.31; b.pose([['Zombie_Walk_Fwd_Loop', u * 1.3333]]); w.go(b, t, u * TAU); }); } },
  ataque: { v: 0, dur: 2.2, cam: [1.7, 1.6, 5.2, 0, 0.92, 0.2, 41], hoje: WHO.map((w, i) => old('walker', P(i + 1, 'walker', { at: [AT[i][0], 0, AT[i][1] * 0.5], look: w.look }), act('claw', 0.4, 0.95, 2))), nova(t, T) { WHO.forEach((w, i) => { const b = body('walker', w.look, 'w' + i); b.group.position.set(AT[i][0], 0, AT[i][1] * 0.5); b.pose([['Zombie_Idle_Loop', t + i * 0.4]]); HIT[i](b, t, t - 0.4); }); } },
  saltador: { v: 5.4, dur: RD, cam: [3.4, 1.2, 2.6, 0, 0.68, 0.1, 40], hoje: one('runner', 3, {}, RUN(5.4, 2, 3, RD)), nova(t, T) { cat(body('runner', 0, 'r'), t, T, RD); } },
  bote: { v: 0, dur: 2.5, cam: [6.6, 1.5, 0.9, 0, 0.95, 0.15, 47], hoje: one('runner', 3, {}, (z, t) => { const u = t - 0.4, [, pz, y] = arc(u); z.state = u < 0 ? 'chase' : u < 0.42 ? 'crouch' : u < 0.42 + LEAP ? 'leap' : u < 1.62 ? 'recover' : 'chase'; z.t = u < 0.42 ? max(0, u) : u < 0.42 + LEAP ? u - 0.42 : u - 0.42 - LEAP; z.pos.set(0, y, pz); z.speed = 5; z.phase = 0.6; }), nova(t, T) { pounce(body('runner', 0, 'r'), t, t - 0.4); } },
  inchado: { v: 1.45, dur: FD, cam: [1.9, 1.7, 4.4, 0, 1.08, 0, 42], hoje: one('bloater', 3, {}, RUN(1.45, 2, 2, FD)), nova(t, T) { fat(body('bloater', 0, 'f'), t, T, FD); } },
  vomito: { v: 0, dur: 2.7, cam: [3.9, 1.9, 3.4, 0, 1.05, 0.6, 43], hoje: one('bloater', 3, {}, act('vomit', 0.4, 1.5, 1.5)), nova(t, T) { vomit(body('bloater', 0, 'f'), t, t - 0.4); } },
  harpia: { v: 0, dur: HD + 1.7, cam: [3.7, 1.9, 5.4, 0, 1.85, 0.4, 41], hoje: one('flyer', 3, {}, (z, t) => { const u = t - HD, d = clamp((u - 0.6) / 1.0); z.state = u < 0 ? 'chase' : u < 0.6 ? 'poise' : 'swoop'; z.t = u < 0.6 ? max(0, u) : u - 0.6; z.gait = u < 0 ? 2.5 : 5; z.speed = 5; z.phase = t * 10; z.pos.set(0, 1.35 - 1.15 * sin(PI * d), -1.2 + 5.5 * d); }), get nova() { return null; }, extra: harpy },
  chefe_peito: { v: 0, dur: 3.6, cam: [2.0, 1.7, 5.6, 0, 1.45, 0, 43], hoje: one('brute', 3, {}, act('chase', 0, 0)), nova(t, T) { gorilla(body('brute', 0, 'b'), t); } },
  chefe_esmaga: { v: 0, dur: 2.2, cam: [4.9, 2.2, 3.6, 0, 1.55, 0.5, 49], hoje: one('brute', 3, {}, act('punch', 0.45, 1.15)), nova(t, T) { smash(body('brute', 0, 'b'), t, t - 0.45); } },
  chefe_correndo: { v: 3.4, dur: GD, cam: [4.4, 1.8, 4.6, 0, 1.2, 0.1, 40], hoje: one('brute', 3, {}, RUN(3.4, 1.5, 3, GD)), nova(t, T) { rage(body('brute', 0, 'b'), t, GD); } },
  touro_correndo: { v: 6.36, dur: BC * 4, cam: [12.5, 3.2, 4.6, 0, 2.5, 0.6, 43], hoje: one('bull', 3, {}, RUN(6.4, 0.9, 3, BC * 4)), nova(t, T) { bullRun(body('bull', 0, 't'), t); } },
  touro_mira: { v: 0, dur: 2.75, cam: [9.5, 3.4, 11.0, 0, 2.5, 1.2, 43], hoje: one('bull', 3, {}, (z, t) => { const u = t - 0.2; z.state = u < 0 ? 'chase' : u < 2 ? 'brace' : 'charge'; z.t = u < 2 ? max(0, u) : u - 2; z.speed = 6.5; z.gait = u > 2 ? 6.5 : 0; const r = max(0, u - 2); z.phase = r * 9; z.pos.z = 19 * r * r * 1.2; }), nova(t, T) { bullBrace(body('bull', 0, 't'), t, t - 0.2); } },
  touro_pisada: { v: 0, dur: 2.7, cam: [12.5, 3.4, 7.2, 0, 3.1, 0.2, 47], hoje: one('bull', 3, {}, act('stomp', 0.25, 2.1, 6)), nova(t, T) { bullStomp(body('bull', 0, 't'), t, clamp(t - 0.25, 0, 2.1)); } },
};
window.nomes = Object.fromEntries(Object.entries(SC).map(([k, c]) => [k, c.dur])); const rigs = {};
window.quadro = (id, t) => {
  const c = SC[id], T = 3 + t, [ex, ey, ez, ax, ay, az, fov] = c.cam; cam.position.set(ex, ey, ez); cam.lookAt(ax, ay, az); cam.fov = fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  const D = c.v * c.dur, big = id.startsWith('touro') ? 2.4 : 1.2, per = D ? D / max(1, Math.round(D / big)) : big; tex.repeat.set(120 / per, 120 / per); tex.offset.y = D ? ((c.v * t / per) % 1) : 0;
  for (const b of Object.values(pool)) b.group.visible = false; for (const m of goo) m.visible = false;
  const list = (idea) => c.hoje.map(({ kind, z, pose }, i) => { const d = (rigs[id + i] ??= { rig: new Rig(kind, { look: z.look, ownMaterial: false }), type: kind, variant: z.look % VARIANTS[kind], look: color(i), heat: 0, scars: [], dead: 0 }); d.rig.hips.rotation.set(0, 0, 0); pose(z, t, d); poseZombie(d.rig, z, T); if (idea) idea(d.rig, z, t, T); return d; });
  horde.draw(list(), cam, () => false); R.render(scene, cam); x.drawImage(R.domElement, 0, 0);
  horde.draw(c.extra ? list(c.extra) : [], cam, () => false); c.nova?.(t, T); R.render(scene, cam); x.drawImage(R.domElement, W, 0); x.fillStyle = '#0d1114'; x.fillRect(W - 1, 0, 3, H); return out.toDataURL('image/jpeg', 0.9);
};
window.notas = { bcyc, rcyc, fcyc }; window.pronto = true;

// ---------- grava tudo em quadros ----------
const idleB = (b) => { b.turn('neck_01', -0.35); b.turn('Head', -0.35); }, lift = (b, k) => { b.turn('neck_01', -0.36 * k); b.turn('Head', -0.44 * k); };
const ground2 = (b, base = 0, hands = true) => { b.group.position.y = base + b.up * b.L.scale; b.land(base); if (hands) b.hands(); };
function punch(b, t, u) {
  const st = seg(u, 0.25, 0.5) * (1 - seg(u, 0.85, 1.4)); b.group.position.set(0, 0, 0.35 * st); const tw = keys(u, [[0, 0], [0.32, 0.2], [0.5, 0.335], [0.62, 0.45], [0.8, 0.465]]);
  b.pose(chain(t, [['Zombie_Idle_Loop', 0, 1], ['Melee_Hook', 0.42, 0, 0, 0.16], ['Zombie_Idle_Loop', 1.25, 1, 0.65, 0.45]]).map((l) => (l[0] === 'Melee_Hook' ? [l[0], tw, l[2], l[3]] : l))); const load = seg(u, 0, 0.32) * (1 - seg(u, 0.36, 0.48));
  b.turn('spine_01', 0.12 - load * 0.12, -load * 0.18); b.turn('spine_02', 0.1, -load * 0.16); idleB(b); b.jaw(0.12 + 0.55 * seg(u, 0.3, 0.45) * (1 - seg(u, 0.8, 1.2))); ground2(b);
}
function lob(b, t, u) {
  const tw = keys(u, [[0.3, 0.0], [0.85, 0.27], [1.0, 0.35], [1.13, 0.52], [1.5, 1.1]]); b.pose(chain(t, [['Zombie_Idle_Loop', 0, 1], ['Farm_Harvest', 0.2, 1.1, 0.35, 0.25], ['OverhandThrow', 0.78, 0, 0, 0.3], ['Zombie_Idle_Loop', 1.75, 1, 0.2, 0.45]]).map((l) => (l[0] === 'OverhandThrow' ? [l[0], tw, l[2], l[3]] : l)));
  const down = seg(u, 0, 0.28) * (1 - seg(u, 0.42, 0.75)), strain = u > 0.2 && u < 0.5 ? sin(u * 95) * 0.02 : 0, hold = seg(u, 0.5, 0.85) * (1 - seg(u, 0.9, 1.0)); b.turn('spine_01', 0.12 * down + strain); b.turn('spine_02', 0.1 * down - 0.1 * hold); idleB(b); b.jaw(0.12 + 0.25 * down + 0.6 * seg(u, 0.88, 0.98) * (1 - seg(u, 1.2, 1.6))); ground2(b);
}
function rise(b, t, u) {
  b.pose(chain(u, [['LayToIdle', 0, 1.12, 0, 0.1], ['Zombie_Idle_Loop', 1.15, 1, 0, 0.45]])); const y = -0.42 * (1 - seg(u, 0, 0.5)); b.group.position.set(0, y, 0); lift(b, 0.9 * seg(u, 0.7, 1.05)); b.jaw(0.2 + 0.4 * seg(u, 0.2, 0.5) * (1 - seg(u, 0.8, 1.1))); ground2(b, y, false);
}
const manMix = (u) => { const g = (n) => (leads['z' + n] ??= lead('walker', 'bakewalker', 'raw' + n, (q) => [[n, q * D(n), 1]])), a = g('Walk_Loop'), z = g('Zombie_Walk_Fwd_Loop'); return [['Walk_Loop', (u + a) * D('Walk_Loop'), 0.7], ['Zombie_Walk_Fwd_Loop', (u + z) * D('Zombie_Walk_Fwd_Loop'), 0.3]]; };
const MAN = 1.62, PACE = [ // metros por volta, e o jeito de cada um
  { C: MAN, st: 0.5, ahead: -0.05, lift: 0.07, bob: 0.03, off: 1.1, sway: 0.03, yaw: 0.14 }, { C: MAN, st: 0.51, lift: 0.06, ahead: -0.05, bob: 0.03, off: 1.1, lame: 1, sway: 0.05, tip: 0.08, out: 0.2 },
  { C: MAN, st: 0.5, lift: 0.08, ahead: -0.05, bob: 0.03, off: 1.1, sway: 0.025, knee: 0.05, out: 0.02 }, { C: MAN, st: 0.52, lift: 0.05, ahead: -0.05, bob: 0.03, off: 1.1, sway: 0.055, tip: 0.07, wide: 1.25, out: 0.25 }];
const FAT = { C: 1.4, st: 0.57, bob: 0.03, lift: 0.05, wide: 1.15, sway: 0.075, tip: 0.1, yaw: 0.16, out: 0.3, off: 0.5, on: 0.2 }, BIG = { C: bcyc * 3.4, st: 0.46, lift: 0.1, crouch: 0.05, sway: 0.04, wide: 1.1, out: 0.2, yaw: 0.1, off: 0.7, knee: 0.3 }, CAT = { C: rcyc * 5.4, st: 0.3, lift: 0.1, crouch: 0.12, sway: 0, yaw: 0, tip: 0, wide: 1.2, run: true, bob: 0.015, on: 0, knee: 0.35, ahead: 0.02 };
const ID = D('Zombie_Idle_Loop'), LOOP = [['walker', 1.3333, 6], ['runner', 0, 6]], CLIPS = [];
const clip = (kind, name, dur, fps, loop, go) => CLIPS.push({ kind, name, dur, n: loop ? Math.round(dur * fps) : Math.round(dur * fps) + 1, loop, go });
WHO.forEach((w, i) => {
  clip('walker', `walk${i}`, WD, 26, true, (b, t) => { const u = t / WD * 6; b.pose(manMix(u)); stepping(b, u - lead('walker', 'bakewalker', 'man', manMix), PACE[i]); w.go(b, t, u * TAU); });
  clip("walker", `idle${i}`, ID * 3, 16, true, (b, t) => { b.pose([["Zombie_Idle_Loop", t]]); STILL[i].go(b, t / (ID * 3) * WD, t / (ID * 3) * TAU * 4); });
  clip('walker', `claw${i}`, 0.96, 30, false, (b, u) => { b.pose([['Zombie_Idle_Loop', u + 0.4 + i * 0.4]]); HIT[i](b, u + 0.4, u); });
});
for (const kind of ['walker', 'runner', 'bloater', 'brute']) clip(kind, 'rise', 1.1, 24, false, (b, u) => rise(b, u, u));
clip('runner', 'walk0', RD, 40, true, (b, t) => cat(b, t, t, RD)); clip('runner', 'idle0', ID, 14, true, (b, t) => { pounce(b, t, -1); b.group.position.z = 0; });
clip('runner', 'crouch', 0.42, 40, false, (b, u) => { pounce(b, u + 0.5, u); b.group.position.z = 0; }); clip('runner', 'leap', LEAP, 30, false, (b, x) => { const u = 0.42 + x, [, , y] = arc(u); pounce(b, u + 0.5, u); b.group.position.z = 0; b.group.position.y -= y; });
clip('runner', 'recover', 0.78, 30, false, (b, x) => { pounce(b, x + 1.47, 0.97 + x); b.group.position.z = 0; });
clip('bloater', 'walk0', fcyc * 3, 26, true, (b, t) => fat(b, t, t, fcyc * 3)); clip('bloater', 'idle0', ID, 14, true, (b, t) => vomit(b, t, -1)); clip('bloater', 'vomit', 2.0, 30, false, (b, u) => vomit(b, u + 0.4, u));
clip('brute', 'walk0', bcyc * 6, 26, true, (b, t) => rage(b, t, bcyc * 6)); clip('brute', 'idle0', ID, 14, true, (b, t) => smash(b, t, -1)); clip('brute', 'smash', 1.15, 30, false, (b, u) => smash(b, u + 0.45, u)); clip('brute', 'punch', 1.15, 30, false, (b, u) => punch(b, u + 0.45, u));
clip('brute', 'throw', 1.5, 30, false, (b, u) => lob(b, u + 0.35, u)); clip('brute', 'taunt', 3.4, 30, false, (b, t) => gorilla(b, t));
clip('bull', 'walk0', BC, 40, true, (b, t) => bullRun(b, t)); clip('bull', 'idle0', TAU, 9, true, (b, t) => bullBrace(b, t, -1)); clip('bull', 'brace', 2.0, 30, false, (b, u) => bullBrace(b, u, u - 1e-6)); clip('bull', 'stomp', 2.1, 30, false, (b, u) => bullStomp(b, u, u));
const HUMAN = { hips: 'pelvis', torso: 'spine_01', mid: 'spine_02', chest: 'spine_03', belly: 'belly', nape: 'neck_01', head: 'Head', jaw: 'jaw', claviL: 'clavicle_l', armL: 'upperarm_l', foreL: 'lowerarm_l', handL: 'hand_l', claviR: 'clavicle_r', armR: 'upperarm_r', foreR: 'lowerarm_r', handR: 'hand_r', legL: 'thigh_l', shinL: 'calf_l', footL: 'foot_l', legR: 'thigh_r', shinR: 'calf_r', footR: 'foot_r' };
const UP = { torso: 'hips', mid: 'torso', chest: 'mid', belly: 'torso', nape: 'chest', head: 'nape', jaw: 'head', claviL: 'chest', armL: 'claviL', foreL: 'armL', handL: 'foreL', claviR: 'chest', armR: 'claviR', foreR: 'armR', handR: 'foreR', legL: 'hips', shinL: 'legL', footL: 'shinL', legR: 'hips', shinR: 'legR', footR: 'shinR' };
const BULL = { hips: 'hips', torso: 't0', mid: 't1', chest: 't2', belly: 'gut', neck: 'n0', neck2: 'n1', neck3: 'n2', head: 'head', limb: 'limb', claw: 'claw', tail: 'tail0', tail2: 'tail1', tail3: 'tail2', armL: 'armL', foreL: 'foreL', armR: 'armR', foreR: 'foreR', legL: 'legL', shinL: 'shinL', legR: 'legR', shinR: 'shinR' };
const home = {}, Z = new THREE.Vector3(0, 0, 1), Q = () => new THREE.Quaternion();
window.assar = () => {
  const out = []; let worst = 0;
  for (const kind of ['walker', 'runner', 'bloater', 'brute']) { const b = new Body(kind, 0); b.group.updateMatrixWorld(true); const g = b.group.getWorldQuaternion(Q()).invert(); home[kind] = { q: Object.fromEntries(Object.entries(HUMAN).map(([k, n]) => [k, g.clone().multiply(b.b[n].getWorldQuaternion(Q())).invert()])), p: Object.fromEntries(Object.entries(HUMAN).map(([k, n]) => [k, b.group.worldToLocal(b.b[n].getWorldPosition(V(0, 0, 0)))])) }; }
  for (const { kind, name, dur, n, loop, go } of CLIPS) {
    const rows = []; for (let i = 0; i < n; i++) {
      const b = body(kind, 0, 'bake' + kind), s = b.group.scale.x; b.up = 0.035; go(b, i / (loop ? n : n - 1) * dur); b.group.updateMatrixWorld(true); const row = [], g = b.group.getWorldQuaternion(Q()).invert(), map = kind === 'bull' ? BULL : HUMAN, W = {}; let extra;
      if (kind === 'bull') { for (const k of Object.keys(map)) { const q = b.b[map[k]].quaternion.clone(); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); row.push(q.x, q.y, q.z); } const p = b.b.hips.position; extra = [p.x, p.y, p.z, b.group.position.y / s, b.group.position.z / s, 0, 0, 1]; }
      else {
        const h = home[kind]; for (const k of Object.keys(map)) { const q = g.clone().multiply(b.b[map[k]].getWorldQuaternion(Q())).multiply(h.q[k]); const side = /^(arm|fore|hand)(L|R)$/.exec(k); if (side) q.multiply(Q().setFromAxisAngle(Z, (side[2] === 'L' ? 1 : -1) * PI / 2)); W[k] = q; const l = UP[k] ? W[UP[k]].clone().invert().multiply(q) : q.clone(); if (l.w < 0) l.set(-l.x, -l.y, -l.z, -l.w); row.push(l.x, l.y, l.z); }
        const at = (k) => b.group.worldToLocal(b.b[map[k]].getWorldPosition(V(0, 0, 0))), p = at('hips'), be = at('belly').sub(at('torso')).applyQuaternion(W.torso.clone().invert()).sub(h.p.belly.clone().sub(h.p.torso)); extra = [p.x, p.y, p.z, b.group.position.y / s, b.group.position.z / s, be.y, be.z, b.b.belly.scale.x];
        // confere: a mão montada de novo pelos quadros está onde estava
        const x = p.clone(); for (const [a, c] of [['hips', 'torso'], ['torso', 'mid'], ['mid', 'chest'], ['chest', 'claviL'], ['claviL', 'armL'], ['armL', 'foreL'], ['foreL', 'handL']]) { const o = h.p[c].clone().sub(h.p[a]); if (a === 'armL' || a === 'foreL') o.applyAxisAngle(Z, -PI / 2); x.add(o.applyQuaternion(W[a])); } worst = max(worst, x.distanceTo(at('handL')));
      }
      row.push(...extra); rows.push(row.map((v) => +v.toFixed(5)));
    }
    out.push({ kind, name, dur, loop, rows });
  }
  return JSON.stringify({ worst, human: Object.keys(HUMAN), bull: Object.keys(BULL), out });
};
window.pronto2 = true;
