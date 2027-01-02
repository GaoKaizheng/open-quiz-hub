// 流程测试：最小化 DOM 模拟 + 真实脚本（CI 与本地共用，node tests/flow-test.js）
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const appSrc = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8').replace(/\nboot\(\);\s*\}\)\(\);\s*$/, `
globalThis.__T = { parseImport, questions, byId, bankState, recordResult, migrateState, questionFingerprint, buildLocalPack, mergeLocalPack, getS: () => S, setS: v => { S = v; }, setBank: id => { S.current = id; }, save };
boot();
})();
`);

const store = {};
globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };

const els = {}, values = {}, handlers = {};
function El(id) { this.id = id; this.innerHTML = ''; this.textContent = ''; this.dataset = {}; this.style = {}; this._d = false; this._explicit = false; this.checked = false; this.value = undefined; this._h = ''; this.classList = { add() {}, remove() {}, toggle() {} }; }
Object.defineProperty(El.prototype, 'disabled', { get() { return this._d; }, set(v) { this._d = v; this._explicit = true; } });
Object.defineProperty(El.prototype, 'innerHTML', { get() { return this._h; }, set(v) { this._h = v; this._cache = {}; if (this.id === 'resultBox' || this.id === 'codeResult' || this.id === 'essayResult' || this.id === 'impPreview') { els.app._h = (els.app._h || '') + v; } if (this.id === 'app' || this.id === 'tabBody' || this.id === 'modalBox') for (const k in els) { if (k !== 'app' && k !== 'tabBody' && k !== 'modalBox') els[k]._explicit = false; } } });
El.prototype.addEventListener = function () {};
El.prototype.click = function () { if (this.onclick) this.onclick({ target: this }); };
El.prototype.scrollIntoView = function () {}; El.prototype.focus = function () {}; El.prototype.remove = function () {}; El.prototype.select = function () {};
El.prototype.insertAdjacentHTML = function (pos, html) { this._h += html; if (this.id === 'resultBox' || this.id === 'codeResult' || this.id === 'essayResult') els.app._h += html; };
El.prototype.querySelectorAll = function (sel) {
  if (sel === '.tab') sel = '[data-tab]';
  if (sel === '.pal') sel = '[data-i]';
  const ck = this.id + '|' + sel; if (this._cache && this._cache[ck]) return this._cache[ck]; this._cache = this._cache || {}; const __r = this._qa(sel); this._cache[ck] = __r; return __r; };
El.prototype._qa = function (sel) {
  if (sel === '.mq-o') {
    const tags = (this._h.match(/<button[^>]*class="mq-o"[^>]*>/g) || []);
    return tags.map(tag => { const e = new El('mqo'); const id = tag.match(/data-id="([^"]*)"/), k = tag.match(/data-k="([^"]*)"/); e.dataset.id = id ? id[1] : ''; e.dataset.k = k ? k[1] : ''; return e; });
  }
  if (sel === '.snav-ch') {
    const tags = (this._h.match(/<button[^>]*class="snav-ch[^"]*"[^>]*>/g) || []);
    return tags.map(tag => { const e = new El('sn'); const c = tag.match(/data-ch="([^"]*)"/); e.dataset.ch = c ? c[1] : ''; return e; });
  }
  if (sel === '#opts .opt' || sel === '.opt') {
    const m = this._h.match(/<button class="opt[^"]*" data-opt="([A-F])"/g) || [];
    return m.map(s => { const L = s.match(/data-opt="([A-F])"/)[1]; const e = new El('opt'); e.dataset.opt = L; return e; });
  }
  if (sel === '#rndTopics input:checked') return (this._h.match(/value="[^"]+" checked/g) || []).map(s => ({ value: s.slice(7, -9) }));
  const dm = sel.match(/^\[data-([\w-]+)\]$/);
  if (dm) {
    if (dm[1] === 'self') {
      const html0 = (els.app._h || '') + '\n' + ((els.tabBody && els.tabBody._h) || '') + '\n' + ((els.modalBox && els.modalBox._h) || '');
      const tags = html0.match(/<button[^>]*data-self="[^"]*"[^>]*>/g) || [];
      return tags.map(tag => { const e = new El('btn'); const ar = /data-([\w-]+)="([^"]*)"/g; let y; while ((y = ar.exec(tag))) e.dataset[y[1]] = y[2]; return e; });
    }
    const re = new RegExp('<button[^>]*data-' + dm[1] + '="([^"]*)"', 'g'); const out = []; let x;
    const html = (els.app._h || '') + '\n' + ((els.tabBody && els.tabBody._h) || '') + '\n' + ((els.modalBox && els.modalBox._h) || '');
    while ((x = re.exec(html))) { const e = new El('btn'); e.dataset[dm[1]] = x[1]; out.push(e); }
    return out;
  }
  if (sel === '.opt-row') {
    const n = (this._h.match(/class="opt-row"/g) || []).length;
    const rows = [];
    for (let i = 0; i < n; i++) {
      const r = new El('row'); r._idx = i;
      r.querySelector = (s2) => {
        if (s2 === 'input[type=text]') return { value: values['rop' + i] !== undefined ? values['rop' + i] : '选项' + i };
        const L = ['A', 'B', 'C', 'D', 'E', 'F'][i];
        return { value: s2.match(/value="([A-F])"/) ? s2.match(/value="([A-F])"/)[1] : L, checked: values['rchk' + i] === true };
      };
      rows.push(r);
    }
    return rows;
  }
  return [];
};
El.prototype.querySelector = function () { return new El('q'); };

const FIXED = ['app', 'modal', 'modalBox', 'toast', 'tabBody', 'saveState', 'bankSelect', 'btnTheme'];
function findTag(id) {
  for (const h of [els.app && els.app._h, els.modalBox && els.modalBox._h, els.tabBody && els.tabBody._h, els.bankSelect && els.bankSelect._h]) {
    if (!h) continue; const m = h.match(new RegExp('<[a-z]+[^>]*\\sid="' + id + '"[^>]*>')); if (m) return m[0];
  }
  return null;
}
globalThis.document = {
  body: new El('body'),
  documentElement: { dataset: {} },
  getElementById(id) {
    if (FIXED.includes(id)) { if (!els[id]) els[id] = new El(id); }
    else {
      const tag = findTag(id); if (!tag) return null;
      if (!els[id]) els[id] = new El(id); if (!els[id]._explicit) { els[id]._d = /\sdisabled[\s>]/.test(tag); els[id].checked = /\schecked[\s>]/.test(tag); }
    }
    if (id in values) els[id].value = values[id];
    return els[id];
  },
  querySelector(sel) {
    if (/^\.opt\[data-opt="[A-F]"\]$/.test(sel)) { const L = sel.match(/"([A-F])"/)[1]; const html = els.app._h || ''; if (!html.includes('data-opt="' + L + '"')) return null; const e = new El('opt'); e.dataset.opt = L; return e; }
    if (sel === '#opts .opt[data-opt="A"]') return new El('opt');
    return new El('q');
  },
  querySelectorAll(sel) { if (sel === '.opt-row') { if (els.tabBody) return els.tabBody.querySelectorAll('.opt-row'); if (els.app) return els.app.querySelectorAll('.opt-row'); } if (sel === '#rndTopics input:checked' && els.modalBox) return els.modalBox.querySelectorAll(sel); const gm = sel.match(/^#(rndTopics|rndGroups|exGroups) input(:checked)?$/); if (gm && els.modalBox) { const h = els.modalBox._h || ''; const at = h.indexOf('id="' + gm[1] + '"'); if (at < 0) return []; const chunk = h.slice(at); const out = []; const re = /<input[^>]*value="([^"]+)"[^>]*>/g; let m2; while ((m2 = re.exec(chunk))) { if (gm[2] && !/checked/.test(m2[0])) continue; out.push({ value: m2[1] }); } return out; } if (els.modalBox) { const r1 = els.modalBox.querySelectorAll(sel); if (r1.length) return r1; } if (els.app) return els.app.querySelectorAll(sel); return []; }, createElement() { return new El('tmp'); },
  addEventListener(t, f) { handlers['doc:' + t] = f; },
};
globalThis.window = { addEventListener(t, f) { handlers['win:' + t] = f; }, scrollTo() {}, QUIZ_BANKS: [] };
globalThis.location = { _h: '#/home', get hash() { return this._h; }, set hash(v) { if (this._h === v) return; this._h = v; if (handlers['win:hashchange']) handlers['win:hashchange'](); } };
globalThis.confirm = () => true; globalThis.alert = () => {};
globalThis.indexedDB = undefined;
const URL = { createObjectURL: () => '', revokeObjectURL() {} }; globalThis.URL = URL; globalThis.Blob = class { };

for (const f of ['bank-shigang.js', 'bank-python.js', 'bank-gongan.js', 'bank-gongan-xxt.js', 'bank-xinli.js', 'bank-junshi.js', 'study-gongan.js']) new Function(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'))();

const results = [];
function check(name, cond, extra) { results.push([cond ? 'PASS' : 'FAIL', name, cond ? '' : String(extra === undefined ? '' : extra)]); }
const app = () => els.app._h || '';
const tab = () => els.tabBody._h || '';
const key = k => handlers['doc:keydown']({ key: k, target: { tagName: 'BODY' }, preventDefault() {} });
const T = () => globalThis.__T;
const S = () => T().getS();
const tick = () => new Promise(r => setTimeout(r, 20));
// 与浏览器一致：hash 相同不触发 hashchange；但 go() 表示“主动导航”，同页也强制重绘
function go(h) { if (location.hash === h) { location._h = h; if (handlers['win:hashchange']) handlers['win:hashchange'](); } else location.hash = h; }
function setSession(ids, mode) { const st = T().bankState(S().current); st.session = { mode: mode || 'order', topic: '', ids, i: 0, results: {}, startAt: Date.now() }; }

(async () => {
  new Function(appSrc)();
  await tick();

  // 1. 启动与首页
  check('启动后状态已建立', !!S() && S().v === 3);
  check('首页渲染题库名与 180 题', app().includes('中国近现代史纲要') && app().includes('共 180 题'), app().slice(0, 200));
  check('首页渲染 12 个专题卡片', (app().match(/class="card tcard"/g) || []).length === 12);
  check('题库下拉包含六个题库', (els.bankSelect._h.match(/<option/g) || []).length === 6, els.bankSelect._h);
  check('顶栏显示保存状态', els.saveState._h.includes('数据已保存在本机'), els.saveState._h);
  check('localStorage 写入主存储与镜像', !!store['quiz-hub-v2'] && !!store['quiz-hub-v2-mirror']);
  check('无做题记录时显示备份提示', app().includes('还没有这个题库的做题记录'));

    // 2. 随机练习（首页按钮不能把点击事件当题型）
  els.btnRandom.click();
  check('首页随机练习弹出设置', els.modalBox._h.includes('随机练习') && els.modalBox._h.includes('题量'), els.modalBox._h.slice(0, 120));
  const rndTopicsChunk = els.modalBox._h.slice(els.modalBox._h.indexOf('id="rndTopics"'));
  check('随机练习默认包含全部专题', (rndTopicsChunk.match(/type="checkbox"/g) || []).length === 12, (rndTopicsChunk.match(/type="checkbox"/g) || []).length);
  check('随机练习可按题型组筛选', els.modalBox._h.includes('id="rndGroups"') && els.modalBox._h.includes('单选题') && els.modalBox._h.includes('不定项选择题'), els.modalBox._h.slice(0, 200));
  check('随机练习题量下拉显示 180 题', els.modalBox._h.includes('全部（180 题）'), els.modalBox._h.match(/全部（[^）]*）/));
  values.rndCount = '10'; els.mOk.click();
  check('随机练习开始 10 题', !!S().banks.shigang.session && S().banks.shigang.session.ids.length === 10, JSON.stringify(S().banks.shigang.session && S().banks.shigang.session.ids.length));
  check('随机练习进入练习页', location.hash === '#/practice' && app().includes('第 1 / 10 题'), app().slice(0, 80));

  // 3. 专题页按题型随机（同样不能把事件当参数）
  go('#/topic/' + encodeURIComponent('专题一'));
  const rndBtn = els.app.querySelectorAll('[data-random]')[0];
  check('专题页渲染随机按钮', !!rndBtn, 'no data-random');
  rndBtn.click();
  check('专题随机只含该题型', els.modalBox._h.includes('随机练习 · 单选') && els.modalBox._h.includes('全部（10 题）'), els.modalBox._h.slice(0, 100));
  values.rndCount = '0'; els.mOk.click();
  check('专题随机全部 10 题', S().banks.shigang.session.ids.length === 10 && S().banks.shigang.session.topic === '专题一');
  S().banks.shigang.session = null;

  // 4. 专题页
  go('#/topic/' + encodeURIComponent('专题一'));
  check('专题页渲染题型分区', app().includes('顺序练习') && app().includes('单选') && app().includes('15 题'));

  // 3. 单选练习
  const sg = T().questions();
  const t1 = sg.filter(q => q.topic === '专题一').map(q => q.id);
  setSession(t1); go('#/practice');
  check('练习页显示第一题与进度', app().includes('中国近现代史的时限是') && app().includes('第 1 / 15 题'));
  key('A');   // 正确答案 D，故意答错
  check('答错后同屏显示结果、正确答案与解析', app().includes('回答错误') && app().includes('正确答案</div><div class="ab-main">D') && app().includes('class="analysis"'), app().slice(0, 300));
  check('解析标注 AI 编写', app().includes('AI 编写，可修改'));
  check('错题自动收录', S().banks.shigang.wrong['T01-S01'] && S().banks.shigang.wrong['T01-S01'].streak === 0);
  check('答错后下一题按钮可用', els.btnNext._d === false);
  key('Enter');
  check('回车进入下一题', app().includes('第 2 / 15 题'));
  key('C');
  check('单选答对显示回答正确', app().includes('回答正确'));
  const q1 = T().byId('T01-S01');
  T().recordResult(q1, true); check('错题答对一次计数为 1', S().banks.shigang.wrong['T01-S01'].streak === 1);
  T().recordResult(q1, false); check('中途答错重新计数', S().banks.shigang.wrong['T01-S01'].streak === 0);
  T().recordResult(q1, true); T().recordResult(q1, true);
  check('连续答对两次后自动移出', !S().banks.shigang.wrong['T01-S01']);
  els.btnFav.click();
  check('收藏写入状态', !!S().banks.shigang.fav['T01-S02']);

  // 4. 多选
  setSession(['T02-M01']); go('#/practice');
  check('多选显示提交按钮', app().includes('提交答案') && app().includes('id="btnSubmit" disabled'));
  key('A'); key('C');
  check('多选选择后提交可用', els.btnSubmit._d === false);
  key('Enter');
  check('多选提交后判定并显示答案', app().includes('回答错误') && app().includes('A B C'));
  key('Enter');
  check('练习完成显示结果页', app().includes('本次练习完成') && app().includes('本轮错题（1）'));
  check('完成页提供重做本轮错题', app().includes('重做本轮错题'));
  // 结果页“重做本轮错题”：hash 仍是 #/practice，必须自己重绘，不能点了没反应
  els.btnRedoWrong.click();
  check('结果页重做本轮错题立即开练', app().includes('第 1 / 1 题') && !app().includes('本次练习完成'), app().slice(0, 120));
  check('重做错题模式为 wrong', S().banks.shigang.session.mode === 'wrong' && S().banks.shigang.session.ids.length === 1, JSON.stringify(S().banks.shigang.session.mode));
  els.btnHome.click();
  check('返回首页后结束会话', S().banks.shigang.session === null && location.hash === '#/home');

  // 5. 错题本 / 收藏 / 背题
  go('#/wrong');
  check('错题本页面列出 T02-M01', app().includes('错题本') && app().includes('鸦片战争成为中国近代史的起点'), app().slice(0, 200));
  const rm = els.app.querySelectorAll('[data-remove]')[0]; rm.click();
  check('手动移出错题本', !S().banks.shigang.wrong['T02-M01']);
  go('#/fav');
  check('收藏页列出 T01-S02', app().includes('收藏题') && app().includes('1 题') && app().includes(T().byId('T01-S02').stem.slice(0, 10)));
  go('#/recite');
  check('背题页显示答案与解析', app().includes('答案：') && app().includes('class="analysis"'));
  values.reciteHide = true; els.reciteHide.checked = true;
  els.reciteHide.onchange({ target: { checked: true } });
  check('自测模式隐藏答案', app().includes('显示答案') && !app().includes('class="analysis"'));
  const show = els.app.querySelectorAll('[data-show]')[0]; show.click();
  check('点击显示答案', app().includes('class="analysis"'));
  els.reciteHide.onchange({ target: { checked: false } });

  // 6. 模拟考试
  go('#/home'); els.btnExam.click();
  check('考试设置弹窗', els.modalBox._h.includes('模拟考试设置'));
  values.ex_single = '15'; values.ex_multi = '5'; values.ex_judge = '0'; values.exMin = '30';
  els.mOk.onclick();
  const ex = S().banks.shigang.exam;
  check('考试生成 20 题', ex.ids.length === 20 && ex.counts.single === 15 && ex.counts.multi === 5, JSON.stringify(ex.counts));
  check('考试中不显示答案', app().includes('交卷') && !app().includes('回答正确'));
  els.app.querySelectorAll('#opts .opt')[0].onclick();
  check('考试作答记录', Object.keys(S().banks.shigang.exam.picked).length === 1);
  els.btnHandIn.click();
  check('交卷后显示成绩与回顾', app().includes('模拟考试成绩') && app().includes('逐题回顾') && S().banks.shigang.exam.submitted);
  check('考试结果包含同屏答案', app().includes('class="answer-box"') && app().includes('class="analysis"'));

  // 7. 切换到 Python 题库
  T().setBank('python'); go('#/home');
  check('切换题库后首页为 Python 题库', app().includes('Python') && app().includes('共 370 题'), app().slice(0, 200));
  const py = T().questions();
  check('Python 题库题型统计', ['single', 'judge', 'blank', 'code'].every(t => py.some(q => q.type === t)) && !py.some(q => q.type === 'multi'));

  // 判断题
  const jq = py.find(q => q.type === 'judge');
  setSession([jq.id, jq.id]); go('#/practice');
  check('判断题显示正确/错误', app().includes('判断下列说法是否正确') && (app().match(/judge-opt/g) || []).length === 2);
  key(jq.answer === 'T' ? 'A' : 'B');
  check('判断题答对', app().includes('回答正确'));

  // 填空题
  const bq = py.find(q => q.type === 'blank');
  setSession([bq.id]); go('#/practice');
  check('填空题显示输入框', app().includes('id="blankInput"'));
  const ansAlt = (bq.answer && bq.answer[0]) || bq.answerText;
  els.blankInput.value = '   ' + ansAlt.toUpperCase() + ' ';
  els.btnBlankSubmit.onclick();
  check('填空自动判对（忽略大小写空格）', app().includes('回答正确'), app().slice(0, 200));
  setSession([bq.id]); go('#/practice');
  els.blankInput.value = '完全不同的答案'; els.btnBlankSubmit.onclick();
  check('填空不一致时进入自评', app().includes('未能自动判定') && app().includes('我答对了'));
  els.btnSelfBad.onclick();
  check('自评答错计入错题本', app().includes('回答错误') && !!S().banks.python.wrong[bq.id]);

  // 代码题
  const cq = py.find(q => q.type === 'code');
  setSession([cq.id]); go('#/practice');
  check('代码题显示编辑器与题目描述', app().includes('id="codeArea"') && app().includes('class="kv"'));
  els.btnReveal.onclick();
  check('参考代码与自评按钮出现', !!document.getElementById('btnCodeOk') && app().includes('参考代码') && app().includes('请对照参考代码自评'));
  document.getElementById('btnCodeOk').onclick();
  check('自评已掌握计入正确', S().banks.python.session.results[cq.id].correct === true);

  // 8. 批量导入：简洁格式
  const sample = `# 专题十四
一、单选题
1.测试单选题（ B ）。
A.选项一
B.选项二
C.选项三
D.选项四
2.测试多选题（ A,C ）。
A.选项一
B.选项二
C.选项三
D.选项四
3.测试答案在末尾的题目（　　）。
A.选项一
B.选项二
C.选项三
D.选项四
答案：A,B,D
4.缺少答案的题目（　　）。
A.选项一
B.选项二
判断题
1.Python 是解释型语言。
答案：正确
解析：Python 由解释器逐行执行。
2.列表是不可变对象。
答案：错误
填空题
1.表达式 3 and 5 的值为____。
答案：5
2.文件后缀名____。
答案：.py 或 py
代码题
1.求两数之和
描述：输入两个整数，输出它们的和
参考代码：
a, b = map(int, input().split())
print(a + b)
2.输出 Hello
参考代码：
print("Hello")
`;
  const imp = T().parseImport(sample, '专题一', 'single');
  check('简洁格式解析出 10 题', imp.questions.length === 10, JSON.stringify(imp.errors));
  check('题型识别', imp.questions.map(q => q.type).join(',') === 'single,multi,multi,single,judge,judge,blank,blank,code,code', imp.questions.map(q => q.type).join(','));
  check('单选/多选答案识别', imp.questions[0].answer.join('') === 'B' && imp.questions[1].answer.join('') === 'AC' && imp.questions[2].answer.join('') === 'ABD');
  check('题干括号答案清理', imp.questions[0].stem === '测试单选题（　　）。', imp.questions[0].stem);
  check('专题识别', imp.questions[0].topic === '专题十四' && imp.questions[4].topic === '专题十四');
  check('判断题答案与解析', imp.questions[4].answer === 'T' && imp.questions[4].analysis.includes('解释器') && imp.questions[5].answer === 'F');
  check('填空题多种写法', imp.questions[6].answer.join('|') === '5' && imp.questions[7].answer.join('|') === '.py|py');
  check('代码题参考代码与描述', imp.questions[8].refCode.includes('map(int') && imp.questions[8].desc.length === 1 && imp.questions[9].refCode === 'print("Hello")', imp.questions[8].refCode + ' / ' + imp.questions[9].refCode);
  check('错误提示第 4 题', imp.errors.length === 1 && imp.errors[0].includes('第 4 题'), JSON.stringify(imp.errors));

  // 9. 批量导入：带解析的表格格式
  const md = `# 作业一：Python 基础
## 单选题
### 单选题 1. 下面哪个是合法的变量名（　　）。
| A | 1var |
| B | _name |
| C | var-name |
| D | class |
正确答案：B
解析：标识符不能以数字开头，不能含连字符，class 是关键字。
## 判断题
### 判断题 1. Python 是解释型语言。
正确答案：正确
解析：Python 代码由解释器逐行执行。
## 代码题
### 代码题 1. 两数之和（分值：10）
| 完整题目 |
| :--- |
| 输入两个整数，输出它们的和 |
- 样例输入：1 2
- 样例输出：3
正确答案：
解析：使用 map 函数读取输入。
参考代码：
| 参考代码 |
| :--- |
| a, b = map(int, input().split()) |
| print(a + b) |`;
  const imp2 = T().parseImport(md, '默认', 'single');
  check('表格格式解析出 3 题', imp2.questions.length === 3, JSON.stringify(imp2.errors));
  check('表格格式题型与答案', imp2.questions[0].type === 'single' && imp2.questions[0].answer.join('') === 'B' && imp2.questions[0].options[1] === '_name', JSON.stringify(imp2.questions[0]));
  check('表格格式专题与解析', imp2.questions[0].topic === '作业一' && imp2.questions[0].analysis.includes('关键字'));
  check('表格格式代码题', imp2.questions[2].type === 'code' && imp2.questions[2].score === '10' && imp2.questions[2].refCode.includes('print(a + b)') && imp2.questions[2].desc.length === 2, JSON.stringify(imp2.questions[2]));

  // 10. 题库管理
  go('#/manage');
  check('题库管理页题目列表', tab().includes('全部专题') && tab().includes('<table'));
  values.fType = 'code'; els.fType.onchange({ target: { value: 'code' } });
  check('按题型筛选代码题', tab().includes('36 题'), tab().match(/\d+ 题/));
  values.fType = ''; els.fType.onchange({ target: { value: '' } });
  // 导入到当前题库
  els.app.querySelectorAll('[data-tab]') ; // 占位
  go('#/manage');
  // 切到批量导入 tab
  const tabs = els.app.querySelectorAll('[data-tab]'); tabs.find(t => t.dataset.tab === 'import').click();
  check('批量导入页渲染', tab().includes('批量导入题目') && tab().includes('id="impText"'));
  values.impText = sample; values.impNewTopic = ''; values.impTopic = '作业一'; values.impType = 'single';
  document.getElementById('btnPreview').onclick();
  check('预览解析结果', document.getElementById('impInfo').textContent.includes('识别到 10 题'));
  const skipDupEl = document.getElementById('impSkipDup');
  skipDupEl._explicit = true;
  skipDupEl.checked = false;
  document.getElementById('btnImport').onclick();
  check('关闭重复跳过后导入自定义题目 10 题', S().banks.python.custom.length === 10 && tab().includes('测试单选题'), JSON.stringify({ n: S().banks.python.custom.length, has: tab().includes('测试单选题') }));
  // 编辑内置题
  const ed = els.tabBody.querySelectorAll('[data-edit]')[0]; const edId = ed.dataset.edit; ed.click();
  check('编辑页打开', tab().includes('编辑题目') && tab().includes('id="eStem"'));
  values.eAnalysis = '我修改的解析'; values.rchk0 = true; values.eStem = T().byId(edId).stem; values.eTopic = T().byId(edId).topic; values.eType = 'single'; document.getElementById('btnSave').onclick();
  const ovId = Object.keys(S().banks.python.overrides)[0]; console.log('OV', JSON.stringify(Object.keys(S().banks.python.overrides)), S().banks.python.custom.length);
  check('内置题修改保存为覆盖', !!ovId && S().banks.python.overrides[ovId].analysis === '我修改的解析' && T().byId(ovId).analysis === '我修改的解析');
  check('覆盖后内置原题未被篡改', window.QUIZ_BANKS[1].questions.find(q => q.id === ovId).analysis !== '我修改的解析');
  // 删除与恢复
  go('#/manage'); const dl = els.tabBody.querySelectorAll('[data-del]')[0]; const dlId = T().questions()[0].id; dl.click();
  check('删除内置题后从列表消失', !!S().banks.python.deleted[dlId] && T().questions().length === 370 + 10 - 1);
  check('已删除列表可恢复', tab().includes('已删除的题目'));
  els.tabBody.querySelectorAll('[data-restore]')[0].click();
  check('恢复删除', !S().banks.python.deleted[dlId]);
  // 新建题库
  go('#/manage'); els.app.querySelectorAll('[data-tab]').find(t => t.dataset.tab === 'banks').click();
  values.newBankName = '测试题库'; els.btnNewBank.onclick();
  check('新建空题库并切换', S().userBanks.length === 1 && S().current === S().userBanks[0].id && (els.bankSelect._h.match(/<option/g) || []).length === 7, (els.bankSelect._h.match(/<option/g) || []).length);
  go('#/home');
  check('空题库首页提示', app().includes('当前没有题库') || app().includes('共 0 题'), app().slice(0, 120));
  go('#/manage'); els.app.querySelectorAll('[data-tab]').find(t => t.dataset.tab === 'banks').click();
  els.tabBody.querySelectorAll('[data-delbank]')[0].click();
  check('删除题库', S().userBanks.length === 0 && S().current === 'shigang');
  T().setBank('python'); T().save();

  // 10.5 公安法制基础题库（从网页应用抓取后并入）
  T().setBank('gongan'); go('#/home');
  check('首页为公安法制基础题库', app().includes('公安法制基础') && app().includes('共 142 题'), app().slice(0, 160));
  const ga = T().questions();
  check('公安题库含六种题型', ['judge', 'single', 'multi', 'short', 'essay', 'case'].every(t => ga.some(q => q.type === t)), JSON.stringify(ga.map(q => q.type).join(',')));
  setSession(['GA-Q01']); go('#/practice');
  check('主观题显示作答框和查看参考答案', app().includes('id="essayArea"') && app().includes('查看参考答案'), app().slice(0, 200));
  els.btnReveal.click();
  check('主观题对照参考答案与自评按钮', app().includes('参考答案') && app().includes('id="btnEssayOk"'), app().slice(0, 400));
  els.btnEssayOk.click();
  check('主观题自评已掌握计入统计', S().banks.gongan.stats['GA-Q01'] && S().banks.gongan.stats['GA-Q01'].c === 1, JSON.stringify(S().banks.gongan.stats['GA-Q01']));
  check('主观题作答后同屏显示参考答案', app().includes('class="answer-box"') && app().includes('宪法是公民权利的保障书'), app().slice(0, 300));
  setSession(['GA-C01']); go('#/practice');
  check('案例题渲染案情与设问', app().includes('帕尔默') && app().includes('（3）'), app().slice(0, 300));
  S().banks.gongan.session = null;

  // GA-M19 据 2026-12-29 学习通新卷修订为五选项 ABCDE（主库不并入新题，仅保留该答案修正）
  const m19 = T().byId('GA-M19');
  check('GA-M19 为五选项 ABCDE 且标注 AI 修订', m19 && m19.options.length === 5 &&
    m19.answer.join('') === 'ABCDE' && m19.analysisAI === true && m19.analysis.includes('党内法规体系'),
    JSON.stringify(m19 && [m19.options.length, m19.answer, m19.analysisAI]));

  // 10.6 公安法制基础学习通（7 套练习 + 宪法/警察法学专题 + 2027-01 补录，独立题库）
  T().setBank('gongan-xxt'); go('#/home');
  check('首页为公安法制基础学习通', app().includes('公安法制基础学习通') && app().includes('共 158 题'), app().slice(0, 160));
  check('学习通题库 12 个专题（7 套 + 宪法/警察法 + 3 个补录专题）', (app().match(/class="card tcard"/g) || []).length === 12, (app().match(/class="card tcard"/g) || []).length);
  const xx = T().questions();
  check('学习通题库只有单选与多选', xx.every(q => q.type === 'single' || q.type === 'multi'), xx.map(q => q.type).filter(t => t !== 'single' && t !== 'multi').join(','));
  check('学习通题库单选 94 多选 64', xx.filter(q => q.type === 'single').length === 94 && xx.filter(q => q.type === 'multi').length === 64,
    xx.filter(q => q.type === 'single').length + '/' + xx.filter(q => q.type === 'multi').length);
  check('学习通题号均为 XXT 前缀且与公安题库不重复', xx.every(q => /^XXT\d+-[SM]\d{2}$/.test(q.id)) && xx.every(q => ga.every(g => g.id !== q.id)),
    xx.filter(q => !/^XXT/.test(q.id)).map(q => q.id).join(','));
  check('学习通题库每题都有解析', xx.every(q => q.analysis && q.analysis.length >= 10), xx.filter(q => !q.analysis).map(q => q.id).join(','));
  check('学习通 AI 补写的解析有标记（65 + 2027-01 新增 50）', xx.filter(q => q.analysisAI).length === 115, xx.filter(q => q.analysisAI).length);
  check('宪法学 15 题、警察法学 20 题',
    xx.filter(q => q.topic === '宪法学').length === 15 && xx.filter(q => q.topic === '警察法学').length === 20,
    '宪法=' + xx.filter(q => q.topic === '宪法学').length + ' 警察法=' + xx.filter(q => q.topic === '警察法学').length);
  check('原有题使用 XXT8/XXT9 编号', xx.filter(q => q.topic === '宪法学').every(q => /^XXT8-/.test(q.id)) &&
    xx.filter(q => q.topic === '警察法学').every(q => /^XXT9-/.test(q.id)));
  const cnt = name => xx.filter(q => q.topic === name).length;
  check('2027-01 补录三专题：法理多选 15 / 宪法二 24 / 警察二 14',
    cnt('法理学多选加练') === 15 && cnt('宪法学（二）') === 24 && cnt('警察法学（二）') === 14,
    '法理加练=' + cnt('法理学多选加练') + ' 宪法二=' + cnt('宪法学（二）') + ' 警察二=' + cnt('警察法学（二）'));
  check('补录题使用 XXT10/XXT11/XXT12 编号',
    xx.filter(q => q.topic === '法理学多选加练').every(q => /^XXT10-/.test(q.id)) &&
    xx.filter(q => q.topic === '宪法学（二）').every(q => /^XXT11-/.test(q.id)) &&
    xx.filter(q => q.topic === '警察法学（二）').every(q => /^XXT12-/.test(q.id)));
  const rd = xx.find(q => q.id === 'XXT11-M01');
  check('原卷无答案的人大代表题按 AI 研判 CD 且显式标注',
    rd && rd.answer.join('') === 'CD' && rd.analysisAI === true && /AI 研判/.test(rd.analysis),
    rd ? rd.answer.join('') : '缺失');
  go('#/topic/' + encodeURIComponent('第 1 套'));
  check('学习通专题页显示单选与多选', app().includes('第 1 套') && app().includes('单选') && app().includes('多选'), app().slice(0, 200));
  go('#/topic/' + encodeURIComponent('警察法学'));
  check('警察法学专题页可打开并显示题目', app().includes('警察法学') && app().includes('单选'), app().slice(0, 200));
  go('#/topic/' + encodeURIComponent('宪法学（二）'));
  check('宪法学（二）补录专题页可打开并显示题目', app().includes('宪法学（二）') && app().includes('单选'), app().slice(0, 200));
  S().banks['gongan-xxt'].session = null;

  // 10.7 大学心理学客观题（35 单选 + 39 多选，红色标注答案）
  T().setBank('xinli'); go('#/home');
  check('首页为大学心理学客观题', app().includes('大学心理学客观题') && app().includes('共 74 题'), app().slice(0, 160));
  check('心理学题库两个专题', (app().match(/class="card tcard"/g) || []).length === 2, (app().match(/class="card tcard"/g) || []).length);
  const xl = T().questions();
  check('心理学题库只有单选与多选', xl.every(q => q.type === 'single' || q.type === 'multi'), xl.map(q => q.type).filter(t => t !== 'single' && t !== 'multi').join(','));
  check('心理学题库单选 35 多选 39', xl.filter(q => q.type === 'single').length === 35 && xl.filter(q => q.type === 'multi').length === 39,
    xl.filter(q => q.type === 'single').length + '/' + xl.filter(q => q.type === 'multi').length);
  check('心理学题号均为 XL 前缀且不与其他库冲突', xl.every(q => /^XL-[SM]\d{2}$/.test(q.id)) && xl.every(q => ga.every(g => g.id !== q.id)));
  const xlM02 = T().byId('XL-M02');
  check('心理学支持 6 选项多选题', xlM02 && xlM02.options.length === 6 && xlM02.answer.join('') === 'ABDEF', JSON.stringify(xlM02 && [xlM02.options.length, xlM02.answer]));
  check('心理学每题答案合法', xl.every(q => q.answer.length >= 1 && q.answer.every(a => a.charCodeAt(0) - 65 < q.options.length) &&
    (q.type === 'multi' ? q.answer.length >= 2 : q.answer.length === 1)), xl.filter(q => !q.answer.length).map(q => q.id).join(','));
  check('心理学每题都有解析', xl.every(q => q.analysis && q.analysis.length >= 12), xl.filter(q => !q.analysis || q.analysis.length < 12).map(q => q.id).join(','));
  check('心理学解析全部为 AI 补写标记', xl.filter(q => q.analysisAI === true).length === 74, xl.filter(q => q.analysisAI !== true).length);
  check('心理学存疑题 XL-S33 保留争议说明', (T().byId('XL-S33').analysis || '').includes('心境') && (T().byId('XL-S33').analysis || '').includes('以任课教师'), T().byId('XL-S33').analysis);
  go('#/topic/' + encodeURIComponent('多选题'));
  check('心理学专题页显示多选统计', app().includes('多选题') && app().includes('39'), app().slice(0, 200));
  S().banks.xinli.session = null;

  // 10.8 军事理论题库（5 套测验 + 写作题：103 单选 + 51 多选 + 50 判断 + 3 写作；原 200 题为 AI 解析，2027-01-01 据 HTML 补录 7 题）
  T().setBank('junshi'); go('#/home');
  check('首页为军事理论题库', app().includes('军事理论题库') && app().includes('共 207 题'), app().slice(0, 160));
  check('军事题库 6 个专题（5 套 + 写作题）', (app().match(/class="card tcard"/g) || []).length === 6, (app().match(/class="card tcard"/g) || []).length);
  const js = T().questions();
  check('军事题库题型为单选多选判断写作', js.every(q => ['single', 'multi', 'judge', 'essay'].includes(q.type)), js.map(q => q.type).filter(t => !['single', 'multi', 'judge', 'essay'].includes(t)).join(','));
  check('军事题库单选103多选51判断50写作3',
    js.filter(q => q.type === 'single').length === 103 && js.filter(q => q.type === 'multi').length === 51 && js.filter(q => q.type === 'judge').length === 50 && js.filter(q => q.type === 'essay').length === 3,
    ['single', 'multi', 'judge', 'essay'].map(t => t + '=' + js.filter(q => q.type === t).length).join('/'));
  check('军事题号均为 JS 前缀且不与公安库冲突', js.every(q => /^JS-[SMJE]\d{3}$/.test(q.id)) && js.every(q => ga.every(g => g.id !== q.id)));
  check('军事判断题无选项且答案为 T/F', js.filter(q => q.type === 'judge').every(q => !q.options && ['T', 'F'].includes(q.answer)),
    JSON.stringify(js.filter(q => q.type === 'judge').find(q => q.options || !['T', 'F'].includes(q.answer))));
  check('军事选择题答案合法', js.filter(q => ['single', 'multi'].includes(q.type)).every(q => Array.isArray(q.answer) && q.answer.length >= 1 &&
    q.answer.every(a => a.charCodeAt(0) - 65 < q.options.length) && (q.type === 'multi' ? q.answer.length >= 2 : q.answer.length === 1)),
    js.filter(q => ['single', 'multi'].includes(q.type) && (!q.answer || !q.answer.length)).map(q => q.id).join(','));
  check('军事写作题参考答案完整且 answer 为空数组', js.filter(q => q.type === 'essay').every(q => Array.isArray(q.answer) && q.answer.length === 0 && q.answerText && q.answerText.length > 30 && q.analysis),
    js.filter(q => q.type === 'essay').map(q => q.id + ':' + (q.answerText || '').length).join(','));
  check('军事题库每题都有解析', js.every(q => q.analysis && q.analysis.length >= 12), js.filter(q => !q.analysis || q.analysis.length < 12).map(q => q.id).join(','));
  const htmlAdded = ['JS-S101', 'JS-S102', 'JS-S103', 'JS-M051', 'JS-E001', 'JS-E002', 'JS-E003'];
  check('军事原 200 题保留 AI 标记且 HTML 补录 7 题不打 AI 标记',
    js.filter(q => q.analysisAI === true).length === 200 &&
    htmlAdded.every(id => { const q = js.find(x => x.id === id); return q && q.analysisAI !== true; }),
    'AI=' + js.filter(q => q.analysisAI === true).length + '; 误标=' + htmlAdded.filter(id => { const q = js.find(x => x.id === id); return q && q.analysisAI === true; }).join(','));
  check('军事 HTML 补录题号与写作专题齐全',
    htmlAdded.every(id => js.some(q => q.id === id)) && js.filter(q => q.topic === '写作题').length === 3,
    htmlAdded.filter(id => !js.some(q => q.id === id)).join(','));
  go('#/topic/' + encodeURIComponent('第 1 套'));
  check('军事专题页显示套题与题型', app().includes('第 1 套') && app().includes('单选'), app().slice(0, 200));
  go('#/topic/' + encodeURIComponent('写作题'));
  check('军事写作题专题页可打开', app().includes('写作题'), app().slice(0, 160));
  S().banks.junshi.session = null;
  T().setBank('gongan'); T().save();

  // 题型组筛选：随机练习只选大题类
  go('#/home'); els.btnRandom.click();
  check('公安题库随机练习出现四组题型', ['单选题', '不定项选择题', '判断题', '大题类'].every(n => els.modalBox._h.includes(n)), els.modalBox._h.slice(0, 300));
  els.modalBox._h = els.modalBox._h.replace('value="single" checked', 'value="single"').replace('value="multi" checked', 'value="multi"').replace('value="judge" checked', 'value="judge"');
  values.rndCount = '0'; els.mOk.click();
  var sids = S().banks.gongan.session.ids;
  check('只选大题类时全部为主观题', sids.length === 35 && sids.every(id => ['blank', 'short', 'essay', 'case', 'code'].indexOf(T().byId(id).type) >= 0), sids.length);
  S().banks.gongan.session = null;

  // 考试按题型组抽题，大题交卷后自评计分
  go('#/home'); els.btnExam.click();
  check('考试设置出现题型组与大题入口', els.modalBox._h.includes('id="exGroups"') && els.modalBox._h.includes('大题类') && els.modalBox._h.includes('ex_short'), els.modalBox._h.slice(0, 300));
  els.modalBox._h = els.modalBox._h.replace('value="single" checked', 'value="single"').replace('value="multi" checked', 'value="multi"').replace('value="judge" checked', 'value="judge"');
  values.ex_short = '1'; values.ex_essay = '0'; values.ex_case = '0'; values.ex_single = '0'; values.ex_multi = '0'; values.ex_judge = '0'; values.exMin = '30';
  els.mOk.onclick();
  const ge = S().banks.gongan.exam;
  check('考试可以只抽一道简答', !!ge && ge.ids.length === 1 && T().byId(ge.ids[0]).type === 'short', JSON.stringify(ge && ge.counts));
  ge.text[ge.ids[0]] = '宪法是根本法，是公民权利的保障书。';
  els.btnHandIn.click();
  check('大题交卷后进入待自评', app().includes('待自评') && app().includes('data-self="ok"'), app().slice(0, 300));
  els.app.querySelectorAll('[data-self]')[0].click();
  check('大题自评答对计入总分', S().banks.gongan.exam.result.score === 6 && app().includes('自评答对'), JSON.stringify(S().banks.gongan.exam.result));
  S().banks.gongan.exam = null;

  // ===== 学习模式 =====
  go('#/study');
  check('学习模式渲染 8 个专题', app().includes('学习进度') && app().includes('0 / 8 专题') && app().includes('宪法与宪法制度'), app().slice(0, 160));
  check('有讲义的专题渲染术语与导图', app().includes('宪法的最高法律效力') && app().includes('<svg') && app().includes('思维导图'), '');
  var chBtns = els.app.querySelectorAll('.snav-ch');
  chBtns[2].click();
  check('切换专题后标题跟着变', app().includes('法律规则与法律原则') && app().includes('规则是'), app().slice(0, 160));
  document.getElementById('btnMarkDone').click();
  check('标记学完后进度与状态都更新', app().includes('1 / 8 专题') && !!S().banks.gongan.study.done['法律规则与法律原则'], JSON.stringify(S().banks.gongan.study));
  var mq = els.app.querySelectorAll('.mq-o')[0]; var mqId = mq.dataset.id; mq.click();
  var mqFt = document.getElementById('mqft-' + mqId);
  check('本章自测点选项后给出判分与解析', !!mqFt && /正确答案/.test(mqFt.innerHTML) && /(答对|答错)/.test(mqFt.innerHTML), mqFt ? mqFt.innerHTML.slice(0, 80) : 'no ft');

  // ===== 无讲义题库自动降级 =====
  T().setBank('shigang'); T().save(); go('#/study');
  check('没有讲义时降级为题目解析页', app().includes('这个专题还没有讲义') && app().includes('data/study/shigang.json') && app().includes('本章自测'), app().slice(0, 160));
  T().setBank('gongan'); T().save();

  // ===== 外观设置 =====
  check('默认外观为浅色 + 靛蓝 + 标准字号', document.documentElement.dataset.theme === 'light' && document.documentElement.dataset.accent === 'indigo' && document.documentElement.dataset.fs === 'm', JSON.stringify(document.documentElement.dataset));
  els.btnTheme.click();
  check('外观弹窗包含四组选项', els.modalBox._h.includes('跟随系统') && els.modalBox._h.includes('强调色') && els.modalBox._h.includes('字号') && els.modalBox._h.includes('动效'), '');
  els.modalBox.querySelectorAll('[data-tmode]').filter(b => b.dataset.tmode === 'dark')[0].click();
  check('切深色后根属性与本地副本同步', document.documentElement.dataset.theme === 'dark' && JSON.parse(localStorage.getItem('quiz-hub-theme')).mode === 'dark', document.documentElement.dataset.theme);
  els.modalBox.querySelectorAll('[data-taccent]').filter(b => b.dataset.taccent === 'plum')[0].click();
  check('切强调色写入 state', document.documentElement.dataset.accent === 'plum' && S().ui.theme.accent === 'plum', JSON.stringify(S().ui.theme));

  T().setBank('python'); T().save();
  // 11. 持久化：用同一存储重新启动
  const before = { wrong: Object.keys(S().banks.python.wrong).length, custom: S().banks.python.custom.length, ov: Object.keys(S().banks.python.overrides).length, fav: Object.keys(S().banks.shigang.fav).length };
  for (const k in els) delete els[k];
  new Function(appSrc)();
  await tick();
  const S2 = T().getS();
  check('重新启动后错题本保留', Object.keys(S2.banks.python.wrong).length === before.wrong);
  check('重新启动后自定义题、修改、收藏保留', S2.banks.python.custom.length === before.custom && Object.keys(S2.banks.python.overrides).length === before.ov && Object.keys(S2.banks.shigang.fav).length === before.fav);
  go('#/home'); await tick();
  check('重新启动后题库选择恢复', S2.current === 'python' && app().includes('Python 程序设计') && /共 \d+ 题/.test(app()), S2.current);

  // 11.5 状态迁移、错题归档、题目包合并与去重
  const migrated = T().migrateState({
    v: 2, current: 'shigang',
    banks: { shigang: { stats: { OLD1: { d: 3, c: 1 } }, wrong: { OLD1: { streak: 1, at: 100 } } } }
  });
  check('v2 状态自动迁移到 v3 并补全字段', migrated && migrated.v === 3 && migrated.banks.shigang.mastered && Array.isArray(migrated.banks.shigang.custom), JSON.stringify(migrated && migrated.v));
  check('旧错题根据累计答题记录补全累计错误次数', migrated.banks.shigang.wrong.OLD1.wrongCount === 1 && migrated.banks.shigang.wrong.OLD1.totalWrongCount === 2, JSON.stringify(migrated.banks.shigang.wrong.OLD1));

  T().setBank('shigang');
  T().recordResult({ id: 'TEST-MASTER-001' }, false);
  T().recordResult({ id: 'TEST-MASTER-001' }, true);
  T().recordResult({ id: 'TEST-MASTER-001' }, true);
  const mst = S().banks.shigang;
  check('连续答对两次后写入已掌握归档', !mst.wrong['TEST-MASTER-001'] && mst.mastered['TEST-MASTER-001'] && mst.mastered['TEST-MASTER-001'].wrongCount === 1 && mst.mastered['TEST-MASTER-001'].correctStreak === 2, JSON.stringify(mst.mastered['TEST-MASTER-001']));
  T().recordResult({ id: 'TEST-MASTER-001' }, false);
  check('掌握后再次答错会重新进入错题本并累计次数', !!mst.wrong['TEST-MASTER-001'] && mst.wrong['TEST-MASTER-001'].totalWrongCount === 2, JSON.stringify(mst.wrong['TEST-MASTER-001']));
  T().recordResult({ id: 'TEST-MASTER-001' }, true);
  T().recordResult({ id: 'TEST-MASTER-001' }, true);
  check('再次掌握后保留累计错误与复发次数', !mst.wrong['TEST-MASTER-001'] && mst.mastered['TEST-MASTER-001'].totalWrongCount === 2 && mst.mastered['TEST-MASTER-001'].relapseCount === 1, JSON.stringify(mst.mastered['TEST-MASTER-001']));

  const fpA = T().questionFingerprint({ type: 'single', stem: '测试指纹题？', options: ['甲', '乙'], answer: ['A'] });
  const fpB = T().questionFingerprint({ type: 'single', stem: '测试指纹题', options: ['甲 ', '乙'], answer: ['A'] });
  const fpC = T().questionFingerprint({ type: 'single', stem: '测试指纹题？', options: ['甲', '乙'], answer: ['B'] });
  check('题目指纹忽略空白和句末标点', !!fpA && fpA === fpB);
  check('答案不同不判定为同一题', fpA !== fpC);

  const localPack = {
    format: 'local-questions',
    banks: [{
      kind: 'user', id: 'test-local-pack', name: '测试题目包', topics: [{ name: '测试专题' }],
      questions: [
        { id: 'LP1', topic: '测试专题', type: 'single', stem: '本地导入题一', options: ['甲', '乙'], answer: ['A'] },
        { id: 'LP2', topic: '测试专题', type: 'single', stem: '本地导入题一', options: ['甲', '乙'], answer: ['A'] }
      ]
    }]
  };
  const report1 = T().mergeLocalPack(localPack);
  check('题目包首次导入时批内重复只保留一题', report1.createdBanks === 1 && report1.added === 1 && report1.skipped === 1, JSON.stringify(report1));
  const report2 = T().mergeLocalPack(localPack);
  check('同一题目包再次合并时全部跳过', report2.added === 0 && report2.skipped === 2, JSON.stringify(report2));
  T().save();

  // 12. 存储不可用时的提示
  for (const k in els) delete els[k]; localStorage.setItem = () => { throw new Error('x'); };
  new Function(appSrc)(); await tick();
  check('存储不可用时顶栏警告', els.saveState._h.includes('无法保存数据'), els.saveState._h);

  const fails = results.filter(r => r[0] === 'FAIL');
  for (const r of results) console.log(r.join('  '));
  console.log(`\n${results.length - fails.length}/${results.length} passed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { for (const r of results) console.log(r.join('  ')); console.error('TEST CRASH', e); process.exit(2); });
