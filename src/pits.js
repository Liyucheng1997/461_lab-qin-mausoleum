import * as THREE from 'three';
import { GB, Batch, rng, instanced, noise2 } from './util.js';
import { PIT1 } from './layout.js';
import { warriorGeo, horseGeo } from './figures.js';

// 兵马俑一号坑：东西 230 m、南北 62 m、深约 5 m；10 道夯土隔梁分出 9 条过洞和两侧边廊。
// 按揭顶后的状态表现，军阵面东。
export function buildPit1(scene, M) {
  const { cx, cz, L, W, depth } = PIT1;
  const x0 = cx - L / 2, x1 = cx + L / 2, z0 = cz - W / 2, z1 = cz + W / 2, y = -depth;
  const b = new Batch();
  const brick = M.stone.clone(); brick.color.set(0x9a8d7c);
  b.add(brick, new GB(2.4).face([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]]).build());
  const g = new GB(6);
  g.face([[x0, y, z0], [x1, y, z0], [x1, 0, z0], [x0, 0, z0]]);
  g.face([[x1, y, z1], [x0, y, z1], [x0, 0, z1], [x1, 0, z1]]);
  g.face([[x0, y, z1], [x0, y, z0], [x0, 0, z0], [x0, 0, z1]]);
  g.face([[x1, y, z0], [x1, y, z1], [x1, 0, z1], [x1, 0, z0]]);
  // 隔梁
  const side = 2.0, cor = 3.3, par = (W - 2 * side - 9 * cor) / 10;
  const px0 = x0 + 4, px1 = x1 - 7.5, corZ = [];
  let z = z0 + side;
  for (let i = 0; i < 10; i++) {
    const zc = z + par / 2;
    // 分段让梁顶略有起伏（棚木朽塌后的状态）
    for (let sx = px0; sx < px1; sx += 11.5) {
      const len = Math.min(11.5, px1 - sx), hh = 3.3 + (noise2(sx * 0.13 + i * 7, i * 3.1) - 0.5) * 0.5;
      g.box(len + 0.02, hh, par, { tz: 0.78, cx: sx + len / 2, cz: zc, y0: y });
    }
    z += par;
    if (i < 9) { corZ.push(z + cor / 2); z += cor; }
  }
  const earth = M.rammed.clone(); earth.color.set(0xc2bdb0);
  b.add(earth, g.build());
  b.build(scene);

  // 军阵
  const r = rng(1974), A = [], Bv = [], H = [];
  const col = () => {
    const k = 0.085 + r() * 0.06, t = r();
    return t < 0.7 ? [k * 1.3, k * 0.98, k * 0.68] : (t < 0.9 ? [k * 1.05, k * 0.95, k * 0.8] : [k * 1.5, k * 0.9, k * 0.58]);
  };
  const man = (x, zz, ry, armored) => (armored ? A : Bv).push({
    x: x + (r() - 0.5) * 0.12, y, z: zz + (r() - 0.5) * 0.12, ry: ry + (r() - 0.5) * 0.12, s: 0.96 + r() * 0.09, c: col(),
  });
  const E = Math.PI / 2;
  // 前锋：三列面东横队，不披甲
  for (let k = 0; k < 3; k++) for (let i = 0; i < 68; i++) man(x1 - 2.2 - k * 1.5, z0 + 1.3 + i * (W - 2.6) / 67, E, false);
  // 后卫
  for (let i = 0; i < 68; i++) man(x0 + 2, z0 + 1.3 + i * (W - 2.6) / 67, -E, r() < 0.5);
  // 主体：九条过洞，每排四人；隔一段置驷马战车
  corZ.forEach((zc, ci) => {
    const chariots = ci % 2 === 0 ? [px1 - 14, px1 - 74, px1 - 140] : [px1 - 44, px1 - 108];
    for (let x = px1 - 1; x > px0 + 1; x -= 1.42) {
      const ch = chariots.find((c) => x <= c && x > c - 7.5);
      if (ch !== undefined) {
        if (Math.abs(x - (ch - 1.2)) < 0.71) for (const dz of [-1.2, -0.42, 0.42, 1.2]) {
          const k = 0.09 + r() * 0.04;
          H.push({ x: ch - 1.4, y, z: zc + dz * 0.95, ry: E, s: 0.98 + r() * 0.05, c: [k * 1.3, k * 0.98, k * 0.7] });
        }
        if (Math.abs(x - (ch - 5.6)) < 0.71) for (const dz of [-0.8, 0, 0.8]) man(ch - 5.6, zc + dz, E, true);
        continue;
      }
      for (const dz of [-1.2, -0.4, 0.4, 1.2]) man(x, zc + dz, E, r() < 0.82);
    }
  });
  // 两侧边廊：侧翼卫队面向外
  for (let x = px1 - 1; x > px0 + 1; x -= 1.42) {
    man(x, z0 + 1.0, Math.PI, r() < 0.5);
    man(x, z1 - 1.0, 0, r() < 0.5);
  }
  const grp = new THREE.Group();
  grp.add(instanced(warriorGeo(true), M.terracotta, A), instanced(warriorGeo(false), M.terracotta, Bv), instanced(horseGeo(), M.terracotta, H));
  scene.add(grp);
  return { count: A.length + Bv.length, horses: H.length };
}
