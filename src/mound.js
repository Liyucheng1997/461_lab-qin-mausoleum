import * as THREE from 'three';
import { rng, fbm, ridged, gridGeo, instanced } from './util.js';
import { MOUND } from './layout.js';
import { groundMaterial } from './terrain.js';

// 覆斗形封土：圆角方锥 + 两级缓台 + 平顶，再加两千年的冲沟与起伏
const PTS = [[0, 0], [0.04, 0.02], [0.30, 0.40], [0.37, 0.43], [0.60, 0.76], [0.67, 0.79], [0.86, 1], [1.2, 1]];
function prof(t) {
  if (t <= 0) return 0;
  for (let i = 1; i < PTS.length; i++) {
    if (t <= PTS[i][0]) {
      const [a, b] = [PTS[i - 1], PTS[i]];
      return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]);
    }
  }
  return 1;
}
const profS = (t) => (prof(t - 0.024) + prof(t - 0.012) + prof(t) + prof(t + 0.012) + prof(t + 0.024)) / 5;

export function moundH(x, z) {
  const { A, B, H } = MOUND, p = 5;
  const d = Math.pow(Math.pow(Math.abs(x) / A, p) + Math.pow(Math.abs(z) / B, p), 1 / p);
  const t = 1 - d;
  if (t < -0.05) return -0.6;
  const s = profS(t);
  let h = s * H;
  const m = Math.min(1, h / 6);
  h += m * ((fbm(x / 45 + 7, z / 45, 4) - 0.5) * 5 - ridged(x / 26, z / 26, 3) * 2.2 * (1 - s));
  return h + (m - 1) * 0.6;
}

export function buildMound(scene, M, geos, treeMat) {
  const mat = groundMaterial(M, 1, 0.12);
  const west = new THREE.Mesh(gridGeo(-216, 0, 108, -216, 216, 216, moundH, 5, true), mat);
  const east = new THREE.Mesh(gridGeo(0, 216, 108, -216, 216, 216, moundH, 5, true), mat);
  for (const m of [west, east]) { m.castShadow = m.receiveShadow = true; }

  // “树草木以象山”
  const r = rng(2208);
  const L = { w: { pine: [], cypress: [] }, e: { pine: [], cypress: [] } };
  for (let i = 0; i < 15000; i++) {
    const x = (r() - 0.5) * 380, z = (r() - 0.5) * 380, h = moundH(x, z);
    if (h < 1.2 || Math.abs(x) < 1.5) continue;
    const dens = fbm(x / 55 + 2, z / 55, 3);
    if (dens < 0.36 + (h > 52 ? 0.14 : 0)) continue;
    const k = 0.72 + r() * 0.5;
    (x < 0 ? L.w : L.e)[r() < 0.72 ? 'pine' : 'cypress'].push({
      x, y: h - 0.35, z, s: 0.7 + r() * 0.55, ry: r() * 6.28, c: [k * (0.9 + r() * 0.2), k, k * 0.9],
    });
  }
  const gw = new THREE.Group(), ge = new THREE.Group();
  gw.add(west, instanced(geos.pine, treeMat, L.w.pine), instanced(geos.cypress, treeMat, L.w.cypress));
  ge.add(east, instanced(geos.pine, treeMat, L.e.pine), instanced(geos.cypress, treeMat, L.e.cypress));
  scene.add(gw, ge);
  return { west: gw, east: ge };
}
