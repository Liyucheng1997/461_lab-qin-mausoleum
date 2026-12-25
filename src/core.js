import * as THREE from 'three';

// 全场共享的 uniform（所有受雾材质都挂同一份引用）
export const G = {
  uSky: { value: null },
  uFog: { value: new THREE.Vector4(0.00010, 1 / 1100, 0.0005, 1 / 26) },   // 大气密度、标高；近地薄雾密度、标高
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color(1, 1, 1) },
  uTime: { value: 0 },
  uCut: { value: 0 },      // 1 = 地宫剖视
  uPaint: { value: 0 },    // 1 = 陶俑彩绘复原
};

export const NOISE = /* glsl */`
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float vn3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm2(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+vec2(11.7,5.3); a*=.5; } return s; }
`;

// ---------- 大气雾：颜色直接取自天空查找表，地平线与天空无缝 ----------
const C = THREE.ShaderChunk;
C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogV;\n#endif';
C.fog_vertex = '#ifdef USE_FOG\n vFogV = mvPosition.xyz;\n#endif';
export const SKY_GLSL = /* glsl */`
uniform sampler2D uSky;
vec3 skyLUT(vec3 d){ return texture2D(uSky, vec2(atan(d.z,d.x)*0.15915494+0.5, 0.5+0.5*sign(d.y)*sqrt(abs(d.y)))).rgb; }
`;
C.fog_pars_fragment = `#ifdef USE_FOG
 varying vec3 vFogV; uniform vec4 uFog; uniform vec3 uSunDir; uniform vec3 uSunCol;
 ${SKY_GLSL}
 float fogOD(float a, float b, float y0, float dy, float d){ float k=b*dy; float t=abs(k)<1e-4?1.:(1.-exp(-clamp(k,-30.,30.)))/k; return a*exp(-b*max(y0,-40.))*t*d; }
#endif`;
C.fog_fragment = `#ifdef USE_FOG
 { vec3 fv=(vec4(vFogV,0.)*viewMatrix).xyz; float fd=length(fv); vec3 fdir=fv/max(fd,1e-4);
   float od=fogOD(uFog.x,uFog.y,cameraPosition.y,fv.y,fd), om=fogOD(uFog.z,uFog.w,cameraPosition.y,fv.y,max(fd-25.,0.));
   vec3 ext=exp(-od*vec3(.75,1.,1.45)-om);
   vec3 hd=normalize(vec3(fdir.x,max(fdir.y,.015)+.02,fdir.z));
   vec3 ins=skyLUT(hd); float mu=max(dot(fdir,uSunDir),0.);
   ins+=uSunCol*(.035*pow(mu,6.)+.05*pow(mu,40.));
   gl_FragColor.rgb=gl_FragColor.rgb*ext+ins*(1.-ext); }
#endif`;

// 墓室灯火：直接在材质里求和，切换视角时无需重编译全场着色器
export const LAMPS = 14;
export const lampU = { uLP: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -9999, 0, 0)) }, uLC: { value: new THREE.Color(1, 0.55, 0.22) } };
function addLamps(sh) {
  Object.assign(sh.uniforms, lampU);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec4 uLP[${LAMPS}]; uniform vec3 uLC;`)
    .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
    { IncidentLight ll; ll.visible=true; for(int i=0;i<${LAMPS};i++){ vec3 q=(viewMatrix*vec4(uLP[i].xyz,1.)).xyz+vViewPosition; float d2=dot(q,q); ll.direction=q*inversesqrt(d2); float r=clamp(1.-d2/1500.,0.,1.); ll.color=min(uLC*uLP[i].w*r*r/(d2+2.5),uLC*9.);
      RE_Direct(ll,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight); } }`);
}
// 远级联的纹素大得多，法线偏移按级联放大，避免地面条纹
C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.replace('sunShadowMatrix[ cascadeOffset + i ] * shadowWorldPosition', 'sunShadowMatrix[ cascadeOffset + i ] * vec4( shadowWorldPosition.xyz + vSunShadowWorldNormal * sunLightShadow.shadowNormalBias * ( i > 0 ? 5.0 : 0.0 ), 1.0 )');
let serial = 0;
// 统一的材质工厂：hook(sh) 做 GLSL 注入；同一个 key 共用着色器程序
export function mat(o0 = {}, hook = null, key = null, Type = THREE.MeshStandardMaterial) {
  const { lamps = false, ...opts } = o0;
  const m = new Type({ ...(Type === THREE.MeshStandardMaterial ? { roughness: 0.9, metalness: 0 } : {}), ...opts });
  const id = (key || (hook ? 'h' + serial++ : 'base')) + (lamps ? '+lamps' : '');
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, G, m.userData.uniforms || {}); if (hook) hook(sh, m); if (lamps) addLamps(sh); };
  m.customProgramCacheKey = () => id;
  return m;
}
export function inject(src, map) {
  for (const [k, v] of Object.entries(map)) {
    if (!src.includes(k)) throw new Error('shader chunk not found: ' + k);
    src = src.replace(k, v);
  }
  return src;
}

// 世界坐标自动铺贴：侧面沿水平切向 + 高度，顶面用 xz；附带大尺度色差与根部泥渍
export const WORLD_VERT = {
  '#include <common>': '#include <common>\nvarying vec3 vWP; varying vec3 vWN; varying float vRnd;',
  '#include <project_vertex>': `#include <project_vertex>
   { mat4 mm=modelMatrix;
   #ifdef USE_INSTANCING
     mm=modelMatrix*instanceMatrix; vRnd=fract(sin(dot(instanceMatrix[3].xyz,vec3(12.98,78.23,37.71)))*43758.5);
   #else
     vRnd=0.5;
   #endif
     vWP=(mm*vec4(transformed,1.)).xyz; vWN=normalize(mat3(mm)*objectNormal); }`,
};
export function worldMat(tex, o = {}) {
  const { scale = 4, scaleTop = scale, topTex = null, macro = 0.35, dirt = 0, streak = 0, sat = 1, strata = 0, ...rest } = o;
  const m = mat(rest, (sh) => {
    sh.vertexShader = inject(sh.vertexShader, WORLD_VERT);
    sh.fragmentShader = inject(sh.fragmentShader, {
      '#include <common>': `#include <common>
        varying vec3 vWP; varying vec3 vWN; uniform sampler2D tA,tN,tR,tA2,tN2,tR2; uniform vec4 uW; uniform vec2 uW2; ${NOISE}
        vec2 wUv; vec3 wT; vec4 wA; vec3 wNm; vec3 wR; bool wTop;`,
      '#include <map_fragment>': `
        { vec3 N=normalize(vWN); wTop=abs(N.y)>.72; vec3 t=wTop?vec3(1.,0.,0.):(abs(N.z)>=abs(N.x)?vec3(sign(N.z),0.,0.):vec3(0.,0.,-sign(N.x))); wT=t;
          vec2 sv=vec2(dot(vWP,t),vWP.y/max(sqrt(1.-N.y*N.y),.3))/uW.x, tv=vec2(vWP.x,-vWP.z)/uW.y;
          vec2 dx=wTop?dFdx(tv):dFdx(sv), dy=wTop?dFdy(tv):dFdy(sv); wUv=wTop?tv:sv;
          if(wTop&&uW2.y>.5){ wA=textureGrad(tA2,wUv,dx,dy); wNm=textureGrad(tN2,wUv,dx,dy).xyz*2.-1.; wR=textureGrad(tR2,wUv,dx,dy).xyz; }
          else { wA=textureGrad(tA,wUv,dx,dy); wNm=textureGrad(tN,wUv,dx,dy).xyz*2.-1.; wR=textureGrad(tR,wUv,dx,dy).xyz; }
          vec3 c=wA.rgb; float n=fbm2(vWP.xz*.09+vWP.y*.13), n2=vn(vec2(dot(vWP,t)*1.7,vWP.y*.25+n*3.));
          c*=1.+uW.z*(n*2.-1.)*1.1; c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,uW2.x);
          float gd=uW.w*smoothstep(1.6,0.,vWP.y+n*1.4-.5)*(wTop?.3:1.); c=mix(c,c*vec3(.62,.58,.5),gd);
          ${streak ? `c*=1.-${streak.toFixed(2)}*smoothstep(.45,.85,n2)*(wTop?0.:1.);` : ''}
          ${strata ? `{ float y=vWP.y+(fbm2(vec2(dot(vWP,t)*.03,vWP.y*.05))-.5)*3.; float s1=vn(vec2(y*.85,3.)),s2=vn(vec2(y*2.7,9.)); c*=1.+${strata.toFixed(2)}*((s1-.5)*1.1+(s2-.5)*.7); c*=1.-${strata.toFixed(2)}*.55*smoothstep(.09,.0,abs(fract(y*.42)-.5)*.6); }` : ''}
          diffuseColor.rgb*=c; }`,
      '#include <roughnessmap_fragment>': 'float roughnessFactor=roughness*wR.g;',
      '#include <metalnessmap_fragment>': 'float metalnessFactor=metalness*wR.b;',
      '#include <normal_fragment_maps>': `{ vec3 N=normalize(vWN)*faceDirection; vec3 T=normalize(wT-N*dot(wT,N)); vec3 B=wTop?normalize(cross(N,T)):normalize(cross(N,T));
          vec3 nn=normalize(T*wNm.x*normalScale.x+B*wNm.y*normalScale.y+N*wNm.z); normal=normalize((viewMatrix*vec4(nn,0.)).xyz); }`,
      '#include <aomap_fragment>': 'reflectedLight.indirectDiffuse*=wR.r; reflectedLight.indirectSpecular*=wR.r;',
    });
    sh.fragmentShader = sh.fragmentShader.replace('uniform vec3 emissive;', 'uniform vec3 emissive; uniform vec2 normalScale;');
  }, 'world' + (streak || '') + (strata ? 's' + strata : ''));
  const t2 = topTex || tex;
  m.userData.normalScale = { value: m.normalScale };
  m.userData.uniforms = { tA: { value: tex.map }, tN: { value: tex.normalMap }, tR: { value: tex.orm }, tA2: { value: t2.map }, tN2: { value: t2.normalMap }, tR2: { value: t2.orm },
    uW: { value: new THREE.Vector4(scale, scaleTop, macro, dirt) }, uW2: { value: new THREE.Vector2(sat, topTex ? 1 : 0) }, normalScale: { value: m.normalScale } };
  return m;
}
