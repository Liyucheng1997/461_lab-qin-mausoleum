import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GB, Batch, T, rng, fbm, ridged, smoothstep, clamp, norm, cyl } from './util.js';
import { VOID, TOMB } from './layout.js';
import { moundH } from './mound.js';
import { canvasTex } from './textures.js';
import { mat, inject, worldMat, lampU, NOISE } from './core.js';
import { Inst, defineParts, hall } from './kit.js';
import { FigureField, figureMaterial } from './figures.js';
import { PropInst } from './pits.js';
import { weaponGeo } from './chariot.js';

const V2 = (x, y) => new THREE.Vector2(x, y);
const merge = (l) => mergeGeometries(l.map(norm));
const tube = (pts, r, n = 24, s = 7) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, s);
// 剖面多边形（z,y）→ 位于 x = off、朝东的面
function section(pts, m, off) {
  const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([z, y]) => V2(-z, y)))).rotateY(Math.PI / 2).translate(off, 0, 0), q = new THREE.Mesh(g, m);
  q.receiveShadow = true; return q;
}
const mirror = (p) => p.map(([z, y]) => [-z, y]).reverse();
const SPR = -20.5, CROWN = -14.6;
const vaultY = (z, hz) => SPR + (CROWN - SPR) * Math.sqrt(Math.max(0, 1 - (z / hz) ** 2));

// ---------- 星图 ----------
function starData(hx, hz) {
  const r = rng(28), S = [], L = [];
  for (let k = 0; k < 28; k++) {   // 二十八宿环列
    const a = k / 28 * 6.283, cx = Math.cos(a) * hx * 0.74, cz = Math.sin(a) * hz * 0.72; let px = cx, pz = cz; const n = 3 + (r() * 5 | 0);
    for (let i = 0; i < n; i++) { S.push([px, pz, 0.09 + r() * 0.05]); if (i) L.push([S[S.length - 2], S[S.length - 1]]); px += (r() - 0.5) * 5.2; pz += (r() - 0.5) * 4.4; px = clamp(px, -hx + 1, hx - 1); pz = clamp(pz, -hz + 2.5, hz - 2.5); }
  }
  const D = [[0, 0], [2.0, 0.5], [3.7, 1.4], [5.5, 2.2], [5.9, 4.3], [8.8, 4.6], [8.7, 2.3]].map(([a, b]) => [a - 4.4, b - 2.2, 0.17]);   // 北斗
  D.forEach((p, i) => { S.push(p); if (i) L.push([D[i - 1], p]); }); L.push([D[3], D[6]]);
  const F = []; for (let i = 0; i < 1500; i++) { const mw = r() < 0.5, x = (r() * 2 - 1) * hx, z = mw ? clamp(x * 0.42 + (r() + r() + r() - 1.5) * 9, -hz, hz) * 0.97 : (r() * 2 - 1) * hz * 0.95; F.push([x, z, 0.018 + r() ** 4 * 0.05]); }
  return { S, L, F };
}

export function buildTomb(renderer, scene, M, models) {
  const N = M.inner, TX = M.TX, grp = new THREE.Group(), cut = new THREE.Group(), east = new THREE.Group(); grp.visible = false; scene.add(grp); grp.add(cut, east);
  const { hx, hz, floor: F, ceil: C, stone: ST, roof: RF } = TOMB, ys = F, DS = { side: THREE.DoubleSide };

  // ================= 剖面 =================
  const sec = (t, c, s, m = 0.22) => worldMat(t, { scale: s, color: c, macro: m, sat: 0.62, strata: t === TX.fill ? 0.2 : 0.1, ...DS });
  const mFill = sec(TX.fill, 0xf0dcba, 7), mFine = sec(TX.rammed, 0xc79a6c, 4), mSoil = sec(TX.fill, 0xb9a27e, 11), mBack = sec(TX.fill, 0xb98662, 5), mStone = sec(TX.ashlar, 0xb9b2a4, 5, 0.3);
  const prof = [[-216, 0]]; for (let z = -214; z <= 214; z += 1.5) prof.push([z, Math.max(0, moundH(0, z))]); prof.push([216, 0]); cut.add(section(prof, mFill, 0));
  const terr = [[58, 0]]; for (let i = 1; i <= 9; i++) terr.push([58 + (i - 1) * 2.22, i * 3], [58 + i * 2.22, i * 3]); terr.push([88, 27]); for (let k = 1; k <= 9; k++) terr.push([88 + (k - 1) * 2.67, (9 - k) * 3], [88 + k * 2.67, (9 - k) * 3]);
  cut.add(section(terr, mFine, 0.05), section(mirror(terr), mFine, 0.05));
  // 台阶上的木构廊屋断面
  const cb = new Batch(); for (const s of [-1, 1]) for (let i = 1; i <= 9; i++) for (const [zz, yy, w] of [[58 + (i - 0.5) * 2.22, i * 3, 2.2], ...(i < 9 ? [[88 + (i + 0.5) * 2.67 - 0.2, (9 - i) * 3, 2.6]] : [])]) cb.add(M.ridge, new GB(1).box(0.5, 0.26, w + 0.5, { cx: 0.25, cz: s * zz, y0: yy + 1.5, tz: 0.8 }).build()).add(M.red, new GB(1).box(0.3, 1.5, 0.16, { cx: 0.2, cz: s * (zz - w * 0.36), y0: yy }).box(0.3, 1.5, 0.16, { cx: 0.2, cz: s * (zz + w * 0.36), y0: yy }).box(0.3, 0.14, w, { cx: 0.2, cz: s * zz, y0: yy + 1.34 }).build());
  const top = C + RF, out = hz + ST;
  const arc = []; for (let i = 0; i <= 40; i++) { const z = hz - 2 * hz * i / 40; arc.push([z, vaultY(z, hz)]); }
  cut.add(section([[-72.5, 0], [72.5, 0], [72.5, -7], [62, -7], [62, -14], [51, -14], [51, -21], [40, -21], [40, ys], [out, ys], [out, top], [-out, top], [-out, ys], [-40, ys], [-40, -21], [-51, -21], [-51, -14], [-62, -14], [-62, -7], [-72.5, -7]], mBack, 0));
  const soil = [[72.5, 0], [VOID.z1, 0], [VOID.z1, ys], [40, ys], [40, -21], [51, -21], [51, -14], [62, -14], [62, -7], [72.5, -7]]; cut.add(section(soil, mSoil, 0), section(mirror(soil), mSoil, 0));
  cut.add(section([[-out, ys], [-out, top], [out, top], [out, ys], [hz, ys], ...arc, [-hz, ys]], mStone, 0.03));
  // 挖开的东半
  const { x1: X1, z0: Z0, z1: Z1 } = VOID, g = new GB(40);
  g.face([[0, ys, Z0], [X1, ys, Z0], [X1, 0.05, Z0], [0, 0.05, Z0]]).face([[X1, ys, Z1], [0, ys, Z1], [0, 0.05, Z1], [X1, 0.05, Z1]]).face([[X1, ys, Z0], [X1, ys, Z1], [X1, 0.05, Z1], [X1, 0.05, Z0]]); cb.add(mSoil, g.build());
  const mFloor = sec(TX.earth, 0xc9ad86, 7); const og = new GB(31), ox = hx + ST, oz = hz + ST;
  for (const [a, b, c, d] of [[0, Z0, X1, -oz], [0, oz, X1, Z1], [ox, -oz, X1, oz]]) og.face([[a, ys, d], [c, ys, d], [c, ys, b], [a, ys, b]]); cb.add(mFloor, og.build());
  const rp = new GB(8); rp.face([[ox, ys, 7], [X1, 0, 7], [X1, 0, -7], [ox, ys, -7]]).face([[ox, ys, 7], [X1, ys, 7], [X1, 0, 7]]).face([[X1, ys, -7], [ox, ys, -7], [X1, 0, -7]]); cb.add(mBack, rp.build());
  const st = new GB(8); for (const s of [-1, 1]) st.box(ox, 1.5, ST, { cx: ox / 2, cz: s * (hz + ST / 2), y0: ys }).box(ST, 1.5, hz - 4, { cx: hx + ST / 2, cz: s * (hz + 4) / 2, y0: ys }).box(ST, 0.55, 8.2, { cx: hx + ST / 2, y0: ys }); cb.add(mStone, st.build()); cb.build(cut);

  // ================= 墓室壳体 =================
  const mural = worldMat(TX.lacquer, { scale: 4.4, lamps: true, macro: 0.2, color: 0xffffff, roughness: 1.6 }), bz = worldMat(TX.meander, { scale: 1.5, lamps: true, metalness: 1, macro: 0.1 }), gold = mat({ color: 0xd9a548, metalness: 1, roughness: 0.46, lamps: true }), wallM = worldMat(TX.ashlar, { scale: 4.6, lamps: true, macro: 0.35, color: 0x9a9184 });
  const SD = starData(hx, hz), W = 2048, Hh = 1280;
  const sky = canvasTex(W, Hh, (c) => {
    const X = (x) => (x + hx) / (2 * hx) * W, Z = (z) => (z + hz) / (2 * hz) * Hh, r = rng(5);
    const gr = c.createRadialGradient(W / 2, Hh / 2, 60, W / 2, Hh / 2, W * 0.55); gr.addColorStop(0, '#1d2f6e'); gr.addColorStop(0.6, '#101a45'); gr.addColorStop(1, '#080c22'); c.fillStyle = gr; c.fillRect(0, 0, W, Hh);
    c.filter = 'blur(26px)'; for (let i = 0; i < 150; i++) { const x = r() * W, z = Hh / 2 + (x - W / 2) * 0.42 * (Hh / (2 * hz)) / (W / (2 * hx)) * 1.0 + (r() - 0.5) * 190; c.fillStyle = `rgba(${150 + r() * 60 | 0},${165 + r() * 40 | 0},220,.085)`; c.beginPath(); c.ellipse(x, z, 60 + r() * 90, 26 + r() * 40, 0.4, 0, 7); c.fill(); } c.filter = 'none';
    c.strokeStyle = 'rgba(214,170,84,.5)'; c.lineWidth = 2; for (const R of [0.28, 0.5, 0.86]) { c.beginPath(); c.ellipse(W / 2, Hh / 2, W * 0.5 * R, Hh * 0.5 * R, 0, 0, 7); c.stroke(); } for (let k = 0; k < 28; k++) { const a = (k + 0.5) / 28 * 6.283; c.globalAlpha = 0.35; c.beginPath(); c.moveTo(W / 2 + Math.cos(a) * W * 0.25, Hh / 2 + Math.sin(a) * Hh * 0.25); c.lineTo(W / 2 + Math.cos(a) * W * 0.43, Hh / 2 + Math.sin(a) * Hh * 0.43); c.stroke(); } c.globalAlpha = 1;
    c.strokeStyle = 'rgba(240,205,120,.85)'; c.lineWidth = 2.6; for (const [a, b] of SD.L) { c.beginPath(); c.moveTo(X(a[0]), Z(a[1])); c.lineTo(X(b[0]), Z(b[1])); c.stroke(); }
    c.lineCap = 'round'; for (let i = 0; i < 46; i++) { const x = r() * W, z = r() * Hh, s = 16 + r() * 20; c.strokeStyle = `rgba(120,150,215,${0.12 + r() * 0.16})`; c.lineWidth = 4; for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(x + k * s * 1.2, z + Math.sin(k) * 6, s * (1 - k * 0.2), 2.6, 6.6); c.stroke(); } }
    for (const [px, f, rr] of [[0.2, '#c7401f', 1], [0.8, '#efe9d2', 0]]) { const x = W * px, z = Hh / 2; c.fillStyle = f; c.shadowColor = f; c.shadowBlur = 60; c.beginPath(); c.arc(x, z, 66, 0, 7); c.fill(); c.shadowBlur = 0; c.strokeStyle = '#e2b250'; c.lineWidth = 8; c.stroke(); for (let k = 0; k < 24 * rr; k++) { const a = k / 24 * 6.283; c.beginPath(); c.moveTo(x + Math.cos(a) * 76, z + Math.sin(a) * 76); c.lineTo(x + Math.cos(a) * (k % 2 ? 92 : 104), z + Math.sin(a) * (k % 2 ? 92 : 104)); c.lineWidth = 5; c.stroke(); }
      c.fillStyle = rr ? '#1b0d0a' : '#9aa08c'; if (rr) { c.beginPath(); c.ellipse(x, z, 25, 15, -0.3, 0, 7); c.fill(); c.beginPath(); c.arc(x + 25, z - 17, 9, 0, 7); c.fill(); c.beginPath(); c.moveTo(x - 20, z + 2); c.lineTo(x - 52, z - 18); c.lineTo(x - 42, z + 12); c.fill(); c.strokeStyle = '#1b0d0a'; c.lineWidth = 4; for (const k of [-7, 2, 11]) { c.beginPath(); c.moveTo(x + k, z + 10); c.lineTo(x + k + 3, z + 36); c.stroke(); } } else { c.beginPath(); c.ellipse(x, z + 6, 23, 18, 0, 0, 7); c.fill(); for (const s of [-1, 1]) { c.beginPath(); c.arc(x + s * 11, z - 13, 6, 0, 7); c.fill(); c.lineWidth = 7; c.strokeStyle = '#9aa08c'; c.beginPath(); c.moveTo(x + s * 17, z + 12); c.lineTo(x + s * 36, z + 2); c.lineTo(x + s * 32, z + 27); c.stroke(); } } }
  });
  const vaultMat = mat({ map: sky, emissive: 0xffffff, emissiveMap: sky, emissiveIntensity: 0.55, roughness: 0.75, side: THREE.DoubleSide, lamps: true });
  const starG = new THREE.SphereGeometry(1, 8, 6), starM = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.7, 1.5), fog: false }), starS = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.6, 1.9), fog: false });
  const shell = (x0, x1, dst, end) => {
    const pos = [], uv = [], idx = [], n = 48; for (let i = 0; i <= n; i++) { const z = -hz + 2 * hz * i / n, y = vaultY(z, hz); for (const x of [x0, x1]) { pos.push(x, y, z); uv.push((x + hx) / (2 * hx), 1 - (z + hz) / (2 * hz)); } if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    const v = new THREE.BufferGeometry(); v.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); v.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); v.setIndex(idx); v.computeVertexNormals(); dst.add(new THREE.Mesh(v, vaultMat));
    const b = new Batch(), L = x1 - x0, cx = (x0 + x1) / 2, H = SPR - ys;
    // 端墙含半月形龛
    const lun = [[-hz, ys], [hz, ys], ...arc]; const wl = section(end > 0 ? lun : lun, wallM, end * hx); if (end > 0) wl.geometry.rotateY(Math.PI).translate(2 * hx, 0, 0); dst.add(wl);
    const side = (len, M4) => {
      const n2 = Math.round(len / 6.7), k = len / n2; const A = new GB(4), P = new GB(4), D = new GB(2), Q = new GB(2), Z = new GB(1.5), R = new GB(2);
      A.face([[-len / 2, 0, 0], [len / 2, 0, 0], [len / 2, H, 0], [-len / 2, H, 0]]); D.box(len, 1.5, 0.35).box(len, 0.35, 0.6, { y0: H - 0.55, bottom: true }); Q.box(len, 0.62, 0.4, { y0: H - 1.2, bottom: true }); Z.box(len, 0.16, 0.42, { y0: 1.5 }).box(len, 0.1, 0.5, { y0: H - 1.32, bottom: true });
      for (let i = 0; i <= n2; i++) { const x = -len / 2 + i * k; R.box(0.85, H - 1.2, 0.62, { cx: x }); Z.box(1.0, 0.4, 0.72, { cx: x, y0: H - 1.9 }).box(1.0, 0.4, 0.72, { cx: x, y0: 1.4 }); }
      for (let i = 0; i < n2; i++) { const x = -len / 2 + (i + 0.5) * k; P.face([[x - k * 0.36, 2.3, 0.07], [x + k * 0.36, 2.3, 0.07], [x + k * 0.36, H - 2.2, 0.07], [x - k * 0.36, H - 2.2, 0.07]]); Z.box(k * 0.76, 0.09, 0.13, { cx: x, y0: 2.2 }).box(k * 0.76, 0.09, 0.13, { cx: x, y0: H - 2.22 }); for (const s of [-1, 1]) Z.box(0.09, H - 4.5, 0.13, { cx: x + s * k * 0.38, y0: 2.24 }); }
      b.add(wallM, A.build(), M4).add(mural, P.build(), M4).add(bz, D.build(), M4).add(N.lintel, Q.build(), M4).add(gold, Z.build(), M4).add(N.red, R.build(), M4);
    };
    side(L, T(cx, ys, -hz, 0)); side(L, T(cx, ys, hz, Math.PI)); side(2 * hz, T(end * hx, ys, 0, -end * Math.PI / 2)); b.build(dst, { cast: false });
    const q = new PropInst(), put = ([x, z, s], m) => { if (x >= x0 && x < x1) q.add(starG, m, T(x, vaultY(z, hz) - s * 0.5, z, 0, s)); }; SD.S.forEach((s) => put(s, starM)); SD.F.forEach((s) => put(s, starS)); q.build(dst);
  };
  shell(-hx, 0, grp, -1); shell(0, hx, east, 1);

  // ================= “下具地理” =================
  const spl = (p) => new THREE.CatmullRomCurve3(p.map(([x, z]) => new THREE.Vector3(x, 0, z))).getPoints(90);
  const RV = [[[[-39, -13], [-32, -18], [-25, -20.5], [-18, -15], [-11, -12.5], [-5, -17], [2, -19.5], [10, -15], [18, -12], [30, -11]], 0.75, 1.5], [[[-39, 14], [-31, 18.5], [-24, 14], [-16, 12], [-9, 16.5], [0, 19], [9, 14.5], [17, 12.5], [30, 11]], 0.8, 1.7],
    [[[-30, -24], [-27, -22], [-25, -20.5]], 0.25, 0.45], [[[-12, -24], [-8, -20], [-5, -17]], 0.25, 0.45], [[[10, -24], [11, -19], [10, -15]], 0.25, 0.45], [[[-20, 24], [-19, 18], [-16, 12]], 0.25, 0.45], [[[6, 24], [5, 20], [9, 14.5]], 0.25, 0.45]].map(([p, a, b]) => ({ p: spl(p), a, b }));
  const seaD = (x, z) => 27.5 + 2.6 * Math.sin(z * 0.23 + 1) + 1.4 * Math.sin(z * 0.57) - x;   // <0 为海
  const cities = [[-29, -10.6, 0], [-14.5, -19.5, 0], [4, -12.3, 0], [18.5, -18.5, 0], [-25, 20.8, 0], [-9.5, 11.2, 0], [3.2, 12.6, 0], [18, 18.8, 0]];
  function floorH(x, z) {
    let d = 1e9; for (const { p, a, b } of RV) for (let i = 0; i < p.length; i += 2) { const w = a + (b - a) * i / 90, q = Math.hypot(x - p[i].x, z - p[i].z) - w * (0.85 + 0.25 * Math.sin(i * 0.7)); if (q < d) d = q; }
    const sd = seaD(x, z); d = Math.min(d, sd); const isl = Math.max(0, 1 - Math.hypot(x - 33.6, z - 13) / 1.9, 1 - Math.hypot(x - 35, z + 12.5) / 2.4, 1 - Math.hypot(x - 31.8, z + 17) / 1.5);
    let c = 1e9; for (const [cx, cz] of cities) c = Math.min(c, Math.max(Math.abs(x - cx) - 2.9, Math.abs(z - cz) - 2.0));
    const e = smoothstep(8.2, 11, Math.abs(z)), m = e * smoothstep(0.15, 3.4, d) * smoothstep(0, 1.6, c);
    let h = 0.34 * smoothstep(-0.25, 0.4, d) - 0.12 * (d < 0 ? 1 : 0) * smoothstep(0, 0.6, -d);
    h += m * (0.25 + 3.3 * ridged(x / 8.5 + 3, z / 7.5, 5) ** 1.9 * (0.45 + 0.75 * smoothstep(10, 24, Math.abs(z))) + 0.35 * fbm(x, z, 3));
    h += isl ** 0.75 * 3.4 * ridged(x / 1.5 + 2, z / 1.5, 4) ** 1.2 * (sd < 0 ? 1 : 0);
    return [h, d];
  }
  { const nx = 420, nz = 280, pos = new Float32Array((nx + 1) * (nz + 1) * 3), col = new Float32Array(pos.length), idx = []; let k = 0;
    const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), c1 = [0.12, 0.30, 0.17], c2 = [0.07, 0.36, 0.30], c3 = [0.05, 0.17, 0.52], c4 = [0.62, 0.55, 0.36], flat = [0.30, 0.26, 0.20], bank = [0.75, 0.5, 0.18];
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const x = -hx + 2 * hx * i / nx, z = -hz + 2 * hz * j / nz, [h, d] = floorH(x, z); pos[k] = x; pos[k + 1] = ys + h; pos[k + 2] = z;
      let c = mixc(flat, c1, smoothstep(8.6, 10.5, Math.abs(z) + (fbm(x, z, 2) - 0.5) * 2)); c = mixc(c, c2, smoothstep(0.55, 1.2, h)); c = mixc(c, c3, smoothstep(1.2, 2.3, h)); c = mixc(c, c4, smoothstep(2.6, 3.7, h)); c = mixc(c, bank, smoothstep(0.42, 0.24, Math.abs(d - 0.22)) * 0.85); col.set(c.map((v) => v * (0.8 + 0.4 * fbm(x * 1.7, z * 1.7, 3))), k); k += 3; if (i < nx && j < nz) { const a = i * (nz + 1) + j; idx.push(a, a + 1, a + nz + 1, a + nz + 1, a + 1, a + nz + 2); } }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); fg.setAttribute('color', new THREE.BufferAttribute(col, 3)); fg.setIndex(idx); fg.computeVertexNormals();
    const fm = new THREE.Mesh(fg, worldMat(TX.rock, { scale: 2.6, vertexColors: true, color: 0xffffff, lamps: true, macro: 0.1, roughness: 0.75, sat: 0.3 })); fm.material.color.setRGB(2.6, 2.6, 2.6); fm.receiveShadow = true; grp.add(fm); }
  // “以水银为百川江河大海，机相灌输”
  const merc = mat({ color: 0xd4d8dc, metalness: 1, roughness: 0.09, lamps: true, envMapIntensity: 1.25 }, (sh) => {
    sh.vertexShader = inject(sh.vertexShader, { '#include <common>': '#include <common>\nvarying vec3 vWP;', '#include <project_vertex>': '#include <project_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz;' });
    sh.fragmentShader = inject(sh.fragmentShader, { '#include <common>': `#include <common>\nvarying vec3 vWP; uniform float uTime; ${NOISE} float mv(vec2 p){ return vn(p*.8+vec2(-uTime*.35,uTime*.05))*1.1+vn(p*2.3+vec2(-uTime*.6,0.))*.35+vn(p*.25-uTime*.1)*1.6; }`,
      '#include <normal_fragment_maps>': '{ float a=mv(vWP.xz),e=.05; vec3 n=normalize(vec3((a-mv(vWP.xz+vec2(e,0.)))*.16,e*4.,(a-mv(vWP.xz+vec2(0.,e)))*.16)); normal=normalize((viewMatrix*vec4(n,0.)).xyz); }' });
  }, 'merc');
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(2 * hx, 2 * hz).rotateX(-Math.PI / 2).translate(0, ys + 0.13, 0), merc); sea.receiveShadow = true; grp.add(sea);

  // ================= 大柱、梁 =================
  const b = new Batch(), I = defineParts(new Inst(500), N), P = new PropInst(), y0 = ys + 0.34;
  const colG = new THREE.CylinderGeometry(0.5, 0.56, 1, 28); { const q = colG.attributes.uv; for (let i = 0; i < q.count; i++) q.setXY(i, q.getX(i) * 2, q.getY(i) * 7); } const lac = mat({ map: TX.lacquer.map, roughness: 0.3, lamps: true, metalness: 0 }), ringG = new THREE.LatheGeometry([[0.52, -0.5], [0.66, -0.46], [0.66, -0.3], [0.6, -0.24], [0.6, 0.24], [0.66, 0.3], [0.66, 0.46], [0.52, 0.5]].map(([r, y]) => V2(r, y)), 32), colH = 13.2, baseG = new THREE.LatheGeometry([[1.02, 0], [1.02, 0.28], [0.9, 0.5], [0.74, 0.7], [0, 0.7]].map(([r, y]) => V2(r, y)), 32);
  for (const x of [-34, -20.4, -6.8, 6.8, 20.4]) for (const s of [-1, 1]) { const z = s * 8.6, m = (y, h) => T(x, y, z).multiply(new THREE.Matrix4().makeScale(1, h, 1)); P.add(colG, lac, m(y0 + colH / 2, colH)); for (const yy of [1.4, 5.6, 9.8, 12.8]) P.add(ringG, bz, m(y0 + yy, yy > 12 ? 0.8 : 1)); P.add(baseG, N.stone, m(y0, 1)); I.add('bracket', T(x, y0 + colH - 0.1, z, 0, 1.75, 1.5, 1.75)); }
  { for (const s of [-1, 1]) for (const [a, c, d] of [[-hx, 0, b], [0, hx, null]]) { const t = d || new Batch(); const o = { cx: (a + c) / 2, cz: s * 8.6, y0: y0 + colH + 1.05, bottom: true }; t.add(N.lintel, new GB(3).box(hx, 0.62, 0.7, o).build()).add(gold, new GB(1).box(hx, 0.08, 0.8, { ...o, y0: o.y0 - 0.08 }).build()); if (!d) t.build(east); } }

  // ================= 棺椁宝帐 =================
  const st4 = [[17, 11.4], [14.4, 9.2], [11.8, 7.2], [9.4, 5.4]]; st4.forEach(([w, d], i) => { b.add(N.stone, new GB(3).box(w, 0.5, d, { y0: y0 + i * 0.5 }).build()); b.add(bz, new GB(1.5).box(w + 0.1, 0.26, d + 0.1, { y0: y0 + i * 0.5 + 0.1 }).build()); b.add(gold, new GB(1).box(w + 0.16, 0.05, d + 0.16, { y0: y0 + i * 0.5 + 0.45 }).build()); });
  for (const [x, a] of [[8.5, Math.PI / 2], [-8.5, -Math.PI / 2]]) { const q = new GB(1.6); for (let i = 0; i < 8; i++) q.box(3, 2 - i * 0.25, 0.42, { cz: -3.5 + i * 0.44 }); b.add(N.brick, q.build(), T(x, y0, 0, a)); }
  const yt = y0 + 2, rb = (w, h, d, r) => { const s = new THREE.Shape(), a = w / 2 - r, c = h / 2 - r; s.absarc(a, c, r, 0, Math.PI / 2); s.absarc(-a, c, r, Math.PI / 2, Math.PI); s.absarc(-a, -c, r, Math.PI, 1.5 * Math.PI); s.absarc(a, -c, r, 1.5 * Math.PI, 2 * Math.PI); return new THREE.ExtrudeGeometry(s, { depth: d - 0.12, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 3, curveSegments: 6 }).translate(0, 0, -d / 2 + 0.06); };
  b.add(bz, new GB(1.5).box(7.2, 0.7, 3.5, { y0: yt }).build()); b.add(gold, new GB(1).box(7.35, 0.1, 3.65, { y0: yt + 0.62 }).box(7.35, 0.1, 3.65, { y0: yt }).build());
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.add(gold, new THREE.SphereGeometry(0.2, 16, 10).scale(1, 0.8, 0.6).translate(-2.7 + i * 1.8, yt + 0.34, s * 1.78)).add(gold, new THREE.TorusGeometry(0.17, 0.028, 8, 22).translate(-2.7 + i * 1.8, yt + 0.17, s * 1.88));
  const lacBox = worldMat(TX.lacquer, { scale: 1.7, lamps: true, macro: 0.02, roughness: 0.75 }); b.add(lacBox, rb(2.05, 1.7, 5.4, 0.28).rotateY(Math.PI / 2).translate(0, yt + 1.6, 0)); b.add(lacBox, rb(2.35, 0.5, 5.8, 0.2).rotateY(Math.PI / 2).translate(0, yt + 2.6, 0));
  for (const x of [-2.6, -0.9, 0.9, 2.6]) b.add(gold, rb(2.42, 2.2, 0.16, 0.3).rotateY(Math.PI / 2).translate(x, yt + 1.86, 0));
  const jade = mat({ color: 0xb9d6b4, roughness: 0.22, lamps: true, emissive: 0x142a18 }), bi = (r) => new THREE.LatheGeometry([[r * 0.3, -0.03], [r, -0.03], [r, 0.03], [r * 0.3, 0.03], [r * 0.3, -0.03]].map(([a, c]) => V2(a, c)), 40);
  for (const s of [-1, 1]) { b.add(jade, bi(0.55).rotateZ(Math.PI / 2).translate(s * 2.98, yt + 1.6, 0)); for (const x of [-1.75, 0, 1.75]) b.add(jade, bi(0.3).rotateX(Math.PI / 2).translate(x, yt + 1.6, s * 1.13)); }
  // 帐：铜柱、帷顶、流苏
  const pv = [4.25, 2.35]; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { b.add(gold, new THREE.CylinderGeometry(0.11, 0.13, 4.9, 18).translate(sx * pv[0], yt + 2.45, sz * pv[1])); for (const yy of [0.12, 1.6, 3.2, 4.8]) b.add(bz, new THREE.CylinderGeometry(0.19, 0.19, 0.24, 18).translate(sx * pv[0], yt + yy, sz * pv[1])); }
  b.add(N.lintel, new GB(2).box(9.1, 0.5, 0.2, { cz: 2.35, y0: yt + 4.75, bottom: true }).box(9.1, 0.5, 0.2, { cz: -2.35, y0: yt + 4.75, bottom: true }).box(0.2, 0.5, 5.1, { cx: 4.25, y0: yt + 4.75, bottom: true }).box(0.2, 0.5, 5.1, { cx: -4.25, y0: yt + 4.75, bottom: true }).build());
  b.add(mural, new GB(2).box(9.6, 0.14, 5.7, { y0: yt + 5.25, bottom: true }).box(9.2, 1.5, 5.3, { y0: yt + 5.39, tx: 0.42, tz: 0.12 }).build()); b.add(gold, new GB(1).box(9.75, 0.12, 5.85, { y0: yt + 5.33 }).box(4.2, 0.22, 0.3, { y0: yt + 6.85 }).build());
  const silk = mat({ color: 0x7c1812, roughness: 0.75, side: THREE.DoubleSide, lamps: true }), drape = (w, h, seed) => { const q = new THREE.PlaneGeometry(w, h, 60, 14), p = q.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) / w + 0.5, v = 0.5 - p.getY(i) / h, sw = Math.abs((u * 4) % 1 - 0.5) * 2; p.setZ(i, 0.07 * Math.sin(u * 95 + seed) * (0.4 + v)); p.setY(i, h / 2 - v * h * (0.52 + 0.48 * sw ** 2)); } q.computeVertexNormals(); return q; };
  for (const s of [-1, 1]) { b.add(silk, drape(8.4, 1.5, 1).translate(0, yt + 4.05, s * 2.42)); b.add(silk, drape(4.5, 1.5, 2).rotateY(Math.PI / 2).translate(s * 4.32, yt + 4.05, 0)); for (const t of [-1, 1]) b.add(silk, new THREE.CylinderGeometry(0.2, 0.32, 3.6, 24, 6, true).scale(1, 1, 0.7).translate(s * 4.0, yt + 2.2, t * 2.4)); for (let i = 0; i < 15; i++) b.add(jade, new THREE.SphereGeometry(0.05, 8, 6).translate(-4.5 + i * 9 / 14, yt + 5.02, s * 2.62)).add(gold, new THREE.ConeGeometry(0.04, 0.24, 8).translate(-4.5 + i * 9 / 14, yt + 4.86, s * 2.62)); }

  // ================= 礼器 =================
  const dingG = merge([new THREE.LatheGeometry([[0, 0.5], [0.28, 0.51], [0.48, 0.64], [0.55, 0.86], [0.54, 1.08], [0.6, 1.11], [0.6, 1.17], [0.52, 1.17], [0.48, 0.92], [0.4, 0.72], [0, 0.66]].map(([r, y]) => V2(r, y)), 36), ...[0, 1, 2].map((i) => { const a = i * 2.094 + 0.52, c = Math.cos(a), s = Math.sin(a); return tube([[c * 0.4, 0.68, s * 0.4], [c * 0.46, 0.44, s * 0.46], [c * 0.42, 0.2, s * 0.42], [c * 0.47, 0, s * 0.47]], 0.075, 12, 9); }), ...[-1, 1].map((s) => new THREE.TorusGeometry(0.15, 0.036, 8, 18, Math.PI).rotateY(Math.PI / 2).translate(s * 0.56, 1.15, 0)), ...[0, 1, 2, 3, 4, 5].map((i) => new THREE.BoxGeometry(0.05, 0.26, 0.07).translate(0.565, 0.96, 0).rotateY(i * 1.047))]);
  for (let i = 0; i < 9; i++) P.add(dingG, bz, T(12.2 + (i % 3) * 1.9, y0, (Math.floor(i / 3) - 1) * 2.1, i, 1.15 - (i % 3) * 0.14));
  const bell = (() => { const p = [], ix = [], A = 28, K = 8; for (let j = 0; j <= K; j++) for (let i = 0; i <= A; i++) { const a = i / A * 6.283, t = j / K, r = 0.36 + 0.14 * t ** 0.8, arch = 0.17 * (1 - Math.abs(Math.cos(a)) ** 1.3) * t ** 5; p.push(Math.cos(a) * r, -t + arch, Math.sin(a) * r * 0.72); } for (let j = 0; j < K; j++) for (let i = 0; i < A; i++) { const q = j * (A + 1) + i; ix.push(q, q + 1, q + A + 1, q + 1, q + A + 2, q + A + 1); } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setIndex(ix); q.computeVertexNormals(); const l = [q, new THREE.CylinderGeometry(0.36, 0.36, 0.05, 28).scale(1, 1, 0.72), new THREE.TorusGeometry(0.13, 0.04, 8, 16).translate(0, 0.17, 0)]; for (const s of [-1, 1]) for (const c of [-1, 1]) for (let i = 0; i < 9; i++) l.push(new THREE.ConeGeometry(0.03, 0.1, 7).rotateX(s * Math.PI / 2).translate(c * (0.1 + (i % 3) * 0.085), -0.2 - Math.floor(i / 3) * 0.14, s * (0.29 + 0.02 * Math.floor(i / 3)) * Math.sqrt(1 - ((0.1 + (i % 3) * 0.085) / 0.44) ** 2))); return merge(l); })();
  const bellM = worldMat(TX.meander, { scale: 0.9, lamps: true, metalness: 1, side: THREE.DoubleSide });
  for (const s of [-1, 1]) { const B = T(20.2, y0, s * 6.4, s > 0 ? Math.PI : 0), R = new GB(1.6); for (const x of [-3.6, 0, 3.6]) R.box(0.24, 3.6, 0.24, { cx: x }); for (const y of [1.65, 3.5]) R.box(8, 0.26, 0.3, { y0: y, bottom: true }); b.add(N.red, R.build(), B); const Q = new GB(1); for (const x of [-3.6, 0, 3.6]) Q.box(0.7, 0.35, 0.7, { cx: x, tx: 0.6, tz: 0.6 }); for (const y of [1.63, 3.48]) for (const x of [-4, 4]) Q.box(0.34, 0.32, 0.36, { cx: x, y0: y, bottom: true }); b.add(gold, Q.build(), B);
    for (let i = 0; i < 12; i++) { const k = 0.34 + 0.03 * i; P.add(bell, bellM, B.clone().multiply(T(-3.3 + i * 0.6, 3.5 - 0.22 * k, 0, 0, k))); } for (let i = 0; i < 7; i++) { const k = 0.72 + 0.06 * i; P.add(bell, bellM, B.clone().multiply(T(-3.1 + i * 1.03, 1.65 - 0.2 * k, 0, 0, k))); } }
  // 青铜鹤、鸿雁（K0007）
  const crane = merge([new THREE.SphereGeometry(1, 18, 12).scale(0.17, 0.19, 0.42).translate(0, 0.98, 0), tube([[0, 1.02, 0.3], [0, 1.2, 0.5], [0, 1.45, 0.42], [0, 1.68, 0.5], [0, 1.72, 0.62]], 0.045, 24, 8), new THREE.SphereGeometry(0.062, 10, 8).scale(1, 0.9, 1.3).translate(0, 1.73, 0.64), new THREE.ConeGeometry(0.022, 0.26, 8).rotateX(Math.PI / 2 + 0.25).translate(0, 1.69, 0.83), tube([[0.07, 0.86, 0], [0.075, 0.5, 0.05], [0.07, 0.03, -0.02]], 0.017, 10, 6), tube([[-0.07, 0.86, 0], [-0.08, 0.5, -0.06], [-0.07, 0.03, 0.05]], 0.017, 10, 6), new THREE.ConeGeometry(0.15, 0.4, 10).rotateX(-1.9).scale(1, 0.5, 1).translate(0, 1.0, -0.46), new THREE.BoxGeometry(0.4, 0.05, 0.5).translate(0, 0.02, 0), ...[-1, 1].map((s) => new THREE.SphereGeometry(1, 14, 10).scale(0.05, 0.14, 0.37).rotateX(-0.12).translate(s * 0.155, 1.02, -0.06))]);
  for (const [x, z, r] of [[-27, -17.6, 1], [-12.5, -10.6, 2.4], [6.4, -17, 0.4], [21.5, -9.6, 1.9], [-27, 17.2, 2], [-12, 14.6, 0.6], [6, 15.6, 3.4], [21.8, 9.4, 1.2], [25.2, -6.2, 1.5], [25.4, 6.4, 1.6]]) P.add(crane, N.bronze, T(x, ys + Math.max(0.1, floorH(x, z)[0]) - 0.02, z, r, 1.05));
  // 宫观模型
  cities.forEach(([cx, cz], i) => { const k = 0.075, y = ys + 0.34; b.add(N.stone, new GB(2).box(5.4, 0.16, 3.7, { cx, cz, y0: y - 0.02 }).build()); const A = T(cx, y + 0.13, cz, cz > 0 ? Math.PI : 0, k); for (const o of [{ z: -13, w: 34, d: 17, ph: 2.6, dbl: true }, { z: 9, w: 24, d: 11, ph: 1.4 }, { x: -24, z: 0, ry: Math.PI / 2, w: 24, d: 9, ph: 1 }, { x: 24, z: 0, ry: Math.PI / 2, w: 24, d: 9, ph: 1 }]) if (o.dbl || i % 2 === 0 || !o.ry) hall(b, I, N, { ...o, rail: false, B: A.clone().multiply(T(o.x || 0, 0, o.z, o.ry || 0)) }); });
  // 跨海石桥
  { const q = new GB(2), r = new GB(2); for (let i = 0; i < 24; i++) { const x = 25 + i * 0.63, h = 0.75 * Math.sin(Math.min(1, i / 23) * Math.PI) ** 0.7; q.box(0.64, 0.3, 4.2, { cx: x, y0: y0 + h - 0.12, bottom: true }); for (const s of [-1, 1]) r.box(0.64, 0.12, 0.2, { cx: x, cz: s * 2, y0: y0 + h + 0.8, bottom: true }).box(0.18, 0.7, 0.18, { cx: x, cz: s * 2, y0: y0 + h + 0.12 }); if (i % 6 === 3) q.box(0.9, h + 0.5, 4, { cx: x, y0: y0 - 0.45 }); } b.add(N.stone, q.build()).add(N.brick, r.build()); }
  // 甬道铺地
  b.add(worldMat(TX.paving, { scale: 2.6, lamps: true, macro: 0.3 }), new GB(3).box(17, 0.06, 6.2, { cx: 17, y0: y0 - 0.02 }).box(29, 0.06, 6.2, { cx: -23.4, y0: y0 - 0.02 }).build());
  // 东门：石扉
  { const eb = new Batch(), S = T(hx - 0.1, ys + 0.3, 0, -Math.PI / 2), d = new GB(2), q = new GB(1.5), r = new GB(2); for (const s of [-1, 1]) { d.box(2.5, 7, 0.4, { cx: s * 1.28 }); r.box(0.9, 7.9, 1.1, { cx: s * 3.05 }); for (const y of [0.3, 2.3, 4.5, 6.4]) q.box(2.4, 0.22, 0.5, { cx: s * 1.28, y0: y }); } r.box(8.4, 1, 1.3, { y0: 7.2, bottom: true }); q.box(8.6, 0.16, 1.4, { y0: 8.2 }).box(8.6, 0.12, 1.4, { y0: 7.1, bottom: true }); eb.add(N.red, d.build(), S).add(bz, r.build(), S).add(gold, q.build(), S); for (const s of [-1, 1]) { eb.add(gold, new THREE.SphereGeometry(0.3, 18, 12).scale(1, 0.9, 0.5).translate(s * 0.7, 3.8, 0.22), S).add(gold, new THREE.TorusGeometry(0.27, 0.045, 10, 26).translate(s * 0.7, 3.5, 0.34), S); for (let i = 0; i < 5; i++) for (const y of [1.3, 3.4, 5.5]) if (!(i < 2 && y === 3.4)) eb.add(gold, new THREE.SphereGeometry(0.1, 10, 7).translate(s * (0.35 + i * 0.47), y, 0.2), S); } eb.build(east); }

  // ================= 连枝灯 =================
  const FL = [], lampG = [], bowls = [];
  lampG.push(new THREE.LatheGeometry([[0.42, 0], [0.34, 0.08], [0.2, 0.14], [0, 0.14]].map(([r, y]) => V2(r, y)), 24), cyl([0, 0.1, 0], [0, 3.5, 0], 0.05, 0.03, 10)); const bowl = (x, y, z, k = 1) => { lampG.push(new THREE.LatheGeometry([[0, 0], [0.09, 0.01], [0.13, 0.05], [0.14, 0.09], [0.125, 0.085], [0, 0.04]].map(([r, h]) => V2(r * k, h * k)), 16).translate(x, y, z)); bowls.push([x, y + 0.08 * k, z]); };
  for (const [y, n, R] of [[1.4, 5, 0.85], [2.2, 4, 0.66], [2.95, 3, 0.46]]) for (let i = 0; i < n; i++) { const a = i / n * 6.283 + y, c = Math.cos(a), s = Math.sin(a); lampG.push(tube([[0, y - 0.25, 0], [c * R * 0.5, y - 0.3, s * R * 0.5], [c * R * 0.95, y - 0.12, s * R * 0.95], [c * R, y + 0.1, s * R]], 0.02, 16, 6)); bowl(c * R, y + 0.1, s * R); } bowl(0, 3.5, 0, 1.4);
  const lampGeo = merge(lampG), LP = [[-34, -5], [-34, 5], [-24, -7], [-24, 7], [-11.5, -5.6], [-11.5, 5.6], [10.3, -5.8], [10.3, 5.8], [25.2, -8.6], [25.2, 8.6]];
  LP.forEach(([x, z], i) => { P.add(lampGeo, gold, T(x, y0, z, i)); const c = Math.cos(i), s = Math.sin(i); for (const [a, y, d] of bowls) FL.push([x + c * a + s * d, y0 + y, z - s * a + c * d, 1]); lampU.uLP.value[i].set(x, y0 + 3.2, z, 95); });
  // 壁灯、帐内灯
  const wl = [[-13.6, -23.6], [-13.6, 23.6], [13.6, -23.6], [13.6, 23.6]]; wl.forEach(([x, z], i) => lampU.uLP.value[10 + i].set(x, ys + 4.6, z * 0.93, 120));
  const bb = merge([new THREE.LatheGeometry([[0, 0], [0.2, 0.02], [0.3, 0.12], [0.32, 0.2], [0.28, 0.18], [0, 0.1]].map(([r, h]) => V2(r, h)), 20), cyl([0, 0.05, 0], [0, -0.35, -0.55], 0.04, 0.05, 8)]); for (let x = -33.5; x <= 34; x += 6.7) for (const s of [-1, 1]) { P.add(bb, gold, T(x, ys + 4.1, s * (hz - 0.95), s > 0 ? Math.PI : 0)); FL.push([x, ys + 4.28, s * (hz - 0.95), 1.9]); }
  for (const s of [-1, 1]) for (const x of [-3.9, 3.9]) { P.add(bb, gold, T(x, yt + 0.3, s * 2.9)); FL.push([x, yt + 0.46, s * 2.9, 1.7]); }
  const fg = new THREE.InstancedBufferGeometry(); { const p = new THREE.PlaneGeometry(1, 1); fg.setAttribute('position', p.attributes.position); fg.setAttribute('uv', p.attributes.uv); fg.setIndex(p.index); fg.setAttribute('aF', new THREE.InstancedBufferAttribute(new Float32Array(FL.flat()), 4)); fg.instanceCount = FL.length; }
  const flameU = { uTime: merc.userData.time = { value: 0 } };
  const fm = new THREE.Mesh(fg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: flameU, vertexShader: 'attribute vec4 aF; varying vec2 u; varying float ph; void main(){ u=uv; ph=aF.x*3.1+aF.z*1.7; vec4 c=viewMatrix*vec4(aF.xyz+vec3(0.,.12*aF.w,0.),1.); c.xy+=position.xy*vec2(.62,.62)*aF.w; gl_Position=projectionMatrix*c; }',
    fragmentShader: 'uniform float uTime; varying vec2 u; varying float ph; void main(){ vec2 p=(u-.5)*vec2(8.,5.); float t=uTime*7.+ph; p.x+=sin(t+p.y*2.5)*.1*max(p.y+.4,0.); float y=p.y+.55; float w=.36*sqrt(clamp(y,0.,1.))*(1.-smoothstep(.2,1.45+.18*sin(t*1.7),y)); float f=smoothstep(w,w*.25,abs(p.x))*step(0.,y); vec3 c=mix(vec3(5.5,1.7,.25),vec3(9.,6.2,2.6),smoothstep(.9,.1,y))*f; float g=exp(-dot((u-.5)*vec2(1.,1.),(u-.5))*26.); c+=vec3(1.,.42,.12)*g*.16*(.9+.1*sin(t)); gl_FragColor=vec4(c,1.); }' })); fm.frustumCulled = false; grp.add(fm);

  // ================= 百官、甲士 =================
  const Fg = new FigureField(models, figureMaterial({ lamps: true }), { dist: [8, 20, 60], maxDist: 420, caps: [90, 300, 600] }), r = rng(210), wp = new PropInst(), wg = weaponGeo('ge'), wm = weaponGeo('mao'), shaft = N.dark;
  const add = (x, z, ry, body, head, o = {}) => { const R = ry + (r() - 0.5) * 0.08; Fg.add({ body, head, x, y: y0 + (o.dy || 0), z, ry: R, s: 0.98 + r() * 0.06, yaw: (r() - 0.5) * 0.25, robe: o.robe ?? (r() * 8 | 0), tr: r() * 8 | 0, seed: r(), paint: 0.82 + r() * 0.12 }); if (o.w) { const c = Math.cos(R), n = Math.sin(R), Mx = T(x + c * -0.246 + n * 0.232, y0 + 0.03 + (o.dy || 0), z + n * 0.246 + c * 0.232, R); wp.add(o.w[0], shaft, Mx); wp.add(o.w[1], N.bronze, Mx); } };
  for (const s of [-1, 1]) for (let i = 0; i < 15; i++) for (let k = 0; k < 2; k++) add(-34.5 + i * 1.55, s * (3.9 + k * 1.15), s > 0 ? Math.PI : 0, 'official', r() < 0.8 ? 'h4' : 'h3', { robe: k ? 0 : [3, 2, 7][i % 3] });
  for (const s of [-1, 1]) { for (let i = 0; i < 6; i++) add(-6.5 + i * 2.6, s * 6.9, s > 0 ? Math.PI : 0, 'armor', ['h0', 'h1', 'h2'][i % 3], { w: i % 2 ? wg : wm }); add(9.6, s * 3.4, Math.PI / 2, 'general', 'h5', { robe: 1 }); add(-9.6, s * 3.4, -Math.PI / 2, 'general', 'h5', { robe: 3 }); for (let i = 0; i < 5; i++) add(20.5 + i * 0.1 - 2.6 + i * 1.25, s * 4.6, s > 0 ? 0 : Math.PI, 'official', 'h3', { robe: 5 }); for (let i = 0; i < 4; i++) add(38.4, s * (4.6 + i * 1.1), -Math.PI / 2, 'armor', ['h0', 'h2'][i % 2], { w: wm, dy: 0 }); }
  Fg.build(grp); wp.build(grp); P.build(grp); b.build(grp); I.build(grp);
  // 海边东端卫士的石台
  { const q = new Batch(); q.add(N.stone, new GB(2).box(2.4, 0.5, 2 * hz, { cx: hx - 1.2, y0: ys - 0.12 }).build()); q.build(grp); }

  const dust = (() => { const n = 900, p = new Float32Array(n * 3), q = rng(77); for (let i = 0; i < n; i++) { p[i * 3] = (q() * 2 - 1) * hx; p[i * 3 + 1] = ys + q() * 12; p[i * 3 + 2] = (q() * 2 - 1) * hz; } const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.BufferAttribute(p, 3)); const m = new THREE.Points(gm, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: flameU, vertexShader: 'uniform float uTime; varying float a; void main(){ vec3 p=position+vec3(sin(uTime*.11+position.z),sin(uTime*.09+position.x)*.6,cos(uTime*.1+position.y))*1.2; vec4 m=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=clamp(26./-m.z,1.,5.); a=.35*smoothstep(1.,4.,-m.z)*(.5+.5*sin(uTime+position.x*9.)); }', fragmentShader: 'varying float a; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(1.,.72,.4)*a*smoothstep(.5,.1,d),1.); }' })); m.frustumCulled = false; return m; })(); grp.add(dust);

  let env = null; const baseI = lampU.uLP.value.map((v) => v.w);
  return {
    group: grp, merc,
    setMode(mode) { grp.visible = mode !== 'out'; cut.visible = mode === 'cut'; east.visible = mode === 'in'; dust.visible = mode === 'in'; if (env) merc.envMap = mode === 'cut' ? null : env; if (mode === 'out') this.last = null; },
    captureEnv(hide) {   // 以墓室自身作环境反射
      if (env) return env; const pm = new THREE.PMREMGenerator(renderer), back = hide(); this.setMode('in'); const e0 = scene.environment; scene.environment = null; sea.visible = false; Fg.group.visible = false;
      env = pm.fromScene(scene, 0.015, 0.1, 200, { position: new THREE.Vector3(12, ys + 3.2, 0) }).texture; sea.visible = true; Fg.group.visible = true; scene.environment = e0; merc.envMap = env; merc.needsUpdate = true; for (const m of [gold, bz, bellM]) { m.envMap = env; m.needsUpdate = true; } back(); return env;
    },
    update(t, cam) { if (!grp.visible) return; flameU.uTime.value = t; lampU.uLP.value.forEach((v, i) => { v.w = baseI[i] * (0.9 + 0.1 * Math.sin(t * 8 + i * 2.1) * Math.sin(t * 5.3 + i)); }); Fg.update(cam); },
  };
}
