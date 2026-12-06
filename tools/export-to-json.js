// 一次性转换：把 js/bank-*.js 里的题库导出为“一题一行”的 data/banks/*.json
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
globalThis.window = {};
for (const f of ['bank-shigang.js', 'bank-python.js']) new Function(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'))();
const OUT = path.join(ROOT, 'data', 'banks');
fs.mkdirSync(OUT, { recursive: true });

const KEY_ORDER = ['id', 'topic', 'type', 'stem', 'code', 'options', 'answer', 'answerText', 'title', 'desc', 'refCode', 'score', 'analysis', 'analysisAI', 'builtin'];
function ordered(q) {
  const o = {};
  for (const k of KEY_ORDER) if (q[k] !== undefined) o[k] = q[k];
  for (const k of Object.keys(q)) if (!(k in o)) o[k] = q[k];
  return o;
}
for (const b of globalThis.window.QUIZ_BANKS) {
  const head = { id: b.id, name: b.name, subtitle: b.subtitle || '', topics: b.topics || [] };
  const lines = [];
  lines.push('{');
  for (const k of ['id', 'name', 'subtitle']) lines.push(`  ${JSON.stringify(k)}: ${JSON.stringify(head[k])},`);
  lines.push('  "topics": [');
  head.topics.forEach((t, i) => lines.push(`    ${JSON.stringify(t)}${i < head.topics.length - 1 ? ',' : ''}`));
  lines.push('  ],');
  lines.push('  "questions": [');
  b.questions.forEach((q, i) => lines.push(`    ${JSON.stringify(ordered(q))}${i < b.questions.length - 1 ? ',' : ''}`));
  lines.push('  ]');
  lines.push('}');
  fs.writeFileSync(path.join(OUT, b.id + '.json'), lines.join('\n') + '\n', 'utf8');
  console.log(`${b.id}.json  ${b.questions.length} 题  ${(lines.join('\n').length / 1024).toFixed(1)} KB`);
}
