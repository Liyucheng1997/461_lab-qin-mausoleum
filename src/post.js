import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { G } from './core.js';

const V = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const VPOS = 'uniform sampler2D tD; uniform mat4 uPI; uniform float uRev; float rawD(vec2 u){ return texture2D(tD,u).r; } vec3 vp(vec2 u){ float d=rawD(u); vec4 p=uPI*vec4(u*2.-1.,uRev>.5?d:d*2.-1.,1.); return p.xyz/p.w; }';

// 半分辨率环境遮蔽（两档半径：接触 + 体块）→ 深度感知模糊 → 乘回画面；顺带太阳体积光
class AOPass extends Pass {
  constructor(camera, depth, rev) {
    super(); this.camera = camera;
    const rt = () => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, type: THREE.UnsignedByteType });
    this.a = rt(); this.b = rt();
    const U = { tD: { value: depth }, uPI: { value: camera.projectionMatrixInverse }, uRev: { value: rev ? 1 : 0 } };
    this.ao = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, uniforms: { ...U, uP: { value: camera.projectionMatrix }, uR: { value: new THREE.Vector2(0.5, 4) }, uRes: { value: new THREE.Vector2() } }, vertexShader: V, fragmentShader: `
      varying vec2 vUv; uniform mat4 uP; uniform vec2 uR,uRes; ${VPOS}
      float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
      void main(){ vec3 p=vp(vUv); if(-p.z>6000.){ gl_FragColor=vec4(1.); return; }
        vec2 e=1./uRes; vec3 r=vp(vUv+vec2(e.x,0.))-p,l=p-vp(vUv-vec2(e.x,0.)),u=vp(vUv+vec2(0.,e.y))-p,d=p-vp(vUv-vec2(0.,e.y));
        vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(d.z)?u:d)); float ph=ign(gl_FragCoord.xy)*6.2832; float o=0.,w=0.;
        for(int k=0;k<2;k++){ float R=(k==0?uR.x:uR.y)*max(1.,-p.z*(k==0?.010:.022)/ (k==0?uR.x:uR.y)); float sr=min(R*uP[1][1]*.5/-p.z,.22); float s=0.;
          for(int i=0;i<9;i++){ float t=(float(i)+.5)/9.; float a=float(i)*2.39996+ph+float(k)*1.3; vec2 q=vec2(cos(a)*uRes.y/uRes.x,sin(a))*sr*sqrt(t); vec3 v=vp(vUv+q)-p; float dd=dot(v,v); s+=max(0.,dot(v,n)-.012*-p.z*.12-.004*R)/(dd+.0001*R*R)*sqrt(dd+1e-6)*smoothstep(R*R*2.5,0.,dd); }
          o+=s/9.*(k==0?1.:.9); }
        gl_FragColor=vec4(clamp(1.-o*1.25,0.,1.)); }` }));
    this.bl = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, uniforms: { ...U, tA: { value: null }, uDir: { value: new THREE.Vector2() } }, vertexShader: V, fragmentShader: `
      varying vec2 vUv; uniform sampler2D tA; uniform vec2 uDir; ${VPOS}
      void main(){ float z=vp(vUv).z,s=0.,w=0.; for(int i=-3;i<=3;i++){ vec2 u=vUv+uDir*float(i); float zz=vp(u).z; float k=exp(-float(i*i)*.12)*exp(-abs(zz-z)/(abs(z)*.006+.02)); s+=texture2D(tA,u).r*k; w+=k; } gl_FragColor=vec4(s/w); }` }));
    this.mix = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, uniforms: { ...U, tC: { value: null }, tA: { value: null }, uFog: G.uFog, uSun: { value: new THREE.Vector3() }, uSunCol: G.uSunCol, uK: { value: 1 } }, vertexShader: V, fragmentShader: `
      varying vec2 vUv; uniform sampler2D tC,tA; uniform vec4 uFog; uniform vec3 uSun,uSunCol; uniform float uK; ${VPOS}
      void main(){ vec4 c=texture2D(tC,vUv); float z=-vp(vUv).z; float a=mix(1.,texture2D(tA,vUv).r,uK*exp(-z*.0016)); float l=dot(c.rgb,vec3(.3,.6,.1));
        a=mix(a,1.,smoothstep(1.2,5.,l)); c.rgb*=mix(vec3(a),vec3(1.),(1.-a)*vec3(.16,.09,.04)*1.6);
        if(uSun.z>0.){ vec2 d=(uSun.xy-vUv)*.045; vec2 u=vUv; float s=0.,w=1.; float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00583)))); u+=d*j; for(int i=0;i<18;i++){ float dz=-vp(clamp(u,0.,1.)).z; s+=w*step(20000.,dz); w*=.93; u+=d; } vec2 q=(uSun.xy-vUv); c.rgb+=uSunCol*s/10.*.055*uSun.z*exp(-dot(q,q)*2.2); }
        gl_FragColor=c; }` }));
  }
  setSize(w, h) { const W = w >> 1, H = h >> 1; this.a.setSize(W, H); this.b.setSize(W, H); this.ao.material.uniforms.uRes.value.set(W, H); }
  render(r, write, read) {
    const m = this.mix.material.uniforms, s = m.uSun.value, cam = this.camera;
    s.copy(G.uSunDir.value).multiplyScalar(1e5).add(cam.position); const f = s.clone().applyMatrix4(cam.matrixWorldInverse).z < 0; s.project(cam);
    s.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, f ? THREE.MathUtils.clamp(1.6 - Math.max(Math.abs(s.x), Math.abs(s.y)), 0, 1) : 0);
    if (this.noSun) s.z = 0;
    r.setRenderTarget(this.a); this.ao.render(r);
    const b = this.bl.material.uniforms;
    b.tA.value = this.a.texture; b.uDir.value.set(1.2 / this.a.width, 0); r.setRenderTarget(this.b); this.bl.render(r);
    b.tA.value = this.b.texture; b.uDir.value.set(0, 1.2 / this.a.height); r.setRenderTarget(this.a); this.bl.render(r);
    m.tC.value = read.texture; m.tA.value = this.a.texture; r.setRenderTarget(this.renderToScreen ? null : write); this.mix.render(r);
  }
}

// 色调映射 + 调色 + 暗角 + 轻锐化 + 颗粒
class GradePass extends Pass {
  constructor() {
    super();
    this.u = { tC: { value: null }, uE: { value: 1 }, uPx: { value: new THREE.Vector2() }, uT: { value: 0 }, uWarm: { value: 0 }, uFade: { value: 0 } };
    this.q = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, toneMapped: false, uniforms: this.u, vertexShader: V, fragmentShader: `
      varying vec2 vUv; uniform sampler2D tC; uniform float uE,uT,uWarm,uFade; uniform vec2 uPx;
      vec3 aces(vec3 c){ mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); c=a*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(b*c,0.,1.); }
      void main(){ vec3 c=texture2D(tC,vUv).rgb; vec3 n=texture2D(tC,vUv+vec2(uPx.x,0.)).rgb+texture2D(tC,vUv-vec2(uPx.x,0.)).rgb+texture2D(tC,vUv+vec2(0.,uPx.y)).rgb+texture2D(tC,vUv-vec2(0.,uPx.y)).rgb;
        vec3 sh=c-n*.25; c=max(c+clamp(sh*.2,-.16*c,.16*c),0.);
        c*=uE; c=aces(c); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.12); c=mix(c,c*c*(3.-2.*c),.28);
        c+=mix(vec3(-.002,.0,.006),vec3(.014,.005,-.012),smoothstep(.1,.75,l))*(1.+uWarm)*smoothstep(0.,.1,l)*(1.-l);
        vec2 q=vUv-.5; c*=1.-dot(q,q)*.42; c=pow(clamp(c,0.,1.),vec3(1./2.2));
        c+=(fract(sin(dot(gl_FragCoord.xy+uT,vec2(12.9898,78.233)))*43758.5)-.5)*.012; c*=1.-uFade; gl_FragColor=vec4(c,1.); }` }));
  }
  render(r, write, read) { this.u.tC.value = read.texture; r.setRenderTarget(this.renderToScreen ? null : write); this.q.render(r); }
  setSize(w, h) { this.u.uPx.value.set(1 / w, 1 / h); }
}

export function makePost(renderer, scene, camera) {
  const s = renderer.getDrawingBufferSize(new THREE.Vector2()), rev = renderer.capabilities.reversedDepthBuffer === true;
  // 场景先画进带深度纹理的多重采样目标，再进后期链
  const src = new THREE.WebGLRenderTarget(s.x, s.y, { type: THREE.HalfFloatType, samples: 4 });
  src.depthTexture = new THREE.DepthTexture(s.x, s.y, THREE.FloatType);
  const comp = new EffectComposer(renderer, new THREE.WebGLRenderTarget(s.x, s.y, { type: THREE.HalfFloatType, depthBuffer: false }));
  comp.setPixelRatio(1); comp.setSize(s.x, s.y);
  class ScenePass extends Pass {
    constructor() { super(); this.needsSwap = true; this.q = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, blending: THREE.NoBlending, uniforms: { t: { value: src.texture } }, vertexShader: V, fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main(){ vec4 c=texture2D(t,vUv); if(!(c.r+c.g+c.b<1e6)) c=vec4(0.,0.,0.,1.); gl_FragColor=min(max(c,0.),vec4(24.)); }' })); }
    render(r, w) { r.setRenderTarget(src); r.clear(); r.render(scene, camera); r.setRenderTarget(w); this.q.render(r); }
  }
  const ao = new AOPass(camera, src.depthTexture, rev), bloom = new UnrealBloomPass(new THREE.Vector2(s.x, s.y), 0.16, 0.6, 1.6), grade = new GradePass();
  comp.addPass(new ScenePass()); comp.addPass(ao); comp.addPass(bloom); comp.addPass(grade);
  return { comp, ao, bloom, grade, src, setSize() { renderer.getDrawingBufferSize(s); src.setSize(s.x, s.y); comp.setSize(s.x, s.y); } };
}
