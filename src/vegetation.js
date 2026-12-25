import * as THREE from 'three';
import { rng, fbm, noise2 } from './util.js';
import { OUTER, INNER, PIT1_RECT, ROADS, KEEPOUT, TOMBS_AREA, MOUND_AREA, PART_Z, VOID, inRect } from './layout.js';
import { terrainH, GROUND_GLSL, groundUniforms } from './terrain.js';
import { moundTrees } from './mound.js';
import { mat, inject, NOISE, G } from './core.js';

// ---------- 枝叶贴图（下 1/8 条为树皮） ----------
function sprayTex(kind) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true }), r = rng(kind.length * 77 + 5);
  const col = (h, s, l) => `hsl(${h},${s}%,${l}%)`;
  const H = S * 7 / 8;
  g.lineCap = 'round';
  if (kind === 'broad') {
    const twig = (x, y, a, L, d) => {
      const n = 9; let px = x, py = y;
      for (let i = 0; i < n; i++) {
        a += (r() - 0.5) * 0.34; const nx = px + Math.cos(a) * L / n, ny = py + Math.sin(a) * L / n;
        g.strokeStyle = '#4a3b26'; g.lineWidth = 3.2 - d; g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke(); px = nx; py = ny;
        if (d < 2 && i > 1 && r() < (d ? 0.18 : 0.5)) twig(px, py, a + (r() < 0.5 ? 1 : -1) * (0.5 + r() * 0.6), L * 0.5, d + 1);
        for (const s of [-1, 1]) if (r() < 0.86) {
          const b = a + s * (0.6 + r() * 0.8), l = 15 + r() * 15; g.save(); g.translate(px, py); g.rotate(b);
          g.fillStyle = col(62 + r() * 28, 28 + r() * 18, 17 + r() * 19); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.45, -l * 0.36, l, 0); g.quadraticCurveTo(l * 0.45, l * 0.36, 0, 0); g.fill();
          g.strokeStyle = 'rgba(200,205,130,.28)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(0, 0); g.lineTo(l * 0.9, 0); g.stroke(); g.restore();
        }
      }
    };
    for (let k = 0; k < 7; k++) twig(S / 2, H * 0.52, k / 7 * 6.283 + r() * 0.7, S * (0.26 + r() * 0.16), 0);
  } else if (kind === 'pine') {
    for (let k = 0; k < 13; k++) {
      let a = k / 13 * 6.283 + r() * 0.3, px = S / 2, py = H * 0.5; const L = S * (0.26 + r() * 0.14);
      for (let i = 0; i < 9; i++) {
        a += (r() - 0.5) * 0.24; const nx = px + Math.cos(a) * L / 9, ny = py + Math.sin(a) * L / 9;
        g.strokeStyle = '#54402a'; g.lineWidth = 3; g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke(); px = nx; py = ny;
        for (let q = 0; q < 26; q++) { const b = a + (r() - 0.5) * 2.5, l = 22 + r() * 26; g.strokeStyle = col(74 + r() * 30, 20 + r() * 18, 13 + r() * 19); g.lineWidth = 1.5; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * l, py + Math.sin(b) * l); g.stroke(); }
      }
    }
  } else {
    const frond = (x, y, a, L, d) => {
      let px = x, py = y; const n = 8;
      for (let i = 0; i < n; i++) {
        a += (r() - 0.5) * 0.16; const nx = px + Math.cos(a) * L / n, ny = py + Math.sin(a) * L / n;
        g.strokeStyle = col(76 + r() * 30, 20 + r() * 14, 12 + r() * 16 + i * 0.7); g.lineWidth = 7.5 - d * 1.7 - i * 0.3; g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke(); px = nx; py = ny;
        if (d < 2) for (const s of [-1, 1]) frond(px, py, a + s * (0.42 + r() * 0.3), L * (0.42 - i * 0.026), d + 1);
      }
    };
    for (let k = 0; k < 7; k++) frond(S / 2 + (k - 3) * 22, H * 0.96, -Math.PI / 2 + (k - 3) * 0.17 + (r() - 0.5) * 0.1, H * (0.8 - Math.abs(k - 3) * 0.09), 0);
  }
  const im = g.getImageData(0, 0, S, S), d = im.data;
  let R = 0, Gn = 0, B = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { R += d[i]; Gn += d[i + 1]; B += d[i + 2]; n++; }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4;
    if (y >= H) { const k = 0.6 + 0.55 * noise2(x * 0.16, y * 0.03 + 3) - 0.35 * Math.max(0, noise2(x * 0.3, y * 0.06) - 0.55) * 2; d[i] = 112 * k; d[i + 1] = 100 * k; d[i + 2] = 86 * k; d[i + 3] = 255; }
    else if (d[i + 3] < 40) { d[i] = R / n; d[i + 1] = Gn / n; d[i + 2] = B / n; }
  }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), S, S); t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

// ---------- 树体 ----------
class TB {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  tube(pts, seg) {   // pts: [x,y,z,r]
    for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < seg; k++) {
      const v = (q, a) => { const w = a / seg * 6.283; return [[q[0] + Math.cos(w) * q[3], q[1], q[2] + Math.sin(w) * q[3]], [Math.cos(w), 0.1, Math.sin(w)]]; };
      const A = v(pts[i], k), B = v(pts[i], k + 1), C = v(pts[i + 1], k + 1), D = v(pts[i + 1], k), u0 = k / seg, u1 = (k + 1) / seg;
      for (const [q, uu, vv] of [[A, u0, 0.89], [D, u0, 0.99], [B, u1, 0.89], [B, u1, 0.89], [D, u0, 0.99], [C, u1, 0.99]]) { this.p.push(...q[0]); this.n.push(...q[1]); this.u.push(uu, vv); this.c.push(0.8, 0.8, 0.8); }
    }
  }
  card(c, X, Y, w, h, nrm, tint, bend = 0) {   // 中心 c，轴 X/Y，叶面法线取树冠外向
    const P = (a, b) => [c[0] + X[0] * a * w + Y[0] * b * h + nrm[0] * bend * (Math.abs(a) - 0.25), c[1] + X[1] * a * w + Y[1] * b * h + nrm[1] * bend * (Math.abs(a) - 0.25) - Math.abs(a) * 0.12 * w, c[2] + X[2] * a * w + Y[2] * b * h + nrm[2] * bend * (Math.abs(a) - 0.25)];
    const q = [[-0.5, -0.5, 0, 0.87], [0.5, -0.5, 1, 0.87], [0.5, 0.5, 1, 0.005], [-0.5, 0.5, 0, 0.005]];
    for (const i of [0, 1, 2, 0, 2, 3]) { const [a, b, u, v] = q[i]; this.p.push(...P(a, b)); this.n.push(...nrm); this.u.push(u, v); this.c.push(...tint); }
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  }
}
const nz = (v) => { const l = Math.hypot(...v) || 1; return v.map((a) => a / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const HT = { broad: 9.6, pine: 11.5, cypress: 10.6 };

function treeGeo(kind, lod, seed = 1) {
  const r = rng(seed * 31 + kind.length), b = new TB(), seg = lod ? 5 : 9;
  const rnd = (a) => (r() - 0.5) * 2 * a, few = lod ? 0.27 : 1, big = lod ? 1.75 : 1;
  if (kind === 'broad') {
    b.tube([[0, -0.3, 0, 0.46], [0.04, 0.35, 0.02, 0.32], [0.12, 1.6, 0.06, 0.25], [0.1, 2.9, -0.05, 0.22]], seg);
    const cl = [];
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + rnd(0.3), e = i < 5 ? 0.45 + r() * 0.3 : 0.95 + r() * 0.5, L = 2.5 + r() * 1.3, t = [0.1 + Math.cos(a) * Math.cos(e) * L, 3 + Math.sin(e) * L * 1.35, -0.05 + Math.sin(a) * Math.cos(e) * L];
      b.tube([[0.1, 2.5 + i * 0.05, -0.05, 0.17], [t[0] * 0.5, 2.5 + (t[1] - 2.5) * 0.45, t[2] * 0.5, 0.1], [t[0], t[1], t[2], 0.035]], lod ? 3 : 5);
      cl.push(t, [t[0] * 1.15 + rnd(0.9), t[1] + rnd(0.7), t[2] * 1.15 + rnd(0.9)], [t[0] * 0.6 + rnd(0.7), t[1] + 0.8 + rnd(0.5), t[2] * 0.6 + rnd(0.7)]);
    }
    for (const c of cl) for (let k = 0; k < 27 * few; k++) {
      const o = nz([rnd(1), rnd(0.9) + 0.15, rnd(1)]), R = 1.1 * Math.cbrt(r()), p = [c[0] + o[0] * R * 1.15, c[1] + o[1] * R * 0.8, c[2] + o[2] * R * 1.15];
      const n = nz([p[0] * 0.75 + o[0], (p[1] - 4.9) * 0.8 + 1.1 + o[1], p[2] * 0.75 + o[2]]), f = nz([o[0] + rnd(0.7), o[1] + rnd(0.7) + 0.3, o[2] + rnd(0.7)]), X = nz(cross([rnd(0.4), 1, rnd(0.4)], f)), Y = cross(f, X), s = (0.95 + r() * 0.6) * big;
      const dep = Math.min(1, Math.hypot(p[0], (p[1] - 5) * 1.05, p[2]) / 4), k2 = 0.42 + 0.68 * dep * (0.75 + 0.3 * (p[1] - 2.5) / 6) + rnd(0.17);
      b.card(p, X, Y, s, s, nz([n[0] + rnd(0.4), n[1] + rnd(0.4), n[2] + rnd(0.4)]), [k2 * (1 + rnd(0.09)), k2, k2 * 0.92], 0.2);
    }
  } else if (kind === 'pine') {
    const tr = (y) => [0.22 * Math.sin(y * 0.5) * y / 9, 0.16 * Math.cos(y * 0.6 + 1) * y / 9], pts = [];
    for (let y = -0.3; y <= 10.4; y += lod ? 2.6 : 1.3) { const q = tr(y); pts.push([q[0], y, q[1], 0.33 * (1 - y / 12.5) + (y < 0 ? 0.08 : 0)]); }
    b.tube(pts, seg);
    for (let i = 0; i < 10; i++) {
      const y = 2.9 + i * 0.8, lay = 1 - i / 11, nb = i > 8 ? 3 : 5;
      for (let j = 0; j < nb; j++) {
        const a = j / nb * 6.283 + i * 1.1 + rnd(0.3), L = (0.7 + 2.5 * lay ** 0.75) * (0.75 + r() * 0.4), c0 = tr(y), e = [c0[0] + Math.cos(a) * L, y + 0.12 * L + rnd(0.2), c0[1] + Math.sin(a) * L];
        b.tube([[c0[0], y - 0.1, c0[1], 0.07], [e[0], e[1] - 0.08, e[2], 0.025]], 3);
        const m = Math.max(2, Math.round((5 + L * 3.2) * few));
        for (let k = 0; k < m; k++) {
          const t = 0.35 + 0.75 * (k + r()) / m, p = [c0[0] + (e[0] - c0[0]) * t + rnd(0.42), y + (e[1] - y) * t + rnd(0.16) + 0.1, c0[1] + (e[2] - c0[1]) * t + rnd(0.42)];
          const f = nz([rnd(0.55) + Math.cos(a) * 0.2, 1, rnd(0.55) + Math.sin(a) * 0.2]), X = nz(cross([Math.cos(a), 0, Math.sin(a)], f)), Y = cross(f, X), s = (1.05 + r() * 0.5) * big, n = nz([p[0] * 0.35, 1.0, p[2] * 0.35]), k2 = 0.5 + 0.5 * Math.min(1, t) * (0.7 + 0.35 * i / 9) + rnd(0.16);
          b.card(p, X, Y, s, s, nz([n[0] + rnd(0.45), n[1], n[2] + rnd(0.45)]), [k2 * (1 + rnd(0.08)), k2, k2 * 0.95], -0.22);
        }
      }
    }
  } else {
    b.tube([[0, -0.3, 0, 0.3], [0.02, 0.5, 0, 0.22], [0, 4, 0.03, 0.15], [0, 8.6, 0, 0.05]], seg);
    const N = Math.round(330 * few);
    for (let i = 0; i < N; i++) {
      const v = (i + r()) / N, y = 0.75 + v * 8.7, R = 1.32 * Math.pow(Math.sin(Math.min(1, v * 1.12 + 0.1) * Math.PI * 0.94), 0.62) * (1 - v * 0.38) * (0.86 + 0.3 * noise2(i * 0.7, 3)), a = i * 2.39996, q = 0.55 + 0.5 * r();
      const p = [Math.cos(a) * R * q, y, Math.sin(a) * R * q], o = [Math.cos(a), 0, Math.sin(a)], tilt = 0.28 + rnd(0.16), yaw = rnd(0.75);
      const f = nz([Math.cos(a + yaw), 0.15, Math.sin(a + yaw)]), Y = nz([o[0] * tilt, 1, o[2] * tilt]), X = nz(cross(Y, f)), s = (1.0 + r() * 0.35) * (lod ? 1.6 : 1), k2 = 0.36 + 0.72 * q * (0.72 + 0.35 * v) - 0.1 + rnd(0.17);
      b.card(p, X, Y, s, s * 1.45, nz([o[0] + rnd(0.5), 0.42 + rnd(0.3), o[2] + rnd(0.5)]), [k2 * (1 + rnd(0.08)), k2, k2 * 0.95], 0.1);
    }
  }
  return b.geo();
}

// ---------- 远景替身：8 方位 × 2 俯角 图集 ----------
const TILE = 192, EL = [0.12, 0.72];
function bakeImpostor(renderer, geo, tex, H) {
  const mk = () => new THREE.WebGLRenderTarget(TILE * 8, TILE * 2, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 });
  const A = mk(), N = mk(); A.texture.colorSpace = THREE.SRGBColorSpace;
  const sc = new THREE.Scene(), m = new THREE.Mesh(geo); sc.add(m); m.frustumCulled = false;
  const sm = (out) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { t: { value: tex } }, vertexShader: 'attribute vec3 color; varying vec2 u; varying vec3 n,c; void main(){ u=uv; n=normal; c=color; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D t; varying vec2 u; varying vec3 n,c; void main(){ vec4 a=texture2D(t,u); if(a.a<.38) discard; gl_FragColor=${out}; }` });
  const cam = new THREE.OrthographicCamera(-H / 2, H / 2, H / 2, -H / 2, 0.1, 60), prev = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
  for (const [rt, out, bg] of [[A, 'vec4(a.rgb*c,1.)', 0x36401c], [N, 'vec4(normalize(n)*.5+.5,1.)', 0x80ff80]]) {
    m.material = sm(out); renderer.setRenderTarget(rt); renderer.setClearColor(bg, 0); renderer.autoClear = false;
    rt.scissorTest = false; rt.viewport.set(0, 0, rt.width, rt.height); renderer.setRenderTarget(rt); renderer.clear();
    for (let j = 0; j < 2; j++) for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2, e = EL[j]; cam.position.set(Math.cos(a) * Math.cos(e) * 30, H / 2 + Math.sin(e) * 30, Math.sin(a) * Math.cos(e) * 30); cam.lookAt(0, H / 2, 0); cam.updateMatrixWorld();
      rt.viewport.set(i * TILE, j * TILE, TILE, TILE); renderer.setRenderTarget(rt); renderer.render(sc, cam);
    }
    m.material.dispose();
  }
  renderer.autoClear = true; renderer.setClearColor(cc, ca); renderer.setRenderTarget(prev);
  return { map: A.texture, nrm: N.texture };
}
const eye = { value: new THREE.Vector3(0, 1e5, 0) }, D_IMP = 170, D_L0 = 58;
const CUTBOX = `vec4(${VOID.x0}.,${VOID.z0}.,${VOID.x1 + 10}.,${VOID.z1}.)`;
const IMP_V = (shadow) => `
  vec3 ic=instanceMatrix[3].xyz; float is=length(instanceMatrix[0].xyz), iy=atan(-instanceMatrix[0].z,instanceMatrix[0].x);
  vec3 cen=ic+vec3(0.,uH*.5*is,0.); vec3 td=${shadow ? 'normalize(vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z))' : 'normalize(cameraPosition-cen)'};
  float el=asin(clamp(td.y,-1.,1.)); vec3 rt=normalize(vec3(td.z,0.,-td.x)+vec3(1e-5,0.,0.)); vec3 up=cross(td,rt);
  float az=atan(td.z,td.x)+iy; float ti=mod(floor(az/6.2831853*8.+.5),8.); float tj=el>.42?1.:0.;
  vImp=vec2((ti+clamp(uv.x,.004,.996))/8.,(tj+clamp(uv.y,.004,.996))/2.); vYaw=iy;
  float ed=distance(ic,uEye); float hide=(ed<${D_IMP}.||(uCut>.5&&ic.x>0.&&ic.x<210.&&abs(ic.z)<230.))?0.:1.;
  vec3 wp=cen+(rt*(uv.x-.5)+up*(uv.y-.5))*uH*is*hide;`;

function impostorMesh(imp, H, list) {
  const uni = { tImp: { value: imp.map }, tNrm: { value: imp.nrm }, uH: { value: H }, uEye: eye };
  const head = `uniform float uH; uniform vec3 uEye; uniform float uCut; varying vec2 vImp; varying float vYaw;`;
  const m = mat({ roughness: 0.92, side: THREE.DoubleSide, alphaToCoverage: true }, (sh) => {
    sh.vertexShader = inject(sh.vertexShader, { '#include <common>': `#include <common>\n${head}`, '#include <begin_vertex>': `${IMP_V(false)} vec3 transformed=wp;`,
      '#include <project_vertex>': 'vec4 mvPosition=viewMatrix*vec4(transformed,1.); gl_Position=projectionMatrix*mvPosition;', '#include <worldpos_vertex>': 'vec4 worldPosition=vec4(transformed,1.);' });
    sh.fragmentShader = inject(sh.fragmentShader, { '#include <common>': '#include <common>\nuniform sampler2D tImp,tNrm; varying vec2 vImp; varying float vYaw;',
      '#include <map_fragment>': 'vec4 ia=texture2D(tImp,vImp); float af=clamp((ia.a-.36)/max(fwidth(ia.a),.0001)+.5,0.,1.); if(af<.05) discard; diffuseColor=vec4(diffuse*ia.rgb*1.12,af);',
      '#include <normal_fragment_maps>': '{ vec3 n=texture2D(tNrm,vImp).xyz*2.-1.; float c=cos(vYaw),s=sin(vYaw); n=vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z); normal=normalize((viewMatrix*vec4(n,0.)).xyz); }' });
    leafLight(sh);
  }, 'imp');
  m.userData.uniforms = uni;
  const g = new THREE.PlaneGeometry(1, 1), mesh = new THREE.InstancedMesh(g, m, list.length);
  fill(mesh, list, list.length); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
  const dm = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  dm.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, uni, { uCut: G.uCut });
    sh.vertexShader = inject(sh.vertexShader, { '#include <common>': `#include <common>\n${head}`, '#include <begin_vertex>': `${IMP_V(true)} vec3 transformed=wp;`, '#include <project_vertex>': 'vec4 mvPosition=viewMatrix*vec4(transformed,1.); gl_Position=projectionMatrix*mvPosition;' });
    sh.fragmentShader = inject(sh.fragmentShader, { '#include <common>': '#include <common>\nuniform sampler2D tImp; varying vec2 vImp;', '#include <map_fragment>': 'if(texture2D(tImp,vImp).a<.4) discard;' }); };
  mesh.customDepthMaterial = dm;
  return mesh;
}
// 逆光透叶
function leafLight(sh) {
  sh.fragmentShader = inject(sh.fragmentShader, { '#include <lights_fragment_end>': `#include <lights_fragment_end>
    { vec3 sv=normalize((viewMatrix*vec4(uSunDir,0.)).xyz); float bk=pow(max(dot(-normalize(vViewPosition),sv),0.),3.); reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.1,1.15,.5)*uSunCol*(.05+.34*bk)*max(0.,uSunDir.y+.12); }` });
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _u = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();
function put(mesh, i, t) { _m.compose(_p.set(t.x, t.y, t.z), _q.setFromAxisAngle(_u, t.ry), _s.setScalar(t.s)); mesh.setMatrixAt(i, _m); mesh.setColorAt(i, _c.setRGB(t.c[0], t.c[1], t.c[2])); }
function fill(mesh, list, n) { for (let i = 0; i < n; i++) put(mesh, i, list[i]); mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }

export function buildVegetation(renderer, scene) {
  const lists = { pine: [], cypress: [], broad: [] }, r = rng(461);
  const add = (kind, x, y, z, s, side = 0) => { const k = 0.72 + r() * 0.5, w = r(); lists[kind].push({ x, y, z, s, ry: r() * 6.28, side, c: [k * (0.92 + w * 0.34), k * (0.98 + w * 0.05), k * (0.95 - w * 0.2)] }); };
  const push = (kind, x, z, s) => add(kind, x, terrainH(x, z) - 0.15, z, s);
  const onRoad = (x, z, m) => ROADS.some(([x0, z0, x1, z1]) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m);
  const nearWall = (x, z) => {
    for (const R of [OUTER, INNER]) if (!inRect(x, z, R, -11) && inRect(x, z, R, 11)) return true;
    return (Math.abs(z - PART_Z) < 10 && x > INNER.x0 && x < INNER.x1) || (Math.abs(x) < 9 && z < PART_Z && z > INNER.z0);
  };
  const block = (x, z, m = 0) => KEEPOUT.some((k) => inRect(x, z, k, m)) || inRect(x, z, MOUND_AREA, m);
  // 司马道两侧列植
  for (const [x0, z0, x1, z1] of ROADS) {
    const ax = x1 - x0 > z1 - z0, L = ax ? x1 - x0 : z1 - z0;
    for (let d = 8; d < L - 4; d += 11) for (const sd of [-1, 1]) for (const row of [6, 13]) {
      const x = ax ? x0 + d : (sd < 0 ? x0 - row : x1 + row), z = ax ? (sd < 0 ? z0 - row : z1 + row) : z0 + d;
      if (nearWall(x, z) || onRoad(x, z, 2) || block(x, z) || inRect(x, z, PIT1_RECT, 14)) continue;
      push('cypress', x + (r() - 0.5), z + (r() - 0.5), 0.8 + r() * 0.3);
    }
  }
  // 陵园内松柏林
  for (let i = 0; i < 17000; i++) {
    const x = OUTER.x0 + r() * (OUTER.x1 - OUTER.x0), z = OUTER.z0 + r() * (OUTER.z1 - OUTER.z0);
    if (fbm(x / 120 + 3, z / 120, 4) < (inRect(x, z, TOMBS_AREA) ? 0.6 : 0.535) + r() * 0.06) continue;
    if (nearWall(x, z) || onRoad(x, z, 17) || block(x, z, 5)) continue;
    push(r() < 0.5 ? 'pine' : (r() < 0.62 ? 'cypress' : 'broad'), x, z, 0.65 + r() * 0.6);
  }
  // 院落点景
  for (const k of KEEPOUT.slice(0, 5)) for (let i = 0; i < 16; i++) { const e = r() < 0.5, x = e ? (r() < 0.5 ? k.x0 - 3 : k.x1 + 4) : k.x0 + r() * (k.x1 - k.x0), z = e ? k.z0 + r() * (k.z1 - k.z0) : (r() < 0.5 ? k.z0 - 3 : k.z1 + 4); if (!nearWall(x, z) && !onRoad(x, z, 4)) push(r() < 0.5 ? 'pine' : 'broad', x, z, 0.8 + r() * 0.4); }
  // 陵外原野：林块 + 田埂散树
  for (let i = 0; i < 52000; i++) {
    const x = -5200 + r() * 10400, z = -3900 + r() * 6300;
    if (inRect(x, z, OUTER, 20) || inRect(x, z, PIT1_RECT, 46) || onRoad(x, z, 18)) continue;
    const dens = fbm(x / 380 + 11, z / 380, 4);
    if (dens < 0.575 - (z > 1300 ? 0.1 : 0) + r() * 0.05 && r() > 0.012) continue;
    const h = terrainH(x, z); if (h < -1.2) continue;
    add(r() < 0.6 ? 'broad' : (r() < 0.7 ? 'pine' : 'cypress'), x, h - 0.15, z, 0.75 + r() * 0.7);
  }
  // 骊山林海
  for (let i = 0; i < 62000; i++) {
    const x = -6400 + r() * 12800, z = 2000 + r() ** 1.15 * 4600;
    if (fbm(x / 260, z / 260, 3) < 0.4) continue;
    const h = terrainH(x, z), sl = Math.abs(terrainH(x + 12, z) - h) + Math.abs(terrainH(x, z + 12) - h); if (sl > 15) continue;
    add(r() < 0.62 ? 'pine' : 'broad', x, h - 0.5, z, 0.95 + r() * 0.85);
  }
  moundTrees((k, x, y, z, s, side) => add(k, x, y, z, s, side));

  const kinds = [], grp = new THREE.Group(); scene.add(grp);
  for (const k of ['pine', 'cypress', 'broad']) {
    const tex = sprayTex(k), g0 = treeGeo(k, 0), g1 = treeGeo(k, 1), imp = bakeImpostor(renderer, g0, tex, HT[k] * 1.06);
    const m = mat({ map: tex, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, alphaToCoverage: true }, (sh) => {
      sh.vertexShader = inject(sh.vertexShader, { '#include <common>': '#include <common>\nuniform float uTime;', '#include <begin_vertex>': `#include <begin_vertex>
        { float ph=instanceMatrix[3].x*.7+instanceMatrix[3].z*.5; float sw=position.y*position.y*.0011; transformed.x+=sin(uTime*1.1+ph)*sw+sin(uTime*3.1+position.x*2.+ph)*.012*step(uv.y,.88); transformed.z+=cos(uTime*.9+ph)*sw*.7; }` });
      sh.fragmentShader = inject(sh.fragmentShader, { '#include <map_fragment>': 'vec4 sa=texture2D(map,vMapUv); float lod=clamp(sa.a*1.15,0.,1.); float af=clamp((lod-.42)/max(fwidth(lod),.0001)+.5,0.,1.); if(vMapUv.y<.875){ vec3 gn=cross(dFdx(vViewPosition),dFdy(vViewPosition)); af*=smoothstep(.10,.34,abs(dot(normalize(gn+1e-9),normalize(vViewPosition)))); } if(af<.05) discard; diffuseColor=vec4(diffuse*sa.rgb*1.12,af);',
        '#include <normal_fragment_begin>': 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;' });
      leafLight(sh);
    }, 'tree');
    const cap = [900, 5200], near = [g0, g1].map((g, i) => { const q = new THREE.InstancedMesh(g, m, cap[i]); q.count = 0; q.castShadow = q.receiveShadow = true; q.frustumCulled = false; q.customDepthMaterial = new THREE.MeshDepthMaterial({ map: tex, alphaTest: 0.42, side: THREE.DoubleSide }); put(q, 0, { x: 0, y: 0, z: 0, ry: 0, s: 1, c: [1, 1, 1] }); grp.add(q); return q; });
    grp.add(impostorMesh(imp, HT[k] * 1.06, lists[k]));
    kinds.push({ list: lists[k], near, cap });
  }
  let last = new THREE.Vector3(1e9, 0, 0), lastCut = -1;
  const count = Object.values(lists).reduce((a, l) => a + l.length, 0);
  return { group: grp, count,
    update(cam) {
      if (cam.distanceTo(last) < 5 && lastCut === G.uCut.value) return;
      last.copy(cam); lastCut = G.uCut.value; eye.value.copy(cam);
      for (const { list, near, cap } of kinds) {
        const n = [0, 0];
        for (const t of list) {
          const dx = t.x - cam.x, dz = t.z - cam.z; if (dx > D_IMP || dx < -D_IMP || dz > D_IMP || dz < -D_IMP) continue;
          const dy = t.y - cam.y, d = dx * dx + dy * dy + dz * dz; if (d >= D_IMP * D_IMP) continue;
          if (lastCut > 0.5 && t.x > 0 && t.x < 210 && Math.abs(t.z) < 230) continue;
          const l = d < D_L0 * D_L0 ? 0 : 1; if (n[l] < cap[l]) put(near[l], n[l]++, t);
        }
        near.forEach((q, i) => { q.count = n[i]; q.instanceMatrix.needsUpdate = true; q.instanceColor.needsUpdate = true; q.visible = n[i] > 0; });
      }
    } };
}

// ---------- 近景草丛：随相机环绕铺设 ----------
export function buildGrass(scene) {
  const grp = new THREE.Group(), r = rng(9);
  for (const [S, N, hgt, wid, blades] of [[40, 42000, 0.3, 0.014, 7], [150, 48000, 0.42, 0.04, 5]]) {
    const p = [], u = [];
    for (let b = 0; b < blades; b++) {
      const a = r() * 6.28, ox = (r() - 0.5) * 0.22, oz = (r() - 0.5) * 0.22, h = hgt * (0.55 + r() * 0.75), le = h * (0.25 + r() * 0.6), c = Math.cos(a), s = Math.sin(a), w = wid * (0.7 + r() * 0.6);
      const P = (t, k) => [ox + c * le * t * t - s * w * k * (1 - t * 0.9), h * (t - 0.18 * t * t), oz + s * le * t * t + c * w * k * (1 - t * 0.9)];
      const L = [0, 0.45, 1].map((t) => [P(t, -1), P(t, 1), t]);
      const tri = (a1, b1, c1) => { for (const [q, t] of [a1, b1, c1]) { p.push(...q); u.push(b / blades, t); } };
      for (let i = 0; i < 2; i++) { const [A, B, t0] = L[i], [C, D, t1] = L[i + 1]; tri([A, t0], [B, t0], [C, t1]); if (i === 0) tri([B, t0], [D, t1], [C, t1]); }
    }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const o = new Float32Array(N * 4); for (let i = 0; i < N; i++) { o[i * 4] = r() * S; o[i * 4 + 1] = r() * S; o[i * 4 + 2] = r() * 6.28; o[i * 4 + 3] = r(); }
    g.setAttribute('aO', new THREE.InstancedBufferAttribute(o, 4)); g.instanceCount = N;
    const m = mat({ roughness: 1, envMapIntensity: 0.55, side: THREE.DoubleSide }, (sh) => {
      sh.vertexShader = inject(sh.vertexShader, {
        '#include <common>': `#include <common>\nattribute vec4 aO; uniform float uTime,uS; varying vec3 vG; ${NOISE} ${GROUND_GLSL}`,
        '#include <begin_vertex>': `vec2 bs=cameraPosition.xz-uS*.5; vec2 gp=bs+mod(aO.xy-bs,uS); vec3 gw=groundW(gp); float dd=distance(vec3(gp.x,0.,gp.y),cameraPosition);
          float fade=1.-smoothstep(uS*.32,uS*.49,dd); float k=(1.-smoothstep(.3,.62,gw.x+aO.w*.25))*fade*(.6+.7*aO.w);
          vec2 qd=max(abs(gp)-vec2(176.,172.),0.); if(length(qd)<4.) k=0.; for(int i=0;i<3;i++) if((i<2||uCut>.5)&&gp.x>uHoles[i].x-.5&&gp.x<uHoles[i].z+.5&&gp.y>uHoles[i].y-.5&&gp.y<uHoles[i].w+.5) k=0.;
          vec2 hu=(gp-uMR.xy)/uMR.zw; if(hu.x<0.||hu.x>1.||hu.y<0.||hu.y>1.) k=0.; float c=cos(aO.z),s=sin(aO.z); vec3 q=vec3(c*position.x-s*position.z,position.y,s*position.x+c*position.z)*k;
          float wd=(vn(gp*.12+uTime*vec2(.9,.5))-.35)*uv.y*uv.y*.32*k; q.x+=wd; q.z+=wd*.6; vec3 transformed=vec3(gp.x,texture2D(tHgt,hu).r-.02,gp.y)+q;
          vec3 gr=mix(vec3(.085,.105,.018),vec3(.17,.18,.04),aO.w),dr=mix(vec3(.27,.20,.07),vec3(.42,.32,.13),aO.w); vG=mix(gr,dr,clamp(gw.y*.75+(uv.x-.5)*.5+(aO.w-.5)*.3,0.,1.))*(.35+.85*uv.y);`,
      });
      sh.fragmentShader = inject(sh.fragmentShader, { '#include <common>': '#include <common>\nvarying vec3 vG;', '#include <map_fragment>': 'diffuseColor.rgb=vG;', '#include <normal_fragment_begin>': 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;' });
      leafLight(sh);
    }, 'grass');
    m.userData.uniforms = { ...groundUniforms(), uS: { value: S } };
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; grp.add(mesh);
  }
  scene.add(grp);
  return grp;
}
