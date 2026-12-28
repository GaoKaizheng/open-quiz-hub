/* 开放式交互刷题网页 · 应用逻辑（原生 JS，无依赖） */
(function () {
'use strict';

/* ===================== 常量与工具 ===================== */
var VERSION = 3;
var SUPPORTED_STATE_VERSIONS = [2, 3];
var KEY = 'quiz-hub-v2', MIRROR = 'quiz-hub-v2-mirror', LEGACY_KEY = 'xdst-quiz-v1';
var IDB_NAME = 'quiz-hub', IDB_STORE = 'kv', IDB_KEY = 'state';
var LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
var WRONG_TARGET = 2;                      // 错题连续答对次数达到该值后自动移出
var TYPE_NAMES = { single: '单选', multi: '多选', judge: '判断', blank: '填空', short: '简答', essay: '论述', case: '案例', code: '代码' };
var ALL_TYPES = ['single', 'multi', 'judge', 'blank', 'short', 'essay', 'case', 'code'];
var SUBJECTIVE_TYPES = ['short', 'essay', 'case'];      // 主观题：自己作答 + 对照参考答案自评
var TYPE_GROUPS = [                                     // 练习 / 考试按题型组筛选
  { key: 'single', name: '单选题', types: ['single'] },
  { key: 'multi', name: '不定项选择题', types: ['multi'] },
  { key: 'judge', name: '判断题', types: ['judge'] },
  { key: 'big', name: '大题类', types: ['blank', 'short', 'essay', 'case', 'code'] }
];
var EXAM_TYPES = ['single', 'multi', 'judge', 'short', 'essay', 'case'];   // 进考试的题型（大题交卷后自评）
var EXAM_SCORE = { single: 2, judge: 2, multi: 4, short: 6, essay: 10, case: 10 };
var THEME_KEY = 'quiz-hub-theme';                                        // 外观偏好的快速读取副本（首屏防闪烁）
var ACCENTS = [
  { key: 'indigo', name: '靛蓝', color: '#2563eb' },
  { key: 'pine', name: '松绿', color: '#0f7a55' },
  { key: 'cinnabar', name: '朱砂', color: '#bf4232' },
  { key: 'plum', name: '紫檀', color: '#6f4bb0' }
];
function defaultTheme() { return { mode: 'auto', accent: 'indigo', fs: 'm', motion: 'on' }; }
function readThemeFile() { try { var t = JSON.parse(localStorage.getItem(THEME_KEY) || 'null'); return t && typeof t === 'object' ? t : null; } catch (e) { return null; } }
function prefersDark() { try { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); } catch (e) { return false; } }
function applyTheme(t) {
  t = Object.assign(defaultTheme(), t || {});
  var dark = t.mode === 'dark' || (t.mode === 'auto' && prefersDark());
  var el = document.documentElement;
  el.dataset.theme = dark ? 'dark' : 'light';
  el.dataset.accent = t.accent;
  el.dataset.fs = t.fs;
  el.dataset.motion = t.motion;
}
applyTheme(readThemeFile());                                             // 样式表加载后立刻套用，避免深浅色闪一下

var app = document.getElementById('app');
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function sameSet(a, b) { return [].concat(a).sort().join('') === [].concat(b).sort().join(''); }
function shuffle(arr) { var a = arr.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function fmtTime(secs) { return Math.floor(secs / 60) + '分' + (secs % 60) + '秒'; }
function fmtClock(ts) { var d = new Date(ts); return ('' + d.getHours()).padStart(2, '0') + ':' + ('' + d.getMinutes()).padStart(2, '0'); }
function fmtDate(ts) { var d = new Date(ts); if (!ts || isNaN(d.getTime())) return ''; return d.getFullYear() + '-' + ('' + (d.getMonth() + 1)).padStart(2, '0') + '-' + ('' + d.getDate()).padStart(2, '0'); }
function normText(s) {
  return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, '')
    .replace(/（/g, '(').replace(/）/g, ')').replace(/，/g, ',').replace(/：/g, ':').replace(/；/g, ';')
    .replace(/[“”‘’"']/g, '').replace(/。$/, '');
}
function reviewClean(s) {
  return String(s || '').replace(/[^。；！？!?]*?(你的作答|你的答案|你当时|未作答|本题作答|该题作答|故不得分|不得分|得分)[^。；！？!?]*[。；！？!?]?/g, '')
    .replace(/\s+/g, ' ').replace(/^[，,；;。\s]+/, '').trim();
}
function uniqueId(prefix) { return prefix + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); }

/* ===================== 题库与状态 ===================== */
var BUILTIN_BANKS = window.QUIZ_BANKS || [];
var S = null;                 // 全局状态
var storageOk = false;        // localStorage 是否可用
var idb = null;               // IndexedDB 连接
var idbOk = false;
var reciteRevealed = {};

function newState() {
  return { v: VERSION, current: BUILTIN_BANKS[0] ? BUILTIN_BANKS[0].id : '', banks: {}, userBanks: [], bankNames: {}, lastSaved: 0, ui: { reciteHide: false, theme: null } };
}
function newBankState() { return { custom: [], overrides: {}, deleted: {}, fav: {}, wrong: {}, mastered: {}, stats: {}, drafts: {}, session: null, exam: null, study: { ch: '', done: {} } }; }
function banks() { return BUILTIN_BANKS.concat(S.userBanks); }
function bank(id) { for (var i = 0; i < banks().length; i++) if (banks()[i].id === id) return banks()[i]; return null; }
function bankName(b) { return S.bankNames[b.id] || b.name; }
function bankState(id) { if (!S.banks[id]) S.banks[id] = newBankState(); return S.banks[id]; }
function curId() { return bank(S.current) ? S.current : (banks()[0] ? banks()[0].id : ''); }
function curBank() { return bank(curId()); }
function curState() { return bankState(curId()); }
function themeOf() {
  var t = (S && S.ui && S.ui.theme) ? S.ui.theme : readThemeFile();
  return Object.assign(defaultTheme(), t || {});
}
function ensureTheme() {
  if (!S.ui) S.ui = { reciteHide: false };
  S.ui.theme = Object.assign(defaultTheme(), S.ui.theme || readThemeFile() || {});
  applyTheme(S.ui.theme);
  try { localStorage.setItem(THEME_KEY, JSON.stringify(S.ui.theme)); } catch (e) { }
  return S.ui.theme;
}
function questions(bid) {
  var b = bank(bid || curId()); if (!b) return [];
  var st = bankState(b.id), out = [];
  b.questions.forEach(function (q) { if (!st.deleted[q.id]) out.push(st.overrides[q.id] || q); });
  st.custom.forEach(function (q) { if (!st.deleted[q.id]) out.push(q); });
  return out;
}
function topics(bid) {
  var b = bank(bid || curId()); if (!b) return [];
  var names = b.topics.map(function (t) { return t.name; }), titles = {};
  b.topics.forEach(function (t) { titles[t.name] = t.title || ''; });
  questions(bid).forEach(function (q) { if (q.topic && names.indexOf(q.topic) < 0) { names.push(q.topic); titles[q.topic] = ''; } });
  return names.map(function (n) { return { name: n, title: titles[n] || '' }; });
}
function topicTitle(name, bid) { var t = topics(bid).filter(function (x) { return x.name === name; })[0]; return t ? t.title : ''; }
function byId(id, bid) {
  var b = bank(bid || curId()); if (!b) return null;
  var st = bankState(b.id);
  if (st.overrides[id]) return st.overrides[id];
  for (var i = 0; i < st.custom.length; i++) if (st.custom[i].id === id) return st.custom[i];
  for (var j = 0; j < b.questions.length; j++) if (b.questions[j].id === id) return b.questions[j];
  return null;
}
function isBuiltinQ(q) { return !!q.builtin; }
function typeName(t) { return TYPE_NAMES[t] || t; }
function answerText(q) {
  if (q.type === 'judge') return q.answer === 'T' ? '正确' : '错误';
  if (q.type === 'blank') return q.answerText || (q.answer || []).join(' 或 ');
  if (SUBJECTIVE_TYPES.indexOf(q.type) >= 0) return '见参考答案';
  if (q.type === 'code') return '见下方参考代码';
  return (q.answer || []).join(' ');
}
function optionModel(q) {
  if (q.type === 'judge') return { options: ['正确', '错误'], answer: [q.answer === 'T' ? 'A' : 'B'] };
  return { options: q.options || [], answer: q.answer || [] };
}
function statOf(qid) { return curState().stats[qid]; }
function topicProgress(list) {
  var done = list.filter(function (q) { return statOf(q.id); });
  var c = 0, d = 0;
  done.forEach(function (q) { c += statOf(q.id).c; d += statOf(q.id).d; });
  return { done: done.length, total: list.length, rate: d ? Math.round(c / d * 100) : null };
}
function recordResult(q, ok) {
  var st = curState();
  var now = Date.now();
  var s = st.stats[q.id] || { d: 0, c: 0, last: '' };
  s.d += 1; if (ok) s.c += 1; s.last = ok ? 'ok' : 'bad'; s.at = now;
  st.stats[q.id] = s;
  if (!ok) {
    var prev = st.wrong[q.id] || {};
    var masteredBefore = st.mastered[q.id] || {};
    var previousTotal = Number(prev.totalWrongCount) || Number(masteredBefore.totalWrongCount) || Number(masteredBefore.wrongCount) || 0;
    st.wrong[q.id] = {
      streak: 0,
      at: now,
      firstAt: prev.firstAt || prev.at || now,
      wrongCount: (Number(prev.wrongCount) || 0) + 1,
      totalWrongCount: previousTotal + 1
    };
    if (st.mastered[q.id]) {
      st.mastered[q.id].relapseCount = (Number(st.mastered[q.id].relapseCount) || 0) + 1;
      st.mastered[q.id].lastWrongAt = now;
    }
  } else if (st.wrong[q.id]) {
    var w = st.wrong[q.id];
    w.streak = (Number(w.streak) || 0) + 1;
    if (w.streak >= WRONG_TARGET) {
      st.mastered[q.id] = {
        masteredAt: now,
        firstWrongAt: w.firstAt || w.at || null,
        lastWrongAt: w.at || null,
        wrongCount: Number(w.wrongCount) || 1,
        totalWrongCount: Number(w.totalWrongCount) || Number(w.wrongCount) || 1,
        correctStreak: w.streak,
        totalAnswers: s.d,
        correctAnswers: s.c,
        relapseCount: st.mastered[q.id] ? (Number(st.mastered[q.id].relapseCount) || 0) : 0
      };
      delete st.wrong[q.id];
    }
  }
  save();
}

/* ===================== 存储：本地存储 + 镜像 + IndexedDB ===================== */
function probeStorage() { try { localStorage.setItem(KEY + '-probe', '1'); localStorage.removeItem(KEY + '-probe'); return true; } catch (e) { return false; } }
function isPlainObject(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
function asArray(v) { return Array.isArray(v) ? v : []; }
function normalizeBankState(raw) {
  var b = Object.assign(newBankState(), isPlainObject(raw) ? raw : {});
  ['custom'].forEach(function (k) { b[k] = asArray(b[k]); });
  ['overrides', 'deleted', 'fav', 'wrong', 'mastered', 'stats', 'drafts'].forEach(function (k) {
    b[k] = isPlainObject(b[k]) ? b[k] : {};
  });
  Object.keys(b.wrong).forEach(function (id) {
    var w = isPlainObject(b.wrong[id]) ? b.wrong[id] : {};
    var stat = isPlainObject(b.stats[id]) ? b.stats[id] : {};
    var statWrong = Math.max(0, (Number(stat.d) || 0) - (Number(stat.c) || 0));
    var cycleWrong = Math.max(1, Number(w.wrongCount) || 1);
    b.wrong[id] = {
      streak: Math.max(0, Number(w.streak) || 0),
      at: Number(w.at) || 0,
      firstAt: Number(w.firstAt) || Number(w.at) || 0,
      wrongCount: cycleWrong,
      totalWrongCount: Math.max(cycleWrong, Number(w.totalWrongCount) || 0, statWrong)
    };
  });
  if (!isPlainObject(b.study)) b.study = { ch: '', done: {} };
  if (!isPlainObject(b.study.done)) b.study.done = {};
  return b;
}
function migrateState(o) {
  if (!isPlainObject(o) || !isPlainObject(o.banks) || SUPPORTED_STATE_VERSIONS.indexOf(o.v) < 0) return null;
  var n = Object.assign(newState(), o);
  n.v = VERSION;
  n.userBanks = asArray(n.userBanks);
  n.bankNames = isPlainObject(n.bankNames) ? n.bankNames : {};
  n.banks = {};
  Object.keys(o.banks).forEach(function (id) { n.banks[id] = normalizeBankState(o.banks[id]); });
  if (!isPlainObject(n.ui)) n.ui = { reciteHide: false, theme: null };
  if (typeof n.ui.reciteHide !== 'boolean') n.ui.reciteHide = false;
  return n;
}
function parseState(raw) { try { return migrateState(JSON.parse(raw)); } catch (e) { } return null; }
function loadState() {
  var o = null;
  try { o = parseState(localStorage.getItem(KEY)); } catch (e) { }
  if (!o) { try { o = parseState(localStorage.getItem(MIRROR)); } catch (e) { } }
  return o;
}
function migrateLegacy() {
  try {
    var raw = localStorage.getItem(LEGACY_KEY); if (!raw) return;
    var o = JSON.parse(raw); var b = bankState('shigang');
    ['stats', 'wrong', 'fav'].forEach(function (k) { if (o[k] && !Object.keys(b[k]).length) b[k] = o[k]; });
  } catch (e) { }
}
function idbOpen() {
  return new Promise(function (resolve) {
    var done = false, finish = function (v) { if (!done) { done = true; resolve(v); } };
    setTimeout(function () { finish(null); }, 3000);          // 有些环境会一直不回调，最多等 3 秒
    try {
      var req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function () { try { req.result.createObjectStore(IDB_STORE); } catch (e) { } };
      req.onsuccess = function () { finish(req.result); };
      req.onerror = function () { finish(null); };
      req.onblocked = function () { finish(null); };
    } catch (e) { finish(null); }
  });
}
function idbGet(db) { return new Promise(function (resolve) { try { var r = db.transaction(IDB_STORE).objectStore(IDB_STORE).get(IDB_KEY); r.onsuccess = function () { resolve(r.result || null); }; r.onerror = function () { resolve(null); }; } catch (e) { resolve(null); } }); }
function idbPut(db, val) { try { db.transaction(IDB_STORE, 'readwrite').objectStore(IDB_STORE).put(val, IDB_KEY); } catch (e) { } }
function persisted() { return storageOk || idbOk; }
function save() {
  if (!S) return;
  S.lastSaved = Date.now();
  var json = JSON.stringify(S);
  if (storageOk) { try { localStorage.setItem(KEY, json); localStorage.setItem(MIRROR, json); } catch (e) { storageOk = false; } }
  if (idb) idbPut(idb, json);
  updateSaveState();
}
function updateSaveState() {
  var el = document.getElementById('saveState'); if (!el) return;
  if (persisted()) { el.className = 'save-state'; el.innerHTML = '<span class="dot"></span>数据已保存在本机' + (S && S.lastSaved ? ' · ' + fmtClock(S.lastSaved) : ''); }
  else { el.className = 'save-state warn'; el.innerHTML = '<span class="dot"></span>当前环境无法保存数据，请在「题库管理」导出备份'; }
}
function download(filename, text, mime) {
  var blob = new Blob([text], { type: mime || 'application/json' });
  var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function readTextFile(file, cb) { var fr = new FileReader(); fr.onload = function () { cb(fr.result); }; fr.onerror = function () { cb(null); }; fr.readAsText(file, 'utf-8'); }

/* ===================== 通用 UI ===================== */
var toastTimer = null;
function toast(msg) { var t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2400); }
function openModal(html) { document.getElementById('modalBox').innerHTML = html; document.getElementById('modal').classList.remove('hidden'); }
function closeModal() { document.getElementById('modal').classList.add('hidden'); }
document.getElementById('modal').addEventListener('click', function (e) { if (e.target.id === 'modal') closeModal(); });
function emptyCard(title, body) { return '<section class="card"><h3 style="margin:0 0 10px">' + esc(title) + '</h3><div class="muted small">' + body + '</div></section>'; }
function noBank() { return emptyCard('当前没有题库', '请在「题库管理」中新建或导入题库。'); }
function typeTag(t) { return '<span class="tag ' + t + '">' + typeName(t) + '</span>'; }
function stemHTML(q, cls) {
  var h = '<div class="' + (cls || 'stem') + '">' + esc(q.stem) + '</div>';
  if (q.code) h += '<pre class="codeblock">' + esc(q.code) + '</pre>';
  return h;
}
function optionsHTML(q, o) {
  var m = optionModel(q);
  var tag = o.static ? 'div' : 'button';
  return m.options.map(function (t, i) {
    var L = LETTERS[i], cls = ['opt'];
    if (q.type === 'judge') cls.push('judge-opt');
    if ((o.picked || []).indexOf(L) >= 0) cls.push('sel');
    if (o.locked) { if (m.answer.indexOf(L) >= 0) cls.push('right'); else if ((o.picked || []).indexOf(L) >= 0) cls.push('wrong'); }
    var codeCls = /\n/.test(t) || /[=()\[\]{}]/.test(t) && q.type !== 'judge' ? ' code' : '';
    return '<' + tag + ' class="' + cls.join(' ') + '" data-opt="' + L + '"' + (o.locked && !o.static ? ' disabled' : '') + '>' +
      (q.type === 'judge' ? '' : '<span class="ol">' + L + '</span>') + '<span class="ot' + codeCls + '">' + esc(t) + '</span></' + tag + '>';
  }).join('');
}
function analysisHTML(q) {
  if (!q.analysis) return '';
  return '<div class="analysis"><div class="ana-title">解析' + (q.analysisAI ? '<span class="tag ai">AI 编写，可修改</span>' : '') + '</div><p>' + esc(q.analysis) + '</p></div>';
}
function answerPanelHTML(q) {
  var subj = SUBJECTIVE_TYPES.indexOf(q.type) >= 0;
  var h = '<div class="answer-box"><div class="ab-title">' + (subj ? '参考答案' : '正确答案') + '</div><div class="ab-main">' + esc(subj ? (q.answerText || '') : answerText(q)) + '</div></div>';
  if (q.type === 'code' && q.refCode) h += '<div class="ab-title" style="font-size:13px;color:var(--muted);margin:8px 0 4px">参考代码</div><pre class="codeblock">' + esc(q.refCode) + '</pre>';
  return h + analysisHTML(q);
}
function resultHTML(ok, extra) {
  return '<div class="result ' + (ok ? 'ok' : 'bad') + '"><b>' + (ok ? '回答正确' : '回答错误') + '</b>' + (extra || '') + '</div>';
}
function startPractice(mode, ids, topic) {
  if (!ids.length) { toast('没有可练习的题目'); return; }
  curState().session = { mode: mode, topic: topic || '', ids: ids, i: 0, results: {}, startAt: Date.now() };
  save();
  // 已经停在练习页（例如结果页点“重做本轮错题”）时 hash 不变，不会触发 hashchange，必须自己重绘
  if (location.hash === '#/practice') practice(); else location.hash = '#/practice';
}
function remindExportIfNeeded() {
  if (persisted()) return;
  openModal('<h3 style="margin-top:0">当前环境无法保存数据</h3><p class="small">这个浏览器环境不允许保存做题记录，关闭页面后记录会丢失。建议现在导出备份文件，下次打开时在「题库管理 → 备份与重置」导入即可恢复。</p><div class="row" style="justify-content:flex-end"><button class="btn" id="mLater">稍后再说</button><button class="btn primary" id="mExport">导出备份</button></div>');
  document.getElementById('mLater').onclick = closeModal;
  document.getElementById('mExport').onclick = function () { exportAll(); closeModal(); };
}
function exportAll() { download('刷题备份_' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify({ app: 'quiz-hub', format: 'backup', version: VERSION, exportedAt: new Date().toISOString(), data: S }, null, 1)); toast('备份文件已导出'); }

/* ===================== 本地题目包：与做题记录分离 ===================== */
function fingerprintText(s) {
  return normText(s).replace(/[\s?？!！。．.,，、:：;；()（）\[\]【】{}"'“”‘’\-_]/g, '');
}
function questionFingerprint(q) {
  if (!isPlainObject(q)) return '';
  var parts = [q.type || '', fingerprintText(q.stem || q.title || '')];
  if (q.type === 'code') {
    parts.push(fingerprintText(asArray(q.desc).join(' ')));
    parts.push(fingerprintText(q.refCode || ''));
  } else {
    if (Array.isArray(q.options)) parts.push(q.options.map(fingerprintText).join('|'));
    if (q.type === 'judge') parts.push(q.answer === 'T' ? 'T' : 'F');
    else if (Array.isArray(q.answer)) parts.push(q.answer.slice().sort().join(','));
    else parts.push(fingerprintText(q.answerText || q.answer || ''));
  }
  return parts.join('#');
}
function buildLocalPack(bid) {
  var banksOut = [];
  S.userBanks.forEach(function (b) {
    if (bid && b.id !== bid) return;
    banksOut.push({ kind: 'user', id: b.id, name: bankName(b), subtitle: b.subtitle || '', topics: asArray(b.topics), questions: asArray(b.questions) });
  });
  BUILTIN_BANKS.forEach(function (b) {
    if (bid && b.id !== bid) return;
    var st = S.banks[b.id];
    if (!st) return;
    var custom = asArray(st.custom);
    var overrideIds = Object.keys(st.overrides || {});
    if (!custom.length && !overrideIds.length) return;
    banksOut.push({
      kind: 'builtin-patch',
      id: b.id,
      name: b.name,
      subtitle: b.subtitle || '',
      topics: asArray(b.topics),
      custom: custom,
      overrides: st.overrides || {}
    });
  });
  return { app: 'quiz-hub', format: 'local-questions', version: VERSION, exportedAt: new Date().toISOString(), banks: banksOut };
}
function downloadLocalPack(bid) {
  var pack = buildLocalPack(bid);
  if (!pack.banks.length) { toast('当前没有可导出的本地新增题或题目修改'); return; }
  var label = bid ? bankName(bank(bid) || { name: '当前题库' }) : '全部题库';
  download('本地题目包_' + label.replace(/[\\/:*?"<>|]/g, '_') + '_' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(pack, null, 1));
  toast('本地题目包已导出（不含做题记录）');
}
function prepareLocalQuestion(q) {
  var nq = Object.assign({}, q);
  nq.builtin = false;
  if (!nq.type) nq.type = 'single';
  if (!nq.topic) nq.topic = '未分类';
  return nq;
}
function syncBankTopics(bank, qs, declaredTopics) {
  if (!Array.isArray(bank.topics)) bank.topics = [];
  var names = bank.topics.map(function (t) { return isPlainObject(t) ? t.name : t; });
  asArray(declaredTopics).forEach(function (t) {
    var name = isPlainObject(t) ? t.name : t;
    if (name && names.indexOf(name) < 0) { names.push(name); bank.topics.push(isPlainObject(t) ? t : { name: name, title: '' }); }
  });
  asArray(qs).forEach(function (q) {
    if (q.topic && names.indexOf(q.topic) < 0) { names.push(q.topic); bank.topics.push({ name: q.topic, title: '' }); }
  });
}
function createUserBankFromQuestions(name, subtitle, qs, topics) {
  var bank = { id: uniqueId('U'), name: name || '导入题库', subtitle: subtitle || '合并导入', topics: [], questions: qs };
  syncBankTopics(bank, qs, topics);
  S.userBanks.push(bank);
  bankState(bank.id);
  return bank;
}
function mergeLocalPack(pack) {
  if (!isPlainObject(pack) || pack.format !== 'local-questions' || !Array.isArray(pack.banks)) throw new Error('invalid local pack');
  var report = { createdBanks: 0, added: 0, skipped: 0, overrides: 0, missingBuiltin: 0 };
  function remember(fps, ids, q) {
    var fp = questionFingerprint(q);
    if (fp) fps[fp] = true;
    if (q.id) ids[q.id] = true;
  }
  pack.banks.forEach(function (pb) {
    if (!isPlainObject(pb)) return;
    var isPatch = pb.kind === 'builtin-patch' || (!Array.isArray(pb.questions) && (Array.isArray(pb.custom) || isPlainObject(pb.overrides)));
    if (isPatch) {
      var target = null;
      for (var i = 0; i < BUILTIN_BANKS.length; i++) if (BUILTIN_BANKS[i].id === pb.id) { target = BUILTIN_BANKS[i]; break; }
      if (!target) {
        var fallbackQs = asArray(pb.custom).concat(Object.keys(isPlainObject(pb.overrides) ? pb.overrides : {}).map(function (id) {
          return Object.assign({}, pb.overrides[id], { builtin: false });
        })).map(prepareLocalQuestion);
        if (fallbackQs.length) { createUserBankFromQuestions((pb.name || pb.id || '原内置题库') + '（导入副本）', pb.subtitle, fallbackQs, pb.topics); report.createdBanks++; }
        report.missingBuiltin++;
        return;
      }
      var st = bankState(target.id);
      var fps = {}, ids = {};
      questions(target.id).forEach(function (q) { remember(fps, ids, q); });
      asArray(pb.custom).forEach(function (raw) {
        if (!isPlainObject(raw)) { report.skipped++; return; }
        var q = prepareLocalQuestion(raw), fp = questionFingerprint(q);
        if ((q.id && ids[q.id]) || (fp && fps[fp])) { report.skipped++; return; }
        if (!q.id || ids[q.id]) q.id = uniqueId('C');
        st.custom.push(q); remember(fps, ids, q); report.added++;
      });
      var overrides = isPlainObject(pb.overrides) ? pb.overrides : {};
      Object.keys(overrides).forEach(function (id) {
        var orig = null;
        for (var j = 0; j < target.questions.length; j++) if (target.questions[j].id === id) { orig = target.questions[j]; break; }
        if (!orig || st.overrides[id] || st.deleted[id] || !isPlainObject(overrides[id])) { report.skipped++; return; }
        st.overrides[id] = Object.assign({}, overrides[id], { id: id, builtin: true });
        report.overrides++;
      });
      return;
    }
    var incoming = asArray(pb.questions).filter(isPlainObject).map(prepareLocalQuestion);
    if (!incoming.length) return;
    var ub = null;
    for (var k = 0; k < S.userBanks.length; k++) {
      if (S.userBanks[k].id === pb.id || normText(bankName(S.userBanks[k])) === normText(pb.name)) { ub = S.userBanks[k]; break; }
    }
    if (!ub) {
      ub = createUserBankFromQuestions(pb.name || '导入题库', pb.subtitle || '', [], pb.topics);
      report.createdBanks++;
    }
    if (!Array.isArray(ub.questions)) ub.questions = [];
    syncBankTopics(ub, ub.questions, pb.topics);
    var ufps = {}, uids = {};
    ub.questions.forEach(function (q) { remember(ufps, uids, q); });
    incoming.forEach(function (raw) {
      var q = prepareLocalQuestion(raw), fp = questionFingerprint(q);
      if ((q.id && uids[q.id]) || (fp && ufps[fp])) { report.skipped++; return; }
      if (!q.id || uids[q.id]) q.id = uniqueId('C');
      ub.questions.push(q); syncBankTopics(ub, [q], []); remember(ufps, uids, q); report.added++;
    });
  });
  return report;
}

/* ===================== 外观设置 ===================== */
function setTheme(patch) {
  var t = Object.assign(themeOf(), patch);
  if (S) { if (!S.ui) S.ui = { reciteHide: false }; S.ui.theme = t; save(); }
  try { localStorage.setItem(THEME_KEY, JSON.stringify(t)); } catch (e) { }
  applyTheme(t);
  openTheme();                                   // 重画一遍，让选中态即时更新
}
function openTheme() {
  var t = themeOf();
  function chip(attr, val, label) { return '<button class="chip' + (t[attr.key] === val ? ' on' : '') + '" data-' + attr.data + '="' + val + '">' + label + '</button>'; }
  var MODE = { key: 'mode', data: 'tmode' }, ACC = { key: 'accent', data: 'taccent' }, FS = { key: 'fs', data: 'tfs' }, MO = { key: 'motion', data: 'tmotion' };
  openModal('<h3 style="margin-top:0">外观设置</h3>' +
    '<p class="muted small" style="margin-top:-4px">底色、强调色、字号与动效都会记在本机，并随备份文件一起导出。</p>' +
    '<div class="theme-sec"><div class="theme-label">底色</div><div class="chip-row">' + chip(MODE, 'auto', '跟随系统') + chip(MODE, 'light', '浅色') + chip(MODE, 'dark', '深色') + '</div></div>' +
    '<div class="theme-sec"><div class="theme-label">强调色</div><div class="sw-row">' + ACCENTS.map(function (a) {
      return '<button class="sw' + (t.accent === a.key ? ' on' : '') + '" data-taccent="' + a.key + '" title="' + a.name + '" style="background:' + a.color + '1f"><b style="color:' + a.color + '">' + a.name + '</b><i style="background:' + a.color + '"></i></button>';
    }).join('') + '</div></div>' +
    '<div class="theme-sec"><div class="theme-label">字号</div><div class="chip-row">' + chip(FS, 's', '小') + chip(FS, 'm', '标准') + chip(FS, 'l', '大') + '</div></div>' +
    '<div class="theme-sec"><div class="theme-label">动效</div><div class="chip-row">' + chip(MO, 'on', '开启') + chip(MO, 'off', '关闭') + '</div></div>' +
    '<div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn primary" id="mThemeDone">完成</button></div>');
  Array.prototype.forEach.call(document.querySelectorAll('[data-tmode]'), function (b) { b.onclick = function () { setTheme({ mode: b.dataset.tmode }); }; });
  Array.prototype.forEach.call(document.querySelectorAll('[data-taccent]'), function (b) { b.onclick = function () { setTheme({ accent: b.dataset.taccent }); }; });
  Array.prototype.forEach.call(document.querySelectorAll('[data-tfs]'), function (b) { b.onclick = function () { setTheme({ fs: b.dataset.tfs }); }; });
  Array.prototype.forEach.call(document.querySelectorAll('[data-tmotion]'), function (b) { b.onclick = function () { setTheme({ motion: b.dataset.tmotion }); }; });
  document.getElementById('mThemeDone').onclick = closeModal;
}

/* ===================== 页面：首页 ===================== */
function home() {
  var b = curBank(); if (!b) { app.innerHTML = noBank(); return; }
  var qs = questions(), st = curState();
  var done = qs.filter(function (q) { return st.stats[q.id]; });
  var c = 0, d = 0; done.forEach(function (q) { c += st.stats[q.id].c; d += st.stats[q.id].d; });
  var session = st.session;
  var resumeLabel = !session ? '' : (session.i >= session.ids.length ? '查看上次练习结果' : '继续上次练习');
  app.innerHTML =
    (done.length === 0 ? '<div class="banner">本机还没有这个题库的做题记录。如果你之前导出过备份文件，可以到「题库管理 → 备份与重置」导入恢复。</div>' : '') +
    '<section class="card"><div class="hero-title">' + esc(bankName(b)) + '</div>' +
    '<div class="muted small">' + esc(b.subtitle || '') + ' · 共 ' + qs.length + ' 题 · 已练过 ' + done.length + ' 题 · 累计正确率 ' + (d ? Math.round(c / d * 100) : 0) + '%</div>' +
    '<div class="row" style="margin-top:14px">' + (session ? '<button class="btn primary" id="btnResume">' + resumeLabel + '</button>' : '') +
    '<button class="btn" id="btnRandom">随机练习</button>' + (qs.filter(function (q) { return EXAM_TYPES.indexOf(q.type) >= 0; }).length ? '<button class="btn" id="btnExam">模拟考试</button>' : '') + '</div></section>' +
    '<div class="grid" style="margin:16px 0 4px">' +
    '<a class="card stat" href="#/wrong"><b>' + Object.keys(st.wrong).length + '</b><span class="muted small">错题本</span></a>' +
    '<a class="card stat" href="#/fav"><b>' + Object.keys(st.fav).length + '</b><span class="muted small">收藏题</span></a>' +
    '<a class="card stat" href="#/study"><b>' + studyDoneCount() + '/' + studyChapters().length + '</b><span class="muted small">学习进度</span></a>' +
    '<a class="card stat" href="#/recite"><b>' + qs.length + '</b><span class="muted small">背题模式</span></a></div>' +
    '<h2 class="sec">按专题练习</h2><div class="grid">' +
    topics().map(function (t) {
      var list = qs.filter(function (q) { return q.topic === t.name; }); if (!list.length) return '';
      var p = topicProgress(list);
      var counts = ALL_TYPES.filter(function (k) { return list.some(function (q) { return q.type === k; }); })
        .map(function (k) { return typeName(k) + ' ' + list.filter(function (q) { return q.type === k; }).length; }).join(' · ');
      return '<div class="card tcard" data-topic="' + esc(t.name) + '"><h3>' + esc(t.name) + '</h3><div class="desc">' + esc(t.title || '') + '</div>' +
        '<div class="tmeta"><div class="muted small">' + counts + '<br>已做 ' + p.done + '/' + p.total + (p.rate != null ? ' · 正确率 ' + p.rate + '%' : '') + '</div><div class="progress"><i style="width:' + (p.total ? p.done / p.total * 100 : 0) + '%"></i></div></div></div>';
    }).join('') + '</div>';
  if (session) document.getElementById('btnResume').onclick = function () { location.hash = '#/practice'; };
  document.getElementById('btnRandom').onclick = function () { randomModal(); };
  var be = document.getElementById('btnExam'); if (be) be.onclick = examModal;
  Array.prototype.forEach.call(app.querySelectorAll('.tcard'), function (el) { el.onclick = function () { location.hash = '#/topic/' + encodeURIComponent(el.dataset.topic); }; });
}

function groupTypes(keys) {
  var out = [];
  TYPE_GROUPS.forEach(function (g) { if (keys.indexOf(g.key) >= 0) out = out.concat(g.types); });
  return out;
}
function randomModal(typeFilter, topicName) {
  if (typeof typeFilter !== 'string') { typeFilter = ''; topicName = ''; }   // 防止把点击事件当成题型传进来
  var list = questions().filter(function (q) { return (!typeFilter || q.type === typeFilter) && (!topicName || q.topic === topicName); });
  var tps = []; list.forEach(function (q) { if (tps.indexOf(q.topic) < 0) tps.push(q.topic); });
  var groups = TYPE_GROUPS.filter(function (g) { return list.some(function (q) { return g.types.indexOf(q.type) >= 0; }); });
  var showGroups = !typeFilter && groups.length > 1;
  var pool = function () {
    var keys = showGroups ? Array.prototype.map.call(document.querySelectorAll('#rndGroups input:checked'), function (i) { return i.value; }) : groups.map(function (g) { return g.key; });
    var types = groupTypes(keys);
    var sel = tps.length > 1 ? Array.prototype.map.call(document.querySelectorAll('#rndTopics input:checked'), function (i) { return i.value; }) : tps;
    return list.filter(function (q) { return types.indexOf(q.type) >= 0 && sel.indexOf(q.topic) >= 0; });
  };
  openModal('<h3 style="margin-top:0">随机练习' + (typeFilter ? ' · ' + typeName(typeFilter) : '') + '</h3>' +
    (showGroups ? '<label class="fld"><span>题型</span><div id="rndGroups">' + groups.map(function (g) { return '<label class="chk"><input type="checkbox" value="' + g.key + '" checked> ' + g.name + '</label>'; }).join('') + '</div></label>' : '') +
    (tps.length > 1 ? '<label class="fld"><span>练习范围</span><div id="rndTopics">' + tps.map(function (n) { return '<label class="chk"><input type="checkbox" value="' + esc(n) + '" checked> ' + esc(n) + '</label>'; }).join('') + '</div></label>' : '') +
    '<label class="fld"><span>题量</span><select id="rndCount"><option value="10">10 题</option><option value="20">20 题</option><option value="30">30 题</option><option value="50">50 题</option><option value="0">全部（' + list.length + ' 题）</option></select></label>' +
    '<div class="row" style="justify-content:flex-end"><button class="btn" id="mCancel">取消</button><button class="btn primary" id="mOk">开始</button></div>');
  var refresh = function () {
    var opt = document.querySelector('#rndCount option[value="0"]');
    if (opt) opt.textContent = '全部（' + pool().length + ' 题）';
  };
  if (showGroups) Array.prototype.forEach.call(document.querySelectorAll('#rndGroups input'), function (i) { i.onchange = refresh; });
  if (tps.length > 1) Array.prototype.forEach.call(document.querySelectorAll('#rndTopics input'), function (i) { i.onchange = refresh; });
  document.getElementById('mCancel').onclick = closeModal;
  document.getElementById('mOk').onclick = function () {
    var keys = showGroups ? Array.prototype.map.call(document.querySelectorAll('#rndGroups input:checked'), function (i) { return i.value; }) : groups.map(function (g) { return g.key; });
    if (!keys.length) { toast('请至少选择一种题型'); return; }
    var sel = tps.length > 1 ? Array.prototype.map.call(document.querySelectorAll('#rndTopics input:checked'), function (i) { return i.value; }) : tps;
    var types = groupTypes(keys);
    var n = +document.getElementById('rndCount').value;
    var got = shuffle(list.filter(function (q) { return types.indexOf(q.type) >= 0 && sel.indexOf(q.topic) >= 0; }));
    if (n) got = got.slice(0, n);
    if (!got.length) { toast('所选范围内没有题目'); return; }
    closeModal(); startPractice('random', got.map(function (q) { return q.id; }), sel.length === 1 ? sel[0] : '');
  };
}

/* ===================== 页面：专题详情 ===================== */
function topicPage(name) {
  var b = curBank(); if (!b) { app.innerHTML = noBank(); return; }
  var qs = questions().filter(function (q) { return q.topic === name; });
  if (!qs.length) { app.innerHTML = emptyCard('该专题下没有题目', '<a class="btn" href="#/home">返回首页</a>'); return; }
  var types = ALL_TYPES.filter(function (k) { return qs.some(function (q) { return q.type === k; }); });
  app.innerHTML = '<div class="row between"><h2 class="sec" style="margin:0">' + esc(name) + '</h2><a class="btn small" href="#/home">返回首页</a></div>' +
    (topicTitle(name) ? '<div class="muted small" style="margin-top:2px">' + esc(topicTitle(name)) + '</div>' : '') +
    '<section class="card" style="margin-top:14px">' +
    '<div class="type-row"><div><b>整个专题</b> <span class="muted small">共 ' + qs.length + ' 题</span></div><div class="row"><button class="btn primary" id="btnAll">顺序练习</button></div></div>' +
    types.map(function (t) {
      var list = qs.filter(function (q) { return q.type === t; }); var p = topicProgress(list);
      return '<div class="type-row"><div>' + typeTag(t) + ' <span class="muted small">' + list.length + ' 题 · 已做 ' + p.done + (p.rate != null ? ' · 正确率 ' + p.rate + '%' : '') + '</span><div class="progress" style="width:200px;max-width:100%"><i style="width:' + (list.length ? p.done / list.length * 100 : 0) + '%"></i></div></div>' +
        '<div class="row"><button class="btn small" data-order="' + t + '">顺序练习</button><button class="btn small ghost" data-random="' + t + '">随机练习</button></div></div>';
    }).join('') + '</section>';
  document.getElementById('btnAll').onclick = function () { startPractice('order', qs.map(function (q) { return q.id; }), name); };
  Array.prototype.forEach.call(app.querySelectorAll('[data-order]'), function (el) { el.onclick = function () { var t = el.dataset.order; startPractice('order', qs.filter(function (q) { return q.type === t; }).map(function (q) { return q.id; }), name); }; });
  Array.prototype.forEach.call(app.querySelectorAll('[data-random]'), function (el) { el.onclick = function () { randomModal(el.dataset.random, name); }; });
}

/* ===================== 页面：练习 ===================== */
var pending = [];
function practice() {
  var st = curState(), s = st.session;
  if (!s) { app.innerHTML = emptyCard('当前没有进行中的练习', '<a class="btn primary" href="#/home">返回首页</a>'); return; }
  if (s.i >= s.ids.length) return practiceSummary();
  var q = byId(s.ids[s.i]);
  if (!q) { s.i++; save(); return practice(); }
  var r = s.results[q.id], locked = !!r, m = optionModel(q);
  pending = [];
  var modeName = { order: '顺序练习', random: '随机练习', wrong: '错题重做', fav: '收藏题练习' }[s.mode] || '练习';
  var head = '<div class="row between small muted"><span>' + esc(modeName) + (s.topic ? ' · ' + esc(s.topic) : '') + ' ' + typeTag(q.type) + '</span><span>第 ' + (s.i + 1) + ' / ' + s.ids.length + ' 题</span></div>' +
    '<div class="progress" style="margin:8px 0 16px"><i style="width:' + (s.i / s.ids.length * 100) + '%"></i></div>';
  var body = '', foot = '';
  if (q.type === 'single' || q.type === 'judge') {
    body = stemHTML(q) + (q.type === 'judge' ? '<div class="muted small" style="margin:-6px 0 10px">判断下列说法是否正确</div>' : '') + '<div id="opts">' + optionsHTML(q, { picked: r ? r.picked : [], locked: locked }) + '</div>' +
      '<div id="resultBox">' + (locked ? resultHTML(r.correct) : '') + '</div>';
  } else if (q.type === 'multi') {
    body = stemHTML(q) + '<div id="opts">' + optionsHTML(q, { picked: r ? r.picked : [], locked: locked }) + '</div>' +
      '<div id="resultBox">' + (locked ? resultHTML(r.correct) : '') + '</div>';
    if (!locked) foot += '<button class="btn" id="btnSubmit" disabled>提交答案</button>';
  } else if (q.type === 'blank') {
    body = stemHTML(q) + (locked
      ? '<div class="answer-box"><div class="ab-title">你的答案</div><div class="ab-main">' + esc(r.text || '（未填写）') + '</div></div><div id="resultBox">' + resultHTML(r.correct, r.self ? '（自评）' : '') + '</div>'
      : '<input class="blank-input" id="blankInput" placeholder="在此填写答案，回车或点击提交" autocomplete="off"><div id="resultBox"></div>');
    if (!locked) foot += '<button class="btn primary" id="btnBlankSubmit">提交</button>';
  } else if (SUBJECTIVE_TYPES.indexOf(q.type) >= 0) {
    var sdraft = st.drafts[q.id] || '';
    body = stemHTML(q) +
      (locked ? '' : '<div class="muted small" style="margin:0 0 6px">先自己写下要点，再对照参考答案自评（作答只保存在本机）</div>' +
        '<textarea class="plain essay-editor" id="essayArea" placeholder="写下你的答案要点…">' + esc(sdraft) + '</textarea>') +
      '<div id="essayResult">' + (locked ? resultHTML(r.correct, '（自评）') +
        (r.text ? '<div class="answer-box"><div class="ab-title">你的作答</div><div class="ab-main">' + esc(r.text) + '</div></div>' : '') +
        answerPanelHTML(q) : '') + '</div>';
    if (!locked) foot += '<button class="btn" id="btnReveal">查看参考答案</button>';
  } else {
    var draft = st.drafts[q.id] || '';
    body = '<div class="stem">' + esc(q.title || q.stem) + '</div>' +
      (q.desc && q.desc.length ? '<div class="kv">' + q.desc.map(function (d) { var i = d.indexOf('：'); return i > 0 && i < 12 ? '<div><b>' + esc(d.slice(0, i + 1)) + '</b>' + esc(d.slice(i + 1)) + '</div>' : '<div>' + esc(d) + '</div>'; }).join('') + '</div>' : '') +
      '<div class="muted small" style="margin-bottom:6px">在下方编写代码（仅作练习记录，不会运行）</div>' +
      '<textarea class="code-editor" id="codeArea" spellcheck="false" placeholder="在此编写 Python 代码…">' + esc(draft) + '</textarea>' +
      '<div id="codeResult"></div>';
    if (!locked) foot += '<button class="btn" id="btnReveal">查看参考代码与解析</button>';
    else foot += '';
  }
  var favBtn = '<button class="btn ghost" id="btnFav">' + (st.fav[q.id] ? '★ 已收藏' : '☆ 收藏') + '</button>';
  app.innerHTML = head + '<section class="card">' + body +
    '<div class="row between" style="margin-top:6px"><div class="row"><button class="btn ghost" id="btnPrev" ' + (s.i === 0 ? 'disabled' : '') + '>上一题</button>' + favBtn + '</div>' +
    '<div class="row">' + foot + '<button class="btn primary" id="btnNext" ' + (locked ? '' : 'disabled') + '>' + (s.i + 1 >= s.ids.length ? '查看结果' : '下一题') + '</button></div></div>' +
    '<div class="muted small" style="margin-top:10px">快捷键：A–D 或 1–4 选择，Enter 提交 / 下一题</div></section>';
  Array.prototype.forEach.call(app.querySelectorAll('#opts .opt'), function (b) { b.onclick = function () { pickOption(b.dataset.opt); }; });
  document.getElementById('btnPrev').onclick = function () { s.i--; save(); practice(); };
  document.getElementById('btnNext').onclick = function () { s.i++; save(); practice(); };
  document.getElementById('btnFav').onclick = function () { if (st.fav[q.id]) delete st.fav[q.id]; else st.fav[q.id] = true; save(); practice(); };
  var sub = document.getElementById('btnSubmit'); if (sub) sub.onclick = function () { finishQuestion(pending); };
  if (q.type === 'blank' && !locked) {
    var inp = document.getElementById('blankInput');
    inp.focus();
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); document.getElementById('btnBlankSubmit').click(); } });
    document.getElementById('btnBlankSubmit').onclick = function () { submitBlank(q, inp.value); };
  }
  if (q.type !== 'code' && SUBJECTIVE_TYPES.indexOf(q.type) < 0 && locked) { document.getElementById('resultBox').insertAdjacentHTML('afterend', answerPanelHTML(q)); }
  if (q.type === 'code') setupCode(q, locked, r);
  if (SUBJECTIVE_TYPES.indexOf(q.type) >= 0) setupEssay(q, locked, r);
}
function pickOption(L) {
  var s = curState().session, q = byId(s.ids[s.i]);
  if (s.results[q.id]) return;
  if (q.type === 'single' || q.type === 'judge') { finishQuestion([L]); return; }
  pending = pending.indexOf(L) >= 0 ? pending.filter(function (x) { return x !== L; }) : pending.concat([L]).sort();
  Array.prototype.forEach.call(app.querySelectorAll('#opts .opt'), function (b) { b.classList.toggle('sel', pending.indexOf(b.dataset.opt) >= 0); });
  var sub = document.getElementById('btnSubmit'); if (sub) sub.disabled = pending.length === 0;
}
function finishQuestion(picked) {
  var s = curState().session, q = byId(s.ids[s.i]);
  if (!picked || !picked.length) return;
  var ok = sameSet(picked, optionModel(q).answer);
  s.results[q.id] = { picked: picked, correct: ok };
  recordResult(q, ok); practice();
}
function submitBlank(q, text) {
  var s = curState().session;
  var alts = (q.answer && q.answer.length ? q.answer : [q.answerText || '']);
  var ok = !!text && alts.some(function (a) { return normText(a) === normText(text); });
  if (ok) { s.results[q.id] = { text: text, correct: true }; recordResult(q, true); practice(); return; }
  var box = document.getElementById('resultBox');
  box.innerHTML = '<div class="result info"><b>未能自动判定</b> · 你的答案与参考答案写法不一致，请对照参考答案自评。</div>' +
    '<div class="answer-box"><div class="ab-title">参考答案</div><div class="ab-main">' + esc(q.answerText || alts.join(' 或 ')) + '</div></div>' +
    '<div class="row"><button class="btn primary" id="btnSelfOk">我答对了</button><button class="btn danger" id="btnSelfBad">确实答错</button></div>';
  document.getElementById('btnSelfOk').onclick = function () { s.results[q.id] = { text: text, correct: true, self: true }; recordResult(q, true); practice(); };
  document.getElementById('btnSelfBad').onclick = function () { s.results[q.id] = { text: text, correct: false, self: true }; recordResult(q, false); practice(); };
}
function setupCode(q, locked, r) {
  var st = curState();
  var area = document.getElementById('codeArea');
  if (area) {
    area.addEventListener('input', function () { st.drafts[q.id] = area.value; clearTimeout(setupCode._t); setupCode._t = setTimeout(save, 500); });
    area.addEventListener('keydown', function (e) { if (e.key === 'Tab') { e.preventDefault(); var v = area.value, p = area.selectionStart; area.value = v.slice(0, p) + '    ' + v.slice(area.selectionEnd); area.selectionStart = area.selectionEnd = p + 4; } });
  }
  var target = document.getElementById('codeResult');
  if (locked) {
    target.innerHTML = resultHTML(r.correct, r.correct ? ' · 已掌握' : ' · 需重练') + answerPanelHTML(q);
    return;
  }
  var reveal = document.getElementById('btnReveal');
  reveal.onclick = function () {
    target.innerHTML = '<div class="result info"><b>请对照参考代码自评</b></div>' + answerPanelHTML(q) +
      '<div class="row"><button class="btn primary" id="btnCodeOk">已掌握</button><button class="btn danger" id="btnCodeBad">需重练</button></div>';
    reveal.disabled = true;
    document.getElementById('btnCodeOk').onclick = function () { st.session.results[q.id] = { correct: true, self: true }; recordResult(q, true); practice(); };
    document.getElementById('btnCodeBad').onclick = function () { st.session.results[q.id] = { correct: false, self: true }; recordResult(q, false); practice(); };
    target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
}
function setupEssay(q, locked, r) {
  var st = curState();
  var area = document.getElementById('essayArea');
  var answer = function () { return area ? area.value : ((st.session.results[q.id] || {}).text || ''); };
  if (area) {
    area.addEventListener('input', function () { st.drafts[q.id] = area.value; clearTimeout(setupEssay._t); setupEssay._t = setTimeout(save, 500); });
  }
  if (locked) return;
  var reveal = document.getElementById('btnReveal');
  if (!reveal) return;
  reveal.onclick = function () {
    document.getElementById('essayResult').innerHTML = '<div class="result info"><b>请对照参考答案自评</b></div>' + answerPanelHTML(q) +
      '<div class="row"><button class="btn primary" id="btnEssayOk">已掌握</button><button class="btn danger" id="btnEssayBad">需重练</button></div>';
    reveal.disabled = true;
    document.getElementById('btnEssayOk').onclick = function () { st.session.results[q.id] = { text: answer(), correct: true, self: true }; recordResult(q, true); practice(); };
    document.getElementById('btnEssayBad').onclick = function () { st.session.results[q.id] = { text: answer(), correct: false, self: true }; recordResult(q, false); practice(); };
  };
}
function practiceSummary() {
  var s = curState().session, st = curState();
  var right = s.ids.filter(function (id) { return s.results[id] && s.results[id].correct; });
  var wrongIds = s.ids.filter(function (id) { return s.results[id] && !s.results[id].correct; });
  var secs = Math.max(1, Math.round((Date.now() - s.startAt) / 1000));
  app.innerHTML = '<section class="card" style="text-align:center"><div class="muted small">本次练习完成</div>' +
    '<div class="score">' + right.length + '<span style="font-size:20px;color:var(--muted)"> / ' + s.ids.length + '</span></div>' +
    '<div class="muted">答对 ' + right.length + ' 题 · 正确率 ' + Math.round(right.length / s.ids.length * 100) + '% · 用时 ' + fmtTime(secs) + '</div>' +
    '<div class="row" style="justify-content:center;margin-top:16px">' + (wrongIds.length ? '<button class="btn primary" id="btnRedoWrong">重做本轮错题</button>' : '') +
    '<button class="btn" id="btnAgain">再练一组</button><button class="btn" id="btnHome">返回首页</button></div></section>' +
    (wrongIds.length ? '<h2 class="sec">本轮错题（' + wrongIds.length + '）</h2>' + wrongIds.map(function (id) { var q = byId(id); if (!q) return ''; return '<div class="list-item"><div class="row between small muted"><span>' + esc(q.topic) + ' ' + typeTag(q.type) + '</span><span>正确答案：' + esc(answerText(q)) + '</span></div>' + stemHTML(q, 'stem-sm') + '</div>'; }).join('') : '');
  if (wrongIds.length) document.getElementById('btnRedoWrong').onclick = function () { startPractice('wrong', shuffle(wrongIds), s.topic); };
  document.getElementById('btnAgain').onclick = function () { if (s.mode === 'order' || s.mode === 'wrong' || s.mode === 'fav') startPractice(s.mode, s.ids, s.topic); else randomModal(); };
  document.getElementById('btnHome').onclick = function () { st.session = null; save(); location.hash = '#/home'; };
  remindExportIfNeeded();
}

/* ===================== 页面：模拟考试 ===================== */
var timerId = null;
function examModal() {
  var qs = questions();
  var avail = EXAM_TYPES.filter(function (t) { return qs.some(function (q) { return q.type === t; }); });
  if (!avail.length) { toast('当前题库没有可进考试的题型'); return; }
  var groups = TYPE_GROUPS.filter(function (g) {
    return avail.some(function (t) { return g.types.indexOf(t) >= 0; });
  });
  var hasBig = avail.some(function (t) { return SUBJECTIVE_TYPES.indexOf(t) >= 0; });
  var defaults = { single: 15, multi: 5, judge: 10, short: 2, essay: 1, case: 1 };
  openModal('<h3 style="margin-top:0">模拟考试设置</h3><p class="muted small">先选题型，再填每类数量；填 0 表示不考该题型。' +
    (hasBig ? '<br>大题类为自评题：交卷后对照参考答案选“答对 / 答错”，按分值计入总分。' : '') +
    (qs.some(function (q) { return q.type === 'blank' || q.type === 'code'; }) ? '<br>填空题、代码题不进模拟考试，请用顺序练习或随机练习。' : '') + '</p>' +
    '<label class="fld"><span>题型</span><div id="exGroups">' + groups.map(function (g) { return '<label class="chk"><input type="checkbox" value="' + g.key + '" checked> ' + g.name + '</label>'; }).join('') + '</div></label>' +
    avail.map(function (t) {
      var n = qs.filter(function (q) { return q.type === t; }).length;
      var g = TYPE_GROUPS.filter(function (x) { return x.types.indexOf(t) >= 0; })[0];
      return '<div class="fld ex-row" data-group="' + (g ? g.key : '') + '"><span>' + typeName(t) + '题数量（每题 ' + (EXAM_SCORE[t] || 0) + ' 分，题库共 ' + n + ' 题）</span><input type="number" id="ex_' + t + '" min="0" max="' + n + '" value="' + Math.min(defaults[t] || 0, n) + '"></div>';
    }).join('') +
    '<div class="fld"><span>限时（分钟）</span><input type="number" id="exMin" min="1" max="300" value="30"></div>' +
    '<div class="row" style="justify-content:flex-end"><button class="btn" id="mCancel">取消</button><button class="btn primary" id="mOk">开始考试</button></div>');
  var sync = function () {
    var keys = Array.prototype.map.call(document.querySelectorAll('#exGroups input:checked'), function (i) { return i.value; });
    Array.prototype.forEach.call(document.querySelectorAll('.ex-row'), function (row) {
      var on = keys.indexOf(row.dataset.group) >= 0;
      row.style.display = on ? '' : 'none';
      var inp = row.querySelector('input');
      if (inp) inp.disabled = !on;
    });
  };
  Array.prototype.forEach.call(document.querySelectorAll('#exGroups input'), function (i) { i.onchange = sync; });
  sync();
  document.getElementById('mCancel').onclick = closeModal;
  document.getElementById('mOk').onclick = function () {
    var keys = Array.prototype.map.call(document.querySelectorAll('#exGroups input:checked'), function (i) { return i.value; });
    if (!keys.length) { toast('请至少选择一种题型'); return; }
    var types = groupTypes(keys);
    var picked = [], meta = {};
    avail.forEach(function (t) {
      if (types.indexOf(t) < 0) return;
      var n = Math.max(0, +document.getElementById('ex_' + t).value || 0);
      meta[t] = n; picked = picked.concat(shuffle(qs.filter(function (q) { return q.type === t; })).slice(0, n));
    });
    if (!picked.length) { toast('请至少选择一道题'); return; }
    var min = Math.max(1, +document.getElementById('exMin').value || 30);
    curState().exam = { ids: shuffle(picked).map(function (q) { return q.id; }), counts: meta, picked: {}, text: {}, self: {}, startAt: Date.now(), minutes: min, cur: 0, submitted: false };
    save(); closeModal(); location.hash = '#/exam'; exam();
  };
}
function startTimer() {
  clearInterval(timerId);
  var tick = function () {
    var el = document.getElementById('timer'); if (!el) { clearInterval(timerId); return; }
    var e = curState().exam; if (!e || e.submitted) { clearInterval(timerId); return; }
    var left = Math.max(0, Math.floor((e.startAt + e.minutes * 60000 - Date.now()) / 1000));
    el.textContent = ('' + Math.floor(left / 60)).padStart(2, '0') + ':' + ('' + (left % 60)).padStart(2, '0');
    el.classList.toggle('warn', left < 300);
    if (left <= 0) submitExam(true);
  };
  tick(); timerId = setInterval(tick, 1000);
}
function exam() {
  var e = curState().exam;
  if (!e) { app.innerHTML = '<h2 class="sec" style="margin-top:0">模拟考试</h2>' + emptyCard('当前没有进行中的考试', '<div class="row"><button class="btn primary" id="btnExamNew">开始一场模拟考试</button><a class="btn" href="#/home">返回首页</a></div>'); document.getElementById('btnExamNew').onclick = examModal; return; }
  if (e.submitted) return examResult();
  if (!e.text) e.text = {};
  if (!e.self) e.self = {};
  var q = byId(e.ids[e.cur]), picked = e.picked[q.id] || [], subj = SUBJECTIVE_TYPES.indexOf(q.type) >= 0;
  var answeredOf = function (id) { var qq = byId(id); return (e.picked[id] || []).length > 0 || !!(qq && SUBJECTIVE_TYPES.indexOf(qq.type) >= 0 && String(e.text[id] || '').trim()); };
  var answered = e.ids.filter(answeredOf).length;
  var full = 0; Object.keys(e.counts).forEach(function (t) { full += e.counts[t] * (EXAM_SCORE[t] || 0); });
  app.innerHTML = '<section class="card"><div class="row between"><div class="row"><b>模拟考试</b><span class="timer" id="timer">--:--</span></div><button class="btn danger small" id="btnHandIn">交卷</button></div>' +
    '<div class="muted small" style="margin-top:2px">共 ' + e.ids.length + ' 题 · 满分 ' + full + ' 分 · 已答 <span id="ansCount">' + answered + '</span> 题</div>' +
    '<div class="palette" style="margin-top:12px">' + e.ids.map(function (id, i) { return '<button class="pal ' + (answeredOf(id) ? 'done' : '') + ' ' + (i === e.cur ? 'cur' : '') + '" data-i="' + i + '">' + (i + 1) + '</button>'; }).join('') + '</div></section>' +
    '<section class="card" style="margin-top:14px"><div class="row between small muted"><span>第 ' + (e.cur + 1) + ' 题 ' + typeTag(q.type) + (q.type === 'multi' ? '（可选多项）' : '') + '</span></div>' +
    stemHTML(q) +
    (subj
      ? '<div class="muted small" style="margin:0 0 6px">本题交卷后自评：先写下要点，交卷时对照参考答案选“答对 / 答错”</div><textarea class="plain essay-editor" id="examText" placeholder="写下你的答案要点…">' + esc(e.text[q.id] || '') + '</textarea>'
      : '<div id="opts">' + optionsHTML(q, { picked: picked, locked: false }) + '</div>') +
    '<div class="row between" style="margin-top:10px"><button class="btn ghost" id="btnPrev" ' + (e.cur === 0 ? 'disabled' : '') + '>上一题</button><div class="row">' + (e.cur + 1 < e.ids.length ? '<button class="btn primary" id="btnNext">下一题</button>' : '') + '<button class="btn primary" id="btnHandIn2">交卷</button></div></div></section>';
  startTimer();
  if (subj) {
    var ta = document.getElementById('examText');
    if (ta) ta.oninput = function () {
      e.text[q.id] = ta.value;
      clearTimeout(exam._t); exam._t = setTimeout(save, 400);
      var c = document.getElementById('ansCount');
      if (c) c.textContent = e.ids.filter(answeredOf).length;
    };
  } else {
    Array.prototype.forEach.call(app.querySelectorAll('#opts .opt'), function (b) { b.onclick = function () {
      var L = b.dataset.opt;
      e.picked[q.id] = q.type === 'single' || q.type === 'judge' ? [L] : (picked.indexOf(L) >= 0 ? picked.filter(function (x) { return x !== L; }) : picked.concat([L]).sort());
      save(); exam();
    }; });
  }
  Array.prototype.forEach.call(app.querySelectorAll('.pal'), function (b) { b.onclick = function () { e.cur = +b.dataset.i; save(); exam(); }; });
  document.getElementById('btnPrev').onclick = function () { e.cur--; save(); exam(); };
  var n = document.getElementById('btnNext'); if (n) n.onclick = function () { e.cur++; save(); exam(); };
  document.getElementById('btnHandIn').onclick = function () { submitExam(false); };
  document.getElementById('btnHandIn2').onclick = function () { submitExam(false); };
}
function submitExam(auto) {
  var st = curState(), e = st.exam; if (!e || e.submitted) return;
  if (!e.text) e.text = {};
  if (!e.self) e.self = {};
  var isSubj = function (id) { var q = byId(id); return !!q && SUBJECTIVE_TYPES.indexOf(q.type) >= 0; };
  var unanswered = e.ids.filter(function (id) {
    if (isSubj(id)) return !String(e.text[id] || '').trim();
    return !(e.picked[id] || []).length;
  });
  if (!auto && unanswered.length && !confirm('还有 ' + unanswered.length + ' 题未作答，确定交卷吗？')) return;
  clearInterval(timerId);
  var score = 0, right = 0;
  e.ids.forEach(function (id) {
    if (isSubj(id)) return;                        // 大题交卷后自评，先不计分
    var q = byId(id), p = e.picked[id] || [];
    var ok = p.length && sameSet(p, optionModel(q).answer);
    if (ok) { right++; score += EXAM_SCORE[q.type]; }
    if (p.length) recordResult(q, ok);
  });
  var full = 0; Object.keys(e.counts).forEach(function (t) { full += e.counts[t] * (EXAM_SCORE[t] || 0); });
  e.submitted = true; e.result = { score: score, full: full, right: right, secs: Math.max(1, Math.round((Date.now() - e.startAt) / 1000)), auto: !!auto };
  save(); examResult();
}
function examResult() {
  var e = curState().exam, r = e.result;
  if (!e.self) e.self = {};
  var isSubj = function (id) { var q = byId(id); return !!q && SUBJECTIVE_TYPES.indexOf(q.type) >= 0; };
  var score = 0, right = 0, pending = 0;
  e.ids.forEach(function (id) {
    var q = byId(id);
    if (isSubj(id)) {
      if (e.self[id] === true) { score += EXAM_SCORE[q.type] || 0; right++; }
      else if (e.self[id] !== false) pending++;
      return;
    }
    var p = e.picked[id] || [];
    if (p.length && sameSet(p, optionModel(q).answer)) { score += EXAM_SCORE[q.type]; right++; }
  });
  r.score = score; r.right = right;
  var judgeOf = function (id) {
    var q = byId(id); if (!q) return 'bad';
    if (isSubj(id)) return e.self[id] === true ? 'ok' : (e.self[id] === false ? 'bad' : '');
    var p = e.picked[id] || []; return !!(p.length && sameSet(p, optionModel(q).answer)) ? 'ok' : 'bad';
  };
  app.innerHTML = '<section class="card" style="text-align:center"><div class="muted small">模拟考试成绩' + (r.auto ? '（已到时间，自动交卷）' : '') + '</div>' +
    '<div class="score">' + score + '<span style="font-size:20px;color:var(--muted)"> / ' + r.full + ' 分</span></div>' +
    '<div class="muted">答对 ' + right + ' / ' + e.ids.length + ' 题' + (pending ? ' · 待自评 ' + pending + ' 题' : '') + ' · 正确率 ' + Math.round(right / e.ids.length * 100) + '% · 用时 ' + fmtTime(r.secs) + '</div>' +
    (pending ? '<div class="muted small" style="margin-top:6px">往下找到“待自评”的大题，对照参考答案点“答对 / 答错”，分数会实时更新。</div>' : '') +
    '<div class="row" style="justify-content:center;margin-top:16px"><button class="btn primary" id="btnExamAgain">再来一套</button><button class="btn" id="btnExamHome">返回首页</button></div></section>' +
    '<h2 class="sec">逐题回顾 <span class="muted small">（点击题号跳转）</span></h2><div class="card" style="padding:14px"><div class="palette">' +
    e.ids.map(function (id, i) { var s = judgeOf(id); return '<button class="pal ' + (s === 'ok' ? 'ok' : s === 'bad' ? 'bad' : '') + '" data-i="' + i + '">' + (i + 1) + '</button>'; }).join('') + '</div></div>' +
    '<div style="margin-top:14px">' + e.ids.map(function (id, i) {
      var q = byId(id), p = e.picked[id] || [], sub = isSubj(id), s = judgeOf(id);
      var status = sub ? (e.self[id] === true ? '<span class="ans">自评答对</span>' : e.self[id] === false ? '<span style="color:var(--bad)">自评答错</span>' : '<span class="muted">待自评</span>') : (s === 'ok' ? '<span class="ans">答对</span>' : '<span style="color:var(--bad)">答错</span>');
      var bodyHtml = '';
      if (sub) {
        bodyHtml = (e.text[id] ? '<div class="answer-box"><div class="ab-title">你的作答</div><div class="ab-main">' + esc(e.text[id]) + '</div></div>' : '<div class="result bad"><b>未作答</b></div>') +
          answerPanelHTML(q) +
          (e.self[id] === undefined
            ? '<div class="row"><button class="btn primary" data-self="ok" data-id="' + id + '" data-i="' + i + '">答对 +' + (EXAM_SCORE[q.type] || 0) + ' 分</button><button class="btn danger" data-self="bad" data-id="' + id + '" data-i="' + i + '">答错</button></div>'
            : resultHTML(e.self[id] === true, '（自评）'));
      } else {
        bodyHtml = (p.length ? resultHTML(s === 'ok') : '<div class="result bad"><b>未作答</b> · 正确答案：' + esc(answerText(q)) + '</div>') + answerPanelHTML(q);
      }
      return '<section class="card" id="rv-' + i + '" style="margin-bottom:12px"><div class="row between small muted"><span>第 ' + (i + 1) + ' 题 · ' + esc(q.topic) + ' ' + typeTag(q.type) + '</span><span>' + status + (sub ? '' : (p.length ? ' · 你选了 ' + p.join(' ') : ' · 未作答')) + '</span></div>' +
        stemHTML(q, 'stem') + (sub ? '' : optionsHTML(q, { picked: p, locked: true })) + bodyHtml + '</section>';
    }).join('') + '</div>';
  document.getElementById('btnExamAgain').onclick = examModal;
  document.getElementById('btnExamHome').onclick = function () { curState().exam = null; save(); location.hash = '#/home'; };
  Array.prototype.forEach.call(app.querySelectorAll('.pal'), function (b) { b.onclick = function () { var el = document.getElementById('rv-' + b.dataset.i); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }; });
  Array.prototype.forEach.call(app.querySelectorAll('[data-self]'), function (b) { b.onclick = function () {
    var id = b.dataset.id, ok = b.dataset.self === 'ok', q = byId(id), i = b.dataset.i;
    e.self[id] = ok; recordResult(q, ok); save(); examResult();
    var el = document.getElementById('rv-' + i); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }; });
  remindExportIfNeeded();
}

/* ===================== 页面：错题本 / 收藏 ===================== */
function questionPreview(q) { return '<details><summary class="small">查看选项、答案与解析</summary><div style="margin-top:8px">' + (q.type === 'code' ? '' : optionsHTML(q, { picked: [], locked: true, static: true })) + answerPanelHTML(q) + '</div></details>'; }
function listPage(kind) {
  var st = curState(), map = kind === 'wrong' ? st.wrong : st.fav;
  var ids = Object.keys(map).filter(function (id) { return byId(id); });
  var title = kind === 'wrong' ? '错题本' : '收藏题';
  var masteredHTML = '';
  if (kind === 'wrong') {
    var masteredIds = Object.keys(st.mastered || {}).filter(function (id) { return byId(id) && !st.wrong[id]; });
    if (masteredIds.length) {
      masteredHTML = '<details class="card" style="margin-top:16px;padding:14px"><summary><b>已掌握归档 ' + masteredIds.length + ' 题</b><span class="muted small">（连续答对 ' + WRONG_TARGET + ' 次后移出，保留错误次数和掌握时间）</span></summary>' +
        masteredIds.map(function (id) {
          var q = byId(id), m = st.mastered[id] || {};
          return '<div class="list-item"><div class="row between small muted"><span>' + esc(q.topic) + ' ' + typeTag(q.type) + ' · 累计答错 ' + (m.totalWrongCount || m.wrongCount || 1) + ' 次' + (m.relapseCount ? ' · 重做后再次掌握' : '') + '</span><span>' + (m.masteredAt ? fmtDate(m.masteredAt) + ' 掌握' : '') + '</span></div>' + stemHTML(q, 'stem-sm') + '</div>';
        }).join('') + '</details>';
    }
  }
  app.innerHTML = '<div class="row between"><h2 class="sec" style="margin:0">' + title + ' <span class="muted small">' + ids.length + ' 题</span></h2><button class="btn primary" id="btnRedo" ' + (ids.length ? '' : 'disabled') + '>' + (kind === 'wrong' ? '重做错题' : '练习收藏题') + '</button></div>' +
    (kind === 'wrong' ? '<p class="muted small" style="margin:6px 0 16px">练习和模拟考试中答错的题会自动收录；之后在任意练习中每题<b>连续答对 ' + WRONG_TARGET + ' 次</b>后自动移出并进入已掌握归档，中途答错则重新计数。填空题自评“我答对了”、代码题自评“已掌握”同样计入。</p>' : '<p class="muted small" style="margin:6px 0 16px">答题时点击“☆ 收藏”即可加入；收藏不影响错题本。</p>') +
    (ids.length ? ids.map(function (id) { var q = byId(id); return '<div class="list-item"><div class="row between small muted"><span>' + esc(q.topic) + ' ' + typeTag(q.type) + (kind === 'wrong' ? ' · 连续答对 ' + map[id].streak + '/' + WRONG_TARGET + (map[id].wrongCount ? ' · 已错 ' + map[id].wrongCount + ' 次' : '') : '') + '</span><button class="btn small ghost" data-remove="' + id + '">' + (kind === 'wrong' ? '手动移出' : '取消收藏') + '</button></div>' + stemHTML(q, 'stem-sm') + questionPreview(q) + '</div>'; }).join('') : emptyCard(kind === 'wrong' ? '错题本是空的' : '还没有收藏的题目', kind === 'wrong' ? '继续保持。练习中答错的题会自动出现在这里。' : '答题时点击“☆ 收藏”即可加入。')) +
    masteredHTML +
    '<div class="row" style="margin-top:16px"><a class="btn" href="#/home">返回首页</a></div>';
  document.getElementById('btnRedo').onclick = function () { startPractice(kind, shuffle(ids), ''); };
  Array.prototype.forEach.call(app.querySelectorAll('[data-remove]'), function (b) { b.onclick = function () { delete map[b.dataset.remove]; save(); listPage(kind); }; });
}

/* ===================== 页面：背题模式 ===================== */
var reciteTopic = '';
function recitePage() {
  var b = curBank(); if (!b) { app.innerHTML = noBank(); return; }
  var tps = topics(); if (tps.map(function (t) { return t.name; }).indexOf(reciteTopic) < 0) reciteTopic = tps.length ? tps[0].name : '';
  var qs = questions().filter(function (q) { return q.topic === reciteTopic; });
  var hide = S.ui.reciteHide;
  app.innerHTML = '<div class="card"><div class="row between"><div class="row"><label class="small muted" for="reciteTopic">专题</label><select id="reciteTopic" style="width:auto">' + tps.map(function (t) { return '<option ' + (t.name === reciteTopic ? 'selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') + '</select></div>' +
    '<label class="chk small"><input type="checkbox" id="reciteHide" ' + (hide ? 'checked' : '') + '> 隐藏答案（自测模式）</label></div>' + (topicTitle(reciteTopic) ? '<div class="muted small" style="margin-top:4px">' + esc(topicTitle(reciteTopic)) + '</div>' : '') + '</div>' +
    '<div style="margin-top:14px">' + (qs.map(function (q, i) {
      var show = !hide || reciteRevealed[q.id];
      return '<div class="card" style="margin-bottom:12px"><div class="row between small muted"><span>第 ' + (i + 1) + ' 题 ' + typeTag(q.type) + '</span>' + (show ? '<b class="ans">答案：' + esc(answerText(q)) + '</b>' : '<button class="btn small" data-show="' + q.id + '">显示答案</button>') + '</div>' +
        (q.type === 'code' ? '<div class="stem" style="font-size:16px;margin-bottom:8px">' + esc(q.title || q.stem) + '</div>' + (q.desc && q.desc.length ? '<div class="kv">' + q.desc.map(function (d) { return '<div>' + esc(d) + '</div>'; }).join('') + '</div>' : '') : stemHTML(q, 'stem')) +
        (q.type === 'single' || q.type === 'multi' || q.type === 'judge' ? optionsHTML(Object.assign({}, q, optionModel(q)), { picked: [], locked: show, static: true }) : '') +
        (show ? answerPanelHTML(q) : '') + '</div>';
    }).join('') || emptyCard('该专题暂无题目', '')) + '</div>';
  document.getElementById('reciteTopic').onchange = function (e) { reciteTopic = e.target.value; reciteRevealed = {}; recitePage(); };
  document.getElementById('reciteHide').onchange = function (e) { S.ui.reciteHide = e.target.checked; reciteRevealed = {}; save(); recitePage(); };
  Array.prototype.forEach.call(app.querySelectorAll('[data-show]'), function (b) { b.onclick = function () { reciteRevealed[b.dataset.show] = true; recitePage(); }; });
}

/* ===================== 页面：题库管理 ===================== */
var manageTab = 'list', listFilter = { topic: '', type: '', q: '' }, editingId = null, editDraft = null, importParsed = null;
function managePage() {
  if (!curBank()) { app.innerHTML = noBank(); return; }
  var tabs = [['list', '题目列表'], ['edit', '新增题目'], ['import', '批量导入'], ['banks', '题库管理'], ['data', '备份与重置']];
  app.innerHTML = '<h2 class="sec" style="margin-top:0">题库管理 <span class="muted small">' + esc(bankName(curBank())) + '</span></h2><div class="tabs">' + tabs.map(function (t) { return '<button class="tab ' + (manageTab === t[0] ? 'active' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div><div id="tabBody"></div>';
  Array.prototype.forEach.call(app.querySelectorAll('.tab'), function (b) { b.onclick = function () { manageTab = b.dataset.tab; if (manageTab !== 'edit') { editingId = null; editDraft = null; } managePage(); }; });
  var body = document.getElementById('tabBody');
  if (manageTab === 'list') renderList(body); else if (manageTab === 'edit') renderEdit(body); else if (manageTab === 'import') renderImport(body); else if (manageTab === 'banks') renderBanks(body); else renderData(body);
}
function renderList(body) {
  var qs = questions().filter(function (q) { return (!listFilter.topic || q.topic === listFilter.topic) && (!listFilter.type || q.type === listFilter.type) && (!listFilter.q || q.stem.indexOf(listFilter.q) >= 0 || (q.title || '').indexOf(listFilter.q) >= 0); });
  var st = curState(), deletedIds = Object.keys(st.deleted).filter(function (id) { return byId(id); });
  body.innerHTML = '<div class="card" style="padding:14px"><div class="row"><select id="fTopic" style="width:auto"><option value="">全部专题</option>' + topics().map(function (t) { return '<option ' + (t.name === listFilter.topic ? 'selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') + '</select>' +
    '<select id="fType" style="width:auto"><option value="">全部题型</option>' + ALL_TYPES.map(function (t) { return '<option value="' + t + '" ' + (listFilter.type === t ? 'selected' : '') + '>' + typeName(t) + '题</option>'; }).join('') + '</select>' +
    '<input type="text" id="fQ" placeholder="搜索题干关键字" value="' + esc(listFilter.q) + '" style="flex:1;min-width:150px"><span class="muted small">' + qs.length + ' 题</span></div></div>' +
    '<div class="card tbl-wrap" style="margin-top:12px;padding:0"><table class="tbl"><thead><tr><th>专题</th><th>题型</th><th>题干</th><th>答案</th><th style="white-space:nowrap">操作</th></tr></thead><tbody>' +
    (qs.map(function (q) { var s = q.title || q.stem; return '<tr><td style="white-space:nowrap">' + esc(q.topic) + '</td><td>' + typeName(q.type) + '</td><td class="stem-cell">' + esc(s.length > 60 ? s.slice(0, 60) + '…' : s) + '</td><td>' + esc((q.type === 'blank' ? q.answerText : answerText(q)).slice(0, 20)) + '</td><td style="white-space:nowrap"><button class="btn small" data-edit="' + q.id + '">编辑</button> <button class="btn small danger" data-del="' + q.id + '">删除</button></td></tr>'; }).join('') || '<tr><td colspan="5" class="muted">没有符合条件的题目</td></tr>') + '</tbody></table></div>' +
    (deletedIds.length ? '<h3 class="sec" style="font-size:17px">已删除的题目（' + deletedIds.length + '）</h3><div class="card" style="padding:14px">' + deletedIds.map(function (id) { var q = byId(id); return '<div class="row between small" style="padding:6px 0;border-bottom:1px solid var(--line)"><span style="flex:1">' + esc((q.title || q.stem).slice(0, 50)) + '</span><button class="btn small" data-restore="' + id + '">恢复</button></div>'; }).join('') + '</div>' : '');
  document.getElementById('fTopic').onchange = function (e) { listFilter.topic = e.target.value; renderList(body); };
  document.getElementById('fType').onchange = function (e) { listFilter.type = e.target.value; renderList(body); };
  document.getElementById('fQ').oninput = function (e) { listFilter.q = e.target.value.trim(); clearTimeout(renderList._t); renderList._t = setTimeout(function () { renderList(body); }, 250); };
  Array.prototype.forEach.call(body.querySelectorAll('[data-edit]'), function (b) { b.onclick = function () { editingId = b.dataset.edit; editDraft = null; manageTab = 'edit'; managePage(); }; });
  Array.prototype.forEach.call(body.querySelectorAll('[data-del]'), function (b) { b.onclick = function () {
    var id = b.dataset.del, q = byId(id); if (!q) return;
    if (!confirm('确定删除这道题吗？\n' + (q.title || q.stem).slice(0, 40))) return;
    var st = curState();
    if (isBuiltinQ(q)) { st.deleted[id] = true; delete st.overrides[id]; } else { st.custom = st.custom.filter(function (x) { return x.id !== id; }); delete st.deleted[id]; }
    delete st.fav[id]; delete st.wrong[id]; delete st.mastered[id];
    save(); toast('已删除'); renderList(body);
  }; });
  Array.prototype.forEach.call(body.querySelectorAll('[data-restore]'), function (b) { b.onclick = function () { delete curState().deleted[b.dataset.restore]; save(); toast('已恢复'); renderList(body); }; });
}
function blankDraft() { return { topic: topics().length ? topics()[0].name : '', newTopic: '', type: 'single', stem: '', code: '', options: ['', '', '', ''], answer: [], judge: 'T', answerText: '', title: '', desc: '', refCode: '', score: '', analysis: '', analysisAI: false }; }
function draftFrom(q) { return { topic: q.topic, newTopic: '', type: q.type, stem: q.stem || '', code: q.code || '', options: (q.options || []).slice(), answer: (q.answer || []).filter(function (x) { return LETTERS.indexOf(x) >= 0; }), judge: q.answer === 'F' ? 'F' : 'T', answerText: q.answerText || (q.answer || []).join(' 或 '), title: q.title || '', desc: (q.desc || []).join('\n'), refCode: q.refCode || '', score: q.score || '', analysis: q.analysis || '', analysisAI: !!q.analysisAI }; }
function readEditForm() {
  var g = function (id) { var el = document.getElementById(id); return el && el.value != null ? String(el.value) : ''; };
  var d = { topic: g('eTopic'), newTopic: g('eNewTopic').trim(), type: g('eType'), stem: g('eStem').trim(), code: g('eCode').trim(), analysis: g('eAnalysis').trim(), analysisAI: document.getElementById('eAI') && document.getElementById('eAI').checked, options: [], answer: [], judge: g('eJudge'), answerText: g('eAnswerText').trim(), title: g('eTitle').trim(), desc: g('eDesc').trim(), refCode: g('eRefCode').trim(), score: g('eScore').trim() };
  Array.prototype.forEach.call(document.querySelectorAll('.opt-row'), function (row) { d.options.push(row.querySelector('input[type=text]').value.trim()); if (row.querySelector('input[type=checkbox]').checked) d.answer.push(row.querySelector('input[type=checkbox]').value); });
  return d;
}
function renderEdit(body) {
  var q = editingId ? byId(editingId) : null;
  if (!editDraft) editDraft = q ? draftFrom(q) : blankDraft();
  var d = editDraft, tps = topics();
  var needOptions = d.type === 'single' || d.type === 'multi';
  body.innerHTML = '<section class="card"><h3 style="margin-top:0">' + (q ? '编辑题目' : '新增题目') + '</h3>' +
    '<div class="row" style="margin-bottom:12px"><label class="fld" style="margin:0"><span>所属专题</span><select id="eTopic" style="width:auto">' + tps.map(function (t) { return '<option ' + (t.name === d.topic ? 'selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') + '</select></label>' +
    '<label class="fld" style="margin:0;flex:1;min-width:160px"><span>或输入新专题名称</span><input type="text" id="eNewTopic" value="' + esc(d.newTopic) + '" placeholder="留空则使用左侧专题"></label>' +
    '<label class="fld" style="margin:0"><span>题型</span><select id="eType" style="width:auto">' + ALL_TYPES.map(function (t) { return '<option value="' + t + '" ' + (d.type === t ? 'selected' : '') + '>' + typeName(t) + '题</option>'; }).join('') + '</select></label></div>' +
    (d.type === 'code' ? '<label class="fld"><span>题目名称</span><input type="text" id="eTitle" value="' + esc(d.title) + '"></label><label class="fld"><span>题目描述（每行一条，可写成“标签：内容”，如“样例输入：1994”）</span><textarea id="eDesc" class="plain">' + esc(d.desc) + '</textarea></label>' : '<label class="fld"><span>题干</span><textarea id="eStem" placeholder="例如：中国近现代史的时限是（　　）。">' + esc(d.stem) + '</textarea></label>') +
    '<label class="fld"><span>题干中的代码（可选，显示在题干下方）</span><textarea id="eCode" class="code" placeholder="留空则不显示">' + esc(d.code) + '</textarea></label>' +
    (needOptions ? '<div class="fld"><span>选项（勾选正确答案）</span><div id="optRows">' + d.options.map(function (o, i) { return '<div class="opt-row"><input type="checkbox" value="' + LETTERS[i] + '" ' + (d.answer.indexOf(LETTERS[i]) >= 0 ? 'checked' : '') + ' title="正确答案"><span class="ol" style="margin:0">' + LETTERS[i] + '</span><input type="text" value="' + esc(o) + '" placeholder="选项 ' + LETTERS[i] + '" style="flex:1">' + (d.options.length > 2 ? '<button class="btn small ghost" data-rmopt="' + i + '">×</button>' : '') + '</div>'; }).join('') + '</div><button class="btn small" id="btnAddOpt" ' + (d.options.length >= 6 ? 'disabled' : '') + '>添加选项</button></div>' : '') +
    (d.type === 'judge' ? '<label class="fld"><span>正确答案</span><select id="eJudge" style="width:auto"><option value="T" ' + (d.judge === 'T' ? 'selected' : '') + '>正确</option><option value="F" ' + (d.judge === 'F' ? 'selected' : '') + '>错误</option></select></label>' : '') +
    (d.type === 'blank' ? '<label class="fld"><span>参考答案（多种写法用“ 或 ”分隔，如：.py 或 py）</span><input type="text" id="eAnswerText" value="' + esc(d.answerText) + '"></label>' : '') +
    (SUBJECTIVE_TYPES.indexOf(d.type) >= 0 ? '<label class="fld"><span>参考答案（要点即可，可多行；答题后在自己的作答下方展示）</span><textarea id="eAnswerText" class="plain" style="min-height:120px">' + esc(d.answerText) + '</textarea></label>' : '') +
    (d.type === 'code' ? '<label class="fld"><span>参考代码</span><textarea id="eRefCode" class="code" style="min-height:160px">' + esc(d.refCode) + '</textarea></label><label class="fld"><span>分值（可选）</span><input type="text" id="eScore" value="' + esc(d.score) + '" style="width:120px"></label>' : '') +
    '<label class="fld"><span>解析（答题后显示）</span><textarea id="eAnalysis" class="plain" placeholder="填写答案说明、知识点或记忆提示">' + esc(d.analysis) + '</textarea><label class="chk small" style="margin-top:6px"><input type="checkbox" id="eAI" ' + (d.analysisAI ? 'checked' : '') + '> 标记为 AI 编写</label></label>' +
    '<div class="row"><button class="btn primary" id="btnSave">保存题目</button>' + (q ? '<button class="btn" id="btnResetEdit">还原为原始题目</button>' : '') + '<button class="btn" id="btnCancelEdit">取消</button></div></section>';
  document.getElementById('eType').onchange = function (e) { editDraft = readEditForm(); editDraft.type = e.target.value; if (editDraft.type === 'single' || editDraft.type === 'multi') { if (!editDraft.options.length) editDraft.options = ['', '', '', '']; } renderEdit(body); };
  var add = document.getElementById('btnAddOpt'); if (add) add.onclick = function () { editDraft = readEditForm(); if (editDraft.options.length < 6) editDraft.options.push(''); renderEdit(body); };
  Array.prototype.forEach.call(body.querySelectorAll('[data-rmopt]'), function (b) { b.onclick = function () { editDraft = readEditForm(); var i = +b.dataset.rmopt; editDraft.options.splice(i, 1); editDraft.answer = editDraft.answer.filter(function (L) { return LETTERS.indexOf(L) !== i; }).map(function (L) { var k = LETTERS.indexOf(L); return LETTERS[k > i ? k - 1 : k]; }); renderEdit(body); }; });
  document.getElementById('btnCancelEdit').onclick = function () { editingId = null; editDraft = null; manageTab = 'list'; managePage(); };
  var reset = document.getElementById('btnResetEdit'); if (reset) reset.onclick = function () { var o = (curBank().questions || []).filter(function (x) { return x.id === editingId; })[0]; if (o && confirm('放弃对此题的所有修改，恢复为原始题目？')) { var st = curState(); delete st.overrides[editingId]; delete st.deleted[editingId]; save(); editingId = null; editDraft = null; manageTab = 'list'; managePage(); } };
  document.getElementById('btnSave').onclick = function () {
    var f = readEditForm();
    var topic = f.newTopic || f.topic; if (!topic) return toast('请选择或输入专题');
    var nq = { id: editingId || uniqueId('C'), topic: topic, type: f.type, analysis: f.analysis, analysisAI: f.analysisAI, builtin: false, createdAt: editingId ? undefined : Date.now() };
    if (f.type === 'code') {
      if (!f.title) return toast('请填写题目名称');
      nq.title = f.title; nq.stem = f.title; nq.desc = f.desc.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean); nq.refCode = f.refCode; nq.score = f.score; nq.answer = [];
    } else {
      if (!f.stem) return toast('请填写题干');
      nq.stem = f.stem; nq.code = f.code; nq.answerText = f.answerText;
      if (f.type === 'judge') nq.answer = f.judge;
      else if (f.type === 'blank') { var a = f.answerText.trim(); if (!a) return toast('请填写参考答案'); nq.answer = /；/.test(a) ? [a] : a.split(/\s+或\s+/).map(function (x) { return x.trim(); }).filter(Boolean); }
      else if (SUBJECTIVE_TYPES.indexOf(f.type) >= 0) { var sa = f.answerText.trim(); if (!sa) return toast('请填写参考答案'); nq.answerText = sa; nq.answer = []; }
      else { var opts = f.options.filter(Boolean); if (opts.length < 2) return toast('至少填写两个选项'); if (f.options.some(function (o, i) { return !o && i < f.options.length - 1; })) return toast('选项中间不能留空'); if (!f.answer.length) return toast('请勾选正确答案'); if (f.type === 'single' && f.answer.length > 1) return toast('单选题只能有一个正确答案'); nq.options = opts; nq.answer = f.answer.filter(function (L) { return LETTERS.indexOf(L) < opts.length; }).sort(); nq.answerText = nq.answer.join(' '); }
    }
    var st = curState();
    if (!editingId) { st.custom.push(nq); toast('已新增题目'); }
    else {
      var old = byId(editingId);
      if (old && isBuiltinQ(old)) { st.overrides[editingId] = Object.assign({}, old, nq, { id: editingId, builtin: true, createdAt: old.createdAt, updatedAt: Date.now() }); delete st.deleted[editingId]; }
      else { nq.id = editingId; nq.createdAt = old && old.createdAt; nq.updatedAt = Date.now(); st.custom = st.custom.map(function (x) { return x.id === editingId ? nq : x; }); }
      toast('已保存修改');
    }
    save(); editingId = null; editDraft = null; manageTab = 'list'; managePage();
  };
}
function renderImport(body) {
  var tps = topics();
  body.innerHTML = '<section class="card"><h3 style="margin-top:0">批量导入题目</h3>' +
    '<p class="muted small">支持两种格式，程序会自动识别：<br>① 简洁格式：题号开头，答案写在题干括号里或题末“答案：”，选项用 A. B. C. D.；<br>② 带解析格式：题目以“### 单选题 1. …”开头，选项用表格竖线分隔，含“正确答案：”“解析：”，可直接粘贴解析文档内容。<br>用“专题一”“# 作业一：…”或“## 判断题”这样的单独行设置专题和题型；代码题用“参考代码：”引导代码。</p>' +
    '<pre class="example"># 专题十四              ← 可选：设置后续题目的专题\n一、单选题              ← 可选：切换后续题型（单选题/多选题/判断题/填空题/代码题）\n\n1.测试单选题（ B ）。\nA.选项一\nB.选项二\nC.选项三\nD.选项四\n\n2.测试多选题（ A,C ）。\nA.选项一\nB.选项二\nC.选项三\nD.选项四\n\n判断题\n1.Python 是解释型语言。\n答案：正确\n解析：Python 由解释器逐行执行。\n\n填空题\n1.表达式 3 and 5 的值为____。\n答案：5\n\n代码题\n1.求两数之和\n描述：输入两个整数，输出它们的和\n参考代码：\na, b = map(int, input().split())\nprint(a + b)</pre>' +
    '<div class="row" style="margin:12px 0"><label class="small">导入到 <select id="impTarget" style="width:auto"><option value="current">当前题库</option><option value="new">新建题库</option></select></label><label class="small">新题库名称 <input type="text" id="impBankName" placeholder="选择“新建题库”时填写" style="width:auto"></label>' +
    '<label class="small">默认专题 <select id="impTopic" style="width:auto">' + tps.map(function (t) { return '<option>' + esc(t.name) + '</option>'; }).join('') + '</select></label><label class="small">或新专题 <input type="text" id="impNewTopic" placeholder="留空则用左侧" style="width:auto"></label>' +
    '<label class="small">默认题型 <select id="impType" style="width:auto">' + ALL_TYPES.map(function (t) { return '<option value="' + t + '">' + typeName(t) + '</option>'; }).join('') + '</select></label>' +
    '<label class="chk small"><input type="checkbox" id="impSkipDup" checked> 跳过重复题</label></div>' +
    '<textarea id="impText" placeholder="在此粘贴题目文本……" style="min-height:220px"></textarea>' +
    '<div class="row" style="margin-top:12px"><button class="btn" id="btnPreview">预览解析结果</button><button class="btn primary" id="btnImport" disabled>导入</button><span class="muted small" id="impInfo"></span></div><div id="impPreview" style="margin-top:12px"></div></section>';
  importParsed = null;
  var getTarget = function () { var el = document.getElementById('impTarget'); return el ? el.value : 'current'; };
  var calcDupFlags = function () {
    if (!importParsed) return [];
    var existing = {}, batch = {};
    if (getTarget() !== 'new') questions(curId()).forEach(function (q) { var fp = questionFingerprint(q); if (fp) existing[fp] = true; });
    return importParsed.questions.map(function (q) {
      var fp = questionFingerprint(q);
      var dup = !!(fp && (existing[fp] || batch[fp]));
      if (fp) batch[fp] = true;
      return dup;
    });
  };
  var paintPreview = function () {
    if (!importParsed) return;
    var flags = calcDupFlags();
    var dupN = flags.filter(Boolean).length;
    var skipEl = document.getElementById('impSkipDup');
    var skipDup = !skipEl || skipEl.checked;
    document.getElementById('impInfo').textContent = '识别到 ' + importParsed.questions.length + ' 题' + (importParsed.errors.length ? '，' + importParsed.errors.length + ' 处问题' : '') + (dupN ? '，疑似重复 ' + dupN + ' 题' + (skipDup ? '（将跳过）' : '') : '');
    document.getElementById('impPreview').innerHTML = (importParsed.errors.length ? '<div class="result bad small">' + importParsed.errors.map(esc).join('<br>') + '</div>' : '') +
      (dupN ? '<div class="result small" style="background:var(--soft);color:var(--muted)">有 ' + dupN + ' 题与当前题库或本批题目内容一致；取消勾选“跳过重复题”仍可强制导入。</div>' : '') +
      importParsed.questions.map(function (q, i) { return '<div class="list-item"><div class="row between small muted"><span>' + (i + 1) + '. ' + esc(q.topic) + ' ' + typeTag(q.type) + ' · 答案 ' + esc(answerText(q)) + '</span>' + (flags[i] ? '<span class="tag judge">疑似重复</span>' : '') + '</div><div class="stem-sm">' + esc(q.title || q.stem) + '</div></div>'; }).join('');
  };
  var doParse = function () {
    var topic = document.getElementById('impNewTopic').value.trim() || document.getElementById('impTopic').value;
    importParsed = parseImport(document.getElementById('impText').value, topic, document.getElementById('impType').value);
    document.getElementById('btnImport').disabled = !importParsed.questions.length;
    paintPreview();
  };
  document.getElementById('btnPreview').onclick = doParse;
  document.getElementById('impTarget').onchange = function () { if (importParsed) paintPreview(); };
  document.getElementById('impSkipDup').onchange = function () { if (importParsed) paintPreview(); };
  document.getElementById('impText').oninput = function () { importParsed = null; document.getElementById('btnImport').disabled = true; document.getElementById('impPreview').innerHTML = ''; document.getElementById('impInfo').textContent = ''; };
  document.getElementById('btnImport').onclick = function () {
    if (!importParsed) return doParse();
    var target = getTarget();
    var flags = calcDupFlags();
    var skipEl = document.getElementById('impSkipDup');
    var skipDup = !skipEl || skipEl.checked;
    var skipped = 0;
    var qs = [];
    importParsed.questions.forEach(function (q, i) {
      if (skipDup && flags[i]) { skipped++; return; }
      qs.push(Object.assign({}, q, { id: uniqueId('C') + i, builtin: false, createdAt: Date.now() }));
    });
    if (!qs.length) return toast('没有需要导入的新题（重复题已跳过）');
    if (target === 'new') {
      var name = document.getElementById('impBankName').value.trim(); if (!name) return toast('请填写新题库名称');
      var nb = { id: uniqueId('U'), name: name, subtitle: '导入创建 · ' + qs.length + ' 题', topics: [], questions: qs };
      var names = []; qs.forEach(function (q) { if (names.indexOf(q.topic) < 0) names.push(q.topic); }); nb.topics = names.map(function (n) { return { name: n, title: '' }; });
      S.userBanks.push(nb); S.current = nb.id; bankState(nb.id); renderBankSelect(); toast('已新建题库「' + name + '」并导入 ' + qs.length + ' 题' + (skipped ? '，跳过重复 ' + skipped + ' 题' : ''));
    } else { curState().custom = curState().custom.concat(qs); toast('已导入 ' + qs.length + ' 题' + (skipped ? '，跳过重复 ' + skipped + ' 题' : '')); }
    save(); manageTab = 'list'; managePage();
  };
}
function renderBanks(body) {
  var list = banks();
  body.innerHTML = '<section class="card"><h3 style="margin-top:0">我的题库</h3><p class="muted small">内置题库可以直接使用和修改；也可以新建空题库、从其他设备导出的题库文件导入，或通过“批量导入”把文档转换成新题库。</p>' +
    list.map(function (b) { var st = bankState(b.id); return '<div class="type-row"><div><b>' + esc(bankName(b)) + '</b>' + (b.id === curId() ? '<span class="tag">当前</span>' : '') + '<div class="muted small">' + esc(b.subtitle || '') + ' · ' + questions(b.id).length + ' 题 · 错题 ' + Object.keys(st.wrong).length + '</div>' + (b.source ? '<div class="muted small" title="' + esc(b.source) + '">来源：' + esc(b.source) + '</div>' : '') + '</div><div class="row">' + (b.id !== curId() ? '<button class="btn small primary" data-use="' + b.id + '">切换</button>' : '') + '<button class="btn small" data-rename="' + b.id + '">重命名</button><button class="btn small" data-export="' + b.id + '">导出</button>' + (S.userBanks.indexOf(b) >= 0 ? '<button class="btn small danger" data-delbank="' + b.id + '">删除</button>' : '') + '</div></div>'; }).join('') +
    '<div class="row" style="margin-top:16px"><input type="text" id="newBankName" placeholder="新题库名称" style="width:auto"><button class="btn primary" id="btnNewBank">新建空题库</button><label class="btn" style="position:relative;overflow:hidden">导入题库文件<input type="file" id="bankFile" accept=".json,application/json" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label></div></section>';
  document.getElementById('btnNewBank').onclick = function () { var name = document.getElementById('newBankName').value.trim(); if (!name) return toast('请填写题库名称'); var nb = { id: uniqueId('U'), name: name, subtitle: '', topics: [], questions: [] }; S.userBanks.push(nb); S.current = nb.id; bankState(nb.id); save(); renderBankSelect(); toast('已新建题库「' + name + '」'); manageTab = 'edit'; managePage(); };
  Array.prototype.forEach.call(body.querySelectorAll('[data-use]'), function (b) { b.onclick = function () { S.current = b.dataset.use; save(); renderBankSelect(); location.hash = '#/home'; }; });
  Array.prototype.forEach.call(body.querySelectorAll('[data-rename]'), function (b) { b.onclick = function () { var id = b.dataset.rename, name = prompt('请输入新的题库名称', bankName(bank(id))); if (name && name.trim()) { S.bankNames[id] = name.trim(); save(); renderBankSelect(); renderBanks(body); } }; });
  Array.prototype.forEach.call(body.querySelectorAll('[data-export]'), function (b) { b.onclick = function () { var bk = bank(b.dataset.export); download(bankName(bk).replace(/[\\/:*?"<>|]/g, '_') + '_题库.json', JSON.stringify({ app: 'quiz-hub', format: 'bank', version: VERSION, name: bankName(bk), subtitle: bk.subtitle || '', topics: topics(bk.id), questions: questions(bk.id) }, null, 1)); } });
  Array.prototype.forEach.call(body.querySelectorAll('[data-delbank]'), function (b) { b.onclick = function () { var id = b.dataset.delbank; if (!confirm('确定删除题库「' + bankName(bank(id)) + '」及其全部做题记录吗？')) return; S.userBanks = S.userBanks.filter(function (x) { return x.id !== id; }); delete S.banks[id]; delete S.bankNames[id]; if (S.current === id) S.current = banks()[0].id; save(); renderBankSelect(); renderBanks(body); toast('题库已删除'); }; });
  document.getElementById('bankFile').onchange = function (e) {
    var f = e.target.files[0]; if (!f) return;
    readTextFile(f, function (txt) {
      try { var j = JSON.parse(txt); var src = j.format === 'bank' ? j : (j.format === 'backup' && j.data && j.data.userBanks && j.data.userBanks.length === 1 ? null : null); if (!src || !Array.isArray(src.questions)) throw new Error('x');
        var nb = { id: uniqueId('U'), name: src.name || f.name.replace(/\.json$/, ''), subtitle: src.subtitle || '', topics: src.topics || [], questions: src.questions };
        var names = []; nb.questions.forEach(function (q) { if (names.indexOf(q.topic) < 0) names.push(q.topic); }); names.forEach(function (n) { if (!nb.topics.some(function (t) { return t.name === n; })) nb.topics.push({ name: n, title: '' }); });
        S.userBanks.push(nb); S.current = nb.id; bankState(nb.id); save(); renderBankSelect(); toast('已导入题库「' + nb.name + '」'); renderBanks(body);
      } catch (err) { toast('导入失败：不是有效的题库文件'); } });
  };
}
function renderData(body) {
  var st = curState();
  body.innerHTML = '<section class="card"><h3 style="margin-top:0">备份与重置</h3><p class="muted small">所有数据保存在当前浏览器中（本机存储 ' + (storageOk ? '可用' : '不可用') + '，浏览器数据库 ' + (idbOk ? '可用' : '不可用') + '）。换设备或清理浏览器数据前请先导出备份；在新设备上导入即可恢复。当前题库：自定义题目 ' + st.custom.length + ' 题，修改过的内置题目 ' + Object.keys(st.overrides).length + ' 题，已删除题目 ' + Object.keys(st.deleted).length + ' 题，已掌握归档 ' + Object.keys(st.mastered || {}).length + ' 题。</p>' +
    '<div class="fld"><span>导出全部备份（所有题库、题目修改、做题记录、错题本、收藏）</span><button class="btn primary" id="btnExport">导出备份文件</button></div>' +
    '<div class="fld"><span>导入完整备份（将覆盖当前所有数据，自动兼容旧版本）</span><input type="file" id="fileImport" accept=".json,application/json"></div>' +
    '<div class="fld"><span>导出我的题目包（只含自定义题和内置题修改，不含做题记录、错题和收藏）</span><span class="row"><button class="btn" id="btnExportLocal">导出全部题目</button><button class="btn ghost" id="btnExportLocalCurrent">仅当前题库</button></span></div>' +
    '<div class="fld"><span>合并导入题目包（按题目内容和 ID 跳过重复，不覆盖做题记录）</span><input type="file" id="fileLocalImport" accept=".json,application/json"></div>' +
    '<div class="fld"><span>清空当前题库的做题记录（保留题目，清空进度、错题本、已掌握归档和收藏）</span><button class="btn danger" id="btnClearStats">清空做题记录</button></div>' +
    '<div class="fld"><span>撤销对当前题库内置题目的修改与删除</span><button class="btn danger" id="btnRestoreBank">恢复内置题目</button></div>' +
    '<div class="fld"><span>删除当前题库的全部自定义题目</span><button class="btn danger" id="btnClearCustom">删除自定义题目</button></div></section>';
  document.getElementById('btnExport').onclick = exportAll;
  document.getElementById('btnExportLocal').onclick = function () { downloadLocalPack(''); };
  document.getElementById('btnExportLocalCurrent').onclick = function () { downloadLocalPack(curId()); };
  document.getElementById('fileImport').onchange = function (e) {
    var f = e.target.files[0]; if (!f) return;
    readTextFile(f, function (txt) {
      try {
        var j = JSON.parse(txt);
        var data = j.format === 'backup' ? j.data : (j.data && j.data.banks ? j.data : j);
        var migrated = migrateState(data);
        if (!migrated) throw new Error('unsupported backup');
        if (!confirm('导入将覆盖当前所有数据（题库、题目、进度、错题本），确定继续吗？')) return;
        S = migrated; if (!bank(S.current)) S.current = banks()[0].id; ensureTheme(); save(); renderBankSelect(); toast('备份已导入'); managePage();
      } catch (err) { toast('导入失败：不是受支持的备份文件'); }
    });
  };
  document.getElementById('fileLocalImport').onchange = function (e) {
    var f = e.target.files[0]; if (!f) return;
    readTextFile(f, function (txt) {
      try {
        var pack = JSON.parse(txt);
        if (!pack || pack.format !== 'local-questions' || !Array.isArray(pack.banks)) throw new Error('not local pack');
        if (!confirm('将合并导入题目包，重复题会跳过，且不会改动做题记录。继续吗？')) return;
        var report = mergeLocalPack(pack);
        save(); renderBankSelect(); renderData(body);
        openModal('<h3 style="margin-top:0">题目包导入完成</h3>' +
          '<p class="small">新增题目 ' + report.added + ' 题；导入内置题修改 ' + report.overrides + ' 项；新建题库 ' + report.createdBanks + ' 个；跳过重复或冲突 ' + report.skipped + ' 项。' +
          (report.missingBuiltin ? '<br>其中 ' + report.missingBuiltin + ' 个内置题库在当前版本不存在，相关题目已转成独立题库。' : '') + '</p>' +
          '<div class="row" style="justify-content:flex-end"><button class="btn primary" id="mLocalImportDone">完成</button></div>');
        document.getElementById('mLocalImportDone').onclick = closeModal;
      } catch (err) { toast('导入失败：不是有效的本地题目包'); }
    });
  };
  document.getElementById('btnClearStats').onclick = function () { if (confirm('确定清空当前题库的全部做题记录、错题本、已掌握归档和收藏吗？')) { st.stats = {}; st.wrong = {}; st.mastered = {}; st.fav = {}; st.session = null; st.exam = null; save(); toast('已清空做题记录'); renderData(body); } };
  document.getElementById('btnRestoreBank').onclick = function () { if (confirm('确定撤销对当前题库内置题目的修改和删除吗？')) { st.overrides = {}; st.deleted = {}; save(); toast('内置题目已恢复'); renderData(body); } };
  document.getElementById('btnClearCustom').onclick = function () { if (confirm('确定删除当前题库全部 ' + st.custom.length + ' 道自定义题目吗？')) { st.custom = []; save(); toast('已删除自定义题目'); renderData(body); } };
}

/* ===================== 批量导入解析（自动识别两种格式） ===================== */
function parseImport(text, defaultTopic, defaultType) {
  var lines = String(text || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
  var md = lines.some(function (l) { return /^###\s/.test(l) || /^\|\s*A[.．]/.test(l); });
  return md ? parseMarkdown(lines, defaultTopic, defaultType) : parsePlain(lines, defaultTopic, defaultType);
}
function splitCells(line) { var ph = '\u0001'; return line.replace(/^\|/, '').replace(/\|$/, '').replace(/\\\|/g, ph).split('|').map(function (c) { return c.trim().replace(new RegExp(ph, 'g'), '|'); }); }
function isSepRow(cells) { return cells.every(function (c) { return /^:?-{2,}:?$/.test(c); }); }
function altAnswers(a) { a = (a || '').trim(); return /；/.test(a) ? [a] : a.split(/\s+或\s+/).map(function (x) { return x.trim(); }).filter(Boolean); }
function finishQ(cur, out, errors) {
  var q = { topic: cur.topic, type: cur.type, analysis: reviewClean(cur.analysis) };
  var texts = [cur.head].concat(cur.blocks.filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }));
  if (cur.type === 'code') {
    q.title = cur.head; q.stem = cur.head; q.desc = cur.desc; q.refCode = cur.refCode; q.answer = []; q.score = cur.score || '';
    if (!cur.refCode) errors.push('「' + cur.head.slice(0, 20) + '」缺少参考代码');
    out.push(q); return;
  }
  var raw = texts.filter(Boolean).join(' ').replace(/[^\S\u3000]+/g, ' ').trim();
  var ansFromStem = '';
  var bm0 = raw.match(/[（(]\s*([A-Fa-f][A-Fa-f,，、\s]*)\s*[）)]/);
  if (bm0) ansFromStem = bm0[1];
  q.stem = raw
    .replace(/[（(]\s*[A-Fa-f][A-Fa-f,，、\s]*\s*[）)]/g, '（　　）')      // 清理题干括号中的答案
    .replace(/\s*(?:正确)?答案\s*[：:]\s*[A-Fa-f][A-Fa-f,，、\s]*$/g, '');  // 清理题干末尾的“答案：B”
  q.code = cur.blocks.filter(function (b) { return b.type === 'code'; }).map(function (b) { return b.text; }).join('\n').trim();
  if (cur.type === 'judge') { var a = (cur.answer || '').trim(); q.answer = /^正确|^对|^T|^√/.test(a) ? 'T' : (/^错误|^错|^F|^×/.test(a) ? 'F' : ''); if (!q.answer) errors.push('第 ' + cur.num + ' 题：判断题答案应为“正确”或“错误”'); }
  else if (cur.type === 'blank') { q.answerText = (cur.answer || '').trim(); q.answer = altAnswers(q.answerText); if (!q.answer.length) errors.push('第 ' + cur.num + ' 题：未识别到答案'); }
  else if (SUBJECTIVE_TYPES.indexOf(cur.type) >= 0) { q.answerText = (cur.answer || '').trim(); q.answer = []; if (!q.answerText) errors.push('第 ' + cur.num + ' 题：未识别到参考答案'); }
  else {
    q.options = cur.options || [];
    var ans = (cur.answer || '').trim();
    if (!ans) ans = ansFromStem;   // 答案写在题干括号里
    q.answer = (ans.toUpperCase().match(/[A-F]/g) || []).filter(function (v, i, arr) { return arr.indexOf(v) === i; }).sort(); q.answerText = q.answer.join(' ');
    if (q.options.length < 2) errors.push('第 ' + cur.num + ' 题：选项识别失败（请用 A. B. C. D. 的格式书写选项）');
    else if (q.options.some(function (o) { return !o; })) errors.push('第 ' + cur.num + ' 题：存在空选项');
    if (!q.answer.length) errors.push('第 ' + cur.num + ' 题：未识别到答案');
    else if (q.answer.some(function (L) { return LETTERS.indexOf(L) >= q.options.length; })) errors.push('第 ' + cur.num + ' 题：答案超出了选项范围');
    if (q.answer.length > 1) q.type = 'multi'; }
  if (!q.stem) errors.push('第 ' + cur.num + ' 题：题干为空');
  out.push(q);
}
function parsePlain(lines, defaultTopic, defaultType) {
  var topic = defaultTopic, type = defaultType || 'single', cur = null, expectCode = false, out = [], errors = [];
  var flush = function () { if (cur) { finishQ(cur, out, errors); cur = null; } expectCode = false; };
  lines.forEach(function (ln) {
    if (/^#?专题/.test(ln) && !/^\d/.test(ln) && !/^#+\s*(单选|多选|判断|填空|代码)/.test(ln)) { flush(); topic = ln.replace(/^#\s*/, '').replace(/\s+/g, ' ').slice(0, 40); return; }
    if (/^#+\s*[^#]/.test(ln) && !/^###\s/.test(ln)) { flush(); topic = ln.replace(/^#+\s*/, '').replace(/\s+/g, ' ').slice(0, 40); return; }
    var sec = ln.match(/^(?:[一二三四五六七八九十\d]*[、.．]\s*)?(单选题|多选题|判断题|填空题|简答题|论述题|案例题|案例分析题|代码题|程序题)\s*[：:]?$/);
    if (sec) { flush(); type = { '单选题': 'single', '多选题': 'multi', '判断题': 'judge', '填空题': 'blank', '简答题': 'short', '论述题': 'essay', '案例题': 'case', '案例分析题': 'case', '代码题': 'code', '程序题': 'code' }[sec[1]]; return; }
    var m = ln.match(/^(\d{1,2})\s*[.．、]\s*(.+)$/);
    // 代码块中遇到“题号. 题干”形式且不像代码的行，视为下一题的开始
    if (m && (!expectCode || !/[=(]|[\[\]:]/.test(m[2]))) { flush(); cur = { num: +m[1], head: m[2], lines: [], blocks: [], options: null, answer: '', analysis: '', desc: [], refCode: '', score: '', topic: topic, type: type }; return; }
    if (!cur) { if (!/^#/.test(ln)) errors.push('无法识别的行：' + ln.slice(0, 30)); return; }
    if (expectCode) { cur.refCode = (cur.refCode ? cur.refCode + '\n' : '') + ln; return; }
    if (/^参考代码\s*[：:]/.test(ln)) { expectCode = true; var rest = ln.replace(/^参考代码\s*[：:]\s*/, ''); if (rest) cur.refCode = rest; return; }
    if (/^(描述|题目描述)\s*[：:]/.test(ln)) { cur.desc.push(ln); return; }
    var ans = ln.match(/^答案\s*[：:]\s*(.*)$/);
    if (ans) { cur.answer = ans[1].trim(); return; }
    var ana = ln.match(/^(详细解析|解析)\s*[：:]\s*(.*)$/);
    if (ana) { cur.analysis = ana[2]; return; }
    var opt = null;
    if (/^[A-F]\s*[.．、]/.test(ln)) opt = ln.match(/^([A-F])\s*[.．、]\s*(.*)$/);
    else if (cur.options && /^[A-F]\S/.test(ln) && !/[.．、]/.test(ln.slice(1, 2))) opt = ln.match(/^([A-F])\s*(.*)$/);
    if (opt) { if (!cur.options) cur.options = []; cur.options.push(opt[2].trim()); return; }
    cur.blocks.push({ type: 'text', text: ln });
  });
  flush(); return { questions: out, errors: errors };
}
function parseMarkdown(lines, defaultTopic, defaultType) {
  var topic = defaultTopic, type = defaultType || 'single', cur = null, out = [], errors = [], expectRef = false;
  var flush = function () { if (cur) finishQ(cur, out, errors); cur = null; expectRef = false; };
  var i = 0;
  while (i < lines.length) {
    var ln = lines[i];
    if (/^#\s+/.test(ln) && !/^##/.test(ln)) { flush(); var t = ln.replace(/^#\s+/, ''); var tm = t.match(/^(作业|专题).+?[：:]\s*(.*)$/); topic = tm ? t.split(/[：:]/)[0].trim() : t.slice(0, 40); i++; continue; }
    if (/^##\s+/.test(ln)) { flush(); var s = ln.replace(/^##\s+/, ''); type = /多选/.test(s) ? 'multi' : /判断/.test(s) ? 'judge' : /填空/.test(s) ? 'blank' : /简答|论述|案例|分析/.test(s) ? 'short' : /代码|程序/.test(s) ? 'code' : 'single'; i++; continue; }
    var h = ln.match(/^###\s*(单选题|多选题|判断题|填空题|简答题|论述题|案例题|案例分析题|代码题|程序题)\s*(\d+)\s*[.．]\s*(.*)$/);
    if (h) {
      flush();
      cur = { num: +h[2], head: h[3], blocks: [], options: null, answer: '', analysis: '', desc: [], refCode: '', score: '', topic: topic, type: { '单选题': 'single', '多选题': 'multi', '判断题': 'judge', '填空题': 'blank', '简答题': 'short', '论述题': 'essay', '案例题': 'case', '案例分析题': 'case', '代码题': 'code', '程序题': 'code' }[h[1]] };
      var sm = cur.head.match(/（分值[：:]([\d.]+)）\s*$/); if (sm) { cur.score = sm[1]; cur.head = cur.head.slice(0, sm.index).trim(); }
      i++;
      while (i < lines.length) {
        var t2 = lines[i];
        if (/^#/.test(t2)) break;
        if (/^\|/.test(t2)) {
          var rows = [];
          while (i < lines.length && /^\|/.test(lines[i])) { var cs = splitCells(lines[i]); if (!isSepRow(cs)) rows.push(cs); i++; }
          var single = rows.length && rows.every(function (r) { return r.length === 1; });
          if (single && expectRef) { cur.refCode = rows.map(function (r) { return r[0]; }).join('\n').replace(/<br\s*\/?>/g, '\n').trim(); expectRef = false; }
          else if (single) cur.blocks.push({ type: 'code', text: rows.map(function (r) { return r[0]; }).join('\n').replace(/<br\s*\/?>/g, '\n').trim() });
          else if (!cur.options) { cur.options = []; var pendingMarker = false; rows.forEach(function (r) { r.forEach(function (c) {
            var om = c.match(/^([A-F])\s*[.．、:]\s*(.*)$/);
            if (/^[A-F]$/.test(c)) { pendingMarker = true; return; }                       // 单元格只有字母：下一格是选项内容
            if (om) { cur.options.push(om[2].replace(/<br\s*\/?>/g, '\n').trim()); pendingMarker = false; }
            else if (pendingMarker) { cur.options.push(c.replace(/<br\s*\/?>/g, '\n').trim()); pendingMarker = false; }
            else if (cur.options.length) { cur.options[cur.options.length - 1] += '\n' + c; }
            else errors.push('选项无法识别：' + c.slice(0, 30));
          }); }); }
          else cur.refCode = rows.map(function (r) { return r[0]; }).join('\n').trim();
          continue;
        }
        if (/^正确答案\s*[：:]/.test(t2)) cur.answer = t2.replace(/^正确答案\s*[：:]\s*/, '');
        else if (/^你的作答/.test(t2)) { }
        else if (/^(详细解析|解析)\s*[：:]/.test(t2)) cur.analysis = t2.replace(/^(详细解析|解析)\s*[：:]\s*/, '');
        else if (/^完整题目|^参考代码/.test(t2)) { if (/参考代码/.test(t2)) expectRef = true; }
        else if (/^-\s/.test(t2)) cur.desc.push(t2.replace(/^-\s*/, ''));
        else cur.blocks.push({ type: 'text', text: t2 });
        i++;
      }
      continue;
    }
    i++;
  }
  flush(); return { questions: out, errors: errors };
}

/* ===================== 学习模式 ===================== */
var STUDY_DATA = window.QUIZ_STUDY || {};
var miniState = { ans: {} };

function studyOf(bid) { return STUDY_DATA[bid || curId()] || null; }
function studyState() {
  var st = curState();
  if (!st.study) st.study = { ch: '', done: {} };
  if (!st.study.done) st.study.done = {};
  return st.study;
}
function studyChapters() {
  var qs = questions(), out = [];
  topics().forEach(function (t) {
    var n = qs.filter(function (q) { return q.topic === t.name; }).length;
    if (n) out.push({ key: t.name, title: t.title || '', count: n });
  });
  return out;
}
function studyDoneCount() { var ss = studyState(), n = 0; studyChapters().forEach(function (c) { if (ss.done[c.key]) n++; }); return n; }
function chapterOf(data, key) {
  if (!data || !data.chapters) return null;
  for (var i = 0; i < data.chapters.length; i++) if (data.chapters[i].key === key) return data.chapters[i];
  return null;
}

/* 由 branches 文字自动排版成 SVG，贡献者不用手画坐标 */
function buildMindmap(map) {
  if (!map || !map.center) return '';
  var branches = (map.branches || []).slice(0, 6);
  if (!branches.length) return '';
  var COLORS = ['#2563eb', '#0f7a55', '#b4622b', '#7a4bb5', '#1f7a9c', '#a03a5a'];
  var W = 760, LEFT = 12, CX = 212, BX = 300, BW = 168, LX = 498;
  var rows = [], y = 18;
  branches.forEach(function (br, i) {
    var leaves = (br.leaves || []).slice(0, 6);
    var h = Math.max(40, leaves.length * 24 + 12);
    rows.push({ y: y, h: h, br: br, leaves: leaves, i: i });
    y += h + 10;
  });
  var H = Math.max(y + 8, 150);
  var cy = (rows[0].y + rows[rows.length - 1].y + rows[rows.length - 1].h) / 2;
  var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="思维导图">';
  s += '<rect class="mm-center" x="' + LEFT + '" y="' + (cy - 32) + '" width="' + CX + '" height="64" rx="16"/>';
  s += '<text class="mm-center-text" x="' + (LEFT + CX / 2) + '" y="' + (cy + 5) + '" text-anchor="middle">' + esc(map.center) + '</text>';
  rows.forEach(function (r) {
    var c = COLORS[r.i % COLORS.length], ry = r.y + r.h / 2;
    s += '<path class="mm-link" style="stroke:' + c + '" d="M' + (LEFT + CX) + ' ' + cy + ' C ' + (LEFT + CX + 44) + ' ' + cy + ', ' + (BX - 44) + ' ' + ry + ', ' + BX + ' ' + ry + '"/>';
    s += '<rect class="mm-pill" style="stroke:' + c + '" x="' + BX + '" y="' + (ry - 14) + '" width="' + BW + '" height="28" rx="14"/>';
    s += '<text class="mm-branch-text" style="fill:' + c + '" x="' + (BX + BW / 2) + '" y="' + (ry + 4) + '" text-anchor="middle">' + esc(r.br.name || '') + '</text>';
    var ly0 = ry - (r.leaves.length - 1) * 12;
    r.leaves.forEach(function (lf, k) {
      var ly = ly0 + k * 24;
      s += '<circle class="mm-dot" style="fill:' + c + '" cx="' + (LX - 16) + '" cy="' + ly + '" r="3"/>';
      s += '<text class="mm-leaf" x="' + LX + '" y="' + (ly + 4) + '">' + esc(lf) + '</text>';
    });
  });
  return s + '</svg>';
}

function pickMini(qs) {
  var obj = qs.filter(function (q) { return q.type === 'single' || q.type === 'judge'; });
  var mul = qs.filter(function (q) { return q.type === 'multi'; });
  var out = shuffle(obj).slice(0, 2);
  if (mul.length) out.push(shuffle(mul)[0]);
  else { var extra = shuffle(obj).filter(function (q) { return out.indexOf(q) < 0; }); if (extra.length) out.push(extra[0]); }
  return out;
}
function miniHTML(qs) {
  var picks = pickMini(qs);
  if (!picks.length) return '';
  miniState = { ans: {} };
  var cards = picks.map(function (q) {
    var m = optionModel(q);
    return '<article class="mq" data-id="' + esc(q.id) + '">' +
      '<div class="mq-q"><span class="mq-tag">' + typeName(q.type) + '</span><span>' + esc(q.stem) + '</span></div>' +
      '<div class="mq-opts">' + m.options.map(function (t, j) {
        var L = LETTERS[j];
        return '<button class="mq-o" data-id="' + esc(q.id) + '" data-k="' + L + '"><b>' + L + '</b><span>' + esc(t) + '</span></button>';
      }).join('') + '</div>' +
      (q.type === 'multi' ? '<div class="mq-act"><button class="btn small ghost" data-sub="' + esc(q.id) + '">提交本题</button></div>' : '') +
      '<div class="mq-ft" id="mqft-' + esc(q.id) + '"></div></article>';
  }).join('');
  return '<section class="card mini-quiz"><div class="mq-hd"><div><h3>本章自测</h3><p>随手 3 题，检验这一专题记住没有；答错会自动进错题本。</p></div>' +
    '<button class="btn small ghost" id="miniNew" style="margin-left:auto">换一组</button></div><div class="mq-list">' + cards + '</div></section>';
}
function miniPaint(q, picks) {
  var m = optionModel(q), ok = sameSet(picks, m.answer);
  Array.prototype.forEach.call(app.querySelectorAll('.mq-o'), function (b) {
    if (b.dataset.id !== q.id) return;
    var k = b.dataset.k;
    b.classList.remove('sel');
    if (m.answer.indexOf(k) >= 0) b.classList.add('right');
    else if (picks.indexOf(k) >= 0) b.classList.add('wrong');
    b.disabled = true;
  });
  var ft = document.getElementById('mqft-' + q.id); if (!ft) return;
  ft.className = 'mq-ft ' + (ok ? 'ok' : 'bad');
  ft.innerHTML = '<b>' + (ok ? '答对了' : '答错了') + '</b> 正确答案：' + esc(m.answer.join('')) +
    (q.analysis ? '<div class="mq-ana">' + esc(q.analysis) + '</div>' : '');
  recordResult(q, ok);
  if (!ok) toast('已收入错题本');
}
function wireMini() {
  Array.prototype.forEach.call(app.querySelectorAll('.mq-o'), function (b) {
    b.onclick = function () {
      var id = b.dataset.id, q = byId(id); if (!q || miniState.ans[id]) return;
      if (q.type === 'multi') { b.classList.toggle('sel'); return; }
      miniState.ans[id] = [b.dataset.k];
      miniPaint(q, miniState.ans[id]);
    };
  });
  Array.prototype.forEach.call(app.querySelectorAll('[data-sub]'), function (b) {
    b.onclick = function () {
      var id = b.dataset.sub, q = byId(id); if (!q || miniState.ans[id]) return;
      var picks = [];
      Array.prototype.forEach.call(app.querySelectorAll('.mq-o.sel'), function (x) { if (x.dataset.id === id) picks.push(x.dataset.k); });
      if (!picks.length) { toast('先选至少一项再提交'); return; }
      miniState.ans[id] = picks; miniPaint(q, picks);
    };
  });
  var nw = document.getElementById('miniNew'); if (nw) nw.onclick = function () { studyPage(); };
}

function studyFallbackHTML(qs) {
  var types = ALL_TYPES.filter(function (k) { return qs.some(function (q) { return q.type === k; }); })
    .map(function (k) { return typeName(k) + ' ' + qs.filter(function (q) { return q.type === k; }).length; }).join(' · ');
  return '<div class="study-empty"><div class="se-t">这个专题还没有讲义</div>' +
    '<div class="muted small">先按题目过一遍：' + types + '。下方「本章自测」是随机抽的 3 道客观题，练完可以回到专题练习做全套。' +
    '如果愿意补讲义，在 <b>data/study/' + esc(curId()) + '.json</b> 里加上这个专题即可，页面会自动渲染。</div></div>' +
    '<div style="margin-top:12px">' + qs.slice(0, 6).map(function (q, i) {
      return '<details class="list-item"><summary>第 ' + (i + 1) + ' 题 · ' + typeName(q.type) + ' · ' + esc(String(q.stem || '').slice(0, 42)) + '</summary>' +
        stemHTML(q, 'stem-sm') + answerPanelHTML(q) + '</details>';
    }).join('') + '</div>' +
    (qs.length > 6 ? '<div class="muted small" style="margin-top:8px">这里只列前 6 题，完整练习用下面的「练习本章全部 ' + qs.length + ' 题」。</div>' : '');
}

function studyPage() {
  var b = curBank(); if (!b) { app.innerHTML = noBank(); return; }
  var chs = studyChapters();
  if (!chs.length) { app.innerHTML = emptyCard('这个题库还没有题目', '<a class="btn" href="#/home">返回首页</a>'); return; }
  var data = studyOf(), ss = studyState();
  var keys = chs.map(function (c) { return c.key; });
  var key = keys.indexOf(ss.ch) >= 0 ? ss.ch : keys[0];
  ss.ch = key;
  var idx = keys.indexOf(key), chap = chapterOf(data, key);
  var doneN = 0; keys.forEach(function (k) { if (ss.done[k]) doneN++; });
  var qs = questions().filter(function (q) { return q.topic === key; });
  var meta = chap || null;

  app.innerHTML = '<div class="study-wrap">' +
    '<aside class="study-nav card">' +
      '<div class="snav-title">学习进度</div><div class="snav-count">' + doneN + ' / ' + keys.length + ' 专题</div>' +
      '<div class="progress"><i style="width:' + Math.round(doneN / keys.length * 100) + '%"></i></div>' +
      '<div class="snav-chapters">' + chs.map(function (c, i) {
        return '<button class="snav-ch' + (c.key === key ? ' on' : '') + (ss.done[c.key] ? ' done' : '') + '" data-ch="' + esc(c.key) + '">' +
          '<span class="n">' + (i + 1) + '</span><span>' + esc(c.key) + '</span><span class="ok">✓</span></button>';
      }).join('') + '</div>' +
      '<div class="snav-hint">读完一个专题点「标记已学完」，进度记在本机，也会跟着备份文件走。</div>' +
    '</aside>' +
    '<div class="study-main">' +
      '<article class="card">' +
        '<div class="study-kicker">' + (meta && meta.kicker ? esc(meta.kicker) : '专题 ' + (idx + 1) + ' / ' + keys.length) + '</div>' +
        '<h1 class="study-h1">' + esc(key) + '</h1>' +
        '<p class="study-lead">' + esc(meta && meta.lead ? meta.lead : (chs[idx].title || '这个专题共 ' + qs.length + ' 题，先看要点，再做自测。')) + '</p>' +
        '<div class="study-meta"><span>题目 ' + qs.length + '</span>' + (meta && meta.terms ? '<span>术语 ' + meta.terms.length + '</span>' : '') +
          (meta && meta.map ? '<span>思维导图 1 张</span>' : '') + (ss.done[key] ? '<span class="on">已标记学完</span>' : '') + '</div>' +
        (meta && meta.terms && meta.terms.length ? '<div class="terms">' + meta.terms.map(function (t, i) {
          return '<article class="term' + (i < 2 ? ' open' : '') + '"><button class="term-h"><span class="num">' + String(i + 1).padStart(2, '0') + '</span>' +
            '<span class="tt">' + esc(t.t) + '</span><span class="arr">▾</span></button>' +
            '<div class="term-b"><div>' +
              '<p class="term-def">' + esc(t.d) + '</p>' +
              (t.p && t.p.length ? '<ul class="term-list">' + t.p.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
              (t.eg ? '<div class="term-eg"><span class="lb">例证</span>' + esc(t.eg) + '</div>' : '') +
              (t.tip ? '<p class="term-tip"><b>易错</b> · ' + esc(t.tip) + '</p>' : '') +
            '</div></div></article>';
        }).join('') + '</div>' : studyFallbackHTML(qs)) +
      '</article>' +
      (meta && meta.map ? '<section class="card mapcard"><div class="maphd"><span class="mt">本章思维导图</span><span class="ms">一眼看清结构</span>' +
        '<button class="btn small ghost" id="btnBigMap" style="margin-left:auto">查看大图</button></div><div class="mapwrap">' + buildMindmap(meta.map) + '</div></section>' : '') +
      miniHTML(qs) +
      '<div class="study-actions"><button class="btn primary" id="btnChapterAll">练习本章全部 ' + qs.length + ' 题</button>' +
        '<button class="btn' + (ss.done[key] ? ' ghost' : '') + '" id="btnMarkDone">' + (ss.done[key] ? '取消「已学完」' : '标记本章已学完') + '</button>' +
        '<span class="spacer"></span>' +
        '<button class="btn small" id="btnPrevCh"' + (idx <= 0 ? ' disabled' : '') + '>上一章</button>' +
        '<button class="btn small" id="btnNextCh"' + (idx >= keys.length - 1 ? ' disabled' : '') + '>下一章</button></div>' +
    '</div></div>';

  Array.prototype.forEach.call(app.querySelectorAll('.snav-ch'), function (b) {
    b.onclick = function () { ss.ch = b.dataset.ch; save(); studyPage(); window.scrollTo(0, 0); };
  });
  Array.prototype.forEach.call(app.querySelectorAll('.term-h'), function (h) {
    h.onclick = function () { h.parentNode.classList.toggle('open'); };
  });
  document.getElementById('btnChapterAll').onclick = function () { startPractice('order', qs.map(function (q) { return q.id; }), key); };
  document.getElementById('btnMarkDone').onclick = function () {
    if (ss.done[key]) { delete ss.done[key]; toast('已取消「学完」标记'); }
    else { ss.done[key] = Date.now(); toast('已标记学完，进度 +1'); }
    save(); studyPage();
  };
  var pv = document.getElementById('btnPrevCh'); if (pv) pv.onclick = function () { ss.ch = keys[idx - 1]; save(); studyPage(); window.scrollTo(0, 0); };
  var nx = document.getElementById('btnNextCh'); if (nx) nx.onclick = function () { ss.ch = keys[idx + 1]; save(); studyPage(); window.scrollTo(0, 0); };
  var bm = document.getElementById('btnBigMap');
  if (bm) bm.onclick = function () {
    openModal('<h3 style="margin-top:0">' + esc(key) + '｜知识结构</h3><div class="mapwrap" style="padding:0">' + buildMindmap(meta.map) + '</div>' +
      '<div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="mMapClose">关闭</button></div>');
    document.getElementById('mMapClose').onclick = closeModal;
  };
  wireMini();
}

/* ===================== 题库切换、路由、快捷键、启动 ===================== */
function renderBankSelect() {
  var sel = document.getElementById('bankSelect');
  sel.innerHTML = banks().map(function (b) { return '<option value="' + b.id + '" ' + (b.id === curId() ? 'selected' : '') + '>' + esc(bankName(b)) + '</option>'; }).join('');
}
document.getElementById('bankSelect').addEventListener('change', function (e) { S.current = e.target.value; save(); reciteTopic = ''; location.hash = '#/home'; home(); });
var routes = { home: home, study: studyPage, practice: practice, exam: exam, wrong: function () { listPage('wrong'); }, fav: function () { listPage('fav'); }, recite: recitePage, manage: managePage };
function router() {
  clearInterval(timerId); closeModal();
  var h = decodeURIComponent(location.hash || '#/home').replace('#/', '');
  var page = h, param = '';
  if (h.indexOf('topic/') === 0) { page = 'topic'; param = h.slice(6); }
  var navKey = page === 'topic' ? 'home' : page;
  Array.prototype.forEach.call(document.querySelectorAll('.nav a'), function (a) { a.classList.toggle('active', a.dataset.nav === navKey); });
  window.scrollTo(0, 0);
  if (!S) return;
  if (page === 'topic') topicPage(param); else (routes[page] || home)();
}
window.addEventListener('hashchange', router);
document.addEventListener('keydown', function (e) {
  if (location.hash !== '#/practice' || !S || !curState().session) return;
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  var k = e.key.toUpperCase(), idx = LETTERS.indexOf(k) >= 0 ? LETTERS.indexOf(k) : (+e.key >= 1 && +e.key <= 6 ? +e.key - 1 : -1);
  if (idx >= 0) { var b = document.querySelector('#opts .opt[data-opt="' + LETTERS[idx] + '"]'); if (b && !b.disabled) { e.preventDefault(); pickOption(LETTERS[idx]); } }
  else if (e.key === 'Enter') { var sub = document.getElementById('btnSubmit'); if (sub && !sub.disabled) { e.preventDefault(); sub.click(); return; } var nb = document.getElementById('btnNext'); if (nb && !nb.disabled) { e.preventDefault(); nb.click(); } }
});
window.addEventListener('beforeunload', function () { if (S) save(); });

function boot() {
  storageOk = probeStorage();
  var local = loadState();
  S = local || newState();
  if (!local) migrateLegacy();
  if (!bank(S.current)) S.current = banks()[0] ? banks()[0].id : '';
  ensureTheme();
  var btnTheme = document.getElementById('btnTheme'); if (btnTheme) btnTheme.onclick = openTheme;
  renderBankSelect(); updateSaveState(); router();          // 先渲染，绝不让浏览器数据库拖住首屏
  save();
  // 本地存储没有数据时，再从 IndexedDB 找找回；并让 IndexedDB 成为第二份镜像
  idbOpen().then(function (db) {
    idb = db; idbOk = !!db; updateSaveState();
    if (db && !local) {
      idbGet(db).then(function (v) {
        var p = parseState(v);
        if (!p) return;
        S = p;
        if (!bank(S.current)) S.current = banks()[0] ? banks()[0].id : '';
        ensureTheme();
        renderBankSelect(); updateSaveState(); router(); save(); toast('已从浏览器数据库恢复上次的数据');
      });
    }
    if (db) idbPut(db, JSON.stringify(S));
  });
  try {
    var mq = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
    if (mq && mq.addEventListener) mq.addEventListener('change', function () { if (themeOf().mode === 'auto') applyTheme(themeOf()); });
  } catch (e) { }
}
boot();
})();
