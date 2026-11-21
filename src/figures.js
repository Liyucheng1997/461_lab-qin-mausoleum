import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cyl, norm } from './util.js';

const V2 = (x, y) => new THREE.Vector2(x, y);
const merge = (parts) => {
  const g = mergeGeometries(parts.map((p) => { const q = norm(p); q.deleteAttribute('color'); return q; }));
  g.computeBoundingSphere();
  return g;
};

// 陶俑（约 1.85 m，面向 +Z）。armored: 披甲武士；否则为战袍俑
export function warriorGeo(armored) {
  const p = [];
  p.push(new THREE.BoxGeometry(0.42, 0.05, 0.42).translate(0, 0.025, 0));
  for (const s of [-1, 1]) {
    p.push(cyl([s * 0.09, 0.05, 0], [s * 0.095, 0.56, 0], 0.062, 0.085, 6));
    p.push(new THREE.BoxGeometry(0.11, 0.07, 0.27).translate(s * 0.09, 0.085, 0.045));
  }
  const robe = new THREE.LatheGeometry([V2(0.225, 0.5), V2(0.195, 0.64), V2(0.165, 0.96), V2(0.19, 1.18), V2(0.21, 1.36), V2(0.165, 1.45), V2(0.075, 1.5), V2(0.068, 1.57)], 10);
  p.push(robe.scale(1, 1, 0.66));
  if (armored) {
    p.push(new THREE.LatheGeometry([V2(0.19, 0.9), V2(0.205, 0.95), V2(0.222, 1.2), V2(0.232, 1.37), V2(0.19, 1.455)], 10).scale(1, 1, 0.7));
    for (const s of [-1, 1]) p.push(new THREE.BoxGeometry(0.13, 0.17, 0.22).translate(s * 0.27, 1.33, 0));
  } else {
    p.push(new THREE.TorusGeometry(0.17, 0.022, 4, 10).rotateX(Math.PI / 2).scale(1, 1, 0.68).translate(0, 0.97, 0));
  }
  // 左臂下垂，右臂半握持兵器
  p.push(cyl([0.24, 1.38, 0], [0.265, 0.84, 0.03], 0.062, 0.048, 6));
  p.push(new THREE.SphereGeometry(0.05, 6, 4).translate(0.265, 0.8, 0.03));
  p.push(cyl([-0.24, 1.38, 0], [-0.26, 1.05, 0.02], 0.062, 0.055, 6));
  p.push(cyl([-0.26, 1.05, 0.02], [-0.22, 1.03, 0.27], 0.055, 0.045, 6));
  p.push(new THREE.SphereGeometry(0.052, 6, 4).translate(-0.22, 1.03, 0.3));
  // 头、发髻
  p.push(new THREE.SphereGeometry(0.1, 9, 7).scale(0.9, 1.16, 1).translate(0, 1.67, 0.005));
  p.push(new THREE.ConeGeometry(0.022, 0.05, 4).rotateX(Math.PI / 2).translate(0, 1.66, 0.105));
  if (armored) p.push(new THREE.BoxGeometry(0.1, 0.035, 0.17).rotateX(-0.25).translate(0, 1.8, -0.02));
  else p.push(new THREE.CylinderGeometry(0.036, 0.046, 0.1, 6).rotateZ(-0.35).translate(0.05, 1.815, -0.02));
  return merge(p);
}

// 陶马（面向 +Z）
export function horseGeo() {
  const p = [];
  p.push(new THREE.BoxGeometry(0.62, 0.05, 2.0).translate(0, 0.025, 0));
  p.push(new THREE.SphereGeometry(1, 10, 8).scale(0.3, 0.34, 0.86).translate(0, 1.08, 0));
  p.push(cyl([0, 1.2, 0.58], [0, 1.66, 0.98], 0.2, 0.125, 8));
  p.push(cyl([0, 1.7, 0.93], [0, 1.44, 1.32], 0.125, 0.075, 7));
  for (const s of [-1, 1]) {
    p.push(new THREE.ConeGeometry(0.035, 0.12, 4).translate(s * 0.07, 1.82, 0.93));
    for (const z of [-0.55, 0.52]) {
      p.push(cyl([s * 0.17, 1.0, z], [s * 0.17, 0.5, z + 0.03], 0.085, 0.055, 6));
      p.push(cyl([s * 0.17, 0.5, z + 0.03], [s * 0.17, 0.05, z], 0.052, 0.045, 6));
    }
  }
  p.push(cyl([0, 1.2, -0.8], [0, 0.72, -1.0], 0.055, 0.03, 5));
  p.push(new THREE.BoxGeometry(0.05, 0.16, 0.5).rotateX(-0.72).translate(0, 1.6, 0.76));  // 鬃
  return merge(p);
}

// 铜鼎
export function dingGeo() {
  const p = [];
  p.push(new THREE.LatheGeometry([V2(0, 0.55), V2(0.3, 0.57), V2(0.5, 0.72), V2(0.56, 0.95), V2(0.53, 1.15), V2(0.58, 1.18), V2(0.58, 1.22), V2(0.5, 1.22), V2(0.47, 1.0), V2(0, 0.8)], 14));
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + 0.5;
    p.push(cyl([Math.cos(a) * 0.38, 0, Math.sin(a) * 0.38], [Math.cos(a) * 0.36, 0.68, Math.sin(a) * 0.36], 0.06, 0.09, 6));
  }
  for (const s of [-1, 1]) p.push(new THREE.TorusGeometry(0.12, 0.03, 4, 8, Math.PI).translate(s * 0.54, 1.22, 0));
  return merge(p);
}
