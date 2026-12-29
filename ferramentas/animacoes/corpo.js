// Corpo articulado novo: malha contínua, sobre o esqueleto do Quaternius (CC0), nas cores e no estilo do jogo.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { madeOf, merge, box } from '/src/lowpoly.ts';
import { template } from '/src/characters.ts';
import { TYPES } from '/src/sim/types.ts';
import { surfaceMaterial } from '/src/surfaces.ts';
const V = (x, y, z) => new THREE.Vector3(x, y, z), mix = (a, b, k) => a.clone().lerp(b, k);
const load = (u) => new GLTFLoader().loadAsync(u), fix = (n) => n.replace(/[.\s]/g, '');
const [two, one] = await Promise.all([load('/bx/ual2/UAL2_Standard.glb'), load('/bx/ual1/AnimationLibrary_Godot_Standard.glb')]);
// nomes do primeiro pacote para os do segundo
const NAME = { root: 'root', 'DEF-hips': 'pelvis', 'DEF-spine001': 'spine_01', 'DEF-spine002': 'spine_02', 'DEF-spine003': 'spine_03', 'DEF-neck': 'neck_01', 'DEF-head': 'Head' };
for (const [s, k] of [['L', 'l'], ['R', 'r']]) { Object.assign(NAME, { [`DEF-shoulder${s}`]: `clavicle_${k}`, [`DEF-upper_arm${s}`]: `upperarm_${k}`, [`DEF-forearm${s}`]: `lowerarm_${k}`, [`DEF-hand${s}`]: `hand_${k}`, [`DEF-thigh${s}`]: `thigh_${k}`, [`DEF-shin${s}`]: `calf_${k}`, [`DEF-foot${s}`]: `foot_${k}`, [`DEF-toe${s}`]: `ball_${k}` }); for (const f of ['index', 'middle', 'pinky', 'ring', 'thumb']) for (const n of [1, 2, 3]) NAME[`DEF-${f === 'thumb' ? '' : 'f_'}${f}0${n}${s}`] = `${f}_0${n}_${k}`; }
export const MOVES = {};
for (const [g, map] of [[one, NAME], [two, null]]) for (const c of g.animations) {
  const tracks = []; for (const t of c.tracks) { const i = t.name.lastIndexOf('.'), prop = t.name.slice(i + 1); let node = t.name.slice(0, i); if (map) node = map[fix(node)] ?? map[node]; if (!node || prop === 'scale' || (prop === 'position' && node !== 'pelvis')) continue; const k = t.clone(); k.name = `${node}.${prop}`; tracks.push(k); }
  MOVES[c.name] ??= new THREE.AnimationClip(c.name, c.duration, tracks);
}

/** separa a peça juntada nos blocos de que foi feita (blocos não dividem vértices) */
export function pieces(g) {
  if (g.index) g = g.toNonIndexed(); const p = g.attributes.position, n = p.count, up = Array.from({ length: n }, (_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, seen = new Map();
  for (let i = 0; i < n; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((x) => x.toFixed(4)).join(); if (seen.has(k)) up[find(i)] = find(seen.get(k)); else seen.set(k, i); if (i % 3) up[find(i)] = find(i - i % 3); }
  const by = new Map(); for (let i = 0; i < n; i++) { const r = find(i); if (!by.has(r)) by.set(r, []); by.get(r).push(i); }
  return [...by.values()].map((l) => { const o = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) o.setAttribute(k, new THREE.Float32BufferAttribute(l.flatMap((i) => Array.from({ length: a.itemSize }, (_, c) => a.getComponent(i, c))), a.itemSize)); o.computeBoundingBox(); o.userData.c = o.boundingBox.getCenter(V(0, 0, 0)); return o; });
}
/** corta arestas compridas ao meio, para o bloco poder dobrar; a aparência não muda */
export function finer(g, most) {
  const names = Object.keys(g.attributes), size = names.map((k) => g.attributes[k].itemSize), P0 = names.indexOf('position'), at = (i) => names.map((k, j) => Array.from({ length: size[j] }, (_, c) => g.attributes[k].getComponent(i, c))), mid = (a, b) => a.map((l, j) => l.map((x, c) => (x + b[j][c]) / 2)), far = (a, b) => Math.hypot(...a[P0].map((x, c) => x - b[P0][c])), out = [];
  const cut = (a, b, c) => { const l = [far(a, b), far(b, c), far(c, a)], m = Math.max(...l); if (m <= most) return out.push(a, b, c); if (l[0] === m) { const q = mid(a, b); cut(a, q, c); cut(q, b, c); } else if (l[1] === m) { const q = mid(b, c); cut(a, b, q); cut(a, q, c); } else { const q = mid(c, a); cut(a, b, q); cut(q, b, c); } };
  for (let i = 0; i < g.attributes.position.count; i += 3) cut(at(i), at(i + 1), at(i + 2)); const o = new THREE.BufferGeometry(); names.forEach((k, j) => o.setAttribute(k, new THREE.Float32BufferAttribute(out.flatMap((v) => v[j]), size[j]))); return o;
}
/** o personagem do jogo, com as peças dele, preso ao esqueleto novo */
export class Body {
  constructor(kind, v = 0) {
    const { geo, dims: d, eyes } = template(kind, v), big = kind === 'brute', arm = clone(two.scene), by = (this.b = {}), kill = []; this.L = { scale: TYPES[kind].scale, big };
    arm.traverse((o) => { if (o.isMesh || o.isSkinnedMesh) kill.push(o); if (o.isBone) by[o.name] = o; }); kill.forEach((o) => o.removeFromParent());
    this.group = new THREE.Group(); this.group.add(arm); this.group.updateMatrixWorld(true);
    // as juntas vão para onde estão as do personagem de hoje
    const ty = d.hip + 0.06, sy = ty + d.torso - 0.08, hy = ty + d.torso + 0.04, ankle = 0.1, wrist = { brute: 0.42, runner: 0.34, bloater: 0.32 }[kind] ?? 0.28, put = (n, x, y, z = 0) => { const o = by[n]; o.position.copy(o.parent.worldToLocal(V(x, y, z))); this.group.updateMatrixWorld(true); };
    put('pelvis', 0, d.hip); put('spine_01', 0, ty + d.torso * 0.08); put('spine_02', 0, ty + d.torso * 0.32); put('spine_03', 0, ty + d.torso * 0.56); put('neck_01', 0, ty + d.torso - 0.03); put('Head', 0, hy, 0.02);
    for (const [s, k] of [[1, 'l'], [-1, 'r']]) { put(`clavicle_${k}`, s * d.shoulder * 0.3, sy); put(`upperarm_${k}`, s * d.shoulder, sy); put(`lowerarm_${k}`, s * (d.shoulder + d.arm), sy); put(`hand_${k}`, s * (d.shoulder + d.arm + wrist), sy); put(`thigh_${k}`, s * d.legX, d.hip - 0.02); put(`calf_${k}`, s * d.legX, d.hip - d.thigh); put(`foot_${k}`, s * d.legX, ankle); put(`ball_${k}`, s * d.legX, 0.02, 0.12); }
    const gut = (by.belly = new THREE.Bone()); gut.name = 'belly'; by.spine_01.add(gut); put('belly', 0, ty + 0.36, 0.08);
    const jaw = (by.jaw = new THREE.Bone()); jaw.name = 'jaw'; by.Head.add(jaw); put('jaw', 0, hy + 0.02, big ? -0.02 : -0.01);
    this.leg = (d.hip - 0.02 - ankle) / 0.828; this.up = 0.035; const bones = Object.values(by), id = (n) => bones.indexOf(by[n]), parts = [];
    const put1 = (g, w) => { const p = g.attributes.position, si = [], sw = []; for (let i = 0; i < p.count; i++) { const l = typeof w === 'string' ? [[w, 1]] : w(p.getY(i)); for (let j = 0; j < 4; j++) { si.push(l[j] ? id(l[j][0]) : 0); sw.push(l[j]?.[1] ?? 0); } } g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); parts.push(g); };
    const bend = (y) => { const f = (y - ty) / d.torso, a = Math.min(1, Math.max(0, (f - 0.05) / 0.25)), b = Math.min(1, Math.max(0, (f - 0.36) / 0.24)); return [['spine_01', 1 - a], ['spine_02', a * (1 - b)], ['spine_03', a * b]]; };
    for (const g of pieces(geo.torso)) { const c = g.userData.c, h = g.boundingBox.max.y - g.boundingBox.min.y; g.translate(0, ty, 0); if ((kind === 'walker' || kind === 'runner') && c.y > 0.58) put1(g, 'neck_01'); else if (kind === 'bloater' && c.y < 0.5) put1(g, 'belly'); else if (c.y > d.torso * 0.6) put1(g, 'spine_03'); else put1(finer(g, 0.11), bend); }
    if (geo.glow) for (const g of pieces(geo.glow)) { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#b7f23c' })), on = g.userData.c.y < 0.7 && g.userData.c.z > 0; this.group.add(m); m.position.set(0, ty, 0); this.group.updateMatrixWorld(true); by[on ? 'belly' : 'spine_03'].attach(m); }
    for (const g of pieces(geo.hips)) put1(g.translate(0, d.hip, 0), 'pelvis');
    // o que está abaixo da boca abre junto com a mandíbula
    for (const g of pieces(geo.head)) { const c = g.userData.c, low = big ? c.y < 0.05 : c.y < 0.03; put1(g.translate(0, hy, 0.02), low ? 'jaw' : 'Head'); }
    const inner = madeOf('raw', {}, () => [box(big ? 0.2 : 0.15, 0.07, big ? 0.17 : 0.17, '#260b09', { p: [0, big ? 0.0 : 0.02, big ? 0.07 : 0.045] })])[0]; put1((inner.index ? inner.toNonIndexed() : inner).translate(0, hy, 0.02), 'Head');
    for (const [s, k] of [[1, 'l'], [-1, 'r']]) {
      for (const g of pieces(s > 0 ? geo.armL : geo.armR)) put1(g.rotateZ(s * Math.PI / 2).translate(s * d.shoulder, sy, 0), `upperarm_${k}`);
      for (const g of pieces(geo.fore)) { const hand = g.userData.c.y < -wrist - 0.02; put1(g.rotateZ(s * Math.PI / 2).translate(s * (d.shoulder + d.arm), sy, 0), hand ? `hand_${k}` : `lowerarm_${k}`); }
      for (const g of pieces(geo.thigh)) put1(g.translate(s * d.legX, d.hip - 0.02, 0), `thigh_${k}`);
      for (const g of pieces(geo.shin)) { const shoe = g.userData.c.z > 0.03; put1(g.translate(s * d.legX, d.hip - d.thigh, 0), shoe ? `foot_${k}` : `calf_${k}`); }
    }
    const names = ['position', 'normal', 'color', 'surf', 'edge', 'skinIndex', 'skinWeight']; for (const g of parts) for (const n of Object.keys(g.attributes)) if (!names.includes(n)) g.deleteAttribute(n);
    const m = (this.mesh = new THREE.SkinnedMesh(merge(parts), surfaceMaterial({ detail: 1.6 }))); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); this.group.updateMatrixWorld(true); m.bind(new THREE.Skeleton(bones), m.matrixWorld);
    this.tris = m.geometry.attributes.position.count / 3;
    const eye = new THREE.MeshBasicMaterial({ color: eyes.color }); for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(eyes.s, eyes.s, 0.03), eye); this.group.add(e); e.position.set(s * eyes.x, hy + eyes.y, 0.02 + eyes.z); this.group.updateMatrixWorld(true); by.Head.attach(e); }
    // pontos que não podem entrar no chão
    this.soles = []; const mark = (n, x, y, z) => this.soles.push([by[n], by[n].worldToLocal(V(x, y, z))]);
    for (const [s, k] of [[1, 'l'], [-1, 'r']]) { const w = big ? 0.11 : 0.055, z0 = big ? -0.12 : -0.07, z1 = big ? 0.24 : 0.17; for (const x of [-w, w]) for (const z of [z0, z1]) mark(`foot_${k}`, s * d.legX + x, 0, z); mark(`calf_${k}`, s * d.legX, d.hip - d.thigh, 0.08); }
    for (const x of [-1, 1]) { mark('spine_03', x * d.shoulder * 0.7, sy, big ? -0.3 : -0.12); mark('pelvis', x * 0.16, d.hip, big ? -0.19 : -0.115); mark('Head', x * 0.12, hy + 0.25, -0.15); }
    this.fists = {}; for (const [s, k] of [[1, 'l'], [-1, 'r']]) { const x0 = s * (d.shoulder + d.arm), w = big ? 0.17 : 0.05, a = wrist, z = { brute: 0.72, runner: 0.6, bloater: 0.54 }[kind] ?? 0.44; this.fists[k] = []; for (const y of [-w, w]) for (const q of [-w, w]) for (const l of [a + 0.02, z]) this.fists[k].push(by[`hand_${k}`].worldToLocal(V(x0 + s * l, sy + y, q))); }
    this.group.scale.setScalar(this.L.scale); this.mixer = new THREE.AnimationMixer(arm); this.act = {}; this.rest = Object.fromEntries(Object.entries(by).map(([k, o]) => [k, [o.position.clone(), o.quaternion.clone()]]));
  }
  /** leva o fim de um membro de dois ossos até um ponto; `pole` diz para onde a junta do meio aponta */
  ik(U, L, H, T, pole, keep = 0) {
    const q0 = H.getWorldQuaternion(new THREE.Quaternion()), S = U.getWorldPosition(V(0, 0, 0)), E = L.getWorldPosition(V(0, 0, 0)), W = H.getWorldPosition(V(0, 0, 0)), a = E.distanceTo(S), b = W.distanceTo(E), far = Math.min((a + b) * 0.995, Math.max(Math.abs(a - b) * 1.02 + 1e-3, T.distanceTo(S))), dir = T.clone().sub(S).normalize(), p = pole.clone(); p.addScaledVector(dir, -p.dot(dir)).normalize();
    const c = (a * a + far * far - b * b) / (2 * a * far), E2 = S.clone().addScaledVector(dir, a * c).addScaledVector(p, a * Math.sqrt(Math.max(0, 1 - c * c))), T2 = S.clone().addScaledVector(dir, far);
    const aim = (o, from, to) => { const q = new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize()), w = o.getWorldQuaternion(new THREE.Quaternion()).premultiply(q); o.quaternion.copy(o.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(w)); o.updateMatrixWorld(true); };
    aim(U, E.clone().sub(S), E2.clone().sub(S)); aim(L, H.getWorldPosition(V(0, 0, 0)).sub(L.getWorldPosition(V(0, 0, 0))), T2.clone().sub(L.getWorldPosition(V(0, 0, 0)))); if (keep) { H.quaternion.slerp(L.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q0), keep); H.updateMatrixWorld(true); }
  }
  /** ponto do corpo (x para fora do lado k, y para cima, z para a frente), no tamanho do modelo */
  pt(k, x, y, z) { return this.group.localToWorld(V((k === 'r' ? -1 : 1) * x, y, z)); }
  /** mistura a mão da pose com um ponto: w = 1 vai até ele */
  reach(k, T, w = 1, pole = [0.7, -0.4, -0.5]) { if (w <= 0) return; const H = this.b[`hand_${k}`], S = this.group.scale.x, o = this.group.position, P = this.pt(k, ...pole).sub(o).divideScalar(S); this.ik(this.b[`upperarm_${k}`], this.b[`lowerarm_${k}`], H, H.getWorldPosition(V(0, 0, 0)).lerp(T, w), P); H.quaternion.slerp(this.rest[`hand_${k}`][1], w); H.updateMatrixWorld(true); }
  /** abaixa o quadril e deixa os pés onde estão */
  sink(dy, dz = 0) { const s = this.group.scale.x, f = ['l', 'r'].map((k) => [k, this.at(`foot_${k}`), this.b[`foot_${k}`].getWorldQuaternion(new THREE.Quaternion())]), p = this.b.pelvis, w = p.getWorldPosition(V(0, 0, 0)); w.y -= dy * s; w.z += dz * s; p.position.copy(p.parent.worldToLocal(w)); p.updateMatrixWorld(true); for (const [k, at] of f) this.ik(this.b[`thigh_${k}`], this.b[`calf_${k}`], this.b[`foot_${k}`], at, V((k === 'l' ? 1 : -1) * 0.25, 0, 1), 1); }
  /** põe o corpo na altura certa */
  settle(base = 0) { this.group.position.y = base + this.up * this.L.scale; this.land(base); }
  belly(y = 0, z = 0, fat = 1, roll = 0) { const o = this.b.belly, r = this.rest.belly; o.position.copy(r[0]); o.quaternion.copy(r[1]); o.updateMatrixWorld(true); const w = o.getWorldPosition(V(0, 0, 0)); w.y += y; w.z += z; o.position.copy(o.parent.worldToLocal(w)); o.scale.setScalar(fat); o.updateMatrixWorld(true); this.turn('belly', 0, 0, roll); }
  /** apoia no chão a mão que passaria dele, dobrando o cotovelo, como quem anda sobre os punhos */
  hands() {
    for (const k of ['l', 'r']) for (let turn = 0; turn < 4; turn++) {
      const U = this.b[`upperarm_${k}`], L = this.b[`lowerarm_${k}`], H = this.b[`hand_${k}`]; let lo = 9; for (const p of this.fists[k]) lo = Math.min(lo, H.localToWorld(p.clone()).y); if (lo >= 0.005) break;
      const keep = H.getWorldQuaternion(new THREE.Quaternion()), S = U.getWorldPosition(V(0, 0, 0)), E = L.getWorldPosition(V(0, 0, 0)), W = H.getWorldPosition(V(0, 0, 0)), T = W.clone(); T.y += 0.005 - lo;
      const a = E.distanceTo(S), b = W.distanceTo(E), far = Math.min(a + b - 1e-3, Math.max(Math.abs(a - b) + 1e-3, T.distanceTo(S))), dir = T.clone().sub(S).normalize(), pole = E.clone().sub(S); pole.addScaledVector(dir, -pole.dot(dir)); if (pole.length() < 0.06) pole.add(V(k === 'l' ? 0.05 : -0.05, 0, -0.06)).addScaledVector(dir, -pole.dot(dir)); pole.normalize();
      const c = (a * a + far * far - b * b) / (2 * a * far), E2 = S.clone().addScaledVector(dir, a * c).addScaledVector(pole, a * Math.sqrt(Math.max(0, 1 - c * c))), T2 = S.clone().addScaledVector(dir, far);
      const aim = (o, from, to) => { const q = new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize()), w = o.getWorldQuaternion(new THREE.Quaternion()).premultiply(q), p = o.parent.getWorldQuaternion(new THREE.Quaternion()).invert(); o.quaternion.copy(p.multiply(w)); o.updateMatrixWorld(true); };
      aim(U, E.clone().sub(S), E2.clone().sub(S)); aim(L, H.getWorldPosition(V(0, 0, 0)).sub(L.getWorldPosition(V(0, 0, 0))), T2.clone().sub(E2)); H.quaternion.slerp(L.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(keep), 0.5); H.updateMatrixWorld(true);
    }
  }
  /** sobe o corpo se alguma parte entrou no chão */
  land(y = 0) { this.group.updateMatrixWorld(true); let lo = 0; for (const [o, p] of this.soles) lo = Math.min(lo, o.localToWorld(p.clone()).y - y); this.group.position.y -= lo; this.group.updateMatrixWorld(true); return lo; }
  /** pose pela mistura de movimentos: [[nome, tempo, peso], ...] */
  pose(list) {
    for (const [k, o] of Object.entries(this.b)) { const l = (this.last ??= this.rest)[k]; o.position.copy(l[0]); o.quaternion.copy(l[1]); }
    for (const a of Object.values(this.act)) a.weight = 0;
    for (const [n, t, k = 1, key = n] of list) { let a = this.act[key]; if (!a) { a = this.act[key] = this.mixer.clipAction(key === n ? MOVES[n] : MOVES[n].clone()); a.setLoop(THREE.LoopRepeat); a.play(); } a.enabled = true; a.setEffectiveWeight(k); const d = MOVES[n].duration; a.time = Math.max(0, Math.min(d - 1e-4, n.includes('Loop') ? ((t % d) + d) % d : t)); }
    this.mixer.update(0); this.last = Object.fromEntries(Object.entries(this.b).map(([k, o]) => [k, [o.position.clone(), o.quaternion.clone()]])); this.b.pelvis.position.multiplyScalar(this.leg); this.group.updateMatrixWorld(true);
  }
  /** gira um osso em torno de um eixo do corpo todo (x: para a frente, y: vira, z: tomba) */
  turn(name, x = 0, y = 0, z = 0) { const o = this.b[name], p = o.parent.getWorldQuaternion(new THREE.Quaternion()), g = this.group.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(p), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)); o.quaternion.premultiply(g.clone().invert().multiply(q).multiply(g)); o.updateMatrixWorld(true); }
  curl(k) { for (const s of ['l', 'r']) for (const f of ['index', 'middle', 'ring', 'pinky']) for (const n of [1, 2, 3]) this.b[`${f}_0${n}_${s}`].rotateX(k); }
  jaw(a) { this.b.jaw.rotation.x = a; }
  at(name) { return this.b[name].getWorldPosition(V(0, 0, 0)); }
  /** encosta o pé mais baixo no chão */
  ground(only) { let lo = 9; for (const s of ['l', 'r']) { lo = Math.min(lo, this.at(`foot_${s}`).y - 0.1 * this.L.scale, this.at(`ball_${s}`).y - 0.015 * this.L.scale); } if (!only || lo < 0) { this.group.position.y -= lo; this.group.updateMatrixWorld(true); } }
}
