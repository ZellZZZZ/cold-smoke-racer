#!/usr/bin/env node
// JS-MEDIA-001 自证：每个 saveImageToPhotosAlbum 调用点，其最近封闭函数必须就是
// 直接以 addEventListener('click'/'tap', ...) 注册的那个回调本身；中间不得隔着
// commitShot / commitMenuSave / save() 这类命名函数。
//
// 用法：node tools/check-album-gesture.mjs [file ...]
//   无参数时检查构建产物 dist-xhs/app.js（即上传 zip 内的脚本）。
// 退出码：0 全部通过；1 发现违规或没有找到调用点。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const targets = process.argv.slice(2).length
  ? process.argv.slice(2).map(p => path.resolve(p))
  : [path.join(root, 'dist-xhs', 'app.js')];

const FORBIDDEN = ['commitShot', 'commitMenuSave', 'prepareShot', 'clearShot', 'pendingShot', 'onSaveTap'];

// 词法切分：字符串 / 注释 / 箭头 / 括号 / 单词。字符串与注释作为整体 token，
// 其内部的 { }、=>、function 不会被当作代码结构（关键：'function' 这个字符串不能被当成函数定义）。
function tokenize(src) {
  const toks = [];
  const n = src.length;
  const isIdStart = c => /[A-Za-z_$]/.test(c);
  const isId = c => /[A-Za-z0-9_$]/.test(c);
  let i = 0;
  while (i < n) {
    const c = src[i], c2 = src[i + 1];
    if (c === '/' && c2 === '/') { let j = i + 2; while (j < n && src[j] !== '\n') j++; toks.push({ t: 'cmt', s: i, e: j }); i = j; continue; }
    if (c === '/' && c2 === '*') { let j = i + 2; while (j < n && !(src[j] === '*' && src[j + 1] === '/')) j++; j = Math.min(n, j + 2); toks.push({ t: 'cmt', s: i, e: j }); i = j; continue; }
    if (c === '/') {
      // 正则字面量 vs 除法：上一个有效字符是值结尾（标识符/数字/) /] / 引号）时为除法；
      // 其余位置（( , = : [ ! & | ? { ; } 运算符、箭头、开头）视为正则开始。正则整体作为一个 atom，不切出其中的引号/括号。
      let pj = i - 1;
      while (pj >= 0 && /\s/.test(src[pj])) pj--;
      const pc = pj >= 0 ? src[pj] : '';
      const valueEnd = pc !== '' && (/[A-Za-z0-9_$]/.test(pc) || pc === ')' || pc === ']' || pc === "'" || pc === '"' || pc === '`');
      if (!valueEnd) {
        let k = i + 1, inClass = false, closed = false;
        while (k < n) {
          const ch = src[k];
          if (ch === '\\') { k += 2; continue; }
          if (ch === '[') inClass = true;
          else if (ch === ']') inClass = false;
          else if (ch === '/' && !inClass) { closed = true; k++; break; }
          else if (ch === '\n' && !inClass) break;
          k++;
        }
        if (closed) {
          while (k < n && /[a-z]/i.test(src[k])) k++;
          toks.push({ t: 'regex', s: i, e: k }); i = k; continue;
        }
      }
    }
    if (c === '"' || c === "'" || c === '`') {
      const q = c; let j = i + 1;
      while (j < n) { if (src[j] === '\\') { j += 2; continue; } if (src[j] === q) { j++; break; } j++; }
      toks.push({ t: 'str', v: src.slice(i, j), s: i, e: j }); i = j; continue;
    }
    if (c === '=' && c2 === '>') { toks.push({ t: 'arrow', s: i, e: i + 2 }); i += 2; continue; }
    if ('{}().,'.includes(c)) { toks.push({ t: 'punct', v: c, s: i, e: i + 1 }); i++; continue; }
    if (isIdStart(c)) {
      let j = i + 1; while (j < n && isId(src[j])) j++;
      const v = src.slice(i, j);
      toks.push({ t: v === 'function' ? 'kw' : 'word', v, s: i, e: j }); i = j; continue;
    }
    i++;
  }
  return toks;
}

const lineCol = (src, pos) => {
  let line = 1;
  for (let i = 0; i < pos; i++) if (src[i] === '\n') line++;
  const lastNl = src.lastIndexOf('\n', pos - 1);
  return { line, col: pos - lastNl };
};
const oneLine = s => s.replace(/\s+/g, ' ').trim();

function checkFile(file) {
  const code = fs.readFileSync(file, 'utf8');
  const toks = tokenize(code);
  const problems = [];
  const sites = [];

  // 1) 旧中间层标识符必须彻底消失（注释/字符串是独立 token，不算）。
  for (const tk of toks) {
    if ((tk.t === 'word' || tk.t === 'kw') && FORBIDDEN.includes(tk.v)) {
      problems.push(`残留中间层标识符 ${tk.v} @${lineCol(code, tk.s).line}:${lineCol(code, tk.s).col}`);
    }
  }

  // 2) 找所有真实调用：. saveImageToPhotosAlbum ( {   —— 能力检测字符串 'saveImageToPhotosAlbum' 是 str token，不会匹配。
  const calls = [];
  for (let k = 0; k + 3 < toks.length; k++) {
    const a = toks[k], b = toks[k + 1], c = toks[k + 2], d = toks[k + 3];
    if (a.t === 'punct' && a.v === '.' && b.t === 'word' && b.v === 'saveImageToPhotosAlbum'
      && c.t === 'punct' && c.v === '(' && d.t === 'punct' && d.v === '{') {
      calls.push({ dot: a, name: b, open: c, obj: d });
    }
  }

  for (const call of calls) {
    const callPos = call.dot.s;
    const where = lineCol(code, call.name.s);

    // 3) 向前找最近的 addEventListener('click'|'tap', 注册（取调用前最后一个）。
    let reg = null;
    for (let k = 0; k < toks.length; k++) {
      const tk = toks[k];
      if (tk.s >= callPos) break;
      if (tk.t === 'word' && tk.v === 'addEventListener') {
        // . addEventListener ( 'click' ,
        const dot = toks[k - 1], lp = toks[k + 1], ev = toks[k + 2], comma = toks[k + 3];
        const evVal = ev && ev.t === 'str' ? ev.v.slice(1, -1) : null;
        if (dot && dot.t === 'punct' && dot.v === '.' && lp && lp.v === '('
          && ev && ev.t === 'str' && (evVal === 'click' || evVal === 'tap')
          && comma && comma.v === ',') {
          reg = { name: tk, comma, evVal, dot };
        }
      }
    }
    if (!reg) { problems.push(`${file}:${where.line}:${where.col} 调用未找到直接的 addEventListener('click'/'tap') 注册`); continue; }

    // 4) 注册逗号后第一个 { 即回调函数体；确认逗号与 { 之间有 => 或 function（它确实是个函数回调）。
    let bodyOpen = null, sawFn = false;
    for (let k = 0; k < toks.length; k++) {
      const tk = toks[k];
      if (tk.s <= reg.comma.e) continue;
      if (tk.s >= callPos) break;
      if (tk.t === 'arrow' || tk.t === 'kw') sawFn = true;
      if (tk.t === 'punct' && tk.v === '{') { bodyOpen = tk; break; }
    }
    if (!bodyOpen || !sawFn) { problems.push(`${file}:${where.line}:${where.col} 注册后未找到回调函数体`); continue; }

    // 5) 从函数体 { 做括号配对，找到该回调体的闭合 }，确认调用确实在回调体内。
    let depth = 0, bodyClose = null;
    for (let k = 0; k < toks.length; k++) {
      const tk = toks[k];
      if (tk.s < bodyOpen.s) continue;
      if (tk.t === 'punct' && tk.v === '{') depth++;
      else if (tk.t === 'punct' && tk.v === '}') { depth--; if (depth === 0) { bodyClose = tk; break; } }
    }
    if (!bodyClose || !(bodyOpen.s < callPos && callPos < bodyClose.e)) {
      problems.push(`${file}:${where.line}:${where.col} 调用不在所注册回调的函数体内（括号配对失败）`);
      continue;
    }

    // 6) 关键判据：回调体开始 { 与调用点之间，不得出现任何嵌套函数（=> 或 function）。
    //    回调自身的 => 在 bodyOpen 之前，已被排除；这里出现的只可能是 commitShot 之类的中间函数。
    let nested = null;
    for (const tk of toks) {
      if (tk.s <= bodyOpen.e) continue;
      if (tk.s >= callPos) break;
      if (tk.t === 'arrow' || tk.t === 'kw') { nested = tk; break; }
    }
    if (nested) {
      const w = lineCol(code, nested.s);
      problems.push(`${file}:${where.line}:${where.col} 最近封闭函数不是 click 回调：回调体与调用之间存在嵌套函数（${nested.v || '=>'} @${w.line}:${w.col}）`);
      continue;
    }

    const regText = oneLine(code.slice(reg.dot.s, bodyOpen.e));
    sites.push({ file, ...where, ev: reg.evVal, regText });
  }

  return { file, calls: calls.length, sites, problems };
}

let failed = false;
let totalSites = 0;
for (const f of targets) {
  if (!fs.existsSync(f)) { console.log(`SKIP  ${f} (不存在)`); continue; }
  const r = checkFile(f);
  const rel = path.relative(root, r.file);
  totalSites += r.sites.length;
  if (r.problems.length || r.calls === 0) {
    failed = true;
    console.log(`FAIL  ${rel}  (调用点 ${r.calls})`);
    for (const p of r.problems) console.log(`        - ${p}`);
    if (r.calls === 0) console.log('        - 未找到任何 .saveImageToPhotosAlbum({ 真实调用');
  } else {
    console.log(`PASS  ${rel}  (${r.sites.length} 个写相册调用，最近封闭函数均为直接注册的 ${r.sites[0].ev} 回调，无中间函数)`);
    for (const s of r.sites) {
      console.log(`        @${s.line}:${s.col}  ${s.regText.slice(0, 96)}`);
    }
  }
}

if (failed || totalSites === 0) { console.log('\nJS-MEDIA-001 自检：未通过'); process.exit(1); }
console.log(`\nJS-MEDIA-001 自检：通过（共 ${totalSites} 个调用点，旧中间层标识符 0 残留）`);
