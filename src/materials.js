import * as THREE from 'three';
import { bakeTextures, canvasTex } from './textures.js';
import { mat, inject, worldMat } from './core.js';

// 彩绘额枋：菱格 + 回纹带
const lintelTex = () => canvasTex(512, 128, (c, W, H) => {
  c.fillStyle = '#2a0f0b'; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 4; i++) {
    const x = i * 128; const d = (r, f) => { c.fillStyle = f; c.beginPath(); c.moveTo(x + 64 - r, 64); c.lineTo(x + 64, 64 - r * 0.72); c.lineTo(x + 64 + r, 64); c.lineTo(x + 64, 64 + r * 0.72); c.fill(); };
    d(58, '#8f2a18'); d(47, '#2a0f0b'); d(38, '#b88a3e'); d(29, '#23483c'); d(16, '#c9b98e'); d(8, '#8f2a18');
    for (const s of [-1, 1]) for (const t of [-1, 1]) { c.fillStyle = '#23483c'; c.beginPath(); c.arc(x + 64 + s * 64, 64 + t * 42, 13, 0, 7); c.fill(); c.fillStyle = '#b88a3e'; c.beginPath(); c.arc(x + 64 + s * 64, 64 + t * 42, 6, 0, 7); c.fill(); }
  }
  c.fillStyle = '#b88a3e'; c.fillRect(0, 0, W, 6); c.fillRect(0, H - 6, W, 6); c.fillStyle = '#8f2a18'; c.fillRect(0, 6, W, 7); c.fillRect(0, H - 13, W, 7);
});
// 云纹瓦当：中心圆钮，四界格，四朵卷云
function wadangTex() {
  const S = 256, H = canvasTex(S, S, (c) => {
    c.fillStyle = '#666'; c.fillRect(0, 0, S, S); c.translate(S / 2, S / 2); c.strokeStyle = '#fff'; c.fillStyle = '#fff'; c.lineCap = 'round';
    c.lineWidth = 17; c.beginPath(); c.arc(0, 0, 118, 0, 7); c.stroke(); c.lineWidth = 6; c.beginPath(); c.arc(0, 0, 98, 0, 7); c.stroke(); c.beginPath(); c.arc(0, 0, 40, 0, 7); c.stroke(); c.beginPath(); c.arc(0, 0, 25, 0, 7); c.fill();
    for (let k = 0; k < 4; k++) { c.save(); c.rotate(k * Math.PI / 2); c.lineWidth = 6; for (const s of [-5, 5]) { c.beginPath(); c.moveTo(41, s); c.lineTo(97, s); c.stroke(); }
      c.rotate(Math.PI / 4); c.lineWidth = 8; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(46, 0); c.lineTo(66, 0); c.quadraticCurveTo(90, s * 2, 86, s * 22); c.quadraticCurveTo(80, s * 42, 62, s * 34); c.quadraticCurveTo(52, s * 24, 63, s * 18); c.stroke(); } c.restore(); }
  }, false);
  return H;
}

export async function makeMaterials(renderer) {
  const TX = await bakeTextures(renderer, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  const wad = wadangTex(), lin = lintelTex(); lin.wrapS = lin.wrapT = THREE.RepeatWrapping;
  const uvm = (t, o = {}) => ({ map: t.map, normalMap: t.normalMap, roughnessMap: t.orm, aoMap: t.orm, metalnessMap: t.orm, metalness: 0, roughness: 1, ...o });
  // 一套建筑材质；lamps = 墓室内使用（受长明灯照明）
  const kit = (lamps) => {
    const W = (t, o) => worldMat(t, { lamps, ...o });
    return {
      rammed: W(TX.rammed, { scale: 4.4, topTex: TX.earth, scaleTop: 5, macro: 0.5, dirt: 0.55, streak: 0.3, normalScale: new THREE.Vector2(1.1, 1.1) }),
      podium: W(TX.rammed, { scale: 3.4, topTex: TX.paving, scaleTop: 3.2, macro: 0.4, dirt: 0.35, streak: 0.18 }),
      brick: W(TX.hollow, { scale: 1.6, topTex: TX.paving, scaleTop: 2.4, macro: 0.3, dirt: 0.2 }),
      stone: W(TX.ashlar, { scale: 3.6, scaleTop: 3.2, topTex: TX.paving, macro: 0.3, dirt: 0.2 }),
      plaster: W(TX.plaster, { scale: 4, macro: 0.16, dirt: 0.15, streak: 0.12 }),
      red: W(TX.wood, { scale: 1.6, color: 0x7d2a1b, macro: 0.2, roughness: 0.75 }),
      dark: W(TX.wood, { scale: 1.6, color: 0x38211a, macro: 0.2, roughness: 0.85 }),
      green: W(TX.wood, { scale: 1.6, color: 0x2f5a48, macro: 0.2 }),
      void: mat({ color: 0x0b0806, roughness: 1, lamps }),
      bronze: W(TX.bronze, { scale: 0.9, metalness: 1, macro: 0.1 }),
      bronzeGold: W(TX.bronze, { scale: 2.2, metalness: 1, macro: 0.1, color: 0xffdf9a, roughness: 0.75 }),
      lintel: mat({ map: lin, roughness: 0.75, lamps }),
      pan: mat(uvm(TX.pan, { normalScale: new THREE.Vector2(1.3, 1.3), lamps })),
      ridge: W(TX.tube, { scale: 1.5, macro: 0.2 }),
      // 实例化瓦垄：v 向按实例长度展开
      tube: mat(uvm(TX.tube, { side: THREE.DoubleSide, lamps }), (sh) => {
        const k = 'uv.x, uv.y*length(instanceMatrix[2].xyz)*0.62+fract(instanceMatrix[3].x*3.7+instanceMatrix[3].z*5.1)';
        sh.vertexShader = inject(sh.vertexShader, { '#include <uv_vertex>': `#include <uv_vertex>\n vec2 tuv=vec2(${k}); vMapUv=tuv; vNormalMapUv=tuv; vRoughnessMapUv=tuv; vAoMapUv=tuv; vMetalnessMapUv=tuv;` });
      }, 'tube'),
      wadang: mat({ color: 0x70716e, roughness: 0.9, bumpMap: wad, bumpScale: 3, map: wad, lamps }),
    };
  };
  return { TX, ...kit(false), inner: kit(true), wad };
}
