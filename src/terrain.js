import * as THREE from 'three';
import { fbm, ridged, smoothstep, gridGeo, GB, Batch } from './util.js';
import { OUTER, PIT1_RECT, VOID, ROADS, rectDist } from './layout.js';

const PITX = { x0: PIT1_RECT.x0 - 60, x1: PIT1_RECT.x1 + 60, z0: PIT1_RECT.z0 - 60, z1: PIT1_RECT.z1 + 60 };

// 骊山在南，渭河在北，陵园坐落在山前洪积扇上
export function terrainH(x, z) {
  const flat = smoothstep(80, 700, Math.min(rectDist(x, z, OUTER), rectDist(x, z, PITX)));
  let h = flat * (fbm(x / 900, z / 900, 4) * 10 + fbm(x / 180, z / 180, 3) * 2.5 - 2);
  const zs = z + (fbm(x / 2500, z / 2500, 3) - 0.5) * 1800;
  const tf = smoothstep(900, 3200, zs);
  h += tf * tf * 120 * flat;
  const tm = smoothstep(2300, 6500, zs);
  h += Math.pow(tm, 1.15) * (180 + 700 * ridged(x / 2600, z / 2600, 5)) * (0.75 + 0.5 * fbm(x / 5000 + 3, z / 5000, 2));
  h -= smoothstep(-1800, -5000, z) * 14 * flat;
  const zr = -4300 + 500 * Math.sin(x / 2300) + 260 * Math.sin(x / 900 + 1.3);
  h -= 14 * (1 - smoothstep(120, 330, Math.abs(z - zr)));
  const dp = Math.hypot((x - 420) / 420, (z + 2250) / 170);
  h -= 7 * (1 - smoothstep(0.7, 1.0, dp));
  return h;
}

// 所有地表材质共享的挖洞参数（一号坑常开；地宫剖视时再开第二个）
export const groundShared = {
  uHole1: { value: new THREE.Vector4(PIT1_RECT.x0, PIT1_RECT.z0, PIT1_RECT.x1, PIT1_RECT.z1) },
  uHole2: { value: new THREE.Vector4(VOID.x0, VOID.z0, VOID.x1, VOID.z1) },
  uHole2On: { value: 0 },
  uPark: { value: new THREE.Vector4(OUTER.x0, OUTER.z0, OUTER.x1, OUTER.z1) },
};

// mode 0 = 大地形；1 = 封土 / 坟丘
export function groundMaterial(M, mode = 0, green = 0) {
  const nm = M.tex.grain.normalMap.clone();
  nm.repeat.set(1, 1); nm.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, normalMap: nm, normalScale: new THREE.Vector2(0.28, 0.28) });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, groundShared, { uMode: { value: mode }, uGreen: { value: green } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWN;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWN = normalize(mat3(modelMatrix) * objectNormal);')
      .replace('#include <project_vertex>', `#include <project_vertex>
        #ifdef USE_INSTANCING
          vWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec3 vWN;
        uniform vec4 uHole1; uniform vec4 uHole2; uniform vec4 uPark;
        uniform float uHole2On; uniform float uMode; uniform float uGreen;
        float gh(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
        float gn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y); }
        float gfbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*gn(p); p=p*2.03+vec2(11.7,5.3); a*=.5; } return s; }
        bool inR(vec2 p, vec4 r){ return p.x>r.x && p.x<r.z && p.y>r.y && p.y<r.w; }
        vec3 groundColor(vec3 p, vec3 n){
          float n1=gfbm(p.xz*0.0035), n2=gfbm(p.xz*0.021+31.), n3=gfbm(p.xz*0.19+7.), n4=gn(p.xz*1.7);
          vec3 soil=mix(vec3(0.30,0.225,0.135),vec3(0.43,0.34,0.215),n2);
          vec3 dry=mix(vec3(0.30,0.27,0.13),vec3(0.41,0.36,0.19),n3);
          vec3 green=mix(vec3(0.085,0.13,0.04),vec3(0.19,0.24,0.08),n3);
          float g=smoothstep(0.38,0.62,n1*0.55+n2*0.45+uGreen);
          vec3 c=mix(dry,green,g);
          c=mix(c,soil,smoothstep(0.5,0.72,n3*0.6+n2*0.4)*0.55);
          c*=0.82+0.36*n4;
          c*=0.86+0.28*gn(p.xz*7.3+3.)*gn(p.xz*23.1);
          c=mix(c,soil*0.9,smoothstep(0.62,0.8,gn(p.xz*0.9+41.))*0.35);
          float slope=1.-n.y;
          if(uMode<0.5){
            float inPark=inR(p.xz,uPark)?1.:0.;
            c=mix(c,mix(soil,dry,0.45)*1.05,inPark*0.5);
            float plain=(1.-inPark)*(1.-smoothstep(25.,70.,p.y));
            vec2 q=mat2(0.96,-0.28,0.28,0.96)*p.xz; vec2 cs=vec2(150.,90.);
            vec2 cell=floor(q/cs); float hc=gh(cell), hc2=gh(cell+19.7);
            vec3 fc=hc<0.35?vec3(0.38,0.32,0.14):(hc<0.7?vec3(0.15,0.21,0.06):vec3(0.30,0.23,0.14));
            vec2 e=abs(fract(q/cs)-0.5); float border=smoothstep(0.46,0.5,max(e.x,e.y));
            fc=mix(fc*(0.75+0.5*n3),dry*0.8,border);
            c=mix(c,fc,plain*0.33*step(0.45,hc2));
            float mt=smoothstep(60.,220.,p.y);
            vec3 forest=mix(vec3(0.055,0.09,0.04),vec3(0.12,0.16,0.065),n3);
            vec3 rock=mix(vec3(0.33,0.285,0.225),vec3(0.45,0.40,0.33),n2);
            c=mix(c,forest,mt*0.85);
            c=mix(c,rock,smoothstep(0.28,0.5,slope)*mt+smoothstep(0.22,0.4,slope)*(1.-mt)*0.7);
          } else {
            c=mix(c,soil*1.1,smoothstep(0.1,0.3,slope)*0.45);
          }
          return c;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if(uMode<0.5 && (inR(vWPos.xz,uHole1) || (uHole2On>0.5 && inR(vWPos.xz,uHole2)))) discard;
        diffuseColor.rgb = groundColor(vWPos, normalize(vWN));`);
  };
  return mat;
}

export function buildTerrain(scene, M) {
  const geo = gridGeo(-8000, 8000, 448, -7000, 9000, 448, terrainH, 5);
  const terrain = new THREE.Mesh(geo, groundMaterial(M, 0));
  terrain.receiveShadow = true;
  scene.add(terrain);

  // 远处闭合地平线
  const far = new THREE.Mesh(new THREE.CircleGeometry(60000, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x5b5136, roughness: 1 }));
  far.position.y = -40;
  scene.add(far);

  // 渭河与鱼池
  const river = new THREE.Mesh(new THREE.PlaneGeometry(16000, 2600).rotateX(-Math.PI / 2), M.water);
  river.position.set(0, -19, -4300);
  scene.add(river);
  const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), M.water);
  pond.scale.set(420, 1, 170); pond.position.set(420, -0.9, -2250);
  scene.add(pond);

  // 道路
  const b = new Batch();
  for (const [x0, z0, x1, z1] of ROADS) {
    b.add(M.road, new GB(5).face([[x0, 0.1, z1], [x1, 0.1, z1], [x1, 0.1, z0], [x0, 0.1, z0]]).build());
  }
  b.build(scene, { cast: false });
  return { terrain };
}
