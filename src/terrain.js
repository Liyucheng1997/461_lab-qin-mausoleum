import * as THREE from 'three';
import { fbm, ridged, smoothstep, clamp } from './util.js';
import { OUTER, INNER, PIT1_RECT, CHPIT_RECT, VOID, ROADS, KEEPOUT, PART_Z, rectDist } from './layout.js';
import { mat, inject, NOISE, G } from './core.js';
import { canvasTex } from './textures.js';

// 骊山在南，渭河在北，陵园坐落在山前洪积扇上
const PITX = { x0: PIT1_RECT.x0 - 60, x1: PIT1_RECT.x1 + 60, z0: PIT1_RECT.z0 - 60, z1: PIT1_RECT.z1 + 60 };
const LINK = { x0: 400, x1: 1600, z0: -30, z1: 30 };
export function terrainH(x, z) {
  const flat = smoothstep(80, 700, Math.min(rectDist(x, z, OUTER), rectDist(x, z, PITX), rectDist(x, z, LINK)));
  let h = flat * (fbm(x / 900, z / 900, 4) * 14 + fbm(x / 180, z / 180, 3) * 2.5 - 3);
  const zs = z + (fbm(x / 2500, z / 2500, 3) - 0.5) * 1900;
  const tf = smoothstep(900, 3000, zs);
  h += tf * tf * 130 * flat;
  const tm = smoothstep(2000, 6000, zs);
  if (tm > 0) {
    // 域扭曲的山脊：主脊 + 支脊 + 冲沟
    const wx = x + (fbm(x / 1400 + 5, z / 1400, 3) - 0.5) * 1500, wz = z + (fbm(x / 1400, z / 1400 + 9, 3) - 0.5) * 1500;
    const r1 = ridged(wx / 3100, wz / 2700, 4), r2 = ridged(wx / 820 + 3, wz / 980, 4), r3 = ridged(x / 210, z / 240, 3);
    h += Math.pow(tm, 1.1) * (150 + 760 * Math.pow(r1, 1.25) + 250 * r2 * (0.35 + r1) + 46 * r3 * r2) * (0.8 + 0.45 * fbm(x / 5000 + 3, z / 5000, 2));
  }
  h -= smoothstep(-1800, -5000, z) * 14 * flat;
  const zr = -4300 + 500 * Math.sin(x / 2300) + 260 * Math.sin(x / 900 + 1.3);
  h -= 14 * (1 - smoothstep(120, 330, Math.abs(z - zr)));
  const dp = Math.hypot((x - 420) / 420, (z + 2250) / 170) + (fbm(x / 160, z / 160, 3) - 0.5) * 0.35;
  h -= 7 * (1 - smoothstep(0.7, 1.0, dp));
  return h;
}

export const holes = { value: [PIT1_RECT, CHPIT_RECT, VOID].map((r) => new THREE.Vector4(r.x0, r.z0, r.x1, r.z1)) };
const parkU = { value: new THREE.Vector4(OUTER.x0, OUTER.z0, OUTER.x1, OUTER.z1) };

// 地表遮罩：R = 踩实裸土，G = 道路，B = 高度（供草丛落地）
const MR = { x0: -640, z0: -1520, x1: 1880, z1: 980 };
let maskTex = null, heightTex = null;
function buildMask() {
  const S = 2048, kx = S / (MR.x1 - MR.x0), kz = S / (MR.z1 - MR.z0);
  maskTex = canvasTex(S, S, (c) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, S, S);
    const R = (x0, z0, x1, z1, col, blur = 3, m = 0) => { c.filter = `blur(${blur}px)`; c.fillStyle = col; c.fillRect((x0 - m - MR.x0) * kx, (z0 - m - MR.z0) * kz, (x1 - x0 + 2 * m) * kx, (z1 - z0 + 2 * m) * kz); };
    c.globalCompositeOperation = 'lighter';
    for (const k of KEEPOUT) R(k.x0, k.z0, k.x1, k.z1, 'rgb(150,0,0)', 7, -3);
    for (const W of [OUTER, INNER]) for (const [a, b, e, f] of [[W.x0, W.z0, W.x1, W.z0], [W.x0, W.z1, W.x1, W.z1], [W.x0, W.z0, W.x0, W.z1], [W.x1, W.z0, W.x1, W.z1]]) R(a, b, e, f, 'rgb(170,0,0)', 5, 8);
    R(INNER.x0, PART_Z, INNER.x1, PART_Z, 'rgb(150,0,0)', 4, 6);
    R(PIT1_RECT.x0, PIT1_RECT.z0, PIT1_RECT.x1, PIT1_RECT.z1, 'rgb(230,0,0)', 8, 12); R(CHPIT_RECT.x0, CHPIT_RECT.z0, CHPIT_RECT.x1, CHPIT_RECT.z1, 'rgb(230,0,0)', 4, 5);
    for (const [gx, gz] of [[0, OUTER.z1], [0, OUTER.z0], [OUTER.x1, 0], [OUTER.x0, 0], [0, INNER.z1], [INNER.x1, 0], [INNER.x0, 0], [385, 0], [-385, 0]]) R(gx - 26, gz - 26, gx + 26, gz + 26, 'rgb(150,0,0)', 9);
    for (const r of ROADS) R(...r, 'rgb(200,255,0)', 1.6, -0.5);
    c.filter = 'none';
  }, false);
  maskTex.flipY = false; maskTex.needsUpdate = true;
  const N = 256, d = new Uint16Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) d[j * N + i] = THREE.DataUtils.toHalfFloat(terrainH(MR.x0 + (i + 0.5) / N * (MR.x1 - MR.x0), MR.z0 + (j + 0.5) / N * (MR.z1 - MR.z0)));
  heightTex = new THREE.DataTexture(d, N, N, THREE.RedFormat, THREE.HalfFloatType);
  heightTex.magFilter = heightTex.minFilter = THREE.LinearFilter; heightTex.needsUpdate = true;
}
export function groundUniforms() {
  if (!maskTex) buildMask();
  return { tMask: { value: maskTex }, tHgt: { value: heightTex }, uMR: { value: new THREE.Vector4(MR.x0, MR.z0, MR.x1 - MR.x0, MR.z1 - MR.z0) }, uHoles: holes, uPark: parkU };
}
export const GROUND_GLSL = /* glsl */`
uniform sampler2D tMask,tHgt; uniform vec4 uMR,uPark; uniform vec4 uHoles[3]; uniform float uCut;
bool inR(vec2 p, vec4 r){ return p.x>r.x && p.x<r.z && p.y>r.y && p.y<r.w; }
vec2 maskAt(vec2 p){ vec2 u=(p+vec2(vn(p*.21),vn(p*.21+7.))*2.6-1.3-uMR.xy)/uMR.zw; if(u.x<0.||u.y<0.||u.x>1.||u.y>1.) return vec2(0.); return texture2D(tMask,u).rg; }
// 返回：x 裸土权重  y 枯黄度  z 道路
vec3 groundW(vec2 p){ vec2 m=maskAt(p); float a=fbm2(p*.018+3.), b=fbm2(p*.11+19.); float bare=smoothstep(.55,.95,a*.45+b*.62)*.62; bare=max(bare,smoothstep(.25,.7,m.r+(b-.5)*.55)); bare=max(bare,smoothstep(.3,.6,m.g)); float dry=smoothstep(.36,.66,fbm2(p*.006+41.)*.6+b*.4); return vec3(bare,dry,m.g); }
`;

// mode 0 = 大地形；1 = 封土 / 坟丘
export function groundMaterial(TX, mode = 0) {
  const m = mat({ roughness: 1 }, (sh) => {
    sh.vertexShader = inject(sh.vertexShader, {
      '#include <common>': '#include <common>\nvarying vec3 vWP; varying vec3 vWN;',
      '#include <project_vertex>': `#include <project_vertex>
        { mat4 mm=modelMatrix;
        #ifdef USE_INSTANCING
          mm=modelMatrix*instanceMatrix;
        #endif
        vWP=(mm*vec4(transformed,1.)).xyz; vWN=normalize(mat3(transpose(inverse(mm)))*objectNormal); }`,
    });
    sh.fragmentShader = inject(sh.fragmentShader, {
      '#include <common>': `#include <common>
        varying vec3 vWP,vWN; uniform sampler2D gA,gN,eA,eN,rA,rN; ${NOISE} ${GROUND_GLSL}
        vec3 gNm; float gAO, gR;
        vec4 tap(sampler2D t, vec2 u, float k){ return mix(texture2D(t,u),texture2D(t,mat2(.8,-.6,.6,.8)*u*.27+.37),k); }`,
      '#include <map_fragment>': `
        vec2 p=vWP.xz; float dist=length(vViewPosition);
        if(${mode === 0 ? 'inR(p,uHoles[0])||inR(p,uHoles[1])||(uCut>.5&&inR(p,uHoles[2]))' : 'false'}) discard;
        vec3 N=normalize(vWN); float slope=1.-N.y; vec3 w=groundW(p); float park=${mode === 0 ? '(inR(p,uPark)?1.:0.)' : '1.'};
        float k=.35+.3*smoothstep(20.,120.,dist); vec4 ga=tap(gA,p*.25,k), ea=tap(eA,p*.2,k); vec3 gn=tap(gN,p*.25,k).xyz*2.-1., en=tap(eN,p*.2,k).xyz*2.-1.;
        float mac=fbm2(p*.0042), mid=fbm2(p*.037+5.);
        vec3 grs=ga.rgb*mix(vec3(1.0,1.1,.72),vec3(1.62,1.36,.95),w.y)*(.72+.56*mid)*(.8+.4*mac);
        vec3 soil=ea.rgb*mix(vec3(1.05,1.,.92),vec3(.86,.8,.72),mid);
        float ruts=0.; if(w.z>.1){ ruts=vn(p*vec2(.35,.35))*.0; soil*=1.06; }
        float b=smoothstep(.2,.8,w.x+(ea.a-ga.a)*.5); vec3 c=mix(grs,soil,b); gNm=mix(gn,en,b); gAO=mix(.62+.5*ga.a,.8+.25*ea.a,b); gR=.96;
        ${mode === 0 ? `
        // 陵外田畴：条田、垄沟
        float plain=(1.-park)*(1.-smoothstep(25.,75.,vWP.y))*(1.-smoothstep(.05,.12,slope)); 
        { vec2 od=max(max(uPark.xy-p,p-uPark.zw),0.),mk=maskAt(p); plain*=smoothstep(28.,60.,length(od))*(1.-smoothstep(.04,.3,max(mk.r,mk.g))); }   // 城墙与道路两侧留出空地
        if(plain>.01){ vec2 q=mat2(.97,-.24,.24,.97)*p; q+=vec2(vn(q*.006),vn(q*.006+9.))*70.; vec2 cs=vec2(168.,92.); vec2 cell=floor(q/cs),fq=fract(q/cs)*cs; float hc=h21(cell),h2=h21(cell+19.7),far=smoothstep(.40,.46,fbm2(p*.0011+2.));
          float bd=min(min(fq.x,cs.x-fq.x),min(fq.y,cs.y-fq.y)); float row=sin((h2>.5?fq.x:fq.y)*2.1)*.5+.5; row=mix(row,.5,smoothstep(120.,420.,dist));
          vec3 crop=hc<.3?vec3(.36,.275,.105):(hc<.62?vec3(.115,.15,.045):(hc<.8?vec3(.2,.2,.07):vec3(.27,.195,.115))); crop*=(.62+.5*row)*(.8+.45*mid)*(.85+.3*ga.a);
          c=mix(c,mix(grs*.8,crop,smoothstep(1.2,2.6,bd)),plain*far*.86); }
        // 山林与岩坡
        float mt=smoothstep(55.,190.,vWP.y); float rk=smoothstep(.24,.44,slope+(mid-.5)*.22)*max(mt,.0)+smoothstep(.2,.36,slope)*(1.-mt)*.8;
        vec4 ra=tap(rA,vec2(p.x+p.y*.6,vWP.y*1.2+p.y*.3)*.06,.5); vec3 rn=tap(rN,vec2(p.x+p.y*.6,vWP.y*1.2+p.y*.3)*.06,.5).xyz*2.-1.;
        vec3 wood=mix(vec3(.034,.058,.02),vec3(.095,.12,.042),fbm2(p*.03))*(.75+.5*fbm2(p*.0032+8.));
        c=mix(c,wood,mt*.9*(1.-b*.3)); c=mix(c,ra.rgb*vec3(.95,.86,.72)*.8,rk); gNm=mix(gNm,rn,rk); gAO=mix(gAO,ra.a*.5+.5,rk);
        // 水边湿土
        c*=mix(.5,1.,smoothstep(-19.5,-15.,vWP.y)+step(-12.,vWP.y)*0.);` : `
        // 封土坡面：冲沟露土
        float gul=smoothstep(.12,.3,slope)*smoothstep(.45,.7,fbm2(p*.07+vWP.y*.05)); c=mix(c,soil*1.05,gul*.75); gNm=mix(gNm,en,gul*.75);`}
        diffuseColor.rgb=c;`,
      '#include <roughnessmap_fragment>': 'float roughnessFactor=gR;',
      '#include <normal_fragment_maps>': `{ vec3 T=normalize(vec3(1.,0.,0.)-N*N.x),B=cross(N,T); float f=mix(1.,.35,smoothstep(60.,500.,dist)); vec3 nn=normalize(T*gNm.x*f-B*gNm.y*f*-1.+N*max(gNm.z,.2)); normal=normalize((viewMatrix*vec4(nn,0.)).xyz); }`,
      '#include <aomap_fragment>': 'reflectedLight.indirectDiffuse*=gAO; reflectedLight.indirectSpecular*=gAO*.4;',
    });
  }, 'ground' + mode);
  m.userData.uniforms = { ...groundUniforms(), gA: { value: TX.grass.map }, gN: { value: TX.grass.normalMap }, eA: { value: TX.earth.map }, eN: { value: TX.earth.normalMap }, rA: { value: TX.rock.map }, rN: { value: TX.rock.normalMap } };
  return m;
}

function gridNU(xs, zs) {
  const nx = xs.length, nz = zs.length, pos = new Float32Array(nx * nz * 3);
  let k = 0;
  for (const x of xs) for (const z of zs) { pos[k++] = x; pos[k++] = terrainH(x, z); pos[k++] = z; }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6); let q = 0;
  for (let i = 0; i < nx - 1; i++) for (let j = 0; j < nz - 1; j++) { const a = i * nz + j, b = a + 1, c = a + nz, d = c + 1; idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = c; idx[q++] = b; idx[q++] = d; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
  return g;
}

export function buildTerrain(scene, M) {
  const xs = [], zs = [];
  for (let x = -9000; x <= 9000; x += Math.abs(x) < 5200 ? 26 : 60) xs.push(x);
  for (let z = -7500; z <= 9500;) { zs.push(z); z += z < -4900 ? 120 : z < -3700 ? 34 : z < 1300 ? 45 : z < 6600 ? 21 : 60; }
  const terrain = new THREE.Mesh(gridNU(xs, zs), groundMaterial(M.TX, 0));
  terrain.receiveShadow = true; terrain.castShadow = false;
  scene.add(terrain);

  const far = new THREE.Mesh(new THREE.RingGeometry(6500, 90000, 64, 1).rotateX(-Math.PI / 2), mat({ color: 0x5d5a38, roughness: 1 }));
  far.position.y = -22; scene.add(far);

  // 渭河与鱼池
  const wm = mat({ color: 0x26382c, roughness: 0.16, metalness: 0, envMapIntensity: 0.5 }, (sh) => {
    sh.vertexShader = inject(sh.vertexShader, { '#include <common>': '#include <common>\nvarying vec3 vWP;', '#include <project_vertex>': '#include <project_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz;' });
    sh.fragmentShader = inject(sh.fragmentShader, {
      '#include <common>': `#include <common>\nvarying vec3 vWP; uniform float uTime; ${NOISE}
        float wv(vec2 p){ return vn(p*.09+vec2(uTime*.12,0.))*1.6+vn(p*.31-vec2(uTime*.2,uTime*.1))*.6+vn(p*1.1+uTime*.4)*.16; }`,
      '#include <normal_fragment_maps>': '{ float e=.6,d=length(vViewPosition); float a=wv(vWP.xz); vec3 n=normalize(vec3(a-wv(vWP.xz+vec2(e,0.)),e*mix(5.,40.,smoothstep(200.,3000.,d)),a-wv(vWP.xz+vec2(0.,e)))); normal=normalize((viewMatrix*vec4(n,0.)).xyz); }',
    });
  }, 'water');
  const river = new THREE.Mesh(new THREE.PlaneGeometry(18000, 2600).rotateX(-Math.PI / 2), wm); river.position.set(0, -18.6, -4300);
  const pond = new THREE.Mesh(new THREE.PlaneGeometry(1100, 480).rotateX(-Math.PI / 2), wm); pond.position.set(420, -1.6, -2250);
  scene.add(river, pond);
  return { terrain, clamp, G };
}
