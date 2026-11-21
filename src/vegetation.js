import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, noise2, fbm, norm, instanced } from './util.js';
import { OUTER, INNER, PIT1_RECT, ROADS, KEEPOUT, inRect } from './layout.js';
import { terrainH } from './terrain.js';

function paint(g, fn) {
  const p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const col = fn(p.getX(i), p.getY(i), p.getZ(i));
    c[i * 3] = col[0]; c[i * 3 + 1] = col[1]; c[i * 3 + 2] = col[2];
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
function jitter(g, amt) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i,
      x + (noise2(x * 3.1 + y * 1.7, z * 3.1 - y) - 0.5) * amt,
      y + (noise2(x * 2.3 - 5, z * 2.9 + y * 2.1) - 0.5) * amt * 0.6,
      z + (noise2(z * 3.3 + y * 1.3 + 9, x * 2.7) - 0.5) * amt);
  }
  g.computeVertexNormals();
  return g;
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const BARK = [0.16, 0.11, 0.07];

function trunk(r0, r1, h) {
  return paint(new THREE.CylinderGeometry(r1, r0, h, 5).translate(0, h / 2, 0), () => BARK);
}
export function pineGeo() {
  const parts = [trunk(0.32, 0.16, 3.2)];
  for (let i = 0; i < 4; i++) {
    const y0 = 1.8 + i * 1.75, rad = 2.7 - i * 0.58, hgt = 3.1;
    const c = jitter(new THREE.ConeGeometry(rad, hgt, 7, 2).translate(0, y0 + hgt / 2, i * 0.07), 0.55);
    paint(c, (x, y) => mix([0.035, 0.07, 0.03], [0.11, 0.17, 0.06], Math.min(1, Math.max(0, (y - y0) / hgt)) * 0.8 + 0.2 * Math.hypot(x) / rad));
    parts.push(c);
  }
  return mergeGeometries(parts.map(norm));
}
export function cypressGeo() {
  const parts = [trunk(0.26, 0.14, 2.2)];
  const body = jitter(new THREE.SphereGeometry(1, 7, 6).scale(1.25, 4.6, 1.25).translate(0, 6.2, 0), 0.5);
  paint(body, (x, y) => mix([0.03, 0.065, 0.035], [0.09, 0.15, 0.065], Math.min(1, y / 10)));
  parts.push(body);
  return mergeGeometries(parts.map(norm));
}
export function broadGeo() {
  const parts = [trunk(0.42, 0.22, 3.4)];
  const blobs = [[0, 5.6, 0, 3.1], [2.3, 4.6, 0.7, 2.4], [-2.1, 4.9, -1.0, 2.5], [0.4, 4.4, -2.4, 2.2], [-0.6, 4.5, 2.2, 2.3], [-0.5, 7.0, 0.6, 2.2], [1.5, 6.4, -1.2, 1.9]];
  for (const [x, y, z, r] of blobs) {
    const s = jitter(new THREE.IcosahedronGeometry(r, 1).scale(1, 0.78, 1).translate(x, y, z), 0.9);
    paint(s, (px, py) => mix([0.06, 0.09, 0.03], [0.2, 0.25, 0.085], Math.min(1, Math.max(0, (py - 2.5) / 5.5))));
    parts.push(s);
  }
  return mergeGeometries(parts.map(norm));
}

export function treeMaterial() {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
}
const tint = (r) => { const k = 0.75 + r() * 0.55; return [k * (0.9 + r() * 0.25), k, k * (0.85 + r() * 0.2)]; };

export function buildVegetation(scene, geos, mat) {
  const r = rng(461);
  const lists = { pine: [], cypress: [], broad: [] };
  const push = (kind, x, z, s) => lists[kind].push({ x, y: terrainH(x, z) - 0.2, z, s, ry: r() * 6.28, c: tint(r) });
  const onRoad = (x, z, m) => ROADS.some(([x0, z0, x1, z1]) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m);
  const nearWall = (x, z) => {
    for (const R of [OUTER, INNER]) {
      const inside = inRect(x, z, R, -9), outside = !inRect(x, z, R, 9);
      if (!inside && !outside) return true;
    }
    return Math.abs(z + 290) < 9 && x > INNER.x0 && x < INNER.x1 || Math.abs(x) < 9 && z < -290 && z > INNER.z0;
  };

  // 司马道两侧的行道柏
  for (const [x0, z0, x1, z1] of ROADS) {
    const alongX = x1 - x0 > z1 - z0, L = alongX ? x1 - x0 : z1 - z0;
    for (let d = 8; d < L - 4; d += 15) for (const sd of [-1, 1]) {
      const x = alongX ? x0 + d : (sd < 0 ? x0 - 5 : x1 + 5), z = alongX ? (sd < 0 ? z0 - 5 : z1 + 5) : z0 + d;
      if (nearWall(x, z) || onRoad(x, z, 1) || KEEPOUT.some((k) => inRect(x, z, k))) continue;
      push('cypress', x, z, 0.9 + r() * 0.35);
    }
  }
  // 陵园内的松柏林
  for (let i = 0; i < 5200; i++) {
    const x = OUTER.x0 + r() * (OUTER.x1 - OUTER.x0), z = OUTER.z0 + r() * (OUTER.z1 - OUTER.z0);
    if (fbm(x / 130 + 3, z / 130, 3) < 0.53) continue;
    if (nearWall(x, z) || onRoad(x, z, 7) || KEEPOUT.some((k) => inRect(x, z, k, 4))) continue;
    push(r() < 0.6 ? 'pine' : (r() < 0.6 ? 'cypress' : 'broad'), x, z, 0.8 + r() * 0.6);
  }
  // 陵外原野
  for (let i = 0; i < 26000; i++) {
    const x = -4200 + r() * 8400, z = -3800 + r() * 6600;
    if (inRect(x, z, OUTER, 25) || inRect(x, z, PIT1_RECT, 40)) continue;
    const dens = fbm(x / 420 + 11, z / 420, 4);
    if (dens < 0.56 - (z > 1500 ? 0.1 : 0)) continue;
    if (terrainH(x, z) < -1.5) continue;
    push(r() < 0.55 ? 'broad' : 'pine', x, z, 0.9 + r() * 0.8);
  }
  // 骊山林带
  for (let i = 0; i < 16000; i++) {
    const x = -5200 + r() * 10400, z = 2300 + r() * 3400;
    if (fbm(x / 300, z / 300, 3) < 0.42) continue;
    push(r() < 0.7 ? 'pine' : 'broad', x, z, 1.5 + r() * 1.4);
  }
  const g = new THREE.Group();
  g.add(instanced(geos.pine, mat, lists.pine), instanced(geos.cypress, mat, lists.cypress), instanced(geos.broad, mat, lists.broad));
  scene.add(g);
  return g;
}
