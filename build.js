// concatenates src/*.js (sorted) + template into dist/index.html (single self-contained page)
// Blocks marked /*native{*/ … /*}native*/ are the iOS and visionOS paths. The web page leaves them out;
// ios/build-resources.sh concatenates the sources as they are.
const fs = require('fs'), path = require('path');
const root = __dirname, srcDir = path.join(root, 'src');
function stripNative(src) {
  const open = (src.match(/\/\*native\{\*\//g) || []).length;
  const close = (src.match(/\/\*\}native\*\//g) || []).length;
  if (open !== close) throw new Error('unbalanced /*native{*/ markers: ' + open + ' open, ' + close + ' close');
  const out = src.replace(/\/\*native\{\*\/[\s\S]*?\/\*\}native\*\//g, '');
  if (out.includes('/*native{*/') || out.includes('/*}native*/')) throw new Error('unbalanced /*native{*/ markers');
  return { out, n: open };
}
const files = fs.readdirSync(srcDir).filter(f => f.endsWith('.js')).sort();
let js = '';
for (const f of files) js += '\n// ===== ' + f + ' =====\n' + fs.readFileSync(path.join(srcDir, f), 'utf8');
const stripped = stripNative(js);
js = stripped.out;
// (which build this is, for the store the second start reads back: 00e_cache.js. A hash of the whole script, so any change is a new key)
js = js.replace("'__BUILD_HASH__'", () => "'" + require('crypto').createHash('sha1').update(js).digest('hex').slice(0, 16) + "'");
{
  const assetDir = path.join(root, 'dist', 'assets');
  fs.mkdirSync(assetDir, { recursive: true });
  // [car] 车模也走这条链：pack_single.mjs 从 dist/assets/ 读所有要内联的资产。
  // 上游正式工作区把图片放 data/，本仓库把它们放 assets/，所以两处都找，找不到才跳过。
  for (const file of ['car2.glb', 'tianji_vista.jpg', 'tianji_depth.jpg', 'redrock_vista.jpg']) {
    const src = [path.join(root, 'data', file), path.join(root, 'assets', file)].find(p => fs.existsSync(p));
    if (src) fs.copyFileSync(src, path.join(assetDir, file));
    else console.warn('[build] missing asset: ' + file + ' (looked in data/ and assets/)');
  }
}
let tpl = fs.readFileSync(path.join(root, 'template.html'), 'utf8');
// the three faces ride inside the page (the same subsets the 小红书 package carries, xhs/fonts/, made by tools/fetch-xhs-fonts.js), so the
// title is set in its own Song wherever Google Fonts cannot be reached. The template's loader sees #faces and fetches nothing
{
  const fd = path.join(root, 'xhs', 'fonts');
  const fontsCss = path.join(fd, 'fonts.css');
  if (!tpl.includes('<style>')) throw new Error('template.html: no <style> to put the faces before');
  if (fs.existsSync(fontsCss)) {
    const css = fs.readFileSync(fontsCss, 'utf8').replace(/\/\*[\s\S]*?\*\/\s*/g, '')
      .replace(/url\(\.\/([\w.-]+\.woff2)\)/g, (m, f) => {
        const wf = path.join(fd, f);
        if (!fs.existsSync(wf)) { console.warn('[build] missing font subset xhs/fonts/' + f + '; leaving relative url.'); return m; }
        return 'url(data:font/woff2;base64,' + fs.readFileSync(wf).toString('base64') + ')';
      });
    tpl = tpl.replace('<style>', () => '<style id="faces">' + css.trim() + '</style>\n<style>');
  } else {
    // 剥离/精简工作区未提供 xhs/fonts（fonts.css + *.woff2 子集，由 tools/fetch-xhs-fonts.js 生成；本工作区 tools/、xhs/、data/ 均缺）。
    // 不硬崩：不注入 #faces，template.html 的 loader 会非阻塞联网取 Google Fonts，离线直接用系统 Song/黑体回退；游戏代码与数据仍全部内联，可直接打开玩。
    console.warn('[build] 缺少离线字体 xhs/fonts/fonts.css 与 xhs/fonts/*.woff2；跳过字体内联，运行时联网取字体/系统回退。缺失路径: ' + fontsCss);
  }
}
const out = tpl.replace('/*__JS__*/', () => js);
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
// the page the site serves (dist/index.html) carries the code without its comments and spaces: a phone reads 2.6 MB of script before the
// first line runs, and two fifths of it is the commentary. The names are left as they are (no renaming), so the code runs exactly as written.
// dist/dev.html keeps every comment, for reading and for the tools. (MIN=0: no squeezing; it needs esbuild, fetched by npx the first time)
let outMin = out;
if (process.env.MIN !== '0') {
  try {
    const tmp = path.join(root, 'dist', '.squeeze.tmp.js');
    fs.writeFileSync(tmp, js);
    // Windows 上 node 的 execFileSync 找不到 npx（它是 .cmd），所以优先用项目内的 esbuild，
    // 找不到再退回 npx。只压空白和语法，不改变量名。
    const cp = require('child_process');
    const localBin = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');
    const args = ['--minify-whitespace', '--minify-syntax', '--charset=utf8', '--legal-comments=none', '--log-level=warning'];
    let min;
    if (fs.existsSync(localBin)) {
      min = cp.execFileSync('cmd', ['/c', localBin, tmp, ...args], { cwd: root, maxBuffer: 64 << 20 }).toString();
    } else {
      min = cp.execFileSync('npx', ['--yes', 'esbuild@0.24.2', tmp, ...args], { cwd: root, maxBuffer: 64 << 20 }).toString();
    }
    fs.unlinkSync(tmp);
    outMin = tpl.replace('/*__JS__*/', () => min);
  } catch (e) { console.warn('esbuild not available, dist/index.html left unsqueezed:', e.message.split('\n')[0]); }
}
fs.writeFileSync(path.join(root, 'dist', 'index.html'), outMin);
// dev variant with a full html skeleton (the artifact host adds its own)
fs.writeFileSync(path.join(root, 'dist', 'dev.html'), '<!doctype html><html><head><meta charset="utf-8"></head><body>' + out + '</body></html>');
console.log('built', (outMin.length / 1024).toFixed(1) + ' KB (dev.html ' + (out.length / 1024).toFixed(1) + ' KB)', files.length, 'files', 'left out', stripped.n, 'native blocks');
