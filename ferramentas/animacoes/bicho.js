// O Touro do jogo, com as peças dele, mas com coluna, pescoço, rabo e tripas que dobram.
import * as THREE from 'three';
import { merge } from '/src/lowpoly.ts';
import { template } from '/src/characters.ts';
import { TYPES } from '/src/sim/types.ts';
import { surfaceMaterial } from '/src/surfaces.ts';
import { pieces, finer } from './corpo.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export class Bull {
  constructor(v = 0) {
    const { geo, dims: { joints: J }, eyes } = template('bull', v), b = (this.b = {}), list = []; this.group = new THREE.Group();
    const bone = (n, parent, p) => { const o = (b[n] = new THREE.Bone()); o.name = n; o.position.set(...p); parent.add(o); list.push(o); return o; };
    const hips = bone('hips', this.group, J.hips), t0 = bone('t0', hips, [0, 0.06, 0]), t1 = bone('t1', t0, [0, 0.08, 0.42]), t2 = bone('t2', t1, [0, 0, 0.36]), gut = bone('gut', t1, [0, -0.05, 0.08]);
    const inT2 = (p) => [p[0], p[1] - 0.08, p[2] - 0.78], n0 = bone('n0', t2, inT2(J.neck)), n1 = bone('n1', n0, [0, 0, 0.28]), n2 = bone('n2', n1, [0, 0, 0.27]); bone('head', n2, [0, J.head[1], J.head[2] - 0.55]);
    bone('limb', t2, inT2(J.limb)); bone('claw', b.limb, J.claw); bone('tail0', hips, J.tail); bone('tail1', b.tail0, [0, -0.25, -0.1]); bone('tail2', b.tail1, [0, -0.25, -0.05]);
    for (const [s, k] of [[1, 'L'], [-1, 'R']]) { bone(`arm${k}`, t2, inT2([s * J.arm[0], J.arm[1], J.arm[2]])); bone(`fore${k}`, b[`arm${k}`], J.fore); bone(`leg${k}`, hips, [s * J.leg[0], J.leg[1], J.leg[2]]); bone(`shin${k}`, b[`leg${k}`], J.shin); }
    this.group.updateMatrixWorld(true); this.rest = Object.fromEntries(list.map((o) => [o.name, o.position.clone()])); const parts = [], id = (n) => list.indexOf(b[n]), H = V(...J.hips), T = H.clone().add(V(0, 0.06, 0)), N = T.clone().add(V(...J.neck));
    const put = (g, off, w) => { const p = g.attributes.position, si = [], sw = []; for (let i = 0; i < p.count; i++) { const l = typeof w === 'string' ? [[w, 1]] : w(p.getY(i), p.getZ(i)); for (let j = 0; j < 4; j++) { si.push(l[j] ? id(l[j][0]) : 0); sw.push(l[j]?.[1] ?? 0); } } g.translate(off.x, off.y, off.z); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); parts.push(g); };
    const three = (names, a, c, wide) => (y, z, q = z) => { const f = clamp((q - a) / wide + 0.5), h = clamp((q - c) / wide + 0.5); return [[names[0], 1 - f], [names[1], f * (1 - h)], [names[2], f * h]]; }, spine = three(['t0', 't1', 't2'], 0.42, 0.78, 0.3), nape = three(['n0', 'n1', 'n2'], 0.28, 0.55, 0.24), whip = three(['tail0', 'tail1', 'tail2'], 0.25, 0.5, 0.2);
    for (const g of pieces(geo.torso)) { const c = g.userData.c, low = c.y < -0.1 && c.z > 0.33 && c.z < 0.68 && Math.abs(c.x) < 0.13; put(low ? g : finer(g, 0.16), T, low ? 'gut' : spine); }
    for (const g of pieces(geo.hips)) put(g, H, 'hips'); for (const g of pieces(geo.neck)) put(finer(g, 0.16), N, nape); put(geo.head.index ? geo.head.toNonIndexed() : geo.head.clone(), N.clone().add(V(...J.head)), 'head');
    put(geo.tail.index ? geo.tail.toNonIndexed() : geo.tail.clone(), H.clone().add(V(...J.tail)), (y) => whip(0, 0, -y)); const L = T.clone().add(V(...J.limb)); for (const [n, off] of [['limb', L], ['claw', L.clone().add(V(...J.claw))]]) put(geo[n].index ? geo[n].toNonIndexed() : geo[n].clone(), off, n);
    for (const [s, k] of [[1, 'L'], [-1, 'R']]) { const A = T.clone().add(V(s * J.arm[0], J.arm[1], J.arm[2])), G = H.clone().add(V(s * J.leg[0], J.leg[1], J.leg[2])); for (const [src, off, n] of [[geo[`arm${k}`], A, `arm${k}`], [geo.fore, A.clone().add(V(...J.fore)), `fore${k}`], [geo.thigh, G, `leg${k}`], [geo.shin, G.clone().add(V(...J.shin)), `shin${k}`]]) put(src.index ? src.toNonIndexed() : src.clone(), off, n); }
    const names = ['position', 'normal', 'color', 'surf', 'edge', 'skinIndex', 'skinWeight']; for (const g of parts) for (const n of Object.keys(g.attributes)) if (!names.includes(n)) g.deleteAttribute(n);
    const m = new THREE.SkinnedMesh(merge(parts), surfaceMaterial({ detail: 1.6 })); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); this.group.updateMatrixWorld(true); m.bind(new THREE.Skeleton(list), m.matrixWorld);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(eyes.s, eyes.s, 0.03), new THREE.MeshBasicMaterial({ color: eyes.color })); e.position.set(s * eyes.x, eyes.y, eyes.z); b.head.add(e); }
    this.group.scale.setScalar(TYPES.bull.scale); this.list = list;
  }
  /** p: y, z, pitch, roll, yaw; s: [t0,t1,t2] [x,y]; n: [n0,n1,n2] [x,y]; face: inclinação da cabeça no mundo; spin: giro nela mesma */
  pose({ y = 1.05, z = -0.55, pitch = 0, roll = 0, yaw = 0, s = [], n = [], face = 0, spin = 0, tilt = 0, raise = -0.95, hang = 0.2, sway = -0.22, grip = 0, tail = [0.15, 0.1, 0.1], wag = 0, gut = 0, feet }) {
    const b = this.b; for (const o of this.list) { o.position.copy(this.rest[o.name]); o.rotation.set(0, 0, 0); } b.hips.position.set(0, y, z); b.hips.rotation.set(pitch, yaw, roll); let sum = pitch;
    ['t0', 't1', 't2'].forEach((k, i) => { b[k].rotation.set(s[i]?.[0] ?? 0, s[i]?.[1] ?? 0, 0); sum += s[i]?.[0] ?? 0; }); const back = sum; ['n0', 'n1', 'n2'].forEach((k, i) => { b[k].rotation.set(n[i]?.[0] ?? 0, n[i]?.[1] ?? 0, 0); sum += n[i]?.[0] ?? 0; });
    b.head.rotation.set(face - sum, spin, tilt); b.limb.rotation.set(raise - back, 0, sway); b.claw.rotation.set(hang - raise, 0, grip); b.tail0.rotation.set(tail[0] - pitch * 0.5, 0, wag); b.tail1.rotation.set(tail[1], 0, wag * 0.8); b.tail2.rotation.set(tail[2], 0, wag * 0.8); b.gut.rotation.set(gut - back * 0.6, 0, wag * 0.6);
    this.group.updateMatrixWorld(true); const q = new THREE.Vector3();
    for (let i = 0; i < 16; i++) { const lo = Math.min(...[[0, -0.6, 0], [0.33, -0.7, 0.1], [-0.33, -0.7, 0.1], [0.28, -0.81, 0.17], [-0.28, -0.81, 0.17]].map((p) => b.head.localToWorld(V(...p)).y)); if (lo > 0.1) break; b.n0.rotation.x -= 0.05; b.head.rotation.x += 0.025; this.group.updateMatrixWorld(true); }
    for (const [k, up, low, sole, way] of [['FL', 'armL', 'foreL', [-0.57, 0.05], 1], ['FR', 'armR', 'foreR', [-0.57, 0.05], 1], ['HL', 'legL', 'shinL', [-0.53, 0.1], -1], ['HR', 'legR', 'shinR', [-0.53, 0.1], -1]]) {
      const U = b[up], S = U.position, J = b[low].position; let [ty, tz, rel] = feet[k]; const w = U.getWorldPosition(q.clone()); this.group.worldToLocal(w); const T = this.group.localToWorld(V(w.x, rel ? w.y + ty : ty, rel ? w.z + tz : tz)); U.parent.worldToLocal(T);
      const ang = (y1, z1) => Math.atan2(z1, -y1), a = Math.hypot(J.y, J.z), c = Math.hypot(...sole), dy = T.y - S.y, dz = T.z - S.z, d = clamp(Math.hypot(dy, dz), Math.abs(a - c) + 0.02, a + c - 0.002), base = ang(dy, dz), fu = base + way * Math.acos(clamp((a * a + d * d - c * c) / (2 * a * d), -1, 1)), ky = -Math.cos(fu) * a, kz = Math.sin(fu) * a, ey = -Math.cos(base) * d, ez = Math.sin(base) * d, fl = ang(ey - ky, ez - kz);
      const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x)); U.rotation.x = wrap(ang(J.y, J.z) - fu); b[low].rotation.x = wrap(ang(...sole) - fl - U.rotation.x);
    }
    this.group.updateMatrixWorld(true);
  }
}
