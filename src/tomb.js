import * as THREE from 'three';
import { GB, Batch, T, rng, instanced, makeTex, fbm } from './util.js';
import { VOID, TOMB } from './layout.js';
import { moundH } from './mound.js';
import { warriorGeo, dingGeo } from './figures.js';

// 剖面多边形（z,y）→ 位于 x = off、朝东的面
function section(pts, mat, off, uvS) {
  const sh = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y)));
  const g = new THREE.ShapeGeometry(sh);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / uvS[0], uv.getY(i) / uvS[1]);
  g.rotateY(Math.PI / 2).translate(off, 0, 0);
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  return m;
}
const mirror = (pts) => pts.map(([z, y]) => [-z, y]).reverse();

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// 贴地的带状面（水银河）
function ribbon(pts, w0, w1, y) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, y, z)));
  const N = pts.length * 14, pos = [], uv = [], nor = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, p = curve.getPoint(t), tg = curve.getTangent(t);
    const w = (w0 + (w1 - w0) * t) * (0.85 + 0.3 * Math.sin(t * 23)) / 2;
    const nx = -tg.z, nz = tg.x, l = Math.hypot(nx, nz) || 1;
    pos.push(p.x + nx / l * w, y, p.z + nz / l * w, p.x - nx / l * w, y, p.z - nz / l * w);
    uv.push(t * 12, 0, t * 12, 1); nor.push(0, 1, 0, 0, 1, 0);
    if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

export function buildTomb(scene, M) {
  const grp = new THREE.Group();
  grp.visible = false;
  scene.add(grp);
  const { hx, hz, floor: F, ceil: C, stone: ST, roof: RF } = TOMB;
  const tint = (base, color, rep) => { const m = base.clone(); m.color.set(color); if (rep) { m.map = base.map.clone(); m.normalMap = base.normalMap.clone(); } return m; };
  const mFill = tint(M.rammed, 0xe6d2b0);      // 封土粗夯
  const mFine = tint(M.rammed, 0x9c8468);      // 细夯土台
  const mSoil = tint(M.rammed, 0xb39a78);      // 生土
  const mBack = tint(M.rammed, 0x8d6f58);      // 墓圹回填五花土
  const mStone = tint(M.stone, 0x8f897d);
  const mFloor = new THREE.MeshStandardMaterial({ color: 0x6f5d48, roughness: 1, normalMap: M.tex.grain.normalMap });
  for (const m of [mFill, mFine, mSoil, mBack, mStone]) { m.side = THREE.DoubleSide; m.normalScale = new THREE.Vector2(0.6, 0.6); }

  // ---- 剖面 ----
  const prof = [[-216, 0]];
  for (let z = -214; z <= 214; z += 2) prof.push([z, Math.max(0, moundH(0, z))]);
  prof.push([216, 0]);
  grp.add(section(prof, mFill, 0, [16, 16]));
  // 封土内的台阶式墙状夯土台（九级，高约 30 m）
  const terr = [[58, 0]];
  for (let i = 1; i <= 9; i++) terr.push([58 + (i - 1) * 2.22, i * 3], [58 + i * 2.22, i * 3]);
  terr.push([88, 27]);
  for (let k = 1; k <= 9; k++) terr.push([88 + (k - 1) * 2.67, (9 - k) * 3], [88 + k * 2.67, (9 - k) * 3]);
  grp.add(section(terr, mFine, 0.05, [5, 5]), section(mirror(terr), mFine, 0.05, [5, 5]));
  // 台顶与各级台面的瓦顶廊屋（剖到的檐口）
  const eav = new Batch();
  for (const s of [-1, 1]) for (let i = 1; i <= 9; i++) {
    eav.add(M.ridge, new GB(4).box(0.3, 0.3, 2.6, { cx: 0.2, cz: s * (58 + (i - 0.5) * 2.22), y0: i * 3 + 0.02 }).build());
    if (i < 9) eav.add(M.ridge, new GB(4).box(0.3, 0.3, 3, { cx: 0.2, cz: s * (88 + (i + 0.5) * 2.67 - 0.2), y0: (9 - i) * 3 + 0.02 }).build());
  }
  // 墓圹：四级内收的台阶
  const ys = F, top = C + RF;       // 石室外顶
  const out = hz + ST;              // 石墙外皮
  const backPoly = [[-72.5, 0], [72.5, 0], [72.5, -7], [62, -7], [62, -14], [51, -14], [51, -21], [40, -21], [40, ys], [out, ys], [out, top], [-out, top], [-out, ys], [-40, ys], [-40, -21], [-51, -21], [-51, -14], [-62, -14], [-62, -7], [-72.5, -7]];
  grp.add(section(backPoly, mBack, 0, [11, 11]));
  const soilS = [[72.5, 0], [VOID.z1, 0], [VOID.z1, ys], [40, ys], [40, -21], [51, -21], [51, -14], [62, -14], [62, -7], [72.5, -7]];
  grp.add(section(soilS, mSoil, 0, [44, 26]), section(mirror(soilS), mSoil, 0, [44, 26]));
  const stoneP = [[-out, ys], [-out, top], [out, top], [out, ys], [hz, ys], [hz, C], [-hz, C], [-hz, ys]];
  grp.add(section(stoneP, mStone, 0.03, [8, 8]));

  // ---- 挖开的东半：坑壁、坑底 ----
  const b = new Batch();
  const { x1: X1, z0: Z0, z1: Z1 } = VOID;
  const w = new GB(40);
  w.face([[0, ys, Z0], [X1, ys, Z0], [X1, 0, Z0], [0, 0, Z0]]);
  w.face([[X1, ys, Z1], [0, ys, Z1], [0, 0, Z1], [X1, 0, Z1]]);
  w.face([[X1, ys, Z0], [X1, ys, Z1], [X1, 0, Z1], [X1, 0, Z0]]);
  b.add(mSoil, w.build());
  b.add(mFloor, new GB(31).face([[-hx, ys - 0.05, Z1], [X1, ys - 0.05, Z1], [X1, ys - 0.05, Z0], [-hx, ys - 0.05, Z0]]).build());
  // 东墓道（示意）
  const rp = new GB(8);
  rp.face([[hx + ST, ys, 7], [X1, 0, 7], [X1, 0, -7], [hx + ST, ys, -7]]);
  rp.face([[hx + ST, ys, 7], [X1, ys, 7], [X1, 0, 7]]);
  rp.face([[X1, ys, -7], [hx + ST, ys, -7], [X1, 0, -7]]);
  b.add(mBack, rp.build());

  // ---- 墓室（西半为实体内景，东半只留墙基）----
  const sh = new GB(8);
  sh.face([[-hx, ys, -hz], [0, ys, -hz], [0, C, -hz], [-hx, C, -hz]]);
  sh.face([[0, ys, hz], [-hx, ys, hz], [-hx, C, hz], [0, C, hz]]);
  sh.face([[-hx, ys, hz], [-hx, ys, -hz], [-hx, C, -hz], [-hx, C, hz]]);
  for (const s of [-1, 1]) sh.box(hx + ST, 1.6, ST, { cx: (hx + ST) / 2, cz: s * (hz + ST / 2), y0: ys });
  for (const s of [-1, 1]) sh.box(ST, 1.6, hz - 3.5, { cx: hx + ST / 2, cz: s * (hz + 3.5) / 2, y0: ys });
  b.add(mStone, sh.build());
  // 壁面彩绘带
  const band = new GB(4);
  for (const yb of [ys + 4.2, C - 1.4]) {
    band.face([[-hx, yb, -hz + 0.05], [0, yb, -hz + 0.05], [0, yb + 0.8, -hz + 0.05], [-hx, yb + 0.8, -hz + 0.05]]);
    band.face([[0, yb, hz - 0.05], [-hx, yb, hz - 0.05], [-hx, yb + 0.8, hz - 0.05], [0, yb + 0.8, hz - 0.05]]);
    band.face([[-hx + 0.05, yb, hz], [-hx + 0.05, yb, -hz], [-hx + 0.05, yb + 0.8, -hz], [-hx + 0.05, yb + 0.8, hz]]);
  }
  b.add(M.door, band.build());

  // “上具天文”：穹顶星图
  const sky = canvasTex(1024, 1280, (c, W, H) => {
    const g = c.createRadialGradient(W / 2, H / 2, 50, W / 2, H / 2, H * 0.7);
    g.addColorStop(0, '#16224d'); g.addColorStop(1, '#05070f');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const r = rng(28);
    c.globalAlpha = 0.22; c.strokeStyle = '#8fa0d8'; c.lineWidth = 120;   // 银河
    c.beginPath(); c.moveTo(-50, H * 0.2); c.bezierCurveTo(W * 0.4, H * 0.35, W * 0.5, H * 0.6, W + 50, H * 0.85); c.stroke();
    c.globalAlpha = 1;
    for (let i = 0; i < 1500; i++) {
      const s = r() ** 3 * 2.6 + 0.5;
      c.fillStyle = `rgba(255,${220 + r() * 35 | 0},${150 + r() * 90 | 0},${0.5 + r() * 0.5})`;
      c.beginPath(); c.arc(r() * W, r() * H, s, 0, 7); c.fill();
    }
    c.strokeStyle = 'rgba(230,190,90,0.75)'; c.fillStyle = '#ffd97a'; c.lineWidth = 2;   // 二十八宿
    for (let k = 0; k < 28; k++) {
      const a = k / 28 * Math.PI * 2, cx = W / 2 + Math.cos(a) * W * 0.36, cy = H / 2 + Math.sin(a) * H * 0.38;
      const n = 3 + (r() * 5 | 0); let px = cx, py = cy;
      c.beginPath(); c.moveTo(px, py);
      const st = [[px, py]];
      for (let i = 0; i < n; i++) { px += (r() - 0.5) * 80; py += (r() - 0.5) * 80; c.lineTo(px, py); st.push([px, py]); }
      c.stroke();
      for (const [sx, sy] of st) { c.beginPath(); c.arc(sx, sy, 5, 0, 7); c.fill(); }
    }
    c.fillStyle = '#c43a22'; c.beginPath(); c.arc(W * 0.28, H * 0.5, 44, 0, 7); c.fill();   // 日
    c.strokeStyle = '#e8b54a'; c.lineWidth = 5; c.stroke();
    c.fillStyle = '#e9e6d8'; c.beginPath(); c.arc(W * 0.72, H * 0.5, 40, 0, 7); c.fill();   // 月
  });
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(hx, hz * 2).rotateX(Math.PI / 2).translate(-hx / 2, C, 0),
    new THREE.MeshStandardMaterial({ map: sky, emissive: 0xffffff, emissiveMap: sky, emissiveIntensity: 0.55, roughness: 0.9 }));
  grp.add(ceil);

  // “下具地理”：石雕地面
  const land = makeTex(512, (u, v) => {
    const n = fbm(u * 6, v * 6, 5, 6), c = Math.abs(((n * 9) % 1) - 0.5) * 2;
    const line = Math.min(1, c / 0.12), k = (0.55 + 0.5 * n) * (0.6 + 0.4 * line);
    return [n * 0.8 + line * 0.2, 96 * k, 88 * k, 74 * k];
  }, 3);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2, hz * 2).rotateX(-Math.PI / 2).translate(0, ys, 0),
    new THREE.MeshStandardMaterial({ map: land.map, normalMap: land.normalMap, roughness: 0.8 }));
  fl.receiveShadow = true;
  grp.add(fl);

  // “以水银为百川江河大海”
  const rip = M.tex.grain.normalMap.clone(); rip.repeat.set(0.6, 0.25); rip.needsUpdate = true;
  const merc = new THREE.MeshStandardMaterial({ color: 0xb4b8bc, metalness: 0.75, roughness: 0.16, normalMap: rip, normalScale: new THREE.Vector2(0.07, 0.07), side: THREE.DoubleSide, envMapIntensity: 0.3 });
  const bank = new THREE.MeshStandardMaterial({ color: 0x2c2823, roughness: 0.9, side: THREE.DoubleSide });
  const rivers = [
    [[[-38, -6], [-28, -9], [-22, -17], [-13, -20], [-7, -13], [2, -8], [12, -12], [21, -11], [27, -9]], 1.0, 2.4],   // 河
    [[[-38, 7], [-29, 12], [-20, 9], [-11, 14], [-1, 10], [9, 15], [19, 12], [27, 9]], 1.1, 2.8],                     // 江
    [[[-30, -22], [-24, -15], [-22, -17]], 0.5, 0.9],
    [[[-14, 22], [-12, 17], [-11, 14]], 0.5, 0.9],
    [[[4, 22], [7, 18], [9, 15]], 0.5, 0.9],
    [[[-6, -22], [-7, -17], [-7, -13]], 0.5, 0.8],
  ];
  for (const [pts, a, c] of rivers) {
    grp.add(new THREE.Mesh(ribbon(pts, a, c, ys + 0.1), merc));
    grp.add(new THREE.Mesh(ribbon(pts, a + 0.7, c + 0.8, ys + 0.05), bank));
  }
  const seaPts = [[26, -14], [30, -19], [36, -18], [38.5, -8], [37, 2], [38.5, 11], [35, 19], [29, 18], [26, 12], [27.5, 3], [25.5, -5]];
  const seaShape = (k) => new THREE.Shape(new THREE.SplineCurve(seaPts.map(([x, z]) => new THREE.Vector2(31.5 + (x - 31.5) * k, -z * k))).getPoints(80));
  grp.add(new THREE.Mesh(new THREE.ShapeGeometry(seaShape(1)).rotateX(-Math.PI / 2).translate(0, ys + 0.1, 0), merc));
  grp.add(new THREE.Mesh(new THREE.ShapeGeometry(seaShape(1.06)).rotateX(-Math.PI / 2).translate(0, ys + 0.05, 0), bank));

  // 棺椁：三层石台 + 铜椁 + 漆棺
  const lacq = canvasTex(512, 256, (c, W, H) => {
    c.fillStyle = '#120c0a'; c.fillRect(0, 0, W, H);
    c.strokeStyle = '#a3261a'; c.lineWidth = 5;
    const r = rng(7);
    for (let i = 0; i < 46; i++) {
      const x = r() * W, y = r() * H, s = 14 + r() * 22;
      c.beginPath(); c.arc(x, y, s, r() * 6, r() * 6 + 3.6); c.stroke();
      c.beginPath(); c.arc(x + s * 0.5, y, s * 0.45, 0, 4.5); c.stroke();
    }
    c.strokeStyle = '#c9a24a'; c.lineWidth = 8; c.strokeRect(8, 8, W - 16, H - 16);
  });
  b.add(M.stone, new GB(4).box(15, 0.6, 10, { y0: ys }).box(12.4, 0.6, 7.6, { y0: ys + 0.6 }).box(9.8, 0.6, 5.4, { y0: ys + 1.2 }).build());
  const y3 = ys + 1.8;
  b.add(M.bronze, new GB(4).box(7.6, 0.35, 3.9, { y0: y3 }).box(7.9, 0.3, 4.2, { y0: y3 + 3.0, tx: 0.9, tz: 0.82 }).build());
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(M.bronze, new GB(4).box(0.4, 2.7, 0.4, { cx: sx * 3.55, cz: sz * 1.7, y0: y3 + 0.35 }).build());
  const coffin = new THREE.Mesh(new THREE.BoxGeometry(6.6, 2.5, 3.0).translate(0, y3 + 1.6, 0),
    new THREE.MeshStandardMaterial({ map: lacq, roughness: 0.25, metalness: 0.1 }));
  coffin.castShadow = true;
  grp.add(coffin);

  // 长明灯（人鱼膏为烛）
  const lamps = [[-12, -8], [-12, 8], [-28, -14], [-28, 14], [12, -6], [12, 6], [-34, 0], [22, 0]];
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
  flameMat.color.multiplyScalar(4);
  const flames = [];
  for (const [x, z] of lamps) {
    b.add(M.bronze, new THREE.CylinderGeometry(0.09, 0.3, 2.6, 8).translate(x, ys + 1.3, z));
    b.add(M.bronze, new THREE.CylinderGeometry(0.5, 0.16, 0.28, 10).translate(x, ys + 2.72, z));
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6).scale(1, 1.7, 1), flameMat);
    f.position.set(x, ys + 3.15, z); grp.add(f); flames.push(f);
  }
  const lights = [[-12, 0, 150], [-29, 0, 140], [10, 0, 90]].map(([x, z, i]) => {
    const l = new THREE.PointLight(0xff9a4a, i, 70, 1.8);
    l.position.set(x, ys + 4.2, z); l.userData.base = i; grp.add(l); return l;
  });
  b.build(grp);

  // 百官俑、铜鼎
  const r = rng(210), men = [], dings = [];
  for (const sz of [-1, 1]) for (let i = 0; i < 14; i++) for (let k = 0; k < 2; k++) {
    const kk = 0.1 + r() * 0.05;
    men.push({ x: -33 + i * 2.2, y: ys, z: sz * (5.6 + k * 1.3), ry: sz > 0 ? Math.PI : 0, s: 1, c: [kk * 1.3, kk * 0.98, kk * 0.68] });
  }
  for (const [x, z] of [[-9.5, -3], [-9.5, 0], [-9.5, 3], [9.5, -3], [9.5, 0], [9.5, 3], [-36, -20], [-36, 20]]) dings.push({ x, y: ys, z, s: 1.5, ry: r() * 6 });
  grp.add(instanced(warriorGeo(false), M.terracotta, men), instanced(dingGeo(), M.bronze, dings));
  eav.build(grp);

  let t = 0;
  return {
    group: grp, merc,
    update(dt) {
      if (!grp.visible) return;
      t += dt;
      rip.offset.x = t * 0.05; rip.offset.y = t * 0.013;
      lights.forEach((l, i) => { l.intensity = l.userData.base * (0.86 + 0.14 * Math.sin(t * 9 + i * 2.1) * Math.sin(t * 5.3 + i)); });
      flames.forEach((f, i) => { f.scale.y = 1 + 0.2 * Math.sin(t * 11 + i * 1.7); });
    },
  };
}
