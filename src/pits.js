import * as THREE from 'three';
import { GB, Batch, T, rng, fbm } from './util.js';
import { PIT1, CHPIT } from './layout.js';
import { FigureField, figureMaterial } from './figures.js';
import { chariotParts, weaponGeo, HORSES, HORSE_Z } from './chariot.js';
import { worldMat } from './core.js';

const E = Math.PI / 2;
// 沿 X 的土梁：截面圆角、梁顶起伏，像真正挖出来的夯土隔墙
function earthBar(x0, x1, zc, w, y, h, seed) {
  const N = Math.round((x1 - x0) / 0.9), S = [[-0.5, 0], [-0.485, 0.35], [-0.46, 0.72], [-0.43, 0.9], [-0.34, 0.985], [-0.12, 1.01], [0.12, 1.01], [0.34, 0.985], [0.43, 0.9], [0.46, 0.72], [0.485, 0.35], [0.5, 0]], pos = [], idx = [], K = S.length;
  for (let i = 0; i <= N; i++) { const x = x0 + (x1 - x0) * i / N, end = Math.min(1, Math.min(i, N - i) / 0.8);
    S.forEach(([a, b], k) => { const n = fbm(x * 0.5 + seed, k * 0.7 + seed, 3) - 0.5, slump = 0.32 * (fbm(x * 0.14 + seed * 3, 2, 3) - 0.5); pos.push(x + (i === 0 ? 1 : i === N ? -1 : 0) * (b * 0.22 + n * 0.15), y + h * b + (b > 0.5 ? n * 0.3 + slump * h * 0.28 : 0), zc + a * w * (1 - 0.06 * (1 - end)) + n * 0.14 * (b > 0.05 ? 1 : 0)); }); }
  for (let i = 0; i < N; i++) for (let k = 0; k < K - 1; k++) { const a = i * K + k, b = a + K; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  for (const [i, f] of [[0, 1], [N, 0]]) for (let k = 1; k < K - 1; k++) { const a = i * K; f ? idx.push(a, a + k + 1, a + k) : idx.push(a, a + k, a + k + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx.map((v, i) => v)); g.computeVertexNormals();
  return g;
}

export class PropInst {   // 少量重复件
  constructor() { this.m = new Map(); }
  add(geo, mat, M) { if (!geo) return; const k = geo.uuid + mat.uuid; if (!this.m.has(k)) this.m.set(k, { geo, mat, l: [] }); this.m.get(k).l.push(M.clone()); }
  build(p) { for (const { geo, mat, l } of this.m.values()) { const q = new THREE.InstancedMesh(geo, mat, l.length); l.forEach((M, i) => q.setMatrixAt(i, M)); q.castShadow = q.receiveShadow = true; q.computeBoundingSphere(); p.add(q); } }
}

// 兵马俑一号坑：东西 230 m、南北 62 m、深约 5 m；10 道夯土隔梁分出 9 条过洞和两侧边廊，军阵面东。
export function buildPit1(scene, M, models) {
  const { cx, cz, L, W, depth } = PIT1, x0 = cx - L / 2, x1 = cx + L / 2, z0 = cz - W / 2, z1 = cz + W / 2, y = -depth, b = new Batch(), grp = new THREE.Group(); scene.add(grp);
  const earth = worldMat(M.TX.rammed, { scale: 3.6, topTex: M.TX.earth, scaleTop: 4, macro: 0.55, streak: 0.35, sat: 0.8, color: 0xd0c4b4 }), floor = worldMat(M.TX.paving, { scale: 2.4, macro: 0.5, sat: 0.7, color: 0xc4b49c });
  const wood = worldMat(M.TX.wood, { scale: 1.8, color: 0x55412f, macro: 0.4 });
  b.add(floor, new GB(2).face([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]]).build());
  // 坑壁：略放坡，口沿有翻土
  const g = new GB(6), sl = 0.55; g.face([[x0 + sl, y, z0 + sl], [x1 - sl, y, z0 + sl], [x1, 0.02, z0], [x0, 0.02, z0]]); g.face([[x1 - sl, y, z1 - sl], [x0 + sl, y, z1 - sl], [x0, 0.02, z1], [x1, 0.02, z1]]); g.face([[x0 + sl, y, z1 - sl], [x0 + sl, y, z0 + sl], [x0, 0.02, z0], [x0, 0.02, z1]]); g.face([[x1 - sl, y, z0 + sl], [x1 - sl, y, z1 - sl], [x1, 0.02, z1], [x1, 0.02, z0]]);
  b.add(earth, g.build());
  const spoil = worldMat(M.TX.earth, { scale: 5, macro: 0.35 }), berm = (a, c, d, e, s) => b.add(spoil, earthBar(a, c, d, e, -0.1, 0.36, s)); berm(x0 - 2.6, x1 + 2.6, z0 - 1.6, 3.4, 3); berm(x0 - 2.6, x1 + 2.6, z1 + 1.6, 3.4, 7);
  for (const [xx, s] of [[x0 - 1.6, 11], [x1 + 1.6, 17]]) { const q = earthBar(-W / 2, W / 2, 0, 3.4, -0.1, 0.36, s); b.add(spoil, q, new THREE.Matrix4().makeRotationY(E).setPosition(xx, 0, cz)); }
  const side = 2.0, cor = 3.3, par = (W - 2 * side - 9 * cor) / 10, px0 = x0 + 4, px1 = x1 - 7.5, corZ = [], parZ = [];
  let z = z0 + side;
  for (let i = 0; i < 10; i++) { parZ.push(z + par / 2); b.add(earth, earthBar(px0, px1, z + par / 2, par, y, 3.35, i * 5.3 + 1)); z += par; if (i < 9) { corZ.push(z + cor / 2); z += cor; } }
  // 西段保留棚木：展示原来“木梁—芦席—封土”的顶棚；其余梁顶留有棚木压槽里的残木
  const r = rng(1974), logs = new PropInst(), lg = new THREE.CylinderGeometry(0.17, 0.19, 1, 10).rotateX(E), post = new THREE.CylinderGeometry(0.14, 0.16, 1, 9).translate(0, 0.5, 0);
  for (const zc of corZ) {
    for (let x = px0 + 0.3; x < px0 + 30 - Math.abs(zc - cz) * 0.25; x += 0.39) logs.add(lg, wood, new THREE.Matrix4().compose(new THREE.Vector3(x, y + 3.47 + (r() - 0.5) * 0.06, zc + (r() - 0.5) * 0.3), new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.02, (r() - 0.5) * 0.05, 0)), new THREE.Vector3(1, 1, cor + 1.2 + r() * 0.5)));
    for (let x = px0 + 34; x < px1; x += 5 + r() * 16) { const t = r(); logs.add(lg, wood, new THREE.Matrix4().compose(new THREE.Vector3(x, y + 3.45, zc + (t < 0.5 ? -1 : 1) * (cor / 2 + 0.55)), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (r() - 0.5) * 0.5, 0)), new THREE.Vector3(0.9, 0.9, 0.9 + r() * 0.6))); }
    for (const s of [-1, 1]) for (let x = px0 + 1; x < px1; x += 2.9) logs.add(post, wood, T(x, y, zc + s * (cor / 2 - 0.13), 0, 0.8, 3.15 + (r() - 0.5) * 0.1, 0.8));
  }
  logs.build(grp);
  // 东侧斜坡门道
  for (const i of [1, 3, 5, 7]) { const zc = corZ[i], q = new GB(4), c = x1 - 0.8; q.face([[c, y, zc + 1.6], [x1 + 0.1, 0.05, zc + 1.6], [x1 + 0.1, 0.05, zc - 1.6], [c, y, zc - 1.6]]); b.add(earth, q.build()); }
  b.build(grp);

  const F = new FigureField(models, figureMaterial()), wp = new PropInst(), wg = Object.fromEntries(['mao', 'pi', 'ge'].map((k) => [k, weaponGeo(k)])), shaft = worldMat(M.TX.wood, { scale: 1, color: 0x4a2c1c }); let men = 0, horses = 0;
  const man = (x, zz, ry, body, o = {}) => {
    const h = o.head || (r() < 0.12 ? 'h3' : ['h0', 'h1', 'h2'][r() * 3 | 0]), X = x + (r() - 0.5) * 0.12, Z = zz + (r() - 0.5) * 0.1, R = ry + (r() - 0.5) * 0.1, s = 0.965 + r() * 0.08;
    F.add({ body, head: h, x: X, y: o.y ?? y, z: Z, ry: R, s, yaw: (r() - 0.5) * 0.22, robe: r() * 8 | 0, tr: r() * 8 | 0, seed: r() }); men++;
    if ((body === 'armor' || body === 'robe') && r() < (o.arm ?? 0.72)) { const k = o.w || ['mao', 'ge', 'pi', 'mao'][r() * 4 | 0], c = Math.cos(R), n = Math.sin(R), hx = -0.246 * s, hz = 0.232 * s, Mx = T(X + c * hx + n * hz, (o.y ?? y) + 0.03, Z - n * hx + c * hz, R + (r() - 0.5) * 0.3).multiply(new THREE.Matrix4().makeRotationX((r() - 0.5) * 0.025)); wp.add(wg[k][0], shaft, Mx); wp.add(wg[k][1], M.bronze, Mx); }
  };
  for (let k = 0; k < 3; k++) for (let i = 0; i < 68; i++) man(x1 - 3.3 - k * 1.4, z0 + 1.5 + i * (W - 3) / 67, E, 'robe', { arm: 0.35 });
  for (let i = 0; i < 68; i++) man(x0 + 2, z0 + 1.4 + i * (W - 2.8) / 67, -E, r() < 0.5 ? 'armor' : 'robe');
  const cp = chariotParts('war'), cars = new PropInst(), chW = worldMat(M.TX.wood, { scale: 0.9, color: 0x6b2b1c, macro: 0.3 });
  corZ.forEach((zc, ci) => {
    const chs = ci % 2 === 1 ? [px1 - 11, px1 - 74, px1 - 140] : [px1 - 44, px1 - 108];
    for (let x = px1 - 1.2; x > px0 + 1; x -= 1.4) {
      const c = chs.find((q) => x <= q && x > q - 7.8);
      if (c !== undefined) {
        if (x + 1.4 > c || x === px1 - 1.2 && c >= x) {
          const ax = c - 5.4, M1 = T(ax, y, zc, E); cars.add(cp.wood, chW, M1); cars.add(cp.trim, M.bronze, M1);
          for (const dz of HORSES) { F.add({ body: 'horse', x: ax + HORSE_Z, y, z: zc - dz, ry: E, s: 0.98 + r() * 0.04, seed: r() }); horses++; }
          man(ax + 0.02, zc, E, 'driver', { y: y + 0.8, head: 'h4' }); man(ax - 0.25, zc + 0.44, E, 'armor', { y: y + 0.8, arm: 1, w: 'mao' }); man(ax - 0.25, zc - 0.42, E, 'armor', { y: y + 0.8, arm: 1, w: 'ge' });
          if (ci % 4 === 1) man(ax - 2.0, zc, E, 'general', { head: 'h5' });
        }
        continue;
      }
      for (const dz of [-1.14, -0.38, 0.38, 1.14]) man(x, zc + dz, E, r() < 0.84 ? 'armor' : 'robe');
    }
  });
  for (let x = px1 - 1; x > px0 + 1; x -= 1.4) { man(x, z0 + 1.25, Math.PI, r() < 0.5 ? 'armor' : 'robe'); man(x, z1 - 1.25, 0, r() < 0.5 ? 'armor' : 'robe'); }
  F.build(grp); cars.build(grp); const w0 = grp.children.length; wp.build(grp); for (const w of grp.children.slice(w0)) w.castShadow = w.geometry.attributes.position.count < 220;
  const ctr = new THREE.Vector3(cx, 0, cz);
  return { count: men, horses, group: grp, update(cam) { grp.visible = cam.distanceTo(ctr) < 2900; if (grp.visible) F.update(cam); } };
}

// 铜车马坑：木椁内前后两乘彩绘铜车，车马面西（二分之一真人大小）
export function buildChariotPit(scene, M, models) {
  const { cx, cz, L, W, depth } = CHPIT, y = -depth, b = new Batch(), grp = new THREE.Group(); scene.add(grp);
  const earth = worldMat(M.TX.rammed, { scale: 3.2, topTex: M.TX.earth, macro: 0.4, streak: 0.3 }), wood = worldMat(M.TX.wood, { scale: 1.5, color: 0x6e5238, macro: 0.4 });
  const x0 = cx - L / 2, x1 = cx + L / 2, z0 = cz - W / 2, z1 = cz + W / 2, g = new GB(4), ld = 1.0, ym = -1.3;
  // 上层放坡 + 生土二层台 + 木椁
  const q0 = [x0, z0, x1, z1], q1 = [x0 + 0.5, z0 + 0.5, x1 - 0.5, z1 - 0.5], q2 = [x0 + 0.5 + ld, z0 + 0.5 + ld, x1 - 0.5 - ld, z1 - 0.5 - ld];
  const ring = (a, ya, c, yc) => { const A = [[a[0], ya, a[3]], [a[2], ya, a[3]], [a[2], ya, a[1]], [a[0], ya, a[1]]], C = [[c[0], yc, c[3]], [c[2], yc, c[3]], [c[2], yc, c[1]], [c[0], yc, c[1]]]; for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; g.face([C[n], C[k], A[k], A[n]]); } };
  ring(q0, 0.02, q1, ym); ring(q1, ym, q2, ym - 0.001); ring(q2, ym, q2, y); b.add(earth, g.build());
  b.add(M.brick, new GB(2).face([[q2[0], y, q2[3]], [q2[2], y, q2[3]], [q2[2], y, q2[1]], [q2[0], y, q2[1]]]).build());
  const w = new GB(1.5), H = -y + ym; for (let i = 0; i < 7; i++) { const yy = y + i * H / 7, hh = H / 7 - 0.02; for (const zz of [q2[1] + 0.1, q2[3] - 0.1]) w.box(q2[2] - q2[0], hh, 0.2, { cx, cz: zz, y0: yy }); for (const xx of [q2[0] + 0.1, q2[2] - 0.1]) w.box(0.2, hh, q2[3] - q2[1], { cx: xx, cz, y0: yy }); }
  for (let i = 0; i <= 6; i++) for (const zz of [q2[1] + 0.26, q2[3] - 0.26]) w.box(0.2, H + 0.1, 0.16, { cx: q2[0] + 0.3 + i * (q2[2] - q2[0] - 0.6) / 6, cz: zz, y0: y });
  b.add(wood, w.build()); b.build(grp);
  const bz = M.bronze, wh = worldMat(M.TX.cloudp, { scale: 0.62, macro: 0.05, side: THREE.DoubleSide }), I = new PropInst(), F = new FigureField(models, figureMaterial({ kind: 'bronze' }), { dist: [9, 22, 60], maxDist: 500 }), k = 0.62;
  [[cx - 0.2, 'umbrella', 'driver'], [cx + 4.1, 'house', 'driver']].forEach(([xx, ty, body], n) => {
    const p = chariotParts(ty), Mx = T(xx, y, cz, -E, k); I.add(p.wood, bz, Mx); I.add(p.trim, M.bronzeGold, Mx); I.add(p.roof, wh, Mx);
    for (const dz of HORSES) F.add({ body: 'horse', x: xx - HORSE_Z * k, y, z: cz + dz * k, ry: -E, s: k, seed: 0.13 + n * 0.3 + dz * 0.1 });
    const fz = n ? 0.62 : 0; F.add({ body, head: 'h4', x: xx - fz * k, y: y + (n ? 0.42 : 0.84) * k, z: cz, ry: -E, s: k * (n ? 0.86 : 0.95), seed: 0.4 + n * 0.2, robe: 2 });
  });
  I.build(grp); F.build(grp); const c = new THREE.Vector3(cx, 0, cz);
  return { group: grp, update(cam) { grp.visible = cam.distanceTo(c) < 900; if (grp.visible) F.update(cam); } };
}
