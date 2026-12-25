import * as THREE from 'three';
import { rng, fbm, ridged, gridGeo } from './util.js';
import { MOUND } from './layout.js';
import { groundMaterial } from './terrain.js';

// 覆斗形封土：圆角方锥 + 两级缓台 + 平顶，再加两千年的冲沟与起伏
const PTS = [[0, 0], [0.04, 0.02], [0.30, 0.40], [0.37, 0.43], [0.60, 0.76], [0.67, 0.79], [0.86, 1], [1.2, 1]];
function prof(t) {
  if (t <= 0) return 0;
  for (let i = 1; i < PTS.length; i++) if (t <= PTS[i][0]) { const [a, b] = [PTS[i - 1], PTS[i]]; return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]); }
  return 1;
}
const profS = (t) => (prof(t - 0.024) + prof(t - 0.012) + prof(t) + prof(t + 0.012) + prof(t + 0.024)) / 5;
export function moundH(x, z) {
  const { A, B, H } = MOUND, p = 5;
  const d = Math.pow(Math.pow(Math.abs(x) / A, p) + Math.pow(Math.abs(z) / B, p), 1 / p), t = 1 - d;
  if (t < -0.05) return -0.6;
  const s = profS(t); let h = s * H; const m = Math.min(1, h / 6);
  h += m * ((fbm(x / 45 + 7, z / 45, 4) - 0.5) * 5 - ridged(x / 26, z / 26, 3) * 2.4 * (1 - s));
  return h + (m - 1) * 0.6;
}
export function buildMound(scene, M) {
  const mt = groundMaterial(M.TX, 1);
  const west = new THREE.Mesh(gridGeo(-216, 0, 144, -216, 216, 288, moundH, 5, true), mt);
  const east = new THREE.Mesh(gridGeo(0, 216, 144, -216, 216, 288, moundH, 5, true), mt);
  for (const m of [west, east]) { m.castShadow = m.receiveShadow = true; scene.add(m); }
  return { west, east };
}
// “树草木以象山”
export function moundTrees(push) {
  const r = rng(2208);
  for (let i = 0; i < 13000; i++) {
    const x = (r() - 0.5) * 372, z = (r() - 0.5) * 372, h = moundH(x, z);
    if (h < 1.6 || Math.abs(x) < 2.2) continue;
    const dens = fbm(x / 55 + 2, z / 55, 3);
    if (dens < 0.34 + (h > 52 ? 0.17 : 0) + r() * 0.12) continue;
    push(r() < 0.62 ? 'cypress' : (r() < 0.86 ? 'pine' : 'broad'), x, h - 0.3, z, 0.55 + r() * 0.5, x > 0 ? 1 : 0);
  }
}
