import * as THREE from 'three';
import { GB, Batch, T, rng, instanced } from './util.js';
import { OUTER, INNER, PART_Z } from './layout.js';
import { groundMaterial } from './terrain.js';
import { Inst, defineParts, hall, hipRoof, skirtRoof, stairs, platform, colonnade, cella } from './kit.js';

// 带瓦顶的夯土墙
export function wallRun(b, I, M, ax, az, bx, bz, o = {}) {
  const { h = 9, wb = 8, wt = 5.5, gaps = [], cap = 0.9, ext = 0, sp = 0.5 } = o;
  const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), ry = Math.atan2(-dz, dx), segs = []; let s = -ext;
  for (const g of [...gaps].sort((p, q) => p.at - q.at)) { if (g.at - g.w / 2 > s) segs.push([s, g.at - g.w / 2]); s = g.at + g.w / 2; }
  if (L + ext > s) segs.push([s, L + ext]);
  const m = new THREE.Matrix4();
  for (const [s0, s1] of segs) {
    const len = s1 - s0, mid = (s0 + s1) / 2, B = T(ax + dx / L * mid, 0, az + dz / L * mid, ry), sm = wb < 3 ? 0.5 : 1;
    b.add(M.rammed, new GB(6).box(len, h, wb, { tz: wt / wb }).build(), B);
    b.add(M.brick, new GB(2).box(len, 0.35 * sm, wb + 0.5 * sm).build(), B);
    const hw = wt / 2 + cap, ye = h + 0.24, rise = hw * 0.48, yr = ye + rise, l = len / 2;
    b.add(M.dark, new GB(2).box(len, 0.24, wt + 0.3, { y0: h - 0.02 }).build(), B);
    // 挑檐木
    const nb = Math.round(len / 1.6), bg = new GB(2); for (let i = 0; i < nb; i++) bg.box(0.16, 0.18, 2 * hw - 0.35, { cx: -l + (i + 0.5) * len / nb, y0: h + 0.04, bottom: true }); b.add(M.red, bg.build(), B);
    const N = Math.round(len / sp), k = len / N, r = 0.13 * (sm < 1 ? 0.8 : 1), sl = Math.hypot(hw, rise), cs = hw / sl, sn = rise / sl;
    for (const sd of [1, -1]) {
      const g = new THREE.BufferGeometry(), P = [[-l, ye, sd * hw], [l, ye, sd * hw], [l, yr, 0], [-l, yr, 0]], U = [[0, 0], [N, 0], [N, sl / 2.3], [0, sl / 2.3]], idx = sd > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
      g.setAttribute('position', new THREE.Float32BufferAttribute(idx.flatMap((i) => P[i]), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(idx.flatMap((i) => U[i]), 2)); g.computeVertexNormals(); b.add(M.pan, g, B);
      b.add(M.dark, new GB(2).face(sd > 0 ? [[-l, ye - 0.14, hw], [l, ye - 0.14, hw], [l, ye, hw], [-l, ye, hw]] : [[l, ye - 0.14, -hw], [-l, ye - 0.14, -hw], [-l, ye, -hw], [l, ye, -hw]]).build(), B);
      const X = new THREE.Vector3(-sd, 0, 0), n = new THREE.Vector3(0, cs, sd * sn), us = new THREE.Vector3(0, sn, -sd * cs);
      for (let i = 0; i < N; i++) {
        const px = -l + (i + 0.5) * k, y0 = ye + 0.04 - sn * 0.1, z0 = sd * (hw + cs * 0.1);
        m.makeBasis(X.clone().multiplyScalar(r), n.clone().multiplyScalar(r), us.clone().multiplyScalar(sl + 0.1)).setPosition(px, y0, z0); I.add('tube', m.premultiply(B)); m.identity();
        m.makeBasis(X.clone().multiplyScalar(r * 1.1), n.clone().multiplyScalar(r * 1.1), us.clone().multiplyScalar(r * 1.1)).setPosition(px, y0 + 0.02, z0); I.add('wadang', m.premultiply(B)); m.identity();
      }
    }
    b.add(M.ridge, new GB(1).box(len, 0.34 * sm + 0.06, 0.56 * sm, { y0: yr - 0.1 }).box(len, 0.16, 0.3 * sm, { y0: yr + 0.3 * sm }).build(), B);
    b.add(M.dark, new GB(2).face([[l, ye - 0.1, hw], [l, ye - 0.1, -hw], [l, yr, 0]]).face([[-l, ye - 0.1, -hw], [-l, ye - 0.1, hw], [-l, yr, 0]]).build(), B);
  }
}

// 城门：夯土墩台 + 木构门道 + 门楼
function gate(b, I, M, { x, z, ry = 0, h = 9, big = false }) {
  const B = T(x, 0, z, ry), ph = h + 3.2, pd = 15, tz = 0.86, dw = 4.6;
  for (const s of [-1, 1]) b.add(M.rammed, new GB(6).box(20 - dw, ph, pd, { tz, cx: s * (dw + (20 - dw) / 2) }).build(), B);
  b.add(M.rammed, new GB(6).box(2 * dw + 0.1, ph - 7.4, pd * 0.9, { y0: 7.4 }).build(), B);
  const g = new GB(2), r = new GB(2);
  for (let i = 0; i <= 7; i++) { const cz = (i / 7 - 0.5) * (pd * 0.97); for (const s of [-1, 1]) r.box(0.42, 6.2, 0.42, { cx: s * (dw - 0.25), cz }); g.box(2 * dw, 0.42, 0.4, { cz, y0: 6.95, bottom: true });
    for (const s of [-1, 1]) r.face([[s * (dw - 0.35) - 0.2, 6.0, cz + 0.18], [s * (dw - 0.35) + 0.2, 6.0, cz + 0.18], [s * (dw - 1.9) + 0.2, 7.0, cz + 0.18], [s * (dw - 1.9) - 0.2, 7.0, cz + 0.18]]).face([[s * (dw - 0.35) + 0.2, 6.0, cz - 0.18], [s * (dw - 0.35) - 0.2, 6.0, cz - 0.18], [s * (dw - 1.9) - 0.2, 7.0, cz - 0.18], [s * (dw - 1.9) + 0.2, 7.0, cz - 0.18]]); }
  g.box(2 * dw, 0.2, pd * 0.96, { y0: 7.32, bottom: true });
  for (const s of [-1, 1]) g.box(0.5, 0.5, pd * 0.97, { cx: s * (dw - 0.25), y0: 6.2, bottom: true });
  b.add(M.dark, g.build(), B); b.add(M.red, r.build(), B);
  b.add(M.stone, new GB(3).box(2 * dw, 0.14, pd + 4).build(), B);
  // 半开的门扇
  for (const s of [-1, 1]) { const q = B.clone().multiply(T(s * (dw - 0.5), 0.14, -1.2, s > 0 ? Math.PI - 1.15 : 1.15)); const D = new GB(2); for (let i = 0; i < 8; i++) D.box(0.49, 6, 0.14, { cx: 0.26 + i * 0.5 }); for (const yy of [0.9, 3, 5.1]) D.box(4, 0.26, 0.24, { cx: 2.02, y0: yy, bottom: true }); b.add(M.red, D.build(), q); I.add('stud', q.clone().multiply(T(2, 0, 0.07, 0, 7.6, 6, 3))); }
  b.add(M.brick, new GB(3).box(40.2, 0.4, pd * tz + 0.5, { y0: ph - 0.2 }).build(), B);
  // 女墙
  const pr = new GB(3); for (const s of [-1, 1]) { pr.box(39.6, 0.9, 0.45, { cz: s * (pd * tz / 2 - 0.2), y0: ph + 0.2 }); pr.box(0.45, 0.9, pd * tz - 0.4, { cx: s * 19.6, y0: ph + 0.2 }); } b.add(M.plaster, pr.build(), B);
  hall(b, I, M, { B: B.clone().multiply(T(0, ph + 0.2, 0)), w: big ? 29 : 24, d: 8.2, ph: 0.4, ch: 4.4, dbl: big, pm: 1, eave: 1.9, steps: false, rail: false, bay: 3.6 });
}
function cornerTower(b, I, M, x, z, h) {
  b.add(M.rammed, new GB(6).box(14, h + 2.6, 14, { tx: 0.86, tz: 0.86 }).build(), T(x, 0, z));
  b.add(M.brick, new GB(3).box(12.4, 0.35, 12.4, { y0: h + 2.5 }).build(), T(x, 0, z));
  hall(b, I, M, { x, y: h + 2.85, z, w: 7.4, d: 7.4, ph: 0.35, ch: 3.9, pm: 1, eave: 1.7, steps: false, rail: false, bay: 2.5 });
}
// 三出阙：主阙带两重子阙，逐级跌落
function que(b, I, M, x, z, dir) {
  for (const [w, h, d, off, st] of [[12, 15, 12, 0, 2], [9.5, 10.5, 8.5, 9.8, 1], [7.5, 6.8, 6.5, 17.2, 1]]) {
    const B = T(x, 0, z + dir * off), t = 0.86, tw = w * t, td = d * t;
    platform(b, I, M, B, w + 2, d + 2, 0.7, {});
    b.add(M.rammed, new GB(6).box(w, h, d, { tx: t, tz: t }).build(), B);
    const g = new GB(2); for (let i = 1; i <= 2; i++) { const k = 1 - (1 - t) * i / 3; g.box(w * k + 0.12, 0.28, d * k + 0.12, { y0: h * i / 3 }); } b.add(M.dark, g.build(), B);
    let y = h, cw = tw + 0.6, cd = td + 0.6;
    for (let s = 0; s < st; s++) {
      b.add(M.brick, new GB(2).box(cw + 0.8, 0.3, cd + 0.8, { y0: y - 0.1, bottom: true }).build(), B);
      colonnade(b, I, M, B, cw, cd, y + 0.2, 3.1, { bay: 2.6, r: 0.17 }); cella(b, I, M, B, cw - 1, cd - 1, y + 0.2, 3, { bay: 2.6, doors: false });
      y += 3.5; const e = 1.7;
      if (s < st - 1) { skirtRoof(b, I, M, B, cw + 2 * e, cd + 2 * e, cw - 0.4, cd - 0.4, y - e * 0.5 + 0.3, (e + 0.2) * 0.5); y += 0.25; cw -= 0.9; cd -= 0.9; }
      else hipRoof(b, I, M, B, cw + 2 * e, cd + 2 * e, (cd / 2 + e) * 0.52, y - e * 0.52 + 0.4);
    }
  }
}
function rectWalls(b, I, M, R, o, gates, gw = 40) {
  const g = (l, base) => (l || []).map((v) => ({ at: v - base, w: gw })), e = (o.wb || 8) / 2;
  wallRun(b, I, M, R.x0, R.z1, R.x1, R.z1, { ...o, ext: e, gaps: g(gates.S, R.x0) }); wallRun(b, I, M, R.x0, R.z0, R.x1, R.z0, { ...o, ext: e, gaps: g(gates.N, R.x0) });
  wallRun(b, I, M, R.x1, R.z0, R.x1, R.z1, { ...o, ext: e, gaps: g(gates.E, R.z0) }); wallRun(b, I, M, R.x0, R.z0, R.x0, R.z1, { ...o, ext: e, gaps: g(gates.W, R.z0) });
}
// 寝殿：高台建筑。底层回廊环抱夯土高台，台上重檐大殿
function qindian(b, I, M, x, z) {
  const B = T(x, 0, z);
  platform(b, I, M, B, 82, 74, 1.5, { rail: true, gaps: [['S', 0, 14], ['N', 0, 14], ['E', 0, 10], ['W', 0, 10]] });
  stairs(b, M, B, 0, 37, 0, 12, 1.5); stairs(b, M, B, 0, -37, Math.PI, 12, 1.5); stairs(b, M, B, 41, 0, Math.PI / 2, 8, 1.5); stairs(b, M, B, -41, 0, -Math.PI / 2, 8, 1.5);
  const B1 = B.clone().multiply(T(0, 1.5, 0)), pw = 50, pd = 44, ph = 6.4;
  // 底层回廊
  colonnade(b, I, M, B1, pw + 10, pd + 10, 0.08, 4.4, { bay: 4 });
  b.add(M.podium, new GB(4).box(pw, ph, pd).build(), B1);
  cella(b, I, M, B1, pw + 0.3, pd + 0.3, 0.05, 4.9, { bay: 5 });
  b.add(M.dark, new GB(2).box(pw + 10.2, 0.12, pd + 10.2, { y0: 4.65, bottom: true }).build(), B1);
  skirtRoof(b, I, M, B1, pw + 14.2, pd + 14.2, pw + 0.2, pd + 0.2, 4.0, 2.55);
  const B2 = B1.clone().multiply(T(0, ph, 0));
  platform(b, I, M, B2, pw + 0.8, pd + 0.8, 0.5, { y: -0.2, skirt: false });
  // 台顶栏杆
  for (const [L, off, r0] of [[pw, pd / 2, 0], [pw, pd / 2, Math.PI], [pd, pw / 2, Math.PI / 2], [pd, pw / 2, -Math.PI / 2]]) for (let i = 0; i < L; i++) I.add('rail', B2.clone().multiply(T(0, 0, 0, r0)).multiply(T(-L / 2 + i, 0.32, off)));
  hall(b, I, M, { B: B2.clone().multiply(T(0, 0.3, 0)), w: 38, d: 27, ph: 1.2, ch: 6, dbl: true, pm: 2.4, eave: 2.7, rail: false, bay: 4.4 });
  // 登台大阶穿廊而上
  for (const s of [0, Math.PI]) { const q = B1.clone().multiply(T(0, 0, 0, s)); stairs(b, M, q, 0, pd / 2 + 0.3, 0, 7, 6.3); }
}

export function buildPark(scene, M) {
  const b = new Batch(), I = defineParts(new Inst(), M), oh = 9, ih = 10;
  rectWalls(b, I, M, OUTER, { h: oh }, { S: [0], N: [0], E: [0], W: [0] });
  rectWalls(b, I, M, INNER, { h: ih }, { S: [0], N: [-145, 145], E: [0], W: [0] });
  const H = Math.PI / 2;
  for (const [gx, gz, ry, big, h] of [[0, OUTER.z1, 0, 1, oh], [0, OUTER.z0, 0, 0, oh], [OUTER.x1, 0, H, 1, oh], [OUTER.x0, 0, -H, 1, oh], [0, INNER.z1, 0, 1, ih], [-145, INNER.z0, 0, 0, ih], [145, INNER.z0, 0, 0, ih], [INNER.x1, 0, H, 1, ih], [INNER.x0, 0, -H, 1, ih]]) gate(b, I, M, { x: gx, z: gz, ry, h, big: !!big });
  wallRun(b, I, M, INNER.x0, PART_Z, INNER.x1, PART_Z, { h: 8, wb: 6, wt: 4.2, gaps: [{ at: 145, w: 40 }, { at: 435, w: 40 }] });
  gate(b, I, M, { x: -145, z: PART_Z, h: 8 }); gate(b, I, M, { x: 145, z: PART_Z, h: 8 });
  wallRun(b, I, M, 0, INNER.z0, 0, PART_Z, { h: 8, wb: 6, wt: 4.2 });
  for (const R of [OUTER, INNER]) for (const x of [R.x0, R.x1]) for (const z of [R.z0, R.z1]) cornerTower(b, I, M, x, z, R === OUTER ? oh : ih);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) que(b, I, M, sx * 385, sz * 21, sz);
  qindian(b, I, M, -55, -228);
  // 便殿建筑群
  for (let k = 0; k < 3; k++) {
    const z = -362 - k * 86;
    hall(b, I, M, { x: -218, z, w: 42, d: 16, ph: 1.7, ch: 5, dbl: k === 0 });
    for (const sx of [-263, -173]) hall(b, I, M, { x: sx, z: z - 44, ry: H, w: 26, d: 9, ph: 1, ch: 4, pm: 1.6, eave: 1.7 });
    hall(b, I, M, { x: -75, z: -360 - k * 78, w: k === 0 ? 46 : 38, d: k === 0 ? 20 : 15, ph: 1.8, ch: 5.2, dbl: k === 0 });
  }
  const low = { h: 3.4, wb: 1.7, wt: 1.3, cap: 0.55, sp: 0.45 };
  wallRun(b, I, M, -278, -320, -158, -320, { ...low, gaps: [{ at: 60, w: 8 }] }); wallRun(b, I, M, -278, -612, -158, -612, low); wallRun(b, I, M, -278, -612, -278, -320, low); wallRun(b, I, M, -158, -612, -158, -320, { ...low, gaps: [{ at: 150, w: 8 }] });
  // 园寺吏舍
  for (let k = 0; k < 5; k++) {
    const z = -335 - k * 70;
    hall(b, I, M, { x: -390, z, w: 52, d: 12, ph: 1, ch: 4.2, pm: 2, eave: 1.9 });
    if (k < 4) for (const sx of [-1, 1]) hall(b, I, M, { x: -390 + sx * 56, z: z - 35, ry: H, w: 24, d: 8, ph: 0.8, ch: 3.8, pm: 1.4, eave: 1.6 });
  }
  wallRun(b, I, M, -472, -300, -308, -300, { ...low, gaps: [{ at: 82, w: 8 }] }); wallRun(b, I, M, -472, -662, -308, -662, low); wallRun(b, I, M, -472, -662, -472, -300, low); wallRun(b, I, M, -308, -662, -308, -300, low);
  // 食官
  hall(b, I, M, { x: -390, z: -150, w: 44, d: 14, ph: 1.2, ch: 4.6 }); hall(b, I, M, { x: -390, z: -212, w: 36, d: 12, ph: 1, ch: 4.2 });
  b.build(scene); const n = I.build(scene);

  // 陪葬墓封土
  const r = rng(33), items = [], cells = [];
  for (let x = 42; x <= 262; x += 44) for (let z = -345; z >= -905; z -= 62) if (Math.abs(x - 145) > 20) cells.push([x, z]);
  cells.sort(() => r() - 0.5);
  for (const [x, z] of cells.slice(0, 33)) items.push({ x: x + (r() - 0.5) * 8, y: -0.3, z: z + (r() - 0.5) * 10, sx: 10 + r() * 5, sy: 3.4 + r() * 2.4, sz: 10 + r() * 5, ry: r() * 3 });
  for (let i = 0; i < 17; i++) items.push({ x: 860 + (r() - 0.5) * 10, y: -0.3, z: -240 + i * 27 + (i > 7 ? 44 : 0), sx: 9 + r() * 3, sy: 3 + r() * 1.5, sz: 9 + r() * 3 });
  const pf = [[1.25, 0], [1.02, 0.09], [0.84, 0.36], [0.62, 0.68], [0.4, 0.89], [0.18, 0.98], [0, 1]].map(([a, c]) => new THREE.Vector2(a, c));
  scene.add(instanced(new THREE.LatheGeometry(new THREE.SplineCurve(pf).getPoints(18), 36), groundMaterial(M.TX, 1), items));
  const v = new THREE.Vector3();
  // 细小构件按距离整格剔除
  return { parts: n, update(cam) { for (const [q, far] of I.lod) { const s = q.boundingSphere; q.visible = v.copy(s.center).distanceTo(cam) - s.radius < far; } } };
}
