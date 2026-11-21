import * as THREE from 'three';
import { makeTex, fbm, noise2 } from './util.js';

export function makeMaterials() {
  // 夯土：水平夯层 + 颗粒
  const rammed = makeTex(512, (u, v) => {
    const N = 14, lv = v * N, b = Math.floor(lv), f = lv - b;
    const groove = Math.min(1, f / 0.1) * Math.min(1, (1 - f) / 0.07);
    const n = fbm(u * 16, v * 16, 4, 16), n2 = fbm(u * 64, v * 64, 2, 64);
    const tint = 0.9 + 0.18 * noise2(b * 13.7 + 0.5, 5.5);
    const stain = 0.85 + 0.3 * fbm(u * 4, v * 4, 3, 4);
    const k = (0.72 + 0.34 * n + 0.1 * n2) * tint * (0.78 + 0.22 * groove) * stain;
    return [0.5 * groove + 0.32 * n + 0.18 * n2, 178 * k, 146 * k, 100 * k];
  }, 2.2);

  // 筒瓦板瓦屋面
  const tile = makeTex(512, (u, v) => {
    const cu = (u * 8) % 1, t = Math.abs(cu - 0.5) / 0.24;
    const tube = t < 1 ? Math.sqrt(1 - t * t) : 0;
    const row = (v * 6) % 1;
    const lap = tube > 0 ? 0.0 : (1 - row) * 0.25;
    const lip = tube > 0 && row < 0.06 ? -0.15 : 0;
    const n = fbm(u * 32, v * 32, 3, 32);
    const tid = noise2(Math.floor(u * 8) * 3.7 + 1.3, Math.floor(v * 6) * 5.1 + 0.7);
    const k = (0.62 + 0.3 * n) * (0.82 + 0.3 * tid) * (tube > 0 ? 1 : 0.62 + 0.25 * (1 - row));
    const moss = Math.max(0, fbm(u * 6, v * 6, 3, 6) - 0.6) * 60;
    return [tube * 0.75 + lap + lip + 0.08 * n, 82 * k + moss * 0.3, 84 * k + moss * 0.5, 86 * k];
  }, 3);

  // 条石
  const stone = makeTex(512, (u, v) => {
    const rows = 8, r = Math.floor(v * rows), fv = v * rows - r;
    const uu = u * 4 + (r % 2) * 0.5, fu = uu - Math.floor(uu);
    const id = noise2(Math.floor(uu) * 7.1 + r * 3.3, r * 9.7);
    const m = Math.min(Math.min(fu, 1 - fu) / 0.03, Math.min(fv, 1 - fv) / 0.07, 1);
    const n = fbm(u * 24, v * 24, 4, 24);
    const k = (0.7 + 0.35 * n) * (0.85 + 0.25 * id) * (0.55 + 0.45 * m);
    return [0.7 * m + 0.3 * n, 150 * k, 146 * k, 136 * k];
  }, 2.5);

  // 通用细颗粒法线
  const grain = makeTex(256, (u, v) => {
    const n = fbm(u * 8, v * 8, 5, 8);
    return [n, 255, 255, 255];
  }, 3);

  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, ...o });
  const M = {
    tex: { rammed, tile, stone, grain },
    rammed: std({ map: rammed.map, normalMap: rammed.normalMap }),
    rammedFine: std({ map: rammed.map, normalMap: rammed.normalMap, color: 0xd9c8b0 }),
    tile: std({ map: tile.map, normalMap: tile.normalMap, roughness: 0.82, normalScale: new THREE.Vector2(1.4, 1.4) }),
    ridge: std({ color: 0x3a3b3d, roughness: 0.85, normalMap: grain.normalMap }),
    stone: std({ map: stone.map, normalMap: stone.normalMap, roughness: 0.9 }),
    timber: std({ color: 0x5a1f15, roughness: 0.7, normalMap: grain.normalMap, normalScale: new THREE.Vector2(0.4, 0.4) }),
    timberDark: std({ color: 0x1d1512, roughness: 0.75, normalMap: grain.normalMap, normalScale: new THREE.Vector2(0.4, 0.4) }),
    door: std({ color: 0x6b1a12, roughness: 0.6 }),
    plaster: std({ color: 0xcfc2a6, roughness: 0.95, normalMap: grain.normalMap, normalScale: new THREE.Vector2(0.5, 0.5) }),
    road: std({ color: 0x9c8663, roughness: 1, normalMap: grain.normalMap, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    bronze: std({ color: 0x4f6b55, roughness: 0.55, metalness: 0.75 }),
    gold: std({ color: 0xc9a24a, roughness: 0.35, metalness: 1 }),
    terracotta: std({ color: 0xffffff, roughness: 0.92 }),
    water: new THREE.MeshStandardMaterial({ color: 0x35504c, roughness: 0.12, metalness: 0.6 }),
  };
  M.grainRepeat = (t, r) => { const c = t.clone(); c.repeat.set(r, r); c.needsUpdate = true; return c; };
  return M;
}
