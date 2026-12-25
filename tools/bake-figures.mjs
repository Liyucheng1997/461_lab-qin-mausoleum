// 雕刻并烘焙俑、马 → public/models/figures.bin（多线程）
//   node tools/bake-figures.mjs            只重烘缓存里没有的模型，再打包
//   node tools/bake-figures.mjs h0,armor   强制重烘指定模型
//   node tools/bake-figures.mjs h0 --draft 粗网格预览
//   node tools/bake-figures.mjs --all      全部重烘
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { mesh, lods, pack } from './sdf.mjs';
import { BODIES, HEADS, HORSE } from './figures.mjs';

const JOBS = {
  ...Object.fromEntries(Object.keys(BODIES).map((k) => [k, { bb: [-0.42, -0.01, -0.3, 0.42, 1.56, 0.48], h: 0.0036, t: [[62000, 0.012], [13000, 0.012], [2600, 0.01], [560, 0.008]] }])),
  ...Object.fromEntries(Object.keys(HEADS).map((k) => [k, { bb: [-0.11, -0.03, -0.17, 0.11, 0.39, 0.13], h: 0.0014, t: [[22000, 0.004], [4200, 0.004], [700, 0.003], [150, 0.002]] }])),
  horse: { bb: [-0.32, -0.01, -0.95, 0.32, 1.9, 1.32], h: 0.0072, t: [[46000, 0.02], [11000, 0.02], [2600, 0.02], [620, 0.015]] },
};
if (!isMainThread) {
  const { name, draft } = workerData, j = JOBS[name], t0 = Date.now();
  const parts = name === 'horse' ? HORSE() : (BODIES[name] || HEADS[name])();
  // 简化校验不过就微调体素尺寸重来
  let m, L, h = j.h * (draft ? 1.7 : 1);
  for (let k = 0; ; k++) { m = mesh(parts, j.bb, h); try { L = await lods(m, j.t); break; } catch (e) { if (k > 3) throw e; h *= 1.07; } }
  const { head, data } = pack(name, L);
  parentPort.postMessage({ head, data, log: `${name}: ${m.pos.length / 3} v → ${head.lods.map((l) => l.t / 3 | 0).join('/')}  ${((Date.now() - t0) / 1000).toFixed(1)}s` });
} else {
  const args = process.argv.slice(2), draft = args.includes('--draft'), all = args.includes('--all'), only = args.find((a) => !a.startsWith('--'))?.split(',') || [];
  const C = new URL('../node_modules/.cache/figures/', import.meta.url); mkdirSync(C, { recursive: true });
  const file = (n, e) => new URL(`${n}.${e}`, C), names = Object.keys(JOBS);
  const todo = names.filter((n) => all || only.includes(n) || !existsSync(file(n, 'bin')));
  await Promise.all(todo.map((name) => new Promise((ok, bad) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { name, draft } });
    w.on('message', (r) => { console.log(r.log); writeFileSync(file(name, 'json'), JSON.stringify(r.head)); writeFileSync(file(name, 'bin'), r.data); ok(); }); w.on('error', bad);
  })));
  const heads = [], datas = []; let off = 0;
  for (const n of names) { const d = readFileSync(file(n, 'bin')); heads.push({ ...JSON.parse(readFileSync(file(n, 'json'), 'utf8')), off }); datas.push(d); off += d.length; }
  const js = Buffer.from(JSON.stringify(heads)), pad = Buffer.alloc((4 - js.length % 4) % 4, 32), len = Buffer.alloc(4);
  len.writeUInt32LE(js.length + pad.length);
  const out = Buffer.concat([len, js, pad, ...datas]);
  writeFileSync(new URL('../public/models/figures.bin', import.meta.url), out); console.log((out.length / 1e6).toFixed(2) + ' MB');
}
