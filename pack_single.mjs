// 把 dist/index.html 的外部资源内联成 data URI，产出可 file:// 直接打开的单文件 HTML。
// 用法: node pack_single.mjs [out.html]
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// 脚本可能放在项目根，也可能放在 scratch/ 之类的子目录（旧用法 node scratch/pack_single.mjs）。
// 往上找到含 dist/ 的那一层作为项目根，避免多跳或少跳一层。
const here = dirname(fileURLToPath(import.meta.url));
const root = statSync(join(here, 'dist'), { throwIfNoEntry: false }) ? here : join(here, '..');
const out = process.argv[2] || join(root, 'snow-racer-single.html');
const htmlPath = join(root, 'dist', 'index.html');
const assetsDir = join(root, 'dist', 'assets');

const ASSETS = [
  ['assets/car2.glb', 'car2.glb', 'model/gltf-binary'],
  ['assets/tianji_vista.jpg', 'tianji_vista.jpg', 'image/jpeg'],
  ['assets/redrock_vista.jpg', 'redrock_vista.jpg', 'image/jpeg'],
  ['assets/tianji_depth.jpg', 'tianji_depth.jpg', 'image/jpeg'],
];

let html = readFileSync(htmlPath, 'utf8');
const before = html.length;

// esbuild 压缩会把引号风格从 ' 改成 "，所以三种引号都要试
for (const [ref, file, mime] of ASSETS) {
  const raw = readFileSync(join(assetsDir, file));
  // 车模 gzip（浮点几何压缩率很高）；加载端 carTry() 按 0x1f8b 魔数识别后解压
  const buf = file.endsWith('.glb') ? gzipSync(raw, { level: 9 }) : raw;
  const uri = `data:${mime};base64,` + buf.toString('base64');
  if (file.endsWith('.glb')) console.log('gzip', file, '->', (raw.length / 1048576).toFixed(2), 'MB =>', (buf.length / 1048576).toFixed(2), 'MB');
  let hit = 0;
  for (const q of ["'", '"', '`']) {
    const needle = q + ref + q;
    const parts = html.split(needle);
    if (parts.length > 1) { html = parts.join(q + uri + q); hit += parts.length - 1; }
  }
  if (!hit) { console.log('MISS', ref); continue; }
  console.log('inline', ref, '->', (buf.length / 1048576).toFixed(2), 'MB x', hit, 'sites');
}

// 残留检查：还有没有指向 assets/ 的硬引用
const left = html.match(/'assets\/[^']+'/g);
if (left) console.log('WARN leftovers:', [...new Set(left)]);

writeFileSync(out, html);
const mb = (n) => (n / 1048576).toFixed(2) + ' MB';
console.log(`wrote ${out}\n  ${mb(before)} -> ${mb(html.length)}  (${mb(statSync(out).size)} on disk)`);
