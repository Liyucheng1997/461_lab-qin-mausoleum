import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightShadow } from './SunShadow.js';
import { G } from './core.js';
import { makeAtmosphere } from './atmosphere.js';
import { makePost } from './post.js';
import { makeMaterials } from './materials.js';
import { buildTerrain, terrainH } from './terrain.js';
import { buildMound } from './mound.js';
import { buildPark } from './architecture.js';
import { buildVegetation, buildGrass } from './vegetation.js';
import { loadFigures } from './figures.js';
import { buildPit1, buildChariotPit } from './pits.js';
import { buildTomb } from './tomb.js';
import { clamp, smoothstep } from './util.js';
import { PIT1, PIT1_RECT, CHPIT, CHPIT_RECT, TOMB, inRect } from './layout.js';

const $ = (id) => document.getElementById(id), app = $('app');
const renderer = new THREE.WebGLRenderer({ antialias: false, reversedDepthBuffer: true, powerPreference: 'high-performance' });
let ratio = Math.min(devicePixelRatio, 1.5);
renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NoToneMapping;
app.appendChild(renderer.domElement);
const labelRenderer = new CSS2DRenderer(); labelRenderer.setSize(innerWidth, innerHeight);
Object.assign(labelRenderer.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
app.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene(), outside = new THREE.Group(); scene.add(outside);
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.25, 95000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.06; controls.minDistance = 1; controls.maxDistance = 5200; controls.maxPolarAngle = Math.PI * 0.495; controls.autoRotateSpeed = 0.35;

// ---------- 天光 ----------
const atmo = makeAtmosphere(renderer, scene);
const sun = new SunLight(0xffffff, 4); sun.shadow = new SunLightShadow(); sun.castShadow = true; sun.shadow.mapSize.set(3072, 3072); sun.shadow.bias = -0.00006; sun.shadow.normalBias = 0.05; sun.shadow.radius = 1.6;
scene.add(sun);
scene.fog = new THREE.Fog(0xffffff, 1, 2);   // 只用来启用 USE_FOG，算法见 core.js
let skyEnv = null, envDirty = true, hour = 8.4, userTime = false;
function setTime(t) {
  hour = t; const a = (t - 6) / 12 * Math.PI, el = THREE.MathUtils.degToRad(Math.max(Math.sin(a) * 56, -4));
  G.uSunDir.value.set(Math.cos(el) * Math.cos(a), Math.sin(el), Math.cos(el) * Math.sin(a)).normalize();
  const c = atmo.sunColor(el); G.uSunCol.value.setRGB(c.x, c.y, c.z).multiplyScalar(3.6);
  sun.position.copy(G.uSunDir.value).multiplyScalar(1000);
  const low = 1 - smoothstep(6, 34, THREE.MathUtils.radToDeg(el)); G.uFog.value.set(0.00005 + low * 0.00002, 1 / 1100, 0.00022 + low * 0.0009, 1 / (24 + low * 6));
  envDirty = true;
  const hh = Math.floor(t + 1e-6), mm = Math.round((t - hh) * 60) % 60; $('timeOut').textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
const post = makePost(renderer, scene, camera);

// ---------- 标注 ----------
const labelGroups = { site: new THREE.Group(), tomb: new THREE.Group() }; scene.add(labelGroups.site, labelGroups.tomb);
function label(text, x, y, z, grp = 'site', big = false) {
  const el = document.createElement('div'); el.className = 'lbl' + (big ? ' big' : ''); el.textContent = text;
  const o = new CSS2DObject(el); o.position.set(x, y, z); o.center.set(0.5, 1); o.userData.big = big; labelGroups[grp].add(o);
}

// ---------- 视角 ----------
const VIEWS = [
  { id: 'all', hour: 8.0, name: '陵园全景', pos: [610, 265, -1120], tgt: [-60, -20, 40], title: '陵园全景', sub: '内外两重城垣 · 坐西向东',
    text: ['秦始皇陵位于陕西临潼骊山北麓，南依骊山，北临渭水。自秦王政即位（前 246 年）起修建，至秦二世二年（前 208 年）草草收工，前后 39 年，役使刑徒最多时达七十余万人。',
      '陵园仿都城规制，筑内、外两重南北向长方形城垣，封土居于内城南半部，寝殿、便殿在其北，园寺吏舍在西侧两城之间。'],
    data: [['外城', '2188 × 976 m'], ['内城', '1355 × 580 m'], ['陵区范围', '约 56 km²'], ['修建时间', '前 246 – 前 208']] },
  { id: 'mound', hour: 8.6, name: '封土', pos: [400, 92, -330], tgt: [0, 26, 10], title: '封土', sub: '覆斗形 · “树草木以象山”',
    text: ['封土为夯筑而成的覆斗形土丘，四面呈缓台状内收，顶部为平台。《史记》载“树草木以象山”，封土上遍植松柏，望之如山。',
      '《汉书》称其“高五十余丈”（约 115 m），今存高度约 51 m，底边约 345 × 350 m。'],
    data: [['现存高度', '约 51 m'], ['底边', '345 × 350 m'], ['文献记载', '五十余丈']] },
  { id: 'gate', hour: 8.4, name: '东门阙', pos: [566, 23, -58], tgt: [392, 11, 6], title: '东门与三出阙', sub: '天子之制',
    text: ['内、外城东门之间的司马道两侧，考古发现了成对的三出阙基址：主阙之外附两重子阙，逐级跌落，是迄今所见最早的三出阙，为帝王专用的最高等级。',
      '城垣以黄土分层夯筑，墙基宽约 8 m，墙顶覆瓦。'],
    data: [['城墙基宽', '约 8 m'], ['阙的形制', '三出阙'], ['陵园朝向', '坐西向东']] },
  { id: 'hall', hour: 8.4, name: '寝殿', pos: [52, 27, -318], tgt: [-46, 12, -232], title: '寝殿与便殿', sub: '“陵侧出寝”之始',
    text: ['封土北侧约 50 m 处发现一座近方形的大型夯土台基，四周有回廊，是供奉墓主灵魂起居的寝殿。秦始皇陵首开在陵侧建寝的制度。',
      '其北为成组的便殿建筑，西侧内外城之间为管理陵园的园寺吏舍和供奉饮食的食官遗址。'],
    data: [['寝殿台基', '62 × 57 m'], ['位置', '封土北约 53 m']] },
  { id: 'tomb', hour: 9.4, name: '地宫剖视', pos: [150, 38, 84], tgt: [0, -9, 0], mode: 'cut', title: '地宫剖视', sub: '沿南北轴线剖开 · 向西看',
    text: ['2002–2003 年的地球物理勘探表明：封土之下有一圈高出秦代地面约 30 m 的台阶式墙状夯土台，环抱着墓圹；墓圹上口东西约 170 m、南北约 145 m，呈台阶状向下内收。',
      '墓室位于地表下约 30 m，四周有石质宫墙，未见坍塌和进水；封土中心存在强烈的汞异常。'],
    data: [['墓圹上口', '170 × 145 m'], ['墓室', '约 80 × 50 × 15 m'], ['埋深', '约 30 m'], ['夯土台高', '约 30 m']],
    note: '秦始皇陵地宫从未发掘。剖面依据物探成果绘制，墓室内部为据文献所做的推测性复原。' },
  { id: 'chamber', name: '墓室', pos: [33.5, -24.4, 1.3], tgt: [-6, -24.9, -0.2], mode: 'in', title: '墓室', sub: '上具天文，下具地理',
    text: ['《史记·秦始皇本纪》：“穿三泉，下铜而致椁，宫观百官奇器珍怪徙臧满之。令匠作机弩矢，有所穿近者辄射之。以水银为百川江河大海，机相灌输，上具天文，下具地理。以人鱼膏为烛，度不灭者久之。”',
      '模型据此复原：室顶绘日月星宿，地面以青绿山水雕出山川地势，水银汇成江、河，东流入海。'],
    data: [['水银', '江、河、大海'], ['室顶', '日月二十八宿'], ['照明', '人鱼膏长明灯']],
    note: '墓室内景为推测性复原，无考古实物依据。' },
  { id: 'pit', hour: 9.6, name: '兵马俑一号坑', pos: [1737.5, 3.1, -51.5], tgt: [1716, -4.9, -72], title: '兵马俑一号坑', sub: '陵东 1.5 km · 1974 年发现',
    text: ['一号坑为战车与步兵混编的长方形军阵，面东而立。十道夯土隔梁把坑内分成九条过洞和南北两条边廊，原有棚木、席和封土覆盖。',
      '东端三列横队为前锋，其后是三十八路纵队的主体，南、北、西三面各有一列面向外的卫队。模型按揭去棚顶后的完整军阵表现。'],
    data: [['坑体', '230 × 62 m'], ['深度', '约 5 m'], ['陶俑陶马', '约 6000 件'], ['模型中的俑', '—']] },
  { id: 'front', hour: 9.9, name: '军阵近景', pos: [1734.1, -3.18, -85.4], tgt: [1731.1, -3.42, -81.9], title: '直面秦军', sub: '千人千面 · 彩绘原貌可切换',
    text: ['每尊俑的头、躯干、手臂分别制作再拼合，发髻、胡须、面容各不相同。步兵披札甲、绾圆锥形发髻，御手戴长冠、双臂前伸执辔，将军俑戴鹖冠、着鱼鳞甲。',
      '陶俑出土前通体施彩：朱红、粉绿、中国紫、天蓝。勾选左下角“彩绘复原”，可看到入葬时的样子。'],
    data: [['俑高', '约 1.75 – 1.95 m'], ['头型', '六种，随机转面'], ['兵器', '戈、矛、铍']] },
  { id: 'bronze', hour: 10.4, name: '铜车马', pos: [-240.6, -1.72, -43.8], tgt: [-236.0, -2.95, -46.4], title: '铜车马', sub: '封土西侧 · 1980 年出土',
    text: ['两乘大型彩绘铜车马前后相随，面西，置于木椁之中，大小约为真人真马的二分之一。前为立车，单柱擎伞盖；后为安车，车舆分前后两室，上覆龟甲形篷盖。',
      '两车各驾四马，由三千多个零件铸造、镶嵌、焊接而成，是迄今所见体量最大、结构最复杂的古代青铜器。'],
    data: [['一号车', '立车（伞盖）'], ['二号车', '安车（篷盖）'], ['比例', '约 1 : 2']] },
];
let mode = 'out', fly = null, P = null, chEnv = null , fade = 0;
const hideOutside = () => { const v = outside.visible, d = atmo.dome.visible, l = labelGroups.site.visible; outside.visible = false; atmo.dome.visible = false; labelGroups.site.visible = false; return () => { outside.visible = v; atmo.dome.visible = d; labelGroups.site.visible = l; }; };
function applyMode(m) {
  if (!P || m === mode) return; mode = m; const inn = m === 'in', cut = m === 'cut', lab = $('labels').checked;
  outside.visible = !inn; atmo.dome.visible = !inn; P.mound.east.visible = !cut; G.uCut.value = cut ? 1 : 0; P.tomb.setMode(m);
  labelGroups.tomb.visible = cut && lab; labelGroups.site.visible = !inn && lab;
  controls.maxPolarAngle = Math.PI * (m === 'out' ? 0.495 : 0.6); controls.maxDistance = inn ? 60 : 5200;
  post.ao.noSun = inn; $('time').closest('label').style.opacity = inn ? 0.35 : 1; envDirty = true;
}
function showInfo(v) {
  $('info').innerHTML = `<h2>${v.title}</h2><div class="sub">${v.sub}</div>` + v.text.map((t) => `<p>${t}</p>`).join('') +
    `<dl>${v.data.map(([k, val]) => `<dt>${k}</dt><dd>${val}</dd>`).join('')}</dl>` + (v.note ? `<div class="note">${v.note}</div>` : '');
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.id === v.id));
}
async function goto(v, instant = false) {
  if (v.mode && !chEnv) { showInfo(v); await prepareInner(); if (!instant && !$('info').innerHTML.includes(v.title)) return; }
  showInfo(v); const m = v.mode || 'out', p = new THREE.Vector3(...v.pos), t = new THREE.Vector3(...v.tgt), far = p.distanceTo(camera.position);
  // 进出墓室、超远跳转用黑场过渡，其余平滑飞行
  if (instant) { applyMode(m); if (v.hour && !userTime) { setTime(v.hour); $('time').value = v.hour; } camera.position.copy(p); controls.target.copy(t); controls.update(); fly = null; return; }
  if ((m === 'in') !== (mode === 'in')) { fly = { cut: true, k: 0, dur: 1.1, p, tg: t, m, h1: v.hour }; return; }
  if (m !== mode) applyMode(m);
  fly = { k: 0, dur: clamp(1.8 + far / 900, 2, 3.8), p0: camera.position.clone(), t0: controls.target.clone(), p, tg: t, h0: hour, h1: v.hour, lift: far > 260 ? Math.min(far * 0.16, 170) : 0 };
}
const nav = $('nav');
for (const v of VIEWS) { const b = document.createElement('button'); b.textContent = v.name; b.dataset.id = v.id; b.onclick = () => P && goto(v); nav.appendChild(b); }

// ---------- 构建场景 ----------
const times = {}; const step = async (t, f) => { $('ldmsg').textContent = t; await new Promise((r) => setTimeout(r, 16)); const a = performance.now(), v = await f(); times[t] = Math.round(performance.now() - a); return v; };
// 着色器并行编译：首屏只等外景，剖面与墓室在后台编译，切换时不卡顿
async function warm(modes) {
  const jobs = [], rt = renderer.getRenderTarget(); renderer.setRenderTarget(post.src);
  for (const m of modes) { outside.visible = m !== 'in'; P.tomb.setMode(m); jobs.push(renderer.compileAsync(scene, camera)); }
  outside.visible = mode !== 'in'; P.tomb.setMode(mode); renderer.setRenderTarget(rt); await Promise.all(jobs);
}
let innerReady = null;
function prepareInner() {   // 墓室环境反射只需捕获一次
  return innerReady ||= warm(['cut', 'in']).then(() => { chEnv = P.tomb.captureEnv(hideOutside); P.tomb.setMode(mode); });
}
async function build() {
  const bar = (k) => { $('ldbar').style.width = `${k * 100}%`; };
  const pm = loadFigures((k) => bar(k * 0.3)); pm.catch(() => {});
  const M = await step('烘焙夯土、砖石、青铜、漆木', () => makeMaterials(renderer)); bar(0.35);
  await step('起骊山，引渭水', () => buildTerrain(outside, M)); bar(0.45);
  const mound = await step('夯筑封土', () => buildMound(outside, M));
  const park = await step('立城垣、阙楼、寝殿', () => buildPark(outside, M)); bar(0.6);
  const veg = await step('树草木以象山', () => buildVegetation(renderer, outside)); const grass = buildGrass(outside); bar(0.72);
  const models = await step('请六千兵马俑就位', () => pm);
  const pit = buildPit1(outside, M, models), ch = buildChariotPit(outside, M, models); bar(0.85);
  const tomb = await step('穿三泉，下铜而致椁', () => buildTomb(renderer, scene, M, models)); bar(0.95);
  P = { mound, veg, pit, ch, tomb, park, grass };
  VIEWS.find((v) => v.id === 'pit').data[3][1] = `${pit.count} 俑 / ${pit.horses} 马`;
  label('封土', 0, 62, 0, 'site', true);
  label('内城', 290, 16, 250); label('外城', 488, 15, 500); label('寝殿', -55, 34, -228); label('便殿', -218, 20, -448); label('园寺吏舍', -390, 14, -475);
  label('食官遗址', -390, 14, -180); label('三出阙', 385, 28, 30); label('陪葬墓区', 150, 10, -620);
  label('铜车马坑', CHPIT.cx, 2, CHPIT.cz); label('文官俑坑 K0006', -150, 4, 205); label('石铠甲坑 K9801', 390, 4, 330); label('百戏俑坑 K9901', 400, 4, 190); label('上焦村陪葬墓', 860, 8, 40); label('鱼池', 420, 6, -2250);
  label('兵马俑一号坑', PIT1.cx, 10, PIT1.cz, 'site', true); label('骊山', -1500, terrainH(-1500, 5200) + 120, 5200, 'site', true); label('渭河', 600, 10, -4300);
  label('封土（粗夯）', 2, 40, -20, 'tomb'); label('台阶式夯土台', 2, 28, 92, 'tomb'); label('台阶式夯土台', 2, 28, -92, 'tomb'); label('墓圹回填土', 2, -5, 40, 'tomb'); label('石质宫墙', 2, -13, -30, 'tomb');
  label('墓室', 2, -13, 0, 'tomb', true); label('水银江河', 14, -28, 13, 'tomb'); label('“大海”', 33, -28, 0, 'tomb'); label('棺椁宝帐', 0, -20.5, 0, 'tomb'); label('东墓道（示意）', 130, -10, 0, 'tomb');
  labelGroups.tomb.visible = false;
  await step('点长明灯', async () => { skyEnv = atmo.update(); scene.environment = skyEnv; await warm(['out']); });
  bar(1);
}

const timeEl = $('time'); timeEl.oninput = () => { userTime = true; setTime(+timeEl.value); };
$('labels').onchange = (e) => { labelGroups.site.visible = e.target.checked && mode !== 'in'; labelGroups.tomb.visible = e.target.checked && mode === 'cut'; };
$('spin').onchange = (e) => { controls.autoRotate = e.target.checked; };
$('paint').onchange = (e) => { paintTo = e.target.checked ? 1 : 0; };
let paintTo = 0;
function resize() { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight); post.setSize(); labelRenderer.setSize(innerWidth, innerHeight); }
addEventListener('resize', resize);

let slow = 0, fast = 0, prev = performance.now(), T0 = 0, expo = 1;
const _v = new THREE.Vector3();
function labelsLOD() {   // 只显示距离合适的标注，近看文物时让出画面；屏幕上相互遮挡的只留重要的
  const td = controls.target.distanceTo(camera.position), kept = [];
  for (const g of [labelGroups.site, labelGroups.tomb]) {
    if (!g.visible) continue;
    const l = g.children.map((o) => ({ o, d: o.position.distanceTo(camera.position) })).sort((p, q) => q.o.userData.big - p.o.userData.big || p.d - q.d);
    for (const { o, d } of l) {
      let on = o.userData.big ? d < 9000 && d > 90 && td > 14 : d < Math.max(620, td * 1.7) && d > Math.min(26, 6 + td * 0.4) && !(td < 14 && mode === 'out');
      if (on) on = _v.copy(o.position).applyMatrix4(camera.matrixWorldInverse).z < 0;   // 排除相机背后的
      if (on) { _v.copy(o.position).project(camera); const x = (_v.x + 1) * innerWidth / 2, y = (1 - _v.y) * innerHeight / 2, w = 7.5 * o.element.textContent.length + 14; on = !kept.some((k) => Math.abs(k[0] - x) < k[2] + w && Math.abs(k[1] - y) < 25); if (on) kept.push([x, y, w]); }
      o.visible = on;
    }
  }
}
let frameNo = 0;
function frame(now) {
  frameNo++;
  const raw = (now - prev) / 1000, dt = clamp(raw, 0, 0.1); prev = now; T0 += dt; G.uTime.value = T0;
  if (fly) {
    fly.k = Math.min(1, fly.k + dt / fly.dur);
    if (fly.cut) { fade = Math.sin(fly.k * Math.PI) ** 0.7; if (fly.k >= 0.5 && fly.m !== undefined) { applyMode(fly.m); camera.position.copy(fly.p); controls.target.copy(fly.tg); fly.m = undefined; if (fly.h1 && !userTime) { setTime(fly.h1); $('time').value = fly.h1; } } }
    else { const e = fly.k < 0.5 ? 4 * fly.k ** 3 : 1 - (-2 * fly.k + 2) ** 3 / 2; camera.position.lerpVectors(fly.p0, fly.p, e); camera.position.y += Math.sin(e * Math.PI) * fly.lift; controls.target.lerpVectors(fly.t0, fly.tg, e);
      if (fly.h1 && !userTime && Math.abs(fly.h1 - hour) > 0.01) { setTime(fly.h0 + (fly.h1 - fly.h0) * e); $('time').value = hour; envDirty = fly.k >= 1 || (frameNo & 7) === 0; } }
    if (fly.k >= 1) { fly = null; fade = 0; }
  }
  controls.update();
  const c = camera.position;
  if (mode === 'in') { const m = 1.2; c.x = clamp(c.x, -TOMB.hx + m, TOMB.hx - m); c.z = clamp(c.z, -TOMB.hz + m, TOMB.hz - m); c.y = clamp(c.y, TOMB.floor + 1.1, -20.8 + 5 * Math.sqrt(1 - (c.z / 25) ** 2)); }
  else if (mode === 'out') { const inPit = inRect(c.x, c.z, PIT1_RECT, -0.35) ? -PIT1.depth : inRect(c.x, c.z, CHPIT_RECT, -1.7) ? -CHPIT.depth : null; const my = inPit !== null ? inPit + 0.7 : terrainH(c.x, c.z) + 1.5; if (c.y < my) c.y = my; }
  if (envDirty) { skyEnv = atmo.update(); envDirty = false; }
  const inn = mode === 'in'; scene.environment = inn ? chEnv : skyEnv; scene.environmentIntensity = inn ? 0.9 : 1.7; sun.color.copy(G.uSunCol.value); sun.intensity = inn ? 0 : 1.7; renderer.shadowMap.autoUpdate = !inn;
  if (inn) { G.uFog.value.x = 0; G.uFog.value.z = 0; } else if (G.uFog.value.x === 0) setTime(hour);
  const td = c.distanceTo(controls.target); sun.shadow.camera.far = clamp(td * 3.4, 70, 5200); sun.shadow.normalBias = clamp(td * 0.00055, 0.012, 0.55);
  const el = G.uSunDir.value.y, ex = inn ? 1.7 : 1.05 + 0.9 * (1 - smoothstep(0, 0.45, el)) + 7 * (1 - smoothstep(-0.06, 0.035, el)); expo += (ex - expo) * Math.min(1, dt * 3 + (T0 < 0.5 ? 1 : 0)); post.grade.u.uE.value = expo; post.grade.u.uT.value = T0 % 7; post.grade.u.uFade.value = fade; post.bloom.strength = inn ? 0.3 : 0.12;
  G.uPaint.value += (paintTo - G.uPaint.value) * Math.min(1, dt * 2.6);
  if (mode !== 'in') { if (frameNo % 6 === 1) { P.park.update(c); P.grass.visible = c.y < 78; } P.veg.update(c); P.pit.update(c); P.ch.update(c); } P.tomb.update(T0, c);
  camera.updateMatrixWorld(); if (frameNo % 5 === 1) labelsLOD();
  post.comp.render(dt); labelRenderer.render(scene, camera);
  // 画质自适应：持续掉帧就降分辨率，宽裕时升回
  if (T0 > 4 && !document.hidden && raw < 0.25) { slow = raw > 1 / 34 ? slow + 1 : Math.max(0, slow - 2); fast = raw < 1 / 55 ? fast + 1 : 0; const top = Math.min(devicePixelRatio, 1.5); if (slow > 45 && ratio > 0.6) { ratio = Math.max(0.6, ratio * 0.82); slow = 0; resize(); } else if (fast > 900 && ratio < top) { ratio = Math.min(top, ratio * 1.12); fast = 0; resize(); } }
}

setTime(+timeEl.value);
build().then(() => {
  goto(VIEWS[0], true); prev = performance.now(); renderer.setAnimationLoop(frame);
  setTimeout(prepareInner, 600);
  const ld = $('loading'); ld.style.opacity = 0; setTimeout(() => ld.remove(), 1000);
  window.__qin = { scene, camera, controls, renderer, sun, G, post, P, goto: (id, i) => goto(VIEWS.find((v) => v.id === id), i), setTime, setPaint: (v) => { paintTo = v; G.uPaint.value = v; }, stats: () => ({ ratio, calls: renderer.info.render.calls, trees: P.veg.count, times }) };
}).catch((e) => { console.error(e); $('ldmsg').textContent = '场景加载失败：' + e.message; });
