import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GB, Batch, T, norm } from './util.js';

const m4 = () => new THREE.Matrix4();
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const merge = (l) => { const g = mergeGeometries(l.map(norm)); return g; };

// 按空间格子分块的实例批处理：重复构件（瓦垄、椽、柱、斗栱……）只存矩阵
export class Inst {
  constructor(cell = 240) { this.k = new Map(); this.cell = cell; this.lod = []; }
  def(name, geo, mat, o = {}) { this.k.set(name, { geo, mat, o, cells: new Map() }); return this; }
  add(name, M) {
    const k = this.k.get(name), e = M.elements, c = Math.floor(e[12] / this.cell) + ',' + Math.floor(e[14] / this.cell);
    let a = k.cells.get(c); if (!a) k.cells.set(c, a = []); for (let i = 0; i < 16; i++) a.push(e[i]);
  }
  build(parent) {
    let n = 0;
    for (const { geo, mat, o, cells } of this.k.values()) for (const a of cells.values()) {
      const c = a.length / 16, q = new THREE.InstancedMesh(geo, mat, c); q.instanceMatrix.array.set(a); q.instanceMatrix.needsUpdate = true;
      q.castShadow = o.cast !== false; q.receiveShadow = true; q.computeBoundingSphere(); parent.add(q); n += c; if (o.far) this.lod.push([q, o.far]);
    }
    this.k.clear(); return n;
  }
}

// ---------- 单体构件 ----------
function tubeGeo() {   // 半圆筒瓦，沿 +Z 单位长
  const p = [], n = [], u = [], S = 6, R = 1;
  for (let i = 0; i < S; i++) {
    const a = Math.PI * i / S, b = Math.PI * (i + 1) / S;
    const q = [[a, 0], [b, 0], [b, 1], [a, 0], [b, 1], [a, 1]];
    for (const [w, z] of q) { p.push(Math.cos(w) * R, Math.sin(w) * R, z); n.push(Math.cos(w), Math.sin(w), 0); u.push(w / Math.PI, z); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
  return g;
}
function bracketGeo() {   // 一斗三升 + 出跳：栌斗、栱臂（两端卷杀）、散斗
  const l = [], tap = (w, h, d, x, y, z) => new GB(1).box(w * 0.68, h * 0.42, d * 0.68, { tx: 1 / 0.68, tz: 1 / 0.68, cx: x, cz: z, y0: y }).box(w, h * 0.58, d, { cx: x, cz: z, y0: y + h * 0.42, bottom: true }).build();
  l.push(tap(0.62, 0.36, 0.62, 0, 0, 0));
  const arm = (L, h, w, y, rot) => { const s = new THREE.Shape(); s.moveTo(-L / 2, h); s.lineTo(L / 2, h); s.lineTo(L / 2, h * 0.55); s.quadraticCurveTo(L * 0.4, 0, L * 0.2, 0); s.lineTo(-L * 0.2, 0); s.quadraticCurveTo(-L * 0.4, 0, -L / 2, h * 0.55); const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false, curveSegments: 4 }).translate(0, y, -w / 2); return rot ? g.rotateY(Math.PI / 2) : g; };
  l.push(arm(1.7, 0.3, 0.2, 0.3, 0), arm(1.5, 0.3, 0.2, 0.3, 1));
  for (const [x, z] of [[-0.72, 0], [0.72, 0], [0, 0], [0, 0.62], [0, -0.62]]) l.push(tap(0.34, 0.24, 0.34, x, 0.6, z));
  return merge(l);
}
function windowGeo() {   // 1×1 直棂窗
  const l = [box(1, 0.07, 0.16, 0, 0.035), box(1, 0.07, 0.16, 0, 0.965), box(0.06, 1, 0.16, -0.47, 0.5), box(0.06, 1, 0.16, 0.47, 0.5), box(0.9, 0.035, 0.08, 0, 0.5)];
  for (let i = 0; i < 11; i++) l.push(box(0.03, 0.88, 0.05, -0.4 + i * 0.08, 0.5).rotateY(0));
  return merge(l);
}
function doorGeo() {   // 1×1 双扇板门，含门框、腰串
  const l = [box(1.12, 0.06, 0.22, 0, 1.0), box(0.06, 1, 0.22, -0.53, 0.5), box(0.06, 1, 0.22, 0.53, 0.5), box(1.12, 0.05, 0.26, 0, 0.025)];
  for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) l.push(box(0.118, 0.94, 0.05, s * (0.063 + i * 0.123), 0.5)); for (const y of [0.18, 0.5, 0.84]) l.push(box(0.49, 0.045, 0.09, s * 0.247, y)); }
  return merge(l);
}
function studGeo() {   // 铺首衔环 + 门钉（1×1 门面坐标）
  const l = [];
  for (const s of [-1, 1]) {
    l.push(new THREE.SphereGeometry(0.035, 10, 6).scale(1, 0.75, 0.8).translate(s * 0.1, 0.54, 0.06), new THREE.TorusGeometry(0.034, 0.006, 6, 16).translate(s * 0.1, 0.49, 0.085));
    for (const y of [0.18, 0.84]) for (let i = 0; i < 4; i++) l.push(new THREE.SphereGeometry(0.011, 8, 5).translate(s * (0.063 + i * 0.123), y, 0.05));
  }
  return merge(l);
}
function railGeo() {   // 1 m 栏杆：望柱、寻杖、斜格
  const l = [box(0.13, 1.06, 0.13, 0, 0.53), new THREE.SphereGeometry(0.085, 8, 6).translate(0, 1.12, 0), box(1, 0.09, 0.09, 0.5, 0.9), box(1, 0.06, 0.07, 0.5, 0.62), box(1, 0.08, 0.1, 0.5, 0.1)];
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) l.push(box(0.035, 0.66, 0.035).rotateZ(s * 0.78).translate(0.25 + i * 0.5, 0.36, 0));
  return merge(l);
}
export function defineParts(I, M) {
  I.def('tube', tubeGeo(), M.tube, { cast: false, far: 850 });
  I.def('wadang', merge([new THREE.CircleGeometry(1, 12).rotateY(Math.PI).translate(0, 0, -0.175), new THREE.CylinderGeometry(1, 1, 0.35, 12, 1, true).rotateX(-Math.PI / 2)].map((g, i) => { if (i) { const u = g.attributes.uv; for (let j = 0; j < u.count; j++) u.setXY(j, 0.02, 0.02); } return g; })), M.wadang, { cast: false, far: 230 });
  I.def('rafter', new THREE.CylinderGeometry(0.075, 0.075, 1, 7).rotateX(Math.PI / 2).translate(0, 0, 0.5), M.red, { cast: false, far: 420 });
  I.def('raftend', new THREE.CylinderGeometry(0.082, 0.082, 0.05, 8).rotateX(Math.PI / 2), M.bronze, { cast: false, far: 150 });
  const cg = new THREE.LatheGeometry([[1, 0], [1.04, 0.3], [0.98, 0.7], [0.88, 1]].map(([r, y]) => new THREE.Vector2(r, y)), 16);
  I.def('column', cg, M.red);
  I.def('base', new THREE.LatheGeometry([[1.75, 0], [1.75, 0.35], [1.45, 0.75], [1.25, 1], [0, 1]].map(([r, y]) => new THREE.Vector2(r, y)), 16), M.stone);
  I.def('ring', new THREE.CylinderGeometry(1.1, 1.1, 1, 16, 1, false), M.bronze, { cast: false, far: 220 });
  I.def('bracket', bracketGeo(), M.red, { far: 480 });
  I.def('window', windowGeo(), M.dark, { cast: false, far: 420 });
  I.def('door', doorGeo(), M.red);
  I.def('stud', studGeo(), M.bronze, { cast: false, far: 180 });
  I.def('rail', railGeo(), M.red, { far: 520 });
  return I;
}

const V = (a) => new THREE.Vector3(...a);
// 在四边形/三角形坡面上铺瓦：A→B 为檐口，D、C 为脊端
function tiles(I, B, A, Bq, C, D, o = {}) {
  const { sp = 0.42, r = 0.115, wad = true, rafters = true, over = 0.12 } = o;
  const a = V(A), ex = V(Bq).sub(a), L = ex.length(); ex.divideScalar(L);
  const d = V(D).sub(a), c = V(C).sub(a), sd = d.dot(ex), sc = c.dot(ex), us = d.clone().addScaledVector(ex, -sd), Tm = us.length(); us.divideScalar(Tm);
  const n = new THREE.Vector3().crossVectors(us, ex).negate(); if (n.y < 0) n.negate();
  const N = Math.max(1, Math.round(L / sp)), s0 = L / N, M = m4(), X = ex.clone(), P = new THREE.Vector3();
  if (new THREE.Vector3().crossVectors(X, n).dot(us) < 0) X.negate();
  for (let i = 0; i < N; i++) {
    const s = (i + 0.5) * s0; let t = Tm; if (s < sd) t = Math.min(t, Tm * s / sd); if (s > sc) t = Math.min(t, Tm * (L - s) / (L - sc));
    if (t < 0.25) continue;
    P.copy(a).addScaledVector(ex, s).addScaledVector(n, 0.05).addScaledVector(us, -over);
    M.makeBasis(X.clone().multiplyScalar(r), n.clone().multiplyScalar(r * 0.92), us.clone().multiplyScalar(t + over)).setPosition(P);
    I.add('tube', M.premultiply(B)); M.identity();
    if (wad) { M.makeBasis(X.clone().multiplyScalar(r * 1.12), n.clone().multiplyScalar(r * 1.12), us.clone().multiplyScalar(r * 1.12)).setPosition(P.clone().addScaledVector(n, 0.02)); I.add('wadang', M.premultiply(B)); M.identity(); }
  }
  if (rafters) {
    const K = Math.max(1, Math.round(L / 0.5)), rl = Math.min(1.9, Tm * 0.8), down = n.clone().multiplyScalar(-0.24);
    for (let i = 0; i < K; i++) {
      const s = (i + 0.5) * L / K; let t = Tm; if (s < sd) t = Math.min(t, Tm * s / sd); if (s > sc) t = Math.min(t, Tm * (L - s) / (L - sc)); if (t < 0.7) continue;
      P.copy(a).addScaledVector(ex, s).add(down).addScaledVector(us, 0.12);
      M.makeBasis(X, n, us.clone().multiplyScalar(Math.min(rl, t * 0.8))).setPosition(P); I.add('rafter', M.premultiply(B)); M.identity();
      M.makeBasis(X, n, us).setPosition(P.addScaledVector(us, -0.015)); I.add('raftend', M.premultiply(B)); M.identity();
    }
  }
}
// 仰瓦底面（u = 垄，v = 6 片）与连檐
function panFace(b, M, B, A, Bq, C, D, sp = 0.42) {
  const a = V(A), ex = V(Bq).sub(a), L = ex.length(); ex.divideScalar(L);
  const d = V(D).sub(a), us = d.clone().addScaledVector(ex, -d.dot(ex)).normalize(), N = Math.max(1, Math.round(L / sp)), k = N / L;
  const p = [], u = [];
  for (const t of [[A, Bq, C], [A, C, D]]) for (const q of t) { const v = V(q).sub(a); p.push(...q); u.push(v.dot(ex) * k, v.dot(us) / 2.3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.computeVertexNormals();
  b.add(M.pan, g, B);
  // 檐口厚度
  const th = 0.16, q = (w) => [w[0], w[1] - th, w[2]];
  b.add(M.dark, new GB(2).face([q(A), q(Bq), Bq, A]).face([q(D), q(C), q(Bq), q(A)]).build(), B);
}
function ridgeBeam(b, M, B, p0, p1, w = 0.42, h = 0.5) {   // 叠瓦脊
  const a = V(p0), c = V(p1), L = a.distanceTo(c), f = c.clone().sub(a).normalize(), x = new THREE.Vector3(0, 1, 0).cross(f).normalize(), y = f.clone().cross(x), R = new THREE.Matrix4().makeBasis(x, y, f).setPosition(a);
  const s = new THREE.Shape(); s.moveTo(-w * 0.62, 0); s.lineTo(w * 0.62, 0); s.lineTo(w * 0.62, h * 0.18); s.lineTo(w * 0.42, h * 0.2); s.lineTo(w * 0.42, h * 0.62); s.lineTo(w * 0.52, h * 0.64); s.lineTo(w * 0.5, h * 0.76); s.quadraticCurveTo(w * 0.3, h * 1.1, 0, h * 1.12); s.quadraticCurveTo(-w * 0.3, h * 1.1, -w * 0.5, h * 0.76); s.lineTo(-w * 0.52, h * 0.64); s.lineTo(-w * 0.42, h * 0.62); s.lineTo(-w * 0.42, h * 0.2); s.lineTo(-w * 0.62, h * 0.18);
  b.add(M.ridge, new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false, curveSegments: 3 }), B.clone().multiply(R));
}
const roofO = { sp: 0.42 };
// 四阿（庑殿）顶：秦代屋面平直无举折
export function hipRoof(b, I, M, B, w, d, rise, y, o = roofO) {
  const rl = Math.max(w - d, 0) / 2 + Math.min(w, d) * 0.1;
  const A = [-w / 2, y, d / 2], Q = [w / 2, y, d / 2], C = [w / 2, y, -d / 2], D = [-w / 2, y, -d / 2], R1 = [-rl, y + rise, 0], R2 = [rl, y + rise, 0];
  for (const f of [[A, Q, R2, R1], [C, D, R1, R2], [Q, C, R2, R2], [D, A, R1, R1]]) { panFace(b, M, B, ...f, o.sp); tiles(I, B, ...f, o); }
  const k = Math.min(1, Math.min(w, d) / 14) * 0.5 + 0.5;
  ridgeBeam(b, M, B, [-rl - 0.5, y + rise - 0.05, 0], [rl + 0.5, y + rise - 0.05, 0], 0.55 * k, 0.85 * k);
  for (const [c, r] of [[A, R1], [Q, R2], [C, R2], [D, R1]]) {
    const v = V(r).sub(V(c)), e = V(c).addScaledVector(v, 0.03);
    ridgeBeam(b, M, B, [e.x, e.y + 0.05, e.z], [r[0], r[1] + 0.02, r[2]], 0.4 * k, 0.46 * k);
    const q = V(c).addScaledVector(v, 0.05); b.add(M.ridge, new GB(1).box(0.3 * k, 0.6 * k, 0.3 * k, { tx: 0.5, tz: 0.5 }).build(), B.clone().multiply(T(q.x, q.y + 0.4 * k, q.z)));
  }
  for (const s of [-1, 1]) {   // 正脊两端：叠瓦起翘，当头瓦当
    b.add(M.ridge, new GB(1).box(0.75 * k, 1.35 * k, 0.55 * k, { tx: 0.42, tz: 0.7 }).build(), B.clone().multiply(T(s * (rl + 0.45), y + rise + 0.25 * k, 0)));
    I.add('wadang', B.clone().multiply(m4().makeRotationY(s * Math.PI / 2 + Math.PI).setPosition(s * (rl + 0.62), y + rise + 0.38 * k, 0)).multiply(m4().makeScale(0.3 * k, 0.3 * k, 0.3 * k)));
  }
}
export function skirtRoof(b, I, M, B, w0, d0, w1, d1, y, rise, o = roofO) {
  const y1 = y + rise, O = [[-w0 / 2, y, d0 / 2], [w0 / 2, y, d0 / 2], [w0 / 2, y, -d0 / 2], [-w0 / 2, y, -d0 / 2]], N = [[-w1 / 2, y1, d1 / 2], [w1 / 2, y1, d1 / 2], [w1 / 2, y1, -d1 / 2], [-w1 / 2, y1, -d1 / 2]];
  for (let k = 0; k < 4; k++) { const n = (k + 1) % 4, f = [O[k], O[n], N[n], N[k]]; panFace(b, M, B, ...f); tiles(I, B, ...f, o); ridgeBeam(b, M, B, [O[k][0], y + 0.05, O[k][2]], [N[k][0], y1 + 0.05, N[k][2]], 0.34, 0.4); ridgeBeam(b, M, B, [N[k][0], y1 - 0.02, N[k][2]], [N[n][0], y1 - 0.02, N[n][2]], 0.3, 0.34); }
}
// 踏步（中间台阶、两侧斜坡垂带）
export function stairs(b, M, B, x, z, dir, w, h) {
  const n = Math.max(1, Math.round(h / 0.17)), run = 0.34, g = new GB(1.6), L = n * run;
  for (let i = 0; i < n; i++) g.box(w, h - i * h / n, run + 0.01, { cx: 0, cz: (i + 0.5) * run });
  const M2 = B.clone().multiply(T(x, 0, z, dir)); b.add(M.brick, g.build(), M2);
  for (const s of [-1, 1]) { const x0 = s * (w / 2 + 0.28), q = 0.26; const P = (a, y, zz) => [x0 + a * q, y, zz], e = new GB(1.6);
    const f = [P(-1, h + 0.12, 0), P(1, h + 0.12, 0), P(1, 0.12, L + 0.2), P(-1, 0.12, L + 0.2)]; e.face([f[3], f[2], f[1], f[0]]); e.face([P(1, 0, L + 0.2), P(1, 0, 0), f[1], f[2]]); e.face([P(-1, 0, 0), P(-1, 0, L + 0.2), f[3], f[0]]); e.face([P(-1, 0, L + 0.2), P(1, 0, L + 0.2), f[2], f[3]]); b.add(M.stone, e.build(), M2); }
}
export function platform(b, I, M, B, w, d, h, o = {}) {
  const { y = 0, rail = false, gaps = [], skirt = true } = o;
  b.add(M.podium, new GB(4).box(w, h, d, { y0: y, tx: (w - h * 0.12) / w, tz: (d - h * 0.12) / d }).build(), B);
  b.add(M.stone, new GB(4).box(w + 0.18, 0.2, d + 0.18, { y0: y + h - 0.12 }).build(), B);                        // 压阑石
  if (skirt) b.add(M.brick, new GB(4).box(w + 2.4, 0.1, d + 2.4, { y0: y - 0.02 }).box(w + 0.35, Math.min(0.5, h * 0.35), d + 0.35, { y0: y }).build(), B);   // 散水、土衬
  if (rail && h > 0.8) {
    const run = (x0, z0, x1, z1, ry, gp) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L), k = L / n; for (let i = 0; i < n; i++) { const s = (i + 0.5) * k - L / 2; if (gp.some(([c, g]) => Math.abs(s - c) < g / 2)) continue;
      const t = i * k / L; I.add('rail', B.clone().multiply(T(x0 + (x1 - x0) * t, y + h + 0.08, z0 + (z1 - z0) * t, ry, k, 1, 1))); } };
    const X = w / 2 - 0.35, Z = d / 2 - 0.35, g = (s) => gaps.filter((q) => q[0] === s).map((q) => [q[1], q[2]]);
    run(-X, Z, X, Z, 0, g('S')); run(-X, -Z, X, -Z, 0, g('N')); run(X, Z, X, -Z, Math.PI / 2, g('E')); run(-X, Z, -X, -Z, Math.PI / 2, g('W'));
  }
}
// 一圈檐柱 + 额枋 + 斗栱
export function colonnade(b, I, M, B, w, d, y, ch, o = {}) {
  const { bay = 4.2, r = 0.27, brk = true, arch = true } = o;
  const nx = Math.max(2, Math.round(w / bay)), nz = Math.max(1, Math.round(d / bay)), bs = brk ? 0.86 : 0;
  const put = (x, z, ry) => {
    I.add('column', B.clone().multiply(T(x, y, z, 0, r, ch - bs, r))); I.add('base', B.clone().multiply(T(x, y - 0.02, z, 0, r, 0.26, r)));
    I.add('ring', B.clone().multiply(T(x, y + (ch - bs) * 0.93, z, 0, r, 0.14, r)));
    if (brk) I.add('bracket', B.clone().multiply(T(x, y + ch - bs, z, ry)));
  };
  for (let i = 0; i <= nx; i++) for (const s of [-1, 1]) put(-w / 2 + w * i / nx, s * d / 2, 0);
  for (let j = 1; j < nz; j++) for (const s of [-1, 1]) put(s * w / 2, -d / 2 + d * j / nz, Math.PI / 2);
  if (brk) {   // 补间
    for (let i = 0; i < nx; i++) for (const s of [-1, 1]) I.add('bracket', B.clone().multiply(T(-w / 2 + w * (i + 0.5) / nx, y + ch - bs, s * d / 2, 0, 0.8, 1, 0.8)));
    for (let j = 0; j < nz; j++) for (const s of [-1, 1]) I.add('bracket', B.clone().multiply(T(s * w / 2, y + ch - bs, -d / 2 + d * (j + 0.5) / nz, Math.PI / 2, 0.8, 1, 0.8)));
  }
  if (arch) {
    const g = new GB(1.9), g2 = new GB(2), ly = y + ch - bs;
    for (const s of [-1, 1]) {
      g.box(w + 0.5, 0.42, 0.26, { cz: s * d / 2, y0: ly - 0.42, bottom: true }); g2.box(w + 0.4, 0.18, 0.2, { cz: s * d / 2, y0: ly - 0.92, bottom: true }).box(w + 0.8, 0.2, 0.4, { cz: s * d / 2, y0: y + ch - 0.02, bottom: true });
      g.box(0.26, 0.42, d + 0.5, { cx: s * w / 2, y0: ly - 0.42, bottom: true }); g2.box(0.2, 0.18, d + 0.4, { cx: s * w / 2, y0: ly - 0.92, bottom: true }).box(0.4, 0.2, d + 0.8, { cx: s * w / 2, y0: y + ch - 0.02, bottom: true });
    }
    b.add(M.lintel, g.build(), B); b.add(M.red, g2.build(), B);
  }
}
// 殿身：白壁、壁柱壁带、板门、直棂窗
export function cella(b, I, M, B, w, d, y, h, o = {}) {
  const { bay = 4.2, doors = true, dark = true } = o;
  b.add(M.plaster, new GB(4).box(w, h, d, { y0: y }).build(), B);
  if (dark) b.add(M.dark, new GB(2).box(w + 0.1, 0.5, d + 0.1, { y0: y }).box(w + 0.14, 0.22, d + 0.14, { y0: y + h * 0.72 }).box(w + 0.14, 0.26, d + 0.14, { y0: y + h - 0.26 }).build(), B);
  const side = (L, off, ry, front) => {
    const n = Math.max(1, Math.round(L / bay)), k = L / n, S = B.clone().multiply(T(0, 0, 0, ry)), dg = new GB(2), vg = new GB(2);
    for (let i = 0; i <= n; i++) { const x = -L / 2 + i * k; dg.box(0.26, h, 0.16, { cx: x, cz: off + 0.03, y0: y }); I.add('ring', S.clone().multiply(T(x, y + h * 0.72 + 0.04, off + 0.12, 0, 0.13, 0.2, 0.06))); }
    for (let i = 0; i < n; i++) {
      const x = -L / 2 + (i + 0.5) * k, dr = doors && front && (n < 3 ? i === (n >> 1) : (i % 2 === (n >> 1) % 2));
      if (dr) { const dw = Math.min(2.7, k * 0.68), dh = h * 0.7; vg.box(dw, dh, 0.06, { cx: x, cz: off + 0.02, y0: y }); I.add('door', S.clone().multiply(T(x, y + 0.02, off + 0.12, 0, dw, dh, 1))); I.add('stud', S.clone().multiply(T(x, y + 0.02, off + 0.12, 0, dw, dh, dh * 0.6))); }
      else { const ww = Math.min(2.1, k * 0.58), wh = h * 0.36, wy = y + h * 0.3; vg.box(ww, wh, 0.05, { cx: x, cz: off + 0.02, y0: wy }); I.add('window', S.clone().multiply(T(x, wy, off + 0.1, 0, ww, wh, 1))); }
    }
    b.add(M.dark, dg.build(), S); b.add(M.void, vg.build(), S);
  };
  side(w, d / 2, 0, true); side(w, d / 2, Math.PI, true); side(d, w / 2, Math.PI / 2, false); side(d, w / 2, -Math.PI / 2, false);
}
const ceilSlab = (b, M, B, w, d, y) => b.add(M.dark, new GB(2).box(w, 0.12, d, { y0: y, bottom: true }).build(), B);

// 殿堂：台基 + 回廊 + 殿身 + 四阿顶（可重檐）
export function hall(b, I, M, o) {
  const { x = 0, y = 0, z = 0, ry = 0, w, d, ph = 1.5, ch = 5, dbl = false, eave = 2.1, pm = 3, steps = true, rail = ph > 1.1, k = 1, bay = 4.2, B: B0 = null } = o;
  const B = B0 || T(x, y, z, ry, k), sw = Math.min(8, w * 0.24);
  platform(b, I, M, B, w + 2 * pm, d + 2 * pm, ph, { rail, gaps: [['S', 0, sw + 1.6], ['N', 0, sw + 1.6]], skirt: steps });
  if (steps) { stairs(b, M, B, 0, d / 2 + pm, 0, sw, ph); stairs(b, M, B, 0, -d / 2 - pm, Math.PI, sw, ph); }
  colonnade(b, I, M, B, w, d, ph + 0.08, ch, { bay });
  const ins = Math.min(3, d * 0.2), cw = w - 2 * ins, cd = d - 2 * ins, top = ph + ch + 0.2;
  cella(b, I, M, B, cw, cd, ph + 0.08, ch - 0.1, { bay });
  ceilSlab(b, M, B, w + 0.2, d + 0.2, top - 0.02);
  const ew = w + 2 * eave, ed = d + 2 * eave, sl = 0.5;
  if (!dbl) hipRoof(b, I, M, B, ew, ed, ed * 0.5 * sl, top - eave * sl + 0.42);
  else {
    const y0 = top - eave * sl + 0.42, rise = (eave + ins - 0.3) * sl, uh = 2.7, y2 = y0 + rise - 0.1, e2 = eave * 0.95;
    skirtRoof(b, I, M, B, ew, ed, cw + 0.6, cd + 0.6, y0, rise);
    const uw = cw, ud = cd;
    b.add(M.plaster, new GB(4).box(uw - 0.3, uh, ud - 0.3, { y0: y2 }).build(), B);
    const n = Math.round(uw / 2.4), nn = Math.round(ud / 2.4);
    for (const [L, off, r0, m] of [[uw, ud / 2 - 0.1, 0, n], [uw, ud / 2 - 0.1, Math.PI, n], [ud, uw / 2 - 0.1, Math.PI / 2, nn], [ud, uw / 2 - 0.1, -Math.PI / 2, nn]]) { const S = B.clone().multiply(T(0, 0, 0, r0)); const v = new GB(2); for (let i = 0; i < m; i++) { const xx = -L / 2 + (i + 0.5) * L / m; v.box(L / m * 0.7, 1.2, 0.05, { cx: xx, cz: off - 0.03, y0: y2 + 0.55 }); I.add('window', S.clone().multiply(T(xx, y2 + 0.55, off, 0, L / m * 0.7, 1.2, 1))); } b.add(M.void, v.build(), S); }
    colonnade(b, I, M, B, uw, ud, y2 + 0.2, uh, { bay: bay * 0.9, r: 0.2 });
    const t2 = y2 + uh + 0.4; ceilSlab(b, M, B, uw + 0.2, ud + 0.2, t2 - 0.02);
    hipRoof(b, I, M, B, uw + 2 * e2, ud + 2 * e2, (ud / 2 + e2) * 0.54, t2 - e2 * 0.54 + 0.42);
  }
}
export { Batch, box, merge };
