import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { makeMaterials } from './materials.js';
import { buildTerrain, terrainH, groundShared } from './terrain.js';
import { buildMound } from './mound.js';
import { buildPark } from './architecture.js';
import { buildVegetation, pineGeo, cypressGeo, broadGeo, treeMaterial } from './vegetation.js';
import { buildPit1 } from './pits.js';
import { buildTomb } from './tomb.js';
import { clamp, smoothstep } from './util.js';
import { PIT1 } from './layout.js';

const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: false, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.7;
app.appendChild(renderer.domElement);
const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(innerWidth, innerHeight);
Object.assign(labelRenderer.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
app.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 1.5, 70000);
camera.position.set(1150, 620, 1450);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.06;
controls.minDistance = 6; controls.maxDistance = 7000;
controls.maxPolarAngle = Math.PI * 0.495;
controls.autoRotateSpeed = 0.35;
controls.target.set(0, 0, -200);

// ---------- 天空、日光 ----------
const sky = new Sky();
sky.scale.setScalar(50000);
scene.add(sky);
const su = sky.material.uniforms;
su.turbidity.value = 5.5; su.rayleigh.value = 1.5; su.mieCoefficient.value = 0.006; su.mieDirectionalG.value = 0.82;
const skyScene = new THREE.Scene();
const sky2 = new Sky(); sky2.scale.setScalar(1000); sky2.material = sky.material; skyScene.add(sky2);
const pmrem = new THREE.PMREMGenerator(renderer);
let envRT = null;
const envMats = [];

const sun = new THREE.DirectionalLight(0xffffff, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.00025;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xbfd4ee, 0x6a5a40, 0.35);
scene.add(hemi);
scene.fog = new THREE.FogExp2(0xb9c2c6, 0.00011);
scene.environmentIntensity = 0.07;

const sunDir = new THREE.Vector3();
let envDirty = true;
function setTime(t) {
  const a = (t - 6) / 12 * Math.PI;
  const el = THREE.MathUtils.degToRad(Math.max(Math.sin(a) * 56, -3));
  sunDir.set(Math.cos(el) * Math.cos(a), Math.sin(el), Math.cos(el) * Math.sin(a)).normalize();
  su.sunPosition.value.copy(sunDir);
  const deg = THREE.MathUtils.radToDeg(el), k = smoothstep(-2, 9, deg), w = smoothstep(4, 34, deg);
  sun.color.setRGB(1, 0.62 + 0.34 * w, 0.36 + 0.56 * w);
  sun.intensity = 4.6 * k;
  hemi.intensity = 0.1 + 0.5 * k;
  scene.environmentIntensity = 0.03 + 0.05 * k;
  scene.fog.color.setRGB(0.78 - 0.1 * w, 0.56 + 0.18 * w, 0.42 + 0.38 * w).multiplyScalar(0.25 + 0.6 * k);
  envDirty = true;
  const hh = Math.floor(t), mm = Math.round((t - hh) * 60);
  document.getElementById('timeOut').textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
function updateEnv() {
  if (envRT) envRT.dispose();
  envRT = pmrem.fromScene(skyScene, 0, 1, 2000);
  scene.environment = envRT.texture;
  for (const m of envMats) { m.envMap = envRT.texture; m.needsUpdate = true; }
  envDirty = false;
}
function updateShadow() {
  const d = camera.position.distanceTo(controls.target);
  const ext = clamp(Math.pow(1.4, Math.round(Math.log(d * 0.75) / Math.log(1.4))), 60, 1500);
  const c = sun.shadow.camera;
  if (c.right !== ext) { c.left = -ext; c.right = ext; c.top = ext; c.bottom = -ext; c.near = 200; c.far = 9000; c.updateProjectionMatrix(); sun.shadow.normalBias = ext / 4096 * 3; }
  sun.target.position.copy(controls.target);
  sun.position.copy(controls.target).addScaledVector(sunDir, 4500);
}

// ---------- 后期 ----------
const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.06, 0.35, 4.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- 标注 ----------
const labelGroups = { site: new THREE.Group(), tomb: new THREE.Group() };
scene.add(labelGroups.site, labelGroups.tomb);
function label(text, x, y, z, grp = 'site', big = false) {
  const el = document.createElement('div');
  el.className = 'lbl' + (big ? ' big' : ''); el.textContent = text;
  const o = new CSS2DObject(el); o.position.set(x, y, z); o.center.set(0.5, 1);
  labelGroups[grp].add(o);
}

// ---------- 视角 ----------
const VIEWS = [
  { id: 'all', name: '陵园全景', pos: [1150, 620, 1450], tgt: [0, 0, -200], title: '陵园全景', sub: '内外两重城垣 · 坐西向东',
    text: ['秦始皇陵位于陕西临潼骊山北麓，南依骊山，北临渭水。自秦王政即位（前 246 年）起修建，至秦二世二年（前 208 年）草草收工，前后 39 年，役使刑徒最多时达七十余万人。',
      '陵园仿都城规制，筑内、外两重南北向长方形城垣，封土居于内城南半部，寝殿、便殿在其北，园寺吏舍在西侧两城之间。'],
    data: [['外城', '2188 × 976 m'], ['内城', '1355 × 580 m'], ['陵区范围', '约 56 km²'], ['修建时间', '前 246 – 前 208']] },
  { id: 'mound', name: '封土', pos: [430, 150, 480], tgt: [0, 22, 0], title: '封土', sub: '覆斗形 · “树草木以象山”',
    text: ['封土为夯筑而成的覆斗形土丘，四面呈缓台状内收，顶部为平台。《史记》载“树草木以象山”，封土上遍植松柏，望之如山。',
      '《汉书》称其“高五十余丈”（约 115 m），今存高度约 51 m，底边约 345 × 350 m。'],
    data: [['现存高度', '约 51 m'], ['底边', '345 × 350 m'], ['文献记载', '五十余丈']] },
  { id: 'gate', name: '东门阙', pos: [640, 38, 110], tgt: [385, 10, 0], title: '东门与三出阙', sub: '天子之制',
    text: ['内、外城东门之间的司马道两侧，考古发现了成对的三出阙基址：主阙之外附两重子阙，逐级跌落，是迄今所见最早的三出阙，为帝王专用的最高等级。',
      '城垣以黄土分层夯筑，墙基宽约 8 m，墙顶覆瓦。'],
    data: [['城墙基宽', '约 8 m'], ['阙的形制', '三出阙'], ['陵园朝向', '坐西向东']] },
  { id: 'hall', name: '寝殿', pos: [40, 34, -128], tgt: [-55, 9, -230], title: '寝殿与便殿', sub: '“陵侧出寝”之始',
    text: ['封土北侧约 50 m 处发现一座近方形的大型夯土台基，四周有回廊，是供奉墓主灵魂起居的寝殿。秦始皇陵首开在陵侧建寝的制度。',
      '其北为成组的便殿建筑，西侧内外城之间为管理陵园的园寺吏舍和供奉饮食的食官遗址。'],
    data: [['寝殿台基', '62 × 57 m'], ['位置', '封土北约 53 m']] },
  { id: 'tomb', name: '地宫剖视', cut: true, pos: [340, 100, 170], tgt: [0, -4, 0], title: '地宫剖视', sub: '沿南北轴线剖开 · 向西看',
    text: ['2002–2003 年的地球物理勘探表明：封土之下有一圈高出秦代地面约 30 m 的台阶式墙状夯土台，环抱着墓圹；墓圹上口东西约 170 m、南北约 145 m，呈台阶状向下内收。',
      '墓室位于地表下约 30 m，四周有石质宫墙，未见坍塌和进水；封土中心存在强烈的汞异常。'],
    data: [['墓圹上口', '170 × 145 m'], ['墓室', '约 80 × 50 × 15 m'], ['埋深', '约 30 m'], ['夯土台高', '约 30 m']],
    note: '秦始皇陵地宫从未发掘。剖面依据物探成果绘制，墓室内部为据文献所做的推测性复原。' },
  { id: 'chamber', name: '墓室', cut: true, pos: [66, -17, 17], tgt: [-10, -27, 0], title: '墓室', sub: '上具天文，下具地理',
    text: ['《史记·秦始皇本纪》：“穿三泉，下铜而致椁，宫观百官奇器珍怪徙臧满之。令匠作机弩矢，有所穿近者辄射之。以水银为百川江河大海，机相灌输，上具天文，下具地理。以人鱼膏为烛，度不灭者久之。”',
      '模型据此复原：室顶绘日月星宿，地面雕山川地势，水银汇成江、河，东流入海。'],
    data: [['水银', '江、河、大海'], ['室顶', '日月二十八宿'], ['照明', '人鱼膏长明灯']],
    note: '墓室内景为推测性复原，无考古实物依据。' },
  { id: 'pit', name: '兵马俑一号坑', pos: [1772, 30, -18], tgt: [1690, -5, -80], title: '兵马俑一号坑', sub: '陵东 1.5 km · 1974 年发现',
    text: ['一号坑为战车与步兵混编的长方形军阵，面东而立。十道夯土隔梁把坑内分成九条过洞和南北两条边廊，原有棚木、席和封土覆盖。',
      '东端三列横队为前锋，其后是三十八路纵队的主体，南、北、西三面各有一列面向外的卫队。模型按揭去棚顶后的完整军阵表现。'],
    data: [['坑体', '230 × 62 m'], ['深度', '约 5 m'], ['陶俑陶马', '约 6000 件'], ['模型中的俑', '—']] },
];
let cutaway = false, fly = null, parts = null;
function setCutaway(on) {
  if (cutaway === on || !parts) return;
  cutaway = on;
  parts.mound.east.visible = !on;
  parts.tomb.group.visible = on;
  groundShared.uHole2On.value = on ? 1 : 0;
  labelGroups.tomb.visible = on && document.getElementById('labels').checked;
  controls.maxPolarAngle = Math.PI * (on ? 0.56 : 0.495);
}
function showInfo(v) {
  document.getElementById('info').innerHTML = `<h2>${v.title}</h2><div class="sub">${v.sub}</div>` +
    v.text.map((t) => `<p>${t}</p>`).join('') +
    `<dl>${v.data.map(([k, val]) => `<dt>${k}</dt><dd>${val}</dd>`).join('')}</dl>` +
    (v.note ? `<div class="note">${v.note}</div>` : '');
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.id === v.id));
}
function goto(v, instant = false) {
  showInfo(v);
  setCutaway(!!v.cut);
  const to = { p: new THREE.Vector3(...v.pos), t: new THREE.Vector3(...v.tgt) };
  if (instant) { camera.position.copy(to.p); controls.target.copy(to.t); return; }
  fly = { k: 0, dur: 2.4, p0: camera.position.clone(), t0: controls.target.clone(), p: to.p, tg: to.t };
}
const nav = document.getElementById('nav');
for (const v of VIEWS) {
  const b = document.createElement('button');
  b.textContent = v.name; b.dataset.id = v.id; b.onclick = () => goto(v);
  nav.appendChild(b);
}

// ---------- 构建场景 ----------
function build() {
  const M = makeMaterials();
  const geos = { pine: pineGeo(), cypress: cypressGeo(), broad: broadGeo() };
  const treeMat = treeMaterial();
  buildTerrain(scene, M);
  const mound = buildMound(scene, M, geos, treeMat);
  buildPark(scene, M);
  buildVegetation(scene, geos, treeMat);
  const pit = buildPit1(scene, M);
  const tomb = buildTomb(scene, M);
  parts = { mound, tomb };
  M.water.envMapIntensity = 0.6;
  envMats.push(tomb.merc, M.water);
  envDirty = true;
  VIEWS.find((v) => v.id === 'pit').data[3][1] = `${pit.count} 俑 / ${pit.horses} 马`;

  label('封土', 0, 62, 0, 'site', true);
  label('内城', 290, 16, 250); label('外城', 488, 15, 500);
  label('寝殿', -55, 26, -228); label('便殿', -218, 20, -448); label('园寺吏舍', -390, 14, -475);
  label('食官遗址', -390, 14, -180); label('三出阙', 385, 26, 30); label('陪葬墓区', 150, 10, -620);
  label('铜车马坑', -196, 4, -12); label('文官俑坑 K0006', -150, 4, 205); label('石铠甲坑 K9801', 390, 4, 330);
  label('百戏俑坑 K9901', 400, 4, 190); label('上焦村陪葬墓', 860, 8, 0); label('鱼池', 420, 6, -2250);
  label('兵马俑一号坑', PIT1.cx, 10, PIT1.cz, 'site', true);
  label('骊山', 0, terrainH(0, 5200) + 120, 5200, 'site', true);
  label('渭河', 600, 10, -4300);
  label('封土（粗夯）', 2, 40, -20, 'tomb'); label('台阶式夯土台', 2, 24, 92, 'tomb'); label('台阶式夯土台', 2, 24, -92, 'tomb');
  label('墓圹回填土', 2, -5, 40, 'tomb'); label('石质宫墙', 2, -19, -30, 'tomb'); label('墓室', 2, -16, 0, 'tomb', true);
  label('水银江河', 14, -28, 13, 'tomb'); label('“大海”', 33, -28, 0, 'tomb'); label('棺椁', 0, -23, 0, 'tomb');
  label('东墓道（示意）', 130, -10, 0, 'tomb');
  labelGroups.tomb.visible = false;
}

const timeEl = document.getElementById('time');
timeEl.oninput = () => setTime(+timeEl.value);
document.getElementById('labels').onchange = (e) => {
  labelGroups.site.visible = e.target.checked;
  labelGroups.tomb.visible = e.target.checked && cutaway;
};
document.getElementById('spin').onchange = (e) => { controls.autoRotate = e.target.checked; };
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); labelRenderer.setSize(innerWidth, innerHeight);
});

const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (fly) {
    fly.k = Math.min(1, fly.k + dt / fly.dur);
    const e = fly.k < 0.5 ? 4 * fly.k ** 3 : 1 - (-2 * fly.k + 2) ** 3 / 2;
    camera.position.lerpVectors(fly.p0, fly.p, e);
    controls.target.lerpVectors(fly.t0, fly.tg, e);
    if (fly.k >= 1) fly = null;
  }
  controls.update();
  if (!cutaway) {
    const minY = Math.max(terrainH(camera.position.x, camera.position.z), 0) + 2.2;
    if (camera.position.y < minY) camera.position.y = minY;
  }
  if (envDirty) updateEnv();
  updateShadow();
  parts.tomb.update(dt);
  composer.render();
  labelRenderer.render(scene, camera);
}

setTime(+timeEl.value);
setTimeout(() => {
  build();
  goto(VIEWS[0], true);
  renderer.setAnimationLoop(frame);
  const ld = document.getElementById('loading');
  ld.style.opacity = 0; setTimeout(() => ld.remove(), 1000);
  window.__qin = { scene, camera, controls, renderer, bloom, sun, hemi, su, goto: (id, instant) => goto(VIEWS.find((v) => v.id === id), instant), setTime };
}, 60);
