// 离线雕刻工具：有向距离场 → 稀疏 Surface Nets → 法线/AO/颜色烘焙 → meshoptimizer 多级简化
import { MeshoptSimplifier } from 'meshoptimizer';

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export function smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
export const smax = (a, b, k) => -smin(-a, -b, k);

function h3(x, y, z) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  let u = x - i, v = y - j, w = z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const f = (a, b, c) => h3(i + a, j + b, k + c);
  return mix(mix(mix(f(0, 0, 0), f(1, 0, 0), u), mix(f(0, 1, 0), f(1, 1, 0), u), v),
    mix(mix(f(0, 0, 1), f(1, 0, 1), u), mix(f(0, 1, 1), f(1, 1, 1), u), v), w) * 2 - 1;
}

// ---- 基本体 ----
export function ell(x, y, z, cx, cy, cz, rx, ry, rz) {
  x -= cx; y -= cy; z -= cz;
  const a = x / rx, b = y / ry, c = z / rz, k0 = Math.sqrt(a * a + b * b + c * c);
  const d = a / rx, e = b / ry, f = c / rz, k1 = Math.sqrt(d * d + e * e + f * f);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
}
export const sph = (x, y, z, cx, cy, cz, r) => Math.hypot(x - cx, y - cy, z - cz) - r;
export function cap(x, y, z, a, b, r1, r2 = r1) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - mix(r1, r2, t);
}
export function chain(x, y, z, pts, k = 0.01) {   // pts: [x,y,z,r]
  let d = 1e9;
  for (let i = 0; i < pts.length - 1; i++) d = smin(d, cap(x, y, z, pts[i], pts[i + 1], pts[i][3], pts[i + 1][3]), k);
  return d;
}
export function rbox(x, y, z, cx, cy, cz, hx, hy, hz, r) {
  const a = Math.abs(x - cx) - hx + r, b = Math.abs(y - cy) - hy + r, c = Math.abs(z - cz) - hz + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r;
}
// 绕任意轴的圆环（轴向 y）
export const torusY = (x, y, z, cx, cy, cz, R, r) => Math.hypot(Math.hypot(x - cx, z - cz) - R, y - cy) - r;
export const rotX = (y, z, a) => { const c = Math.cos(a), s = Math.sin(a); return [c * y - s * z, s * y + c * z]; };
export const curve = (tab, y) => {   // tab: [[y, ...vals]] y 递增
  if (y <= tab[0][0]) return tab[0]; const n = tab.length;
  if (y >= tab[n - 1][0]) return tab[n - 1];
  let i = 1; while (tab[i][0] < y) i++;
  const a = tab[i - 1], b = tab[i], t = (y - a[0]) / (b[0] - a[0]), s = t * t * (3 - 2 * t) * 0.6 + t * 0.4;
  return a.map((v, j) => mix(v, b[j], s));
};

// ---- 网格化 ----
// parts: [{ f(x,y,z) -> d, c: [r,g,b] | (x,y,z)->[r,g,b] }]，部件之间硬并集
export function mesh(parts, bb, h) {
  const B = 8;
  const nx = Math.ceil((bb[3] - bb[0]) / h / B) * B, ny = Math.ceil((bb[4] - bb[1]) / h / B) * B, nz = Math.ceil((bb[5] - bb[2]) / h / B) * B;
  const X = nx + 1, Y = ny + 1, Z = nz + 1, V = new Float32Array(X * Y * Z).fill(NaN), id = (i, j, k) => i + X * (j + Y * k);
  const diag = h * B * 0.87, active = [], sets = [];
  const evalSet = (s, x, y, z) => { let d = 1e9; for (const p of s) { const e = p.f(x, y, z); if (e < d) d = e; } return d; };
  for (let bk = 0; bk < nz; bk += B) for (let bj = 0; bj < ny; bj += B) for (let bi = 0; bi < nx; bi += B) {
    const x = bb[0] + (bi + B / 2) * h, y = bb[1] + (bj + B / 2) * h, z = bb[2] + (bk + B / 2) * h;
    const ds = parts.map((p) => p.f(x, y, z)), m = Math.min(...ds);
    if (Math.abs(m) > diag * 2.2 + 0.012) continue;
    const s = parts.filter((p, i) => ds[i] < m + diag * 3.5 + 0.02);
    active.push([bi, bj, bk]); s.ao = parts.filter((p, i) => ds[i] < m + 0.2 + diag); sets.push(s);
    for (let k = 0; k <= B; k++) for (let j = 0; j <= B; j++) for (let i = 0; i <= B; i++) {
      const q = id(bi + i, bj + j, bk + k);
      if (V[q] !== V[q]) V[q] = evalSet(s, bb[0] + (bi + i) * h, bb[1] + (bj + j) * h, bb[2] + (bk + k) * h);
    }
  }
  const vi = new Int32Array(X * Y * Z).fill(-1), P = [], S = [];
  const cn = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const ed = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const v = new Float64Array(8);
  active.forEach(([bi, bj, bk], a) => {
    for (let k = bk; k < bk + B; k++) for (let j = bj; j < bj + B; j++) for (let i = bi; i < bi + B; i++) {
      let mask = 0;
      for (let c = 0; c < 8; c++) { v[c] = V[id(i + cn[c][0], j + cn[c][1], k + cn[c][2])]; if (v[c] < 0) mask |= 1 << c; }
      if (mask === 0 || mask === 255) continue;
      let x = 0, y = 0, z = 0, n = 0;
      for (const [p, q] of ed) if ((v[p] < 0) !== (v[q] < 0)) {
        const t = v[p] / (v[p] - v[q]);
        x += mix(cn[p][0], cn[q][0], t); y += mix(cn[p][1], cn[q][1], t); z += mix(cn[p][2], cn[q][2], t); n++;
      }
      vi[id(i, j, k)] = P.length / 3; S.push(sets[a]);
      P.push(bb[0] + (i + x / n) * h, bb[1] + (j + y / n) * h, bb[2] + (k + z / n) * h);
    }
  });
  const I = [], quad = (a, b, c, d, fl) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (fl) I.push(a, b, c, a, c, d); else I.push(a, c, b, a, d, c); };
  for (const [bi, bj, bk] of active) for (let k = bk; k < bk + B; k++) for (let j = bj; j < bj + B; j++) for (let i = bi; i < bi + B; i++) {
    const s = V[id(i, j, k)] < 0;
    if (j > 0 && k > 0 && s !== (V[id(i + 1, j, k)] < 0)) quad(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j, k)], vi[id(i, j - 1, k)], s);
    if (i > 0 && k > 0 && s !== (V[id(i, j + 1, k)] < 0)) quad(vi[id(i - 1, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k)], vi[id(i, j, k - 1)], s);
    if (i > 0 && j > 0 && s !== (V[id(i, j, k + 1)] < 0)) quad(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i, j, k)], vi[id(i - 1, j, k)], s);
  }
  // 投影、法线、AO、颜色
  const N = P.length / 3, pos = new Float32Array(P), nor = new Float32Array(N * 3), col = new Float32Array(N * 4);
  const grad = (s, x, y, z, e) => {
    const gx = evalSet(s, x + e, y, z) - evalSet(s, x - e, y, z), gy = evalSet(s, x, y + e, z) - evalSet(s, x, y - e, z), gz = evalSet(s, x, y, z + e) - evalSet(s, x, y, z - e);
    return [gx, gy, gz];
  };
  for (let i = 0; i < N; i++) {
    let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; const s = S[i];
    for (let it = 0; it < 2; it++) {
      const d = evalSet(s, x, y, z), g = grad(s, x, y, z, h * 0.5), l2 = g[0] * g[0] + g[1] * g[1] + g[2] * g[2];
      if (l2 < 1e-12) break;
      const l = Math.sqrt(l2), m = clamp(d * h / l, -h * 0.45, h * 0.45);
      x -= g[0] / l * m; y -= g[1] / l * m; z -= g[2] / l * m;
    }
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    const g = grad(s, x, y, z, h * 0.6), l = Math.hypot(...g) || 1, n = [g[0] / l, g[1] / l, g[2] / l];
    nor.set(n, i * 3);
    let occ = 0, w = 1, tw = 0;
    for (const t of [0.009, 0.028, 0.07, 0.15]) {
      let d = 1e9; for (const p of s.ao) d = Math.min(d, p.f(x + n[0] * t, y + n[1] * t, z + n[2] * t));
      occ += w * clamp((t - d) / t); tw += w; w *= 0.85;
    }
    let bd = 1e9, bp = s[0]; for (const p of s) { const d = p.f(x, y, z); if (d < bd) { bd = d; bp = p; } }
    const c = typeof bp.c === 'function' ? bp.c(x, y, z, n) : bp.c;
    col[i * 4] = c[0]; col[i * 4 + 1] = c[1]; col[i * 4 + 2] = c[2]; col[i * 4 + 3] = clamp(1 - 1.15 * occ / tw, 0.04, 1);
  }
  return { pos, nor, col, idx: new Uint32Array(I) };
}

function area(p, I) {
  let s = 0; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]; s += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; } return s;
}
export async function lods(m, targets) {
  await MeshoptSimplifier.ready;
  const N = m.pos.length / 3, attr = new Float32Array(N * 7);
  for (let i = 0; i < N; i++) { attr.set(m.nor.subarray(i * 3, i * 3 + 3), i * 7); attr.set(m.col.subarray(i * 4, i * 4 + 4), i * 7 + 3); }
  let bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let i = 0; i < N; i++) for (let a = 0; a < 3; a++) { const v = m.pos[i * 3 + a]; if (v < bb[a]) bb[a] = v; if (v > bb[a + 3]) bb[a + 3] = v; }
  const out = [];
  let src = m.idx; const a0 = area(m.pos, m.idx);
  for (const [tris, w] of targets) {
    // 逐步放宽属性权重；每次都从原始网格出发，并校验体表面积与包围盒，防止塌缩
    let idx = null;
    for (const [k, from] of [[1, src], [0.4, m.idx]]) {
      const ww = w * k, [q] = MeshoptSimplifier.simplifyWithAttributes(from, m.pos, 3, attr, 7, [ww, ww, ww, ww * 0.6, ww * 0.6, ww * 0.6, ww * 0.3], null, Math.min(tris * 3, from.length), 1, []);
      const A = area(m.pos, q); if (q.length <= tris * 3 * 1.1 && A > a0 * 0.72 && A < a0 * 1.15) { idx = q; break; }
    }
    if (!idx) throw new Error('简化失败 ' + tris);
    const map = new Map(), rI = new Uint32Array(idx.length); const vs = [];
    idx.forEach((v, i) => { let q = map.get(v); if (q === undefined) { q = vs.length; map.set(v, q); vs.push(v); } rI[i] = q; });
    out.push({ vs, idx: rI });
    if (idx.length > 0) src = idx;
  }
  return { bb, levels: out, m };
}

// 二进制打包：int16 位置 / int8 法线 / uint8 颜色+AO / uint16|32 索引
export function pack(name, L) {
  const { bb, levels, m } = L, bufs = [], head = { name, bb: bb.map((v) => +v.toFixed(5)), lods: [] };
  let off = 0; const push = (ta) => { const b = Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength), pad = (4 - b.length % 4) % 4; bufs.push(b, Buffer.alloc(pad)); const o = off; off += b.length + pad; return o; };
  for (const { vs, idx } of levels) {
    const n = vs.length, p = new Uint16Array(n * 4), q = new Int8Array(n * 4), c = new Uint8Array(n * 4);
    vs.forEach((v, i) => {
      for (let a = 0; a < 3; a++) {
        p[i * 4 + a] = Math.round(clamp((m.pos[v * 3 + a] - bb[a]) / (bb[a + 3] - bb[a])) * 65535);
        q[i * 4 + a] = Math.round(clamp(m.nor[v * 3 + a], -1, 1) * 127);
      }
      for (let a = 0; a < 4; a++) c[i * 4 + a] = Math.round(clamp(m.col[v * 4 + a]) * 255);
    });
    const I = n < 65536 ? new Uint16Array(idx) : idx;
    head.lods.push({ n, t: idx.length, w: n < 65536 ? 2 : 4, p: push(p), q: push(q), c: push(c), i: push(I) });
  }
  return { head, data: Buffer.concat(bufs) };
}
