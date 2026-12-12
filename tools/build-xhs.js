// 小红书小工具离线 zip 产物线（独立于 build.js / pack_single.mjs 的 web/单文件线）。
// 只读 src/、template.html、assets/、xhs/car-xhs.glb，产出 dist-xhs/：
//   index.html（zip 根入口，完整骨架，样式内联，脚本全部外置为经典 <script defer>）
//   app.js（src 拼接 -> 剥 native/web 标记 -> 禁用 API 中和 -> ES2017 转译/压缩）
//   assets/car-data.js（减面车模 base64 经典分片，atob 内存加载，无 fetch/.glb 后缀/运行时解压）
//   assets/*.jpg（三张天空/深度图，包内相对路径）
// 规范依据：docs/xhs-spec/references/zip-artifact-spec.md、device-capabilities.md、
// js-compatibility.md、performance-budget.md、offline-h5-performance/。
// 用法：node tools/build-xhs.js   （package.json 已有 "build:xhs": "node tools/build-xhs.js"）
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');

const root = path.join(__dirname, '..');
const srcDir = path.join(root, 'src');
const tplPath = path.join(root, 'template.html');
const outDir = path.join(root, 'dist-xhs');
const assetsOut = path.join(outDir, 'assets');

const log = (...a) => console.log('[xhs]', ...a);
const fail = (m) => { throw new Error('[xhs] ' + m); };

// ---- 1) 拼接 src/*.js（与 build.js 同序），剥 native(iOS/visionOS) 与 web(小红书容器禁用的通用浏览器 API) 标记块 ----
function stripBlocks(src, kind) {
  const openRe = new RegExp('/\\*' + kind + '\\{\\*/', 'g');
  const closeRe = new RegExp('/\\*\\}' + kind + '\\*/', 'g');
  const open = (src.match(openRe) || []).length;
  const close = (src.match(closeRe) || []).length;
  if (open !== close) fail('unbalanced /*' + kind + '{*/ markers: ' + open + ' open vs ' + close + ' close');
  const blockRe = new RegExp('/\\*' + kind + '\\{\\*/[\\s\\S]*?/\\*\\}' + kind + '\\*/', 'g');
  const out = src.replace(blockRe, '');
  if (out.includes('/*' + kind + '{*/') || out.includes('/*}' + kind + '*/')) fail('residual /*' + kind + '*/ markers after strip');
  return { out, n: open };
}

// XHS 包排除的 src 文件：
// 01y_fflate.js 仅被 08_skier unzipTo 的 gzip 运行时解压回退引用（gunzipSync）。形态 A 车模是构建期减面的
// 未压缩 GLB，运行时走 atob -> GLB.parse 的非 gzip 分支，不调用 gunzip/fflate；而该压缩库内含 new Worker +
// Blob Worker 的异步封装，命中 device-capabilities.md §6 的 new Worker( 扫描。XHS 产物排除此文件；引用处有
// typeof fflate 守卫，web/单文件线（build.js + pack_single.mjs）仍包含 fflate 与 gzip 车模，不受影响。
const EXCLUDE_FILES = new Set(['01y_fflate.js']);

const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.js') && !EXCLUDE_FILES.has(f)).sort();
let js = '';
let nativeN = 0;
let webN = 0;
for (const f of files) {
  let s = fs.readFileSync(path.join(srcDir, f), 'utf8');
  const n = stripBlocks(s, 'native');
  nativeN += n.n;
  s = n.out;
  const w = stripBlocks(s, 'web');
  webN += w.n;
  s = w.out;
  js += '\n// ===== ' + f + ' =====\n' + s;
}
log('concatenated', files.length, 'files; native blocks -' + nativeN + ', web blocks -' + webN + '; excluded', [...EXCLUDE_FILES].join(','));

// ---- 2) 禁用 API 构建期中和（在未压缩源码上精确替换；每处必须命中且数量符合预期，src 漂移即失败）----
function neutralize(src, re, replacement, label, expected) {
  const flags = re.flags.includes('g') ? re.flags : re.flags + 'g';
  const g = new RegExp(re.source, flags);
  const count = (src.match(g) || []).length;
  if (count < 1) fail('transform did not match: ' + label);
  if (expected != null && count !== expected) fail('transform "' + label + '" expected ' + expected + ' match(es), got ' + count);
  return src.replace(g, replacement);
}

// 2a) 01b_glb.js GLB.load 的外部 URL fetch 分支（全仓唯一真实网络 fetch；车模走 data URI atob，不经过这里）。
js = neutralize(
  js,
  /async function load\(gfx,\s*url\)\s*\{[\s\S]*?return parse\(gfx, await res\.arrayBuffer\(\)\);\s*\}/,
  'async function load(gfx, url) { throw new Error("GLB.load disabled in offline mini-tool package"); }',
  'GLB.load fetch', 1
);

// 2b) 99b_net.js 多人 WebSocket 中继：容器不联网，连接尝试在既有 try/catch 内转为离线错误态（N.state=error; hud(); return）。
js = neutralize(
  js,
  /ws = new WebSocket\(url\);/,
  `throw new Error('net-disabled in mini-tool');`,
  'WebSocket connect', 1
);

// 2c) 99b_net.js 复制房间链接的剪贴板调用：改为被既有 .catch/try 吞掉的 rejected promise，不触碰 navigator.clipboard。
js = neutralize(
  js,
  /navigator\.clipboard\.writeText\(link\)/,
  `Promise.reject(new Error('clipboard disabled'))`,
  'clipboard writeText', 1
);

// 2d) 19d_photo.js web 端 blob 下载函数（a[download] + a.click + createObjectURL 下载）。XHS 内拍照走
//     XHS.saveShot 分支并提前 return；此 download() 仅浏览器回退可达，XHS 产物置空。showShot 的 blob 预览保留（规范允许）。
js = neutralize(
  js,
  /function download\(b, name\) \{[\s\S]*?URL\.revokeObjectURL\(u\), 30000\);\s*\}/,
  `function download(b, name) { }`,
  'photo web download()', 1
);

// 2e) 94_routecard.js 路线卡 web 端 blob 下载（同上：XHS.saveShot 分支提前 return；移除非 XHS 的 a.download/click 下载语句）。
js = neutralize(
  js,
  /const a = document\.createElement\('a'\);[\s\S]*?a\.click\(\);[\s\S]*?\}, 2000\);/,
  `void b;`,
  'routecard web blob download', 1
);

// 2f) 车模 URL：assets/car2.glb 外置 fetch 路径 -> 延迟分片注入的 data URI 全局（car-data.js 在 app.js 之前 defer 加载）。
js = neutralize(
  js,
  /'assets\/car2\.glb'/,
  `self.__XHS_CAR_URI__`,
  'CAR.url -> XHS chunk global', 1
);

// 2g) 99b_net.js 多人中继 wss 端点常量：WebSocket 调用已在 2b 中和，离线包不保留可连接的外部端点字符串（多人玩法本就依赖联网，容器内不可用）。
js = neutralize(
  js,
  /'wss:\/\/mp\.huisky\.xyz\/ski'/,
  `''`,
  'multiplayer relay endpoint constant', 1
);

// ---- 3) 构建哈希（与 build.js 一致，00e_cache.js 用它做存储键）----
js = js.replace("'__BUILD_HASH__'", () => "'" + crypto.createHash('sha1').update(js).digest('hex').slice(0, 16) + "'");

// ---- 4) Chrome/WebView 61 运行时局部 fallback：esbuild --target=es2017 只降级语法，不补内置方法。
//     产物里有 2 处 Array.prototype.at（20_director.js、99_main.js），Chrome 92+ 才有；加守卫式 polyfill，不引 core-js。
const atPolyfill = `(function(){function at(n){n=Math.trunc(n)||0;if(n<0)n+=this.length;if(n<0||n>=this.length)return undefined;return this[n];}if(typeof Array.prototype.at!=="function"){Object.defineProperty(Array.prototype,"at",{value:at,writable:true,configurable:true});}if(typeof String.prototype.at!=="function"){Object.defineProperty(String.prototype,"at",{value:at,writable:true,configurable:true});}})();\n`;
js = atPolyfill + js;

// ---- 5) 写临时拼接文件，用 esbuild 转译 ES2017 + 压空白/语法（不改变量名、不混淆，同 build.js 口径）----
fs.mkdirSync(outDir, { recursive: true });
const tmpIn = path.join(root, 'scratch', 'xhs-app.in.js');
fs.writeFileSync(tmpIn, js);

function resolveEsbuild() {
  const localBin = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');
  if (fs.existsSync(localBin)) return { cmd: localBin, prefix: [] };
  const scratchExe = path.join(root, 'scratch', 'tools', 'package', 'esbuild.exe');
  if (process.platform === 'win32' && fs.existsSync(scratchExe)) return { cmd: scratchExe, prefix: [] };
  return { cmd: process.platform === 'win32' ? 'npx.cmd' : 'npx', prefix: ['--yes', 'esbuild@0.24.2'] };
}
const esb = resolveEsbuild();
const appOut = path.join(outDir, 'app.js');
const esbArgs = [
  ...esb.prefix,
  tmpIn,
  '--outfile=' + appOut,
  '--target=es2017',
  '--minify-whitespace',
  '--minify-syntax',
  '--charset=utf8',
  '--legal-comments=none',
  '--log-level=warning',
];
log('esbuild:', esb.cmd, esb.prefix.join(' '));
if (esb.cmd.endsWith('.cmd')) cp.execFileSync('cmd', ['/c', esb.cmd, ...esbArgs], { cwd: root, stdio: 'inherit', maxBuffer: 64 << 20 });
else cp.execFileSync(esb.cmd, esbArgs, { cwd: root, stdio: 'inherit', maxBuffer: 64 << 20 });
if (!fs.existsSync(appOut)) fail('esbuild did not produce app.js');
log('app.js', (fs.statSync(appOut).size / 1048576).toFixed(3), 'MiB');

// ---- 6) 生成 zip 根 index.html：完整文档骨架 + template 的内联 <style> 与 body DOM，删掉底部 inline <script>
//         （含 Google Fonts 联网加载器与 Worker 引导），换成两个外置经典 defer 脚本（car-data 先于 app）。----
const tpl = fs.readFileSync(tplPath, 'utf8');
const styleEnd = tpl.indexOf('</style>');
if (styleEnd < 0) fail('template.html: no </style>');
const headInner = tpl.slice(0, styleEnd + '</style>'.length).replace('initial-scale=1,', 'initial-scale=1.0,');
const scriptIdx = tpl.lastIndexOf('<script>');
if (scriptIdx < 0) fail('template.html: no inline <script> block');
const bodyContent = tpl.slice(styleEnd + '</style>'.length, scriptIdx);
if (!bodyContent.includes('id="app"')) fail('template body missing #app root');
if (bodyContent.includes('<script')) fail('unexpected <script> between </style> and the final inline script');
const html =
  '<!DOCTYPE html>\n' +
  '<html lang="zh-CN">\n' +
  '<head>\n' +
  headInner + '\n' +
  '</head>\n' +
  '<body>\n' +
  bodyContent.trim() + '\n' +
  '<script src="./assets/car-data.js" defer></script>\n' +
  '<script src="./app.js" defer></script>\n' +
  '</body>\n' +
  '</html>\n';
fs.writeFileSync(path.join(outDir, 'index.html'), html);
log('index.html', (html.length / 1024).toFixed(1), 'KB');

// ---- 7) 拷贝包内图片资源（不内联 base64、不拷 car2.glb）----
fs.mkdirSync(assetsOut, { recursive: true });
for (const jpg of ['tianji_vista.jpg', 'redrock_vista.jpg', 'tianji_depth.jpg']) {
  const src = [path.join(root, 'data', jpg), path.join(root, 'assets', jpg)].find((p) => fs.existsSync(p));
  if (!src) fail('missing image asset ' + jpg + ' (looked in data/ and assets/)');
  fs.copyFileSync(src, path.join(assetsOut, jpg));
  log('asset', jpg, (fs.statSync(src).size / 1048576).toFixed(3), 'MiB');
}

// ---- 8) 车模分片：xhs/car-xhs.glb（构建期减面的未压缩标准 GLB，<=1MiB）-> base64 经典分片，运行时 atob 内存 parse ----
const carGlbPath = path.join(root, 'xhs', 'car-xhs.glb');
if (!fs.existsSync(carGlbPath)) fail('missing xhs/car-xhs.glb（gltfpack 减面产物，见该资产提交说明）');
const carBuf = fs.readFileSync(carGlbPath);
const MIB = 1024 * 1024;
if (carBuf.length > MIB) fail('car-xhs.glb decoded size ' + carBuf.length + ' B exceeds the 1 MiB base64 rule');
const b64 = carBuf.toString('base64');
const chunk = 'self.__XHS_CAR_URI__="data:model/gltf-binary;base64,' + b64 + '";\n';
fs.writeFileSync(path.join(assetsOut, 'car-data.js'), chunk);
log('car chunk: glb', (carBuf.length / MIB).toFixed(3), 'MiB -> car-data.js', (chunk.length / MIB).toFixed(3), 'MiB (base64 text; decoded', (carBuf.length / MIB).toFixed(3), 'MiB)');

log('done ->', path.relative(root, outDir) + '/');
log('next: node docs/xhs-spec/scripts/audit_artifact.mjs dist-xhs ; 然后进入 dist-xhs 压缩内容为 zip（根即 index.html）');
