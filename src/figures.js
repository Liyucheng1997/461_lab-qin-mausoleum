import * as THREE from 'three';
import { mat, inject, NOISE } from './core.js';

const NECK = 1.43;
// 读取 tools/bake-figures.mjs 烘出的模型包
export async function loadFigures(onProgress) {
  const res = await fetch(import.meta.env.BASE_URL + 'models/figures.bin');
  if (!res.ok) throw new Error('figures.bin ' + res.status);
  const total = +res.headers.get('content-length') || 9e6, rd = res.body.getReader(), ch = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; ch.push(value); got += value.length; onProgress?.(Math.min(1, got / total)); }
  const buf = await new Blob(ch).arrayBuffer(), n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n, out = {};
  for (const h of head) out[h.name] = h.lods.map((L) => {
    const o = base + h.off, p = new Uint16Array(buf, o + L.p, L.n * 4), P = new Float32Array(L.n * 3), b = h.bb;
    for (let i = 0; i < L.n; i++) for (let a = 0; a < 3; a++) P[i * 3 + a] = b[a] + p[i * 4 + a] / 65535 * (b[a + 3] - b[a]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    const q = new THREE.InterleavedBuffer(new Int8Array(buf, o + L.q, L.n * 4), 4); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(q, 3, 0, true));
    g.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(buf, o + L.c, L.n * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(L.w === 2 ? new Uint16Array(buf, o + L.i, L.t) : new Uint32Array(buf, o + L.i, L.t), 1));
    return g;
  });
  return out;
}

const PAL = [[0.085, 0.17, 0.075], [0.4, 0.045, 0.03], [0.06, 0.14, 0.33], [0.22, 0.075, 0.3], [0.46, 0.17, 0.2], [0.5, 0.44, 0.35], [0.1, 0.24, 0.26], [0.3, 0.1, 0.05]];
const pal = PAL.map((c) => `vec3(${c.join(',')})`).join(',');
// kind: 'clay' 陶俑 / 'bronze' 铜车马
export function figureMaterial({ kind = 'clay', lamps = false } = {}) {
  const br = kind === 'bronze';
  return mat({ roughness: 1, metalness: br ? 1 : 0, lamps }, (sh) => {
    sh.vertexShader = inject(sh.vertexShader, {
      '#include <common>': `#include <common>\nattribute vec4 aCol; attribute vec4 aP; varying vec4 vAC; varying vec3 vOP,vON; varying vec2 vPS;`,
      '#include <begin_vertex>': `#include <begin_vertex>
        { vec3 P[8]=vec3[8](${pal}); vec3 c=aCol.rgb; float a=max(0.,min(c.r,c.b)-c.g),b=max(0.,min(c.g,c.b)-c.r); c-=a*vec3(1.,0.,1.)+b*vec3(0.,1.,1.); c+=a*P[int(aP.x+.5)]*1.15+b*P[int(aP.y+.5)]*1.15; vAC=vec4(c,aCol.a); vOP=position; vON=normal; vPS=aP.zw; }`,
    });
    sh.fragmentShader = inject(sh.fragmentShader, {
      '#include <common>': `#include <common>\nvarying vec4 vAC; varying vec3 vOP,vON; varying vec2 vPS; uniform float uPaint; ${NOISE} float fAO,fR,fM;
        float fh(vec3 p){ return vn3(p*70.)*.5+vn3(p*190.)*.35+vn3(p*26.)*.6; }`,
      '#include <map_fragment>': `
        vec3 sp=vOP+vPS.x*17.; float n1=vn3(sp*4.),n2=vn3(sp*13.),n3=vn3(sp*46.); float up=clamp(vON.y,0.,1.); fAO=pow(clamp(vAC.a,0.,1.),1.25); vec3 pc=max(vAC.rgb,0.);
        ${br ? `
        float pt=smoothstep(.42,.66,n1*.55+n2*.45+(1.-fAO)*.35); vec3 c=mix(vec3(.50,.31,.13),vec3(.30,.18,.08),n2); vec3 wp=mix(vec3(.62,.6,.54),pc,.55); float wk=smoothstep(.62,.5,n1*.6+n3*.4)*.55; c=mix(c,mix(vec3(.05,.16,.12),vec3(.17,.34,.26),n3),pt*.8); c=mix(c,wp,wk*.6); fR=mix(.36,.85,max(pt,wk)); fM=1.-max(pt*.85,wk);`
        : `
        float gk=fract(vPS.x*7.31); vec3 clay=mix(vec3(.31,.21,.14),vec3(.25,.195,.15),smoothstep(.55,.95,gk)); clay=mix(clay,vec3(.36,.22,.135),smoothstep(.18,.0,gk)); clay*=.86+.3*fract(vPS.x*3.7);
        clay*=.66+.36*n1+.2*n2+.16*n3; clay*=1.-.13*smoothstep(.66,.9,vn3(sp*150.)); clay=mix(clay,vec3(.13,.115,.105),smoothstep(.62,.82,n1*.7+n2*.35)*.55); clay=mix(clay,vec3(.42,.33,.22),clamp(up*.75+smoothstep(.45,.0,vOP.y)*.55-n2*.35,0.,1.)*.75);
        float cr=smoothstep(.018,.0,abs(n1-.5))*smoothstep(.5,.7,vn3(sp*2.1+9.)); clay*=1.-.55*cr;
        float rs=smoothstep(.63,.76,n1*.55+n2*.3+n3*.2)*.42; clay=mix(clay,mix(pc,vec3(dot(pc,vec3(.33))),.3)*1.05,rs);
        vec3 paint=pc*(.8+.3*n2+.12*n3); paint=mix(paint,clay,smoothstep(.70,.82,n1*.5+n2*.5)*.5); float k=max(uPaint,vPS.y); vec3 c=mix(clay,paint,k); fR=mix(.93,mix(.62,.85,smoothstep(.05,.3,dot(pc,vec3(.33)))),k); fM=0.;`}
        diffuseColor.rgb=c*mix(.72,1.,fAO);`,
      '#include <roughnessmap_fragment>': 'float roughnessFactor=fR;', '#include <metalnessmap_fragment>': 'float metalnessFactor=fM;',
      '#include <normal_fragment_maps>': `{ float d=length(vViewPosition),f=smoothstep(13.,2.5,d); if(f>0.){ float h=(fh(sp)*.0016+smoothstep(.72,.9,vn3(sp*150.))*-.0008)*f; vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition); vec3 R1=cross(sy,normal),R2=cross(normal,sx); float dt=dot(sx,R1); vec3 gd=sign(dt)*(dFdx(h)*R1+dFdy(h)*R2); vec3 nn=abs(dt)*normal-gd; float nl=dot(nn,nn); if(nl>1e-20) normal=nn*inversesqrt(nl); } }`,
      '#include <aomap_fragment>': 'reflectedLight.indirectDiffuse*=fAO; reflectedLight.indirectSpecular*=fAO; reflectedLight.directDiffuse*=mix(.6,1.,fAO); reflectedLight.directSpecular*=fAO;',
    });
  }, 'fig-' + kind);
}

const _a = new THREE.Matrix4(), _b = new THREE.Matrix4(), _q = new THREE.Quaternion(), _u = new THREE.Vector3(0, 1, 0);
// 大批量俑阵：按距离分桶到 4 级 LOD
export class FigureField {
  constructor(models, material, { dist = [4.2, 16, 52], caps = [48, 520, 3000], maxDist = 2600 } = {}) { this.md = models; this.mat = material; this.D = dist; this.caps = caps; this.max = maxDist; this.items = []; }
  add(o) {
    const s = o.s || 1; _a.compose(new THREE.Vector3(o.x, o.y, o.z), _q.setFromAxisAngle(_u, o.ry || 0), new THREE.Vector3(s, s, s));
    const it = { x: o.x, y: o.y + 0.9, z: o.z, body: o.body, head: o.head, m: _a.toArray(), p: [o.robe ?? 0, o.tr ?? 1, o.seed ?? 0.5, o.paint ?? 0] };
    if (o.head) { _b.makeRotationY(o.yaw || 0).setPosition(0, NECK, 0); it.hm = _a.multiply(_b).toArray(); }
    this.items.push(it); return this;
  }
  build(parent, { cast = true } = {}) {
    const cnt = {}; for (const i of this.items) { cnt[i.body] = (cnt[i.body] || 0) + 1; if (i.head) cnt[i.head] = (cnt[i.head] || 0) + 1; }
    this.group = new THREE.Group(); this.bk = {}; this.last = new THREE.Vector3(1e9, 0, 0);
    for (const [k, n] of Object.entries(cnt)) this.bk[k] = this.md[k].map((g0, l) => {
      const cap = Math.min(n, this.caps[l] ?? n), g = new THREE.BufferGeometry(); for (const a in g0.attributes) g.setAttribute(a, g0.attributes[a]); g.setIndex(g0.index);
      const P = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); P.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', P);
      const q = new THREE.InstancedMesh(g, this.mat, cap); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); q.count = 0; q.castShadow = cast && l < 3; q.receiveShadow = true; q.frustumCulled = false; this.group.add(q); return { q, P, cap, n: 0 };
    });
    // 整体包围球做粗剔除
    const bb = new THREE.Box3(); for (const i of this.items) bb.expandByPoint(new THREE.Vector3(i.x, i.y, i.z)); this.sphere = bb.getBoundingSphere(new THREE.Sphere()); this.sphere.radius += 3;
    parent.add(this.group); return this;
  }
  update(cam) {
    const dc = this.sphere.center.distanceTo(cam) - this.sphere.radius; this.group.visible = dc < this.max; if (!this.group.visible) return;
    const st = dc > 80 ? 12 : 0.5; if (cam.distanceTo(this.last) < st) return; this.last.copy(cam);
    for (const k in this.bk) for (const b of this.bk[k]) b.n = 0;
    const D = this.D.map((d) => d * d), put = (k, l, m, p) => { let b = this.bk[k][l]; while (b.n >= b.cap && l < 3) b = this.bk[k][++l]; if (b.n >= b.cap) return; b.q.instanceMatrix.array.set(m, b.n * 16); b.P.array.set(p, b.n * 4); b.n++; };
    for (const i of this.items) { const d = (i.x - cam.x) ** 2 + (i.y - cam.y) ** 2 + (i.z - cam.z) ** 2, l = d < D[0] ? 0 : d < D[1] ? 1 : d < D[2] ? 2 : 3; put(i.body, l, i.m, i.p); if (i.head) put(i.head, l, i.hm, i.p); }
    for (const k in this.bk) for (const { q, P, n } of this.bk[k]) { q.count = n; q.visible = n > 0; if (n) { for (const [a, s] of [[q.instanceMatrix, 16], [P, 4]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * s); a.needsUpdate = true; } } }
  }
}
