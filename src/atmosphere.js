import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { G, NOISE, SKY_GLSL } from './core.js';

// 单次散射 + 近似多次散射，结果写入 (方位, ±√仰角) 查找表
const LUT = /* glsl */`
varying vec2 vUv; uniform vec3 uSunDir;
const float RE=6371e3, RA=6471e3; const vec3 BR=vec3(5.8e-6,13.5e-6,33.1e-6), OZ=vec3(.65e-6,1.88e-6,.085e-6); const float BM=6.5e-6;
vec2 sph(vec3 o,vec3 d,float r){ float b=dot(o,d),c=dot(o,o)-r*r,h=b*b-c; if(h<0.) return vec2(1e9,-1e9); h=sqrt(h); return vec2(-b-h,-b+h); }
void main(){
  float az=(vUv.x-.5)*6.2831853, v=vUv.y*2.-1.; float y=sign(v)*v*v; float el=asin(clamp(y,-1.,1.));
  bool below=y<0.; vec3 d=vec3(cos(az)*cos(el),abs(y)*(below?.25:1.)+.004,sin(az)*cos(el)); d=normalize(d);
  vec3 o=vec3(0.,RE+400.,0.); float tm=sph(o,d,RA).y; float ds; vec3 sR=vec3(0.),sM=vec3(0.),ms=vec3(0.); vec3 od=vec3(0.); float pt=0.;
  float mu=dot(d,uSunDir), pr=.0596831*(1.+mu*mu), g=.78, pm=.1193662*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
  for(int i=0;i<28;i++){ float t=tm*pow((float(i)+1.)/28.,2.2); ds=t-pt; vec3 p=o+d*(t-.5*ds); pt=t;
    float h=length(p)-RE; vec3 r=vec3(exp(-h/8000.),exp(-h/1200.),max(0.,1.-abs(h-25000.)/15000.))*ds; od+=r;
    float ts=sph(p,uSunDir,RA).y; vec3 ol=vec3(0.); float hs=0.; vec2 gr=sph(p,uSunDir,RE-2000.);
    for(int j=0;j<8;j++){ float a=(float(j)+.5)/8.; vec3 q=p+uSunDir*ts*a; float hh=max(length(q)-RE,0.); ol+=vec3(exp(-hh/8000.),exp(-hh/1200.),max(0.,1.-abs(hh-25000.)/15000.))*ts/8.; }
    float vis=gr.x>0.&&gr.y>gr.x&&gr.x<1e8?0.:1.;
    vec3 a1=exp(-(BR*(od.x+ol.x)+BM*1.1*(od.y+ol.y)+OZ*(od.z+ol.z)));
    sR+=a1*r.x*vis; sM+=a1*r.y*vis; ms+=exp(-(BR*od.x+BM*od.y))*r.x*smoothstep(-.12,.35,uSunDir.y); }
  vec3 c=16.*(sR*BR*pr+sM*BM*pm)+ms*BR*vec3(.62,.6,.56);
  c+=vec3(.0012,.0018,.0035);
  if(below){ float k=smoothstep(0.,.35,-y); c=mix(c,vec3(.20,.165,.11)*(.05+.75*max(uSunDir.y,0.)),k); }
  gl_FragColor=vec4(c,1.);
}`;
const FSV = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

const DOME_F = /* glsl */`
varying vec3 vD; uniform vec3 uSunDir, uSunCol; uniform float uTime; uniform float uEnv; ${SKY_GLSL} ${NOISE}
float cl(vec2 p){ float n=fbm2(p); return n; }
void main(){
  vec3 d=normalize(vD); vec3 c=skyLUT(vec3(d.x,max(d.y,uEnv>.5?-1.:.0),d.z));
  float mu=dot(d,uSunDir);
  c+=uSunCol*(.035*pow(max(mu,0.),6.)+.05*pow(max(mu,0.),40.))*(uEnv>.5?0.:smoothstep(-.1,.1,d.y+.1));
  if(uEnv<.5){
    float night=smoothstep(.02,-.12,uSunDir.y);
    c+=uSunCol*60.*smoothstep(.99994,.99998,mu)*smoothstep(-.01,.01,d.y);
    if(d.y>0.){
      vec2 p=d.xz/(d.y+.12);
      // 高空卷云
      float ci=fbm2(p*vec2(.55,1.9)+vec2(uTime*.002,3.)+fbm2(p*.8)*1.3); ci=smoothstep(.5,.95,ci)*.5;
      c=mix(c,c*.6+uSunCol*.13+vec3(.03),ci*smoothstep(.02,.22,d.y));
      // 积云层
      vec2 q=p*1.05+vec2(uTime*.004,0.); float w=cl(q*.45+9.); float n=cl(q+vec2(.0,w)); float cov=smoothstep(.455,.68,n*.72+w*.36);
      if(cov>0.){ vec2 s=normalize(uSunDir.xz+1e-4)*.09; float o=cl(q+vec2(0.,w)+s)*.6+cl(q+vec2(0.,w)+s*2.4)*.4; float lit=exp(-max(0.,o-.42)*5.5);
        vec3 amb=skyLUT(vec3(d.x,.6,d.z))*1.4+skyLUT(normalize(vec3(d.x,.08,d.z)))*.35; vec3 cc=amb+uSunCol*(.17*lit+.25*pow(max(mu,0.),9.)*(1.-cov*.7));
        c=mix(c,cc,cov*.88*smoothstep(.015,.16,d.y)); }
    }
  }
  if(uEnv>.5) c=mix(vec3(dot(c,vec3(.25,.6,.15))),c,.52)*vec3(1.05,1.,.93);   // 环境光略去蓝，阴影不发青
  gl_FragColor=vec4(c,1.);
}`;

export function makeAtmosphere(renderer, scene) {
  const rt = new THREE.WebGLRenderTarget(512, 256, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping });
  const q = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { uSunDir: G.uSunDir }, vertexShader: FSV, fragmentShader: LUT, depthTest: false }));
  G.uSky.value = rt.texture;
  const mk = (env) => new THREE.Mesh(new THREE.IcosahedronGeometry(1, 5), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthTest: !!env, depthWrite: false, fog: false, uniforms: { ...G, uEnv: { value: env } },
    vertexShader: env ? 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position*50.,1.); }'
      : 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position*50.,1.); gl_Position=p; }', fragmentShader: DOME_F }));
  const dome = mk(0); dome.frustumCulled = false; dome.renderOrder = -1000; scene.add(dome);
  const envScene = new THREE.Scene(); envScene.add(mk(1));
  const pm = new THREE.PMREMGenerator(renderer); let envRT = null;
  const T = new THREE.Vector3();
  return {
    dome,
    // el: 弧度。返回太阳透过大气后的颜色
    sunColor(el) {
      const deg = Math.max(THREE.MathUtils.radToDeg(el), -1.5), m = 1 / (Math.sin(Math.max(el, -0.02)) + 0.15 * Math.pow(deg + 3.885, -1.253));
      const f = (br, oz) => Math.exp(-(br * 8000 + 7.1e-6 * 1200 + oz * 15000) * m);
      T.set(f(5.8e-6, 0.65e-6), f(13.5e-6, 1.88e-6), f(33.1e-6, 0.085e-6));
      return T.multiplyScalar(THREE.MathUtils.smoothstep(deg, -1.2, 1.2));
    },
    update() {
      const t = renderer.getRenderTarget();
      renderer.setRenderTarget(rt); q.render(renderer); renderer.setRenderTarget(t);
      envRT?.dispose(); envRT = pm.fromScene(envScene, 0.01, 1, 200);
      return envRT.texture;
    },
  };
}
