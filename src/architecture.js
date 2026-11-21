import * as THREE from 'three';
import { GB, Batch, T, beam, rng, instanced } from './util.js';
import { OUTER, INNER, PART_Z } from './layout.js';
import { groundMaterial } from './terrain.js';

// 四阿（庑殿）顶：秦代屋面平直无举折
function hipRoof(b, M, B, w, d, rise, y) {
  const rl = Math.max(w - d, 0) / 2 + Math.min(w, d) * 0.1;
  const A = [-w / 2, y, d / 2], Bq = [w / 2, y, d / 2], C = [w / 2, y, -d / 2], D = [-w / 2, y, -d / 2];
  const R1 = [-rl, y + rise, 0], R2 = [rl, y + rise, 0];
  const g = new GB(4);
  g.face([A, Bq, R2, R1]).face([C, D, R1, R2]).face([Bq, C, R2]).face([D, A, R1]);
  b.add(M.tile, g.build(), B);
  b.add(M.ridge, new THREE.BoxGeometry(rl * 2 + 1.2, 0.75, 0.6).translate(0, y + rise + 0.15, 0), B);
  for (const [c, rr] of [[A, R1], [Bq, R2], [C, R2], [D, R1]]) {
    b.add(M.ridge, beam([c[0], c[1] + 0.12, c[2]], [rr[0], rr[1] + 0.1, rr[2]], 0.42, 0.42), B);
  }
  for (const s of [-1, 1]) {   // 脊端起翘
    b.add(M.ridge, new GB(4).box(0.6, 1.3, 0.6, { tx: 0.5, tz: 0.6, cx: s * (rl + 0.5), y0: y + rise + 0.3 }).build(), B);
  }
}
function skirtRoof(b, M, B, w0, d0, w1, d1, y, rise) {
  const g = new GB(4), y1 = y + rise;
  const o = [[-w0 / 2, y, d0 / 2], [w0 / 2, y, d0 / 2], [w0 / 2, y, -d0 / 2], [-w0 / 2, y, -d0 / 2]];
  const i = [[-w1 / 2, y1, d1 / 2], [w1 / 2, y1, d1 / 2], [w1 / 2, y1, -d1 / 2], [-w1 / 2, y1, -d1 / 2]];
  for (let k = 0; k < 4; k++) {
    const n = (k + 1) % 4;
    g.face([o[k], o[n], i[n], i[k]]);
    b.add(M.ridge, beam([o[k][0], y + 0.12, o[k][2]], [i[k][0], y1 + 0.1, i[k][2]], 0.4, 0.4), B);
  }
  b.add(M.tile, g.build(), B);
}

// 高台殿宇：夯土台基 + 回廊列柱 + 白壁 + 四阿顶
export function hall(b, M, o) {
  const { x = 0, y = 0, z = 0, ry = 0, w, d, ph = 1.5, ch = 5, dbl = false, eave = 2.4, pm = 3, steps = true } = o;
  const B = T(x, y, z, ry);
  const pw = w + 2 * pm, pd = d + 2 * pm;
  b.add(M.rammedFine, new GB(6).box(pw, ph, pd, { tx: (pw - 0.8) / pw, tz: (pd - 0.8) / pd }).build(), B);
  b.add(M.stone, new GB(5).box(pw - 0.8, 0.1, pd - 0.8, { y0: ph - 0.02 }).build(), B);
  if (steps) {
    const n = Math.ceil(ph / 0.45), g = new GB(5);
    for (const sg of [1, -1]) for (let i = 0; i < n; i++) {
      g.box(Math.min(9, w * 0.3), (i + 1) * ph / n, 0.62, { cz: sg * (pd / 2 + (n - i - 0.5) * 0.6) });
    }
    b.add(M.stone, g.build(), B);
  }
  // 列柱
  const nx = Math.max(2, Math.round(w / 4.6)), nz = Math.max(1, Math.round(d / 4.6));
  const col = new THREE.CylinderGeometry(0.3, 0.36, ch, 8).translate(0, ph + ch / 2, 0);
  const base = new THREE.CylinderGeometry(0.5, 0.56, 0.22, 8).translate(0, ph + 0.11, 0);
  const put = (cx, cz) => { b.add(M.timber, col, B.clone().multiply(T(cx, 0, cz))); b.add(M.stone, base, B.clone().multiply(T(cx, 0, cz))); };
  for (let i = 0; i <= nx; i++) for (const s of [-1, 1]) put(-w / 2 + w * i / nx, s * d / 2);
  for (let j = 1; j < nz; j++) for (const s of [-1, 1]) put(s * w / 2, -d / 2 + d * j / nz);
  // 殿身
  const ins = Math.min(3.2, d * 0.22), cw = w - 2 * ins, cd = d - 2 * ins;
  b.add(M.plaster, new GB(4).box(cw, ch - 0.6, cd, { y0: ph }).build(), B);
  b.add(M.timberDark, new GB(4).box(cw + 0.12, 1.0, cd + 0.12, { y0: ph }).build(), B);
  const nd = Math.max(1, Math.floor(cw / 7)), dg = new GB(4);
  for (let i = 0; i < nd; i++) for (const s of [-1, 1]) {
    dg.box(2.6, ch - 1.9, 0.2, { cx: (i - (nd - 1) / 2) * (cw / nd), cz: s * (cd / 2 + 0.05), y0: ph });
  }
  b.add(M.door, dg.build(), B);
  // 额枋、斗栱层、檐口
  b.add(M.timberDark, new GB(4).box(w + 0.7, 0.65, d + 0.7, { y0: ph + ch - 0.65 }).build(), B);
  b.add(M.timber, new GB(4).box(w + 1.9, 0.5, d + 1.9, { y0: ph + ch }).build(), B);
  let yr = ph + ch + 0.5;
  const ew = w + 2 * eave, ed = d + 2 * eave;
  b.add(M.timberDark, new GB(4).box(ew, 0.26, ed, { y0: yr, bottom: true }).build(), B);
  yr += 0.26;
  if (!dbl) {
    hipRoof(b, M, B, ew + 0.3, ed + 0.3, ed * 0.27, yr);
  } else {
    const rise = (eave + ins) * 0.46, uh = 2.4;
    skirtRoof(b, M, B, ew + 0.3, ed + 0.3, cw + 0.4, cd + 0.4, yr, rise);
    const y2 = yr + rise - 0.25;
    b.add(M.plaster, new GB(4).box(cw, uh, cd, { y0: y2 }).build(), B);
    b.add(M.timberDark, new GB(4).box(cw + 0.5, 0.55, cd + 0.5, { y0: y2 + uh - 0.55 }).build(), B);
    b.add(M.timber, new GB(4).box(cw + 1.6, 0.45, cd + 1.6, { y0: y2 + uh }).build(), B);
    const e2 = eave * 0.9, uw = cw + 2 * e2, ud = cd + 2 * e2;
    b.add(M.timberDark, new GB(4).box(uw, 0.26, ud, { y0: y2 + uh + 0.45, bottom: true }).build(), B);
    hipRoof(b, M, B, uw + 0.3, ud + 0.3, ud * 0.3, y2 + uh + 0.71);
  }
}

// 带瓦顶的夯土墙
export function wallRun(b, M, ax, az, bx, bz, o = {}) {
  const { h = 9, wb = 8, wt = 5.5, gaps = [], cap = 1.0, ext = 0 } = o;
  const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), ry = Math.atan2(-dz, dx);
  const segs = [];
  let s = -ext;
  for (const g of [...gaps].sort((p, q) => p.at - q.at)) {
    if (g.at - g.w / 2 > s) segs.push([s, g.at - g.w / 2]);
    s = g.at + g.w / 2;
  }
  if (L + ext > s) segs.push([s, L + ext]);
  for (const [s0, s1] of segs) {
    const len = s1 - s0, mid = (s0 + s1) / 2;
    const B = T(ax + dx / L * mid, 0, az + dz / L * mid, ry);
    b.add(M.rammed, new GB(6).box(len, h, wb, { tz: wt / wb }).build(), B);
    const hw = wt / 2 + cap, ye = h + 0.12, yr = ye + hw * 0.45, l = len / 2;
    const g = new GB(4);
    g.face([[-l, ye, hw], [l, ye, hw], [l, yr, 0], [-l, yr, 0]]).face([[l, ye, -hw], [-l, ye, -hw], [-l, yr, 0], [l, yr, 0]]);
    g.face([[l, ye, hw], [l, ye, -hw], [l, yr, 0]]).face([[-l, ye, -hw], [-l, ye, hw], [-l, yr, 0]]);
    b.add(M.tile, g.build(), B);
    b.add(M.timberDark, new GB(4).box(len, 0.22, 2 * hw - 0.08, { y0: h - 0.1, bottom: true }).build(), B);
    b.add(M.ridge, new GB(4).box(len, 0.42, 0.5, { y0: yr - 0.14 }).build(), B);
  }
}

// 城门：夯土墩台 + 门道 + 门楼
function gate(b, M, { x, z, ry = 0, h = 9, big = false }) {
  const B = T(x, 0, z, ry), ph = h + 3.5, pd = 15, tz = 0.84;
  for (const s of [-1, 1]) b.add(M.rammed, new GB(6).box(15, ph, pd, { tz, cx: s * 12.5 }).build(), B);
  b.add(M.rammed, new GB(6).box(10.2, ph - 7.6, pd * 0.86, { y0: 7.6 }).build(), B);
  b.add(M.timberDark, new GB(4).box(10.1, 0.6, pd * 0.9, { y0: 7.05, bottom: true }).build(), B);
  for (const s of [-1, 1]) for (const k of [-1, 1]) {
    b.add(M.timberDark, new GB(4).box(0.5, 7.1, 0.5, { cx: s * 4.75, cz: k * pd * 0.4 }).build(), B);
  }
  const dg = new GB(4);
  for (const s of [-1, 1]) dg.box(4.4, 6.9, 0.3, { cx: s * 2.3 });
  b.add(M.door, dg.build(), B);
  b.add(M.stone, new GB(5).box(40, 0.12, pd * tz, { y0: ph - 0.04 }).build(), B);
  hall(b, M, { x, y: ph, z, ry, w: big ? 30 : 25, d: 8, ph: 0.5, ch: 4.3, dbl: big, pm: 1.4, eave: 2.1, steps: false });
}

// 角楼
function cornerTower(b, M, x, z, h) {
  b.add(M.rammed, new GB(6).box(14, h + 2.6, 14, { tx: 0.84, tz: 0.84 }).build(), T(x, 0, z));
  hall(b, M, { x, y: h + 2.6, z, w: 6.6, d: 6.6, ph: 0.4, ch: 3.6, pm: 1.2, eave: 1.9, steps: false });
}

// 三出阙：主阙带两重子阙，逐级向外跌落
function que(b, M, x, z, dir) {
  const blocks = [[12, 16, 12, 0], [9.5, 12, 8.5, 9.8], [7.5, 8.5, 6.5, 17.2]];
  for (const [w, h, d, off] of blocks) {
    const B = T(x, 0, z + dir * off), t = 0.85, tw = w * t, td = d * t;
    b.add(M.rammed, new GB(6).box(w, h, d, { tx: t, tz: t }).build(), B);
    b.add(M.timber, new GB(4).box(tw + 0.5, 1.5, td + 0.5, { y0: h }).build(), B);
    b.add(M.timberDark, new GB(4).box(tw + 1.4, 0.5, td + 1.4, { y0: h + 1.5 }).build(), B);
    b.add(M.timberDark, new GB(4).box(tw + 4, 0.24, td + 4, { y0: h + 2, bottom: true }).build(), B);
    hipRoof(b, M, B, tw + 4.3, td + 4.3, (td + 4) * 0.3, h + 2.24);
  }
}

function rectWalls(b, M, R, o, gates, gw = 40) {
  const g = (list, base) => (list || []).map((v) => ({ at: v - base, w: gw }));
  const e = (o.wb || 8) / 2;
  wallRun(b, M, R.x0, R.z1, R.x1, R.z1, { ...o, ext: e, gaps: g(gates.S, R.x0) });
  wallRun(b, M, R.x0, R.z0, R.x1, R.z0, { ...o, ext: e, gaps: g(gates.N, R.x0) });
  wallRun(b, M, R.x1, R.z0, R.x1, R.z1, { ...o, ext: e, gaps: g(gates.E, R.z0) });
  wallRun(b, M, R.x0, R.z0, R.x0, R.z1, { ...o, ext: e, gaps: g(gates.W, R.z0) });
}

export function buildPark(scene, M) {
  const b = new Batch();
  const oh = 9, ih = 10;
  // 外城、内城
  rectWalls(b, M, OUTER, { h: oh }, { S: [0], N: [0], E: [0], W: [0] });
  rectWalls(b, M, INNER, { h: ih }, { S: [0], N: [-145, 145], E: [0], W: [0] });
  for (const [gx, gz, ry, big] of [[0, OUTER.z1, 0, 1], [0, OUTER.z0, 0, 0], [OUTER.x1, 0, Math.PI / 2, 1], [OUTER.x0, 0, Math.PI / 2, 1]]) {
    gate(b, M, { x: gx, z: gz, ry, h: oh, big: !!big });
  }
  for (const [gx, gz, ry, big] of [[0, INNER.z1, 0, 1], [-145, INNER.z0, 0, 0], [145, INNER.z0, 0, 0], [INNER.x1, 0, Math.PI / 2, 1], [INNER.x0, 0, Math.PI / 2, 1]]) {
    gate(b, M, { x: gx, z: gz, ry, h: ih, big: !!big });
  }
  // 内城隔墙
  wallRun(b, M, INNER.x0, PART_Z, INNER.x1, PART_Z, { h: 8, wb: 6, wt: 4.2, gaps: [{ at: 145, w: 40 }, { at: 435, w: 40 }] });
  gate(b, M, { x: -145, z: PART_Z, h: 8 });
  gate(b, M, { x: 145, z: PART_Z, h: 8 });
  wallRun(b, M, 0, INNER.z0, 0, PART_Z, { h: 8, wb: 6, wt: 4.2 });
  for (const R of [OUTER, INNER]) for (const x of [R.x0, R.x1]) for (const z of [R.z0, R.z1]) cornerTower(b, M, x, z, R === OUTER ? oh : ih);
  // 东、西门之间的三出阙
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) que(b, M, sx * 385, sz * 21, sz);

  // 寝殿
  b.add(M.rammedFine, new GB(6).box(78, 1.6, 70, { tx: 0.985, tz: 0.985 }).build(), T(-55, 0, -228));
  b.add(M.stone, new GB(5).box(14, 0.8, 4, { cz: 36.5 }).box(14, 0.8, 4, { cz: -36.5 }).build(), T(-55, 0, -228));
  hall(b, M, { x: -55, y: 1.6, z: -228, w: 46, d: 32, ph: 3, ch: 6.6, dbl: true, pm: 7, eave: 3 });
  // 便殿建筑群
  for (let k = 0; k < 3; k++) {
    const z = -362 - k * 86;
    hall(b, M, { x: -218, z, w: 42, d: 16, ph: 1.7, ch: 5, dbl: k === 0 });
    hall(b, M, { x: -263, z: z - 44, ry: Math.PI / 2, w: 26, d: 9, ph: 1, ch: 4, pm: 1.6, eave: 1.8 });
    hall(b, M, { x: -173, z: z - 44, ry: Math.PI / 2, w: 26, d: 9, ph: 1, ch: 4, pm: 1.6, eave: 1.8 });
    hall(b, M, { x: -75, z: -360 - k * 78, w: k === 0 ? 46 : 38, d: k === 0 ? 20 : 15, ph: 1.8, ch: 5.2, dbl: k === 0 });
  }
  const low = { h: 3.6, wb: 1.8, wt: 1.3, cap: 0.6 };
  wallRun(b, M, -278, -320, -158, -320, { ...low, gaps: [{ at: 60, w: 8 }] });
  wallRun(b, M, -278, -612, -158, -612, low);
  wallRun(b, M, -278, -612, -278, -320, low);
  wallRun(b, M, -158, -612, -158, -320, { ...low, gaps: [{ at: 150, w: 8 }] });
  // 园寺吏舍（内外城之间西侧）
  for (let k = 0; k < 5; k++) {
    const z = -335 - k * 70;
    hall(b, M, { x: -390, z, w: 52, d: 12, ph: 1, ch: 4.2, pm: 2, eave: 2 });
    if (k < 4) for (const sx of [-1, 1]) hall(b, M, { x: -390 + sx * 56, z: z - 35, ry: Math.PI / 2, w: 24, d: 8, ph: 0.8, ch: 3.8, pm: 1.4, eave: 1.7 });
  }
  wallRun(b, M, -472, -300, -308, -300, { ...low, gaps: [{ at: 82, w: 8 }] });
  wallRun(b, M, -472, -662, -308, -662, low);
  wallRun(b, M, -472, -662, -472, -300, low);
  wallRun(b, M, -308, -662, -308, -300, low);
  // 食官
  hall(b, M, { x: -390, z: -150, w: 44, d: 14, ph: 1.2, ch: 4.6 });
  hall(b, M, { x: -390, z: -212, w: 36, d: 12, ph: 1, ch: 4.2 });
  b.build(scene);

  // 陪葬墓封土
  const r = rng(33), items = [];
  const cells = [];
  for (let x = 42; x <= 262; x += 44) for (let z = -345; z >= -905; z -= 62) if (Math.abs(x - 145) > 20) cells.push([x, z]);
  cells.sort(() => r() - 0.5);
  for (const [x, z] of cells.slice(0, 33)) items.push({ x: x + (r() - 0.5) * 8, y: -0.3, z: z + (r() - 0.5) * 10, sx: 9 + r() * 5, sy: 3 + r() * 2.2, sz: 9 + r() * 5, ry: r() * 3 });
  for (let i = 0; i < 17; i++) items.push({ x: 860 + (r() - 0.5) * 10, y: -0.3, z: -220 + i * 27, sx: 8 + r() * 3, sy: 2.6 + r() * 1.5, sz: 8 + r() * 3 });
  const dome = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  scene.add(instanced(dome, groundMaterial(M, 1, 0.05), items));
}
