// 由 data/banks/*.json 生成 js/bank-*.js（浏览器直接加载，双击 index.html 也可用）
// 用法：node tools/build-banks.js           校验后重新生成
//       node tools/build-banks.js --check   只校验，并检查已提交的 js 是否与 data 同步（CI 用）
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'data', 'banks');
const OUT = path.join(ROOT, 'js');
const CHECK_ONLY = process.argv.includes('--check');
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const TYPES = ['single', 'multi', 'judge', 'blank', 'short', 'essay', 'case', 'code'];
const SUBJECTIVE = ['short', 'essay', 'case'];   // 主观题：参考答案写在 answerText

const index = JSON.parse(fs.readFileSync(path.join(DATA, 'index.json'), 'utf8'));
let totalErr = 0;

for (const id of index.banks) {
  const file = path.join(DATA, id + '.json');
  if (!fs.existsSync(file)) { console.error('缺少文件：' + file); totalErr++; continue; }
  const bank = JSON.parse(fs.readFileSync(file, 'utf8'));
  const errs = [], warns = [], ids = new Set();

  if (bank.id !== id) errs.push(`id 字段(${bank.id})与文件名(${id})不一致`);
  if (!bank.name) errs.push('缺少 name');
  if (!Array.isArray(bank.questions) || !bank.questions.length) errs.push('questions 为空');

  (bank.questions || []).forEach((q, i) => {
    const tag = q.id ? q.id : `第 ${i + 1} 题`;
    if (!q.id) errs.push(`${tag} 缺少 id`);
    else if (ids.has(q.id)) errs.push(`${tag} id 重复`);
    else ids.add(q.id);
    if (!TYPES.includes(q.type)) errs.push(`${tag} 题型非法：${q.type}`);
    if (!q.topic) errs.push(`${tag} 缺少专题`);
    if (q.type !== 'code' && !q.stem) errs.push(`${tag} 缺少题干`);
    if (!q.analysis) warns.push(`${tag} 没有解析`);
    if (q.type === 'single' || q.type === 'multi') {
      const opts = q.options || [];
      if (opts.length < 2) errs.push(`${tag} 选项少于 2 个`);
      if (opts.some(o => !String(o || '').trim())) errs.push(`${tag} 存在空选项`);
      if (!q.answer || !q.answer.length) errs.push(`${tag} 缺少答案`);
      else {
        if (q.type === 'single' && q.answer.length !== 1) errs.push(`${tag} 单选题必须有 1 个答案`);
        if (q.answer.some(a => LETTERS.indexOf(a) < 0 || LETTERS.indexOf(a) >= opts.length)) errs.push(`${tag} 答案超出选项范围`);
      }
    }
    if (q.type === 'judge' && q.answer !== 'T' && q.answer !== 'F') errs.push(`${tag} 判断题答案应为 T/F`);
    if (q.type === 'blank' && (!q.answer || !q.answer.length)) errs.push(`${tag} 填空题缺少答案`);
    if (q.type === 'code') {
      if (!q.refCode) errs.push(`${tag} 代码题缺少参考代码`);
      if (!q.title) errs.push(`${tag} 代码题缺少标题`);
    }
  });

  if (errs.length) {
    totalErr += errs.length;
    console.error(`\n[${id}] ${bank.questions.length} 题，${errs.length} 处错误：`);
    errs.slice(0, 30).forEach(e => console.error('  - ' + e));
    if (errs.length > 30) console.error(`  …… 其余 ${errs.length - 30} 处省略`);
    continue;
  }

  const body = JSON.stringify(bank);
  const out = `/* 自动生成：由 data/banks/${id}.json 编译，请勿直接编辑此文件 */\n` +
    `(window.QUIZ_BANKS = window.QUIZ_BANKS || []).push(${body});\n`;
  const target = path.join(OUT, 'bank-' + id + '.js');
  if (CHECK_ONLY) {
    const old = fs.existsSync(target) ? fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') : '';
    if (old !== out) { totalErr++; console.error(`✗ js/bank-${id}.js 与 data 不一致：改完 JSON 请运行 node tools/build-banks.js 并一起提交`); }
    else console.log(`✓ js/bank-${id}.js 已是 data 的最新编译结果（${bank.questions.length} 题）`);
    continue;
  }
  fs.writeFileSync(target, out, 'utf8');
  const kb = (Buffer.byteLength(out, 'utf8') / 1024).toFixed(0);
  console.log(`✓ js/bank-${id}.js  ${bank.questions.length} 题  ${kb} KB` + (warns.length ? `  （${warns.length} 题无解析）` : ''));
}

if (totalErr) { console.error(`\n校验失败，共 ${totalErr} 处错误。` + (CHECK_ONLY ? '' : '未生成文件。')); process.exit(1); }
console.log(CHECK_ONLY ? '\n校验通过，data 与 js 一致。' : '\n全部通过。');
