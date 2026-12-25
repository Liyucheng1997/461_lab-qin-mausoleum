import * as THREE from 'three';

// GPU 程序化贴图：每种表面写一个 surf()，一次烘出 颜色(a=高度) / 法线 / AO-粗糙-金属
const LIB = /* glsl */`
precision highp float; varying vec2 vUv; uniform float uPx, uStr;
float hh(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 hh2(vec2 p){ return vec2(hh(p),hh(p+41.7)); }
float pn(vec2 p,float per){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 a=mod(i,per),b=mod(i+1.,per);
  return mix(mix(hh(a),hh(vec2(b.x,a.y)),f.x),mix(hh(vec2(a.x,b.y)),hh(b),f.x),f.y); }
float pn2(vec2 p,vec2 per){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 a=mod(i,per),b=mod(i+1.,per);
  return mix(mix(hh(a),hh(vec2(b.x,a.y)),f.x),mix(hh(vec2(a.x,b.y)),hh(b),f.x),f.y); }
float fb(vec2 u,float per,int oct){ float s=0.,a=.5,n=0.; for(int i=0;i<8;i++){ if(i>=oct) break; s+=a*pn(u*per+float(i)*7.3*0.,per); n+=a; a*=.5; per*=2.; } return s/n; }
vec3 vor(vec2 u,float per){ vec2 p=u*per,i=floor(p),f=fract(p); float a=9.,b=9.; vec2 id=vec2(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),c=mod(i+g,per); vec2 o=g+hh2(c)*.8+.1-f; float d=dot(o,o); if(d<a){b=a;a=d;id=c;} else if(d<b)b=d; } return vec3(sqrt(a),sqrt(b),hh(id+3.1)); }
float sat(float x){ return clamp(x,0.,1.); }
vec3 srgb(float r,float g,float b){ return pow(vec3(r,g,b)/255.,vec3(2.2)); }
`;
const SURF = {
  // 夯土墙，4 m 一循环：夯层、夯窝、版缝、穿棍孔
  rammed: [1024, 2.4, `
    float w=(fb(uv,3.,4)-.5)*.011+(fb(uv+.6,14.,3)-.5)*.006; float ly=(uv.y+w)*40.; float id=mod(floor(ly),40.),f=fract(ly); float hr=hh(vec2(id,3.));
    float vis=smoothstep(.3,.62,fb(uv+.27,5.,4)); float edge=mix(1.,smoothstep(0.,.3,f)*smoothstep(1.,.72,f),.25+.75*vis*hr); float n=fb(uv,24.,5), n2=fb(uv+.37,5.,5), g=pn(uv*512.,512.);
    float er=smoothstep(.52,.8,fb(uv+.11,7.,5)); vec3 pe=vor(uv,70.); float ps=.12+.2*hh(vec2(pe.z,4.)); float peb=step(.965,pe.z)*smoothstep(ps,ps*.3,pe.x)*.6;
    float bl=floor(uv.y*3.); float sx=fract(uv.x+hh(vec2(bl,7.))+(n-.5)*.006); float seam=smoothstep(.003,.0,min(sx,1.-sx))*vis*.7;
    vec2 hi=floor(uv*vec2(2.,2.)); vec2 hp=fract(uv*2.)-.5+(hh2(hi+5.)-.5)*.5; float hole=smoothstep(.03,.018,length(hp)+(n-.5)*.012)*step(.8,hh(hi+9.));
    h=.26*edge+.42*n+.12*g*.5+hr*.08-er*.38+peb*.16-seam*.3-hole*1.2;
    c=mix(srgb(166.,137.,98.),srgb(196.,168.,126.),n*.75+hr*.28); c=mix(c,srgb(178.,144.,106.),n2*.6); c*=.90+.1*edge; c*=.86+.28*g; c=mix(c,srgb(152.,122.,84.),er*.45); c=mix(c,srgb(170.,156.,132.),peb*.5);
    c*=1.-seam*.25; c*=1.-hole*.8; r=.96; ao=.82+.18*edge-hole*.6;`],
  // 踩实的黄土地面，5 m
  earth: [1024, 1.7, `
    float n=fb(uv,5.,7),n2=fb(uv+.4,24.,5),g=pn(uv*420.,420.); vec3 v=vor(uv,84.); float ps=.1+.24*hh(vec2(v.z,2.)); float peb=step(.93,v.z)*smoothstep(ps,ps*.5,v.x); vec3 k=vor(uv+n*.06,7.); float cr=smoothstep(.022,.0,k.y-k.x+(n2-.5)*.03)*smoothstep(.52,.72,n)*.7;
    h=.55*n+.35*n2+.12*g+peb*.14-cr*.18; c=mix(srgb(136.,113.,82.),srgb(170.,145.,108.),n*.7+n2*.4); c*=.86+.28*g; c=mix(c,srgb(158.,146.,126.),peb*.5); c*=1.-cr*.25; r=.97; ao=.8+.2*n2;`],
  // 草地俯视（近处另有立体草丛），4 m
  grass: [1024, 3.0, `
    float s=0.,m=0.; vec3 cc=vec3(0.); for(int i=0;i<9;i++){ float a=float(i)*2.4+.3, per=64.; vec2 u=uv*per; vec2 q=u+hh2(vec2(float(i),3.))*per; vec2 ip=floor(q),f=fract(q)-.5; vec2 cl=mod(ip,per); float rr=hh(cl+float(i)*7.); float an=rr*6.283+a; vec2 d=vec2(cos(an),sin(an)); vec2 o=f-(hh2(cl+float(i))-.5)*.3; float al=dot(o,d), ac=abs(dot(o,vec2(-d.y,d.x))); float b=smoothstep(.055,.0,ac)*smoothstep(.5,.3,abs(al)); float hz=(.4+.6*(al+.5))*(.5+.5*rr); if(b*hz>s){ s=b*hz; m=rr; } }
    float n=fb(uv,6.,5), n2=fb(uv+.3,20.,4); h=s*.9+n*.25; vec3 dry=mix(srgb(150.,132.,78.),srgb(178.,160.,102.),m), gr=mix(srgb(66.,84.,34.),srgb(116.,128.,58.),m); c=mix(gr,dry,smoothstep(.42,.66,n*.6+hh(vec2(floor(m*97.),1.))*.42)); c=mix(srgb(92.,76.,50.)*(.6+.6*n2),c,smoothstep(.04,.3,s)); c*=.62+.5*s+.15*n; r=.95; ao=.55+.45*smoothstep(0.,.5,s);`],
  // 岩石 12 m
  rock: [1024, 4.5, `
    float w=fb(uv,3.,4); vec3 a=vor(uv+w*.08,6.),b=vor(uv+w*.05,17.); float n=fb(uv,10.,6); float st=fb(vec2(uv.x,uv.y+w*.2),4.,6); float c1=smoothstep(0.,.09,a.y-a.x),c2=smoothstep(0.,.08,b.y-b.x);
    h=.5*a.z*c1+.25*b.z+.25*c2+.4*n; c=mix(srgb(116.,104.,88.),srgb(168.,154.,132.),n*.6+a.z*.4); c=mix(c,srgb(104.,98.,70.),smoothstep(.55,.75,st)*.5); c*=.6+.4*c1; c*=.8+.2*c2; r=.92; ao=.55+.3*c1+.15*c2;`],
  // 板瓦（仰瓦）底面，u 方向 1 垄，v 方向 6 片
  pan: [512, 2.4, `
    float x=uv.x-.5; float rows=6.; float v=uv.y*rows, f=fract(v), id=floor(v); float n=fb(uv,16.,5); float cv=x*x*2.2; float lap=(1.-f)*.35; float hr=hh(vec2(id,5.));
    h=cv+lap+.1*n; c=mix(srgb(74.,76.,78.),srgb(108.,108.,106.),n*.6+hr*.5); c*=.55+.45*smoothstep(0.,.12,f); c*=.7+1.1*abs(x); float ms=smoothstep(.6,.8,fb(uv+.3,5.,5)); c=mix(c,srgb(92.,94.,66.),ms*.45); r=.88; ao=.5+.5*smoothstep(0.,.15,f)*(.6+abs(x)*.8);`],
  // 筒瓦，沿长 v 一片一循环 ×4
  tube: [512, 1.6, `
    float v=uv.y*4.,f=fract(v),id=floor(v); float n=fb(uv,16.,5),hr=hh(vec2(id,9.)); float j=smoothstep(.0,.05,f); float cd=pn2(uv*vec2(180.,4.),vec2(180.,4.));
    h=.4*j+.25*n+.12*cd+.05*f; c=mix(srgb(82.,84.,86.),srgb(124.,124.,121.),n*.55+hr*.6); c*=.55+.45*j; float ms=smoothstep(.62,.85,fb(uv+.6,6.,5)); c=mix(c,srgb(104.,106.,74.),ms*.4); r=.84; ao=.6+.4*j;`],
  // 条石 4 m：错缝、錾痕
  ashlar: [1024, 3.0, `
    float R=8.; float row=floor(uv.y*R),fy=fract(uv.y*R); float off=mod(row,2.)*.5+hh(vec2(row,2.))*.2; float ux=fract(uv.x+off/4.)*4.; float fx=fract(ux),ix=floor(ux); float id=hh(vec2(ix,row)); float e=min(min(fx,1.-fx)*1.,min(fy,1.-fy)*.5); float n=fb(uv,20.,5); e+= (n-.5)*.012; float m=smoothstep(.006,.022,e);
    float ang=id*3.; float ch=sin((uv.x*cos(ang)+uv.y*sin(ang))*900.+n*9.)*.5+.5; h=m*(.7+.2*id)+.2*n+.06*ch*m; c=mix(srgb(120.,114.,102.),srgb(160.,154.,140.),id*.6+n*.5); c*=.9+.12*ch; c*=.42+.58*m; c=mix(c,c*srgb(210.,190.,150.)*1.5,fb(uv+.2,5.,4)*.35); r=.86; ao=.45+.55*m;`],
  // 方砖墁地 3.2 m，8×8
  paving: [1024, 2.2, `
    vec2 p=uv*8.,i=floor(p),f=fract(p); float id=hh(i); vec2 q=min(f,1.-f); float e=min(q.x,q.y); float n=fb(uv,18.,5); float m=smoothstep(.008,.03,e+(n-.5)*.02);
    vec2 g=fract(f*6.)-.5; float d=abs(abs(g.x)+abs(g.y)-.34); float pt=smoothstep(.1,.04,d)*smoothstep(.06,.1,e)*(1.-smoothstep(.35,.75,fb(uv+.5,7.,4)));
    h=m*(.6+.16*id)+.2*n+pt*.09; c=mix(srgb(112.,108.,100.),srgb(148.,142.,130.),id*.6+n*.5); c*=.45+.55*m; c=mix(c,srgb(168.,142.,104.),(1.-m)*.5+smoothstep(.5,.8,fb(uv+.1,4.,5))*.45); r=.88; ao=.5+.5*m;`],
  // 空心砖（几何纹）踏步、台帮 1.6 m
  hollow: [512, 2.6, `
    vec2 p=uv*vec2(2.,4.),i=floor(p),f=fract(p); vec2 q=min(f*vec2(2.,1.),(1.-f)*vec2(2.,1.)); float e=min(q.x,q.y); float m=smoothstep(.02,.06,e); vec2 g=fract(f*vec2(8.,4.))-.5; float a=max(abs(g.x),abs(g.y)); float rg=smoothstep(.05,.02,abs(a-.4))+smoothstep(.05,.02,abs(a-.24))+smoothstep(.1,.06,a); rg*=smoothstep(.1,.16,e); float n=fb(uv,20.,5);
    h=m*.6+rg*.22+n*.2; c=mix(srgb(104.,102.,98.),srgb(140.,136.,126.),n*.7+hh(i)*.4)*(.5+.5*m)*(.82+.2*rg); r=.88; ao=.55+.45*m;`],
  // 髹漆木构 2 m：木纹、裂隙、漆皮
  wood: [512, 1.6, `
    float g=pn2(uv*vec2(90.,3.),vec2(90.,3.))*.6+pn2(uv*vec2(200.,6.),vec2(200.,6.))*.4; float n=fb(uv,8.,5); float ck=smoothstep(.93,.99,pn2(uv*vec2(40.,2.)+.3,vec2(40.,2.))); h=.5*g+.3*n-ck*.8; c=vec3(.78+.3*n)*(.82+.26*g)*(1.-ck*.5); r=.62+.25*n+.1*g; ao=1.-ck*.5;`],
  // 白垩墙面 4 m
  plaster: [512, 1.5, `
    float n=fb(uv,5.,6),n2=fb(uv+.4,30.,4); vec3 k=vor(uv+n*.05,7.); float cr=smoothstep(.02,.0,k.y-k.x)*smoothstep(.55,.7,fb(uv+.2,3.,3)); h=.4*n+.3*n2-cr*.5; c=mix(srgb(206.,194.,168.),srgb(232.,224.,204.),n*.8+n2*.3); c*=1.-cr*.35; c=mix(c,srgb(186.,160.,118.),smoothstep(.62,.85,n)*.3); r=.94; ao=1.-cr*.4;`],
  // 青铜（地金 + 绿锈）
  bronze: [512, 1.4, `
    float n=fb(uv,7.,6),n2=fb(uv+.3,40.,3),p=smoothstep(.46,.68,n*.75+n2*.3); h=.3*p+.2*n2; c=mix(srgb(140.,98.,52.),srgb(196.,146.,82.),n2); c=mix(c,mix(srgb(46.,92.,78.),srgb(94.,142.,118.),n2),p); r=mix(.38,.82,p); mt=1.-p*.85; ao=1.;`],
  // 云雷纹青铜 1 m
  meander: [512, 2.6, `
    vec2 p=uv*8.,i=floor(p),f=fract(p)-.5; if(mod(i.x+i.y,2.)>.5) f=vec2(-f.y,f.x); float a=max(abs(f.x),abs(f.y)); float ang=atan(f.y,f.x)/6.2832+.5; float sp=fract((a*2.+ang*.25)*3.5); float l=smoothstep(.2,.32,sp)*smoothstep(.95,.8,sp); float bd=smoothstep(.47,.43,a); l*=bd; float n=fb(uv,20.,4);
    float big=smoothstep(.0,.02,abs(fract(uv.y*2.)-.5)-.44); l=max(l,big); h=l*.8+n*.15; c=mix(srgb(38.,66.,56.),srgb(186.,138.,74.),l*.85+n*.15); r=mix(.85,.36,l); mt=mix(.25,1.,l); ao=.5+.5*l;`],
  // 漆棺云气纹 2 m
  lacquer: [1024, 1.2, `
    vec2 q=uv*6.283; float w=0.; vec2 p=uv; float a=fb(uv,4.,3)*6.283*1.5; float s1=sin(6.283*(uv.x*3.+.35*sin(q.y*2.)+.16*sin(q.x*4.+q.y*6.)+a*.12)); float s2=sin(6.283*(uv.y*4.+.3*sin(q.x*3.)+.12*sin(q.y*8.)+a*.1));
    float q0=s1*.6+s2*.55; float l=smoothstep(.10,.04,abs(q0)); float l2=smoothstep(.06,.02,abs(q0-.3))+smoothstep(.05,.02,abs(q0+.55))*.8; float dt=smoothstep(.12,.08,length(fract(uv*12.)-.5))*step(.5,s1*s2); float bd=step(.955,fract(uv.y*2.))+step(fract(uv.y*2.),.045);
    c=srgb(26.,14.,12.); c=mix(c,srgb(168.,36.,22.),l); c=mix(c,srgb(206.,158.,72.),l2); c=mix(c,srgb(206.,158.,72.),dt); c=mix(c,srgb(150.,30.,20.),bd); h=.1*l+.1*l2+.1*dt; r=.24+.1*l; ao=1.;`],
  // 白地彩绘云气纹（铜车篷盖、伞盖）1 m
  cloudp: [512, 1.0, `
    vec2 q=uv*6.283; float a=fb(uv,4.,3)*6.283; float s1=sin(6.283*(uv.x*2.+.3*sin(q.y*2.)+a*.1)),s2=sin(6.283*(uv.y*3.+.3*sin(q.x*2.)+a*.1)); float z=s1*.6+s2*.55; float l=smoothstep(.1,.05,abs(z)),l2=smoothstep(.07,.03,abs(z-.36)); float n=fb(uv,9.,5),w=smoothstep(.52,.72,n);
    vec2 g=abs(fract(uv*4.)-.5); float dm=smoothstep(.05,.02,abs(g.x+g.y-.42)); c=mix(srgb(196.,190.,172.),srgb(168.,176.,166.),n); c=mix(c,srgb(62.,104.,112.),l*.85); c=mix(c,srgb(150.,66.,44.),l2*.8); c=mix(c,srgb(120.,132.,122.),dm*.35); c=mix(c,srgb(96.,120.,100.),w*.7); h=.1*l+.1*l2-w*.2; r=.7+.2*w; ao=1.;`],
  // 封土断面 / 五花土 6 m
  fill: [1024, 2.2, `
    float w=(fb(uv,3.,4)-.5)*.03; float ly=(uv.y+w)*46.; float id=mod(floor(ly),46.),f=fract(ly); float hr=hh(vec2(id,11.)); vec3 v=vor(uv+fb(uv,8.,3)*.02,22.),v2=vor(uv+.2,60.); float n=fb(uv,16.,5),g=pn(uv*500.,500.); float ln=smoothstep(.0,.1,f)*smoothstep(1.,.9,f);
    vec3 a=srgb(186.,150.,102.),b=srgb(150.,108.,66.),d=srgb(126.,72.,44.),e=srgb(208.,186.,146.); c=mix(a,b,hr*.75+.25*n); c=mix(c,v.z>.72?d:(v.z<.2?e:a),.17*smoothstep(.02,.1,v.y-v.x)); c=mix(c,e,step(.93,v2.z)*.6*smoothstep(.3,.2,v2.x)); c*=.84+.2*ln; c*=.8+.25*n+.15*g; h=.3*ln+.35*n+.2*v.z+.1*g; r=.97; ao=.8+.2*ln;`],
};

export async function bakeTextures(renderer, aniso = 8) {
  const T = {}, jobs = [], cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), geo = new THREE.PlaneGeometry(2, 2), sc = new THREE.Scene(), sn = new THREE.Scene();
  const raw = (uniforms, fragmentShader) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms, vertexShader: 'in vec3 position; in vec2 uv; out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader });
  const add = (s, m) => { const q = new THREE.Mesh(geo, m); q.frustumCulled = false; s.add(q); return q; };
  for (const [name, [size, str, body]] of Object.entries(SURF)) jobs.push([name, size, str, add(sc, raw({}, `${LIB.replace('varying vec2 vUv; uniform float uPx, uStr;', 'precision highp int; in vec2 vUv; layout(location=0) out vec4 oA; layout(location=1) out vec4 oR; layout(location=2) out vec4 oH;')}
        void main(){ vec2 uv=vUv; float h=0.,r=.9,ao=1.,mt=0.; vec3 c=vec3(.5); { ${body} } oA=vec4(c,sat(h)); oR=vec4(sat(ao),r,mt,1.); oH=vec4(h,0.,0.,1.); }`))]);
  const U = { t: { value: null }, uPx: { value: 0 }, uStr: { value: 1 } }, nq = add(sn, raw(U, `precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D t; uniform float uPx,uStr; float H(vec2 d){ return texture(t,vUv+d*uPx).r; }
        void main(){ float h=H(vec2(0.)); o=vec4(normalize(vec3((h-H(vec2(1.,0.)))*uStr*4.,(h-H(vec2(0.,1.)))*uStr*4.,1.))*.5+.5,1.); }`));
  const wrap = { depthBuffer: false, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }, mips = { ...wrap, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: aniso };
  const alloc = (n) => { const rt = new THREE.WebGLRenderTarget(n, n, { ...mips, count: 3 }); rt.textures[0].colorSpace = THREE.SRGBColorSpace; const h = rt.textures[2]; h.type = THREE.HalfFloatType; h.format = THREE.RedFormat; h.generateMipmaps = false; h.minFilter = THREE.NearestFilter; return rt; };
  // 先让驱动并行编译全部着色器，再逐个绘制
  const warm = alloc(4), prev = renderer.getRenderTarget(); renderer.setRenderTarget(warm); await renderer.compileAsync(sc, cam); warm.dispose();
  for (const [name, size, str, q] of jobs) {
    for (const j of jobs) j[3].visible = j[3] === q;
    const rt = alloc(size), nt = new THREE.WebGLRenderTarget(size, size, mips); renderer.setRenderTarget(rt); renderer.render(sc, cam);
    U.t.value = rt.textures[2]; U.uPx.value = 1 / size; U.uStr.value = str; renderer.setRenderTarget(nt); renderer.render(sn, cam); q.material.dispose();
    T[name] = { map: rt.textures[0], normalMap: nt.texture, orm: rt.textures[1] };
  }
  nq.material.dispose(); renderer.setRenderTarget(prev);
  return T;
}

export function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
