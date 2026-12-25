import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { norm, cyl } from './util.js';

const V2 = (x, y) => new THREE.Vector2(x, y);
const bx = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.BoxGeometry(w, h, d).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))).translate(x, y, z);
const tube = (pts, r, n = 24, s = 7) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, s);
const merge = (l) => { const g = mergeGeometries(l.map(norm)); g.computeBoundingSphere(); return g; };

// 单辕双轮四马战车，朝 +Z，轮轴在 z=0。type: 'war' 战车 | 'umbrella' 立车（一号铜车）| 'house' 安车（二号铜车）
export function chariotParts(type = 'war') {
  const P = { wood: [], trim: [], roof: [] }, R = 0.68, w = type === 'house' ? 1.0 : 0.92;
  for (const s of [-1, 1]) {   // 轮：牙、毂、30 辐
    const x = s * w; const L = (pts, n) => new THREE.LatheGeometry(pts.map(([r, y]) => V2(r, y)), n).rotateZ(Math.PI / 2).translate(x, R, 0);
    P.wood.push(L([[R - 0.075, -0.03], [R - 0.01, -0.036], [R, -0.02], [R, 0.02], [R - 0.01, 0.036], [R - 0.075, 0.03], [R - 0.075, -0.03]], 56));
    P.trim.push(L([[0, -0.24], [0.055, -0.24], [0.07, -0.15], [0.115, -0.07], [0.125, 0], [0.115, 0.07], [0.07, 0.15], [0.055, 0.24], [0, 0.24]], 20));
    for (let i = 0; i < 30; i++) { const a = i / 30 * Math.PI * 2; P.wood.push(cyl([x, R + Math.cos(a) * 0.1, Math.sin(a) * 0.1], [x, R + Math.cos(a) * (R - 0.06), Math.sin(a) * (R - 0.06)], 0.018, 0.012, 5)); }
    P.trim.push(cyl([x + s * 0.24, R, 0], [x + s * 0.34, R, 0], 0.045, 0.036, 12), bx(0.02, 0.15, 0.02, x + s * 0.29, R, 0));
  }
  P.wood.push(cyl([-w, R, 0], [w, R, 0], 0.045, 0.045, 10));
  P.wood.push(tube([[0, 0.74, -0.75], [0, 0.74, 0.3], [0, 0.78, 1.0], [0, 1.02, 1.9], [0, 1.36, 2.6], [0, 1.5, 3.05]], 0.045, 40, 9));   // 辀
  P.wood.push(cyl([-0.72, 1.5, 2.86], [0.72, 1.5, 2.86], 0.032, 0.032, 9));
  for (const s of [-1, 1]) {
    P.trim.push(cyl([s * 0.72, 1.5, 2.86], [s * 0.78, 1.5, 2.86], 0.04, 0.036, 10));
    P.wood.push(tube([[s * 0.42 - 0.2, 1.12, 2.92], [s * 0.42 - 0.13, 1.36, 2.88], [s * 0.42, 1.55, 2.86], [s * 0.42 + 0.13, 1.36, 2.88], [s * 0.42 + 0.2, 1.12, 2.92]], 0.022, 18, 7));   // 轭
    for (const q of [-0.15, 0.15]) P.trim.push(new THREE.TorusGeometry(0.035, 0.007, 6, 14).translate(s * 0.42 + q, 1.56, 2.86));
    P.trim.push(tube([[s * 0.42, 1.62, 3.32], [s * 0.4, 1.58, 2.7], [s * 0.2, 1.42, 1.5], [s * 0.14, 1.12, 0.42]], 0.0065, 30, 4), tube([[s * 1.2, 1.6, 3.35], [s * 1.02, 1.52, 2.4], [s * 0.4, 1.36, 1.2], [s * 0.16, 1.1, 0.42]], 0.0065, 30, 4), tube([[s * 1.2, 1.12, 2.85], [s * 1.12, 0.98, 1.4], [s * 0.5, 0.8, 0.1]], 0.009, 24, 5));
  }
  if (type !== 'house') {   // 舆
    const W = 1.36, D = 1.02, y = 0.82, zc = -0.12;
    P.wood.push(bx(W, 0.05, D, 0, y, zc)); for (const s of [-1, 1]) P.wood.push(bx(0.06, 0.08, D + 0.06, s * W / 2, y, zc), bx(W + 0.06, 0.08, 0.06, 0, y, zc + s * D / 2));
    const post = (x, z, h) => P.wood.push(cyl([x, y, z], [x, y + h, z], 0.016, 0.014, 6));
    for (let i = 0; i <= 12; i++) post(-W / 2 + W * i / 12, zc + D / 2, 0.42);
    for (const s of [-1, 1]) for (let i = 0; i <= 8; i++) post(s * W / 2, zc - D / 2 + D * i / 8, i < 2 ? 0.24 : 0.42);
    for (const h of [0.14, 0.28, 0.42]) { P.wood.push(cyl([-W / 2, y + h, zc + D / 2], [W / 2, y + h, zc + D / 2], 0.015, 0.015, 6)); for (const s of [-1, 1]) P.wood.push(cyl([s * W / 2, y + h, zc + D / 2], [s * W / 2, y + h, zc - D / 2 + (h > 0.3 ? 0.25 : 0)], 0.015, 0.015, 6)); }
    P.wood.push(cyl([-W / 2, y + 0.62, zc + 0.36], [W / 2, y + 0.62, zc + 0.36], 0.024, 0.024, 8)); for (const s of [-1, 1]) P.wood.push(cyl([s * W / 2, y + 0.4, zc + 0.36], [s * W / 2, y + 0.62, zc + 0.36], 0.02, 0.02, 6));
    P.trim.push(bx(W - 0.08, 0.34, 0.012, 0, y + 0.2, zc + D / 2 - 0.03));
    if (type === 'umbrella') {
      P.trim.push(cyl([0, y, zc], [0, y + 2.06, zc], 0.024, 0.02, 10), new THREE.SphereGeometry(0.05, 12, 8).translate(0, y + 2.1, zc));
      const pr = [[0, 0.09], [0.35, 0.075], [0.75, 0.02], [1.1, -0.07], [1.13, -0.09], [1.1, -0.095], [0.75, -0.005], [0.35, 0.05], [0, 0.06]].map(([r, h]) => V2(r, y + 2.06 + h)); P.roof.push(new THREE.LatheGeometry(pr, 44).translate(0, 0, zc));
      for (let i = 0; i < 22; i++) { const a = i / 22 * 6.2832; P.trim.push(tube([[0, y + 2.04, zc], [Math.cos(a) * 0.6, y + 2.04, zc + Math.sin(a) * 0.6], [Math.cos(a) * 1.12, y + 1.95, zc + Math.sin(a) * 1.12]], 0.009, 8, 4)); }
      P.trim.push(bx(0.09, 0.62, 0.24, W / 2 - 0.06, y + 0.5, zc + 0.12), bx(0.5, 0.05, 0.05, W / 2 - 0.3, y + 0.52, zc + D / 2 + 0.05));
    }
  } else {   // 凸字形车舆：前室御者、后室主人
    const y = 0.8; P.wood.push(bx(1.5, 0.06, 1.55, 0, y, -0.45), bx(0.86, 0.06, 0.62, 0, y, 0.62));
    for (const s of [-1, 1]) { P.roof.push(bx(0.03, 0.74, 1.5, s * 0.74, y + 0.39, -0.45), bx(0.03, 0.3, 0.6, s * 0.42, y + 0.17, 0.62)); P.trim.push(bx(0.045, 0.045, 1.55, s * 0.74, y + 0.77, -0.45));
      for (let i = 0; i < 9; i++) P.trim.push(bx(0.008, 0.012, 0.52, s * 0.762, y + 0.36 + i * 0.04, -0.36)); for (let i = 0; i < 12; i++) P.trim.push(bx(0.008, 0.34, 0.012, s * 0.764, y + 0.52, -0.6 + i * 0.044)); P.trim.push(bx(0.012, 0.4, 0.03, s * 0.766, y + 0.52, -0.64), bx(0.012, 0.4, 0.03, s * 0.766, y + 0.52, -0.08), bx(0.012, 0.03, 0.58, s * 0.766, y + 0.73, -0.36), bx(0.012, 0.03, 0.58, s * 0.766, y + 0.32, -0.36));
      for (const z of [-1.18, 0.28]) P.wood.push(cyl([s * 0.72, y, z], [s * 0.72, y + 1.12, z], 0.022, 0.022, 7)); }
    P.roof.push(bx(1.48, 0.74, 0.03, 0, y + 0.39, 0.3), bx(0.44, 0.74, 0.03, -0.52, y + 0.39, -1.21), bx(0.44, 0.74, 0.03, 0.52, y + 0.39, -1.21), bx(0.58, 0.72, 0.025, 0.58, y + 0.38, -1.48, 0, -1.2, 0), bx(0.86, 0.3, 0.03, 0, y + 0.17, 0.92));
    // 龟甲形篷盖
    const pos = [], idx = [], A = 40, K = 10; for (const [off, fl] of [[0, 0], [-0.028, 1]]) { const b0 = pos.length / 3; for (let j = 0; j <= K; j++) for (let i = 0; i <= A; i++) { const t = j / K, a = i / A * 6.2832, e = (v) => Math.sign(v) * Math.abs(v) ** 0.78; pos.push(e(Math.cos(a)) * 0.98 * t, y + 1.42 + off - 0.32 * t ** 2.2, -0.22 + e(Math.sin(a)) * 1.34 * t); } for (let j = 0; j < K; j++) for (let i = 0; i < A; i++) { const q = b0 + j * (A + 1) + i, r = q + A + 1; if (fl) idx.push(q, r, q + 1, q + 1, r, r + 1); else idx.push(q, q + 1, r, q + 1, r + 1, r); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); P.roof.push(g);
    const e = (v) => Math.sign(v) * Math.abs(v) ** 0.78; for (let i = 0; i < 18; i++) { const a = i / 18 * 6.2832; P.trim.push(tube([0, 0.4, 0.75, 1].map((t) => [e(Math.cos(a)) * 0.97 * t, y + 1.385 - 0.32 * t ** 2.2, -0.22 + e(Math.sin(a)) * 1.33 * t]), 0.01, 8, 4)); }
    P.trim.push(tube(Array.from({ length: 25 }, (_, i) => { const a = i / 24 * 6.2832; return [e(Math.cos(a)) * 0.98, y + 1.09, -0.22 + e(Math.sin(a)) * 1.34]; }), 0.016, 90, 6), cyl([0, y + 1.38, -1.4], [0, y + 1.44, 1.0], 0.02, 0.02, 8));
  }
  return { wood: merge(P.wood), trim: merge(P.trim), roof: P.roof.length ? merge(P.roof) : null };
}
export const HORSES = [-1.24, -0.42, 0.42, 1.24];   // 四马横列
export const HORSE_Z = 2.42;

// 长兵：戈、矛、铍（底端在原点）
export function weaponGeo(kind) {
  const shaft = [cyl([0, 0, 0], [0, 2.75, 0], 0.0135, 0.0125, 6)], hd = [], bl = (w, h, y, t = 0.006) => { const s = new THREE.Shape(); s.moveTo(-w, 0); s.quadraticCurveTo(-w * 1.1, h * 0.4, 0, h); s.quadraticCurveTo(w * 1.1, h * 0.4, w, 0); return new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1, curveSegments: 4 }).translate(0, y, -t / 2); };
  shaft.push(cyl([0, 0, 0], [0, 0.1, 0], 0.017, 0.017, 6));
  if (kind === 'mao') hd.push(cyl([0, 2.68, 0], [0, 2.84, 0], 0.019, 0.013, 7), bl(0.026, 0.2, 2.8));
  if (kind === 'pi') hd.push(cyl([0, 2.7, 0], [0, 2.76, 0], 0.02, 0.02, 7), bl(0.018, 0.36, 2.75));
  if (kind === 'ge') { const s = new THREE.Shape(); s.moveTo(-0.13, 0.035); s.lineTo(0.02, 0.04); s.quadraticCurveTo(0.16, 0.045, 0.24, 0.005); s.quadraticCurveTo(0.15, -0.012, 0.045, -0.02); s.quadraticCurveTo(0.028, -0.1, 0.03, -0.17); s.lineTo(0.004, -0.17); s.lineTo(0, -0.002); s.lineTo(-0.13, -0.002); hd.push(new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false, curveSegments: 5 }).translate(0, 2.62, -0.004).rotateY(-Math.PI / 2)); hd.push(bl(0.016, 0.12, 2.73)); }
  return [merge(shaft), merge(hd)];
}
