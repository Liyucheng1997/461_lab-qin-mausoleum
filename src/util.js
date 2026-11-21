import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------- 随机与噪声 ----------
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function h2(ix, iz) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise2(x, z, period = 0) {
  const x0 = Math.floor(x), z0 = Math.floor(z);
  const fx = x - x0, fz = z - z0;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const w = period
    ? (i, j) => h2(((i % period) + period) % period, ((j % period) + period) % period)
    : h2;
  const a = w(x0, z0), b = w(x0 + 1, z0), c = w(x0, z0 + 1), d = w(x0 + 1, z0 + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z, oct = 5, period = 0) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise2(x * f, z * f, period ? period * f : 0);
    n += a; a *= 0.5; f *= 2;
  }
  return s / n;
}
export function ridged(x, z, oct = 5) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) {
    const v = 1 - Math.abs(noise2(x * f + 17.3, z * f - 9.1) * 2 - 1);
    s += a * v * v; n += a; a *= 0.5; f *= 2.03;
  }
  return s / n;
}
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// ---------- 程序化贴图（颜色 + 法线） ----------
// fn(u,v) -> [height(0..1), r, g, b]（sRGB 0..255）
export function makeTex(size, fn, strength = 2) {
  const H = new Float32Array(size * size);
  const img = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = fn(x / size, y / size), i = y * size + x;
    H[i] = o[0];
    img[i * 4] = clamp(o[1], 0, 255); img[i * 4 + 1] = clamp(o[2], 0, 255);
    img[i * 4 + 2] = clamp(o[3], 0, 255); img[i * 4 + 3] = 255;
  }
  const nimg = new Uint8Array(size * size * 4);
  const at = (x, y) => H[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const nx = (at(x - 1, y) - at(x + 1, y)) * strength * 8;
    const ny = (at(x, y - 1) - at(x, y + 1)) * strength * 8;
    const l = Math.hypot(nx, ny, 1), i = (y * size + x) * 4;
    nimg[i] = (nx / l * 0.5 + 0.5) * 255; nimg[i + 1] = (ny / l * 0.5 + 0.5) * 255;
    nimg[i + 2] = (1 / l * 0.5 + 0.5) * 255; nimg[i + 3] = 255;
  }
  const mk = (data, srgb) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { map: mk(img, true), normalMap: mk(nimg, false) };
}

// ---------- 几何构建 ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);

// 以真实尺寸（米）自动铺 UV 的多边形构建器；s = 贴图一个周期对应的米数
export class GB {
  constructor(s = 6) { this.p = []; this.u = []; this.s = s; }
  face(pts) {
    const a = pts[0];
    const e = sub(pts[1], a), L = len(e) || 1, ed = [e[0] / L, e[1] / L, e[2] / L];
    const up = sub(pts[pts.length - 1], a), pr = dot(up, ed);
    const perp = [up[0] - ed[0] * pr, up[1] - ed[1] * pr, up[2] - ed[2] * pr];
    const S = len(perp) || 1, sd = [perp[0] / S, perp[1] / S, perp[2] / S];
    const uv = (p) => { const q = sub(p, a); return [dot(q, ed) / this.s, dot(q, sd) / this.s]; };
    for (let i = 1; i < pts.length - 1; i++) {
      for (const p of [pts[0], pts[i], pts[i + 1]]) { this.p.push(...p); this.u.push(...uv(p)); }
    }
    return this;
  }
  // 底面中心在原点、y 从 y0 到 y0+h 的收分方台
  box(w, h, d, o = {}) {
    const { tx = 1, tz = 1, y0 = 0, cx = 0, cz = 0, bottom = false } = o;
    const bx = w / 2, bz = d / 2, ux = bx * tx, uz = bz * tz, y1 = y0 + h;
    const P = (x, y, z) => [x + cx, y, z + cz];
    this.face([P(-bx, y0, bz), P(bx, y0, bz), P(ux, y1, uz), P(-ux, y1, uz)]);
    this.face([P(bx, y0, -bz), P(-bx, y0, -bz), P(-ux, y1, -uz), P(ux, y1, -uz)]);
    this.face([P(bx, y0, bz), P(bx, y0, -bz), P(ux, y1, -uz), P(ux, y1, uz)]);
    this.face([P(-bx, y0, -bz), P(-bx, y0, bz), P(-ux, y1, uz), P(-ux, y1, -uz)]);
    this.face([P(-ux, y1, uz), P(ux, y1, uz), P(ux, y1, -uz), P(-ux, y1, -uz)]);
    if (bottom) this.face([P(-bx, y0, -bz), P(bx, y0, -bz), P(bx, y0, bz), P(-bx, y0, bz)]);
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.computeVertexNormals();
    return g;
  }
}

export function T(x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
    new THREE.Vector3(sx, sy, sz));
}

// 统一成 非索引 + position/normal/uv，便于合并
export function norm(g) {
  const q = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) q.deleteAttribute(k);
  if (!q.attributes.uv) q.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2));
  return q;
}

// 两点之间的圆台
export function cyl(p1, p2, r1, r2, seg = 6) {
  const a = new THREE.Vector3(...p1), b = new THREE.Vector3(...p2);
  const d = b.clone().sub(a), L = d.length();
  const g = new THREE.CylinderGeometry(r2, r1, L, seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  const m = a.add(b).multiplyScalar(0.5);
  g.translate(m.x, m.y, m.z);
  return g;
}
// 两点之间的方梁
export function beam(p1, p2, w, h) {
  const a = new THREE.Vector3(...p1), b = new THREE.Vector3(...p2);
  const L = a.distanceTo(b);
  const g = new THREE.BoxGeometry(w, h, L);
  const m = new THREE.Matrix4().lookAt(a, b, new THREE.Vector3(0, 1, 0));
  m.setPosition(a.clone().add(b).multiplyScalar(0.5));
  g.applyMatrix4(m);
  return g;
}

// 按材质收集几何体，最后合并成少量网格
export class Batch {
  constructor() { this.m = new Map(); }
  add(mat, geo, matrix) {
    const g = norm(geo);
    g.deleteAttribute('color');
    if (matrix) g.applyMatrix4(matrix);
    if (!this.m.has(mat)) this.m.set(mat, []);
    this.m.get(mat).push(g);
    return this;
  }
  build(parent, { cast = true, receive = true } = {}) {
    for (const [mat, list] of this.m) {
      const mesh = new THREE.Mesh(mergeGeometries(list), mat);
      mesh.castShadow = cast; mesh.receiveShadow = receive;
      parent.add(mesh);
    }
    this.m.clear();
  }
}

// 规则网格高度场
export function gridGeo(x0, x1, nx, z0, z1, nz, hfn, uvScale = 10, analytic = false) {
  const n = (nx + 1) * (nz + 1);
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const nor = analytic ? new Float32Array(n * 3) : null;
  let k = 0;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz;
    pos[k * 3] = x; pos[k * 3 + 1] = hfn(x, z); pos[k * 3 + 2] = z;
    uv[k * 2] = x / uvScale; uv[k * 2 + 1] = z / uvScale;
    if (analytic) {
      const e = 0.8;
      const nxv = hfn(x - e, z) - hfn(x + e, z), nzv = hfn(x, z - e) - hfn(x, z + e);
      const l = Math.hypot(nxv, 2 * e, nzv);
      nor[k * 3] = nxv / l; nor[k * 3 + 1] = 2 * e / l; nor[k * 3 + 2] = nzv / l;
    }
    k++;
  }
  const idx = new Uint32Array(nx * nz * 6);
  let q = 0;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = i * (nz + 1) + j, b = a + 1, c = a + nz + 1, d = c + 1;
    idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = c; idx[q++] = b; idx[q++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  if (analytic) g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  else g.computeVertexNormals();
  return g;
}

export function instanced(geo, mat, items, { cast = true, receive = true } = {}) {
  const m = new THREE.InstancedMesh(geo, mat, items.length);
  const o = new THREE.Object3D(), c = new THREE.Color();
  items.forEach((it, i) => {
    o.position.set(it.x, it.y, it.z);
    o.rotation.set(0, it.ry || 0, 0);
    const s = it.s || 1;
    o.scale.set(it.sx || s, it.sy || s, it.sz || s);
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
    if (it.c) m.setColorAt(i, c.setRGB(it.c[0], it.c[1], it.c[2]));
  });
  m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  m.castShadow = cast; m.receiveShadow = receive;
  m.computeBoundingSphere();
  return m;
}
