/* cet-free · 刷题页逻辑（练习模式 / 模拟考试 / 解析模式） */
(function () {
  'use strict';

  /* 构建标记：用于确认浏览器加载的是最新版本 */
  window.__CET_BUILD = 'DUAL-2026-12-24-1500';

  var C = window.CETCore, X = window.CETExam;
  if (!C || !X) {
    document.body.insertAdjacentHTML('beforeend', '<p style="padding:20px">核心脚本加载失败，请确认 assets/core.js 与 assets/exam.js 完整。</p>');
    return;
  }

  var K_BANK = 'cet_bank_v1', K_REC = 'cet_records_v1', K_SES = 'cet_session_v1', K_ANA = 'cet_analysis_v1';
  var K_VOCAB = 'cet_vocab_v1', K_WRONGQ = 'cet_wrongq_v1';
  var K_MARK = 'cet_marks_v1';   // 划词标记（不懂/重要）
  var GROUP_CLASS = { '听力': 'g-listen', '阅读': 'g-read', '翻译': 'g-trans', '写作': 'g-write' };
  var MODE_LABEL = { practice: '练习模式', mock: '模拟考试', analysis: '解析模式', wrong: '错题重练' };
  var MODES = { practice: 1, mock: 1, analysis: 1, wrong: 1 };
  var RATES = [1, 1.25, 1.5, 0.75];

  /* ------------------------------ 小工具 ------------------------------ */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function fmtScore(n) {
    return String(Math.round(Number(n) * 100) / 100);
  }
  /** 题号：有题号用题号；写作 / 翻译没有题号时用「写」「译」，其余退回序号 */
  function displayNo(q, idx) {
    if (q.number != null) return q.number;
    if (q.type === 'writing') return '写';
    if (q.type === 'translation') return '译';
    return idx + 1;
  }
  function rateLabel(r) { return (r === 1 ? '1.0' : String(r)) + '×'; }

  var el = {
    start: $('#startView'), exam: $('#examView'), result: $('#resultView'),
    bar: $('#examBar'), passage: $('#passageBox'), qbox: $('#qBox'), nav: $('#examNav'),
    sheet: $('#sheetModal'), toast: $('#toast'),
    wrong: $('#wrongView'), vocab: $('#vocabView'), special: $('#specialView'),
    data: $('#dataView'), wcard: $('#wordCard'),
    selbar: $('#selBar'), scard: $('#sentCard')
  };

  var storageOk = true;
  var bank = loadBank();
  var rec = loadRecords();
  var ses = null;          // 当前作答会话
  var lastResult = null;   // 刚完成的结果 { paper, mode, res, answers, bands, recId, dur, auto }
  var ui = {
    startLevel: 'ALL', startYear: 'ALL', startSession: 'ALL',
    passageKey: undefined, fold: false, transcriptOpen: false,
    audio: null, rate: 1, timerId: null, toastTimer: null, saveTimer: null,
    autoTimer: null, autoPend: null, resultRaf: 0, resultTimer: null, resultRevealPending: false, kbdTipTimer: null
  };

  /* ------------------------------ 存储 ------------------------------ */
  /* ---------------------------------------------------------------- *
   * 题库加载（第一阶段：文件优先）
   *
   * 优先级：
   *   1. data/bank.json      —— 服务器上预设的题库，所有人共享，只读
   *   2. localStorage 里的题库 —— 老用户/开发者本地导入的（向后兼容）
   *
   * 这样换浏览器、换电脑、清缓存，题库都还在（跟着文件走），
   * 而做题记录 / 错题 / 生词仍然存在 localStorage（个人数据）。
   * ---------------------------------------------------------------- */
  // 题库地址：线上走 R2，本地开发走相对路径（见 assets/deploy-config.js）
  var BANK_FILE = (window.CET_DEPLOY && window.CET_DEPLOY.bankUrl) || 'data/bank.json';
  var bankSource = 'none';   // 'file' | 'local' | 'none'

  function loadBankLocal() {
    try {
      var raw = localStorage.getItem(K_BANK);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && Array.isArray(o.papers) && o.papers.length) return { papers: o.papers };
      }
    } catch (e) { storageOk = false; }
    return null;
  }

  function loadBank() {
    // 同步阶段先读本地，异步阶段再去取文件（避免首屏空白）
    var local = loadBankLocal();
    if (local) { bankSource = 'local'; return local; }
    return { papers: [] };
  }

  /** 异步取服务器上的题库文件；拿到后若比本地新，则替换 */
  function fetchBankFile(cb) {
    var done = false;
    function finish(ok) { if (!done) { done = true; cb(ok); } }
    if (!window.fetch) { finish(false); return; }
    fetch(BANK_FILE + '?v=' + Date.now(), { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j) { finish(false); return; }
        var list = Array.isArray(j) ? j : (Array.isArray(j.papers) ? j.papers : null);
        if (!list || !list.length) { finish(false); return; }
        bank = { papers: list };
        bankSource = 'file';
        finish(true);
      })
      .catch(function () { finish(false); });
  }

  function loadRecords() {
    try {
      var raw = localStorage.getItem(K_REC);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          return {
            v: 1,
            history: Array.isArray(o.history) ? o.history : [],
            wrong: (o.wrong && typeof o.wrong === 'object') ? o.wrong : {}
          };
        }
      }
    } catch (e) { storageOk = false; }
    return { v: 1, history: [], wrong: {} };
  }

  function saveRecords() {
    try { localStorage.setItem(K_REC, JSON.stringify(rec)); storageOk = true; }
    catch (e) { storageOk = false; }
  }

  function loadSession() {
    try {
      var raw = localStorage.getItem(K_SES);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (o && typeof o.p === 'string' && (o.mode === 'practice' || o.mode === 'mock') && o.answers && typeof o.answers === 'object') {
        o.bands = o.bands || {}; o.revealed = o.revealed || {}; o.spent = Number(o.spent) || 0;
        return o;
      }
    } catch (e) { /* 忽略损坏的会话 */ }
    return null;
  }

  /* 解析模式不记作答，只记「上次看到第几题」，刷新后能接着看 */
  function loadAnaPos() {
    try {
      var raw = localStorage.getItem(K_ANA);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (o && typeof o.p === 'string') return { p: o.p, idx: Math.max(0, Math.floor(Number(o.idx) || 0)) };
    } catch (e) { /* 忽略损坏的浏览位置 */ }
    return null;
  }
  function saveAnaPos() {
    if (!ses || ses.mode !== 'analysis') return;
    try { localStorage.setItem(K_ANA, JSON.stringify({ p: ses.p, idx: ses.idx })); } catch (e) { /* 忽略 */ }
  }
  function clearAnaPos() {
    try { localStorage.removeItem(K_ANA); } catch (e) { /* 忽略 */ }
  }

  var sessionDirty = false;   // 是否有尚未落盘的输入（防抖中）
  function saveSession() {
    if (!ses || ses.mode === 'analysis') return;
    if (ses.wrongMode) return;   // 错题重练不落盘，避免顶掉正式练习会话
    if (ses.specialMode) return; // 专项练习同理，不落盘
    addSpent();
    try { localStorage.setItem(K_SES, JSON.stringify(ses)); storageOk = true; sessionDirty = false; }
    catch (e) { storageOk = false; }
  }
  function saveSessionSoon() {
    sessionDirty = true;
    clearTimeout(ui.saveTimer);
    ui.saveTimer = setTimeout(function () { if (ses && !ses.wrongMode && !ses.specialMode) saveSession(); }, 350);
  }
  /** 页面隐藏 / 关闭时只补存防抖中的输入，避免无谓覆盖已有进度 */
  function flushSession() { if (ses && sessionDirty) saveSession(); }
  function clearSession() {
    clearTimeout(ui.saveTimer);
    try { localStorage.removeItem(K_SES); } catch (e) { /* 忽略 */ }
  }

  function addSpent() {
    if (!ses) return;
    var now = Date.now();
    if (!ses.tickAt) { ses.tickAt = now; return; }
    var d = (now - ses.tickAt) / 1000;
    if (d > 0 && d < 3600) ses.spent = (ses.spent || 0) + d;
    ses.tickAt = now;
  }

  /* ------------------------------ 提示 ------------------------------ */
  function prefersReducedMotion() {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }
  /** 滚动到可见：尊重系统“减少动态效果” */
  function scrollIntoViewSafe(node, block) {
    if (!node || !node.scrollIntoView) return;
    try { node.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: block || 'nearest' }); } catch (e) { }
  }
  function focusInside(node) {
    return !!(node && document.activeElement && node.contains(document.activeElement));
  }
  /** 作答后整块重绘会丢焦点：把焦点交还给底部的“下一题/完成”按钮 */
  function refocusAfterAnswer(hadFocus) {
    if (!hadFocus || !el.nav) return;
    var nb = el.nav.querySelector('.btn.primary');
    if (!nb) return;
    try { nb.focus({ preventScroll: true }); } catch (e) { try { nb.focus(); } catch (e2) { } }
  }
  /** 点了不能用的按钮时给一个短促的横向抖动（“听到了，但现在不行”） */
  function shakeEl(node) {
    if (!node || prefersReducedMotion()) return;
    node.classList.remove('is-shake');
    void node.offsetWidth;
    node.classList.add('is-shake');
    setTimeout(function () { node.classList.remove('is-shake'); }, 260);
  }
  /* ------------------------------ 答题体验偏好（设置页可改） ------------------------------ */
  var K_STUDY_PREFS = 'cet_study_prefs_v1';
  /* 旧字段 autoNext（选中即自动跳题）已废弃，不再读取；新字段默认关闭，避免提交后解析被跳走 */
  var studyPrefs = (function () {
    try {
      var o = JSON.parse(localStorage.getItem(K_STUDY_PREFS));
      if (o && typeof o === 'object') return { autoNextAfterSubmit: o.autoNextAfterSubmit === true };
    } catch (e) { }
    return { autoNextAfterSubmit: false };
  })();

  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    void el.toast.offsetWidth;
    el.toast.classList.add('show');
    clearTimeout(ui.toastTimer);
    ui.toastTimer = setTimeout(function () {
      el.toast.classList.remove('show');
      setTimeout(function () { if (!el.toast.classList.contains('show')) el.toast.hidden = true; }, 220);
    }, 2600);
  }

  /* ------------------------------ 试卷与记录 ------------------------------ */
  function findPaper(id) {
    if (!id) return null;
    for (var i = 0; i < bank.papers.length; i++) { if (bank.papers[i].id === id) return bank.papers[i]; }
    return null;
  }
  function currentPaper() {
    if (!ses) return null;
    if (ses.wrongMode) return wrongPaper;
    if (ses.specialMode) return specialPaper;
    return findPaper(ses.p);
  }
  var wrongPaper = null;   // 当前错题重练用的虚拟试卷

  function sortPapers(list) {
    var lv = { CET4: 4, CET6: 6 };
    return list.slice().sort(function (a, b) {
      if (a.year !== b.year) return b.year - a.year;
      if (a.month !== b.month) return b.month - a.month;
      if (a.level !== b.level) return (lv[a.level] || 0) - (lv[b.level] || 0);
      if (a.set !== b.set) return a.set - b.set;
      return String(a.title).localeCompare(String(b.title), 'zh');
    });
  }

  function wrongKey(pid, qid) { return pid + '::' + qid; }
  function addWrong(paper, q) {
    var k = wrongKey(paper.id, q.id);
    var w = rec.wrong[k] || { p: paper.id, q: q.id, count: 0 };
    w.n = q.number != null ? q.number : null;
    w.title = paper.title;
    w.count = (w.count || 0) + 1;
    w.at = Date.now();
    rec.wrong[k] = w;
    saveWrongSnapshot(paper, q);
    saveRecords();
  }

  /* ---------------------------------------------------------------- *
   * 错题快照：把整道题（题干/选项/答案解析/所属材料）一并存下来，
   * 这样错题重练不依赖题库是否仍在，题库被清空后错题照样能重做。
   * ---------------------------------------------------------------- */
  function loadWrongQ() {
    try {
      var raw = localStorage.getItem(K_WRONGQ);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') return o;
      }
    } catch (e) { /* 忽略 */ }
    return {};
  }
  var wrongQ = loadWrongQ();
  function saveWrongQ() {
    try { localStorage.setItem(K_WRONGQ, JSON.stringify(wrongQ)); } catch (e) { /* 忽略 */ }
  }

  function saveWrongSnapshot(paper, q) {
    var k = wrongKey(paper.id, q.id);
    var pg = (q.passageId && paper.passages) ? paper.passages[q.passageId] : null;
    wrongQ[k] = {
      v: 1,
      pid: paper.id,
      ptitle: paper.title,
      level: paper.level,
      q: clone(q),
      passage: pg ? clone(pg) : null,
      optionSet: (q.optionSet && paper.optionSets) ? clone(paper.optionSets[q.optionSet]) : null,
      at: Date.now()
    };
    saveWrongQ();
  }
  function dropWrongSnapshot(pid, qid) {
    var k = wrongKey(pid, qid);
    if (wrongQ[k]) { delete wrongQ[k]; saveWrongQ(); }
  }
  function removeWrong(pid, qid) {
    var k = wrongKey(pid, qid);
    if (rec.wrong[k]) { delete rec.wrong[k]; dropWrongSnapshot(pid, qid); saveRecords(); return true; }
    return false;
  }

  function historyFor(pid) {
    var out = { practice: null, mock: null, mockBest: null };
    rec.history.forEach(function (r) {
      if (r.p !== pid) return;
      if (r.mode === 'practice') out.practice = r;
      else {
        out.mock = r;
        if (r.full > 0) { var pct = r.earned / r.full * 100; if (out.mockBest == null || pct > out.mockBest) out.mockBest = pct; }
      }
    });
    return out;
  }
  function practiceRate(r) { return r.answered ? Math.round(r.correct / r.answered * 100) : 0; }
  /* ================================================================== *
   * 生词本
   *   { v:1, words: { "apple": { w, pos, def, note, src, examples[], at, seen, mastered } } }
   *   w 一律存小写原文作为主键，保留首次录入时的原始大小写形态。
   * ================================================================== */
  var vocab = loadVocab();
  function loadVocab() {
    try {
      var raw = localStorage.getItem(K_VOCAB);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o.words === 'object' && o.words) return { v: 1, words: o.words };
      }
    } catch (e) { /* 忽略 */ }
    return { v: 1, words: {} };
  }
  function saveVocab() {
    try { localStorage.setItem(K_VOCAB, JSON.stringify(vocab)); return true; }
    catch (e) { return false; }
  }
  function vocabKey(w) { return String(w || '').trim().toLowerCase(); }

  /* ---------------------------------------------------------------- *
   * 内置 CET4 词库：异步加载，失败不影响主流程。
   * 结构 { v, words: { word: {phon, pos, defs:[], cet4:[]} } }
   * ---------------------------------------------------------------- */
  var DICT = null, DICT_STATE = 0;   // 0 未加载 1 加载中 2 已加载 3 失败
  var dictWaiters = [];
  function loadDict() {
    if (DICT_STATE === 2 || DICT_STATE === 3) return;
    if (DICT_STATE === 1) return;
    DICT_STATE = 1;
    try {
      // 带版本参数，避免浏览器长期缓存旧词库
      fetch('data/cet4-dict.json?v=' + Date.now(), { cache: 'no-cache' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (j && j.words) { DICT = j.words; DICT_STATE = 2; }
          else { DICT = {}; DICT_STATE = 3; }
        })
        .catch(function () { DICT = {}; DICT_STATE = 3; })
        .then(function () {
          dictWaiters.splice(0).forEach(function (fn) { try { fn(); } catch (e) { } });
        });
    } catch (e) { DICT = {}; DICT_STATE = 3; }
  }
  /* 极简兜底表：处理词库加载失败时的高频虚词，保证点词不会一片空白 */
  var MINI = {
    the:['art.','这；那（定冠词）'], a:['art.','一个'], an:['art.','一个'],
    is:['v.','是'], are:['v.','是'], was:['v.','是（过去式）'], were:['v.','是（过去式）'],
    be:['v.','是；成为'], been:['v.','是（过去分词）'], being:['v.','正在；存在'],
    have:['v.','有'], has:['v.','有'], had:['v.','有（过去式）'],
    do:['v.','做'], does:['v.','做'], did:['v.','做（过去式）'],
    will:['v.','将'], would:['v.','会'], can:['v.','能'], could:['v.','能（过去式）'],
    may:['v.','可能'], might:['v.','也许'], must:['v.','必须'], should:['v.','应该'],
    and:['conj.','和'], or:['conj.','或者'], but:['conj.','但是'], if:['conj.','如果'],
    because:['conj.','因为'], so:['conj.','所以'], that:['pron.','那个；引导从句'],
    this:['pron.','这个'], these:['pron.','这些'], those:['pron.','那些'], it:['pron.','它'],
    i:['pron.','我'], you:['pron.','你'], he:['pron.','他'], she:['pron.','她'],
    we:['pron.','我们'], they:['pron.','他们'], me:['pron.','我（宾格）'],
    him:['pron.','他（宾格）'], her:['pron.','她；她的'], us:['pron.','我们（宾格）'],
    them:['pron.','他们（宾格）'], my:['pron.','我的'], your:['pron.','你的'],
    his:['pron.','他的'], its:['pron.','它的'], our:['pron.','我们的'], their:['pron.','他们的'],
    not:['adv.','不'], no:['adv.','不；没有'], very:['adv.','非常'], too:['adv.','也；太'],
    also:['adv.','也'], just:['adv.','只是；刚刚'], only:['adv.','仅仅'],
    more:['adv.','更多'], most:['adv.','最'], less:['adv.','更少'], least:['adv.','最少'],
    many:['adj.','许多'], much:['adj.','许多'], some:['adj.','一些'], any:['adj.','任何'],
    all:['adj.','所有'], both:['adj.','两者都'], each:['adj.','每个'], every:['adj.','每个'],
    other:['adj.','其他的'], another:['adj.','另一个'], such:['adj.','这样的'],
    of:['prep.','…的'], in:['prep.','在…里面'], on:['prep.','在…上面'],
    at:['prep.','在'], to:['prep.','到；向'], for:['prep.','为了'], from:['prep.','从'],
    with:['prep.','和；用'], by:['prep.','通过；被'], about:['prep.','关于'],
    as:['conj.','作为；当…时'], than:['conj.','比'], when:['conj.','当…时'],
    while:['conj.','当…时；然而'], where:['conj.','在…地方'], which:['pron.','哪一个'],
    who:['pron.','谁'], what:['pron.','什么'], how:['adv.','怎样'], why:['adv.','为什么'],
    there:['adv.','那里'], here:['adv.','这里'], now:['adv.','现在'], then:['adv.','然后'],
    up:['adv.','向上'], down:['adv.','向下'], out:['adv.','出去'], off:['adv.','离开；关闭'],
    over:['prep.','在…上方；超过'], under:['prep.','在…下面'], into:['prep.','进入'],
    through:['prep.','穿过'], between:['prep.','在…之间'], among:['prep.','在…之中'],
    after:['prep.','在…之后'], before:['prep.','在…之前'], during:['prep.','在…期间'],
    without:['prep.','没有'], against:['prep.','反对；靠着'], within:['prep.','在…之内']
  };

  /** 查词：先精确，再试常见词形还原（-s/-ed/-ing/-ly/-er/-est） */
  function lookupWord(w) {
    if (!DICT) return null;
    var k = vocabKey(w);
    // 缩写还原：don't → do、can't → can、it's → it、I'm → I
    var CONTRACT = {
      "don't": 'do', "doesn't": 'do', "didn't": 'do', "can't": 'can', "cannot": 'can',
      "won't": 'will', "wouldn't": 'would', "shouldn't": 'should', "couldn't": 'could',
      "isn't": 'is', "aren't": 'are', "wasn't": 'was', "weren't": 'were',
      "haven't": 'have', "hasn't": 'have', "hadn't": 'have', "mustn't": 'must',
      "it's": 'it', "that's": 'that', "what's": 'what', "there's": 'there', "let's": 'let',
      "i'm": 'i', "i've": 'have', "i'll": 'will', "i'd": 'would',
      "you're": 'you', "you've": 'have', "you'll": 'will',
      "we're": 'we', "we've": 'have', "they're": 'they', "they've": 'have',
      "he's": 'he', "she's": 'she', "who's": 'who'
    };
    if (CONTRACT[k]) {
      var ck = CONTRACT[k];
      if (DICT[ck]) return { key: ck, entry: DICT[ck], from: k };
      // 代词本身没释义时，用代词表兜底
      if (PRON_SUBJ[ck]) return { key: ck, entry: { phon: '', pos: 'pron.', defs: [PRON_SUBJ[ck]], cet4: [] }, from: k };
    }
    // 去掉所有格 / 缩写尾巴（student's、they're）
    var base = k.replace(/['\u2019](s|re|ve|ll|d|m|t)$/, '');
    if (base !== k && DICT[base]) return { key: base, entry: DICT[base], from: k };
    if (base !== k && PRON_SUBJ[base]) return { key: base, entry: { phon: '', pos: 'pron.', defs: [PRON_SUBJ[base]], cet4: [] }, from: k };
    if (DICT[k]) return { key: k, entry: DICT[k] };
    var cands = [];
    function add(s) {
      if (!s || s.length < 3 || s === k) return;
      cands.push(s);
      // 双写辅音回退：running → run, stopped → stop
      var m = s.match(/^(.*?)([b-df-hj-np-tv-z])\2$/);
      if (m) cands.push(m[1] + m[2]);
    }
    // 复数 / 第三人称单数
    if (/ies$/.test(k)) add(k.slice(0, -3) + 'y');
    if (/ves$/.test(k)) { add(k.slice(0, -3) + 'f'); add(k.slice(0, -3) + 'fe'); }
    if (/(ches|shes|sses|xes|zes)$/.test(k)) add(k.slice(0, -2));
    if (/s$/.test(k) && !/ss$/.test(k)) add(k.slice(0, -1));
    // 过去式 / 过去分词
    if (/ied$/.test(k)) add(k.slice(0, -3) + 'y');
    if (/ed$/.test(k)) { add(k.slice(0, -1)); add(k.slice(0, -2)); }
    // 现在分词
    if (/ying$/.test(k)) add(k.slice(0, -4) + 'ie');
    if (/ing$/.test(k)) { add(k.slice(0, -3)); add(k.slice(0, -3) + 'e'); }
    // 副词 / 比较级 / 最高级
    if (/ily$/.test(k)) add(k.slice(0, -3) + 'y');
    if (/ly$/.test(k)) add(k.slice(0, -2));
    if (/ier$/.test(k)) add(k.slice(0, -3) + 'y');
    if (/iest$/.test(k)) add(k.slice(0, -4) + 'y');
    if (/er$/.test(k)) add(k.slice(0, -2));
    if (/est$/.test(k)) add(k.slice(0, -3));
    // 不规则：常见过去式
    var IRR = {
      said: 'say', made: 'make', took: 'take', taken: 'take', gave: 'give', given: 'give',
      went: 'go', gone: 'go', came: 'come', saw: 'see', seen: 'see', knew: 'know', known: 'know',
      got: 'get', gotten: 'get', found: 'find', thought: 'think', told: 'tell', became: 'become',
      began: 'begin', begun: 'begin', brought: 'bring', bought: 'buy', held: 'hold', kept: 'keep',
      left: 'leave', lost: 'lose', met: 'meet', paid: 'pay', put: 'put', read: 'read',
      ran: 'run', sent: 'send', set: 'set', shown: 'show', spoke: 'speak', spent: 'spend',
      stood: 'stand', wrote: 'write', written: 'write', grew: 'grow', grown: 'grow',
      fell: 'fall', fallen: 'fall', felt: 'feel', led: 'lead', meant: 'mean', rose: 'rise',
      built: 'build', chose: 'choose', chose: 'choose', children: 'child', women: 'woman',
      men: 'man', people: 'people', data: 'data', better: 'good', best: 'good',
      worse: 'bad', worst: 'bad', more: 'more', most: 'most'
    };
    // 不规则动词的过去式 / 过去分词 → 原形（补齐常考的）
    var IRR2 = {
      laid: 'lay', lay: 'lay', lain: 'lie', lying: 'lie', lay2: 'lie',
      bore: 'bear', borne: 'bear', born: 'bear', beat: 'beat', beaten: 'beat',
      bound: 'bind', bit: 'bite', bitten: 'bite', bled: 'bleed', blew: 'blow', blown: 'blow',
      burned: 'burn', burnt: 'burn', burst: 'burst', cast: 'cast', dealt: 'deal', dug: 'dig',
      dove: 'dive', drove: 'drive', driven: 'drive', fed: 'feed', fought: 'fight',
      fled: 'flee', flew: 'fly', flown: 'fly', forbade: 'forbid', forbidden: 'forbid',
      forgot: 'forget', forgotten: 'forget', forgave: 'forgive', forgiven: 'forgive',
      froze: 'freeze', frozen: 'freeze', hung: 'hang', hid: 'hide', hidden: 'hide',
      hurt: 'hurt', lent: 'lend', lit: 'light', lighted: 'light', rode: 'ride',
      ridden: 'ride', rang: 'ring', rung: 'ring', risen: 'rise', sought: 'seek',
      shook: 'shake', shaken: 'shake', shot: 'shoot', slept: 'sleep', slid: 'slide',
      sang: 'sing', sung: 'sing', sank: 'sink', sunk: 'sink', sprang: 'spring',
      stole: 'steal', stolen: 'steal', stuck: 'stick', struck: 'strike', struck2: 'strike',
      swore: 'swear', sworn: 'swear', swept: 'sweep', swam: 'swim', swum: 'swim',
      swung: 'swing', taught: 'teach', tore: 'tear', torn: 'tear', threw: 'throw',
      thrown: 'throw', woke: 'wake', woken: 'wake', wore: 'wear', worn: 'wear',
      wept: 'weep', wound: 'wind', arose: 'arise', arisen: 'arise', awoke: 'awake',
      bent: 'bend', bred: 'breed', crept: 'creep', knelt: 'kneel', leant: 'lean',
      leapt: 'leap', meant2: 'mean', mistook: 'mistake', mistaken: 'mistake',
      overcame: 'overcome', undertook: 'undertake', undertaken: 'undertake',
      withdrew: 'withdraw', withdrawn: 'withdraw', withheld: 'withhold'
    };
    for (var ik in IRR2) {
      if (DICT[IRR2[ik]]) IRR[ik] = IRR2[ik];
    }
    if (IRR[k] && DICT[IRR[k]]) return { key: IRR[k], entry: DICT[IRR[k]], from: k };
    for (var i = 0; i < cands.length; i++) {
      if (DICT[cands[i]]) return { key: cands[i], entry: DICT[cands[i]], from: k };
    }
    // 兜底：高频虚词简表
    if (MINI[k]) return { key: k, entry: { phon: '', pos: MINI[k][0], defs: [MINI[k][1]], cet4: [] }, from: k };
    for (var m2 = 0; m2 < cands.length; m2++) {
      if (MINI[cands[m2]]) return { key: cands[m2], entry: { phon: '', pos: MINI[cands[m2]][0], defs: [MINI[cands[m2]][1]], cet4: [] }, from: k };
    }
    return null;
  }
  function vocabList() {
    return Object.keys(vocab.words).map(function (k) { return vocab.words[k]; })
      .sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
  }
  /* ================================================================== *
   * 单词释义卡片（模考模式下不启用）
   *   点词 → 浮动卡片显示 音标 / 词性 / 中文释义 / 四级常考用法
   *        → 卡片内直接「加入生词本」，不打断当前练习
   * ================================================================== */
  var wcardCtx = null;   // { word, key, rect, src }

  function currentModeBlocksDict() {
    return !!(ses && !ses.wrongMode && !ses.specialMode && ses.mode === 'mock');
  }

  function closeWordCard() {
    if (!el.wcard) return;
    el.wcard.hidden = true;
    el.wcard.innerHTML = '';
    wcardCtx = null;
    // 清除单词的高亮
    Array.prototype.forEach.call(document.querySelectorAll('.w.wc-on'), function (n) {
      n.classList.remove('wc-on');
    });
  }

  function getFloatingCards(fixed){return Array.prototype.slice.call(document.querySelectorAll('#wordCard,#sentCard')).concat(Array.prototype.slice.call(document.querySelectorAll('.ink-card,.cet-card'))).filter(function(c,i,a){return a.indexOf(c)===i&&!!c.querySelector('.wc-head,.sc-head,header,.card-head,.wc-word');});}
  function fitFloatingCard(card,x,y){
    if(!card||!document.body.contains(card))return false;
    var vw=window.innerWidth||document.documentElement.clientWidth,vh=innerHeight||(window.visualViewport?window.visualViewport.height:0);
    var maxW=Math.max(120,vw-12),maxH=Math.max(100,vh-8);
    card.style.setProperty('left','0px','important');card.style.setProperty('top','0px','important');card.style.setProperty('right','auto','important');card.style.setProperty('bottom','auto','important');card.style.setProperty('transform','none','important');
    var r=card.getBoundingClientRect(),w=r.width,h=r.height;if(!w||!h)return false;
    card._cetPosition={x:Math.max(0,Math.min(Math.max(0,maxW-w),Math.round(x))),y:Math.max(0,Math.min(Math.max(0,maxH-h),Math.round(y)))};
    card.style.setProperty('left',card._cetPosition.x+'px','important');card.style.setProperty('top',card._cetPosition.y+'px','important');card.style.width=w>maxW?maxW+'px':'';if(w>maxW)card._cetPosition.x=0;
    if(!card.__cetResizeBound){card.__cetResizeBound=true;var refit=function(){if(dragCardRecord||card.hidden||!card._cetPosition)return;var q=card._cetPosition;fitFloatingCard(card,q.x,q.y);};if(window.ResizeObserver){var lastH=0,lastW=0;card.__cetRO=new ResizeObserver(function(entries){var e=entries[0]&&entries[0].contentRect;if(!e||!e.width||!e.height)return;if(Math.abs(e.height-lastH)>.3||Math.abs(e.width-lastW)>.3){lastH=e.height;lastW=e.width;refit();}});card.__cetRO.observe(card);}if(document.fonts&&document.fonts.ready)document.fonts.ready.then(refit);}
    return true;
  }
  function bindCardHeaders(card){
    if(!card)return;
    var heads=card.querySelectorAll('.wc-head,.sc-head,header,.card-head');Array.prototype.forEach.call(heads,function(head){
      if(head.__cetDragged)return;if(!head.textContent.trim())return;head.__cetDragged=true;head.setAttribute('data-card-move','');head.classList.add('card-drag');if(!head.querySelector('.card-grip')){var grip=document.createElement('span');grip.className='card-grip';grip.setAttribute('aria-hidden','true');grip.textContent='⠿';head.insertBefore(grip,head.firstChild);}
      head.addEventListener('mousedown',function(e){if(e.target.closest('button,a,input,textarea,select,[contenteditable]'))return;e.preventDefault();e.stopPropagation();});
    });
  }
  function saveCardPositions(){
    try{var all={},list=getFloatingCards();for(var i=0;i<list.length;i++){var c=list[i],r=c._cetPosition;if(!r)continue;var key=c.id||c.className.split(/\s+/).find(function(n){return n!=='card-moving';});if(key)all[key]=r;}var prev={};try{prev=JSON.parse(localStorage.getItem('cet_floating_cards')||'{}')||{};}catch(ignore){}Object.keys(all).forEach(function(k){prev[k]=all[k];});localStorage.setItem('cet_floating_cards',JSON.stringify(prev));}catch(ignore){}
  }
  function showFloatingCard(card){
    if(!card)return;card.hidden=false;bindCardHeaders(card);
    var pos=null;try{var all=JSON.parse(localStorage.getItem('cet_floating_cards')||'{}');pos=all[card.id];}catch(ignore){}
    if(pos&&Number.isFinite(pos.x)&&Number.isFinite(pos.y)){fitFloatingCard(card,pos.x,pos.y);return true;}return false;
  }
  function positionWordCard(anchor, keepPosition) {
    if (!el.wcard || !anchor) return;
    var card = el.wcard;
    card.style.visibility = 'hidden';card.hidden = false;
    if (showFloatingCard(card)) {card.style.visibility='';return;}
    var r = anchor.getBoundingClientRect();
    var cw = card.offsetWidth, ch = card.offsetHeight;
    var vw = window.innerWidth, vh = window.innerHeight;
    var left = r.left + r.width / 2 - cw / 2;
    left = Math.max(10, Math.min(left, vw - cw - 10));
    var top = r.bottom + 8;
    if (top + ch > vh - 10) top = Math.max(10, r.top - ch - 8);
    card.style.left = Math.round(left) + 'px';
    card.style.top = Math.round(top) + 'px';fitFloatingCard(card,left,top);
    card.style.visibility = '';
  }

  function showWordCard(word, anchor, src) {
    cancelAutoNext();
    if (!el.wcard || !anchor) return;
    // 模考模式不提供查词
    if (currentModeBlocksDict()) return;

    var k = vocabKey(word);
    var hit = lookupWord(word);
    var inList = !!vocab.words[k];

    // 取该词所在句子的上下文，供 AI 判断语境义
    var ctxText = '';
    try {
      var holder = anchor.closest ? anchor.closest('.learnable') : null;
      if (holder) ctxText = extractSentenceAround(holder, anchor);
    } catch (e) { ctxText = ''; }

    var h = '<div class="wc-head" title="按住此处拖动提示框"><span class="card-grip" aria-hidden="true">⠿</span>';
    h += '<span class="wc-word">' + esc(word) + '</span>';
    if (hit && hit.entry.phon) h += '<span class="wc-phon">' + esc(hit.entry.phon) + '</span>';
    h += '<button type="button" class="wc-close" data-wc="close" aria-label="关闭">✕</button>';
    h += '</div>';

    if (hit) {
      var e = hit.entry;
      if (hit.from) h += '<div class="wc-note">原形：<b>' + esc(hit.key) + '</b></div>';

      // 本句中的意思
      var _sense = ctxText ? pickSenseForContext(word, e, ctxText) : null;
      if (_sense && _sense.def) {
        h += '<div class="wc-sense">';
        h += '<div class="wc-sense-t">本句中的意思</div>';
        h += '<div class="wc-sense-d">' + esc(_sense.def) + '</div>';
        if (_sense.reason) h += '<div class="wc-sense-r">依据：' + esc(_sense.reason) + '</div>';
        if (ctxText) h += '<div class="wc-sense-ctx">' + esc(ctxText.length > 110 ? ctxText.slice(0, 110) + '…' : ctxText) + '</div>';
        h += '</div>';
      }

      h += '<div class="wc-defs">';
      h += '<div class="wc-sec-t">全部义项' + (e.pos ? '　<span class="wc-pos">' + esc(e.pos) + '</span>' : '') + '</div>';
      (e.defs || []).forEach(function (d, i) {
        var _cur = (_sense && _sense.idx === i);
        h += '<div class="wc-def' + (_cur ? ' wc-def-cur' : '') + '"><i>' + (i + 1) + '</i>' + esc(d)
          + (_cur ? '<span class="wc-cur-tag">本句</span>' : '') + '</div>';
      });
      h += '</div>';
      if (e.cet4 && e.cet4.length) {
        h += '<div class="wc-sec"><div class="wc-sec-t">四级常考</div>';
        e.cet4.forEach(function (c) {
          h += '<div class="wc-cet4">· ' + esc(c) + '</div>';
        });
        h += '</div>';
      }
    } else {
      h += '<div class="wc-miss">词库里暂时没有收录这个词。<br>可以把它加进生词本，之后自己补上释义。</div>';
    }

    if (src) h += '<div class="wc-src">来自：' + esc(src) + '</div>';
    h += '<div class="wc-acts">';
    if (inList) {
      h += '<button type="button" class="btn ghost sm" data-wc="inlist" disabled>✓ 已在生词本</button>';
    } else {
      h += '<button type="button" class="btn primary sm" data-wc="add">+ 加入生词本</button>';
    }
    h += '<button type="button" class="btn ghost sm" data-wc="close">关闭</button>';
    h += '</div>';

    el.wcard.innerHTML = h;wcardCtx = { word: word, key: k, src: src || '', hit: hit };
    var span = anchor;
    if (span && span.classList) span.classList.add('wc-on');
    positionWordCard(anchor,true);bindCardHeaders(el.wcard);
    var curWord=document.querySelector('.learnable .w.wc-on');if(curWord)curWord.scrollIntoView({block:'nearest',inline:'nearest'});

    // AI 增强：默认不自动请求，先给一个「AI 解释」入口，由用户决定
    attachWordAIEntry(word, ctxText || (src || ''));
    if(el.wcard._cetPosition)fitFloatingCard(el.wcard,el.wcard._cetPosition.x,el.wcard._cetPosition.y);
  }

  /**
   * 在查词卡片里放一个「AI 解释」入口（不自动请求）。
   * 用户点了才真正调用 AI，避免一次点击就消耗额度。
   */
  function attachWordAIEntry(word, context) {
    var card = el.wcard;
    if (!card || card.hidden) return;
    var AI = window.CETAI;
    var ready = !!(AI && AI.isReady());

    var box = document.createElement('div');
    box.className = 'wc-ai wc-ai-cta';

    if (!ready) {
      box.innerHTML = '<div class="wc-ai-t">AI 语境分析</div>'
        + '<div class="wc-ai-hint-d">配置 API Key 后，可以看到这个词<b>在本句中的具体意思</b>，而不只是词典释义。</div>'
        + '<a class="wc-ai-hint-a" href="settings.html">去设置 →</a>';
    } else {
      box.innerHTML = '<div class="wc-ai-cta-row">'
        + '<button type="button" class="wc-ai-go" data-wc-ai="1">'
        + '<span class="wc-ai-go-ico">AI</span>用 AI 解释这个词</button>'
        + '<span class="wc-ai-cta-note">结合句子给出语境义</span>'
        + '</div>';
    }

    var head = card.querySelector('.wc-head');
    if (head && head.nextSibling) card.insertBefore(box, head.nextSibling);
    else card.appendChild(box);

    // 绑定点击：真正请求 AI
    var btn = box.querySelector('[data-wc-ai]');
    if (btn) {
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        if (box.parentNode) box.parentNode.removeChild(box);
        attachWordAI(word, context);
      });
    }
  }

  /** 从可点单词区里提取该词所在的一句话 */
  function extractSentenceAround(holder, anchor) {
    var full = '';
    try { full = holder.textContent || ''; } catch (e) { return ''; }
    var w = anchor.textContent || '';
    if (!full || !w) return '';
    // 找到该词在全文里的第一处出现
    var idx = full.indexOf(w);
    if (idx < 0) return full.slice(0, 240);
    // 向前找句末标点
    var start = 0;
    for (var i = idx - 1; i >= 0; i--) {
      if (/[.!?]/.test(full[i])) { start = i + 1; break; }
    }
    // 向后找句末标点
    var end = full.length;
    for (var j = idx + w.length; j < full.length; j++) {
      if (/[.!?]/.test(full[j])) { end = j + 1; break; }
    }
    var s = full.slice(start, end).replace(/\s+/g, ' ').trim();
    return s.slice(0, 300);
  }

  /** 请求 AI 语境义并追加到卡片 */
  function attachWordAI(word, context) {
    var AI = window.CETAI;
    // 未配置 AI：给一个可点击的引导条，让用户知道有这个能力
    if (!AI || !AI.isReady()) {
      var card0 = el.wcard;
      if (!card0 || card0.hidden) return;
      var hint = document.createElement('div');
      hint.className = 'wc-ai wc-ai-hint';
      hint.innerHTML = '<div class="wc-ai-t">AI 语境分析</div>'
        + '<div class="wc-ai-hint-d">配置 API Key 后，可以看到这个词<b>在本句中的具体意思</b>，而不只是词典释义。</div>'
        + '<a class="wc-ai-hint-a" href="settings.html">去设置 →</a>';
      var head0 = card0.querySelector('.wc-head');
      if (head0 && head0.nextSibling) card0.insertBefore(hint, head0.nextSibling);
      else card0.appendChild(hint);
      return;
    }
    var card = el.wcard;
    if (!card || card.hidden) return;

    var token = ++wcardAIToken;
    // 插入加载占位（放在最上面）
    var box = document.createElement('div');
    box.className = 'wc-ai wc-ai-loading';
    box.innerHTML = '<div class="wc-ai-t"><span class="wc-ai-dot"></span>AI 正在结合语境分析…</div>';
    var head = card.querySelector('.wc-head');
    if (head && head.nextSibling) card.insertBefore(box, head.nextSibling);
    else card.appendChild(box);

    AI.explainWord(word, context).then(function (r) {
      if (token !== wcardAIToken) return;
      if (!card || card.hidden) return;
      box.className = 'wc-ai';
      box.innerHTML = renderWordAI(r);
      // 卡片高度变了，重新定位
      var on = card.querySelector('.w.wc-on') || null;
      if (card.querySelector('.wc-head')) bindCardHeaders(card);
    }).catch(function (err) {
      if (token !== wcardAIToken) return;
      if (box.parentNode) box.parentNode.removeChild(box);
      // 静默失败：本地词库结果已经显示了，不打扰用户
    });
  }

  var wcardAIToken = 0;

  /**
   * 用户在工具条上主动点了「AI 解释」：
   * 查词卡片已经打开且 attachWordAI 可能已自动跑过，
   * 这里确保一定有一次 AI 结果（复用同一 token 机制，避免重复插入）。
   */
  function forceWordAI(word, anchor) {
    var card = el.wcard;
    if (!card || card.hidden) return;
    // 先移除「AI 解释」入口，避免重复
    var cta = card.querySelector('.wc-ai-cta');
    if (cta && cta.parentNode) cta.parentNode.removeChild(cta);
    // 已经有非 loading 的 AI 区块 → 说明结果已回来，不再请求
    var exist = card.querySelector('.wc-ai');
    if (exist && !exist.classList.contains('wc-ai-loading') && !exist.classList.contains('wc-ai-hint')) {
      scrollIntoViewSafe(exist, 'nearest');
      return;
    }
    if (exist && exist.classList.contains('wc-ai-loading')) {
      // 已在请求中，滚动到可见即可
      scrollIntoViewSafe(exist, 'nearest');
      return;
    }

    var held = anchor.closest ? anchor.closest('.learnable') : null;
    var ctx = '';
    if (held && typeof extractSentenceAround === 'function') {
      try { ctx = extractSentenceAround(held, anchor) || ''; } catch (e) { ctx = ''; }
    }
    attachWordAI(word, ctx);
  }

  function renderWordAI(r) {
    var h = '<div class="wc-ai-t">AI 语境分析</div>';
    if (r.sense) {
      h += '<div class="wc-ai-sense">' + esc(r.sense) + '</div>';
    }
    if (r.explain) {
      h += '<div class="wc-ai-exp">' + esc(r.explain) + '</div>';
    }
    var extra = [];
    if (r.base && vocabKey(r.base) !== vocabKey(r.word)) extra.push('原形 ' + esc(r.base));
    if (r.pos) extra.push(esc(r.pos));
    if (r.phonetic) extra.push(esc(r.phonetic));
    if (extra.length) h += '<div class="wc-ai-meta">' + extra.join('　·　') + '</div>';
    return h;
  }

  /* ================================================================== *
   * 划句翻译 + 句子成分分析（模考模式下不启用）
   *   1. 在材料里拖选文字 → 浮动工具条出现
   *   2. 点「句子分析」→ 弹出卡片：译文 / 主干 / 逐词成分 / 从句 / 语法点
   * ================================================================== */

  /* ================================================================== *
   * 划词标记：不懂 / 重要
   *   - 一键标记，不弹输入框
   *   - 原文加下划线；同一段可切换或取消
   *   - 记录所属试卷/题目，供首页列表跳回
   * ================================================================== */
  var MARKS = { marks: {} };
  loadMarks();   // 加载已保存的标记（必须放在 MARKS 声明之后）

  function loadMarks() {
    try {
      var raw = localStorage.getItem(K_MARK);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && o.marks && typeof o.marks === 'object') MARKS = o;
      }
    } catch (e) { /* 忽略 */ }
  }

  function saveMarks() {
    try { localStorage.setItem(K_MARK, JSON.stringify(MARKS)); return true; }
    catch (e) { return false; }
  }

  function markHash(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  function normText(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
  }

  /** 当前试卷 id */
  function curPaperId() {
    // ses.p 是试卷 id 字符串（不是对象）
    return (ses && typeof ses.p === 'string' && ses.p) ? ses.p : '';
  }

  /** 当前题号（1-based） */
  function curQNum() {
    return (ses && typeof ses.idx === 'number') ? ses.idx + 1 : 0;
  }

  /** 标记键：试卷 + 文本 */
  function markKey(text, paperId) {
    var pid = paperId || curPaperId() || 'misc';
    return pid + '|' + markHash(normText(text));
  }

  function getMark(text, paperId) {
    return MARKS.marks[markKey(text, paperId)] || null;
  }

  /** 设置标记。kind: 'no' | 'imp' | ''（空=取消） */
  function setMark(text, kind, meta) {
    var t = normText(text);
    if (!t) return false;
    var pid = (meta && meta.pid) || curPaperId() || 'misc';
    var k = markKey(t, pid);

    if (!kind) {
      delete MARKS.marks[k];
    } else {
      MARKS.marks[k] = {
        t: t.slice(0, 400),
        k: kind,                       // 'no' | 'imp'
        at: Date.now(),
        pid: pid,
        qid: (meta && meta.qid) || '',
        qnum: (meta && meta.qnum) || 0,
        title: (meta && meta.title) || ''
      };
    }
    return saveMarks();
  }

  /** 划选后：一键切换标记 */
  function toggleMark(text, kind) {
    var t = normText(text);
    if (!t) return;
    var cur = getMark(t);
    var _p = (ses && ses.p) ? findPaper(ses.p) : null;
    var paperTitle = _p ? (_p.title || '') : '';
    if (cur && cur.k === kind) {
      // 同一类再点一次 = 取消
      setMark(t, '', { pid: curPaperId() });
      toast('已取消标记');
    } else {
      setMark(t, kind, { qnum: curQNum(), title: paperTitle });
      toast(kind === 'no' ? '已标记：不懂' : '已标记：重要');
    }
    refreshMarks();
  }

  /* ---------------- 原文高亮 ---------------- */

  /** 只保留字母数字，用于宽松比较（忽略标点、撇号、空格） */
  function letterOnly(str) {
    return String(str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  /** 给当前材料里已标记的文本加下划线 */
  function refreshMarks() {
    var learn = document.querySelector('#passageBox .learnable') || document.querySelector('.tx.learnable');
    if (window.__MK_DEBUG) {
      console.log('[MK] refreshMarks 调用，learnable:', !!learn,
        'MARKS 条数:', Object.keys(MARKS.marks).length,
        'curPaperId:', curPaperId());
    }
    if (!learn) return;

    Array.prototype.forEach.call(learn.querySelectorAll('.mk-no, .mk-imp'), function (n) {
      n.classList.remove('mk-no', 'mk-imp');
      n.removeAttribute('title');
    });

    var pid = curPaperId() || 'misc';
    var prefix = pid + '|';
    var mine = Object.keys(MARKS.marks).filter(function (k) { return k.indexOf(prefix) === 0; });
    if (window.__MK_DEBUG) {
      console.log('[MK] prefix:', prefix, '匹配条数:', mine.length, '全部 keys:', Object.keys(MARKS.marks));
    }
    if (!mine.length) return;

    var words = learn.querySelectorAll('.w, .w-mini');
    if (!words.length) return;

    // 逐词记录「纯字母」后的累积字符串
    var spans = [];
    var bare = '';     // 所有词拼接后的纯字母串
    Array.prototype.forEach.call(words, function (w) {
      var t = letterOnly(w.textContent);
      spans.push({ start: bare.length, end: bare.length + t.length, el: w, raw: (w.textContent || '') });
      bare += t;
    });
    if (!bare) return;

    mine.forEach(function (k) {
      var mk = MARKS.marks[k];
      if (!mk || !mk.t) return;
      var target = letterOnly(mk.t);
      if (!target || target.length < 2) return;

      var pos = bare.indexOf(target);
      if (pos < 0) {
        // 退化：只用前 20 个字母找
        var head = target.slice(0, Math.min(20, target.length));
        pos = bare.indexOf(head);
        if (pos < 0) return;
        target = head;
      }
      var endPos = pos + target.length;

      spans.forEach(function (sp) {
        if (sp.end > pos && sp.start < endPos && sp.end > sp.start) {
          sp.el.classList.add(mk.k === 'no' ? 'mk-no' : 'mk-imp');
          sp.el.setAttribute('title', mk.k === 'no' ? '标记：不懂' : '标记：重要');
        }
      });
    });
  }

  /* ---------------- 跳转后定位高亮 ---------------- */

  var pendingJumpMark = null;   // { text }

  /** 从首页点「去看原题」带过来的参数 */
  function consumeJumpParam() {
    try {
      var m = location.search.match(/[?&]mk=([^&]+)/);
      if (!m) return null;
      var raw = decodeURIComponent(m[1]);
      var sep = raw.indexOf('::');
      if (sep < 0) return null;
      var pid = raw.slice(0, sep);
      var txt = raw.slice(sep + 2);
      return { pid: pid, text: txt };
    } catch (e) { return null; }
  }

  /** 打开某道题（供跳转用） */
  function openQuestionByNum(paperId, qnum) {
    if (!qnum || qnum < 1) return false;
    try {
      if (!ses) return false;
      var _cp = findPaper(ses.p);
      ses.idx = Math.min(qnum - 1, ((_cp && _cp.questions) || []).length - 1);
      sessionDirty = true;
      saveSession();
      renderExam();
      return true;
    } catch (e) { return false; }
  }

  /** 跳转后：滚动到标记位置并闪一下 */
  function flashMark(text) {
    var learn = document.querySelector('#passageBox .learnable') || document.querySelector('.tx.learnable');
    if (!learn) return;
    refreshMarks();
    var t = normText(text);
    if (!t) return;

    var el2 = null;
    var marks = learn.querySelectorAll('.mk-no, .mk-imp');
    // 选文本最接近的一组（简单起见取第一组）
    Array.prototype.forEach.call(marks, function (m) {
      if (el2) return;
      el2 = m;
    });
    if (!el2) return;

    try {
      scrollIntoViewSafe(el2, 'center');
    } catch (e) {
      el2.scrollIntoView();
    }
    // 闪烁
    el2.classList.add('mk-flash');
    setTimeout(function () {
      try { el2.classList.remove('mk-flash'); } catch (e) { }
    }, 2600);
  }


  /* ---------------- 跳转定位 ---------------- */

  /** 从 URL 的 ?mk=paperId::text 定位到标记 */
  function applyJumpIfAny() {
    var jump = consumeJumpParam();
    if (!jump) return;

    var mk = getMark(jump.text, jump.pid);
    var wantIdx = (mk && mk.qnum) ? mk.qnum - 1 : 0;

    // 若当前不是目标试卷（或没在作答），先打开
    var same = ses && ses.p === jump.pid && currentPaper();
    if (!same) {
      var paper = findPaper(jump.pid);
      if (paper) {
        try { startSession(paper, 'practice', wantIdx); } catch (e) { /* 忽略 */ }
        setTimeout(function () { flashMark(jump.text); }, 1400);
        return;
      }
      toast('没有找到这套试卷');
      return;
    }

    // 已在目标试卷：切到对应题号
    if (ses && ses.idx !== wantIdx) {
      try { goTo(wantIdx); } catch (e) { /* 忽略 */ }
      setTimeout(function () { flashMark(jump.text); }, 900);
    } else {
      flashMark(jump.text);
    }
  }


  /* ================================================================== *
   * 听力增强
   *   时间数据来自 data/listening-time.json
   *   结构: { pid: { d: 时长, s: [[名称,qFrom,qTo,start,end]...], q: [[题号,start,ansStart,ansEnd]...] } }
   * ================================================================== */
  var TIME = null;             // 全部时间数据（懒加载）
  var TIME_LOADING = false;
  var TIME_WAITERS = [];

  function loadTimeData(cb) {
    if (TIME) { cb(TIME); return; }
    TIME_WAITERS.push(cb);
    if (TIME_LOADING) return;
    TIME_LOADING = true;
    // 小文件走同源（GitHub Pages CDN），比 R2 快
    var url = (window.CET_DEPLOY && window.CET_DEPLOY.timeUrl)
      ? window.CET_DEPLOY.timeUrl
      : 'data/listening-time.json';
    fetch(url + '?v=' + Date.now())
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        // 本地开发时若远程失败，试本地路径
        if (!j) return fetch('data/listening-time.json?v=' + Date.now()).then(function (r) { return r.ok ? r.json() : null; });
        return j;
      })
      .then(function (j) {
        TIME = j || {};
        TIME_LOADING = false;
        TIME_WAITERS.forEach(function (f) { try { f(TIME); } catch (e) { } });
        TIME_WAITERS = [];
      })
      .catch(function () {
        TIME = {};
        TIME_LOADING = false;
        TIME_WAITERS.forEach(function (f) { try { f(TIME); } catch (e) { } });
        TIME_WAITERS = [];
      });
  }

  /** 取当前试卷的时间数据，没有返回 null */
  function getTimeData(paperId) {
    if (!TIME) return null;
    var pid = paperId || curPaperId();
    return TIME[pid] || null;
  }

  /** 找某题属于哪一段 */
  function sectionOfQuestion(td, qnum) {
    if (!td || !td.s) return null;
    for (var i = 0; i < td.s.length; i++) {
      var sec = td.s[i];
      if (qnum >= sec[1] && qnum <= sec[2]) {
        return { index: i, name: sec[0], from: sec[1], to: sec[2], start: sec[3], end: sec[4] };
      }
    }
    return null;
  }

  /** 取某题的时间信息 */
  function questionTime(td, qnum) {
    if (!td || !td.q) return null;
    for (var i = 0; i < td.q.length; i++) {
      if (td.q[i][0] === qnum) {
        return { q: td.q[i][0], start: td.q[i][1], ansStart: td.q[i][2], ansEnd: td.q[i][3] };
      }
    }
    return null;
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(Number(sec) || 0));
    var m = Math.floor(sec / 60);
    var s2 = sec % 60;
    return m + ':' + (s2 < 10 ? '0' + s2 : s2);
  }

  var selCtx = null;     // { text, rect, src }
  var SC = null;         // window.CETSentence
  function sentenceEngine() {
    if (SC === null) SC = window.CETSentence || false;
    return SC || null;
  }

  function hideSelBar() {
    if (penRange || mouseGesture)return;
    if(isUserEditing())return;
    if(penRange&&penRange.type==='touch')penRange=null;
    selectionGesture=null;
    if(selTimer){clearTimeout(selTimer);selTimer=null;}
    if (el.selbar) {
      el.selbar.hidden = true;
      el.selbar.innerHTML='';el.selbar.style.cssText='';el.selbar.removeAttribute('data-measured');el.selbar.removeAttribute('data-sig');
    }
    if(el.scard)el.scard.hidden=true;
    selCtx = null;
    if (!penRange) clearHighlight();
    var selection=window.getSelection&&window.getSelection();if(selection&&!isUserEditing())try{selection.removeAllRanges();}catch(ignore){}
  }
  function isUserEditing(){var a=document.activeElement;return !!a&&(/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)||a.isContentEditable);}
  function closeManifestForNewContact(e){
    if(!pendingRange||!el.selbar||el.selbar.hidden||isUserEditing())return;
    if(e.target.closest&&e.target.closest('#selBar,#sentCard,#wordCard'))return;
    if(window.getSelection&&!window.getSelection().isCollapsed)return; // Let a deliberate native handle drag own its range.
    if(window.CETInk&&CETInk.isOn())return;
    var at=e.target.closest&&e.target.closest('.learnable');var word=at&&at.querySelector('.w[data-word]');
    // A new contact takes a snapshot before the browser may cancel its pointer.
    // Provisional touch state is not a reason to keep an earlier selection alive.
    var same=pendingRange.toString()===(word&&word.textContent);
    if(same&&!penRange)return;
    if(e.pointerType==='touch'&&penRange&&penRange.type==='touch'&&!penRange.handled)penRange=null;
    hideSelBar();
  }

  function showSelBar(text, rect, src) {
    selCtx = null; // Never apply a button to an abandoned or scrolled-away glyph.
    if (!el.selbar) return;
    // 蒙版模式下不弹工具条（避免和「点句显示」冲突）
    if (isMasked()) return;
    var clean = String(text || '').replace(/\s+/g, ' ').trim();
    // 只要有内容就显示，选一个字也反馈，避免「划了没反应」
    if (!clean) { hideSelBar(); return; }
    var visibleRects=null;if(pendingRange){try{visibleRects=pendingRange.getClientRects();}catch(ignore){}}
    selCtx = { text: clean, rect: rect, src: src || '', highlightRects:visibleRects };

    var wordCount = clean.split(/\s+/).filter(function (w) { return /[A-Za-z]/.test(w); }).length;

    // 判断是否「只选中一个单词」：只有一段英文、不含空格标点从句
    var singleWord = /^[A-Za-z][A-Za-z'\u2019\-]*$/.test(clean);

    // 只在内容变化时重绘，避免拖拽过程中反复重建导致闪烁和点击丢失
    if (el.selbar.getAttribute('data-sig') !== clean) {
      var h = '<div class="sb-preview" title="' + esc(clean) + '">' + esc(clean) + '</div>';
      h += '<div class="sb-row">';
      if (singleWord) {
        // 单个单词：主按钮变成「查词」，并额外给一个可选的 AI 解释
        h += '<button type="button" class="sb-btn primary" data-sel="word">'
          + '<span class="sb-ico">?</span>查词</button>';
        h += '<button type="button" class="sb-btn" data-sel="aiword">'
          + '<span class="sb-ico">AI</span>AI 解释</button>';
      } else {
        h += '<button type="button" class="sb-btn primary" data-sel="analyze">'
          + '<span class="sb-ico">Aa</span>解析这句</button>';
        h += '<button type="button" class="sb-btn" data-sel="word">'
          + '<span class="sb-ico">?</span>查词</button>';
      }
      // 标记：一键，不弹框
      var _cur = getMark(clean);
      var _noOn = _cur && _cur.k === 'no';
      var _impOn = _cur && _cur.k === 'imp';
      h += '<button type="button" class="sb-btn sb-mark' + (_noOn ? ' on-no' : '') + '" data-sel="markNo" title="标记为不懂">'
        + '<span class="sb-ico">?</span>不懂</button>';
      h += '<button type="button" class="sb-btn sb-mark' + (_impOn ? ' on-imp' : '') + '" data-sel="markImp" title="标记为重要">'
        + '重要</button>';
      h += '<button type="button" class="sb-btn" data-sel="copy">'
        + '<span class="sb-ico">⧉</span>复制</button>';
      h += '<button type="button" class="sb-btn sb-x" data-sel="close" aria-label="关闭">✕</button>';
      h += '</div>';
      h += '<div class="sb-meta">' + wordCount + ' 个词　·　' + clean.length + ' 字符</div>';
      el.selbar.innerHTML = h;
      el.selbar.setAttribute('data-sig', clean);
    }

    var wasHidden = el.selbar.hidden;
    el.selbar.hidden = false;
    var vw = window.innerWidth;

    // 首次出现时给一次性淡入
    if (wasHidden) {
      el.selbar.classList.remove('sb-in');
      void el.selbar.offsetWidth;
      el.selbar.classList.add('sb-in');
    }

    // 尺寸只在内容变化后测一次，避免每帧强制回流
    if (selbarW === 0 || selbarH === 0 || el.selbar.getAttribute('data-measured') !== clean) {
      selbarW = el.selbar.offsetWidth;
      selbarH = el.selbar.offsetHeight;
      el.selbar.setAttribute('data-measured', clean);
    }
    var bw = selbarW, bh = selbarH;
    var left = rect.left + rect.width / 2 - bw / 2;
    left = Math.max(8, Math.min(left, vw - bw - 8));
    var vh=window.innerHeight||document.documentElement.clientHeight;
    var top=rect.top-bh-8;if(top>=8&&rect.bottom+bh+8<=vh)top=rect.top-bh-8;
    else top=rect.bottom+8;
    if(top+bh>vh-6){var lines=null;try{lines=selCtx&&selCtx.highlightRects;}catch(ignore){}
      var ys=Array.prototype.map.call(lines||[],function(r){return r.top;}).filter(function(y){return y>=8&&y<vh-bh-8;});
      var anchor=ys.length?Math.max.apply(null,ys):rect.bottom;
      top=Math.min(vh-bh-6,anchor-bh-8);
    }
    top=Math.max(6,top);
    el.selbar.style.transform='translate3d('+Math.round(left)+'px,'+Math.round(top)+'px,0)';
    // Keep controls within the real height of an inner scroll pane too.
    var clip=document.getElementById('exLeft'), cr=clip&&clip.getBoundingClientRect();
    if(cr&&cr.height>60&&cr.width>80){
      var minY=Math.max(6,cr.top),maxY=Math.min(top+bh,cr.bottom,vh-6);
      if(top+bh>maxY||top<minY){top=Math.max(minY,maxY-bh);el.selbar.style.transform='translate3d('+Math.round(left)+'px,'+Math.round(top)+'px,0)';}
    }
  }

  function closeSentCard() {
    if (el.scard) {
      el.scard.hidden = true;
      el.scard.innerHTML = '';
      el.scard.removeAttribute('data-sent');
    }
  }

  /** 渲染句子分析卡片 */
  function renderSentCard(text, src) {
    if (!el.scard) return;

    var AI = window.CETAI;
    // AI 已启用 → 走 AI 精析（质量明显高于规则引擎）
    if (AI && AI.isReady()) {
      renderSentCardAI(text, src);
      return;
    }

    var en = sentenceEngine();
    if (!en) { toast('句子分析模块未加载'); return; }

    // 把词库塞给引擎，用于中文释义
    if (DICT && !renderSentCard._glossed) {
      try { if (en.setGloss) en.setGloss(DICT); renderSentCard._glossed = true; } catch (e) { }
    }

    var r;
    try { r = en.analyze(text); }
    catch (e) { toast('分析失败：' + (e && e.message ? e.message : '未知错误')); return; }

    el.scard.innerHTML = renderSentCardLocalBody(text, r, src, '') + sentNoteBlockHTML(text);
    showFloatingCard(el.scard);
    el.scard.scrollTop = 0;
    bindSent3in1();
    bindSent3in1();

    // 未配置 AI：在卡片顶部加引导条
    var AIh = window.CETAI;
    if (!AIh || !AIh.isReady()) {
      var h0 = el.scard.querySelector('.sc-head');
      if (h0 && h0.nextSibling) {
        var tip = document.createElement('div');
        tip.className = 'sc-ai-hint';
        tip.innerHTML = '<span class="sc-ai-hint-ico" data-icon="bulb"></span>'
          + '<div><b>开启 AI 精析</b>可获得准确译文、成分拆解和易错点分析。当前为本地规则分析，仅供参考。'
          + '<a href="settings.html">去设置 →</a></div>';
        el.scard.insertBefore(tip, h0.nextSibling);
      }
    }
  }

  /** 规则引擎版分析卡片（AI 不可用时的兜底，也是没配 AI 时的默认实现） */
  function renderSentCardLocalBody(text, r, src, notice) {
    var en = sentenceEngine();
    if (!en) return '';

    var h = '<div class="sc-head" title="按住此处拖动提示框"><span class="card-grip" aria-hidden="true">⠿</span>';
    h += '<div class="sc-title">句子分析</div>';
    h += '<button type="button" class="sc-close" data-sc="close" aria-label="关闭">✕</button>';
    h += '</div>';

    if (notice) h += '<div class="sc-sec"><div class="sc-ai-err">' + notice + '</div></div>';

    // 原句
    h += '<div class="sc-sec"><div class="sc-lab">原句</div>';
    h += '<div class="sc-sent">' + esc(text) + '</div></div>';

    // 主干
    h += '<div class="sc-sec"><div class="sc-lab">句子主干</div>';
    h += '<div class="sc-spine">';
    if (r.spine.en) {
      h += '<div class="sc-spine-en">' + esc(r.spine.en) + '</div>';
      h += '<div class="sc-spine-zh">' + esc(r.spine.zh) + '</div>';
    } else {
      h += '<div class="sc-muted">未能识别主谓结构（可能是省略句或从句片段）</div>';
    }
    h += '<div class="sc-struct">结构类型：' + esc(r.structure) + '</div>';
    h += '</div></div>';

    // 逐词成分
    var words = r.tokens.filter(function (t) { return t.kind !== 'p'; });
    if (words.length) {
      h += '<div class="sc-sec"><div class="sc-lab">成分拆解</div>';
      h += '<div class="sc-legend">';
      var usedRoles = {};
      words.forEach(function (t) { if (t.role) usedRoles[t.role] = 1; });
      Object.keys(usedRoles).forEach(function (k) {
        var R = en.ROLE[k];
        if (!R) return;
        h += '<span class="sc-lg" style="--c:' + R.color + '"><i></i>' + R.label + '</span>';
      });
      h += '</div>';
      h += '<div class="sc-words">';
      words.forEach(function (t) {
        var R = t.role ? en.ROLE[t.role] : null;
        var color = R ? R.color : '#9aa8a1';
        var g = en.glossWord(t.raw);
        h += '<span class="sc-w" style="--c:' + color + '" title="' + esc(R ? R.label + '：' + R.desc : '') + '">'
          + '<b>' + esc(t.raw) + '</b>'
          + (g ? '<i>' + esc(g) + '</i>' : '')
          + (R ? '<em>' + R.label + '</em>' : '')
          + '</span>';
      });
      h += '</div></div>';
    }

    // 从句
    if (r.clauses && r.clauses.length) {
      h += '<div class="sc-sec"><div class="sc-lab">从句 / 插入语</div>';
      r.clauses.forEach(function (c) {
        h += '<div class="sc-cl"><b>' + esc(c.label) + '</b>';
        if (c.word) h += '　引导词 <em>' + esc(c.word) + '</em>';
        h += '<div class="sc-cl-d">' + esc(c.desc) + '</div></div>';
      });
      h += '</div>';
    }

    // 语法点
    var pts = [];
    if (r.passive) pts.push({ t: '被动语态', d: 'be + 过去分词，主语是动作的承受者' });
    if (r.copula) pts.push({ t: '系表结构', d: '系动词后接表语，说明主语的身份或性质' });
    var hasPrep = words.some(function (t) { return t.tag === 'prep'; });
    if (hasPrep) pts.push({ t: '介词短语', d: '介词 + 名词，常作定语或状语' });
    if (/to\s+\w+/.test(text)) pts.push({ t: '不定式', d: 'to + 动词原形，可作主语/宾语/定语/状语' });
    if (/\w+ing\b/.test(text)) pts.push({ t: '现在分词/动名词', d: '-ing 形式，作定语、状语或动名词' });
    if (pts.length) {
      h += '<div class="sc-sec"><div class="sc-lab">语法点</div>';
      pts.forEach(function (p) {
        h += '<div class="sc-pt"><b>' + esc(p.t) + '</b>' + esc(p.d) + '</div>';
      });
      h += '</div>';
    }

    if (src) h += '<div class="sc-src">来自：' + esc(src) + '</div>';
    h += '<div class="sc-acts">';
    h += '<button type="button" class="btn ghost sm" data-sc="copy">复制原文</button>';
    h += '<button type="button" class="btn primary sm" data-sc="close">关闭</button>';
    h += '</div>';

    return h;
  }

  /* ---------------- AI 版句子分析 ---------------- */
  var sentAIToken = 0;

  function renderSentCardAI(text, src) {
    var AI = window.CETAI;
    var token = ++sentAIToken;

    var h = '<div class="sc-head" title="按住此处拖动提示框"><span class="card-grip" aria-hidden="true">⠿</span>';
    h += '<div class="sc-title">句子分析 <span class="sc-ai-badge">AI</span></div>';
    h += '<button type="button" class="sc-close" data-sc="close" aria-label="关闭">✕</button>';
    h += '</div>';
    h += '<div class="sc-sec"><div class="sc-lab">原句</div>';
    h += '<div class="sc-sent">' + esc(text) + '</div></div>';
    h += '<div class="sc-sec"><div class="sc-ai-loading"><span class="wc-ai-dot"></span>AI 正在分析句子结构与译文…</div></div>';
    h += '<div class="sc-acts"><button type="button" class="btn ghost sm" data-sc="close">关闭</button></div>';

    el.scard.innerHTML = h + sentNoteBlockHTML(text);
    showFloatingCard(el.scard);
    el.scard.scrollTop = 0;

    AI.analyzeSentence(text).then(function (r) {
      if (token !== sentAIToken) return;
      if (!el.scard || el.scard.hidden) return;
      el.scard.innerHTML = renderSentCardAIBody(text, r, src);bindCardHeaders(el.scard);
      if(el.scard._cetPosition)fitFloatingCard(el.scard,el.scard._cetPosition.x,el.scard._cetPosition.y);
      el.scard.scrollTop = 0;
    }).catch(function (err) {
      if (token !== sentAIToken) return;
      if (!el.scard || el.scard.hidden) return;
      // AI 失败：降级到规则引擎
      var en = sentenceEngine();
      if (!en) {
        el.scard.innerHTML = '<div class="sc-head"><div class="sc-title">句子分析</div>'
          + '<button type="button" class="sc-close" data-sc="close">✕</button></div>'
          + '<div class="sc-sec"><div class="sc-ai-err">AI 分析失败：' + esc(err && err.message ? err.message : '未知错误')
          + '<br>可到「设置」里检查 API Key 或关闭 AI 后使用本地分析。</div></div>';
        bindCardHeaders(el.scard);return;
      }
      var rr;
      try { rr = en.analyze(text); } catch (e) { rr = null; }
      if (!rr) {
        el.scard.innerHTML = '<div class="sc-head"><div class="sc-title">句子分析</div>'
          + '<button type="button" class="sc-close" data-sc="close">✕</button></div>'
          + '<div class="sc-sec"><div class="sc-ai-err">AI 分析失败：' + esc(err && err.message ? err.message : '未知错误') + '</div></div>';
        bindCardHeaders(el.scard);return;
      }
      // 用规则引擎结果兜底，并提示已降级
      el.scard.innerHTML = renderSentCardLocalBody(text, rr, src, 'AI 不可用（' + esc(err && err.message ? err.message : '请求失败') + '），以下是本地规则分析');bindCardHeaders(el.scard);
      if(el.scard._cetPosition)fitFloatingCard(el.scard,el.scard._cetPosition.x,el.scard._cetPosition.y);
      el.scard.scrollTop = 0;
    });
  }

  function renderSentCardAIBody(text, r, src) {
    var h = '<div class="sc-head" title="按住此处拖动提示框"><span class="card-grip" aria-hidden="true">⠿</span>';
    h += '<div class="sc-title">句子分析 <span class="sc-ai-badge">AI</span></div>';
    h += '<button type="button" class="sc-close" data-sc="close" aria-label="关闭">✕</button>';
    h += '</div>';

    h += '<div class="sc-sec"><div class="sc-lab">原句</div>';
    h += '<div class="sc-sent">' + esc(text) + '</div></div>';

    /* 译文 */
    if (r.translation) {
      h += '<div class="sc-sec"><div class="sc-lab">中文翻译</div>';
      h += '<div class="sc-trans">' + esc(r.translation) + '</div></div>';
    }

    /* 主干 */
    h += '<div class="sc-sec"><div class="sc-lab">句子主干</div>';
    h += '<div class="sc-spine">';
    if (r.spine.en || r.spine.zh) {
      if (r.spine.en) h += '<div class="sc-spine-en">' + esc(r.spine.en) + '</div>';
      if (r.spine.zh) h += '<div class="sc-spine-zh">' + esc(r.spine.zh) + '</div>';
    } else {
      h += '<div class="sc-muted">未给出主干</div>';
    }
    if (r.structure) h += '<div class="sc-struct">结构类型：' + esc(r.structure) + '</div>';
    h += '</div></div>';

    /* 成分 */
    if (r.parts && r.parts.length) {
      h += '<div class="sc-sec"><div class="sc-lab">成分拆解</div>';
      h += '<div class="sc-parts">';
      r.parts.forEach(function (p) {
        if (!p.text) return;
        h += '<div class="sc-part">';
        h += '<div class="sc-part-top">';
        h += '<span class="sc-part-role">' + esc(p.role || '成分') + '</span>';
        h += '<span class="sc-part-text">' + esc(p.text) + '</span>';
        h += '</div>';
        if (p.note) h += '<div class="sc-part-note">' + esc(p.note) + '</div>';
        h += '</div>';
      });
      h += '</div></div>';
    }

    /* 从句 */
    if (r.clauses && r.clauses.length) {
      h += '<div class="sc-sec"><div class="sc-lab">从句</div>';
      r.clauses.forEach(function (c) {
        h += '<div class="sc-cl">';
        h += '<b>' + esc(c.type || '从句') + '</b>';
        if (c.text) h += '　<em>' + esc(c.text) + '</em>';
        if (c.role) h += '<div class="sc-cl-d">作用：' + esc(c.role) + '</div>';
        if (c.note) h += '<div class="sc-cl-d">' + esc(c.note) + '</div>';
        h += '</div>';
      });
      h += '</div>';
    }

    /* 语法点 */
    if (r.points && r.points.length) {
      h += '<div class="sc-sec"><div class="sc-lab">语法点</div>';
      r.points.forEach(function (p) {
        h += '<div class="sc-pt"><b>' + esc(p.name) + '</b>' + esc(p.detail) + '</div>';
      });
      h += '</div>';
    }

    /* 易错提示 */
    if (r.trap) {
      h += '<div class="sc-sec"><div class="sc-lab">容易理解错的地方</div>';
      h += '<div class="sc-trap">' + esc(r.trap) + '</div></div>';
    }

    if (src) h += '<div class="sc-src">来自：' + esc(src) + '</div>';
    h += '<div class="sc-acts">';
    h += '<button type="button" class="btn ghost sm" data-sc="copy">复制原文</button>';
    h += '<button type="button" class="btn primary sm" data-sc="close">关闭</button>';
    h += '</div>';
    return h;
  }

  function addVocab(word, extra) {
    var k = vocabKey(word);
    if (!k || !/[a-zA-Z]/.test(k)) { toast('请先输入一个英文单词'); return false; }
    extra = extra || {};
    var cur = vocab.words[k];
    if (cur) {
      cur.seen = (cur.seen || 1) + 1;
      cur.at = cur.at || Date.now();
      if (extra.pos && !cur.pos) cur.pos = extra.pos;
      if (extra.def && !cur.def) cur.def = extra.def;
      if (extra.note) cur.note = extra.note;
      saveVocab();
      toast('「' + word + '」已在生词本里，出现次数 +1');
      return true;
    }
    vocab.words[k] = {
      w: String(word).trim(),
      pos: extra.pos || '',
      def: extra.def || '',
      note: extra.note || '',
      src: extra.src || '',
      examples: extra.examples || [],
      at: Date.now(),
      seen: 1,
      mastered: false
    };
    saveVocab();
    toast('已加入生词本：' + word);
    return true;
  }
  function removeVocab(word) {
    var k = vocabKey(word);
    if (vocab.words[k]) { delete vocab.words[k]; saveVocab(); return true; }
    return false;
  }

  /* ------------------------------ 视图切换 ------------------------------ */

  /* 筛选状态写进 URL：刷新、返回、分享都不丢当前筛选（interactivity-37） */
  function syncFilterURL() {
    try {
      var p = new URLSearchParams(location.search);
      ['lv', 'sess', 'stype', 'spaper', 'wgrp', 'wlv', 'wkw', 'vonly', 'vkw', 'slv', 'syr', 'sses'].forEach(function (k) { p.delete(k); });
      if (ui.view === 'special') {
        if (specialSel.level !== 'ALL') p.set('lv', specialSel.level);
        if (specialSel.session !== 'ALL') p.set('sess', specialSel.session);
        if (specialSel.typeKey !== 'listening') p.set('stype', specialSel.typeKey);
        if (specialSel.paperId !== 'ALL') p.set('spaper', specialSel.paperId);
      } else if (ui.view === 'wrong') {
        if (wrongFilter.group !== 'ALL') p.set('wgrp', wrongFilter.group);
        if (wrongFilter.level !== 'ALL') p.set('wlv', wrongFilter.level);
        if (wrongFilter.kw) p.set('wkw', wrongFilter.kw);
      } else if (ui.view === 'vocab') {
        if (vocabFilter.only !== 'ALL') p.set('vonly', vocabFilter.only);
        if (vocabFilter.kw) p.set('vkw', vocabFilter.kw);
      } else if (ui.view === 'start') {
        if (ui.startLevel !== 'ALL') p.set('slv', ui.startLevel);
        if (ui.startYear !== 'ALL') p.set('syr', String(ui.startYear));
        if (ui.startSession !== 'ALL') p.set('sses', ui.startSession);
      }
      var qs = p.toString();
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
    } catch (e) { /* file:// 等环境忽略 */ }
  }
  function showView(name) {
    // 答题时使用题目顶栏的批注入口。
    document.getElementById('cetInkFab').hidden = name === 'exam' || name === 'result';
    el.start.hidden = name !== 'start';
    el.exam.hidden = name !== 'exam';
    el.result.hidden = name !== 'result';
    if (el.wrong) el.wrong.hidden = name !== 'wrong';
    if (el.vocab) el.vocab.hidden = name !== 'vocab';
    if (el.special) el.special.hidden = name !== 'special';
    if (el.data) el.data.hidden = name !== 'data';
    // 离开结果页才取消回执动画（刚交卷时 finishSession 是先 renderResult 再 showView('result')）
    if (name !== 'result') {
      if (ui.resultRaf) { cancelAnimationFrame(ui.resultRaf); ui.resultRaf = 0; }
      if (ui.resultTimer) { clearTimeout(ui.resultTimer); ui.resultTimer = null; }
    }
    if (name !== 'exam') removeKbdTip(false);
    var current = name;
    if (name === 'exam' || name === 'result') {
      var context = name === 'exam' ? ses : lastResult;
      current = context && (context.specialMode || context.special) ? 'special'
        : (context && context.wrongMode ? 'wrong' : 'start');
    }
    document.querySelectorAll('.study-nav [data-goto]').forEach(function (link) {
      if (link.dataset.goto === current) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
    ui.view = name;
    syncFilterURL();

    // 告诉批注模块：换场景了（批注按场景分开存，画布也要重算）
    try {
      if (window.CETInk && window.CETInk.setScene) window.CETInk.setScene(name);
    } catch (e) { }
  }
  function goStart() {
    lastResult = null;
    el.result.innerHTML = '';
    if (el.wrong) el.wrong.innerHTML = '';
    if (el.vocab) el.vocab.innerHTML = '';
    if (el.special) el.special.innerHTML = '';
    if (el.data) el.data.innerHTML = '';
    closeSheet();
    renderStart();
    showView('start');
  }

  /* ================================================================== *
   * 开始页
   * ================================================================== */
  function statHTML(v, k, s) {
    return '<div class="stat"><div class="v">' + v + '</div><div class="k">' + k + '</div><div class="s">' + s + '</div></div>';
  }

  function startPaperHTML(p) {
    var hl = historyFor(p.id);
    var meta = [p.questions.length + ' 题', p.durationMinutes + ' 分钟'];
    if (hl.practice) meta.push('上次练习 ' + practiceRate(hl.practice) + '%');
    if (hl.mock) meta.push('上次模考 ' + fmtScore(hl.mock.earned) + ' 分');

    var h = '<article class="paper start-paper" data-id="' + esc(p.id) + '">';
    h += '<div class="p-head"><div class="p-main">';
    h += '<h3 class="p-title">' + esc(p.title) + '</h3>';
    h += '<div class="p-meta">' + meta.map(function (item) { return '<span>' + esc(item) + '</span>'; }).join('') + '</div></div>';
    h += '<div class="p-actions">';
    h += '<button type="button" class="btn primary sm" data-act="go" data-id="' + esc(p.id) + '" data-mode="practice">练习</button>';
    h += '<button type="button" class="btn ghost sm" data-act="go" data-id="' + esc(p.id) + '" data-mode="mock">模考</button>';
    h += '<button type="button" class="btn ghost sm" data-act="go" data-id="' + esc(p.id) + '" data-mode="analysis">解析</button>';
    h += '</div></div></article>';
    return h;
  }

  /* ================================================================== *
   * 错题重练页
   * ================================================================== */
  var wrongFilter = { group: 'ALL', level: 'ALL', kw: '' };

  /* ================================================================== *
   * 专项练习页
   *   两级选择：考试场次（全部 / 某年某月）→ 题型
   *   只读题库，抽题临时组卷，绝不动 cet_bank_v1
   * ================================================================== */
  var specialSel = { level: 'ALL', session: 'ALL', typeKey: 'listening', paperId: 'ALL' };

  /** 从题库里统计可用场次（年月），最新在前 */
  function specialSessions(level) {
    var map = {};
    bank.papers.forEach(function (p) {
      if (!p.year || !p.month) return;
      if (level && level !== 'ALL' && (p.level || 'CET4') !== level) return;
      var k = p.year + '-' + (p.month < 10 ? '0' + p.month : p.month);
      if (!map[k]) map[k] = { key: k, year: p.year, month: p.month, papers: 0, cet4: 0, cet6: 0 };
      map[k].papers++;
      if ((p.level || 'CET4') === 'CET6') map[k].cet6++; else map[k].cet4++;
    });
    return Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) { return b.key.localeCompare(a.key); });
  }

  /** 各场次当前级别下的试卷数（用于级别 chips 显示） */
  function levelCounts() {
    var n4 = 0, n6 = 0;
    bank.papers.forEach(function (p) {
      if ((p.level || 'CET4') === 'CET6') n6++; else n4++;
    });
    return { CET4: n4, CET6: n6, ALL: n4 + n6 };
  }

  /**
   * 打开「专项练习」视图。
   * renderSpecial() 依赖完整题库（bank.papers），而首次进入时 bank 是空的
   * （轻量索引给的是 metaBank，不是 bank）。
   * 这里统一处理：bank 就绪 → 直接渲染；否则用 withFullBank 等下载完再渲染，
   * 避免先渲染出「题库还是空的」而之后没人重新渲染。
   */
  function openSpecial() {
    withFullBank(function () {
      renderSpecial();
      showView('special');
    });
  }

  function renderSpecial() {
    if (!el.special) return;
    var papers = bank.papers || [];
    var sessions = specialSessions(specialSel.level);

    // 空题库
    if (!papers.length) {
      var e = '<section class="card"><div class="empty"><b>题库还是空的</b>先去题库管理页导入题库，再回来做专项练习。'
        + '<div style="margin-top:12px"><a class="btn primary" href="index.html">去导入题库</a></div></div></section>';
      el.special.innerHTML = e;
      return;
    }

    // 当前场次若已不存在则回落
    if (specialSel.session !== 'ALL' && !sessions.some(function (s) { return s.key === specialSel.session; })) {
      specialSel.session = 'ALL';
    }

    // 统计各题型在当前场次下有多少题
    var countMap = {};
    SPECIAL_TYPES.forEach(function (st) {
      countMap[st.key] = collectSpecial(specialSel.session, st.key, specialSel.paperId, specialSel.level).length;
    });

    // 当前场次下的试卷列表（第三级：套数）
    var sessionPapers = papers.filter(function (p) {
      if (!p || !p.year || !p.month) return false;
      if (specialSel.level !== 'ALL' && (p.level || 'CET4') !== specialSel.level) return false;
      if (specialSel.session === 'ALL') return true;
      var k = p.year + '-' + (p.month < 10 ? '0' + p.month : p.month);
      return k === specialSel.session;
    }).sort(function (a, b) {
      var la = (a.level === 'CET6') ? 1 : 0, lb = (b.level === 'CET6') ? 1 : 0;
      if (la !== lb) return la - lb;
      return (a.set || 0) - (b.set || 0);
    });

    // 选中的套若不在当前场次里，回落 ALL
    if (specialSel.paperId !== 'ALL' &&
        !sessionPapers.some(function (p) { return p.id === specialSel.paperId; })) {
      specialSel.paperId = 'ALL';
    }

    // 默认题型若没题，自动切到有题的
    if (!countMap[specialSel.typeKey]) {
      var first = SPECIAL_TYPES.filter(function (st) { return countMap[st.key] > 0; })[0];
      if (first) specialSel.typeKey = first.key;
    }

    var cur = specialTypeOf(specialSel.typeKey);
    var curCount = countMap[specialSel.typeKey] || 0;
    var sessLabel = '全部场次';
    if (specialSel.session !== 'ALL') {
      var sm = sessions.filter(function (s) { return s.key === specialSel.session; })[0];
      if (sm) sessLabel = sm.year + ' 年 ' + sm.month + ' 月';
    }

    var h = '<section class="stats start-stats">';
    var lvLabel = specialSel.level === 'CET4' ? '四级' : (specialSel.level === 'CET6' ? '六级' : '题库');
    var lvTotalPre = 0;
    papers.forEach(function (pp) {
      if (specialSel.level === 'ALL' || (pp.level || 'CET4') === specialSel.level) lvTotalPre++;
    });
    h += statHTML(lvTotalPre + '<small>套</small>', lvLabel + '试卷', sessions.length + ' 个考试场次');
    var totalListen = 0, totalRead = 0, totalWrite = 0;
    papers.forEach(function (p) {
      (p.questions || []).forEach(function (q) {
        if (/^listening_/.test(q.type)) totalListen++;
        else if (/^reading_/.test(q.type)) totalRead++;
        else if (q.type === 'writing' || q.type === 'translation') totalWrite++;
      });
    });
    h += statHTML(totalListen + '<small>题</small>', '听力题库', '可专项精练');
    h += statHTML(totalRead + '<small>题</small>', '阅读题库', '选词 / 匹配 / 仔细');
    h += '</section>';

    h += '<section class="card">';
    h += '<div class="card-head"><h2>专项练习</h2><span class="hint">先选级别和场次，再选题型，最后可精确到某一套；不影响题库</span></div>';

    // 第 0 级：四级 / 六级
    var lc = levelCounts();
    h += '<div class="filter-row"><span class="filter-label">级别</span><div class="chips" role="tablist" aria-label="选择级别">';
    [['ALL', '全部', lc.ALL], ['CET4', '四级', lc.CET4], ['CET6', '六级', lc.CET6]].forEach(function (lv) {
      var on = specialSel.level === lv[0];
      var dis = lv[2] === 0;
      h += '<button type="button" class="chip' + (on ? ' on' : '') + (dis ? ' chip-off' : '')
        + '" data-slevel="' + lv[0] + '"' + (dis ? ' disabled' : '') + '>'
        + lv[1] + '<em>' + lv[2] + '</em></button>';
    });
    h += '</div></div>';

    // 第一级：场次
    h += '<div class="filter-row"><span class="filter-label">场次</span><div class="chips" role="tablist" aria-label="按考试场次筛选">';
    var lvTotal = 0;
    papers.forEach(function (pp) {
      if (specialSel.level === 'ALL' || (pp.level || 'CET4') === specialSel.level) lvTotal++;
    });
    h += '<button type="button" class="chip' + (specialSel.session === 'ALL' ? ' on' : '') + '" data-ssess="ALL">全部场次<em>' + lvTotal + '</em></button>';
    sessions.forEach(function (s) {
      h += '<button type="button" class="chip' + (specialSel.session === s.key ? ' on' : '') + '" data-ssess="' + s.key + '">'
        + s.year + ' 年 ' + s.month + ' 月<em>' + s.papers + '</em></button>';
    });
    h += '</div></div>';

    // 第二级：题型
    h += '<div class="filter-row"><span class="filter-label">题型</span><div class="chips chips-wrap" role="tablist" aria-label="选择题型">';
    SPECIAL_TYPES.forEach(function (st) {
      var n = countMap[st.key] || 0;
      var on = specialSel.typeKey === st.key;
      var disabled = n === 0;
      h += '<button type="button" class="chip' + (on ? ' on' : '') + (disabled ? ' chip-off' : '')
        + '" data-stype="' + st.key + '"' + (disabled ? ' disabled' : '') + '>'
        + st.label + '<em>' + n + '</em></button>';
    });
    h += '</div></div>';

    // 第三级：套数（只在选了具体场次时显示）
    if (specialSel.session !== 'ALL' && sessionPapers.length > 1) {
      h += '<div class="filter-row"><span class="filter-label">套数</span><div class="chips" role="tablist" aria-label="选择试卷">';
      h += '<button type="button" class="chip' + (specialSel.paperId === 'ALL' ? ' on' : '')
        + '" data-spaper="ALL">全部<em>' + sessionPapers.length + '</em></button>';
      sessionPapers.forEach(function (pp) {
        // 这一套在该题型下的题数
        var n = collectSpecial(specialSel.session, specialSel.typeKey, pp.id, specialSel.level).length;
        var on = specialSel.paperId === pp.id;
        var dis = n === 0;
        var lv = (pp.level === 'CET6') ? '六级' : '四级';
        h += '<button type="button" class="chip' + (on ? ' on' : '') + (dis ? ' chip-off' : '')
          + '" data-spaper="' + esc(pp.id) + '"' + (dis ? ' disabled' : '') + '>'
          + lv + ' 第 ' + (pp.set || 1) + ' 套<em>' + n + '</em></button>';
      });
      h += '</div></div>';
    }

    // 开始区
    if (curCount > 0) {
      var mins = Math.max(5, Math.round(curCount * (cur && /^listening_/.test(cur.types[0]) ? 0.9 : 1.6)));
      h += '<div class="special-start">';
      h += '<div class="special-info"><b>' + esc(sessLabel) + ' · ' + esc(cur.label) + '</b>　共 ' + curCount + ' 题　建议用时约 ' + mins + ' 分钟</div>';
      h += '<button type="button" class="btn primary" data-act="startSpecial">开始专项练习</button>';
      h += '</div>';
      h += '<div class="special-note">专项练习按练习模式进行：选好答案后点「提交答案」判定并显示解析，答错自动进错题本；本次不写入正式练习记录。</div>';
    } else {
      h += '<div class="empty"><b>这个场次没有「' + esc(cur ? cur.label : '') + '」的题目</b>换个场次或换一种题型试试。</div>';
    }
    h += '</section>';

    // 题型说明
    h += '<section class="card"><div class="card-head"><h2>题型说明</h2></div><div class="special-legend">';
    h += '<div><b>听力</b>　短篇新闻 + 长对话 + 听力篇章，共 25 题；建议先听音频再作答。</div>';
    h += '<div><b>阅读</b>　选词填空（10 题）、段落匹配（10 题）、仔细阅读（10 题）。</div>';
    h += '<div><b>写作 / 翻译</b>　主观题，写完对照参考答案自评档次。</div>';
    h += '</div></section>';

    el.special.innerHTML = h;
    syncFilterURL();
  }

  /* ---------------- 专项练习事件 ---------------- */
  if (el.special) {
    el.special.addEventListener('click', function (e) {
      var sl = e.target.closest ? e.target.closest('[data-slevel]') : null;
      if (sl) {
        if (sl.disabled) return;
        specialSel.level = sl.getAttribute('data-slevel');
        specialSel.session = 'ALL';    // 换级别后场次重置
        specialSel.paperId = 'ALL';
        renderSpecial();
        return;
      }
      var ss = e.target.closest ? e.target.closest('[data-ssess]') : null;
      if (ss) {
        specialSel.session = ss.getAttribute('data-ssess');
        specialSel.paperId = 'ALL';   // 换场次时套数重置
        renderSpecial();
        return;
      }
      var sp2 = e.target.closest ? e.target.closest('[data-spaper]') : null;
      if (sp2) {
        if (sp2.disabled) return;
        specialSel.paperId = sp2.getAttribute('data-spaper');
        renderSpecial();
        return;
      }
      var st = e.target.closest ? e.target.closest('[data-stype]') : null;
      if (st) {
        if (st.disabled) return;
        specialSel.typeKey = st.getAttribute('data-stype');
        renderSpecial();
        return;
      }
      var act = e.target.closest ? e.target.closest('[data-act="startSpecial"]') : null;
      if (act) {
        var items = collectSpecial(specialSel.session, specialSel.typeKey, specialSel.paperId, specialSel.level);
        if (!items.length) { toast('这个组合下没有题目'); return; }
        var td = specialTypeOf(specialSel.typeKey);
        var sLabel = '全部场次';
        if (specialSel.session !== 'ALL') {
          var s2 = specialSessions().filter(function (x) { return x.key === specialSel.session; })[0];
          if (s2) sLabel = s2.year + ' 年 ' + s2.month + ' 月';
        }
        var meta = {
          session: specialSel.session,
          sessionLabel: sLabel,
          typeKey: specialSel.typeKey,
          typeLabel: td ? td.label : '',
          count: items.length
        };
        var vp = buildSpecialPaper(items, {
          label: sLabel + ' · ' + (td ? td.label : '') + '专项'
        });
        if (vp) startSpecialSession(vp, meta);
        return;
      }
    });
  }

  function wrongEntries() {
    var out = [];
    Object.keys(rec.wrong || {}).forEach(function (k) {
      var w = rec.wrong[k];
      var snap = wrongQ[k];
      var q = snap && snap.q ? snap.q : null;
      // 题库里还在的题优先用题库版本（答案可能已修正）
      if (!q) {
        var p = findPaper(w.p);
        if (p) { for (var i = 0; i < p.questions.length; i++) { if (p.questions[i].id === w.q) { q = p.questions[i]; break; } } }
      }
      if (!q) return;
      var info = X.infoOf(q);
      out.push({
        key: k, w: w, q: q, pid: w.p, ptitle: w.title || (snap ? snap.ptitle : ''),
        group: info.group, label: info.label,
        level: (snap && snap.level) || 'CET4',
        passage: snap ? snap.passage : null,
        optionSet: snap ? snap.optionSet : null
      });
    });
    return out.sort(function (a, b) { return (b.w.at || 0) - (a.w.at || 0); });
  }

  function renderWrong() {
    if (!el.wrong) return;
    var all = wrongEntries();
    var filtered = all.filter(function (e) {
      if (wrongFilter.group !== 'ALL' && e.group !== wrongFilter.group) return false;
      if (wrongFilter.level !== 'ALL' && e.level !== wrongFilter.level) return false;
      if (wrongFilter.kw) {
        var hay = (e.q.stem || '') + ' ' + (e.q.options || []).join(' ') + ' ' + (e.ptitle || '') + ' ' + (e.q.answer || '');
        if (hay.toLowerCase().indexOf(wrongFilter.kw.toLowerCase()) < 0) return false;
      }
      return true;
    });

    var byGroup = {};
    all.forEach(function (e) { byGroup[e.group] = (byGroup[e.group] || 0) + 1; });

    var h = '<section class="stats start-stats">';
    h += statHTML(all.length + '<small>题</small>', '错题总数', all.length ? '答对后自动移出' : '暂无错题');
    h += statHTML(all.filter(function (e) { return e.group === '听力'; }).length + '<small>题</small>', '听力错题', '复习重点');
    h += statHTML(all.filter(function (e) { return e.group === '阅读'; }).length + '<small>题</small>', '阅读错题', '复习重点');
    h += '</section>';

    h += '<section class="card">';
    h += '<div class="card-head"><h2>错题重练</h2><span class="hint">答对即从错题本移除，答错保留并累计次数</span></div>';

    if (!all.length) {
      h += '<div class="empty"><b>还没有错题</b>去练习或模考，答错的题会自动收录到这里。</div>';
      h += '<div style="margin-top:12px"><a class="btn primary" href="#" data-act="backStart">去练习</a></div></section>';
      el.wrong.innerHTML = h;
      syncFilterURL();
      return;
    }

    h += '<div class="filters"><div class="chips" role="tablist" aria-label="按题型筛选">';
    [['ALL', '全部 ' + all.length], ['听力', '听力 ' + (byGroup['听力'] || 0)], ['阅读', '阅读 ' + (byGroup['阅读'] || 0)]].forEach(function (it) {
      h += '<button type="button" class="chip' + (wrongFilter.group === it[0] ? ' on' : '') + '" data-wgrp="' + it[0] + '">' + it[1] + '</button>';
    });
    h += '</div><input type="search" id="wrongSearch" class="search" placeholder="搜索题干 / 选项 / 试卷名" value="' + esc(wrongFilter.kw) + '" autocomplete="off"></div>';

    h += '<div class="wrong-actions">';
    h += '<button type="button" class="btn primary" data-act="practiceAll">重练全部（' + filtered.length + ' 题）</button>';
    h += '<button type="button" class="btn ghost" data-act="practiceGroup"' + (wrongFilter.group === 'ALL' ? ' disabled' : '') + '>只练「' + (wrongFilter.group === 'ALL' ? '当前筛选' : wrongFilter.group) + '」</button>';
    h += '<button type="button" class="btn ghost" data-act="clearMastered">清零已掌握</button>';
    h += '<button type="button" class="btn danger-ghost" data-act="clearWrong">清空错题本</button>';
    h += '</div>';
    h += '</section>';

    h += '<section class="card"><div class="card-head"><h2>错题列表</h2><span class="hint">共 ' + filtered.length + ' 题</span></div>';
    if (!filtered.length) {
      h += '<div class="empty">当前筛选下没有错题。</div>';
    } else {
      h += '<div class="wlist">';
      filtered.forEach(function (e, i) {
        var gcls = GROUP_CLASS[e.group] || 'g-read';
        h += '<div class="wrow" data-key="' + esc(e.key) + '">';
        h += '<div class="wrow-main">';
        h += '<div class="wrow-head"><span class="q-no">' + (e.q.number != null ? e.q.number : i + 1) + '</span>'
          + '<span class="tbadge ' + gcls + '">' + esc(e.label) + '</span>'
          + '<span class="wrow-ptitle">' + esc(e.ptitle || '') + '</span>'
          + '<span class="wrow-count">错 ' + (e.w.count || 1) + ' 次</span></div>';
        var stem = e.q.stem || (e.q.type === 'reading_cloze' ? '第 ' + e.q.number + ' 空' : '');
        if (stem) h += '<div class="wrow-stem">' + esc(stem) + '</div>';
        if (e.q.options && e.q.options.length) {
          h += '<div class="wrow-opts">' + e.q.options.map(function (o, j) {
            var L = String.fromCharCode(65 + j);
            var cls = L === e.q.answer ? ' good' : '';
            return '<span class="wopt' + cls + '"><b>' + L + '</b>' + esc(o) + '</span>';
          }).join('') + '</div>';
        }
        if (e.q.answer) h += '<div class="wrow-ans">正确答案 <b>' + esc(e.q.answer) + '</b></div>';
        if (e.q.explanation) h += '<div class="wrow-exp">' + esc(e.q.explanation) + '</div>';
        h += '</div>';
        h += '<div class="wrow-acts">';
        h += '<button type="button" class="btn ghost sm" data-act="practiceOne" data-key="' + esc(e.key) + '">重练</button>';
        h += '<button type="button" class="btn ghost sm danger-text" data-act="dropOne" data-key="' + esc(e.key) + '">移除</button>';
        h += '</div></div>';
      });
      h += '</div>';
    }
    h += '</section>';
    el.wrong.innerHTML = h;
    syncFilterURL();
  }

  /* ================================================================== *
   * 生词本页
   * ================================================================== */
  var vocabFilter = { only: 'ALL', kw: '' };

  /* ================================================================== *
   * 备份恢复页
   * ================================================================== */
  var restorePending = null;   // 已通过校验、等待确认写入的备份
  var restoreMode = 'merge';   // merge | replace

  function fmtSize(n) {
    if (!n) return '0 B';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1048576).toFixed(2) + ' MB';
  }

  /* ---------------- 剪贴板备份辅助 ---------------- */
  function setClipHint(msg) {
    var box = document.getElementById('clipHint');
    if (box) { box.textContent = msg; box.classList.add('show'); }
  }

  function readClipboard(cb) {
    if (navigator.clipboard && navigator.clipboard.readText) {
      navigator.clipboard.readText().then(function (t) { cb(t); }, function () { cb(''); });
    } else {
      cb('');
    }
  }

  /** 解析剪贴板里的备份文本并进入确认流程 */
  function applyClipText(txt) {
    var s = String(txt || '').trim();
    if (!s) { setClipHint('剪贴板里没有内容。'); return; }
    // 兼容可能带上的说明文字：截取第一个 { 到最后一个 }
    var a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a >= 0 && b > a) s = s.slice(a, b + 1);
    var obj = null;
    try { obj = JSON.parse(s); }
    catch (e) { setClipHint('内容不是有效的备份（无法解析）。请确认复制的是「复制备份」得到的内容。'); return; }
    var v = validateBackup(obj);
    if (!v.ok) { setClipHint('备份无法使用：' + v.error); return; }
    restorePending = v;
    restoreMode = 'merge';
    setClipHint('已读取备份：题库 ' + v.info.papers + ' 套、记录 ' + v.info.history + ' 条、错题 '
      + v.info.wrong + ' 题、生词 ' + v.info.vocab + ' 词。');
    renderData();
    toast('已读取剪贴板备份，请在下方确认恢复');
    // 滚到确认区
    setTimeout(function () {
      var p = document.querySelector('#dataView .bk-preview');
      scrollIntoViewSafe(p, 'center');
    }, 120);
  }

  /** 估算「个人数据」备份的体积（不含题库，题库已是共享文件） */
  function estimateBackupSize() {
    var n = 0;
    [K_REC, K_WRONGQ, K_VOCAB, K_ANA].forEach(function (k) {
      var s = readSlot(k);
      n += (s.size || 0);
    });
    return n + 300;   // 加上外壳字段
  }

  /** 生成「轻量备份」：只含个人数据，不含题库（题库从文件加载） */
  function buildLightBackup() {
    var keys = [K_REC, K_WRONGQ, K_VOCAB, K_ANA];
    var data = {};
    keys.forEach(function (key) {
      var s = readSlot(key);
      if (s.raw) data[key] = s.raw;
    });
    return {
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      kind: 'light',
      exportedAt: new Date().toISOString(),
      keys: keys,
      data: data
    };
  }

  function fmtDate(iso) {
    if (!iso) return '';
    try {
      var d = new Date(iso);
      if (isNaN(d.getTime())) return iso;
      return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
        + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    } catch (e) { return iso; }
  }

  function renderData() {
    if (!el.data) return;
    var stats = slotStats();
    var totalSize = stats.reduce(function (a, s) { return a + s.size; }, 0);

    var h = '<section class="stats start-stats">';
    var bankS = stats.filter(function (s) { return s.key === K_BANK; })[0] || { count: 0 };
    var recS = stats.filter(function (s) { return s.key === K_REC; })[0] || { count: 0 };
    var vocS = stats.filter(function (s) { return s.key === K_VOCAB; })[0] || { count: 0 };
    h += statHTML(bankS.count + '<small>套</small>', '题库试卷', bankS.has ? '已保存在本地' : '题库为空');
    h += statHTML(recS.count + '<small>条</small>', '做题记录', '含错题本');
    h += statHTML(vocS.count + '<small>词</small>', '生词本', '可一起备份');
    h += '</section>';

    /* ---------- 导出 ---------- */
    h += '<section class="card">';
    h += '<div class="card-head"><h2>备份到文件</h2><span class="hint">把本地数据打包成一个 .json 文件，换设备或清缓存后用得上</span></div>';
    h += '<div class="bk-list">';
    stats.forEach(function (s) {
      h += '<label class="bk-item"><input type="checkbox" class="bk-ck" value="' + esc(s.key) + '" checked>'
        + '<span class="bk-name">' + esc(s.label) + '</span>'
        + '<span class="bk-meta">' + (s.has ? (s.count + ' ' + s.unit + '　' + fmtSize(s.size)) : '（空）') + '</span></label>';
    });
    h += '</div>';
    h += '<div class="bk-actions">';
    h += '<button type="button" class="btn primary" data-act="exportAll">导出全部备份</button>';
    h += '<button type="button" class="btn ghost" data-act="exportPick">只导出勾选的</button>';
    h += '</div>';
    h += '<div class="bk-note">当前本地数据合计约 <b>' + fmtSize(totalSize) + '</b>。备份文件只包含你勾选的部分。</div>';
    h += '</section>';

    /* ---------- 剪贴板备份（换设备最快的方式） ---------- */
    h += '<section class="card">';
    h += '<div class="card-head"><h2>复制备份（换设备最快）</h2><span class="hint">不用下载文件，直接粘贴到微信 / QQ 发给自己</span></div>';
    h += '<div class="clip-box">';
    h += '<div class="clip-steps">';
    h += '<div class="clip-step"><i>1</i><span>点「复制备份」，内容进了剪贴板</span></div>';
    h += '<div class="clip-step"><i>2</i><span>粘贴到微信「文件传输助手」发给自己</span></div>';
    h += '<div class="clip-step"><i>3</i><span>在新设备打开本页，点「从剪贴板恢复」</span></div>';
    h += '</div>';
    h += '<div class="clip-meta">当前备份约 <b>' + fmtSize(estimateBackupSize()) + '</b>'
      + (estimateBackupSize() > 400000 ? '　<span class="clip-warn">内容较大，复制可能需要几秒</span>' : '')
      + '</div>';
    h += '<div class="bk-actions">';
    h += '<button type="button" class="btn primary" data-act="copyBackup">复制备份</button>';
    h += '<button type="button" class="btn ghost" data-act="pasteBackup">从剪贴板恢复</button>';
    h += '</div>';
    h += '<div class="clip-hint" id="clipHint"></div>';

    // 手动粘贴框（剪贴板 API 受限时的兜底）
    h += '<details class="clip-manual"><summary>剪贴板不可用？点这里手动粘贴</summary>';
    h += '<textarea id="clipText" class="clip-ta" rows="4" placeholder="把复制到的备份内容粘贴到这里，然后点下面的按钮"></textarea>';
    h += '<div class="bk-actions"><button type="button" class="btn ghost sm" data-act="pasteManual">用这段内容恢复</button></div>';
    h += '</details>';
    h += '</div>';
    h += '</section>';

    /* ---------- 恢复 ---------- */
    h += '<section class="card">';
    h += '<div class="card-head"><h2>从文件恢复</h2><span class="hint">选择之前导出的 .json 备份文件</span></div>';
    h += '<div class="bk-drop" id="restoreDrop">';
    h += '<div class="bk-drop-ico" data-icon="folder"></div>';
    h += '<div class="bk-drop-title">点击选择备份文件，或把 .json 拖到这里</div>';
    h += '<div class="bk-drop-sub">只接受本网站导出的备份文件</div>';
    h += '<input type="file" id="restoreFile" accept=".json,application/json" hidden>';
    h += '</div>';

    if (restorePending) {
      var inf = restorePending.info;
      h += '<div class="bk-preview">';
      h += '<div class="bk-preview-title">已读取备份，确认要恢复吗？</div>';
      h += '<ul class="bk-preview-list">';
      h += '<li>导出时间：<b>' + esc(fmtDate(inf.exportedAt)) + '</b></li>';
      h += '<li>题库：<b>' + inf.papers + '</b> 套</li>';
      h += '<li>做题记录：<b>' + inf.history + '</b> 条</li>';
      h += '<li>错题本：<b>' + inf.wrong + '</b> 题（含详情 ' + inf.wrongQ + ' 题）</li>';
      h += '<li>生词本：<b>' + inf.vocab + '</b> 词</li>';
      h += '</ul>';
      h += '<div class="bk-modes">';
      h += '<label class="bk-mode' + (restoreMode === 'merge' ? ' on' : '') + '">'
        + '<input type="radio" name="restoreMode" value="merge"' + (restoreMode === 'merge' ? ' checked' : '') + '>'
        + '<div><b>合并</b><span>保留现有数据，只补充备份里多出来的（推荐）</span></div></label>';
      h += '<label class="bk-mode' + (restoreMode === 'replace' ? ' on' : '') + '">'
        + '<input type="radio" name="restoreMode" value="replace"' + (restoreMode === 'replace' ? ' checked' : '') + '>'
        + '<div><b>覆盖</b><span>用备份完全替换本地数据，现有内容会被清除</span></div></label>';
      h += '</div>';
      h += '<div class="bk-actions">';
      h += '<button type="button" class="btn primary" data-act="confirmRestore">确认恢复</button>';
      h += '<button type="button" class="btn ghost" data-act="cancelRestore">取消</button>';
      h += '</div>';
      if (restoreMode === 'replace') {
        h += '<div class="bk-warn"><span class="ico-inline" data-icon="alert"></span>覆盖会先自动导出一份当前数据的备份，但仍请确认后再操作。</div>';
      }
      h += '</div>';
    }
    h += '</section>';

    /* ---------- 清空 ---------- */
    h += '<section class="card">';
    h += '<div class="card-head"><h2>清空本地数据</h2><span class="hint">仅在你确认已有备份时使用</span></div>';
    h += '<div class="bk-danger">';
    h += '<div>清空后题库、做题记录、错题本、生词本都会从本浏览器删除，无法恢复。</div>';
    h += '<div class="bk-actions"><button type="button" class="btn danger-ghost" data-act="wipeAll">清空全部数据</button></div>';
    h += '</div>';
    h += '</section>';

    el.data.innerHTML = h;
  }

  /* ---------------- 备份页事件 ---------------- */
  if (el.data) {
    // 导入文件
    el.data.addEventListener('change', function (e) {
      if (!e.target || e.target.id !== 'restoreFile') return;
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      if (f.size > 50 * 1024 * 1024) { toast('文件太大（超过 50 MB），可能不是本站备份'); return; }
      var reader = new FileReader();
      reader.onload = function () {
        var obj = null;
        try { obj = JSON.parse(String(reader.result)); }
        catch (err) { toast('不是有效的 JSON 文件'); return; }
        var v = validateBackup(obj);
        if (!v.ok) { toast('备份文件无法使用：' + v.error); return; }
        restorePending = v;
        renderData();
        toast('已读取备份，请确认恢复方式');
      };
      reader.onerror = function () { toast('读取文件失败'); };
      reader.readAsText(f);
    });

    // 拖拽
    el.data.addEventListener('dragover', function (e) {
      var d = e.target.closest ? e.target.closest('#restoreDrop') : null;
      if (!d) return;
      e.preventDefault();
      d.classList.add('over');
    });
    el.data.addEventListener('dragleave', function (e) {
      var d = e.target.closest ? e.target.closest('#restoreDrop') : null;
      if (d) d.classList.remove('over');
    });
    el.data.addEventListener('drop', function (e) {
      var d = e.target.closest ? e.target.closest('#restoreDrop') : null;
      if (!d) return;
      e.preventDefault();
      d.classList.remove('over');
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var obj = null;
        try { obj = JSON.parse(String(reader.result)); } catch (err) { toast('不是有效的 JSON 文件'); return; }
        var v = validateBackup(obj);
        if (!v.ok) { toast('备份文件无法使用：' + v.error); return; }
        restorePending = v;
        renderData();
        toast('已读取备份，请确认恢复方式');
      };
      reader.readAsText(f);
    });

    el.data.addEventListener('change', function (e) {
      if (e.target && e.target.name === 'restoreMode') {
        restoreMode = e.target.value;
        renderData();
      }
    });

    el.data.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-act]') : null;
      var drop = e.target.closest ? e.target.closest('#restoreDrop') : null;
      if (drop && !t) {
        var inp = $('#restoreFile');
        if (inp) inp.click();
        return;
      }
      if (!t) return;
      var act = t.getAttribute('data-act');

      if (act === 'exportAll') {
        var all = buildBackup(null);
        var len = downloadJSON(all, 'cet-free-备份-' + backupStamp() + '.json');
        toast('已导出 ' + fmtSize(len) + ' 的备份文件');
        return;
      }
      if (act === 'exportPick') {
        var picks = [];
        el.data.querySelectorAll('.bk-ck:checked').forEach(function (c) { picks.push(c.value); });
        if (!picks.length) { toast('请至少勾选一项'); return; }
        var part = buildBackup(picks);
        var len2 = downloadJSON(part, 'cet-free-部分备份-' + backupStamp() + '.json');
        toast('已导出 ' + picks.length + ' 项，共 ' + fmtSize(len2));
        return;
      }
      if (act === 'cancelRestore') {
        restorePending = null;
        renderData();
        toast('已取消恢复');
        return;
      }
      if (act === 'copyBackup') {
        var light = buildLightBackup();
        if (!Object.keys(light.data).length) { toast('还没有可备份的记录，先做几道题'); return; }
        var txt = JSON.stringify(light);
        copyText(txt);
        setClipHint('已复制 ' + fmtSize(txt.length) + ' 的备份内容。粘贴到微信发给自己的另一台设备，在那台设备打开本页点「从剪贴板恢复」即可。');
        return;
      }
      if (act === 'pasteBackup') {
        readClipboard(function (txt) {
          if (!txt) {
            setClipHint('读取剪贴板失败。请展开下方「手动粘贴」把内容粘进来。');
            return;
          }
          applyClipText(txt);
        });
        return;
      }
      if (act === 'pasteManual') {
        var ta = $('#clipText');
        var v = ta ? ta.value.trim() : '';
        if (!v) { toast('请先粘贴备份内容'); return; }
        applyClipText(v);
        return;
      }
      if (act === 'confirmRestore') {
        if (!restorePending) { toast('没有待恢复的备份'); return; }
        // 覆盖前先自动备份当前数据
        if (restoreMode === 'replace') {
          downloadJSON(buildBackup(null), 'cet-free-恢复前自动备份-' + backupStamp() + '.json');
        }
        var r = applyRestore(restoreMode, restorePending.valid);
        if (!r.ok) { toast('恢复失败：' + r.error); return; }
        restorePending = null;
        toast('恢复完成，正在刷新…');
        setTimeout(function () { location.reload(); }, 900);
        return;
      }
      if (act === 'wipeAll') {
        if (!window.confirm('确定清空全部本地数据？此操作不可撤销，建议先导出备份。')) return;
        if (!window.confirm('再次确认：题库、记录、错题、生词都会被删除。')) return;
        BACKUP_KEYS.forEach(function (k) {
          try { localStorage.removeItem(k.key); } catch (err) { /* 忽略 */ }
        });
        toast('已清空，正在刷新…');
        setTimeout(function () { location.reload(); }, 700);
        return;
      }
    });
  }

  function renderVocab() {
    if (!el.vocab) return;
    var all = vocabList();
    var mastered = all.filter(function (v) { return v.mastered; }).length;
    var filtered = all.filter(function (v) {
      if (vocabFilter.only === 'NEW' && v.mastered) return false;
      if (vocabFilter.only === 'DONE' && !v.mastered) return false;
      if (vocabFilter.kw) {
        var hay = (v.w + ' ' + (v.def || '') + ' ' + (v.pos || '') + ' ' + (v.note || '')).toLowerCase();
        if (hay.indexOf(vocabFilter.kw.toLowerCase()) < 0) return false;
      }
      return true;
    });

    var h = '<section class="stats start-stats">';
    h += statHTML(all.length + '<small>词</small>', '生词总数', all.length ? '本地保存' : '还没有生词');
    h += statHTML(mastered + '<small>词</small>', '已掌握', all.length ? '完成 ' + Math.round(mastered / all.length * 100) + '%' : '—');
    h += statHTML((all.length - mastered) + '<small>词</small>', '待复习', all.length ? '继续加油' : '—');
    h += '</section>';

    h += '<section class="card">';
    h += '<div class="card-head"><h2>生词本</h2><span class="hint">阅读 / 听力原文里点「+生词」即可加入</span></div>';
    h += '<div class="vocab-add">';
    h += '<input type="text" id="vWord" class="vin" placeholder="单词，如 apple" autocomplete="off">';
    h += '<input type="text" id="vDef" class="vin" placeholder="释义（可选）" autocomplete="off">';
    h += '<button type="button" class="btn primary" data-act="vocabAddManual">加入生词本</button>';
    h += '</div>';
    h += '</section>';

    if (!all.length) {
      h += '<section class="card"><div class="empty"><b>生词本还是空的</b>做题时在听力原文或阅读材料里点词后面的「+生词」，或在上方手动添加。</div></section>';
      el.vocab.innerHTML = h;
      syncFilterURL();
      return;
    }

    h += '<section class="card">';
    h += '<div class="card-head"><h2>我的生词</h2><span class="hint">共 ' + filtered.length + ' 词</span></div>';
    h += '<div class="filters"><div class="chips" role="tablist" aria-label="筛选">';
    [['ALL', '全部'], ['NEW', '待复习'], ['DONE', '已掌握']].forEach(function (it) {
      h += '<button type="button" class="chip' + (vocabFilter.only === it[0] ? ' on' : '') + '" data-vonly="' + it[0] + '">' + it[1] + '</button>';
    });
    h += '</div><input type="search" id="vocabSearch" class="search" placeholder="搜索单词 / 释义" value="' + esc(vocabFilter.kw) + '" autocomplete="off"></div>';
    h += '<div class="vlist">';
    filtered.forEach(function (v) {
      var k = vocabKey(v.w);
      h += '<div class="vrow' + (v.mastered ? ' done' : '') + '" data-w="' + esc(k) + '">';
      h += '<div class="vrow-main"><div class="vrow-word">' + esc(v.w) +
        (v.pos ? '<span class="vpos">' + esc(v.pos) + '</span>' : '') +
        (v.seen > 1 ? '<span class="vseen">查过 ' + v.seen + ' 次</span>' : '') + '</div>';
      h += '<div class="vrow-def">' + (v.def ? esc(v.def) : '<i class="muted">（暂无释义）</i>') + '</div>';
      if (v.src) h += '<div class="vrow-src">来自：' + esc(v.src) + '</div>';
      if (v.note) h += '<div class="vrow-note">' + esc(v.note) + '</div>';
      h += '</div><div class="vrow-acts">';
      h += '<button type="button" class="btn ghost sm' + (v.mastered ? ' on' : '') + '" data-act="vocabToggle" data-w="' + esc(k) + '">' + (v.mastered ? '已掌握' : '标记掌握') + '</button>';
      h += '<button type="button" class="btn ghost sm danger-text" data-act="vocabDrop" data-w="' + esc(k) + '">删除</button>';
      h += '</div></div>';
    });
    h += '</div></section>';
    el.vocab.innerHTML = h;
    syncFilterURL();
  }


  /* ================================================================== *
   * META_ONLY 轻量索引
   *   真题列表用 data/bank-meta.json（约 220KB）渲染，
   *   不用为了看列表下载 17MB 的完整题库。
   *   真正开始做题时再加载完整题库。
   * ================================================================== */
  var metaBank = null;        // { papers:[...] }，只有元信息
  var metaLoading = false;
  var metaFailed = false;
  var metaWaiters = [];
  var fullBankPromise = null; // 完整题库的加载 Promise（复用）

  function metaUrl() {
    return (window.CET_DEPLOY && window.CET_DEPLOY.metaUrl)
      ? window.CET_DEPLOY.metaUrl
      : 'data/bank-meta.json';
  }

  function bankUrlOf() {
    return (window.CET_DEPLOY && window.CET_DEPLOY.bankUrl)
      ? window.CET_DEPLOY.bankUrl
      : 'data/bank.json';
  }

  /** 把 meta 里的试卷转成列表可用的形状 */
  function metaPapers() {
    if (!metaBank || !Array.isArray(metaBank.papers)) return [];
    return metaBank.papers.map(function (p) {
      return {
        id: p.id,
        level: p.level,
        year: p.year,
        month: p.month,
        set: p.set,
        title: p.title,
        durationMinutes: p.durationMinutes,
        analysisSource: p.analysisSource,
        questions: (p.q || []).map(function (x) {
          return { number: x[0], type: x[1], id: x[2] };
        }),
        passages: {},
        optionSets: {},
        __meta: true
      };
    });
  }

  /** 加载轻量索引（幂等，带回调） */
  function loadMeta(cb) {
    if (metaBank) { if (cb) cb(metaBank); return; }
    if (cb) metaWaiters.push(cb);
    if (metaLoading) return;
    metaLoading = true;

    fetch(metaUrl() + '?v=' + Date.now(), { cache: 'force-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        metaFailed = !(j && Array.isArray(j.papers));
        metaBank = (j && Array.isArray(j.papers)) ? j : { papers: [] };
      })
      .catch(function () {
        metaFailed = true;
        metaBank = { papers: [] };
      })
      .then(function () {
        metaLoading = false;
        var ws = metaWaiters.slice();
        metaWaiters = [];
        ws.forEach(function (f) { try { f(metaBank); } catch (e) { } });
      });
  }

  /** 加载完整题库（幂等；已有就不重复下） */

  /* ================================================================== *
   * BankDB —— 用 IndexedDB 持久化完整题库
   *   localStorage 容量不够（17MB），IndexedDB 可以存几百 MB
   *   写入一次，之后每次进入页面直接从本地读，毫秒级
   * ================================================================== */
  var BankDB = (function () {
    var DB_NAME = 'cet_db_v1';
    var STORE = 'bank';
    var KEY = 'papers';
    var dbPromise = null;

    function open() {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise(function (resolve, reject) {
        if (!window.indexedDB) { reject(new Error('no idb')); return; }
        var req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function (e) {
          var db = e.target.result;
          if (!db.objectStoreNames.contains(STORE)) {
            db.createObjectStore(STORE);
          }
        };
        req.onsuccess = function (e) { resolve(e.target.result); };
        req.onerror = function () { reject(req.error); };
        req.onblocked = function () { reject(new Error('blocked')); };
      });
      return dbPromise;
    }

    /** 读：返回 papers 数组或 null */
    function get() {
      return open().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE, 'readonly');
          var st = tx.objectStore(STORE);
          var req = st.get(KEY);
          req.onsuccess = function () {
            var v = req.result;
            resolve(v && Array.isArray(v.papers) && v.papers.length ? v.papers : null);
          };
          req.onerror = function () { resolve(null); };
        });
      }).catch(function () { return null; });
    }

    /** 写：papers 数组 + 元信息 */
    function put(papers, stamp) {
      return open().then(function (db) {
        return new Promise(function (resolve) {
          var tx = db.transaction(STORE, 'readwrite');
          var st = tx.objectStore(STORE);
          st.put({ papers: papers, stamp: stamp || Date.now(), len: papers.length }, KEY);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
          tx.onabort = function () { resolve(false); };
        });
      }).catch(function () { return false; });
    }

    /** 清空 */
    function clear() {
      return open().then(function (db) {
        return new Promise(function (resolve) {
          var tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).delete(KEY);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        });
      }).catch(function () { return false; });
    }

    return { get: get, put: put, clear: clear };
  })();

  function loadFullBank(onProgress) {
    // 1. 内存里已有
    if (bank && bank.papers && bank.papers.length) {
      return Promise.resolve(bank);
    }
    // 2. 正在加载
    if (fullBankPromise) return fullBankPromise;

    fullBankPromise = (async function () {
      // 3. localStorage 已有（导入的题库）
      var local = null;
      try { local = loadBankLocal(); } catch (e) { }
      if (local && local.papers && local.papers.length) {
        bank = local;
        fullBankPromise = null;
        return bank;
      }

      // 4. IndexedDB 已有 → 毫秒级读取，不下载
      if (onProgress) onProgress(0, 0, 0);
      var cached = await BankDB.get();
      if (cached && cached.length) {
        bank = { papers: cached };
        bankSource = 'idb';
        fullBankPromise = null;
        return bank;
      }

      // 5. 都没有 → 下载并写入 IndexedDB
      var papers = await downloadBank(onProgress);
      bank = { papers: papers };
      bankSource = 'idb';
      BankDB.put(papers, Date.now());
      fullBankPromise = null;
      return bank;
    })().catch(function (e) {
      fullBankPromise = null;
      throw e;
    });

    return fullBankPromise;
  }

  /** 下载单份题库文件 */
  function downloadBankOnce(url, onProgress) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', url + '?v=' + Date.now(), true);
      xhr.responseType = 'text';

      if (onProgress && xhr.addEventListener) {
        xhr.addEventListener('progress', function (e) {
          if (e.lengthComputable && e.total) {
            onProgress(Math.round(e.loaded / e.total * 100), e.loaded, e.total);
          }
        });
      }
      xhr.onload = function () {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            var j = JSON.parse(xhr.responseText);
            var papers = Array.isArray(j) ? j : (j && j.papers) || [];
            if (!papers.length) { reject(new Error('题库为空')); return; }
            resolve(papers);
          } catch (e) { reject(e); }
        } else {
          reject(new Error('HTTP ' + xhr.status));
        }
      };
      xhr.onerror = function () { reject(new Error('网络错误')); };
      xhr.send();
    });
  }

  /** 真正下载题库；本地 data/bank.json 不存在（如别人 clone/fork 后）时回退到 R2 公开地址 */
  function downloadBank(onProgress) {
    var url = bankUrlOf();
    var fallback = (window.CET_DEPLOY && window.CET_DEPLOY.bankFallbackUrl) || '';
    if (!fallback || fallback === url) return downloadBankOnce(url, onProgress);
    return downloadBankOnce(url, onProgress).catch(function () {
      if (onProgress) onProgress(0, 0, 0);
      return downloadBankOnce(fallback, onProgress);
    });
  }

  /** 加载中的骨架屏 */
  function skeletonHTML(n) {
    n = n || 6;
    var h = '<section class="card"><div class="card-head"><h2>正在加载题库…</h2>'
      + '<span class="hint" id="loadTip">首次打开需要几秒，之后会快很多</span></div>';
    h += '<div class="sk-list">';
    for (var i = 0; i < n; i++) {
      h += '<div class="sk-row">'
        + '<div class="sk-line sk-title"></div>'
        + '<div class="sk-line sk-sub"></div>'
        + '<div class="sk-btns"><i></i><i></i><i></i></div>'
        + '</div>';
    }
    h += '</div></section>';
    return h;
  }

  /** 完整题库加载中的遮罩 */
  function showBankProgress() {
    var mask = document.getElementById('bankLoadMask');
    if (!mask) {
      mask = document.createElement('div');
      mask.id = 'bankLoadMask';
      mask.className = 'bank-load-mask';
      mask.innerHTML = '<div class="bl-box">'
        + '<div class="bl-spin"></div>'
        + '<div class="bl-t" id="blTitle">正在加载题库…</div>'
        + '<div class="bl-bar"><i id="blBar" style="width:0%"></i></div>'
        + '<div class="bl-sub" id="blSub">首次需要下载约 17MB，请稍候</div>'
        + '</div>';
      document.body.appendChild(mask);
    }
    mask.hidden = false;
    return mask;
  }

  function updateBankProgress(pct, loaded, total) {
    var bar = document.getElementById('blBar');
    var sub = document.getElementById('blSub');
    if (bar) bar.style.width = Math.max(2, pct) + '%';
    if (sub && total) {
      sub.textContent = '已下载 ' + (loaded / 1048576).toFixed(1) + ' / '
        + (total / 1048576).toFixed(1) + ' MB（' + pct + '%）';
    }
  }

  function hideBankProgress() {
    var mask = document.getElementById('bankLoadMask');
    if (mask) mask.hidden = true;
  }

  /** 确保完整题库就绪后再执行动作 */
  function withFullBank(fn) {
    if (bank && bank.papers && bank.papers.length) { fn(); return; }
    showBankProgress();
    loadFullBank(function (pct, l, t) { updateBankProgress(pct, l, t); })
      .then(function () {
        hideBankProgress();
        fn();
      })
      .catch(function (e) {
        hideBankProgress();
        toast('题库加载失败：' + (e && e.message ? e.message : '网络问题') + '，请刷新重试');
      });
  }

  function renderStart() {
    // 先用轻量索引渲染（约 220KB，秒开）
    var mPapers = metaPapers();
    var hasFull = bank && bank.papers && bank.papers.length;
    var papers = sortPapers(hasFull ? bank.papers : mPapers);

    // meta 还没到、完整题库也没有 → 显示骨架屏并触发加载
    if (!hasFull && !metaBank) {
      el.start.innerHTML = '<div role="status" aria-label="正在加载真题">' + skeletonHTML(8) + '</div>';
      loadMeta(renderStart);
      return;
    }

    var h = '<section class="paper-library" aria-labelledby="paperLibraryTitle">';
    h += '<div class="paper-library-head"><h1 class="study-title" id="paperLibraryTitle" tabindex="-1">历年真题</h1>';
    if (papers.length) h += '<span class="paper-library-count">共 ' + papers.length + ' 套</span>';
    h += '</div>';

    if (!papers.length) {
      var message = metaFailed ? '真题加载失败，请重试。' : '题库中暂时没有试卷。';
      el.start.innerHTML = h + '<div class="paper-list-empty"><p role="status">' + message + '</p>'
        + '<button type="button" class="btn ghost" data-act="retry-papers">重试</button></div></section>';
      return;
    }

    /* ---------- 三级筛选：级别 → 年份 → 场次（年月） ---------- */
    // 级别
    var levelPool = papers.filter(function (p) { return ui.startLevel === 'ALL' || p.level === ui.startLevel; });

    // 年份：只列出当前级别下真实存在的年份（倒序）
    var yearSet = {};
    levelPool.forEach(function (p) { if (p.year) yearSet[p.year] = true; });
    var years = Object.keys(yearSet).map(Number).sort(function (a, b) { return b - a; });
    // 当前选中的年份若已不存在则回落
    if (ui.startYear !== 'ALL' && years.indexOf(Number(ui.startYear)) < 0) ui.startYear = 'ALL';

    var yearPool = levelPool.filter(function (p) { return ui.startYear === 'ALL' || Number(p.year) === Number(ui.startYear); });

    // 场次（年月）：以 year+month 为键，倒序
    var sessMap = {};
    yearPool.forEach(function (p) {
      if (!p.year || !p.month) return;
      var k = p.year + '-' + (p.month < 10 ? '0' + p.month : p.month);
      sessMap[k] = { key: k, year: p.year, month: p.month };
    });
    var sessions = Object.keys(sessMap).map(function (k) { return sessMap[k]; })
      .sort(function (a, b) { return b.key.localeCompare(a.key); });
    if (ui.startSession !== 'ALL' && !sessMap[ui.startSession]) ui.startSession = 'ALL';

    var list = yearPool.filter(function (p) {
      if (ui.startSession === 'ALL') return true;
      var k = p.year + '-' + (p.month < 10 ? '0' + p.month : p.month);
      return k === ui.startSession;
    });

    var saved = loadSession();
    var unfinished = saved && findPaper(saved.p);
    if (unfinished) {
      h += '<div class="paper-resume"><span>' + esc(unfinished.title) + '</span><a class="study-link" href="practice.html?paper='
        + encodeURIComponent(saved.p) + '&mode=' + encodeURIComponent(saved.mode) + '">继续答题</a></div>';
    }

    function filter(key, label, values, current) {
      var html = '<label class="paper-filter">' + label + '<select data-paper-filter="' + key + '">';
      values.forEach(function (option) {
        html += '<option value="' + esc(option[0]) + '"' + (String(option[0]) === String(current) ? ' selected' : '')
          + '>' + esc(option[1]) + '</option>';
      });
      return html + '</select></label>';
    }

    var levels = [['ALL', '全部'], ['CET4', '四级'], ['CET6', '六级']];
    var yearOptions = [['ALL', '全部年份']].concat(years.map(function (y) { return [y, y + ' 年']; }));
    var sessionOptions = [['ALL', '全部场次']].concat(sessions.map(function (item) {
      return [item.key, item.year + ' 年 ' + item.month + ' 月'];
    }));

    h += '<div class="paper-filters"><div class="paper-level-filter">';
    h += '<span id="paperLevelLabel">级别</span><div class="paper-levels" role="group" aria-labelledby="paperLevelLabel">';
    levels.forEach(function (level) {
      h += '<button type="button" data-paper-level="' + level[0] + '" aria-pressed="'
        + (level[0] === ui.startLevel) + '">' + level[1] + '</button>';
    });
    h += '</div></div>';
    h += filter('year', '年份', yearOptions, ui.startYear);
    h += filter('session', '场次', sessionOptions, ui.startSession);
    h += '</div>';
    var hasFilters = ui.startLevel !== 'ALL' || ui.startYear !== 'ALL' || ui.startSession !== 'ALL';
    if (hasFilters) {
      h += '<div class="paper-filter-result"><span role="status">找到 ' + list.length + ' 套试卷</span>'
        + '<button type="button" class="btn ghost sm" data-act="reset-filters">清除筛选</button></div>';
    }

    if (!list.length) {
      h += '<div class="paper-list-empty"><p>这个筛选下没有试卷</p></div>';
    } else {
      var groups = new Map();
      list.forEach(function (paper) {
        var heading = paper.year && paper.month ? paper.year + ' 年 ' + paper.month + ' 月' : '未标注场次';
        if (!groups.has(heading)) groups.set(heading, []);
        groups.get(heading).push(paper);
      });
      groups.forEach(function (group, heading) {
        h += '<section class="paper-group"><h2 class="paper-group-title">' + esc(heading) + '</h2>'
          + '<div class="plist">' + group.map(startPaperHTML).join('') + '</div></section>';
      });
    }
    h += '</section>';
    el.start.innerHTML = h;
    syncFilterURL();
  }

  /* ================================================================== *
   * 会话生命周期
   * ================================================================== */
  function startSession(paper, mode, startIdx) {
    if (!MODES[mode]) mode = 'practice';
    stopTimer();
    pauseAudio();
    clearTimeout(ui.saveTimer);
    sessionDirty = false;
    var total = (paper.questions || []).length;
    var idx = Number(startIdx);
    if (!(idx >= 0 && idx < total)) idx = 0;
    resetSheetFilter();
    ses = {
      p: paper.id, mode: mode, idx: idx, answers: {}, bands: {}, revealed: {},
      startedAt: Date.now(),
      deadline: mode === 'mock' ? Date.now() + (Number(paper.durationMinutes) || 125) * 60000 : 0,
      spent: 0, tickAt: Date.now()
    };
    lastResult = null;
    el.result.innerHTML = '';
    closeSheet();
    ui.passageKey = undefined; ui.fold = false; ui.transcriptOpen = false;
    showView('exam');
    renderExam();
    if (mode === 'mock') startTimer();
    if (mode === 'analysis') saveAnaPos(); else { clearAnaPos(); saveSession(); }
  }

  function resumeSession() {
    var paper = currentPaper();
    if (!paper || !Array.isArray(paper.questions) || !paper.questions.length) { discardSession(); return false; }
    if (!(ses.idx >= 0 && ses.idx < paper.questions.length)) ses.idx = 0;
    ses.tickAt = Date.now();
    ui.passageKey = undefined; ui.fold = false; ui.transcriptOpen = false;
    showView('exam');
    renderExam();
    toast('已恢复上次的作答进度');
    if (ses && ses.mode === 'mock') startTimer();
    return true;
  }

  function discardSession() {
    ses = null;
    clearSession();
    stopTimer();
    pauseAudio();
  }

  /* ================================================================== *
   * 数据备份与恢复
   *   导出：题库 + 做题记录 + 错题快照 + 生词本 + 解析进度 → 一个 .json 文件
   *   导入：校验版本与结构后写回，支持「合并」与「覆盖」
   *   只在用户点击时读写，不改变各存储键的日常行为
   * ================================================================== */
  var BACKUP_VERSION = 1;
  var BACKUP_APP = 'cet-free';
  var BACKUP_KEYS = [
    { key: K_BANK,   label: '题库',     unit: '套' },
    { key: K_REC,    label: '做题记录', unit: '条' },
    { key: K_WRONGQ, label: '错题详情', unit: '题' },
    { key: K_VOCAB,  label: '生词本',   unit: '词' },
    { key: K_ANA,    label: '解析进度', unit: '项' }
  ];

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function backupStamp(d) {
    d = d || new Date();
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate())
      + '-' + pad2(d.getHours()) + pad2(d.getMinutes());
  }

  function readSlot(key) {
    var raw = null;
    try { raw = localStorage.getItem(key); } catch (e) { return { raw: null, parsed: null, size: 0 }; }
    if (!raw) return { raw: null, parsed: null, size: 0 };
    var parsed = null;
    try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
    return { raw: raw, parsed: parsed, size: raw.length };
  }

  /** 各存储键的当前规模，用于备份页展示 */
  function slotStats() {
    return BACKUP_KEYS.map(function (k) {
      var s = readSlot(k.key);
      var n = 0;
      if (s.parsed) {
        if (k.key === K_BANK) n = (s.parsed.papers || []).length;
        else if (k.key === K_REC) n = (s.parsed.history || []).length;
        else if (k.key === K_WRONGQ) n = Object.keys(s.parsed || {}).length;
        else if (k.key === K_VOCAB) n = Object.keys((s.parsed && s.parsed.words) || {}).length;
        else n = 1;
      }
      return { key: k.key, label: k.label, unit: k.unit, has: !!s.raw, size: s.size, count: n };
    });
  }

  function buildBackup(keys) {
    var use = (keys && keys.length) ? keys : BACKUP_KEYS.map(function (k) { return k.key; });
    var data = {};
    use.forEach(function (key) {
      var s = readSlot(key);
      if (s.raw) data[key] = s.raw;
    });
    return {
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      keys: use,
      data: data
    };
  }

  function downloadJSON(obj, filename) {
    var text = JSON.stringify(obj, null, 1);
    var blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      try { document.body.removeChild(a); } catch (e) { /* 忽略 */ }
      URL.revokeObjectURL(url);
    }, 1500);
    return text.length;
  }

  /** 校验备份文件，返回 { ok, error, valid, info } */
  function validateBackup(obj) {
    if (!obj || typeof obj !== 'object') return { ok: false, error: '文件内容不是有效的 JSON 对象' };
    if (obj.app !== BACKUP_APP) return { ok: false, error: '这不是本站的备份文件（app 标记不符）' };
    if (!(obj.version >= 1)) return { ok: false, error: '备份文件缺少版本号' };
    if (obj.version > BACKUP_VERSION) return { ok: false, error: '备份来自更新的版本（v' + obj.version + '）' };
    if (!obj.data || typeof obj.data !== 'object') return { ok: false, error: '备份里没有 data 字段' };

    var valid = {}, bad = [];
    Object.keys(obj.data).forEach(function (k) {
      try { valid[k] = JSON.parse(obj.data[k]); } catch (e) { bad.push(k); }
    });
    if (bad.length) return { ok: false, error: '以下数据无法解析：' + bad.join('、') };
    if (!Object.keys(valid).length) return { ok: false, error: '备份里没有任何数据' };

    var info = {
      papers: valid[K_BANK] && valid[K_BANK].papers ? valid[K_BANK].papers.length : 0,
      history: valid[K_REC] && valid[K_REC].history ? valid[K_REC].history.length : 0,
      wrong: valid[K_REC] && valid[K_REC].wrong ? Object.keys(valid[K_REC].wrong).length : 0,
      wrongQ: valid[K_WRONGQ] ? Object.keys(valid[K_WRONGQ]).length : 0,
      vocab: valid[K_VOCAB] && valid[K_VOCAB].words ? Object.keys(valid[K_VOCAB].words).length : 0,
      exportedAt: obj.exportedAt || '',
      keys: Object.keys(valid)
    };
    return { ok: true, valid: valid, info: info };
  }

  function mergeRecords(cur, inc) {
    cur = cur || { v: 1, history: [], wrong: {} };
    inc = inc || {};
    var hist = (cur.history || []).slice();
    var ids = {};
    hist.forEach(function (r) { if (r && r.id) ids[r.id] = true; });
    (inc.history || []).forEach(function (r) {
      if (r && r.id && !ids[r.id]) { hist.push(r); ids[r.id] = true; }
    });
    hist.sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
    if (hist.length > 200) hist = hist.slice(-200);
    var wrong = {};
    var w = cur.wrong || {};
    Object.keys(w).forEach(function (k) { wrong[k] = w[k]; });
    var wi = inc.wrong || {};
    Object.keys(wi).forEach(function (k) {
      if (!wrong[k]) wrong[k] = wi[k];
      else if ((wi[k].at || 0) > (wrong[k].at || 0)) wrong[k] = wi[k];
    });
    return { v: 1, history: hist, wrong: wrong };
  }

  function mergeVocab(cur, inc) {
    var out = { v: 1, words: {} };
    var cw = (cur && cur.words) || {};
    Object.keys(cw).forEach(function (k) { out.words[k] = cw[k]; });
    var iw = (inc && inc.words) || {};
    Object.keys(iw).forEach(function (k) {
      if (!out.words[k]) { out.words[k] = iw[k]; return; }
      var a = out.words[k], b = iw[k];
      if (!a.def && b.def) a.def = b.def;
      if (!a.pos && b.pos) a.pos = b.pos;
      if (!a.note && b.note) a.note = b.note;
      a.seen = Math.max(a.seen || 1, b.seen || 1);
    });
    return out;
  }

  function mergeBank(cur, inc) {
    var list = ((cur && cur.papers) || []).slice();
    var idx = {};
    list.forEach(function (p, i) { if (p && p.id) idx[p.id] = i; });
    ((inc && inc.papers) || []).forEach(function (p) {
      if (!p || !p.id) return;
      if (idx[p.id] != null) list[idx[p.id]] = p;
      else { list.push(p); idx[p.id] = list.length - 1; }
    });
    return { schemaVersion: 1, papers: list };
  }

  function applyRestore(mode, validated) {
    var wrote = [];
    try {
      if (mode === 'replace') {
        Object.keys(validated).forEach(function (k) {
          localStorage.setItem(k, JSON.stringify(validated[k]));
          wrote.push(k);
        });
        return { ok: true, wrote: wrote };
      }
      if (validated[K_BANK]) {
        localStorage.setItem(K_BANK, JSON.stringify(mergeBank(loadBank(), validated[K_BANK])));
        wrote.push(K_BANK);
      }
      if (validated[K_REC]) {
        localStorage.setItem(K_REC, JSON.stringify(mergeRecords(loadRecords(), validated[K_REC])));
        wrote.push(K_REC);
      }
      if (validated[K_WRONGQ]) {
        var curQ = loadWrongQ();
        Object.keys(validated[K_WRONGQ]).forEach(function (k) {
          if (!curQ[k]) curQ[k] = validated[K_WRONGQ][k];
        });
        localStorage.setItem(K_WRONGQ, JSON.stringify(curQ));
        wrote.push(K_WRONGQ);
      }
      if (validated[K_VOCAB]) {
        localStorage.setItem(K_VOCAB, JSON.stringify(mergeVocab(loadVocab(), validated[K_VOCAB])));
        wrote.push(K_VOCAB);
      }
      if (validated[K_ANA]) {
        localStorage.setItem(K_ANA, JSON.stringify(validated[K_ANA]));
        wrote.push(K_ANA);
      }
      return { ok: true, wrote: wrote };
    } catch (e) {
      return { ok: false, error: '写入失败：' + (e && e.message ? e.message : '可能是存储空间不足'), wrote: wrote };
    }
  }

  /* ================================================================== *
   * 错题重练：把错题快照临时组装成一套「虚拟试卷」直接进练习模式。
   *   - 不写题库、不污染 localStorage 里的 cet_bank_v1
   *   - 答对即从错题本移除；答错保留并累计错误次数
   *   - 重练不计入 cet_records_v1 的 history，避免污染正确率趋势
   * ================================================================== */
  /* ================================================================== *
   * 专项练习：按「考试场次 + 题型」从题库里抽取题目，临时组成一份练习卷。
   *
   * 重要：整个过程对 cet_bank_v1 只读不写——
   *   - 不改题库、不删题、不改题目标志
   *   - 不写入 cet_records_v1.history（不污染成绩趋势）
   *   - 不写入 cet_session_v1（不顶掉正式练习的断点）
   * 因此之后继续导入/覆盖题库，完全不受影响。
   * ================================================================== */
  var SPECIAL_PAPER_ID = '__special__';
  var specialPaper = null;        // 当前专项练习用的虚拟试卷
  var specialMeta = null;         // { label, typeKey, session, count }

  // 专项练习可选题型（key 对应题库里的 question.type）
  var SPECIAL_TYPES = [
    { key: 'listening',   label: '听力',       types: ['listening_news', 'listening_conversation', 'listening_passage', 'listening_lecture'], group: '听力' },
    { key: 'listening_news',         label: '短篇新闻',   types: ['listening_news'],         group: '听力' },
    { key: 'listening_conversation', label: '长对话',     types: ['listening_conversation'], group: '听力' },
    { key: 'listening_passage',      label: '听力篇章',   types: ['listening_passage', 'listening_lecture'], group: '听力' },
    { key: 'reading',     label: '阅读',       types: ['reading_cloze', 'reading_matching', 'reading_careful'], group: '阅读' },
    { key: 'reading_cloze',    label: '选词填空', types: ['reading_cloze'],    group: '阅读' },
    { key: 'reading_matching', label: '段落匹配', types: ['reading_matching'], group: '阅读' },
    { key: 'reading_careful',  label: '仔细阅读', types: ['reading_careful'],  group: '阅读' },
    { key: 'writing',     label: '写作',       types: ['writing'],     group: '写作' },
    { key: 'translation', label: '翻译',       types: ['translation'], group: '翻译' }
  ];

  function specialTypeOf(key) {
    for (var i = 0; i < SPECIAL_TYPES.length; i++) { if (SPECIAL_TYPES[i].key === key) return SPECIAL_TYPES[i]; }
    return null;
  }

  /** 收集某个场次（或全部）下指定题型的题目，连同所需材料 */
  function collectSpecial(sessionKey, typeKey, paperId, level) {
    var st = specialTypeOf(typeKey);
    if (!st) return [];
    var out = [];
    bank.papers.forEach(function (p) {
      if (!p || !Array.isArray(p.questions)) return;
      // 级别过滤
      if (level && level !== 'ALL' && (p.level || 'CET4') !== level) return;
      if (sessionKey !== 'ALL') {
        var k = p.year + '-' + (p.month < 10 ? '0' + p.month : p.month);
        if (k !== sessionKey) return;
      }
      // 第三级：限定某一套
      if (paperId && paperId !== 'ALL' && p.id !== paperId) return;
      p.questions.forEach(function (q) {
        if (st.types.indexOf(q.type) < 0) return;
        out.push({
          paper: p, q: q,
          passage: (q.passageId && p.passages) ? p.passages[q.passageId] : null,
          optionSet: (q.optionSet && p.optionSets) ? p.optionSets[q.optionSet] : null
        });
      });
    });
    return out;
  }

  /** 把抽到的题组装成一份只读的临时试卷 */
  function buildSpecialPaper(items, meta) {
    if (!items.length) return null;
    var qs = [], passages = {}, optionSets = {};
    items.forEach(function (it, i) {
      var q = clone(it.q);
      var tag = it.paper.id;
      q.id = tag + '#' + (it.q.id || ('s' + i));
      if (it.passage) {
        var npid = tag + '#pg';
        passages[npid] = clone(it.passage);
        q.passageId = npid;
      }
      if (it.optionSet) {
        var nset = tag + '#set';
        optionSets[nset] = clone(it.optionSet);
        q.optionSet = nset;
      }
      qs.push(q);
    });
    return {
      id: SPECIAL_PAPER_ID,
      title: meta.label,
      level: (items[0] && items[0].paper.level) || 'CET4',
      year: (items[0] && items[0].paper.year) || new Date().getFullYear(),
      month: (items[0] && items[0].paper.month) || 6,
      set: 1,
      durationMinutes: 0,
      questions: qs,
      passages: passages,
      optionSets: optionSets,
      __special: true
    };
  }

  function startSpecialSession(paper, meta) {
    stopTimer(); pauseAudio();
    clearTimeout(ui.saveTimer);
    sessionDirty = false;
    specialPaper = paper;
    specialMeta = meta;
    wrongPaper = null;
    resetSheetFilter();
    ses = {
      p: paper.id, mode: 'practice', idx: 0, answers: {}, bands: {}, revealed: {},
      startedAt: Date.now(), deadline: 0, spent: 0, tickAt: Date.now(),
      specialMode: true, specialMeta: meta
    };
    lastResult = null;
    el.result.innerHTML = '';
    closeSheet();
    ui.passageKey = undefined; ui.fold = false; ui.transcriptOpen = false;
    showView('exam');
    renderExam();
  }

  var WRONG_PAPER_ID = '__wrong__';
  var wrongSessionMeta = null;   // { paper, items }

  function buildWrongPaper(entries, level) {
    var qs = [], passages = {}, optionSets = {};
    entries.forEach(function (e) {
      if (!e || !e.q) return;
      var q = clone(e.q);
      q.id = e.pid + '#' + (e.q.id || q.number || Math.random().toString(36).slice(2));
      if (e.passage) {
        var npid = e.pid + '#p';
        passages[npid] = clone(e.passage);
        q.passageId = npid;
      }
      if (e.optionSet) {
        var nset = e.pid + '#set';
        optionSets[nset] = clone(e.optionSet);
        q.optionSet = nset;
      }
      qs.push(q);
    });
    if (!qs.length) return null;
    return {
      id: WRONG_PAPER_ID,
      title: '错题重练 · ' + qs.length + ' 题',
      level: level || 'CET4',
      year: new Date().getFullYear(),
      month: new Date().getMonth() + 1,
      set: 1,
      durationMinutes: 0,
      questions: qs,
      passages: passages,
      optionSets: optionSets,
      __wrong: true
    };
  }

  function startWrongSession(paper) {
    stopTimer(); pauseAudio();
    clearTimeout(ui.saveTimer);
    sessionDirty = false;
    wrongPaper = paper;
    resetSheetFilter();
    ses = {
      p: paper.id, mode: 'practice', idx: 0, answers: {}, bands: {}, revealed: {},
      startedAt: Date.now(), deadline: 0, spent: 0, tickAt: Date.now(), wrongMode: true
    };
    lastResult = null;
    el.result.innerHTML = '';
    closeSheet();
    ui.passageKey = undefined; ui.fold = false; ui.transcriptOpen = false;
    showView('exam');
    renderExam();
  }
  /** 退出解析模式：不作答，无需确认；只清掉解析位置，不动可能存在的练习会话 */
  function exitAnalysis() {
    ses = null;
    clearAnaPos();
    stopTimer();
    pauseAudio();
    goStart();
  }

  function askExit() {
    if (!ses) { goStart(); return; }
    if (ses.mode === 'analysis') { exitAnalysis(); return; }
    var msg = '退出将放弃本次' + (ses.mode === 'mock' ? '模拟考试' : '练习') + '，已作答内容不会保留，确定退出吗？';
    if (!window.confirm(msg)) return;
    var wasWrong = !!ses.wrongMode;
    var wasSpecial = !!ses.specialMode;
    if (wasWrong || wasSpecial) { ses = null; stopTimer(); pauseAudio(); }
    else discardSession();
    if (wasWrong) { wrongPaper = null; renderWrong(); showView('wrong'); return; }
    if (wasSpecial) { specialPaper = null; openSpecial(); return; }
    goStart();
  }

  /* ------------------------------ 计时 ------------------------------ */
  function startTimer() {
    stopTimer();
    if (!ses || ses.mode !== 'mock') return;
    tick();
    if (ses && ses.mode === 'mock') ui.timerId = setInterval(tick, 250);
  }
  function stopTimer() {
    if (ui.timerId) { clearInterval(ui.timerId); ui.timerId = null; }
  }
  function tick() {
    if (!ses || ses.mode !== 'mock' || !currentPaper()) { stopTimer(); return; }
    var left = Math.max(0, Math.ceil((ses.deadline - Date.now()) / 1000));
    var tm = $('#timer');
    if (tm) { tm.textContent = X.fmtTime(left); tm.classList.toggle('low', left <= 300); }
    if (left <= 0) { stopTimer(); finishSession(true); }
  }

  /* ================================================================== *
   * 作答界面渲染
   * ================================================================== */
  function renderExam() {
    // 告诉批注模块：换场景了（每套卷每道题各自独立批注）
    try {
      if (window.CETInk && window.CETInk.setScene) {
        window.CETInk.setScene('exam', ses ? (ses.p + ':' + ses.idx) : '');
      }
    } catch (e) { }

    // 同屏作答：先切换容器，再渲染
    try {
      var switched = syncSplitTargets();
      if (switched) {
        // 切到另一套容器：把两边都清空，防止旧内容残留
        ui.passageKey = null;
        var pbA = document.getElementById('passageBox');
        var qbA = document.getElementById('qBox');
        var pbB = document.getElementById('passageBoxSingle');
        var qbB = document.getElementById('qBoxSingle');
        [pbA, qbA, pbB, qbB].forEach(function (n) {
          if (n && n !== el.passage && n !== el.qbox) n.innerHTML = '';
        });
      }
    } catch (e) { }
    // 渲染完成后刷新标记：材料是异步拼的，多试几次直到出现词元素
    // 刷新右侧面板（只在已打开时更新内容）
    setTimeout(function () {
      try { bindSidePanel(); if (sideState.open) renderSidePanel(); } catch (e) { }
      try {
        var _p = currentPaper();
        if (_p && ses) applyHint(_p.questions[ses.idx]);
      } catch (e) { }
    }, 100);
    (function markTick(n) {
      setTimeout(function () {
        try {
          var hasWords = document.querySelectorAll('#passageBox .learnable .w').length > 0;
          if (hasWords) { refreshMarks(); return; }
          if (n < 8) markTick(n + 1);
          else refreshMarks();
        } catch (e) { }
      }, n === 0 ? 60 : 220);
    })(0);

    var paper = currentPaper();
    if (!paper) return;
    renderBar(paper);
    renderStage(paper);
    el.nav.innerHTML = navHTML(paper);
    closeSheet();
    maybeShowKbdTip();
  }

  function renderBar(paper) {
    var n = paper.questions.length;
    var analysis = ses.mode === 'analysis';
    var wrongMode = !!ses.wrongMode;
    var specialMode = !!ses.specialMode;
    var pct = Math.round((ses.idx + 1) / n * 100);
    var left = ses.mode === 'mock' ? Math.max(0, (ses.deadline - Date.now()) / 1000) : 0;
    var h = '<div class="ex-bar">';
    h += '<button type="button" class="btn ghost sm" data-act="exit">退出</button>';
    var tagLabel = wrongMode ? '错题重练' : (specialMode ? '专项练习' : MODE_LABEL[ses.mode]);
    var tagCls = wrongMode ? 'wrong' : (specialMode ? 'special' : ses.mode);
    h += '<div class="ex-title"><h1 class="ex-ptitle">' + esc(paper.title) + '</h1><span class="mode-tag ' + tagCls + '">' + tagLabel + '</span></div>';
    h += '<div class="ex-right">';
    if (ses.mode === 'mock') h += '<span class="ex-timer' + (left <= 300 ? ' low' : '') + '" id="timer" role="timer" aria-label="剩余时间">' + X.fmtTime(left) + '</span>';
    h += '<span class="ex-count">第 ' + (ses.idx + 1) + ' / ' + n + ' 题</span>';
    h += '<button type="button" class="btn ghost sm" data-act="ink" aria-pressed="false">批注</button>';
    h += '<button type="button" class="btn ghost sm" data-act="side">' + (ses.mode === 'mock' ? '本篇资料' : '本篇解析') + '</button>';
    h += '<button type="button" class="btn ghost sm" data-act="sheet">' + (analysis ? '题目导航' : '答题卡') + '</button>';
    h += '</div></div>';
    h += '<div class="ex-prog" aria-hidden="true"><i style="width:' + pct + '%"></i></div>';
    if (analysis) h += '<div class="ana-note">解析模式：不用作答，直接看答案与解析；不判分、不写入做题记录，也不影响错题本。</div>';
    if (wrongMode) h += '<div class="ana-note wrong-note">错题重练：提交判定后答对即从错题本移除，答错会保留并累计错误次数；本次不计入做题记录。</div>';
    if (specialMode) h += '<div class="ana-note special-note">专项练习：提交后判定，答错自动进错题本；本次不写入正式练习记录，题库数据不受影响。</div>';
    el.bar.innerHTML = h;
  }

  function navHTML(paper) {
    var n = paper.questions.length;
    var last = ses.idx === n - 1;
    var h = '<button type="button" class="btn ghost" data-act="prev"' + (ses.idx === 0 ? ' aria-disabled="true"' : '') + '><kbd class="keycap" aria-hidden="true">←</kbd>上一题</button>'
    h += '<div class="qnav-mid">第 ' + (ses.idx + 1) + ' / ' + n + ' 题</div>'
    if (last) {
      if (ses.mode === 'analysis') h += '<button type="button" class="btn primary" data-act="backStart">返回列表</button>';
      else h += '<button type="button" class="btn primary" data-act="finish">' + (ses.mode === 'mock' ? '交卷' : (ses.wrongMode ? '完成重练' : (ses.specialMode ? '完成专项' : '完成练习'))) + '</button>';
    } else {
      h += '<button type="button" class="btn primary" data-act="next"><kbd class="keycap" aria-hidden="true">→</kbd>下一题</button>';
    }
    return h;
  }

  function renderStage(paper) {
    var q = paper.questions[ses.idx];
    var pid = (q.passageId && paper.passages && paper.passages[q.passageId]) ? q.passageId : null;
    var box = el.passage;

    if (pid !== ui.passageKey) {
      pauseAudio();
      ui.passageKey = pid || null;
      ui.fold = false;
      ui.transcriptOpen = ses.mode === 'analysis';   // 解析模式默认展开听力原文
      if (pid) {
        box.hidden = false;
        box.innerHTML = passageBoxHTML(paper, q, paper.passages[pid]);
        bindPassage(box, q, paper.passages[pid]);
      } else {
        box.hidden = true;
        box.innerHTML = '';
      }
    } else if (pid) {
      syncPassage(paper, q);
    }
    el.qbox.innerHTML = questionBoxHTML(paper, q);
  }

  /** 只重绘题目区，保住听力播放器不被重建 */
  function renderQuestionOnly() {
    var paper = currentPaper();
    if (!paper) return;
    // 切题了 → 批注也跟着换
    try {
      if (window.CETInk && window.CETInk.setScene) {
        window.CETInk.setScene('exam', ses ? (ses.p + ':' + ses.idx) : '');
      }
    } catch (e) { }
    var q = paper.questions[ses.idx];
    syncPassage(paper, q);
    el.qbox.innerHTML = questionBoxHTML(paper, q);
    el.nav.innerHTML = navHTML(paper);
  }

  function syncPassage(paper, q) {
    if (q.type !== 'reading_cloze' || !q.passageId) return;
    var pg = paper.passages[q.passageId];
    var tx = $('#pgxText');
    if (pg && tx) tx.innerHTML = clozeHTML(pg.text, q.number, clozeStateFn(paper));
  }

  /* ------------------------------ 材料区 ------------------------------ */
  function clozeStateFn(paper) {
    var byNum = {};
    paper.questions.forEach(function (q) {
      if (q.type === 'reading_cloze' && q.number != null) byNum[String(q.number)] = q;
    });
    return function (n) {
      var q = byNum[String(n)];
      if (!q) return {};
      if (ses.mode === 'analysis') return { label: n + '·' + (q.answer || '—'), cls: 'ok' };
      var a = ses.answers[q.id];
      if (a && a.picked) {
        var st = { label: n + '·' + a.picked };
        if (ses.mode === 'practice' && ses.revealed[q.id]) st.cls = (a.picked === q.answer ? 'ok' : 'bad');
        return st;
      }
      return {};
    };
  }

  function clozeHTML(text, curN, stateOf) {
    if (!text) return '';
    // 先把 [26] 这类空格占位替换成不易被拆分的标记，再过词化，最后还原
    var marks = [];
    var tmp = text.replace(/\[(\d{1,3})\]/g, function (m0, n) {
      marks.push(n);
      return '\u0001' + (marks.length - 1) + '\u0002';
    });
    var html = wordHTML(tmp);
    return html.replace(/\u0001(\d+)\u0002/g, function (m0, i) {
      var n = marks[Number(i)];
      var st = stateOf ? stateOf(n) : {};
      var cls = 'clz' + (String(n) === String(curN) ? ' cur' : '') + (st.cls ? ' ' + st.cls : '');
      var label = st.label != null ? st.label : n;
      return '<span class="' + cls + '" data-clz="' + n + '">' + label + '</span>';
    });
  }

  /* 把英文正文包成可点单词；中文、标点、空格原样保留 */

  /* ================================================================== *
   * 原文分段
   *   题库里部分材料的 text 没有换行，整段连成一片。
   *   这里统一处理：拿不到换行就按句子边界自动分段。
   * ================================================================== */

  /** 把一段文本切成句子（保留句末标点） */
  function splitSentences(text) {
    var t = String(text || '');
    if (!t) return [];
    var out = [];
    var buf = '';
    for (var i = 0; i < t.length; i++) {
      var ch = t[i];
      buf += ch;
      if (ch === '.' || ch === '?' || ch === '!') {
        // 后面紧跟引号/括号也带上
        while (i + 1 < t.length && /["')\]]/.test(t[i + 1])) {
          buf += t[i + 1];
          i++;
        }
        // 判断是否真的句子结束：下一个可见字符前有空格
        var nx = i + 1;
        while (nx < t.length && /\s/.test(t[nx])) nx++;
        var prevCh = buf.length >= 2 ? buf[buf.length - 2] : '';
        // 排除 Mr. / Dr. / e.g. / i.e. / U.S. 这类缩写
        var abbr = /\b(Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr|vs|etc|e\.g|i\.e|U\.S|a\.m|p\.m)\.$/i.test(buf.trim());
        if (!abbr && nx < t.length) {
          out.push(buf.trim());
          buf = '';
        }
      }
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
  }

  /** 自动分段：按句子聚合成段落 */
  function autoParagraph(text) {
    var raw = String(text || '');
    if (!raw.trim()) return [];

    // 1. 本身有换行 → 直接按换行切
    if (/\n/.test(raw)) {
      return raw.split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
    }

    // 2. 无换行 → 按句子聚合
    var sents = splitSentences(raw);
    if (sents.length <= 3) return [raw.trim()];

    var paras = [];
    var cur = [];
    var i = 0;
    while (i < sents.length) {
      cur.push(sents[i]);
      i++;
      // 每段 3-4 句；以问号结尾的句子后面更容易断段
      var n = cur.length;
      var last = cur[cur.length - 1] || '';
      var isQ = /\?["')\]]?$/.test(last);
      var enough = (n >= 4) || (n >= 3 && isQ) || (n >= 2 && isQ && cur.join(' ').length > 220);
      // 剩下不足 2 句就一起收尾
      if (enough && (sents.length - i) >= 2) {
        paras.push(cur.join(' '));
        cur = [];
      }
    }
    if (cur.length) paras.push(cur.join(' '));
    return paras;
  }

  /** 只返回段落体（供已有的 .learnable 容器内嵌） */
  function paragraphBodyHTML(text) {
    var paras = autoParagraph(text);
    if (!paras.length) return '';
    if (paras.length === 1) return wordHTML(paras[0]);
    var h = '<div class="para-mode">';
    paras.forEach(function (pt, i) {
      var m = pt.match(/^([A-Z])[\)\.]\s*/);
      var tag = m ? m[1] : ('P' + (i + 1));
      var body = m ? pt.slice(m[0].length) : pt;
      h += '<div class="para-row" data-p="' + esc(tag) + '">'
        + '<span class="para-tag">' + esc(tag) + '</span>'
        + '<div class="para-body">' + wordHTML(body) + '</div>'
        + '</div>';
    });
    h += '</div>';
    return h;
  }

  /** 生成带段落标记的 HTML */
  function paragraphHTML(text, opts) {
    opts = opts || {};
    var paras = autoParagraph(text);
    if (!paras.length) return '';

    // 只有一个段落时不加 P 标记（避免小题大做）
    if (paras.length === 1) {
      return '<div class="tx learnable" tabindex="0" data-src="' + esc(opts.src || '') + '">' + wordHTML(paras[0]) + '</div>';
    }

    var h = '<div class="tx learnable para-mode" tabindex="0" data-src="' + esc(opts.src || '') + '">';
    paras.forEach(function (pt, i) {
      var tag = /^[A-Z][\)\.]/.test(pt) ? pt.slice(0, 1) : ('P' + (i + 1));
      var body = /^[A-Z][\)\.]/.test(pt) ? pt.slice(2).trim() : pt;
      h += '<div class="para-row" data-p="' + esc(tag) + '">'
        + '<span class="para-tag">' + esc(tag) + '</span>'
        + '<div class="para-body">' + wordHTML(body) + '</div>'
        + '</div>';
    });
    h += '</div>';
    return h;
  }

  function wordHTML(text) {
    if (!text) return '';
    return esc(text).replace(/\b([A-Za-z]+(?:['\u2019][A-Za-z]+)?)\b/g, function (m) {
      // 单个字母（a / I）不生成可点词，但仍用 span 包住，
      // 保证选区可以连续经过它们，不会出现起点被跳过的情况
      if (m.length < 2) {
        return '<span class="w w-mini">' + m + '</span>';
      }
      var inList = !!vocab.words[vocabKey(m)];
      return '<span class="w' + (inList ? ' in' : '') + '" data-word="' + m + '">' + m + '</span>';
    });
  }

  function passageBoxHTML(paper, q, pg) {
    var info = X.infoOf(q);

    if (info.group === '听力') {
      var h = '<div class="pgx listen" id="pgx"><div class="pgx-head"><span class="pg-tag">听力材料</span>';
      if (pg.title) h += '<span class="pgx-title">' + esc(pg.title) + '</span>';
      h += '</div>';
      if (pg.audio) {
        h += '<div class="ap" id="ap">'
          + '<button type="button" class="ap-btn" data-role="play" aria-label="播放">播放</button>'
          + '<div class="ap-mid"><input type="range" class="ap-seek" min="0" max="1000" value="0" step="1" aria-label="播放进度">'
          + '<div class="ap-times"><span data-role="cur">00:00</span><span class="ap-sep">/</span><span data-role="dur">00:00</span></div></div>'
          + '<button type="button" class="ap-btn txt" data-role="rate" aria-label="播放速度">' + rateLabel(ui.rate) + '</button>'
          + '<button type="button" class="ap-btn txt" data-role="sentloop" aria-label="单句循环" aria-pressed="false" title="只循环当前这一句">句循环</button>'
          + '<button type="button" class="ap-btn txt" data-role="segloop" aria-label="段落循环" aria-pressed="false" title="只循环当前段">段循环</button>'
          + '<button type="button" class="ap-btn txt" data-role="loop" aria-label="单曲循环" aria-pressed="false">循环</button>'
          + '</div>'
          + '<div class="ap-segs" id="apSegs" hidden></div>';
      } else {
        var hasTx = !!pg.transcript;
        var missTip = ses.mode === 'analysis'
          ? (hasTx ? '可直接查看下方原文。' : '题库也没有提供听力原文，只能对照选项与答案学习。')
          : (hasTx ? '可以先查看原文再作答。' : '题库也没有提供听力原文，建议先按选项作答，交卷后再对照答案。');
        h += '<div class="ap-missing">这段材料没有配置音频（passage.audio 为空）。' + missTip + '</div>';
      }
      // 原文：练习模式按需展开；解析模式默认展开；模考交卷后在逐题回顾里看
      if (pg.transcript && ses.mode === 'analysis') {
        var tOpen = !!ui.transcriptOpen;
        h += '<div class="transcript-bar"><button type="button" class="btn ghost sm" data-act="transcript" aria-pressed="' + (tOpen ? 'true' : 'false') + '">' + (tOpen ? '隐藏原文' : '显示原文') + '</button>'
          + '<button type="button" class="btn ghost sm" data-act="mask" aria-pressed="false" title="把原文遮住，点句子才显示">蒙版</button>'
          + '<span class="t-hint">解析模式已展开听力原文，可对照音频查看；点任意单词可加入生词本</span></div>';
        h += '<div class="transcript" id="transcript"' + (tOpen ? '' : ' hidden') + '><div class="tx learnable" tabindex="0" data-src="' + esc(pg.title || '听力原文') + '">' + wordHTML(pg.transcript) + '</div></div>';
      } else if (pg.transcript && ses.mode === 'practice') {
        h += '<div class="transcript-bar"><button type="button" class="btn ghost sm" data-act="transcript" aria-pressed="false">显示原文</button>'
          + '<button type="button" class="btn ghost sm" data-act="mask" aria-pressed="false" title="把原文遮住，点句子才显示">蒙版</button>'
          + '<span class="t-hint">练习时允许对照原文，建议先听一遍；点单词可加入生词本</span></div>';
        h += '<div class="transcript" id="transcript" hidden><div class="tx learnable" tabindex="0" data-src="' + esc(pg.title || '听力原文') + '">' + wordHTML(pg.transcript) + '</div></div>';
      } else if (pg.transcript && ses.mode === 'mock') {
        h += '<div class="transcript-bar"><span class="t-hint">听力原文在交卷后的逐题回顾中查看</span></div>';
      }
      h += '</div>';
      return h;
    }

    var isCloze = q.type === 'reading_cloze';
    var tag = isCloze ? '选词填空' : (q.type === 'reading_matching' ? '段落匹配' : '阅读材料');
    var r = '<div class="pgx read" id="pgx"><div class="pgx-head"><span class="pg-tag">' + tag + '</span>';
    if (pg.title) r += '<span class="pgx-title">' + esc(pg.title) + '</span>';
    r += '<div class="pgx-tools"><button type="button" class="btn ghost sm" data-act="fold">收起材料</button></div></div>';
    var textHTML = isCloze ? clozeHTML(pg.text, q.number, clozeStateFn(paper)) : paragraphBodyHTML(pg.text);
    r += '<div class="pgx-tip">点任意英文单词可查看释义并加入生词本</div>';
    r += '<div class="pgx-text learnable" tabindex="0" id="pgxText" data-src="' + esc(pg.title || '阅读材料') + '">' + (textHTML || '<span class="muted">这份材料没有正文。</span>') + '</div>';
    if (pg.translation) {
      r += '<details class="pg-fold"><summary>材料参考译文</summary><div class="pg-text">' + esc(pg.translation) + '</div></details>';
    }
    r += '</div>';
    return r;
  }

  function toggleFold() {
    ui.fold = !ui.fold;
    var tx = $('#pgxText');
    if (tx) tx.hidden = ui.fold;
    var b = $('#pgx [data-act="fold"]');
    if (b) b.textContent = ui.fold ? '展开材料' : '收起材料';
  }

  function toggleTranscript() {
    var box = $('#transcript');
    if (!box) return;
    ui.transcriptOpen = !ui.transcriptOpen;
    box.hidden = !ui.transcriptOpen;
    var b = $('#pgx [data-act="transcript"]');
    if (b) { b.textContent = ui.transcriptOpen ? '隐藏原文' : '显示原文'; b.setAttribute('aria-pressed', String(ui.transcriptOpen)); }
  }

  function pauseAudio() {
    if (ui.audio) { try { ui.audio.pause(); } catch (e) { /* 忽略 */ } ui.audio = null; }
  }

  function bindPassage(root, q, pg) {
    if (!pg || !pg.audio || !X.isListening(q)) return;
    var ap = root.querySelector('#ap');
    if (!ap) return;
    var srcs = X.audioSources(pg.audio);
    if (!srcs.length) return;

    var audio = new Audio();
    audio.preload = 'metadata';
    var st = { i: 0, seeking: false, seekTimer: null };
    ui.audio = audio;

    var btnPlay = ap.querySelector('[data-role="play"]');
    var seek = ap.querySelector('.ap-seek');
    var curT = ap.querySelector('[data-role="cur"]');
    var durT = ap.querySelector('[data-role="dur"]');
    var rateBtn = ap.querySelector('[data-role="rate"]');
    var loopBtn = ap.querySelector('[data-role="loop"]');

    function fail() {
      ap.classList.add('failed');
      ap.innerHTML = '<div class="ap-err">音频加载失败，没有找到文件（' + esc(srcs.join(' / ')) + '）。可以查看原文继续作答。</div>';
    }
    function load(n) {
      if (n >= srcs.length) { fail(); return; }
      st.i = n;
      audio.src = srcs[n];
      audio.load();
    }

    audio.addEventListener('error', function () {
      if (ui.audio !== audio) return;
      if (st.i + 1 < srcs.length) load(st.i + 1); else fail();
    });
    audio.addEventListener('loadedmetadata', function () {
      if (isFinite(audio.duration) && audio.duration > 0) durT.textContent = X.fmtTime(audio.duration);
      audio.playbackRate = ui.rate;
    });
    btnPlay.addEventListener('click', function () {
      if (audio.paused) {
        var p = audio.play();
        if (p && typeof p.catch === 'function') p.catch(function () { toast('音频无法播放，请检查文件是否存在'); });
      } else {
        audio.pause();
      }
    });
    audio.addEventListener('play', function () { btnPlay.textContent = '暂停'; btnPlay.setAttribute('aria-label', '暂停'); ap.classList.add('playing'); });
    audio.addEventListener('pause', function () { btnPlay.textContent = '播放'; btnPlay.setAttribute('aria-label', '播放'); ap.classList.remove('playing'); });
    audio.addEventListener('ended', function () {
      if (audio.loop) return;
      seek.value = '0'; curT.textContent = '00:00';
    });
    audio.addEventListener('timeupdate', function () {
      if (st.seeking || !isFinite(audio.duration) || !(audio.duration > 0)) return;
      seek.value = String(Math.round(audio.currentTime / audio.duration * 1000));
      curT.textContent = X.fmtTime(audio.currentTime);
    });
    seek.addEventListener('input', function () {
      st.seeking = true;
      if (isFinite(audio.duration) && audio.duration > 0) curT.textContent = X.fmtTime(seek.value / 1000 * audio.duration);
      clearTimeout(st.seekTimer);
      st.seekTimer = setTimeout(function () { st.seeking = false; }, 700);
    });
    seek.addEventListener('change', function () {
      if (isFinite(audio.duration) && audio.duration > 0) audio.currentTime = seek.value / 1000 * audio.duration;
      st.seeking = false;
    });
    rateBtn.addEventListener('click', function () {
      var idx = RATES.indexOf(ui.rate);
      ui.rate = RATES[(idx + 1) % RATES.length];
      audio.playbackRate = ui.rate;
      rateBtn.textContent = rateLabel(ui.rate);
      toast('播放速度 ' + rateLabel(ui.rate));
    });
    loopBtn.addEventListener('click', function () {
      audio.loop = !audio.loop;
      loopBtn.classList.toggle('on', audio.loop);
      loopBtn.setAttribute('aria-pressed', String(audio.loop));
      toast(audio.loop ? '已开启单曲循环' : '已关闭单曲循环');
    });

    // ===== 听力增强 =====
    bindListenEnhance(ap, audio, root, q, pg);

    load(0);
  }


  /* ================================================================== *
   * 听力增强：分段播放 / 段循环 / 逐题回听
   * ================================================================== */
  function bindListenEnhance(ap, audio, root, q, pg) {
    var segBox = ap.parentNode.querySelector('#apSegs') || document.getElementById('apSegs');
    var segLoopBtn = ap.querySelector('[data-role="segloop"]');
    var paperId = curPaperId();
    var qnum = (q && q.number) ? q.number : 0;

    // 段循环状态
    var seg = { active: false, start: 0, end: 0, name: '' };

    loadTimeData(function () {
      var td = getTimeData(paperId);
      if (!td || !td.s) return;

      // 渲染分段按钮
      if (segBox) {
        var h = '';
        td.s.forEach(function (sec, i) {
          var nm = sec[0].replace(/^Section\s+/, '');
          h += '<button type="button" class="seg-chip" data-seg="' + i + '"'
            + ' title="' + esc(sec[0]) + '（第 ' + sec[1] + '-' + sec[2] + ' 题，' + fmtTime(sec[3]) + ' 起）">'
            + '<b>P' + (i + 1) + '</b><span>' + esc(nm) + '</span></button>';
        });
        segBox.innerHTML = h;
        segBox.hidden = false;

        // 点分段 → 跳到该段起点
        segBox.addEventListener('click', function (e) {
          var b = e.target.closest ? e.target.closest('[data-seg]') : null;
          if (!b) return;
          var idx = Number(b.getAttribute('data-seg'));
          var sec = td.s[idx];
          if (!sec) return;
          audio.currentTime = sec[3];
          // 记住当前段（供段循环用）
          seg.start = sec[3];
          seg.end = sec[4];
          seg.name = sec[0];
          highlightSeg(segBox, idx);
          if (audio.paused) {
            var pr = audio.play();
            if (pr && pr.catch) pr.catch(function () { });
          }
          toast('跳到 ' + sec[0] + '（' + fmtTime(sec[3]) + '）');
        });

        // 高亮当前题所在段
        var curSec = sectionOfQuestion(td, qnum);
        if (curSec) {
          seg.start = curSec.start;
          seg.end = curSec.end;
          seg.name = curSec.name;
          highlightSeg(segBox, curSec.index);
        }
      }
    });

    function highlightSeg(box, idx) {
      Array.prototype.forEach.call(box.querySelectorAll('[data-seg]'), function (b) {
        b.classList.toggle('on', Number(b.getAttribute('data-seg')) === idx);
      });
    }

    // 段循环开关
    if (segLoopBtn) {
      segLoopBtn.addEventListener('click', function () {
        seg.active = !seg.active;
        segLoopBtn.classList.toggle('on', seg.active);
        segLoopBtn.setAttribute('aria-pressed', String(seg.active));
        if (seg.active) {
          // 若当前播放位置不在段内，先跳回段首
          if (audio.currentTime < seg.start || audio.currentTime > seg.end) {
            audio.currentTime = seg.start;
          }
          toast('段循环：' + (seg.name || '当前段') + '（' + fmtTime(seg.start) + ' - ' + fmtTime(seg.end) + '）');
        } else {
          toast('已关闭段循环');
        }
      });
    }

    // ---- 单句循环 ----
    var sentLoopBtn = ap.querySelector('[data-role="sentloop"]');
    var sentLoop = { on: false, start: 0, end: 0 };

    if (sentLoopBtn) {
      sentLoopBtn.addEventListener('click', function () {
        sentLoop.on = !sentLoop.on;
        sentLoopBtn.classList.toggle('on', sentLoop.on);
        sentLoopBtn.setAttribute('aria-pressed', String(sentLoop.on));
        if (sentLoop.on) {
          // 句范围 = 当前题所在段内，从当前播放位置起 6 秒（作答提示句）
          loadTimeData(function () {
            var td = getTimeData(curPaperId());
            var qt = td ? questionTime(td, qnum) : null;
            sentLoop.start = audio.currentTime || (qt ? qt.start : 0);
            sentLoop.end = qt ? Math.max(qt.ansStart, sentLoop.start + 3) : sentLoop.start + 6;
            audio.currentTime = sentLoop.start;
            toast('句循环：' + fmtTime(sentLoop.start) + ' - ' + fmtTime(sentLoop.end));
          });
        } else {
          toast('已关闭句循环');
        }
      });
    }

    // 段循环 / 句循环执行
    audio.addEventListener('timeupdate', function () {
      if (sentLoop.on && sentLoop.end > sentLoop.start) {
        if (audio.currentTime >= sentLoop.end - 0.12) {
          audio.currentTime = sentLoop.start;
        }
        return;
      }
      if (!seg.active) return;
      if (audio.currentTime >= seg.end - 0.15) {
        audio.currentTime = seg.start;
      }
    });

    // ---- 逐题回听 ----
    // 在题目旁插入回听按钮
    function addReplayButtons() {
      loadTimeData(function () {
        var td = getTimeData(curPaperId());
        if (!td || !td.q) return;
        var head = document.querySelector('#qBox .q-head');
        if (!head || head.querySelector('.rp-wrap')) return;

        // 题号取自 .q-no
        var noEl = head.querySelector('.q-no');
        var num = noEl ? parseInt(String(noEl.textContent).replace(/[^0-9]/g, ''), 10) : 0;
        if (!num) num = qnum;
        var qt = questionTime(td, num);
        if (!qt) return;

        var wrap = document.createElement('div');
        wrap.className = 'rp-wrap';
        wrap.innerHTML = '<button type="button" class="rp-btn" data-rp="toggle">回听</button>'
          + '<div class="rp-menu" hidden>'
          + '<button type="button" data-rp-go="stem">题干 <em>' + fmtTime(qt.start) + '</em></button>'
          + '<button type="button" data-rp-go="range">答案范围 <em>' + fmtTime(qt.ansStart) + ' - ' + fmtTime(qt.ansEnd) + '</em></button>'
          + '<button type="button" data-rp-go="answer">答案句 <em>' + fmtTime(qt.ansStart) + '</em></button>'
          + '</div>';
        head.appendChild(wrap);
        {

          wrap.addEventListener('click', function (e) {
            e.stopPropagation();
            var tg = e.target.closest('[data-rp]');
            if (tg) {
              var m = wrap.querySelector('.rp-menu');
              m.hidden = !m.hidden;
              return;
            }
            var go = e.target.closest('[data-rp-go]');
            if (!go) return;
            var kind = go.getAttribute('data-rp-go');
            var st2 = qt.start, en2 = qt.start;
            if (kind === 'range') { st2 = qt.ansStart; en2 = qt.ansEnd; }
            else if (kind === 'answer') { st2 = qt.ansStart; en2 = qt.ansEnd; }

            audio.currentTime = st2;
            seg.start = st2; seg.end = en2;
            if (!audio.paused) { /* 继续播 */ }
            else {
              var pr2 = audio.play();
              if (pr2 && pr2.catch) pr2.catch(function () { });
            }
            wrap.querySelector('.rp-menu').hidden = true;
            toast('回听第 ' + num + ' 题：' + fmtTime(st2) + (kind !== 'stem' ? ' - ' + fmtTime(en2) : ''));
          });
        }
      });
    }
    setTimeout(addReplayButtons, 120);
  }

  /* ---------------- 句子蒙版 ---------------- */

  /** 把原文按句拆开，每句可单独显示/遮挡 */
  /** 蒙版状态（放在模块作用域，供其他逻辑查询） */
  var maskState = { on: false };

  /** 判断当前是否处于蒙版状态 */
  function isMasked() {
    var tx = document.querySelector('#transcript .tx.learnable');
    return !!(maskState.on && tx && tx.classList.contains('masked'));
  }

  /**
   * 给原文按「句子」打标记
   * 切分规则：
   *   - 【...】段落标题 单独一句
   *   - 遇到 . ? ! 结尾（且后面不是小写开头）断句
   *   - 保留引号内的句号不断（简化处理：连续标点算一句结束）
   */
  function markSentences(tx) {
    var words = tx.querySelectorAll('.w, .w-mini');
    if (!words.length) return 0;

    var sentIdx = 0;
    var started = false;

    /** 取结点之后紧跟的纯文本（含标点），最多 3 个字符 */
    function trailing(el) {
      var out = '';
      var n = el.nextSibling;
      var guard = 0;
      while (n && guard < 3) {
        if (n.nodeType === 3) {
          out += n.nodeValue || '';
          if (out.length >= 3) break;
        } else if (n.nodeType === 1) {
          break;
        }
        n = n.nextSibling;
        guard++;
      }
      return out;
    }

    /** 取结点之前紧跟的纯文本 */
    function leading(el) {
      var out = '';
      var n = el.previousSibling;
      var guard = 0;
      while (n && guard < 3) {
        if (n.nodeType === 3) {
          out = (n.nodeValue || '') + out;
          if (out.length >= 4) break;
        } else if (n.nodeType === 1) {
          break;
        }
        n = n.previousSibling;
        guard++;
      }
      return out;
    }

    Array.prototype.forEach.call(words, function (w) {
      // 段落标题：【...】后面第一个词开始新句
      var before = leading(w);
      if (/【/.test(before)) {
        sentIdx++;
        w.setAttribute('data-sent', String(sentIdx));
        w.classList.add('mask-sent');
        started = true;
        return;
      }

      if (!started) { sentIdx++; started = true; }
      w.setAttribute('data-sent', String(sentIdx));
      w.classList.add('mask-sent');

      // 词块后面的文本里有句末标点 → 断句
      var after = trailing(w);
      if (/[.!?]/.test(after.slice(0, 2))) {
        started = false;
      }
    });

    return sentIdx;
  }

  /** 显示某一整句 */
  function revealSentence(tx, sid) {
    if (!sid) return 0;
    var hit = 0;
    Array.prototype.forEach.call(tx.querySelectorAll('[data-sent="' + sid + '"]'), function (x) {
      x.classList.add('revealed');
      hit++;
    });
    return hit;
  }

  /** 显示某个词所在的整句 */
  function revealByWord(tx, el) {
    var w = el && el.closest ? el.closest('.mask-sent') : null;
    if (!w) return 0;
    return revealSentence(tx, w.getAttribute('data-sent'));
  }

  function applyMask(on) {
    var box = document.getElementById('transcript');
    if (!box) return;
    var tx = box.querySelector('.tx.learnable');

    if (!on) {
      maskState.on = false;
      if (tx) {
        Array.prototype.forEach.call(tx.querySelectorAll('.mask-sent'), function (el) {
          el.classList.remove('mask-sent');
          el.classList.remove('revealed');
          el.removeAttribute('data-sent');
        });
        tx.classList.remove('masked');
      }
      // 恢复查词
      box.classList.remove('mask-blocking');
      return;
    }

    if (!tx) return;
    maskState.on = true;
    tx.classList.add('masked');
    box.classList.add('mask-blocking');
    var n = markSentences(tx);
    bindMaskCapture();
    console.log('[mask] 已分句 ' + n + ' 句');
  }

  /**
   * 蒙版点击/划选拦截
   * 在捕获阶段处理，抢在查词逻辑之前
   */
  function bindMaskCapture() {
    var box = document.getElementById('transcript');
    if (!box || box.__maskCapture) return;
    box.__maskCapture = true;

    // 点击：显示整句（捕获阶段，阻止查词）
    box.addEventListener('click', function (e) {
      if (!isMasked()) return;
      var tx = box.querySelector('.tx.learnable');
      if (!tx) return;
      var w = e.target.closest ? e.target.closest('.mask-sent') : null;
      if (!w) return;
      e.stopPropagation();
      e.preventDefault();
      revealByWord(tx, w);
    }, true);

    // 划选结束：把选中范围内的句子都显示
    box.addEventListener('mouseup', function (e) {
      if (!isMasked()) return;
      var tx = box.querySelector('.tx.learnable');
      if (!tx) return;
      var sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) return;

      var range = sel.getRangeAt(0);
      var sids = {};
      var nodes = tx.querySelectorAll('.mask-sent');
      Array.prototype.forEach.call(nodes, function (n) {
        try {
          if (range.intersectsNode(n)) {
            var sid = n.getAttribute('data-sent');
            if (sid) sids[sid] = 1;
          }
        } catch (err) { /* 忽略 */ }
      });
      var keys = Object.keys(sids);
      if (keys.length) {
        keys.forEach(function (k) { revealSentence(tx, k); });
        e.stopPropagation();
      }
      // 清掉选区，避免同时弹出工具条
      try { sel.removeAllRanges(); } catch (err) { }
    }, true);

    // 拖拽选择过程中也实时显示（触摸/慢速拖选）
    box.addEventListener('mousemove', function (e) {
      if (!isMasked()) return;
      if (!e.buttons) return;
      var tx = box.querySelector('.tx.learnable');
      if (!tx) return;
      var el = document.elementFromPoint(e.clientX, e.clientY);
      var w = el && el.closest ? el.closest('.mask-sent') : null;
      if (w) revealByWord(tx, w);
    }, true);
  }

  /** 全部蒙回去：重置所有句子的显示状态 */
  function maskReset() {
    var box = document.getElementById('transcript');
    if (!box) return;
    var tx = box.querySelector('.tx.learnable');
    if (!tx) return;
    Array.prototype.forEach.call(tx.querySelectorAll('.revealed'), function (el) {
      el.classList.remove('revealed');
    });
    toast('已全部蒙回去，点句子或划选可显示');
  }

  /** 全部蒙回去 */
  function maskAll(on) {
    var btn = document.querySelector('[data-act="mask"]');
    applyMask(on);
    if (btn) {
      btn.setAttribute('aria-pressed', String(on));
      btn.textContent = on ? '取消蒙版' : '蒙版';
    }
    toast(on ? '已全部蒙住，点句子逐句显示' : '蒙版已关闭');
  }







  /* ================================================================== *
   * 题数回顾：本套做过多少、对了多少、还差多少
   * ================================================================== */
  function paperReview(pid) {
    var paper = findPaper(pid);
    if (!paper) return null;
    var qs = paper.questions || [];
    var total = qs.length;
    var done = 0, right = 0, wrong = 0;

    // 当前会话里的作答：仅练习模式且已提交的题计入；提交前与考试中只按未做统计，避免提前暴露对错
    if (ses && ses.p === pid && ses.mode === 'practice' && ses.answers) {
      qs.forEach(function (q) {
        if (!ses.revealed[q.id]) return;
        var a = ses.answers[q.id];
        var picked = a && a.picked;
        if (!picked) return;
        done++;
        if (picked === q.answer) right++; else wrong++;
      });
    }

    // 历史记录里的错题
    var histWrong = 0;
    Object.keys(rec.wrong || {}).forEach(function (k) {
      var w = rec.wrong[k];
      if (w && w.p === pid) histWrong++;
    });

    return {
      total: total, done: done, right: right, wrong: wrong,
      left: total - done, histWrong: histWrong,
      rate: done ? Math.round(right / done * 100) : 0
    };
  }

  /** 题数回顾卡片（放在右侧面板「本篇记录」里） */
  function reviewHTML(pid) {
    var r = paperReview(pid);
    if (!r) return '';
    var h = '<div class="rv-wrap">';
    h += '<div class="rv-nums">';
    h += '<div class="rv-n"><b>' + r.done + '</b><span>已做</span></div>';
    h += '<div class="rv-n ok"><b>' + r.right + '</b><span>答对</span></div>';
    h += '<div class="rv-n bad"><b>' + r.wrong + '</b><span>答错</span></div>';
    h += '<div class="rv-n"><b>' + r.left + '</b><span>未做</span></div>';
    h += '</div>';
    h += '<div class="rv-bar"><i style="width:' + (r.done ? Math.max(2, r.rate) : 0) + '%"></i></div>';
    h += '<div class="rv-foot">正确率 ' + (r.done ? r.rate + '%' : '—')
      + '　·　共 ' + r.total + ' 题'
      + (r.histWrong ? '　·　错题本 ' + r.histWrong + ' 道' : '') + '</div>';
    h += '</div>';
    return h;
  }

  /* ================================================================== *
   * 错题清零：只清「已掌握」的（重做过的、或在后续练习中答对的）
   * ================================================================== */
  function clearMasteredWrong(pid) {
    // 从存储重新加载，避免内存里是旧数据
    try {
      var fresh = loadRecords();
      if (fresh && fresh.wrong) rec.wrong = fresh.wrong;
    } catch (e) { }

    var removed = 0;
    var keep = {};
    var now = Date.now();
    var DAY = 86400000;

    Object.keys(rec.wrong || {}).forEach(function (k) {
      var w = rec.wrong[k];
      if (!w) { removed++; return; }
      if (pid && w.p !== pid) { keep[k] = w; return; }

      // 「已掌握」判定（满足其一即清）：
      //   1. 只错过 1 次，且距今超过 3 天（说明没再犯）
      //   2. 距今超过 30 天没再错
      var cnt = w.count || 1;
      var age = now - (w.at || now);
      var mastered = (cnt <= 1 && age > 3 * DAY) || (age > 30 * DAY);

      if (mastered) { removed++; return; }
      keep[k] = w;
    });

    if (!removed) {
      toast('没有可以清零的错题（都是近期反复错的）');
      return 0;
    }

    // 同步清掉快照
    Object.keys(rec.wrong || {}).forEach(function (k) {
      if (!keep[k]) {
        var wOld = rec.wrong[k];
        if (wOld) { try { dropWrongSnapshot(wOld.p, wOld.q); } catch (e) { } }
      }
    });

    rec.wrong = keep;
    saveRecords();
    try { renderWrong(); } catch (e) { }
    try { if (sideState.open) renderSidePanel(); } catch (e) { }
    toast('已清零 ' + removed + ' 道掌握的错题');
    return removed;
  }

  /* ================================================================== *
   * 划句三合一：翻译（卡片已有）+ 高亮原文 + 写笔记
   * ================================================================== */
  var K_SNOTE = 'cet_sent_notes_v1';

  function loadSentNotes() {
    try {
      var raw = localStorage.getItem(K_SNOTE);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') return o;
      }
    } catch (e) { }
    return {};
  }

  function saveSentNotes(o) {
    try { localStorage.setItem(K_SNOTE, JSON.stringify(o)); return true; }
    catch (e) { return false; }
  }

  /** 句子键：试卷 + 文本摘要 */
  function sentNoteKey(text) {
    var pid = (ses && typeof ses.p === 'string' && ses.p) ? ses.p : 'misc';
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    var h = 5381;
    for (var i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
    return pid + '|' + (h >>> 0).toString(36);
  }

  /** 句子卡片的「高亮 + 笔记」区块 */
  function sentNoteBlockHTML(text) {
    var all = loadSentNotes();
    var k = sentNoteKey(text);
    var cur = all[k] || {};
    var h = '<div class="s3-block sent-3in1">';

    // 高亮按钮
    h += '<div class="s3-acts">';
    h += '<button type="button" class="btn ' + (cur.hl ? '' : 'ghost') + ' sm" data-s3="hl"'
      + ' aria-pressed="' + (cur.hl ? 'true' : 'false') + '">'
      + (cur.hl ? '✓ 原文已高亮' : '高亮原文') + '</button>';
    h += '</div>';

    // 笔记输入
    h += '<div class="s3-block">';
    h += '<div class="s3-t">写点笔记（保存后可在原文里回看）</div>';
    h += '<textarea class="s3-note" data-s3-note placeholder="这句话为什么难？用了什么结构？…">'
      + esc(cur.note || '') + '</textarea>';
    h += '<div class="s3-acts" style="margin-top:7px">'
      + '<button type="button" class="btn primary sm" data-s3="save">保存笔记</button>'
      + (cur.note ? '<button type="button" class="btn ghost sm" data-s3="del">删除</button>' : '')
      + '</div>';
    h += '</div>';

    h += '</div>';
    return h;
  }

  /** 在原文里给某句加高亮 */
  function markSentenceInPassage(text, on) {
    var scope = el.passage;
    if (!scope) return 0;
    var learn = scope.querySelector('.learnable');
    if (!learn) return 0;

    // 先清掉旧高亮
    Array.prototype.forEach.call(learn.querySelectorAll('.sent-hl'), function (n) {
      n.classList.remove('sent-hl');
    });
    if (!on) return 0;

    var words = learn.querySelectorAll('.w, .w-mini');
    if (!words.length) return 0;

    function letters(x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
    var bare = '';
    var spans = [];
    Array.prototype.forEach.call(words, function (w) {
      var t = letters(w.textContent);
      spans.push({ s: bare.length, e: bare.length + t.length, el: w });
      bare += t;
    });

    var target = letters(text);
    if (target.length < 4) return 0;
    var pos = bare.indexOf(target);
    if (pos < 0) {
      var head = target.slice(0, 28);
      pos = bare.indexOf(head);
      if (pos < 0) return 0;
      target = head;
    }
    var end = pos + target.length;
    var n = 0;
    spans.forEach(function (sp) {
      if (sp.e > pos && sp.s < end && sp.e > sp.s) {
        sp.el.classList.add('sent-hl');
        n++;
      }
    });
    return n;
  }

  /** 绑定句子卡片里的三合一按钮 */
  function bindSent3in1() {
    var card = el.scard;
    if (!card || card.__s3bound) return;
    card.__s3bound = true;

    card.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-s3]') : null;
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();

      var txt = card.getAttribute('data-sent') || '';
      if (!txt) return;
      var act = b.getAttribute('data-s3');
      var all = loadSentNotes();
      var k = sentNoteKey(txt);
      var cur = all[k] || {};

      if (act === 'hl') {
        cur.hl = !cur.hl;
        all[k] = cur;
        saveSentNotes(all);
        var n = markSentenceInPassage(txt, cur.hl);
        b.textContent = cur.hl ? '✓ 原文已高亮' : '高亮原文';
        b.className = 'btn ' + (cur.hl ? '' : 'ghost') + ' sm';
        b.setAttribute('aria-pressed', cur.hl ? 'true' : 'false');
        toast(cur.hl ? '已在原文中高亮（' + n + ' 个词）' : '已取消高亮');
      } else if (act === 'save') {
        var ta = card.querySelector('[data-s3-note]');
        var v = ta ? ta.value.trim() : '';
        if (!v) { toast('笔记不能为空'); return; }
        cur.note = v;
        cur.at = Date.now();
        all[k] = cur;
        if (saveSentNotes(all)) {
          toast('笔记已保存');
          // 有笔记时自动高亮，方便回看
          if (!cur.hl) {
            cur.hl = true;
            all[k] = cur;
            saveSentNotes(all);
            markSentenceInPassage(txt, true);
          }
        } else {
          toast('保存失败');
        }
      } else if (act === 'del') {
        delete cur.note;
        all[k] = cur;
        saveSentNotes(all);
        var ta2 = card.querySelector('[data-s3-note]');
        if (ta2) ta2.value = '';
        toast('笔记已删除');
      }
    });
  }

  /* ================================================================== *
   * 点词释义：从全部义项里挑出「本句中的意思」
   *   纯规则判断，不依赖 AI：
   *     1. 释义里出现句中的搭配词 → 加分
   *     2. 词性与句中位置吻合       → 加分
   *     3. 常见义项（第一条）兜底
   * ================================================================== */
  function pickSenseForContext(word, entry, sentence) {
    if (!entry || !entry.defs || !entry.defs.length) return null;
    var defs = entry.defs;
    if (defs.length === 1) return { idx: 0, def: defs[0], score: 1, reason: '唯一义项' };

    var sent = String(sentence || '').toLowerCase();
    var w = String(word || '').toLowerCase();
    var best = 0, bestScore = -1e9, bestReason = '';

    for (var i = 0; i < defs.length; i++) {
      var d = String(defs[i] || '');
      var score = 0;
      var reasons = [];

      // 基础分：越靠前越常见
      score += (defs.length - i) * 2;

      // 释义里的关键词（中文，直接看是否出现在释义里）
      // 用句中若干实词去匹配释义中的字，命中越多越贴合
      var tokens = sent.split(/[^a-z']+/).filter(function (t) { return t.length >= 3 && t !== w; });
      var hit = 0;
      tokens.forEach(function (t) {
        // 释义里如果含这个英文词（有些释义会带英文）
        if (d.toLowerCase().indexOf(t) >= 0) hit += 2;
      });
      // 中文关键词命中：把释义里的中文片段与句中出现的英文固定搭配对照
      var pairRules = [
        [/\bpolicy\b|\bpolicies\b/, /政策|方针|保险单/],
        [/\bmatter\b/, /要紧|有关系|物质|事情/],
        [/\bmean\b|\bmeans\b/, /意味着|意思是|手段|方式/],
        [/\bright\b/, /正确|右边|权利|恰当的/],
        [/\bleft\b/, /左边|留下|剩下的/],
        [/\bcharge\b/, /收费|指控|负责|充电/],
        [/\baccount\b/, /账户|解释|占比|认为/],
        [/\bbook\b/, /书|预订/],
        [/\bfigure\b/, /数字|人物|认为|身材/],
        [/\bissue\b/, /问题|发行|期号/],
        [/\bfirm\b/, /公司|坚定的/],
        [/\bplant\b/, /植物|工厂|种植/],
        [/\baddress\b/, /地址|演讲|解决/],
        [/\bcourse\b/, /课程|过程|路线/],
        [/\bcapital\b/, /首都|资本|大写/]
      ];
      pairRules.forEach(function (r) {
        if (r[0].test(sent) && r[1].test(d)) { score += 6; reasons.push('搭配吻合'); }
      });

      if (hit > 0) { score += hit; reasons.push('句中用词相关'); }

      // 词性吻合：句中它前面是否有冠词/形容词（名词），或前面有 be 动词（形容词）
      if (entry.pos) {
        var pos = String(entry.pos);
        if (/n\./.test(pos) && /\b(the|a|an|this|that|these|those|his|her|its|their|our|your)\s+\w*\s*$/.test(sent.slice(0, sent.indexOf(w) >= 0 ? sent.indexOf(w) : 0))) {
          score += 3; reasons.push('句中作名词');
        }
        if (/adj\./.test(pos) && /\b(is|are|was|were|be|been|very|more|most|so|quite)\s*\w*\s*$/.test(sent.slice(0, sent.indexOf(w) >= 0 ? sent.indexOf(w) : 0))) {
          score += 3; reasons.push('句中作形容词');
        }
        if (/v\./.test(pos) && /\b(to|will|can|could|should|would|may|might|must|did|does|do|has|have|had)\s*$/.test(sent.slice(0, sent.indexOf(w) >= 0 ? sent.indexOf(w) : 0))) {
          score += 3; reasons.push('句中作动词');
        }
      }

      if (score > bestScore) {
        bestScore = score;
        best = i;
        bestReason = reasons.length ? reasons.join('、') : '按常用程度判断';
      }
    }
    return { idx: best, def: defs[best], score: bestScore, reason: bestReason };
  }

  /* ================================================================== *
   * 答案提示（两级）
   *   一级：从解析【定位】取原文句 → 在材料里高亮，并在题目下方显示提示
   *   二级：把正确项与一个干扰项圈出来，让用户二选一
   * ================================================================== */
  var hintState = {};        // { qid: { level: 1|2, keep: [字母], drop: [字母] } }

  /** 从解析文本里取【定位】内容 */
  function extractLocate(q) {
    var ex = (q && q.explanation) || '';
    var m = ex.match(/【定位】([\s\S]*?)(?=【|$)/);
    if (!m) return '';
    return m[1].replace(/\s+/g, ' ').trim();
  }

  /** 从解析里取【答案】后跟着的英文原句 */
  function extractAnswerSentence(q) {
    var ex = (q && q.explanation) || '';
    var m = ex.match(/【答案】[\s\S]*?[（(][^)）]*[)）]\s*([A-Z][\s\S]{10,}?)(?=【|$)/);
    if (m) return m[1].replace(/\s+/g, ' ').trim();
    return '';
  }

  /** 取干扰项：普通选择题按选项长度找最像的；段落匹配按可用字母挑 */
  function pickDistractor(q) {
    var ans = String(q.answer || '').trim().toUpperCase();
    if (!ans) return null;

    // 1. 普通选择题：从 options 里挑一个最像的
    var opts = q.options || [];
    if (opts.length >= 2) {
      var ansIdx = ans.charCodeAt(0) - 65;
      if (ansIdx >= 0 && ansIdx < opts.length) {
        var best = -1, bestScore = 1e9;
        for (var i = 0; i < opts.length; i++) {
          if (i === ansIdx) continue;
          var score = Math.abs((opts[i] || '').length - (opts[ansIdx] || '').length);
          if (score < bestScore) { bestScore = score; best = i; }
        }
        if (best >= 0) {
          return { keep: ans, drop: String.fromCharCode(65 + best), dropIdx: best };
        }
      }
    }

    // 2. 段落匹配 / 无 options 的题：按正确答案字母就近取一个
    if (/^[A-O]$/.test(ans)) {
      var ci = ans.charCodeAt(0) - 65;
      var cand = ci + 1 <= 14 ? ci + 1 : ci - 1;
      if (cand >= 0) {
        return { keep: ans, drop: String.fromCharCode(65 + cand), dropIdx: cand };
      }
    }
    return null;
  }

  /** 在材料里高亮某段文字 */
  function highlightText(passageScope, needle, cls) {
    if (!needle) return 0;
    var learn = passageScope.querySelector('.learnable');
    if (!learn) return 0;

    // 清掉旧的高亮
    Array.prototype.forEach.call(learn.querySelectorAll('.' + cls), function (n) {
      n.classList.remove(cls);
    });

    var words = learn.querySelectorAll('.w, .w-mini');
    if (!words.length) return 0;

    function letters(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
    var bare = '';
    var spans = [];
    Array.prototype.forEach.call(words, function (w) {
      var t = letters(w.textContent);
      spans.push({ s: bare.length, e: bare.length + t.length, el: w });
      bare += t;
    });

    var target = letters(needle);
    if (target.length < 4) return 0;
    var pos = bare.indexOf(target);
    if (pos < 0) {
      // 退化：用前 30 个字母找
      var head = target.slice(0, 30);
      pos = bare.indexOf(head);
      if (pos < 0) return 0;
      target = head;
    }
    var end = pos + target.length;
    var n = 0;
    spans.forEach(function (sp) {
      if (sp.e > pos && sp.s < end && sp.e > sp.s) {
        sp.el.classList.add(cls);
        n++;
      }
    });
    return n;
  }

  /** 渲染提示区（在题目下方） */
  function renderHintBox(q) {
    if (!q) return '';
    var h = hintState[q.id] || {};
    var lvl = h.level || 0;
    if (!lvl) return '';

    var out = '<div class="hint-box" data-hint-for="' + esc(q.id) + '">';

    if (lvl === 1) {
      out += '<div class="hint-row"><span class="hint-tag lv1">一级 · 答案范围</span>'
        + '<span class="hint-text">原文中相关句子已高亮，先回原文读一遍</span></div>';
    } else if (lvl === 2) {
      var d = pickDistractor(q);
      out += '<div class="hint-row"><span class="hint-tag lv2">二级 · 二选一</span>'
        + '<span class="hint-text">答案就在 '
        + '<b>' + esc(d ? d.keep : q.answer) + '</b> 和 <b>' + esc(d ? d.drop : '?') + '</b> 之间，再想想</span></div>';
    }

    out += '<div class="hint-actions">';
    if (lvl === 1) {
      out += '<button type="button" class="hint-btn" data-hint-act="next">再看一步 →</button>';
    }
    out += '<button type="button" class="hint-btn ghost" data-hint-act="off">关掉提示</button>';
    out += '</div></div>';
    return out;
  }

  /** 应用提示效果 */
  function applyHint(q) {
    if (!q || !ses || ses.mode === 'mock') return;
    var h = hintState[q.id] || {};
    var scope = el.passage;
    if (!scope) return;

    // 清掉旧标记
    Array.prototype.forEach.call(document.querySelectorAll('.hint-hl, .hint-opt-keep, .hint-opt-drop'), function (n) {
      n.classList.remove('hint-hl', 'hint-opt-keep', 'hint-opt-drop');
    });

    if (!h.level) {
      // 关闭时清掉原文里的高亮
      Array.prototype.forEach.call(document.querySelectorAll('.learnable .hint-hl'), function (n) {
        n.classList.remove('hint-hl');
      });
      return;
    }

    // 一级：高亮定位句
    if (h.level >= 1) {
      var loc = extractLocate(q) || extractAnswerSentence(q);
      if (loc) highlightText(scope, loc, 'hint-hl');
    }

    // 二级：圈出两个选项
    if (h.level >= 2) {
      var d = pickDistractor(q);
      if (d) {
        var opts = document.querySelectorAll('.opt-btn[data-v]');
        Array.prototype.forEach.call(opts, function (b) {
          var L = String(b.getAttribute('data-v') || '').trim().toUpperCase();
          if (L === d.keep) b.classList.add('hint-opt-keep');
          else if (L === d.drop) b.classList.add('hint-opt-drop');
        });
      }
    }
  }

  /** 点「提示」按钮 */
  function toggleHint(q) {
    if (!q || !ses || ses.mode === 'mock') return;
    var h = hintState[q.id] || { level: 0 };
    if (h.level >= 2) {
      h.level = 1;      // 已到二级，再点回到一级
    } else {
      h.level = (h.level || 0) + 1;
    }
    hintState[q.id] = h;
    // 重绘题目区（按钮状态 + 提示区都要更新）
    try {
      if (el.qbox) el.qbox.innerHTML = questionBoxHTML(currentPaper(), q);
    } catch (e) { }
    applyHint(q);
    var msg = h.level === 1 ? '已圈出答案范围，原文里有高亮' : '已排除两个选项，答案在这两个里';
    toast(msg);
  }

  /** 重绘提示区 + 应用效果 */
  function rerenderHint(q) {
    if (!q) return;
    var paper = currentPaper();
    try {
      if (el.qbox && paper) el.qbox.innerHTML = questionBoxHTML(paper, q);
    } catch (e) { }
    applyHint(q);
  }

  /* ================================================================== *
   * 同屏作答：原文与题目左右分栏
   *   - 有材料时才启用分栏，没材料用单栏
   *   - 窄屏（<900px）自动回退单栏
   *   - 分隔条可拖动调整比例，比例存本地
   * ================================================================== */
  var K_SPLIT = 'cet_split_v1';
  var splitRatio = 0.52;      // 左侧占比

  function loadSplitRatio() {
    // 按视口宽度选默认比例，兼顾手机/平板/桌面：
    //   < 860    iPad 竖屏等窄平板      → 58%
    //   860-1200 小新 Pad Pro 13 等     → 60%（原文更宽好读）
    //   > 1200   桌面                   → 52%（均衡）
    var w = window.innerWidth || 1200;
    if (w < 860) splitRatio = 0.52;        // 窄平板：右侧要留够 300px+
    else if (w < 1200) splitRatio = 0.60;  // 小新 Pad Pro 13 等
    else splitRatio = 0.52;                // 桌面
    try {
      var v = parseFloat(localStorage.getItem(K_SPLIT));
      if (v >= 0.28 && v <= 0.78) splitRatio = v;
    } catch (e) { /* 忽略 */ }
  }

  function saveSplitRatio() {
    try { localStorage.setItem(K_SPLIT, String(splitRatio.toFixed(3))); } catch (e) { }
  }

  /** 判断当前是否应该分栏 */
  function useSplit() {
    if (!ses) return false;
    // 手机(<720) 单栏；平板竖屏 768 起也分栏
    if (window.innerWidth < 720) return false;
    var pg = currentPaper() ? (currentPaper().passages || {})[currentPaper().questions[ses.idx] && currentPaper().questions[ses.idx].passageId] : null;
    // 有 passage 内容才分栏
    if (!pg) return false;
    return !!(pg.text || pg.transcript || pg.audio);
  }

  /** 把 el.passageBox / el.qBox 指向当前生效的容器 */
  function syncSplitTargets() {
    var split = document.getElementById('exSplit');
    var single = document.getElementById('exSingle');
    if (!split || !single) return;

    var on = useSplit();
    split.hidden = !on;
    single.hidden = on;

    var changed = false;
    if (on) {
      if (el.passage !== document.getElementById('passageBox')) changed = true;
      el.passage = document.getElementById('passageBox');
      el.qbox = document.getElementById('qBox');
      applySplitRatio();
    } else {
      if (el.passage !== document.getElementById('passageBoxSingle')) changed = true;
      el.passage = document.getElementById('passageBoxSingle');
      el.qbox = document.getElementById('qBoxSingle');
    }
    return changed;
  }

  function applySplitRatio() {
    var left = document.getElementById('exLeft');
    var right = document.getElementById('exRight');
    var split = document.getElementById('exSplit');
    if (!left || !right || !split) return;

    var total = split.getBoundingClientRect().width || window.innerWidth;
    var r;

    if (total < 900) {
      // 窄屏（平板竖屏）：固定 54/46，右侧留够放选项
      r = 0.54;
    } else {
      // 宽屏：用保存的比例，但保证两侧最小宽度
      r = splitRatio;
      var minLeft = 320, minRight = 320;
      if (total * (1 - r) < minRight) r = 1 - minRight / total;
      if (total * r < minLeft) r = minLeft / total;
      r = Math.min(0.80, Math.max(0.30, r));
    }

    left.style.flex = '0 0 ' + (r * 100).toFixed(2) + '%';
    right.style.flex = '1 1 auto';
    var gg = document.getElementById('exGutter');
    if (gg) {
      var lp = Math.round(r * 100);
      gg.setAttribute('aria-valuenow', String(lp));
      gg.setAttribute('aria-valuetext', '原文约占 ' + lp + '%，题目约占 ' + (100 - lp) + '%');
    }
  }

  /** 绑定分隔条：指针拖动（鼠标/触屏/触控笔均可）、方向键调整、双击复位 */
  function bindGutter() {
    var g = document.getElementById('exGutter');
    var card = document.getElementById('exCard');
    if (!g || !card || g.__bound) return;
    g.__bound = true;

    g.setAttribute('role', 'separator');
    g.setAttribute('aria-orientation', 'vertical');
    g.setAttribute('aria-label', '调整原文与题目的分栏宽度');
    g.setAttribute('aria-valuemin', '30');
    g.setAttribute('aria-valuemax', '80');
    if (!g.hasAttribute('tabindex')) g.setAttribute('tabindex', '0');

    var dragging = false;

    function clampRatio(pct) {
      var r = document.getElementById('exSplit').getBoundingClientRect();
      var lo = Math.max(0.30, 1 - (r.width - 340) / r.width);
      var hi = Math.min(0.80, 1 - 300 / r.width);
      if (hi <= lo) { lo = 0.40; hi = 0.64; }
      splitRatio = Math.min(hi, Math.max(lo, pct));
    }
    function resetSplit() {
      var w = window.innerWidth || 1200;
      splitRatio = w < 1200 ? (w < 860 ? 0.52 : 0.60) : 0.52;
      applySplitRatio();
      saveSplitRatio();
    }

    g.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      dragging = true;
      e.preventDefault();
      try { g.setPointerCapture(e.pointerId); } catch (err) { }
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    });
    g.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var r = document.getElementById('exSplit').getBoundingClientRect();
      if (!r.width) return;
      clampRatio((e.clientX - r.left) / r.width);
      applySplitRatio();
    });
    function endDrag(e) {
      if (!dragging) return;
      dragging = false;
      try { if (e && g.hasPointerCapture && g.hasPointerCapture(e.pointerId)) g.releasePointerCapture(e.pointerId); } catch (err) { }
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      saveSplitRatio();
    }
    g.addEventListener('pointerup', endDrag);
    g.addEventListener('pointercancel', endDrag);
    g.addEventListener('lostpointercapture', endDrag);
    g.addEventListener('dblclick', resetSplit);
    g.addEventListener('keydown', function (e) {
      var step = e.shiftKey ? 0.08 : 0.02;
      if (e.key === 'ArrowLeft') clampRatio(splitRatio - step);
      else if (e.key === 'ArrowRight') clampRatio(splitRatio + step);
      else if (e.key === 'Home') clampRatio(0.30);
      else if (e.key === 'End') clampRatio(0.80);
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); resetSplit(); return; }
      else return;
      e.preventDefault();
      applySplitRatio();
      saveSplitRatio();
    });
  }

  /** 窗口尺寸变化时重算 */
  function onResizeSplit() {
    if (!ses) return;
    var wasOn = document.getElementById('exSplit') && !document.getElementById('exSplit').hidden;
    var nowOn = useSplit();
    if (wasOn !== nowOn) {
      try { renderExam(); } catch (e) { }
    } else if (wasOn) {
      applySplitRatio();
    }
  }

  /* ================================================================== *
   * 学习记录面板（右侧）
   *   tab: 本篇记录 / 逐题解析 / 解题思路 / 语法专题
   * ================================================================== */
  var sideState = { tab: 'rec', open: false };

  var K_FAV = 'cet_fav_v1';     // 收藏
  var fav = { items: [] };

  function loadFav() {
    try {
      var raw = localStorage.getItem(K_FAV);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && Array.isArray(o.items)) fav = o;
      }
    } catch (e) { }
  }
  loadFav();

  function saveFav() {
    try { localStorage.setItem(K_FAV, JSON.stringify(fav)); return true; }
    catch (e) { return false; }
  }

  function isFaved(qid) {
    return fav.items.some(function (x) { return x.qid === qid && x.pid === curPaperId(); });
  }

  function toggleFav(q) {
    if (!q) return;
    var pid = curPaperId();
    var i = -1;
    fav.items.forEach(function (x, k) { if (x.qid === q.id && x.pid === pid) i = k; });
    if (i >= 0) {
      fav.items.splice(i, 1);
      saveFav();
      toast('已取消收藏');
    } else {
      var p = currentPaper();
      fav.items.push({
        qid: q.id, pid: pid, qnum: q.number || (ses.idx + 1),
        title: p ? p.title : '', stem: (q.stem || '').slice(0, 200), at: Date.now()
      });
      saveFav();
      toast('已收藏');
    }
    renderSidePanel();
  }

  /** 当前试卷在本地的记录 */
  function paperStat(pid) {
    var hist = (rec.history || []).filter(function (h) { return h.p === pid; });
    var wrongN = Object.keys(rec.wrong || {}).filter(function (k) {
      return rec.wrong[k] && rec.wrong[k].p === pid;
    }).length;
    var noteN = Object.keys(MARKS.marks || {}).filter(function (k) {
      return k.indexOf(pid + '|') === 0;
    }).length;
    var favN = fav.items.filter(function (x) { return x.pid === pid; }).length;
    return { history: hist, wrongN: wrongN, noteN: noteN, favN: favN };
  }

  function renderSidePanel() {
    var box = document.getElementById('sidePanel');
    if (!box) return;
    if (!ses || !currentPaper()) { box.hidden = true; return; }

    var paper = currentPaper();
    var q = paper.questions[ses.idx];
    var st = paperStat(paper.id);
    var last = st.history.length ? st.history[st.history.length - 1] : null;

    var spTabs = [['rec', '本篇记录'], ['q', '逐题解析'], ['logic', '解题思路'], ['gram', '语法专题']];
    // 考试模式交卷前不暴露逐题对错与解析
    if (ses.mode === 'mock') {
      spTabs = spTabs.filter(function (t) { return t[0] !== 'q' && t[0] !== 'logic'; });
    }
    var tabVisible = false;
    spTabs.forEach(function (t) { if (t[0] === sideState.tab) tabVisible = true; });
    if (!tabVisible) sideState.tab = 'rec';

    var h = '<div class="sp-head">';
    h += '<div class="sp-tabs">';
    spTabs.forEach(function (t) {
      h += '<button type="button" class="sp-tab' + (sideState.tab === t[0] ? ' on' : '') + '" data-sp="' + t[0] + '">' + t[1] + '</button>';
    });
    h += '</div>';
    h += '<button type="button" class="sp-x" data-sp="close" aria-label="收起">✕</button>';
    h += '</div>';

    h += '<div class="sp-body">';

    if (sideState.tab === 'rec') {
      // 题数回顾
      h += '<div class="sp-sec"><div class="sp-sec-t">题数回顾</div>' + reviewHTML(paper.id) + '</div>';

      h += '<div class="sp-sec"><div class="sp-sec-t">答题记录</div>';
      if (last) {
        h += '<div class="sp-row"><span>上次练习</span><b>' + (last.correct != null ? last.correct + '/' + last.total + ' 正确' : '已完成') + '</b></div>';
        h += '<div class="sp-row"><span>时间</span><b>' + fmtDate(last.at) + '</b></div>';
      } else {
        h += '<div class="sp-hint">这套还没交过卷。每交一次卷，这一遍的成绩都会记在这里。</div>';
      }
      h += '</div>';

      h += '<div class="sp-sec"><div class="sp-sec-t">学习记录</div>';
      h += '<button type="button" class="sp-link" data-sp-act="fav">收藏 <em>' + st.favN + '</em></button>';
      h += '<button type="button" class="sp-link" data-sp-act="wrong">错题 <em>' + st.wrongN + '</em></button>';
      h += '<button type="button" class="sp-link" data-sp-act="clearwrong">错题清零 <em>清已掌握</em></button>';
      h += '<button type="button" class="sp-link" data-sp-act="note">笔记 <em>' + st.noteN + '</em></button>';
      h += '<button type="button" class="sp-link" data-sp-act="trace">足迹 <em>当前</em></button>';
      h += '</div>';
    } else if (sideState.tab === 'q') {
      // 逐题解析：列出全部听力题，点跳转
      var lq = paper.questions.filter(function (x) { return X.isListening(x); });
      if (!lq.length) {
        h += '<div class="sp-hint">这篇材料没有听力题。</div>';
      } else {
        h += '<div class="sp-list">';
        lq.forEach(function (x, i) {
          var a = ses.answers[x.id];
          // 练习模式只有提交后的题才显示对错；未提交（含已选未交）一律显示 —
          var showVerdict = ses.mode === 'practice' && !!ses.revealed[x.id];
          var picked = a && a.picked;
          var correct = showVerdict && picked === x.answer;
          var cls = showVerdict ? (correct ? 'ok' : 'bad') : '';
          h += '<button type="button" class="sp-qitem ' + cls + '" data-sp-go="' + (paper.questions.indexOf(x)) + '">'
            + '<b>' + (x.number || (i + 1)) + '</b>'
            + '<span>' + esc((x.stem || '').slice(0, 40)) + '</span>'
            + '<em>' + (showVerdict ? (correct ? '✓' : '✗') : '—') + '</em>'
            + '</button>';
        });
        h += '</div>';
      }
    } else if (sideState.tab === 'logic') {
      var ql = paper.questions[ses.idx];
      var ex = ql ? (ql.explanation || '') : '';
      if (ses.mode === 'practice' && ql && !ses.revealed[ql.id]) {
        h += '<div class="sp-hint">提交本题后再看解题思路。</div>';
      } else if (ex) {
        h += '<div class="sp-content">' + esc(ex).replace(/\n/g, '<br>') + '</div>';
      } else {
        h += '<div class="sp-hint">这道题题库没有提供解析。可以试试划词「解析这句」。</div>';
      }
    } else if (sideState.tab === 'gram') {
      // 语法专题：从当前材料原文里挑出典型句式
      var pg = currentPaper().passages && currentPaper().passages[q ? q.passageId : ''];
      var tx = pg ? (pg.transcript || pg.text || '') : '';
      var pts = [];
      if (/\bwhich\b|\bthat\b/.test(tx)) pts.push(['定语从句', '材料里出现了 which / that 引导的定语从句，注意先行词和从句的关系。']);
      if (/\bnot only\b|\bbut also\b/i.test(tx)) pts.push(['并列结构', 'not only ... but also ... 前后成分要对齐。']);
      if (/\bhaving\b|\bbeing\b/.test(tx)) pts.push(['分词结构', '现在分词短语常作状语或后置定语。']);
      if (/\bto\b\s+\w+\s+\w+/.test(tx)) pts.push(['不定式', 'to do 可能表示目的、结果或修饰名词。']);
      if (!pts.length) pts.push(['暂无标记', '这篇材料没有识别到典型语法点。']);
      pts.forEach(function (pt) {
        h += '<div class="sp-sec"><div class="sp-sec-t">' + pt[0] + '</div><div class="sp-hint">' + pt[1] + '</div></div>';
      });
    }

    h += '</div>';
    box.innerHTML = h;
    if (sideState.open) box.hidden = false;
  }

  function fmtDate(ts) {
    if (!ts) return '—';
    var d = new Date(ts);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }

  /** 面板事件 */
  function bindSidePanel() {
    var box = document.getElementById('sidePanel');
    if (!box || box.__bound) return;
    box.__bound = true;
    box.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-sp]') : null;
      if (t) {
        var k = t.getAttribute('data-sp');
        if (k === 'close') { box.hidden = true; sideState.open = false; return; }
        sideState.tab = k;
        renderSidePanel();
        return;
      }
      var go = e.target.closest ? e.target.closest('[data-sp-go]') : null;
      if (go) {
        var idx = Number(go.getAttribute('data-sp-go'));
        if (idx >= 0) {
          goTo(idx);
          setTimeout(function () {
            try { renderSidePanel(); } catch (e) { }
          }, 260);
        }
        return;
      }
      var act = e.target.closest ? e.target.closest('[data-sp-act]') : null;
      if (act) {
        var a = act.getAttribute('data-sp-act');
        if (a === 'fav') {
          var paper = currentPaper();
          if (paper) toggleFav(paper.questions[ses.idx]);
        } else if (a === 'wrong') {
          showView('wrong');
        } else if (a === 'clearwrong') {
          clearMasteredWrong(currentPaper() ? currentPaper().id : '');
          renderSidePanel();
        } else if (a === 'note') {
          var anchor = document.querySelector('#markCard');
          if (anchor) anchor.scrollIntoView({ block: 'center' });
          else toast('标记列表在首页');
        } else if (a === 'trace') {
          toast('你在这一篇的浏览足迹会随刷题记录保留');
        }
      }
    });
  }

  /** 打开面板（顶栏按钮调用） */
  function toggleSidePanel() {
    var box = document.getElementById('sidePanel');
    if (!box) return;
    if (sideState.open) {
      sideState.open = false;
      box.hidden = true;
    } else {
      sideState.open = true;
      renderSidePanel();
      box.hidden = false;
    }
  }

  /* ------------------------------ 题目区 ------------------------------ */
  function countText(text, type) {
    var st = X.textStat(text);
    if (!st.words && !st.chars) return '尚未输入';
    if (type === 'writing') return '已写 ' + st.words + ' 词';
    return '已写 ' + st.words + ' 词 / ' + st.chars + ' 字符';
  }

  function optBtnHTML(kind, letter, text, picked, answer, revealed) {
    var cls = kind + ' opt-btn';
    var status = '';
    if (revealed) {
      if (letter === answer) { cls += ' good'; status = '正确答案'; }
      else if (picked === letter) { cls += ' bad'; status = '选错'; }
      else cls += ' dim';
    } else if (picked === letter) {
      cls += ' sel';
      status = '已选';
    }
    return '<button type="button" class="' + cls + '" data-act="pick" data-v="' + letter + '" aria-pressed="' + (picked === letter ? 'true' : 'false') + '" aria-keyshortcuts="' + letter + '"' + (revealed ? ' disabled' : '') + '>'
      + '<span class="ltr">' + letter + '</span>' + (text ? '<span class="otx">' + esc(text) + '</span>' : '')
      + (status ? '<span class="option-status">' + status + '</span>' : '') + '</button>';
  }

  function feedbackHTML(paper, q, picked) {
    if (ses.mode === 'analysis') {
      var h = '<div class="fb ans" role="status" aria-live="polite">';
      h += '<div class="fb-title">正确答案 <b class="ans-letter">' + esc(q.answer || '—') + '</b><span class="fb-right">本题满分 ' + fmtScore(X.fullScore(q, paper.level)) + ' 分</span></div>';
      h += '<div class="fb-exp' + (q.explanation ? '' : ' muted') + '">' + (q.explanation ? '<span class="lbl">解析</span>' + esc(q.explanation) : '这道题暂无解析。') + '</div>';
      h += '</div>';
      return h;
    }
    var ok = picked === q.answer;
    var auto = !!studyPrefs.autoNextAfterSubmit;
    var h = '<div class="fb ' + (ok ? 'ok' : 'bad') + '" role="status" aria-live="polite">';
    if (auto) h += '<span class="fb-autonext" aria-hidden="true"><i></i></span>';
    h += '<div class="fb-title">' + (ok ? '回答正确' : '回答错误')
      + '<span class="fb-right">正确答案 <b>' + esc(q.answer) + '</b>' + (ok ? ' · +' + fmtScore(X.fullScore(q, paper.level)) + ' 分' : '')
      + (auto ? '<span class="fb-autonext-tip" aria-hidden="true">即将进入下一题…</span>' : '') + '</span></div>';
    h += '<div class="fb-exp' + (q.explanation ? '' : ' muted') + '">' + (q.explanation ? esc(q.explanation) : '这道题暂无解析。') + '</div>';
    h += '</div>';
    return h;
  }

  function bandPickerHTML(qid, cur) {
    var h = '<div class="band-row"><span class="band-label">自评档次（可选）</span><div class="band-btns">';
    X.BANDS.forEach(function (b) {
      h += '<button type="button" class="bbtn' + (Number(cur) === b.v ? ' on' : '') + '" data-act="band" data-q="' + esc(qid) + '" data-v="' + b.v + '" title="' + esc(b.desc) + '" aria-pressed="' + (Number(cur) === b.v ? 'true' : 'false') + '">' + esc(b.label) + '</button>';
    });
    h += '</div></div><div class="band-hint">' + (cur != null ? '再点一次可取消自评' : '对照参考答案给自己选一个档次，按 15 分制折算进 710 分制') + '</div>';
    return h;
  }

  function refAnswerHTML(q) {
    var h = '<div class="fb-title">参考答案</div>';
    h += '<div class="ref-box">' + (q.answer ? esc(q.answer) : '<i class="muted">（未提供参考答案）</i>') + '</div>';
    if (q.explanation) h += '<div class="fb-exp"><span class="lbl">解析</span>' + esc(q.explanation) + '</div>';
    return h;
  }

  function questionBoxHTML(paper, q) {
    var info = X.infoOf(q);
    var gcls = GROUP_CLASS[info.group] || 'g-read';
    var ans = ses.answers[q.id];
    var analysis = ses.mode === 'analysis';
    var revealed = analysis || (ses.mode === 'practice' && !!ses.revealed[q.id]);

    var h = '<div class="q-head">';
    h += '<span class="q-no">' + displayNo(q, ses.idx) + '</span>';
    h += '<span class="tbadge ' + gcls + '">' + esc(info.label) + '</span>';
    h += '<span class="q-score">' + fmtScore(X.fullScore(q, paper.level)) + ' 分</span>';
    if (info.choice && !revealed && ses.mode !== 'mock') {
      var _lv = (hintState[q.id] || {}).level || 0;
      h += '<button type="button" class="hint-toggle' + (_lv ? ' on' : '') + '" data-hint-toggle="' + esc(q.id) + '">'
        + '<span class="ht-ico">?</span>提示' + (_lv ? '<em>L' + _lv + '</em>' : '') + '</button>';
    }
    h += '</div>';

    if (info.choice) {
      var picked = (!analysis && ans && ans.picked) ? ans.picked : '';
      var isCloze = q.type === 'reading_cloze';
      var stem = q.stem || (isCloze ? '选出第 ' + (q.number != null ? q.number : '') + ' 空最合适的词，每个词最多用一次。' : '');
      if (stem) h += '<div class="q-stem">' + esc(stem) + '</div>';

      if (isCloze) {
        var words = (paper.optionSets && paper.optionSets[q.optionSet]) || [];
        h += '<div class="wgrid" role="group" aria-label="词库">' + words.map(function (w, i) {
          return optBtnHTML('wopt', String.fromCharCode(65 + i), w, picked, q.answer, revealed);
        }).join('') + '</div>';
        if (!words.length) h += '<div class="muted">这道题引用的词库为空。</div>';
      } else if (q.type === 'reading_matching') {
        var letters = X.paragraphLetters((paper.passages[q.passageId] || {}).text);
        if (!letters.length) letters = 'ABCDEFGHIJKLMNO'.split('');
        h += '<div class="lgrid" role="group" aria-label="段落字母">' + letters.map(function (L) {
          return optBtnHTML('lopt', L, '', picked, q.answer, revealed);
        }).join('') + '</div><div class="lgrid-hint">' + ((analysis || revealed) ? '绿色为正确段落' : '点击段落字母作答') + '</div>';
      } else {
        h += '<div class="olist" role="group" aria-label="选项">' + (q.options || []).map(function (o, i) {
          return optBtnHTML('opt', String.fromCharCode(65 + i), o, picked, q.answer, revealed);
        }).join('') + '</div>';
      }

      // 提示区：所有选择题类型都挂（选择/词库/段落匹配）；考试模式不提供提示
      if (!revealed && ses.mode !== 'mock') {
        h += '<div data-hint-holder>' + renderHintBox(q) + '</div>';
      }

      if (revealed) h += feedbackHTML(paper, q, picked);
      if (ses.mode === 'practice') {
        if (!revealed) {
          var hasSel = !!(ans && ans.picked);
          h += '<div class="sub-bar"><button type="button" class="btn primary" data-act="submitPick"'
            + (hasSel ? '' : ' disabled') + '>提交答案</button>'
            + '<span class="sub-hint">选好后提交判定；提交后将显示解析并锁定本题</span></div>';
        } else {
          var lastQ = ses.idx >= paper.questions.length - 1;
          h += '<div class="sub-bar"><button type="button" class="btn primary" data-act="'
            + (lastQ ? 'finish' : 'next') + '">'
            + (lastQ ? (ses.wrongMode ? '完成重练' : (ses.specialMode ? '完成专项' : '完成练习')) : '下一题')
            + '</button></div>';
        }
      }
      return h;
    }

    /* 写作 / 翻译 */
    if (analysis) {
      var ah = '';
      if (q.stem) ah += '<div class="q-stem">' + esc(q.stem) + '</div>';
      ah += '<div class="fb neutral">';
      ah += '<div class="fb-title">' + (q.type === 'writing' ? '参考范文' : '参考译文') + '</div>';
      ah += '<div class="ref-box">' + (q.answer ? esc(q.answer) : '<i class="muted">（未提供参考答案）</i>') + '</div>';
      ah += '<div class="fb-exp' + (q.explanation ? '' : ' muted') + '">' + (q.explanation ? '<span class="lbl">解析</span>' + esc(q.explanation) : '这道题暂无解析。') + '</div>';
      ah += '</div>';
      return h + ah;
    }
    var text = ans && ans.text ? ans.text : '';
    if (q.stem) h += '<div class="q-stem">' + esc(q.stem) + '</div>';
    h += '<textarea id="subText" class="ta" rows="' + (q.type === 'writing' ? 12 : 7) + '" placeholder="'
      + (q.type === 'writing' ? '在这里写下你的作文（四级建议 120–180 词，六级建议 150–200 词）…' : '在这里写下你的英文译文…')
      + '"' + (revealed ? ' readonly' : '') + '>' + esc(text) + '</textarea>';
    h += '<div class="ta-meta"><span id="wordCount">' + countText(text, q.type) + '</span><span class="hint">'
      + (revealed ? '已提交，参考答案见下方' : (ses.mode === 'mock' ? '交卷后可对照参考答案并自评' : '写完后点下方按钮查看参考答案'))
      + '</span></div>';
    if (ses.mode === 'practice' && !revealed) {
      h += '<div><button type="button" class="btn primary" data-act="submitSub">提交并查看参考答案</button></div>';
    }
    if (revealed) {
      h += '<div class="fb neutral">' + refAnswerHTML(q) + bandPickerHTML(q.id, ses.bands[q.id]) + '</div>';
    }
    return h;
  }

  /* ------------------------------ 答题卡 ------------------------------ */
  /* 分区模型：
   *   真题 / 解析  → 部分（写作/听力/阅读/翻译）→ 题型
   *   专项          → 题型 → 来源场次（q.id 前缀 "原卷id#原题id"）
   *   错题重练      → 来源卷 → 题型
   * 分组键全部由 q.type / q.id 推导，不改题库 schema、会话与判分。
   * 跳转仍使用原始索引 data-i，jump 处理不变。 */
  var sheetReturnFocus = null;
  var sheetFilter = 'all';   // 'all' | 'todo' | 'wrong'，仅本次会话有效（不落盘）
  var sheetModel = null;     // 当前弹层的分区模型
  var sheetOpen = null;      // 本次弹层内手动展开/折叠：{ grpKey: bool }
  var sheetScrollRaf = 0;

  function resetSheetFilter() { sheetFilter = 'all'; }

  function sheetKindOf(paper) {
    if (paper && paper.__special) return 'special';
    if (paper && paper.__wrong) return 'wrong';
    return 'paper';
  }

  /** 虚拟卷（专项 / 错题重练）题目 id 形如 "原卷id#原题id" */
  function sheetSourceKey(q) {
    var s = String((q && q.id) || '');
    var k = s.indexOf('#');
    return k > 0 ? s.slice(0, k) : '';
  }

  function sheetShortPaperLabel(p) {
    if (!p) return '';
    var y = Number(p.year);
    var ys = (y > 0 ? ('0' + (y % 100)).slice(-2) : '') + '年';
    var lv = p.level === 'CET6' ? '六级' : '四级';
    return ys + (Number(p.month) || '') + '月' + lv + '第' + (Number(p.set) || 1) + '套';
  }

  function sheetBankMap() {
    var m = {};
    if (bank && Array.isArray(bank.papers)) {
      bank.papers.forEach(function (p) { if (p && p.id != null) m[String(p.id)] = p; });
    }
    return m;
  }

  /** 练习模式以「已提交」为已作答口径；考试 / 解析沿用已选或已填 */
  function sheetItemDone(q) {
    if (!ses) return false;
    var a = ses.answers[q.id];
    if (ses.mode === 'practice') {
      if (!ses.revealed[q.id]) return false;
      return X.isChoice(q) ? !!(a && a.picked) : !!(a && String(a.text || '').trim());
    }
    return X.isChoice(q) ? !!(a && a.picked) : !!(a && String(a.text || '').trim());
  }

  /** 与旧答题卡状态类完全同源：'' | 'done' | 'right' | 'wrong' */
  function sheetItemState(q) {
    if (ses.mode === 'analysis') return '';
    var a = ses.answers[q.id];
    if (ses.mode === 'practice') {
      if (!sheetItemDone(q)) return '';   // 已选未提交按未答统计
      if (X.isChoice(q)) return (a && a.picked === q.answer) ? 'right' : 'wrong';
      return 'done';
    }
    return sheetItemDone(q) ? 'done' : '';
  }

  function buildSheetModel(paper) {
    var qs = (paper && Array.isArray(paper.questions)) ? paper.questions : [];
    var kind = sheetKindOf(paper);
    var srcMap = kind === 'paper' ? null : sheetBankMap();
    var srcLabel = {};
    function sourceName(pid) {
      if (Object.prototype.hasOwnProperty.call(srcLabel, pid)) return srcLabel[pid];
      var p = srcMap ? srcMap[pid] : null;
      srcLabel[pid] = p ? sheetShortPaperLabel(p) : ('来源卷 ' + (pid || '未知'));
      return srcLabel[pid];
    }
    var model = { kind: kind, qs: qs, states: [], sections: [], total: qs.length, answered: 0, current: null };
    var secMap = {};
    function section(key, name) {
      if (!secMap[key]) {
        var s = { key: 's' + model.sections.length, name: name, groups: [], gmap: {}, total: 0, answered: 0, right: 0, wrong: 0 };
        secMap[key] = s;
        model.sections.push(s);
      }
      return secMap[key];
    }
    function group(sec, key, name) {
      if (!sec.gmap[key]) {
        var g = { key: sec.key + '-g' + sec.groups.length, name: name, items: [], total: 0, answered: 0, right: 0, wrong: 0 };
        sec.gmap[key] = g;
        sec.groups.push(g);
      }
      return sec.gmap[key];
    }
    qs.forEach(function (q, i) {
      var info = X.infoOf(q);
      var sec, grp;
      if (kind === 'paper') {
        var sg = info.group || '阅读';
        sec = section(sg, sg);
        grp = group(sec, String(q.type || info.label), info.short || info.label);
      } else if (kind === 'special') {
        sec = section(String(q.type || info.label), info.label);
        var sp = sheetSourceKey(q);
        grp = group(sec, sp || '_unknown', sourceName(sp));
      } else {
        var wp = sheetSourceKey(q);
        sec = section(wp || '_unknown', sourceName(wp));
        grp = group(sec, String(q.type || info.label), info.short || info.label);
      }
      var st = sheetItemState(q);
      var done = ses.mode !== 'analysis' && sheetItemDone(q);
      model.states[i] = st;
      if (done) model.answered++;
      grp.items.push(i); grp.total++;
      sec.total++;
      if (done) { grp.answered++; sec.answered++; }
      if (st === 'right') { grp.right++; sec.right++; }
      if (st === 'wrong') { grp.wrong++; sec.wrong++; }
      if (i === ses.idx) model.current = { sec: sec, grp: grp };
    });
    if (!model.current && model.sections.length) {
      var s0 = model.sections[0];
      model.current = { sec: s0, grp: s0.groups[0] || null };
    }
    return model;
  }

  function sheetFilterAllowed(f) {
    if (f === 'all' || f === 'todo') return true;
    if (f === 'wrong') return !!(ses && ses.mode === 'practice' && !ses.wrongMode);
    return false;
  }

  /** 按当前筛选返回可见分区 / 分组 / 题号索引 */
  function sheetVisible(model, filter) {
    var out = [];
    model.sections.forEach(function (sec) {
      var gs = [];
      sec.groups.forEach(function (g) {
        var items = [];
        if (filter === 'all') items = g.items;
        else {
          g.items.forEach(function (i) {
            var st = model.states[i];
            if (filter === 'todo' && st === '') items.push(i);
            else if (filter === 'wrong' && st === 'wrong') items.push(i);
          });
        }
        if (items.length) gs.push({ grp: g, items: items });
      });
      if (gs.length) out.push({ sec: sec, groups: gs });
    });
    return out;
  }

  function sheetGroupDefaultOpen(model, grp) {
    if (sheetFilter !== 'all') return true;          // 筛选结果全部展开，直接见匹配题号
    if (model.kind === 'paper') return true;          // 真题 / 解析：全部展开
    return !!(model.current && model.current.grp === grp);  // 专项 / 错题：仅当前组
  }
  function sheetGroupIsOpen(model, grp) {
    if (sheetOpen && Object.prototype.hasOwnProperty.call(sheetOpen, grp.key)) return !!sheetOpen[grp.key];
    return sheetGroupDefaultOpen(model, grp);
  }
  function sheetSetGroupOpen(grpKey, open) {
    if (!sheetOpen) sheetOpen = {};
    sheetOpen[grpKey] = !!open;
  }

  function sheetGroupMeta(grp, shown, filter) {
    if (ses.mode === 'analysis') return '共 ' + grp.total + ' 题';
    var s = filter === 'all'
      ? ('已答 ' + grp.answered + '/' + grp.total)
      : ('匹配 ' + shown + ' 题 · 共 ' + grp.total + ' 题');
    if (ses.mode === 'practice') s += ' · 对 ' + grp.right + ' · 错 ' + grp.wrong;
    return s;
  }
  function sheetSecMeta(sec, shown, filter) {
    if (ses.mode === 'analysis') return '共 ' + sec.total + ' 题';
    if (filter === 'all') return '共 ' + sec.total + ' 题 · 已答 ' + sec.answered;
    return '显示 ' + shown + ' / 共 ' + sec.total + ' 题';
  }

  function sheetItemsHTML(model, items) {
    var h = '';
    items.forEach(function (i) {
      var q = model.qs[i];
      var st = model.states[i];
      var cls = '';
      if (ses.mode !== 'analysis' && st) cls = st === 'done' ? ' done' : (' ' + st);
      if (i === ses.idx) cls += ' cur';
      h += '<button type="button" class="snum' + cls + '" data-act="jump" data-i="' + i + '" title="' + esc(X.infoOf(q).label) + '">' + displayNo(q, i) + '</button>';
    });
    return h;
  }

  function sheetTabsHTML(model, vis) {
    if (!vis.length) return '';
    var h = '<nav class="sheet-tabs" aria-label="题目分区">';
    vis.forEach(function (v) {
      var on = !!(model.current && model.current.sec === v.sec);
      h += '<button type="button" class="sheet-tab' + (on ? ' on' : '') + '" data-act="sheetTab" data-sec="' + v.sec.key + '" aria-current="' + (on ? 'true' : 'false') + '">' + esc(v.sec.name) + '</button>';
    });
    return h + '</nav>';
  }

  function sheetFiltersHTML() {
    if (ses.mode === 'analysis') return '';
    var opts = [['all', '全部'], ['todo', '未答']];
    if (sheetFilterAllowed('wrong')) opts.push(['wrong', '错题']);
    var h = '<div class="sheet-filters" role="group" aria-label="按作答状态筛选">';
    opts.forEach(function (o) {
      h += '<button type="button" class="sf-chip" data-act="sheetFilter" data-f="' + o[0] + '" aria-pressed="' + (sheetFilter === o[0] ? 'true' : 'false') + '">' + o[1] + '</button>';
    });
    return h + '</div>';
  }

  function openSheet() {
    cancelAutoNext();
    var paper = currentPaper();
    if (!paper) return;
    sheetReturnFocus = document.activeElement;
    if (sheetFilter !== 'all' && !sheetFilterAllowed(sheetFilter)) sheetFilter = 'all';
    sheetModel = buildSheetModel(paper);
    sheetOpen = null;
    el.sheet.innerHTML = sheetHTML(paper);
    el.sheet.hidden = false;
    sheetAfterOpen();
  }
  function closeSheet() {
    var wasOpen = !el.sheet.hidden;
    el.sheet.hidden = true;
    el.sheet.innerHTML = '';
    sheetModel = null;
    sheetOpen = null;
    // 关闭后把焦点还给打开它的按钮
    if (wasOpen && sheetReturnFocus && document.contains(sheetReturnFocus)) {
      try { sheetReturnFocus.focus({ preventScroll: true }); } catch (e) { }
    }
    sheetReturnFocus = null;
  }
  function sheetAfterOpen() {
    var cur = el.sheet.querySelector('.snum.cur');
    var scroll = el.sheet.querySelector('.sheet-scroll');
    if (cur && scroll) {
      var y = cur.offsetTop - Math.max(0, (scroll.clientHeight - cur.offsetHeight) / 2);
      scroll.scrollTop = Math.max(0, y);
    }
    syncSheetActiveTab();
    // 焦点移入弹层：优先当前题；被筛选隐藏时退到分区条 / 组头
    var first = cur
      || el.sheet.querySelector('.sheet-tab')
      || el.sheet.querySelector('.sheet-grp-head')
      || el.sheet.querySelector('.sf-chip')
      || el.sheet.querySelector('button');
    if (first) { try { first.focus({ preventScroll: true }); } catch (e) { try { first.focus(); } catch (e2) { } } }
  }

  function sheetFindVisibleGroup(grpKey) {
    var found = null;
    sheetVisible(sheetModel, sheetFilter).forEach(function (v) {
      v.groups.forEach(function (x) { if (x.grp.key === grpKey) found = x; });
    });
    return found;
  }

  /** 折叠时清空题号 DOM（不保留在 DOM 中，避免 Tab 焦点循环落到隐藏按钮） */
  function sheetApplyGroupState(grpKey, open) {
    if (!sheetModel) return;
    var head = el.sheet.querySelector('.sheet-grp-head[data-grp="' + grpKey + '"]');
    var body = el.sheet.querySelector('[data-grp-body="' + grpKey + '"]');
    if (head) head.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!body) return;
    if (open) {
      var x = sheetFindVisibleGroup(grpKey);
      body.innerHTML = x ? sheetItemsHTML(sheetModel, x.items) : '';
      body.hidden = !body.innerHTML;
    } else {
      body.hidden = true;
      body.innerHTML = '';
    }
  }

  function sheetToggleGroup(grpKey) {
    if (!sheetModel || !grpKey) return;
    var x = sheetFindVisibleGroup(grpKey);
    if (!x) return;
    var next = !sheetGroupIsOpen(sheetModel, x.grp);
    sheetSetGroupOpen(grpKey, next);
    sheetApplyGroupState(grpKey, next);
  }

  function paintSheet() {
    var paper = currentPaper();
    if (!paper || !sheetModel) return;
    el.sheet.innerHTML = sheetHTML(paper);
    var scroll = el.sheet.querySelector('.sheet-scroll');
    if (scroll) scroll.scrollTop = 0;
    syncSheetActiveTab();
  }

  function sheetSetFilter(f) {
    if (!sheetFilterAllowed(f)) f = 'all';
    sheetFilter = f;
    sheetOpen = null;
    paintSheet();
    var chip = el.sheet.querySelector('.sf-chip[data-f="' + f + '"]');
    if (chip) { try { chip.focus({ preventScroll: true }); } catch (e) { } }
  }

  function sheetSetActiveTab(secKey) {
    var tabs = el.sheet.querySelectorAll('.sheet-tab');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-sec') === secKey;
      if (on) tabs[i].classList.add('on'); else tabs[i].classList.remove('on');
      tabs[i].setAttribute('aria-current', on ? 'true' : 'false');
      if (on && tabs[i].parentNode) {
        var bar = tabs[i].parentNode;
        var tr = tabs[i].getBoundingClientRect(), br = bar.getBoundingClientRect();
        var l = tr.left - br.left + bar.scrollLeft, r = l + tr.width;
        if (l < bar.scrollLeft) bar.scrollLeft = l;
        else if (r > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = r - bar.clientWidth;
      }
    }
  }

  function syncSheetActiveTab() {
    if (!sheetModel || el.sheet.hidden) return;
    var scroll = el.sheet.querySelector('.sheet-scroll');
    if (!scroll) return;
    var secs = scroll.querySelectorAll('.sheet-sec');
    if (!secs.length) return;
    var y = scroll.scrollTop + 20;
    var active = secs[0].getAttribute('data-sec');
    for (var i = 0; i < secs.length; i++) {
      if (secs[i].offsetTop <= y) active = secs[i].getAttribute('data-sec');
    }
    if (scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 2) active = secs[secs.length - 1].getAttribute('data-sec');
    sheetSetActiveTab(active);
  }

  function sheetOnTab(secKey) {
    if (!sheetModel) return;
    var model = sheetModel;
    var vis = sheetVisible(model, sheetFilter);
    var target = null;
    for (var i = 0; i < vis.length; i++) { if (vis[i].sec.key === secKey) { target = vis[i]; break; } }
    if (!target) return;
    var anyOpen = false;
    target.groups.forEach(function (x) { if (sheetGroupIsOpen(model, x.grp)) anyOpen = true; });
    if (!anyOpen && target.groups.length) {
      var gk = target.groups[0].grp.key;
      sheetSetGroupOpen(gk, true);
      sheetApplyGroupState(gk, true);
    }
    var scroll = el.sheet.querySelector('.sheet-scroll');
    var secEl = scroll && scroll.querySelector('.sheet-sec[data-sec="' + secKey + '"]');
    if (!scroll || !secEl) return;
    var y = Math.max(0, secEl.offsetTop - 2);
    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    // 跨分区距离大时直接定位，避免长距离平滑滚动导致「点了还在路上」
    var far = Math.abs(y - scroll.scrollTop) > Math.max(600, Math.round(scroll.clientHeight * 1.5));
    if (scroll.scrollTo) {
      try { scroll.scrollTo({ top: y, behavior: (reduce || far) ? 'auto' : 'smooth' }); } catch (e) { scroll.scrollTop = y; }
    } else {
      scroll.scrollTop = y;
    }
    sheetSetActiveTab(secKey);
    var focusEl = secEl.querySelector('.snum.cur') || secEl.querySelector('.sheet-grp-head');
    if (focusEl) { try { focusEl.focus({ preventScroll: true }); } catch (e) { } }
  }

  // 滚动滚动区时同步高亮分区条（scroll 不冒泡，使用捕获阶段）
  el.sheet.addEventListener('scroll', function (e) {
    if (!e.target || !e.target.classList || !e.target.classList.contains('sheet-scroll')) return;
    if (sheetScrollRaf) return;
    var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 60); };
    sheetScrollRaf = raf(function () { sheetScrollRaf = 0; syncSheetActiveTab(); });
  }, true);

  function sheetHTML(paper) {
    var qs = paper.questions;
    var analysis = ses.mode === 'analysis';
    var title = analysis ? '题目导航' : '答题卡';
    var model = sheetModel || buildSheetModel(paper);
    if (sheetFilter !== 'all' && !sheetFilterAllowed(sheetFilter)) sheetFilter = 'all';
    var vis = sheetVisible(model, sheetFilter);
    var h = '<div class="modal-card sheet-card" role="dialog" aria-modal="true" aria-label="' + title + '">';
    h += '<div class="modal-head"><b>' + title + '</b><button type="button" class="x" data-act="closeSheet" aria-label="关闭">×</button></div>';
    var tabs = sheetTabsHTML(model, vis);
    var filters = sheetFiltersHTML();
    if (tabs || filters) h += '<div class="sheet-tools">' + tabs + filters + '</div>';
    h += '<div class="sheet-scroll">';
    if (!vis.length) {
      h += '<div class="sheet-empty"><p>当前筛选下没有题目</p><button type="button" class="btn ghost sm" data-act="sheetFilter" data-f="all">回到全部</button></div>';
    } else {
      vis.forEach(function (v) {
        var shown = 0;
        v.groups.forEach(function (x) { shown += x.items.length; });
        h += '<section class="sheet-sec" data-sec="' + v.sec.key + '">';
        h += '<div class="sheet-sec-head"><span class="sheet-sec-name">' + esc(v.sec.name) + '</span>'
          + '<span class="sheet-sec-meta">' + esc(sheetSecMeta(v.sec, shown, sheetFilter)) + '</span></div>';
        v.groups.forEach(function (x) {
          var g = x.grp, open = sheetGroupIsOpen(model, g);
          var bodyId = 'sheet-body-' + g.key;
          h += '<div class="sheet-grp">';
          h += '<button type="button" class="sheet-grp-head" data-act="sheetGrp" data-grp="' + g.key + '" aria-expanded="' + (open ? 'true' : 'false') + '" aria-controls="' + bodyId + '">'
            + '<span class="sgh-name">' + esc(g.name) + '</span>'
            + '<span class="sgh-meta">' + esc(sheetGroupMeta(g, x.items.length, sheetFilter)) + '</span>'
            + '<span class="sgh-arrow" aria-hidden="true"></span></button>';
          h += '<div class="sheet sheet-grp-body" id="' + bodyId + '" data-grp-body="' + g.key + '"' + (open ? '' : ' hidden') + '>'
            + (open ? sheetItemsHTML(model, x.items) : '') + '</div>';
          h += '</div>';
        });
        h += '</section>';
      });
    }
    h += '</div>';
    if (analysis) {
      h += '<div class="sheet-legend"><span>解析模式不用作答，点题号可直接跳到想看的题，全部题目都展示答案与解析</span></div>';
      h += '<div class="modal-foot"><span class="sheet-info">共 ' + qs.length + ' 题</span>';
      h += '<button type="button" class="btn primary" data-act="closeSheet">继续看解析</button></div>';
      h += '</div>';
      return h;
    }
    if (ses.mode === 'practice') {
      h += '<div class="sheet-legend"><span><i style="background:#2E6E4E;border-color:#2E6E4E"></i>答对</span><span><i style="background:#A53B32;border-color:#A53B32"></i>答错</span><span><i style="background:#DDEDE3;border-color:#AFCABA"></i>已作答</span><span><i></i>未作答</span></div>';
    } else {
      h += '<div class="sheet-legend"><span><i style="background:#DDEDE3;border-color:#AFCABA"></i>已作答</span><span><i></i>未作答</span><span>点击题号可跳转</span></div>';
    }
    h += '<div class="modal-foot"><span class="sheet-info">已答 ' + model.answered + ' / ' + qs.length + '</span>';
    h += '<button type="button" class="btn primary" data-act="finish">' + (ses.mode === 'mock' ? '交卷' : '完成练习') + '</button></div>';
    h += '</div>';
    return h;
  }

  /* ================================================================== *
   * 作答操作
   * ================================================================== */
  /* ================================================================== *
   * A · 提交后自动进入下一题（设置项 autoNextAfterSubmit，默认关闭）
   *   仅练习 / 专项 / 错题重练的选择题、已提交、非末题；答对停 0.8s、答错停 1.6s。
   *   用户介入（按键 / 指向反馈卡 / 点别处 / 切标签页 / 开弹层 / 开批注）都会取消这一次自动跳。
   * ================================================================== */
  function autoNextAllowed() {
    if (!ses || !studyPrefs.autoNextAfterSubmit) return false;
    if (ses.mode !== 'practice') return false;   // 含专项 / 错题重练
    var paper = currentPaper();
    if (!paper || ses.idx >= paper.questions.length - 1) return false;
    var q = paper.questions[ses.idx];
    if (!q || !X.isChoice(q) || !ses.revealed[q.id]) return false;
    if (el.sheet && !el.sheet.hidden) return false;
    if (el.wcard && !el.wcard.hidden) return false;
    if (document.body.classList.contains('ink-on')) return false;
    return true;
  }

  function cancelAutoNext() {
    if (!ui.autoPend) return;
    clearTimeout(ui.autoTimer);
    ui.autoTimer = null;
    ui.autoPend = null;
    var fb = el.qbox && el.qbox.querySelector('.fb');
    if (fb) fb.classList.remove('has-autonext');
  }

  function scheduleAutoNext(ok, qid) {
    cancelAutoNext();
    if (!autoNextAllowed()) return;
    var delay = ok ? 800 : 1600;
    ui.autoPend = { qid: qid };
    ui.autoTimer = setTimeout(function () {
      var pend = ui.autoPend;
      ui.autoTimer = null;
      ui.autoPend = null;
      if (!pend || pend.qid !== qid || !ses) return;
      if (!autoNextAllowed()) return;
      goTo(ses.idx + 1, true);
    }, delay);
    var fb = el.qbox && el.qbox.querySelector('.fb');
    if (fb) {
      fb.classList.add('has-autonext');
      fb.style.setProperty('--autonext-ms', delay + 'ms');
      fb.addEventListener('pointerenter', cancelAutoNext);
    }
  }

  /* ================================================================== *
   * B · 键盘提示：只在桌面精细指针设备上出现；首次作答 / 点「知道了」/ 10 秒后不再出现
   * ================================================================== */
  function kbdTipEligible() {
    try {
      if (!window.matchMedia || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return false;
      if (localStorage.getItem('cet_kbd_tip_v1') === '1') return false;
    } catch (e) { return false; }
    return true;
  }
  function removeKbdTip(markSeen) {
    if (ui.kbdTipTimer) { clearTimeout(ui.kbdTipTimer); ui.kbdTipTimer = null; }
    var t = document.getElementById('kbdTip');
    if (t && t.parentNode) t.parentNode.removeChild(t);
    if (markSeen) { try { localStorage.setItem('cet_kbd_tip_v1', '1'); } catch (e) { } }
  }
  function dismissKbdTip() { removeKbdTip(true); }
  function maybeShowKbdTip() {
    if (document.getElementById('kbdTip')) return;
    if (!kbdTipEligible()) return;
    var nav = el.nav;
    if (!nav || !nav.parentNode) return;
    var tip = document.createElement('div');
    tip.id = 'kbdTip';
    tip.className = 'kbd-tip';
    tip.setAttribute('role', 'note');
    tip.innerHTML = '<span>键盘：<kbd class="keycap">A</kbd>–<kbd class="keycap">D</kbd> 选答案'
      + ' · <kbd class="keycap">Enter</kbd> 提交'
      + ' · <kbd class="keycap">←</kbd> <kbd class="keycap">→</kbd> 切题</span>'
      + '<button type="button" class="kbd-tip-x">知道了</button>';
    tip.querySelector('.kbd-tip-x').addEventListener('click', function () { cancelAutoNext(); dismissKbdTip(); });
    nav.parentNode.insertBefore(tip, nav);
    ui.kbdTipTimer = setTimeout(function () { removeKbdTip(true); }, 10000);
  }

  /** 选中选项：练习模式只记录草稿，提交后才判定；考试模式行为与之前一致 */
  function selectOption(v) {
    if (!ses || ses.mode === 'analysis') return;
    var paper = currentPaper();
    if (!paper) return;
    var q = paper.questions[ses.idx];
    if (!X.isChoice(q)) return;
    if (ses.mode === 'practice' && ses.revealed[q.id]) return;

    dismissKbdTip();
    ses.answers[q.id] = { picked: v };
    saveSession();
    var hadFocus = focusInside(el.qbox);
    renderQuestionOnly();
    if (ses.mode === 'practice') {
      var sb = el.qbox.querySelector('[data-act="submitPick"]');
      if (sb && hadFocus) { try { sb.focus({ preventScroll: true }); } catch (e) { } }
    } else {
      refocusAfterAnswer(hadFocus);
    }
  }

  /** 练习提交后的判定与错题本结算（原 pick() 的练习分支原样抽出） */
  function settlePracticeVerdict(paper, q, v) {
    if (v === q.answer) {
      if (ses.wrongMode) {
        var rp = String(q.id).split('#')[0], rq = String(q.id).split('#')[1];
        if (removeWrong(rp, rq)) toast('答对了，已从错题本移除');
        else toast('答对了');
      } else if (ses.specialMode) {
        var spp = String(q.id).split('#')[0], spq = String(q.id).split('#')[1];
        if (removeWrong(spp, spq)) toast('答对了，已从错题本移除');
        else toast('答对了');
      } else if (removeWrong(paper.id, q.id)) {
        toast('答对了，已从错题本移除');
      }
    } else {
      if (ses.wrongMode) {
        var wp = String(q.id).split('#')[0], wq = String(q.id).split('#')[1];
        var wk = wrongKey(wp, wq);
        if (rec.wrong[wk]) { rec.wrong[wk].count = (rec.wrong[wk].count || 0) + 1; rec.wrong[wk].at = Date.now(); saveRecords(); }
      } else if (ses.specialMode) {
        // 专项练习的题 id 形如 "原卷id#原题id"：回填到真实试卷的错题本
        var sp = String(q.id).split('#')[0], sq = String(q.id).split('#')[1];
        var srcPaper = findPaper(sp);
        if (srcPaper) {
          var srcQ = null;
          for (var si = 0; si < srcPaper.questions.length; si++) {
            if (String(srcPaper.questions[si].id) === sq) { srcQ = srcPaper.questions[si]; break; }
          }
          if (srcQ) addWrong(srcPaper, srcQ);
        }
      } else {
        addWrong(paper, q);
      }
    }
  }

  /** 提交本题：判定 + 显示解析 + 锁定选项（仅练习 / 专项 / 错题重练） */
  function submitAnswer() {
    if (!ses || ses.mode !== 'practice') return;
    var paper = currentPaper();
    if (!paper) return;
    var q = paper.questions[ses.idx];
    if (!X.isChoice(q)) return;
    var a = ses.answers[q.id];
    if (!(a && a.picked) || ses.revealed[q.id]) return;

    var v = a.picked;
    dismissKbdTip();
    ses.revealed[q.id] = true;
    settlePracticeVerdict(paper, q, v);
    saveSession();

    var hadFocus = focusInside(el.qbox);
    renderQuestionOnly();
    refocusAfterAnswer(hadFocus);
    var fb = el.qbox.querySelector('.fb');
    if (fb) scrollIntoViewSafe(fb, 'nearest');
    scheduleAutoNext(v === q.answer, q.id);
  }

  function submitSub() {
    if (!ses || ses.mode === 'analysis') return;
    var paper = currentPaper();
    if (!paper) return;
    var q = paper.questions[ses.idx];
    if (X.isChoice(q)) return;
    var ta = $('#subText');
    var text = ta ? ta.value : '';
    if (!text.trim()) { toast('先写一点内容再提交'); if (ta) ta.focus(); return; }
    dismissKbdTip();
    ses.answers[q.id] = { text: text };
    ses.revealed[q.id] = true;
    saveSession();
    var hadFocus = focusInside(el.qbox);
    renderQuestionOnly();
    refocusAfterAnswer(hadFocus);
    toast('已显示参考答案，可对照自评');
  }

  function toggleBandExam(qid, v) {
    if (!ses || !qid || ses.mode === 'analysis') return;
    var hadFocus = focusInside(el.qbox);
    if (Number(ses.bands[qid]) === v) delete ses.bands[qid];
    else ses.bands[qid] = v;
    saveSession();
    renderQuestionOnly();
    refocusAfterAnswer(hadFocus);
  }

  function goTo(idx, fromAuto) {
    cancelAutoNext();
    if (!ses) return;
    var paper = currentPaper();
    if (!paper) return;
    if (idx < 0 || idx >= paper.questions.length || idx === ses.idx) return;
    ses.idx = idx;
    if (ses.mode === 'analysis') saveAnaPos(); else saveSession();
    renderExam();
    // 换题：给题目区一个克制的入场（motion.css 里定义；减少动态效果时自动降级为纯淡入）
    var card = document.getElementById('exCard');
    if (card) { card.classList.remove('q-enter'); void card.offsetWidth; card.classList.add('q-enter'); }
    // 自动跳题时把焦点交给新题的第一个选项，键盘可以继续作答
    if (fromAuto) {
      var first = el.qbox && (el.qbox.querySelector('.opt-btn:not([disabled])') || el.qbox.querySelector('textarea'));
      if (first) { try { first.focus({ preventScroll: true }); } catch (e) { } }
    }
    window.scrollTo(0, 0);
  }

  function askFinish() {
    if (!ses || ses.mode === 'analysis') return;
    var paper = currentPaper();
    if (!paper) return;
    var n = paper.questions.length;
    var msg;
    if (ses.mode === 'mock') {
      var unanswered = 0;
      paper.questions.forEach(function (q) {
        var a = ses.answers[q.id];
        if (X.isChoice(q)) { if (!(a && a.picked)) unanswered++; }
        else if (!(a && String(a.text || '').trim())) unanswered++;
      });
      msg = '确定交卷吗？\n已作答 ' + (n - unanswered) + ' / ' + n + ' 题' + (unanswered ? '，未作答 ' + unanswered + ' 题' : '') + '。\n交卷后不能再修改答案。';
    } else {
      // 练习模式：已选未提交 / 已填未提交都按未提交处理，不计分
      var unsubmitted = 0, pickedNotSubmitted = 0;
      paper.questions.forEach(function (q) {
        if (ses.revealed[q.id]) return;
        unsubmitted++;
        var a = ses.answers[q.id];
        if (X.isChoice(q)) { if (a && a.picked) pickedNotSubmitted++; }
        else if (a && String(a.text || '').trim()) pickedNotSubmitted++;
      });
      msg = unsubmitted
        ? '还有 ' + unsubmitted + ' 题未提交' + (pickedNotSubmitted ? '（含 ' + pickedNotSubmitted + ' 题已选未交）' : '') + '，未提交的题目不计分，确定完成练习吗？'
        : '确定完成练习并查看结果吗？';
    }
    if (!window.confirm(msg)) return;
    finishSession(false);
  }

  function finishSession(auto) {
    if (!ses) return;
    var paper = currentPaper();
    if (!paper) { discardSession(); goStart(); return; }
    var wasSpecial = !!ses.specialMode;
    var wasWrong = !!ses.wrongMode;
    stopTimer();
    addSpent();
    pauseAudio();

    var mode = wasSpecial ? 'practice' : ses.mode;
    // 练习模式（含专项 / 错题重练）只对已提交题判分；已选未提交按未作答
    var gradedAnswers = ses.answers;
    if (mode === 'practice') {
      gradedAnswers = {};
      paper.questions.forEach(function (q) {
        if (!ses.revealed[q.id]) return;
        var a = ses.answers[q.id];
        if (a) gradedAnswers[q.id] = a;
      });
    }
    var res = X.grade(paper, gradedAnswers, ses.bands);
    var dur = mode === 'mock'
      ? Math.max(0, Math.min(Math.round((paper.durationMinutes || 125) * 60), Math.round((Date.now() - ses.startedAt) / 1000)))
      : Math.max(0, Math.round(ses.spent || 0));

    if (mode === 'mock') {
      // 交卷时统一结算错题本：答错且已作答的收录，答对的原错题移除
      res.items.forEach(function (it) {
        if (!it.choice || !it.answered) return;
        var q = paper.questions[it.index];
        if (it.correct) removeWrong(paper.id, it.id); else addWrong(paper, q);
      });
    }

    // 专项练习 / 错题重练不写入 history，避免污染正式成绩趋势
    var recId = null;
    if (!wasSpecial && !wasWrong) {
      recId = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      // 保存各题型（听力/阅读/写作/翻译）的正确率，供学习面板统计
      // 旧记录没有 groups 字段时，面板只会统计总数，不会伪造分组数据
      var gSnap = {};
      Object.keys(res.groups || {}).forEach(function (gk) {
        var gv = res.groups[gk];
        gSnap[gk] = {
          answered: gv.choiceAnswered || 0,
          correct: gv.choiceCorrect || 0
        };
      });
      rec.history.push({
        id: recId, p: paper.id, title: paper.title, mode: mode, at: Date.now(), dur: dur,
        earned: res.total.earned, full: res.total.full,
        correct: res.choice.correct, answered: res.choice.answered, choiceTotal: res.choice.total,
        subScored: res.subjective.scored, subTotal: res.subjective.total,
        groups: gSnap
      });
      if (rec.history.length > 200) rec.history = rec.history.slice(-200);
      saveRecords();
      bumpBackupReminder();
    }

    lastResult = {
      paper: paper, mode: mode, res: res, answers: clone(gradedAnswers), bands: clone(ses.bands),
      recId: recId, dur: dur, auto: !!auto,
      special: wasSpecial, specialMeta: wasSpecial ? specialMeta : null,
      wrongMode: wasWrong
    };

    ses = null;
    if (!wasWrong && !wasSpecial) clearSession();
    ui.resultRevealPending = true;
    renderResult();
    showView('result');
    if (auto) toast('考试时间到，已自动交卷');
  }

  /* ================================================================== *
   * 备份提醒：每完成 N 次练习提示一次，可关闭
   * ================================================================== */
  var K_REMIND = 'cet_backup_remind';
  var REMIND_EVERY = 5;

  function loadRemind() {
    try {
      var raw = localStorage.getItem(K_REMIND);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          return { count: Number(o.count) || 0, off: !!o.off, last: Number(o.last) || 0 };
        }
      }
    } catch (e) { /* 忽略 */ }
    return { count: 0, off: false, last: 0 };
  }
  function saveRemind(o) {
    try { localStorage.setItem(K_REMIND, JSON.stringify(o)); } catch (e) { /* 忽略 */ }
  }
  var remind = loadRemind();

  function bumpBackupReminder() {
    if (remind.off) return;
    remind.count = (remind.count || 0) + 1;
    if (remind.count < REMIND_EVERY) { saveRemind(remind); return; }
    remind.count = 0;
    remind.last = Date.now();
    saveRemind(remind);
    showBackupReminder();
  }

  function showBackupReminder() {
    var old = document.getElementById('backupTip');
    if (old) old.remove();
    var d = document.createElement('div');
    d.id = 'backupTip';
    d.className = 'backup-tip';
    d.innerHTML = '<div class="bt-ico" data-icon="save"></div>'
      + '<div class="bt-body"><b>已经做了 ' + REMIND_EVERY + ' 次练习，备份一下吧</b>'
      + '<span>做题记录、错题、生词只存在这台设备的浏览器里，换设备或清缓存会丢失。</span></div>'
      + '<div class="bt-acts">'
      + '<button type="button" class="btn primary sm" data-bt="go">去备份</button>'
      + '<button type="button" class="btn ghost sm" data-bt="later">稍后</button>'
      + '<button type="button" class="btn ghost sm" data-bt="off">不再提醒</button>'
      + '</div>';
    document.body.appendChild(d);
    d.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-bt]') : null;
      if (!t) return;
      var a = t.getAttribute('data-bt');
      if (a === 'go') {
        d.remove();
        restorePending = null;
        renderData();
        showView('data');
      } else if (a === 'off') {
        remind.off = true;
        saveRemind(remind);
        d.remove();
        toast('已关闭备份提醒，可在「备份恢复」页手动备份');
      } else {
        d.remove();
      }
    });
    setTimeout(function () { if (d.parentNode) d.remove(); }, 30000);
  }

  /* ================================================================== *
   * 结果页
   * ================================================================== */
  function reviewOptionsHTML(paper, q, it) {
    var list;
    if (q.type === 'reading_cloze') list = (paper.optionSets && paper.optionSets[q.optionSet]) || [];
    else list = q.options || [];
    if (!list.length) return '';
    var h = '<ul class="rv-opts">';
    list.forEach(function (o, i) {
      var L = String.fromCharCode(65 + i);
      var cls = '', tag = '';
      if (L === q.answer) { cls = 'good'; tag = '正确答案'; }
      else if (it.picked === L) { cls = 'bad'; tag = '你的选择'; }
      h += '<li' + (cls ? ' class="' + cls + '"' : '') + '><b>' + L + '</b><span>' + esc(o) + '</span>' + (tag ? '<em>' + tag + '</em>' : '') + '</li>';
    });
    h += '</ul>';
    return h;
  }

  function reviewItemHTML(paper, it) {
    var q = paper.questions[it.index];
    var info = X.infoOf(q);
    var gcls = GROUP_CLASS[it.group] || 'g-read';
    var cls = it.choice ? (it.answered ? (it.correct ? 'ok' : 'bad') : 'skip') : 'sub';

    var h = '<div class="rv ' + cls + '">';
    h += '<div class="rv-head"><span class="q-no">' + displayNo(q, it.index) + '</span>'
      + '<span class="tbadge ' + gcls + '">' + esc(info.label) + '</span>';
    if (it.choice) {
      h += '<span class="rv-mark">' + (it.correct ? '答对' : (it.answered ? '答错' : '未作答')) + '</span>';
      h += '<span class="rv-ans">你的答案 <b>' + (it.picked ? esc(it.picked) : '—') + '</b> · 正确答案 <b>' + esc(q.answer) + '</b></span>';
    } else {
      var b = it.hasBand ? X.bandOf(it.band) : null;
      h += '<span class="rv-mark">' + (b ? '自评 ' + b.label + ' · ' + fmtScore(it.earned) + ' 分' : '未自评') + '</span>';
    }
    h += '</div>';

    if (q.stem) h += '<div class="rv-stem">' + esc(q.stem) + '</div>';

    if (it.choice) {
      var opts = reviewOptionsHTML(paper, q, it);
      if (opts) h += opts;
    } else {
      h += '<div class="rv-block"><span class="lbl">我的作答</span><div class="rv-text">' + (it.text.trim() ? esc(it.text) : '<i class="muted">（未作答）</i>') + '</div></div>';
      h += '<div class="rv-block"><span class="lbl">参考答案</span><div class="ref-box">' + (q.answer ? esc(q.answer) : '<i class="muted">（未提供参考答案）</i>') + '</div></div>';
      h += bandPickerHTML(q.id, it.hasBand ? it.band : null);
    }

    if (q.explanation) h += '<div class="rv-exp"><span class="lbl">解析</span>' + esc(q.explanation) + '</div>';
    else if (it.choice) h += '<div class="rv-exp muted">这道题暂无解析。</div>';

    if (X.isListening(q) && q.passageId && paper.passages && paper.passages[q.passageId] && paper.passages[q.passageId].transcript) {
      var pg = paper.passages[q.passageId];
      h += '<details class="rv-trans"><summary>听力原文' + (pg.title ? '（' + esc(pg.title) + '）' : '') + '</summary><div class="tx">' + esc(pg.transcript) + '</div></details>';
    }
    h += '</div>';
    return h;
  }

  function renderResult() {
    var lr = lastResult;
    if (!lr) return;
    // 重进/重绘结果页（例如改自评档次）时，取消上一次还没播完的入场
    if (ui.resultRaf) { cancelAnimationFrame(ui.resultRaf); ui.resultRaf = 0; }
    if (ui.resultTimer) { clearTimeout(ui.resultTimer); ui.resultTimer = null; }
    var paper = lr.paper, res = lr.res, mock = lr.mode === 'mock';

    var mainNum, mainUnit, notes = [];
    if (mock) {
      mainNum = fmtScore(res.total.earned);
      mainUnit = '/ ' + fmtScore(res.total.full) + ' 分';
      notes.push('按 710 分制估算' + (res.total.full < 709.5 ? '（本卷共 ' + paper.questions.length + ' 题，折算满分 ' + fmtScore(res.total.full) + ' 分；完整套卷满分为 710 分）' : ''));
      if (res.subjective.total) {
        notes.push(res.subjective.scored
          ? '写作 / 翻译已按自评档次折算（15 分制 × 7.1），未自评的题目按 0 分计'
          : '写作 / 翻译尚未自评，暂按 0 分计；可在下方逐题回顾中点选档次，分数会实时更新');
      }
    } else {
      var rate = res.choice.answered ? Math.round(res.choice.correct / res.choice.answered * 100) : 0;
      mainNum = rate + '%';
      mainUnit = '选择题正确率';
      notes.push('答对 ' + res.choice.correct + ' 题 / 已答 ' + res.choice.answered + ' 题（共 ' + res.choice.total + ' 道选择题）');
      if (res.subjective.total) {
        notes.push(res.subjective.scored
          ? '写作 / 翻译已自评 ' + res.subjective.scored + ' / ' + res.subjective.total + ' 题'
          : '写作 / 翻译可在下方逐题回顾中对照参考答案自评');
      }
    }

    var mNum = /^(\d+(?:\.\d+)?)(.*)$/.exec(String(mainNum));
    var scoreVal = mNum ? parseFloat(mNum[1]) : null;
    var scoreSuffix = mNum ? mNum[2] : '';
    var scoreDec = (mNum && mNum[1].indexOf('.') >= 0) ? mNum[1].split('.')[1].length : 0;

    var h = '<section class="res-hero ' + lr.mode + '" aria-labelledby="resultTitle">';
    h += '<h1 class="study-title" id="resultTitle">' + (mock ? '模考结果' : '练习结果') + '</h1>';
    h += '<div class="res-top"><span class="tag ' + (paper.level === 'CET4' ? 'lv4' : 'lv6') + '">' + (paper.level === 'CET4' ? '英语四级' : '英语六级') + '</span>'
      + '<span class="tag">' + MODE_LABEL[lr.mode] + '</span><span class="res-title">' + esc(paper.title) + '</span></div>';
    h += '<div class="res-metrics"><div class="res-score" aria-label="' + esc(mainNum + ' ' + mainUnit) + '"'
      + (scoreVal != null ? ' data-count-to="' + scoreVal + '" data-suffix="' + esc(scoreSuffix) + '" data-decimals="' + scoreDec + '"' : '') + '>'
      + '<span class="res-score-num" aria-hidden="true">' + mainNum + '</span><small aria-hidden="true">' + mainUnit + '</small></div>'
      + '<div class="res-time"><span>用时</span><strong>' + X.fmtTime(lr.dur) + '</strong>'
      + (lr.auto ? '<span>到时自动交卷</span>' : '') + '</div></div>';
    notes.forEach(function (n) { h += '<div class="res-note">' + n + '</div>'; });
    h += '<div class="res-acts"><button type="button" class="btn primary" data-act="analysis">查看解析</button>'
      + '<button type="button" class="btn ghost" data-act="again">' + (mock ? '再考一次' : '再练一次') + '</button>'
      + '<button type="button" class="btn ghost" data-act="back">' + (lr.special ? '返回专项练习' : (lr.wrongMode ? '返回错题本' : '返回试卷列表')) + '</button></div>';
    h += '</section>';

    h += '<div class="grps">';
    X.GROUPS.forEach(function (g) {
      var gr = res.groups[g];
      if (!gr || !(gr.full > 0)) return;
      var pct = Math.round(gr.earned / gr.full * 100);
      var bits = [];
      if (gr.choiceTotal) bits.push(mock ? '答对 ' + gr.choiceCorrect + ' / ' + gr.choiceTotal + ' 题' : '答对 ' + gr.choiceCorrect + ' / 已答 ' + gr.choiceAnswered + ' 题');
      if (gr.subTotal) bits.push(gr.subScored ? '已自评 ' + gr.subScored + ' / ' + gr.subTotal : '待自评');
      h += '<div class="grp"><div class="grp-head"><span class="grp-name">' + g + '</span><span class="grp-score">' + fmtScore(gr.earned) + ' / ' + fmtScore(gr.full) + ' 分</span></div>'
        + '<div class="grp-bar"><i style="width:' + Math.max(0, Math.min(100, pct)) + '%" data-grp-w="' + Math.max(0, Math.min(100, pct)) + '"></i></div>'
        + '<div class="grp-sub">' + bits.join(' · ') + '</div></div>';
    });
    h += '</div>';

    h += '<section class="card res-review"><div class="card-head"><h2>逐题回顾</h2><span class="hint">'
      + (mock ? '写作 / 翻译点选档次可实时改分' : '错题已自动进入错题本，重做答对后自动移除') + '</span></div>';
    res.items.forEach(function (it) { h += reviewItemHTML(paper, it); });
    h += '</section>';

    el.result.innerHTML = h;
    if (ui.resultRevealPending) {
      ui.resultRevealPending = false;
      playResultReveal(el.result);
    }
  }

  /* C · 交卷回执：主分数滚动 + 分项条依次长出来
   *   只在刚交卷进入结果页时播一次；减少动态效果直接显示终值。
   *   rAF 只负责平滑过渡；另有 setTimeout 兜底，标签页挂起或帧被节流时也能落到终值。 */
  function playResultReveal(root) {
    if (!root) return;
    if (ui.resultRaf) { cancelAnimationFrame(ui.resultRaf); ui.resultRaf = 0; }
    if (ui.resultTimer) { clearTimeout(ui.resultTimer); ui.resultTimer = null; }
    if (prefersReducedMotion()) return;
    var bars = root.querySelectorAll('.grp-bar i[data-grp-w]');
    var score = root.querySelector('.res-score[data-count-to]');
    var numEl = score ? score.querySelector('.res-score-num') : null;
    var to = score ? parseFloat(score.getAttribute('data-count-to')) : NaN;
    var suffix = score ? (score.getAttribute('data-suffix') || '') : '';
    var dec = score ? (Number(score.getAttribute('data-decimals')) || 0) : 0;
    var finalText = numEl ? numEl.textContent : '';
    var dur = 600, t0 = 0, done = false;

    function setBarsFinal() {
      Array.prototype.forEach.call(bars, function (b) {
        b.style.transition = 'none';
        b.style.width = (b.getAttribute('data-grp-w') || '0') + '%';
      });
    }
    function finish() {
      if (done) return;
      done = true;
      if (ui.resultRaf) { cancelAnimationFrame(ui.resultRaf); ui.resultRaf = 0; }
      if (ui.resultTimer) { clearTimeout(ui.resultTimer); ui.resultTimer = null; }
      setBarsFinal();
      if (numEl) numEl.textContent = finalText;
    }

    if (bars.length) {
      Array.prototype.forEach.call(bars, function (b) { b.style.width = '0%'; });
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          if (done) return;
          Array.prototype.forEach.call(bars, function (b, i) {
            b.style.transition = 'width .45s cubic-bezier(.16,1,.3,1) ' + (80 + i * 60) + 'ms';
            b.style.width = (b.getAttribute('data-grp-w') || '0') + '%';
          });
        });
      });
    }

    if (numEl && isFinite(to) && to > 0) {
      numEl.textContent = (dec ? (0).toFixed(dec) : '0') + suffix;
      var tick = function (ts) {
        if (done) return;
        if (!t0) t0 = ts;
        var p = Math.min(1, (ts - t0) / dur);
        var e = 1 - Math.pow(1 - p, 3);
        var v = to * e;
        numEl.textContent = (dec ? v.toFixed(dec) : String(Math.round(v))) + suffix;
        if (p < 1) { ui.resultRaf = requestAnimationFrame(tick); }
        else { finish(); }
      };
      ui.resultRaf = requestAnimationFrame(tick);
    }
    // 兜底：最迟 dur+250ms 后落到终值（正常 rAF 会先完成并让 finish() 变成空操作）
    ui.resultTimer = setTimeout(finish, dur + 250);
  }

  function syncRecordBands() {
    var lr = lastResult;
    if (!lr || !lr.recId) return;
    for (var i = rec.history.length - 1; i >= 0; i--) {
      if (rec.history[i].id === lr.recId) {
        var e = rec.history[i];
        e.earned = lr.res.total.earned; e.full = lr.res.total.full;
        e.correct = lr.res.choice.correct; e.answered = lr.res.choice.answered;
        e.subScored = lr.res.subjective.scored; e.subTotal = lr.res.subjective.total;
        break;
      }
    }
    saveRecords();
  }

  function toggleBandResult(qid, v) {
    var lr = lastResult;
    if (!lr || !qid) return;
    if (Number(lr.bands[qid]) === v) delete lr.bands[qid];
    else lr.bands[qid] = v;
    lr.res = X.grade(lr.paper, lr.answers, lr.bands);
    syncRecordBands();
    var y = window.scrollY;
    renderResult();
    window.scrollTo(0, y);
  }

  /* ================================================================== *
   * 事件绑定
   * ================================================================== */
  el.start.addEventListener('change', function (e) {
    var key = e.target.dataset.paperFilter;
    if (!key) return;
    var value = e.target.value;
    if (key === 'year') {
      ui.startYear = value;
      ui.startSession = 'ALL';
    } else {
      ui.startSession = value;
    }
    renderStart();
    el.start.querySelector('[data-paper-filter="' + key + '"]').focus();
  });

  el.start.addEventListener('click', function (e) {
    var clicked = e.target.closest('button');
    if (!clicked) return;
    var level = clicked.dataset.paperLevel;
    var action = clicked.dataset.act;
    if (level || action === 'reset-filters') {
      ui.startLevel = level || 'ALL';
      ui.startYear = 'ALL';
      ui.startSession = 'ALL';
      renderStart();
      el.start.querySelector('[data-paper-level="' + ui.startLevel + '"]').focus();
      return;
    }
    if (action === 'retry-papers') {
      metaBank = null;
      renderStart();
      return;
    }
    if (action !== 'go') return;
    var pid = clicked.dataset.id;
    var mode = clicked.dataset.mode;

    // 需要完整题库才能答题：若还没加载，先显示进度条再加载
    withFullBank(function () {
      var p = findPaper(pid);
      if (!p) { toast('没有找到这套试卷'); return; }
      var saved = loadSession();
      if (mode !== 'analysis' && saved && findPaper(saved.p)) {
        if (saved.p === p.id && saved.mode === mode) {
          ses = saved;
          resumeSession();
          return;
        }
        if (!window.confirm('开始新的答题会替换上次的进度。继续吗？')) return;
      }
      startSession(p, mode);
    });
  });

  /* ---------------- 顶部导航：错题重练 / 生词本 ---------------- */
  document.addEventListener('click', function (e) {
    var nav = e.target.closest ? e.target.closest('[data-goto]') : null;
    if (!nav) return;
    e.preventDefault();
    var to = nav.getAttribute('data-goto');
    // 作答中不允许直接跳走：避免误点丢掉进度，提示先退出
    if (ses) {
      var where = to === 'wrong' ? '错题本'
        : (to === 'vocab' ? '生词本'
        : (to === 'start' ? '首页'
        : (to === 'data' ? '备份恢复' : '专项练习')));
      toast('请先点「退出」结束当前' + (ses.wrongMode ? '重练' : (ses.specialMode ? '专项' : (ses.mode === 'mock' ? '模考' : '练习'))) + '，再查看' + where);
      return;
    }
    lastResult = null;
    if (to === 'start') { goStart(); }
    else if (to === 'wrong') { renderWrong(); showView('wrong'); }
    else if (to === 'vocab') { renderVocab(); showView('vocab'); }
    else if (to === 'special') { openSpecial(); }
    else if (to === 'data') { restorePending = null; renderData(); showView('data'); }
  });

  /* ---------------- 错题重练页 ---------------- */
  if (el.wrong) {
    el.wrong.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-act],[data-wgrp]') : null;
      if (!t) return;
      var grp = t.getAttribute('data-wgrp');
      if (grp) { wrongFilter.group = grp; renderWrong(); return; }
      var act = t.getAttribute('data-act');
      var key = t.getAttribute('data-key');

      if (act === 'backStart') { goStart(); return; }
      if (act === 'clearMastered') { clearMasteredWrong(''); return; }
    if (act === 'clearWrong') {
        if (!window.confirm('确定清空全部错题？此操作不可撤销。')) return;
        rec.wrong = {}; saveRecords();
        wrongQ = {}; saveWrongQ();
        renderWrong(); toast('错题本已清空');
        return;
      }
      if (act === 'dropOne') {
        var parts = String(key).split('::');
        removeWrong(parts[0], parts[1]);
        renderWrong(); toast('已移除这道错题');
        return;
      }
      if (act === 'practiceOne') {
        var one = wrongEntries().filter(function (x) { return x.key === key; });
        if (!one.length) { toast('这道题已不在错题本里'); return; }
        var p1 = buildWrongPaper(one, one[0].level);
        if (p1) startWrongSession(p1);
        return;
      }
      if (act === 'practiceAll' || act === 'practiceGroup') {
        var list = wrongEntries().filter(function (x) {
          if (act === 'practiceGroup' && wrongFilter.group !== 'ALL' && x.group !== wrongFilter.group) return false;
          if (wrongFilter.level !== 'ALL' && x.level !== wrongFilter.level) return false;
          if (wrongFilter.kw) {
            var hay = (x.q.stem || '') + ' ' + (x.q.options || []).join(' ') + ' ' + (x.ptitle || '');
            if (hay.toLowerCase().indexOf(wrongFilter.kw.toLowerCase()) < 0) return false;
          }
          return true;
        });
        if (!list.length) { toast('没有可重练的错题'); return; }
        var p2 = buildWrongPaper(list, list[0].level);
        if (p2) startWrongSession(p2);
        return;
      }
    });
    el.wrong.addEventListener('input', function (e) {
      if (e.target && e.target.id === 'wrongSearch') {
        wrongFilter.kw = e.target.value;
        var cur = e.target.selectionStart;
        renderWrong();
        var again = $('#wrongSearch');
        if (again) { again.focus(); try { again.setSelectionRange(cur, cur); } catch (err) { } }
      }
    });
  }

  /* ---------------- 生词本页 ---------------- */
  if (el.vocab) {
    el.vocab.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-act],[data-vonly]') : null;
      if (!t) return;
      var only = t.getAttribute('data-vonly');
      if (only) { vocabFilter.only = only; renderVocab(); return; }
      var act = t.getAttribute('data-act');
      if (act === 'vocabAddManual') {
        var wEl = $('#vWord'), dEl = $('#vDef');
        var w = wEl ? wEl.value.trim() : '';
        var d = dEl ? dEl.value.trim() : '';
        if (!w) { toast('请先输入单词'); if (wEl) wEl.focus(); return; }
        if (addVocab(w, { def: d })) { if (wEl) wEl.value = ''; if (dEl) dEl.value = ''; renderVocab(); }
        return;
      }
      var wk = t.getAttribute('data-w');
      if (act === 'vocabToggle') {
        var v = vocab.words[wk];
        if (v) { v.mastered = !v.mastered; saveVocab(); renderVocab(); }
        return;
      }
      if (act === 'vocabDrop') {
        if (!window.confirm('从生词本删除「' + wk + '」？')) return;
        removeVocab(wk); renderVocab();
        return;
      }
    });
    el.vocab.addEventListener('input', function (e) {
      if (e.target && e.target.id === 'vocabSearch') {
        vocabFilter.kw = e.target.value;
        var cur = e.target.selectionStart;
        renderVocab();
        var again = $('#vocabSearch');
        if (again) { again.focus(); try { again.setSelectionRange(cur, cur); } catch (err) { } }
      }
    });
    el.vocab.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.target.id === 'vWord' || e.target.id === 'vDef')) {
        e.preventDefault();
        var btn = el.vocab.querySelector('[data-act="vocabAddManual"]');
        if (btn) btn.click();
      }
    });
  }

  el.exam.addEventListener('click', function (e) {
    if (e.target === el.sheet) { closeSheet(); return; }

    // 用户点了选项以外的地方 → 取消这一次排队的自动跳
    if (ui.autoPend && !(e.target.closest && e.target.closest('[data-act="pick"]'))) cancelAutoNext();

    // 材料里的单词：点击加入生词本（不触发其它操作）
    var wEl = e.target.closest ? e.target.closest('.w[data-word]') : null;
    if (wEl) {
      // 蒙版开启时：点击只显示该句，不查词
      if (isMasked()) {
        e.preventDefault();
        e.stopPropagation();
        var txM = document.querySelector('#transcript .tx.learnable');
        if (txM) revealByWord(txM, wEl);
        return;
      }
      // 已在 mouseup 里补发过查词，这里跳过避免重复
      var freshTap=lastWordTap&&lastWordTap.w===wEl&&Date.now()-lastWordTap.at<950;
      if (Date.now() < suppressClickUntil && !freshTap) return;
      e.preventDefault();
      e.stopPropagation();
      var word = wEl.getAttribute('data-word');
      var holder = wEl.closest('.learnable');
      var src = holder ? (holder.getAttribute('data-src') || '') : '';
      showWordCard(word, wEl, src);
      return;
    }

    // 答案提示
    var ht = e.target.closest ? e.target.closest('[data-hint-toggle]') : null;
    if (ht) {
      e.preventDefault(); e.stopPropagation();
      var p2 = currentPaper();
      if (p2) toggleHint(p2.questions[ses.idx]);
      return;
    }
    var ha = e.target.closest ? e.target.closest('[data-hint-act]') : null;
    if (ha) {
      e.preventDefault(); e.stopPropagation();
      var p3 = currentPaper();
      if (!p3) return;
      var q3 = p3.questions[ses.idx];
      var kind = ha.getAttribute('data-hint-act');
      if (kind === 'off') {
        hintState[q3.id] = { level: 0 };
        rerenderHint(q3);
        toast('已关闭提示');
      } else if (kind === 'next') {
        toggleHint(q3);
      }
      return;
    }

    var t = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!t || !ses) return;
    var act = t.getAttribute('data-act');
    if (act === 'sheetGrp') { sheetToggleGroup(t.getAttribute('data-grp')); return; }
    if (act === 'sheetFilter') { sheetSetFilter(t.getAttribute('data-f')); return; }
    if (act === 'sheetTab') { sheetOnTab(t.getAttribute('data-sec')); return; }
    if (act === 'exit') askExit();
    else if (act === 'sheet') openSheet();
    else if (act === 'closeSheet') closeSheet();
    else if (act === 'jump') {
      closeSheet();
      goTo(Number(t.getAttribute('data-i')));
      // 跳题后把焦点交给题目区，键盘用户不用再从页首 Tab
      var land = (el.qbox && el.qbox.querySelector('.opt-btn, textarea, .snum')) || (el.nav && el.nav.querySelector('.btn.primary'));
      if (land) { try { land.focus({ preventScroll: true }); } catch (e) { } }
    }
    else if (act === 'pick') selectOption(t.getAttribute('data-v'));
    else if (act === 'submitPick') submitAnswer();
    else if (act === 'submitSub') submitSub();
    else if (act === 'band') toggleBandExam(t.getAttribute('data-q'), Number(t.getAttribute('data-v')));
    else if (act === 'prev') {
      if (ses.idx === 0) { shakeEl(t); return; }
      goTo(ses.idx - 1);
    }
    else if (act === 'next') goTo(ses.idx + 1);
    else if (act === 'finish') askFinish();
    else if (act === 'fold') toggleFold();
    else if (act === 'transcript') toggleTranscript();
    else if (act === 'side') toggleSidePanel();
    else if (act === 'ink') { if (window.CETInk) window.CETInk.toggle(); }
    else if (act === 'mask') {
      var mb = document.querySelector('[data-act="mask"]');
      var nowOn = mb && mb.getAttribute('aria-pressed') === 'true';
      maskAll(!nowOn);
    }
    else if (act === 'backStart') exitAnalysis();
  });

  el.exam.addEventListener('input', function (e) {
    if (!e.target || e.target.id !== 'subText' || !ses) return;
    var paper = currentPaper();
    if (!paper) return;
    var q = paper.questions[ses.idx];
    ses.answers[q.id] = { text: e.target.value };
    var wc = $('#wordCount');
    if (wc) wc.textContent = countText(e.target.value, q.type);
    saveSessionSoon();
  });

  el.result.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!t) return;
    var act = t.getAttribute('data-act');
    if (act === 'band') {
      toggleBandResult(t.getAttribute('data-q'), Number(t.getAttribute('data-v')));
    } else if (act === 'again') {
      var lr = lastResult;
      if (!lr) return;
      if (lr.special && lr.specialMeta) {
        var items = collectSpecial(lr.specialMeta.session, lr.specialMeta.typeKey);
        var vp = buildSpecialPaper(items, { label: lr.paper.title });
        if (vp) startSpecialSession(vp, lr.specialMeta);
        return;
      }
      if (lr.wrongMode) {
        renderWrong(); showView('wrong');
        return;
      }
      startSession(findPaper(lr.paper.id) || lr.paper, lr.mode);
    } else if (act === 'analysis') {
      var lr2 = lastResult;
      if (!lr2) return;
      startSession(findPaper(lr2.paper.id) || lr2.paper, 'analysis');
    } else if (act === 'back') {
      if (lastResult && lastResult.special) { specialPaper = null; openSpecial(); return; }
      if (lastResult && lastResult.wrongMode) { wrongPaper = null; renderWrong(); showView('wrong'); return; }
      goStart();
    }
  });

  /* ---------------- 全局键盘：弹层焦点圈定 / 作答快捷键 / 正文查词 ---------------- */
  document.addEventListener('keydown', function (e) {
    // 用户按了键：取消这一次排队的自动跳（作答键会在后面重新排）
    if (ui.autoPend) cancelAutoNext();
    // 1) 答题卡打开时：Esc 关闭；Tab 在弹层内循环
    if (!el.sheet.hidden) {
      if (e.key === 'Escape') { closeSheet(); return; }
      if (e.key === 'Tab') {
        var f = el.sheet.querySelectorAll('button:not([disabled]), a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || !el.sheet.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (document.activeElement === last || !el.sheet.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
      }
      return;
    }

    var target = e.target || {};
    var tag = String(target.tagName || '').toLowerCase();
    var typing = tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
    if (typing || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;

    // 2) 正文/原文里的 .learnable：←/→ 逐词移动，Enter 或空格打开词卡
    var learn = target.closest ? target.closest('.learnable') : null;
    if (learn) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Enter' || e.key === ' ') {
        var words = learn.querySelectorAll('.w[data-word]');
        if (words.length) {
          e.preventDefault();
          var curIdx = -1, i, n;
          for (i = 0; i < words.length; i++) { if (words[i].classList.contains('kb-focus')) { curIdx = i; break; } }
          if (e.key === 'Enter' || e.key === ' ') {
            var wi = curIdx < 0 ? 0 : curIdx;
            var wNode = words[wi];
            wNode.classList.remove('kb-focus');
            showWordCard(wNode.getAttribute('data-word'), wNode, learn.getAttribute('data-src') || '');
            return;
          }
          n = e.key === 'ArrowRight' ? curIdx + 1 : (curIdx < 0 ? 0 : curIdx - 1);
          if (n < 0) n = 0;
          if (n >= words.length) n = words.length - 1;
          if (curIdx >= 0) words[curIdx].classList.remove('kb-focus');
          words[n].classList.add('kb-focus');
          try { words[n].scrollIntoView({ block: 'nearest' }); } catch (err) { }
          return;
        }
      }
    }

    // 3) 作答快捷键：A–H / 1–8 选选项，←/→ 切题
    if (!ses || el.exam.hidden) return;
    if (document.body.classList.contains('ink-on')) return;

    if (e.key === 'ArrowLeft') {
      if (ses.idx > 0) { e.preventDefault(); goTo(ses.idx - 1); }
      return;
    }
    if (e.key === 'ArrowRight') {
      var ppr = currentPaper();
      if (ppr && ses.idx < ppr.questions.length - 1) { e.preventDefault(); goTo(ses.idx + 1); }
      return;
    }
    var k = e.key.length === 1 ? e.key.toUpperCase() : '';
    var letter = '';
    if (/^[A-H]$/.test(k)) letter = k;
    else if (/^[1-8]$/.test(k)) letter = String.fromCharCode(64 + Number(k));
    if (!letter) return;
    var optBtn = el.qbox && el.qbox.querySelector('.opt-btn[data-v="' + letter + '"]');
    if (!optBtn || optBtn.disabled) return;
    e.preventDefault();
    selectOption(letter);
    // 练习模式：选中后焦点交给「提交答案」，Enter 即可提交；考试模式仍交给「下一题」
    var sb = el.qbox && el.qbox.querySelector('[data-act="submitPick"]');
    if (sb) { try { sb.focus({ preventScroll: true }); } catch (err) { } }
    else refocusAfterAnswer(true);
  });

  // 焦点离开正文时清掉键盘选词高亮
  document.addEventListener('focusout', function (e) {
    var learn = e.target && e.target.closest ? e.target.closest('.learnable') : null;
    if (!learn) return;
    Array.prototype.forEach.call(learn.querySelectorAll('.kb-focus'), function (n) { n.classList.remove('kb-focus'); });
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { flushSession(); cancelAutoNext(); }
  });
  window.addEventListener('pagehide', flushSession);

  /* ------------------------------ 启动 ------------------------------ */
  function boot() {
    try { loadSplitRatio(); bindGutter(); window.addEventListener('resize', onResizeSplit); } catch (e) { }
    window.addEventListener('blur', cancelAutoNext);
    var inkFabBtn = document.getElementById('cetInkFab');
    if (inkFabBtn) inkFabBtn.addEventListener('click', cancelAutoNext);
    // 带 mk 参数进来 → 定位到标记
    setTimeout(function () { try { applyJumpIfAny(); } catch (e) { } }, 900);

    var params = new URLSearchParams(location.search);
    var pId = params.get('paper'), mode = params.get('mode'), fresh = params.get('fresh') === '1';
    ses = loadSession();

    // 分两种情况：
    //   a) 直接进某套题或恢复上次答题/解析 → 必须完整题库
    //   b) 只是看列表/专项/错题等     → 用轻量索引（约 220KB）即可
    if (pId || (!params.get('goto') && (ses || loadAnaPos()))) {
      // 情况 a：优先使用 IndexedDB 里的完整题库。
      if (bank && bank.papers && bank.papers.length) {
        bootInner(pId, mode, fresh);
        return;
      }
      showBankProgress();
      var title = document.getElementById('blTitle');
      var sub = document.getElementById('blSub');
      if (title) title.textContent = '正在准备题库…';
      if (sub) sub.textContent = '已缓存过的会很快';

      loadFullBank(function (pct, l, t) { updateBankProgress(pct, l, t); })
        .then(function () {
          hideBankProgress();
          bootInner(pId, mode, fresh);
        })
        .catch(function () {
          hideBankProgress();
          // 文件加载也失败时保留已保存的答题和解析位置。
          fetchBankFile(function (ok) {
            if (ok) bootInner(pId, mode, fresh);
            else {
              goStart();
              toast('完整题库加载失败，请在真题列表重试。');
            }
          });
        });
      return;
    }

    // 情况 b：先加载轻量索引，同时后台从 IndexedDB 预热完整题库
    if (!metaBank) {
      loadMeta(function () {
        bootInner(pId, mode, fresh);
        // 后台预热：让用户点「练习」时无需等待
        try { loadFullBank().catch(function () { }); } catch (e) { }
      });
      return;
    }
    bootInner(pId, mode, fresh);
    try { loadFullBank().catch(function () { }); } catch (e) { }
  }

  function bootInner(pId, mode, fresh) {
    // 支持 ?goto=special|wrong|vocab|data 直接从外部跳页面
    var params = new URLSearchParams(location.search);
    var gp = params.get('goto');
    // 从 URL 恢复筛选状态（与 syncFilterURL 对应）
    try {
      var lvq = params.get('lv'), wlvq = params.get('wlv'), slvq = params.get('slv');
      if (lvq === 'CET4' || lvq === 'CET6') specialSel.level = lvq;
      if (params.get('sess')) specialSel.session = params.get('sess');
      if (params.get('stype')) specialSel.typeKey = params.get('stype');
      if (params.get('spaper')) specialSel.paperId = params.get('spaper');
      if (params.get('wgrp')) wrongFilter.group = params.get('wgrp');
      if (wlvq === 'CET4' || wlvq === 'CET6') wrongFilter.level = wlvq;
      if (params.get('wkw')) wrongFilter.kw = params.get('wkw');
      if (params.get('vonly')) vocabFilter.only = params.get('vonly');
      if (params.get('vkw')) vocabFilter.kw = params.get('vkw');
      if (slvq === 'CET4' || slvq === 'CET6') ui.startLevel = slvq;
      if (params.get('syr')) ui.startYear = params.get('syr');
      if (params.get('sses')) ui.startSession = params.get('sses');
    } catch (e) { }
    var paper = findPaper(pId);
    if (paper && MODES[mode]) {
      try { history.replaceState(null, '', location.pathname); } catch (e) { /* file:// 下可能不允许，忽略 */ }
      if (params.get('confirmReplace') === '1' && mode !== 'analysis' && ses && currentPaper()
        && (ses.p !== paper.id || ses.mode !== mode)
        && !window.confirm('开始新的答题会替换上次的进度。继续吗？')) {
        resumeSession();
        return;
      }
      if (mode === 'analysis') { startSession(paper, 'analysis'); return; }
      if (!fresh && ses && ses.p === paper.id && ses.mode === mode && currentPaper()) {
        resumeSession();
      } else {
        startSession(paper, mode);
      }
      return;
    }
    if (pId && !paper) toast('没有找到这套试卷，可能已在题库中删除');
    // 解析位置优先：它只在解析模式进行中存在，且不会覆盖未完成的练习会话
    var pos = loadAnaPos();
    if (pos && !gp) {
      var ap = findPaper(pos.p);
      if (ap) { startSession(ap, 'analysis', pos.idx); toast('已恢复上次的解析进度'); return; }
      clearAnaPos();
    }
    if (!gp && ses && currentPaper()) { resumeSession(); return; }
    if (gp) ses = null;
    else if (ses) discardSession();

    if (gp === 'special') { openSpecial(); return; }
    if (gp === 'wrong') {
      renderWrong();
      showView('wrong');
      // 从首页「今日复习清单」点进来：直接开始重练这一道题
      var redo = new URLSearchParams(location.search).get('redo');
      if (redo) {
        var entry = null;
        wrongEntries().forEach(function (x) { if (x.key === redo) entry = x; });
        if (entry) {
          var vp = buildWrongPaper([entry], entry.level);
          if (vp) startWrongSession(vp);
        } else {
          toast('这道题已不在错题本里');
        }
      }
      return;
    }
    if (gp === 'vocab') {
      renderVocab();
      showView('vocab');
      // 从首页复习清单点进来：高亮该单词
      var hl = new URLSearchParams(location.search).get('hl');
      if (hl) {
        vocabFilter.kw = hl;
        renderVocab();
        setTimeout(function () {
          var row = document.querySelector('#vocabView .vrow');
          if (row && row.scrollIntoView) {
            scrollIntoViewSafe(row, 'center');
            row.classList.add('hl-flash');
            setTimeout(function () { row.classList.remove('hl-flash'); }, 2000);
          }
        }, 100);
      }
      return;
    }
    if (gp === 'data') { restorePending = null; renderData(); showView('data'); return; }

    goStart();
  }

  /* ---------------- 释义卡片事件 ---------------- */
  if (el.wcard) {
    el.wcard.addEventListener('click', function (e) {
      e.stopPropagation();
      var t = e.target.closest ? e.target.closest('[data-wc]') : null;
      if (!t) return;
      var act = t.getAttribute('data-wc');
      if (act === 'close') { closeWordCard(); return; }
      if (act === 'add') {
        if (!wcardCtx) return;
        var extra = { src: wcardCtx.src };
        if (wcardCtx.hit && wcardCtx.hit.entry) {
          var en = wcardCtx.hit.entry;
          extra.pos = en.pos || '';
          extra.def = (en.defs || []).join('；');
        }
        if (addVocab(wcardCtx.word, extra)) {
          // 同步刷新高亮与按钮
          var wk = vocabKey(wcardCtx.word);
          Array.prototype.forEach.call(document.querySelectorAll('.w[data-word]'), function (n) {
            if (vocabKey(n.getAttribute('data-word')) === wk) n.classList.add('in');
          });
          t.setAttribute('data-wc', 'inlist');
          t.disabled = true;
          t.className = 'btn ghost sm';
          t.textContent = '✓ 已在生词本';
        }
        return;
      }
    });
  }

  // 点击卡片外 / 按 Esc / 滚动 / 窗口变化 → 关闭卡片
  document.addEventListener('click', function (e) {
    if (!el.wcard || el.wcard.hidden) return;
    if (e.target.closest && e.target.closest('#wordCard')) return;
    if (e.target.closest && e.target.closest('.w[data-word], #selBar, #inkLayer')) return;
    closeWordCard();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && el.wcard && !el.wcard.hidden) { closeWordCard(); }
  });
  document.addEventListener('scroll',function(e){
    if(e.target.contains&&e.target.contains(pendingRange&&pendingRange.commonAncestorContainer))manifestScroll();
  },true);
  function visibleGlyphRects(range){
    var viewport=[],boxes=[];try{boxes=Array.prototype.slice.call(range.getClientRects());}catch(ignore){}
    for(var i=0;i<boxes.length;i++){var r=boxes[i];if(r.width<.5||r.height<1)continue;var l=r.left,rt=r.top,rr=r.right,rtop=r.bottom;
      var limits=[document.getElementById('examView'),pendingRange.commonAncestorContainer.parentElement];for(var a=0;a<limits.length;a++){var c=limits[a];if(!c||!c.contains)continue;var ccs=getComputedStyle(c);if(ccs.overflowY==='auto'||ccs.overflowY==='scroll'||ccs.overflowY==='hidden'||ccs.overflowY==='clip'){var b=c.getBoundingClientRect();l=Math.max(l,b.left);rt=Math.max(rt,b.top);rr=Math.min(rr,b.right);rtop=Math.min(rtop,b.bottom);}}
      l=Math.max(l,0);rt=Math.max(rt,0);rr=Math.min(rr,innerWidth);rtop=Math.min(rtop,innerHeight);if(rr-l>.5&&rtop-rt>.5)viewport.push({left:l,top:rt,right:rr,bottom:rtop,width:rr-l,height:rtop-rt});
    }return viewport;
  }
  function paintVisibleHighlight(learn){
    var rect=pendingRange&&pendingRange.getBoundingClientRect();if(!rect||!rect.width||!rect.height)return false;
    var layer=ensureHLLayer(),parts=visibleGlyphRects(pendingRange);
    while(layer.children.length>parts.length)layer.lastElementChild.remove();
    hlPool=Array.prototype.slice.call(layer.children);
    for(var i=0;i<parts.length;i++){var r=parts[i],d=hlPool[i];if(!d){d=document.createElement('div');d.setAttribute('aria-hidden','true');d.className='cet-selection-mark';layer.appendChild(d);hlPool[i]=d;}d.style.cssText='left:'+r.left+'px;top:'+r.top+'px;width:'+r.width+'px;height:'+r.height+'px';}
  }
  function placeSelectedToolbar(){
    if(!pendingRange||!el.selbar||el.selbar.hidden||!selCtx)return;
    var rect=null;try{rect=pendingRange.getBoundingClientRect();}catch(ignore){}
    if(rect&&rect.width&&rect.height)paintVisibleHighlight(selCtx.learn||document.getElementById('examView'));
    if(!rect||!rect.width||!rect.height)return;
    var vw=innerWidth,vh=innerHeight,boxes=visibleGlyphRects(pendingRange);if(!boxes.length){el.selbar.hidden=true;return;}
    var first=boxes[0],topMost=boxes.reduce((a,b)=>a.top<=b.top?a:b);
    pendingRect={left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,width:rect.width,height:rect.height};
    if(el.scard&&!el.scard.hidden&&!el.scard.contains(document.activeElement))closeSentCard();
    showSelBar(selCtx.text,rect,selCtx.src);
    // Guarantee that a multi-line selection has its controls in the same viewport.
    var barRect=el.selbar.getBoundingClientRect(),maxBottom=Math.min(vh-8,boxes.reduce((y,r)=>Math.max(y,r.bottom),0));var minTop=boxes.reduce((y,r)=>Math.min(y,r.top),Infinity);
    if(barRect.bottom>maxBottom||barRect.top<Math.max(8,minTop)){var y=Math.min(Math.max(8,minTop-barRect.height-8),vh-barRect.height-8);if(y+barRect.height>maxBottom)y=Math.max(8,maxBottom-barRect.height);if(y+barRect.height>vh-8)y=vh-barRect.height-8;el.selbar.style.top=y+'px';el.selbar.style.left=Math.max(8,Math.min(vw-barRect.width-8,barRect.left))+'px';el.selbar.style.transform='none';}
  }
  window.addEventListener('resize', function () {
    if (el.wcard && !el.wcard.hidden) closeWordCard();
    if(pendingRange&&!penRange&&!mouseGesture&&el.selbar&&!el.selbar.hidden){try{var r=pendingRange.getBoundingClientRect();if(r.width)showSelBar(selCtx.text,r,selCtx.src);}catch(ignore){}}
  });

  // 预加载词库（不阻塞首屏）
  loadDict();

  // 顶栏「设置」：AI 未配置时加个小提示点
  (function markSettingsDot() {
    var btn = document.getElementById('topSettings');
    if (!btn) return;
    function sync() {
      var AI = window.CETAI;
      var ready = !!(AI && AI.isReady());
      btn.classList.toggle('ai-dot', !ready);
      btn.title = ready ? 'AI 已启用' : '可在这里配置 AI 查词和句子精析';
    }
    sync();
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') sync();
    });
    window.addEventListener('pageshow', function (ev) { if (ev.persisted) sync(); });
  })();

  /* ---------------- 划句：选区监听 ---------------- */
  var selTimer = null;
  /**
   * 处理选区。
   * @param {boolean} finalize true = 鼠标已松开，收尾（清原生选区）
   *                          false = 拖拽进行中，只更新高亮与提示条
   */
  function handleSelection(finalize) {
    if (!el.selbar) return;
    // 模考模式下不提供划句分析
    if (currentModeBlocksDict()) { hideSelBar(); return; }
    var sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) {
      if (finalize&&!pendingRange) hideSelBar();
      return;
    }
    var txt = sel.toString();
    if (!txt || !/\S/.test(txt)) {
      if (finalize) hideSelBar();
      return;
    }
    var range = sel.getRangeAt(0);
    var node = range.commonAncestorContainer;
    var holder = node.nodeType === 1 ? node : node.parentElement;
    if (!holder) { if (finalize&&!pendingRange) hideSelBar(); return; }
    var learn = holder.closest ? holder.closest('.learnable') : null;
    if (!learn) { if (finalize&&!pendingRange) hideSelBar(); return; }
    var rect = range.getBoundingClientRect();
    if (!rect || (!rect.width && !rect.height)) { if (finalize) hideSelBar(); return; }
    var src = learn.getAttribute('data-src') || '';

    // 记下选区范围，稍后用它画自定义高亮
    pendingRange = range.cloneRange();
    pendingRect = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };

    // 用页面自己的高亮层呈现「选中」效果（拖拽中持续更新）
    paintHighlight(pendingRange, learn);

    // 弹/更新本站选项条
    showSelBar(txt, rect, src);

    if (!finalize&&selectionGesture&&selectionGesture.source==='contact'){
      selectionGesture.learn=learn;selectionGesture.text=txt;return;
    }
    // Native selection remains until release, for keyboard accessibility;
    // the custom range is used after native release drops its colour.
    if (finalize)try { sel.removeAllRanges(); } catch (e) { /* 忽略 */ }
  }

  /* ---------------------------------------------------------------- *
   * 自定义高亮：画在页面上的覆盖层，替代浏览器原生选区显示
   * ---------------------------------------------------------------- */
  var pendingRange = null;
  var pendingRect = null;
  var hlLayer = null;
  var selbarW = 0;
  var selbarH = 0;
  var hlPool = [];

  function ensureHLLayer() {
    if (!document.getElementById('cetSelectionMarks')) {
      var layer=document.createElement('div');layer.id='cetSelectionMarks';layer.setAttribute('aria-hidden','true');document.body.appendChild(layer);
      var sheet=document.createElement('style');sheet.id='cetSelectionMarksStyle';sheet.textContent='#cetSelectionMarks{position:fixed!important;inset:0!important;overflow:hidden!important;pointer-events:none!important;z-index:1501!important}#cetSelectionMarks .cet-selection-mark{position:absolute!important;display:block!important;background:rgba(46,75,115,.18)!important;border-radius:3px!important;pointer-events:none!important;box-sizing:border-box!important}';document.head.appendChild(sheet);
    }
    hlLayer=document.getElementById('cetSelectionMarks');hlPool=Array.prototype.slice.call(hlLayer.children);return hlLayer;
  }
  function clearHighlight() {
    if(hlLayer)Array.prototype.slice.call(hlLayer.children).forEach(function(m){m.remove();});hlPool=[];
    pendingRange = null;
    pendingRect = null;
  }
  function manifestScroll(){
    // A cancelled touch pointer can leave its provisional record behind. The
    // touch stream has either committed or rolled it back before a native scroll.
    if(penRange&&penRange.type==='touch'&&(penRange.handled||penRange.cancelNative)){penRange=null;selectionGesture=null;}
    // No active drag: an explicit pan owns the viewport. Close the committed
    // selection as one action; never turn scrolling into a different word range.
    if(penRange||mouseGesture)return;
    if(!isUserEditing())hideSelBar();
  }

  /** 根据 Range 的矩形集合绘制多个高亮块（自动处理换行） */
  function paintHighlight(range, learn) {
    // Use a viewport-local overlay. The reading pane is its own scroll container:
    // document-space highlights or scroll offsets from other panes would leave
    // the color behind while the real glyphs and Range move.
    var layer = ensureHLLayer(), view='fixed';
    if(getComputedStyle(layer).position!==view){layer.style.position=view;layer.style.left='0px';layer.style.top='0px';layer.style.width='100vw';layer.style.height='100vh';layer.style.overflow='hidden';}
    paintVisibleHighlight(learn);return;
    if (!range) return;
    var rects;
    try { rects = range.getClientRects(); } catch (e) { return; }
    if (!rects || !rects.length) return;

    // 按「行」合并：同一个 top 的多个矩形拼成一段，避免逐词出现深浅缝隙
    var lines = [];
    for (var i = 0; i < rects.length; i++) {
      var r = rects[i];
      if (!r || r.width < 0.5 || r.height < 1) continue;
      var key = Math.round(r.top * 2) / 2;   // 半像素容差
      var found = null;
      for (var k = 0; k < lines.length; k++) {
        if (Math.abs(lines[k].top - key) < 3) { found = lines[k]; break; }
      }
      if (found) {
        found.left = Math.min(found.left, r.left);
        found.right = Math.max(found.right, r.left + r.width);
        found.height = Math.max(found.height, r.height);
      } else {
        lines.push({ top: key, left: r.left, right: r.left + r.width, height: r.height });
      }
    }

    for (var j = 0; j < lines.length; j++) {
      var L = lines[j];
      var w = L.right - L.left;
      if (w < 1) continue;
      // 复用已有节点，避免每帧创建/销毁 DOM
      var d = hlPool[j];
      if (!d) {
        d = document.createElement('div');
        d.className = 'sel-hl';
        layer.appendChild(d);
        hlPool[j] = d;
      }
      d.style.transform = 'translate3d(' + L.left + 'px,' + L.top + 'px,0)';
      d.style.width = Math.round(w) + 'px';
      d.style.height = Math.round(L.height) + 'px';
      d.style.display = '';
    }
    // 多余的节点隐藏而不删除
    for (var m = lines.length; m < hlPool.length; m++) {
      if (hlPool[m]) hlPool[m].style.display = 'none';
    }
  }

  /** 判断选区是否像「一句话」：够长、含空格、至少 4 个词 */
  function isSentenceLike(s) {
    if (!s) return false;
    if (s.length < 22) return false;
    var words = s.split(/\s+/).filter(function (w) { return /[A-Za-z]/.test(w); });
    if (words.length < 6) return false;
    // 太短的片段（4-5 个词）不自动触发，避免误伤短语
    return true;
  }

  /** 打开句子分析卡片（自动划选与手动点按钮共用） */
  function openSentenceAnalysis(text, src) {
    if (!text) return;
    var cur = el.scard;
    // 同一句重复划选时不重复请求
    if (cur && !cur.hidden && cur.getAttribute('data-sent') === text) return;
    if (cur) cur.setAttribute('data-sent', text);
    renderSentCard(text, src);
  }

  document.addEventListener('mouseup', function (e) {
    if (mouseGesture || penRange) return;
    if (e.target && e.target.closest && (e.target.closest('#selBar') || e.target.closest('#sentCard'))) return;
    // 自建拖选模式：高亮和提示条已由拖拽逻辑维护，这里不要再走原生选区流程
    if (draggingSel || autoRange) return;
    clearTimeout(selTimer);
    selTimer = setTimeout(function () { handleSelection(true); }, 30);
  });

  // 划选后右键菜单不弹（避免和本站选项条叠加）
  document.addEventListener('contextmenu', function (e) {
    if (pendingRange) { e.preventDefault(); }
  });

  document.addEventListener('keyup', function (e) {
    if (e.shiftKey || e.key === 'Shift') {
      clearTimeout(selTimer);
      selTimer = setTimeout(function () { handleSelection(true); }, 30);
    }
  });

  /* ---------------------------------------------------------------- *
   * 拖拽过程中实时反馈：划到第一个单词就出高亮和提示条
   * ---------------------------------------------------------------- */
  var draggingSel = false;
  var dragStart = null;          // { x, y, learn }
  var autoRange = null;          // 自己维护的选区
  var suppressClickUntil = 0, lastWordTap=null;

  /**
   * 精确判断某坐标是否真的落在单词字符上。
   * 用 caretRangeFromPoint 拿到真实文本节点位置，
   * 避免 inline 元素跨行时 getBoundingClientRect 包围盒虚大导致误判。
   */
  function hitWordAt(x, y, learn) {
    if (!learn) return null;
    var node = null;
    if (document.caretRangeFromPoint) {
      var r = document.caretRangeFromPoint(x, y);
      if (r) node = r.startContainer;
    } else if (document.caretPositionFromPoint) {
      var p = document.caretPositionFromPoint(x, y);
      if (p) node = p.offsetNode;
    }
    if (!node) return null;
    var el = node.nodeType === 1 ? node : node.parentElement;
    if (!el || !el.closest) return null;
    var w = el.closest('.w[data-word]');
    if (!w || !learn.contains(w)) return null;
    // 再校验一次：点必须在某个真实字符矩形内（防空白处被 caret 吸附到最近字符）
    var rects = w.getClientRects();
    for (var i = 0; i < rects.length; i++) {
      var rr = rects[i];
      if (x >= rr.left - 1 && x <= rr.right + 1 && y >= rr.top - 1 && y <= rr.bottom + 1) {
        return w;
      }
    }
    return null;
  }

  function wordAtPoint(x,y,learn){return penWord(learn,x,y);}

  /** 找鼠标所在的行，返回该行最近的词（用于从行首空白开始拖） */
  function nearestWordInLine(x, y, learn) {
    if (!learn) return null;
    var spans = learn.querySelectorAll('.w');

    // 第一步：找鼠标所在的那一行（用垂直距离判定，取最近的一行）
    var lineTop = null, lineBest = Infinity;
    for (var i = 0; i < spans.length; i++) {
      var rects = spans[i].getClientRects();
      for (var k = 0; k < rects.length; k++) {
        var rr = rects[k];
        var dy = 0;
        if (y < rr.top) dy = rr.top - y;
        else if (y > rr.bottom) dy = y - rr.bottom;
        else dy = 0;
        if (dy < lineBest) { lineBest = dy; lineTop = rr.top; }
      }
    }
    if (lineTop === null || lineBest > 12) return null;   // 离任何一行都太远

    // 第二步：在这一行里，取鼠标位置右侧最近的词；没有则取左侧最近的
    var rightWord = null, rightDist = Infinity;
    var leftWord = null, leftDist = Infinity;
    for (var j = 0; j < spans.length; j++) {
      var rs = spans[j].getClientRects();
      for (var m = 0; m < rs.length; m++) {
        var r2 = rs[m];
        if (Math.abs(r2.top - lineTop) > 3) continue;   // 只处理这一行
        if (r2.left >= x) {
          var d1 = r2.left - x;
          if (d1 < rightDist) { rightDist = d1; rightWord = spans[j]; }
        } else if (r2.right <= x) {
          var d2 = x - r2.right;
          if (d2 < leftDist) { leftDist = d2; leftWord = spans[j]; }
        } else {
          return spans[j];   // 正好在词内
        }
      }
    }
    return rightWord || leftWord;
  }

  /** 根据起止点自动构建选区（从第一个词首字母开始） */
  function buildAutoRange(startWord, endWord) {
    if (!startWord || !endWord) return null;
    var range = document.createRange();
    var a = startWord, b = endWord;
    var spans = Array.prototype.slice.call(
      startWord.closest('.learnable').querySelectorAll('.w')
    );
    var ia = spans.indexOf(a), ib = spans.indexOf(b);
    if (ia > ib) { var t = a; a = b; b = t; }
    try {
      range.setStart(a.firstChild || a, 0);            // 从第一个字母开始，不偏移
      range.setEndAfter(b.lastChild || b);
    } catch (e) { return null; }
    return range;
  }

  document.addEventListener('selectstart', function (e) {
    if (currentModeBlocksDict() || penRange || selectionGesture) { e.preventDefault(); return false; }
  }, true);

  // ================= 手写笔句选 =================
  // 浏览器会把长按笔尖当成单词选择/编辑手势。这里只用文本与 Range，不改文章 DOM。
  var lastTextSelectionStamp=0;
  var penRange = null, selectionGesture = null, mouseGesture = null, pendingGesturePointer=null;
  var userSelectionUntil = 0;
  function clearPenRange(done) {
    var p = penRange || done;if (!p) return;
    clearTimeout(p.timer);penRange=null;selectionGesture=null;pendingGesturePointer=null;
    if(p.handled)userSelectionUntil=Infinity;
    // Cancelling a pointer is not a drag. A light contact opens the dictionary.
    if(p.type==='touch'&&p.touches)for(var i=0;i<p.touches.length;i++){var t=p.touches[i];if(t.identifier===p.touchId)touchCoords={id:t.identifier,x:t.clientX,y:t.clientY};}
  }
  function rangeFromPoint(x,y,learn){
    var r=null;
    // caretRangeFromPoint returns a DOM Range; caretPositionFromPoint returns
    // offsetNode/offset (a CaretPosition), not a Range with startContainer.
    if(document.caretRangeFromPoint){r=document.caretRangeFromPoint(x,y);if(!r||!learn.contains(r.startContainer))r=null;}
    if(!r&&document.caretPositionFromPoint){var cp=document.caretPositionFromPoint(x,y);if(cp&&learn.contains(cp.offsetNode)){r=document.createRange();r.setStart(cp.offsetNode,cp.offset);}}
    if(!r||!learn.contains(r.startContainer))return null;
    return r;
  }
  function penWord(learn,x,y){
    // Test actual line rects, not the wrapper's bounding box. The horizontal band
    // of a line also contains spaces/punctuation after a word; allow a visible
    // drag to reach the adjacent token there instead of locking onto its origin.
    var spans=learn.querySelectorAll('.w[data-word]'),best=null,score=Infinity,bestWord=null;
    for(var j=0;j<spans.length;j++){var rs=spans[j].getClientRects();for(var i=0;i<rs.length;i++){var r=rs[i],dy=y<r.top?r.top-y:y>r.bottom?y-r.bottom:0,dx=x<r.left?r.left-x:x>r.right?x-r.right:0,s=dy*1000+dx;
      if(s<score){score=s;best=spans[j];bestWord=r;}
    }}
    if(best&&score<=2){var lineY=Math.max(bestWord.top,Math.min(bestWord.bottom-0.5,y));for(var k=Array.prototype.indexOf.call(spans,best)+1;k<spans.length;k++){var a=spans[k].getClientRects();for(var q=0;q<a.length;q++){var z=a[q];if(Math.abs(z.top-bestWord.top)<5&&x>=z.left+.2&&x<z.right-1){var hit=document.caretPositionFromPoint&&document.caretPositionFromPoint(Math.max(x,z.left+1),lineY);var par=hit&&hit.offsetNode&&hit.offsetNode.parentElement;if(!hit||par&&par.closest&&par.closest('.w[data-word]')===spans[k]){best=spans[k];break;}}}}}
    return best;
  }
  function penRangeFor(learn, word, start, r) {
    var words = Array.prototype.slice.call(learn.querySelectorAll('.w[data-word]'));
    var i = words.indexOf(word);
    if (i < 0) { if (!start) return penRange.range.cloneRange(); return null; }
    if (r && start) {
      // Prefer the first word whose rendered text includes the actual contact point.
      // On a cancelled touch the endpoint is the nearest word under the finger;
      // rangeFromPoint may snap to whitespace before the last moved position.
      var end = rsIndexAt(words, r.startContainer, r.startOffset);
      if (end >= 0) i = start === 1 ? Math.max(i, end) : end;
    }
    var range = penRange.range.cloneRange();
    try {
      if (i < penRange.startIndex) range.setStart(words[i].firstChild || words[i], 0);
      else {range.setStart(words[penRange.startIndex].firstChild||words[penRange.startIndex],0);range.setEndAfter(words[i].lastChild || words[i]);}
    } catch (err) { return null; }
    return range;
  }
  function rsIndexAt(words, node, offset) {
    for (var i = 0; i < words.length; i++) {
      if (node === words[i] || words[i].contains(node)) return i;
      if (node.nodeType !== 1 && node.parentElement && node.parentElement.closest('.w[data-word]') === words[i]) return i;
    }
    return -1;
  }
  function applyPenRange(range, learn) {
    var text = range.toString();
    var rect = range.getBoundingClientRect();
    if (!text || !/\S/.test(text) || !rect.width || !rect.height) return false;
    penRange.range = range;
    penRange.rect = rect;
    penRange.sw={left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,width:rect.width,height:rect.height};
    penRange.handled = true;
    pendingRange = range.cloneRange();
    pendingRect = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
    paintHighlight(pendingRange, learn);
    if (!isMasked()) showSelBar(text, rect, learn.getAttribute('data-src') || '');
    return true;
  }
  // One gesture engine for all inputs. mouse2 events from compatibility emulation
  // are ignored; pointerdown gets the right initial target even after capture.
  function selectionAllowed(e){
    // A tablet annotation canvas can be pointer-transparent for a word tap.
    // Its own contacts and synthetic pointer sequences must not select text.
    if(window.CETInk&&CETInk.isOn&&(e.target.closest&&e.target.closest('#inkLayer')||e.pointerId===1&&e.__inkForwarded))return false;
    return (e.pointerType==='pen'||e.pointerType==='touch'||e.pointerType==='mouse')&&e.isPrimary&&e.button===0&&!currentModeBlocksDict();
  }
  document.addEventListener('pointerdown', function(e){
    closeManifestForNewContact(e);
    if(!selectionAllowed(e))return;
    var target=e.target.closest?e.target.closest('#selBar, #sentCard, #wordCard, #inkBar, #inkLayer, button, a, input, textarea'):null;
    if(target)return;
    var learn=e.target.closest?e.target.closest('.learnable'):null;
    if(!learn||!(e.pointerType==='pen'||e.pointerType==='touch'))return;
    var word=penWord(learn,e.clientX,e.clientY);if(!word)return;
    if(window.CETInk&&CETInk.isOn&&e.__inkForwarded)return;
    if(penRange)clearPenRange();
    if(mouseGesture)mouseGesture=null;
    var words=Array.prototype.slice.call(learn.querySelectorAll('.w[data-word]'));
    var temp=document.createRange();try{temp.setStart(word.firstChild||word,0);temp.setEndAfter(word.lastChild||word);}catch(ignore){return;}
    penRange={pointer:e.pointerId,type:e.pointerType,touchId:touchCoords&&touchCoords.id,learn:learn,word:word,startIndex:words.indexOf(word),range:temp,sx:e.clientX,sy:e.clientY,x:e.clientX,y:e.clientY,handled:false,moved:false,timer:null,scrollTop:0};
    // A finger must be allowed to use native scrolling. A pen cannot scroll,
    // so it remains captured and is remapped to the same word during a pan.
    if(e.pointerType==='pen'){e.preventDefault();try{window.getSelection().removeAllRanges();}catch(ignore){}}
    if(e.pointerType==='touch'){pendingGesturePointer=e.pointerId;setTimeout(function(){if(pendingGesturePointer===e.pointerId){pendingGesturePointer=null;if(penRange&&penRange.type==='touch')penRange.pointer=null;}},0);}
  },{capture:true,passive:false});
  document.addEventListener('pointermove',function(e){
    if(!penRange||e.pointerId!==penRange.pointer||e.pointerType!==penRange.type)return;
    var x=e.clientX,y=e.clientY,p=penRange,dx=x-p.sx,dy=y-p.sy;
    if(p.type==='touch')return; // touchmove carries the real contact point after pointercancel.
    // Some OEM stacks deliver button:-1 with force 0 but buttons 1. A captured
    // pointer remains active until its own pointerup, not a hardware-clock cutoff.
    if(Math.hypot(dx,dy)>=6){p.moved=true;p.word=null;e.preventDefault();dragPenRange(p,e);}
  },{capture:true,passive:false});
  function dragPenRange(p,e,override){
    var at=override||learnPoint(p.learn,e.clientX,e.clientY),cur=at.word;if(!cur)return;
    var range=penRangeFor(p.learn,cur,1,at.cp);if(range)applyPenRange(range,p.learn);
  }
  document.addEventListener('lostpointercapture',function(e){if(penRange&&penRange.type==='touch'&&e.pointerId===pendingGesturePointer)penRange.pointer=null;},true);
  document.addEventListener('ink-word-touch',function(e){
    var w=e.target;
    if(!w||!w.matches||!w.matches('.w[data-word]')||!window.CETInk||!CETInk.isOn())return;
    if(isMasked()){var tx=w.closest('.tx.learnable');if(tx)revealByWord(tx,w);return;}
    // Complete the word tap before ink's forwarding sequence starts, so the
    // reader's drag recognizer cannot turn it into a cancelled selection.
    if(currentModeBlocksDict())return;
    var holder=w.closest('.learnable');
    showWordCard(w.getAttribute('data-word'),w,holder?(holder.getAttribute('data-src')||''):'');
    e.preventDefault();
  },true);
  document.addEventListener('pointerup',function(e){
    if(e.pointerType==='touch'&&e.pointerId===pendingGesturePointer)pendingGesturePointer=null;
    if(!penRange||e.pointerId!==penRange.pointer||e.pointerType!==penRange.type)return;
    var p=penRange;if(p.type==='touch')return;
    if(p.type==='pen')dragPenRange(p,e);
    if(p.type==='touch')return; // The native touch lifecycle includes devices whose pointer is cancelled on contact.
    if(p.handled){if(e.cancelable)e.preventDefault();clearPenRange(p);}else if(p.moved)clearPenRange(p);
  },true);
  window.addEventListener('pointerdown',function(e){
    if(!pendingRange||!el.selbar||el.selbar.hidden)return;
    if(e.target.closest&&e.target.closest('#selBar,#sentCard,#wordCard,button,a,input,textarea,.cet-ink-fab,#inkBar,.ink-canvas'))return;
    if(e.target.closest&&e.target.closest('#inkLayer')){if(window.CETInk&&CETInk.isOn())return;}
    if(penRange||mouseGesture)return;
    var w=document.elementFromPoint(e.clientX,e.clientY);
    if(e.target.closest&&e.target.closest('.learnable')&&w&&w.closest&&w.closest('.learnable'))return; // The same finger can grow its choice.
    hideSelBar(); // A fresh touch on blank space, margin or a different line always belongs to panning.
  });
  // Android may send pointercancel with x=y=0 when native panning begins.
  // touchmove still has the contact point. Read coordinates there, and accept
  // touchend as the release for that same contact.
  function tempRange(word){var r=document.createRange();try{r.setStart(word.firstChild||word,0);r.setEndAfter(word.lastChild||word);return r;}catch(ignore){return null;}}
  var touchCoords = null;
  function touchSample(e,ending){
    if(!penRange||penRange.type!=='touch')return false;
    var p=penRange;
    if(e.target!==p.learn&&!p.learn.contains(e.target)&&!p.moved&&!p.handled&&!p.cancelNative&&penRange===p)return false;
    var list=(e.type==='touchstart'||e.type==='touchmove')?e.touches:e.changedTouches;
    var t=null;for(var i=0;i<(list||[]).length;i++)if(list[i]&&list[i].identifier===p.touchId){t=list[i];break;}
    // Safari can omit changedTouches from touchend. The last sampled native touch
    // coordinate is still the actual release point.
    if(!t)return false;
    var x=t.clientX,y=t.clientY,dx=x-p.sx,dy=y-p.sy,origin=e.target.closest&&e.target.closest('.learnable');
    if(ending&&!x&&!y&&touchCoords&&touchCoords.id===p.touchId){x=touchCoords.x;y=touchCoords.y;dx=x-p.sx;dy=y-p.sy;}
    if(!penRange)return false;
    if(!ending&&p.cancelNative)return false;
    touchCoords={id:p.touchId,x:x,y:y};
    if(!ending&&p.fromInk&&!p.handled)return false;
    if(!p.handled&&(Math.abs(dy)>Math.max(6,Math.abs(dx)*0.67)&&Math.abs(dy)>9))return false;
    if(!p.handled&&Math.hypot(dx,dy)<8)return false;
    if(!p.handled){p.handled=true;p.word=null;try{if(getSelection().rangeCount)getSelection().removeAllRanges();}catch(ignore){}}
    p.moved=true;
    var at=learnPoint(p.learn,x,y),range=penRangeFor(p.learn,at.word||p.word,at.word?1:0,at.cp);if(range)applyPenRange(range,p.learn);
    return p.handled;
  }
  function cancelFingerSelection(p){
    if(!p.handled)return;
    // On a browser pan the provisional reach is rolled back, leaving the words
    // under the moving text unmarked. On overscroll there is no pan, so keep it.
    if(window.getSelection)window.getSelection().removeAllRanges();
    if(p.word){penRange=p;var r=document.createRange();try{r.setStart(p.word.firstChild||p.word,0);r.setEndAfter(p.word.lastChild||p.word);}catch(ignore){}applyPenRange(r,p.learn);}
    else {clearHighlight();if(el.selbar)el.selbar.hidden=true;}
  }
  document.addEventListener('touchstart',function(e){
    if(e.touches.length===1&&!e.target.closest('#inkLayer')&&e.target.closest&&!e.target.closest('#selBar,#inkBar,#sentCard,.cet-ink-fab'))touchCoords={id:e.touches[0].identifier,x:e.touches[0].clientX,y:e.touches[0].clientY};
    if(!penRange&&!mouseGesture)selectionGesture=null;
    touchSample(e,false);
    if(penRange&&penRange.type==='touch'&&penRange.touchId==null&&e.touches.length===1&&touchCoords)penRange.touchId=touchCoords.id;
  },{capture:true,passive:true});
  document.addEventListener('touchmove',function(e){touchSample(e,false);},{capture:true,passive:true});
  document.addEventListener('pointercancel',function(e){
    if(!penRange||e.pointerId!==penRange.pointer||e.pointerType!==penRange.type)return;
    // This is the browser withdrawing the pointer, not proof that a scroll
    // happened: some touch devices cancel pointer while the contact simply rests.
    if(penRange.type==='touch')return; // Not a liftoff. The native touch sequence still has its actual release.
    clearPenRange(penRange);
  },true);
  document.addEventListener('touchend',function(e){
    if(!penRange||penRange.type!=='touch')return;
    var p=penRange,word=p.word,touch=e.changedTouches&&e.changedTouches[0],paired=touch&&touch.clientX>=0&&touch.clientY>=0;
    if(paired&&touchCoords&&touch.identifier===p.touchId){touchCoords.x=touch.clientX;touchCoords.y=touch.clientY;}
    var dx=paired?touch.clientX-p.sx:touchCoords.x-p.sx,dy=paired?touch.clientY-p.sy:touchCoords.y-p.sy;
    var light=!p.handled&&!p.cancelNative&&touchCoords&&touchCoords.id===p.touchId&&Math.hypot(dx,dy)<8;
    if(light&&word){lastWordTap={w:word,at:Date.now()};clearPenRange(p);touchCoords=null;return;}
    if(p.handled&&!p.cancelNative){pendingRange=p.range.cloneRange();paintHighlight(pendingRange,p.learn);}
    clearPenRange(p);touchCoords=null;
  },true);
  document.addEventListener('touchcancel',function(e){if(penRange&&penRange.type==='touch')clearPenRange(penRange);touchCoords=null;},{capture:true,passive:true});
  function learnPoint(learn, x, y) {
    return { word: penWord(learn, x, y), cp: rangeFromPoint(x, y, learn) };
  }
  function touchPoint(e, x, y) {
    if (!penRange || penRange.pointer != null || e.touches.length !== 1) return;
    var x = x == null ? e.touches[0].clientX : x, y = y == null ? e.touches[0].clientY : y;
    if (Math.hypot(x - penRange.sx, y - penRange.sy) > 8) penRange.moved = true;
    penRange.x = x; penRange.y = y;
    if (!penRange.moved) return;
    e.preventDefault();
    var at = learnPoint(penRange.learn, x, y), cur = at.word || penWord(penRange.learn, x, y);
    if (!cur) {
      var best = null, d2 = Infinity;
      var words = penRange.learn.querySelectorAll('.w');
      Array.prototype.forEach.call(words, function (w) {
        var rs = w.getClientRects();for (var i = 0; i < rs.length; i++) {
          var r = rs[i], dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom), d = dx*dx + dy*dy;
          if (d < d2) { best = w; d2 = d; }
        }
      });
      if (best && d2 < 60*60) { cur = best; at.cp = null; }
    }
    if (!cur) return;
    penRange.word = null;
    var range = penRangeFor(penRange.learn, cur, 1, at.cp);
    if (range) applyPenRange(range, penRange.learn);
  }
  // Touch scrolling is never cancelled. A finger selection is driven by its real
  // pointer trajectory; a pan that the browser cancels rolls back a provisional
  // horizontal mark and starts scrolling instead of creating a selection.
  document.addEventListener('selectionchange', function () {
    if (penRange && penRange.pointer != null && !penRange.handled) {
      var s = window.getSelection();
      if (s && !s.isCollapsed) try { s.removeAllRanges(); } catch (err) { }
    }
  });
  document.addEventListener('contextmenu', function (e) { if (selectionGesture || pendingRange || penRange && (penRange.handled || penRange.moved)) e.preventDefault(); });

  // ================= 拖选核心（重写版） =================
  // 设计原则：
  //   1) 按下时不判断起点词，只记录坐标；
  //   2) 每次移动都用当前坐标实时计算范围，绝不依赖可能为 null 的缓存；
  //   3) 起点词为 null 时，用「当前词」兜底，保证一定有选区。

  /** 取某个 y 所在行、且离 x 最近的词 */
  function wordNear(learn, x, y, maxDy) {
    if (!learn) return null;
    maxDy = maxDy || 14;
    var spans = learn.querySelectorAll('.w');
    var best = null, bestScore = Infinity;
    for (var i = 0; i < spans.length; i++) {
      var rects = spans[i].getClientRects();
      for (var k = 0; k < rects.length; k++) {
        var r = rects[k];
        if (!r || r.height < 1) continue;
        var dy = 0;
        if (y < r.top) dy = r.top - y;
        else if (y > r.bottom) dy = y - r.bottom;
        if (dy > maxDy) continue;
        var dx = 0;
        if (x < r.left) dx = r.left - x;
        else if (x > r.right) dx = x - r.right;
        // 同一行优先，其次水平距离最近
        var score = dy * 1000 + dx;
        if (score < bestScore) { bestScore = score; best = spans[i]; }
      }
    }
    return best;
  }

  /** 由两个词构造 Range（自动处理先后顺序） */
  function makeRange(a, b) {
    if (!a && !b) return null;
    if (!a) a = b;
    if (!b) b = a;
    var learn = a.closest ? a.closest('.learnable') : null;
    if (!learn) return null;
    var all = Array.prototype.slice.call(learn.querySelectorAll('.w'));
    var ia = all.indexOf(a), ib = all.indexOf(b);
    if (ia < 0) ia = ib;
    if (ib < 0) ib = ia;
    var s = ia <= ib ? a : b;
    var e2 = ia <= ib ? b : a;
    var range = document.createRange();
    try {
      range.setStart(s.firstChild || s, 0);
      range.setEndAfter(e2.lastChild || e2);
    } catch (err) { return null; }
    return range;
  }

  // Mouse selection uses a new gesture anchor from this contact.
  function beginMouseSelection(e){
    if(e.button!==0||currentModeBlocksDict()||!selectionAllowed(e))return;
    if(e.pointerType&&e.pointerType!=='mouse')return;
    if(e.target.closest&&e.target.closest('#selBar, #sentCard, #wordCard, #inkBar, #inkLayer, button, a, input, textarea'))return;
    var learn=e.target.closest&&e.target.closest('.learnable');if(!learn)return;
    clearPenRange();
    if(pendingRange){try{window.getSelection().removeAllRanges();}catch(ignore){}}
    draggingSel=true;
    dragStart={learn:learn,x:e.clientX,y:e.clientY,word:penWord(learn,e.clientX,e.clientY)};
    autoRange=null;dragAnchorWord=dragStart.word;dragTried=false;
    mouseGesture={id:e.pointerId,word:dragStart.word,x:e.clientX,y:e.clientY,learn:learn};
    e.preventDefault();
    try{if(location.protocol!=='file:'&&window.PointerEvent&&e.pointerType)window.getSelection().removeAllRanges();}catch(ignore){}
  }
  // Primary pointer owns mouse drags; mousedown only suppresses transient
  // native selection, keeping the custom range on the same contact stream.
  document.addEventListener('pointerdown',function(e){
    if(window.CETInk&&CETInk.isOn&&e.__inkForwarded)return;
    if(e.pointerType!=='mouse'||e.button!==0||!e.isPrimary)return;
    if(!selectionAllowed(e)||!e.target.closest||e.target.closest('#selBar, #sentCard, #wordCard, #inkBar, #inkLayer, button, a, input, textarea'))return;
    var learn=e.target.closest('.learnable');if(!learn)return;
    if(penRange)clearPenRange();
    if(mouseGesture){draggingSel=false;mouseGesture=null;dragStart=null;autoRange=null;}
    if(pendingRange){try{if(window.getSelection().rangeCount)window.getSelection().removeAllRanges();}catch(ignore){}}
    hideSelBar();
    draggingSel=true;dragTried=false;dragAnchorWord=penWord(learn,e.clientX,e.clientY);
    dragStart={learn:learn,x:e.clientX,y:e.clientY,word:dragAnchorWord};autoRange=null;
    mouseGesture={id:e.pointerId,word:dragAnchorWord,x:e.clientX,y:e.clientY,learn:learn};
  },{capture:true});
  document.addEventListener('selectstart',function(e){
    if(mouseGesture&&e.target.closest&&e.target.closest('.learnable'))e.preventDefault();
  });
  document.addEventListener('mousedown',function(e){
    if(!mouseGesture||e.isTrusted===false)return; // Pointerdown owns the desktop gesture.
    if(e.target.closest&&e.target.closest('#inkBar, button, a, input, textarea')){draggingSel=false;mouseGesture=null;dragStart=null;return;}
    if(e.isTrusted&&e.target.closest&&e.target.closest('.learnable'))e.preventDefault();
  },true);

  var dragAnchorWord = null;
  var dragTried = false;

  /** 把自动构建的选区应用到高亮与工具条 */
  function applyAutoRange(range, learn) {
    if (!range) return;
    var txt = range.toString();
    var rect = range.getBoundingClientRect();
    if (!rect || (!rect.width && !rect.height)) return;
    pendingRange = range.cloneRange();
    pendingRect = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
    paintHighlight(pendingRange, learn);
    if (txt && /\S/.test(txt)) {
      showSelBar(txt, rect, learn.getAttribute('data-src') || '');
    }
  }

  // selectionchange 在拖拽过程中持续触发，用它做实时更新
  // 用 rAF 合并到每帧一次：跟随屏幕刷新率，不丢帧也不重复计算
  var rafPending = false;
  function scheduleRealtime() {
    if (rafPending) return;
    rafPending = true;
    if (typeof requestAnimationFrame !== 'function') {
      rafPending = false;
      if (draggingSel) handleSelection(false);
      return;
    }
    requestAnimationFrame(function () {
      rafPending = false;
      if (draggingSel) handleSelection(false);
    });
  }

  document.addEventListener('selectionchange',function(){
    if(penRange||mouseGesture||Date.now()<userSelectionUntil)return;
    var s=window.getSelection();if(!s||s.isCollapsed)return;
    // A deliberate hold-and-drag / keyboard selection also stays put until an
    // explicit outside action. Ignore incidental collapsed notifications.
    if(!selectionGesture)selectionGesture={source:'native'};
    if(draggingSel)scheduleRealtime();
  });

  document.addEventListener('pointermove',function(e){
    if(!mouseGesture||e.pointerId!==mouseGesture.id)return;
    if(e.pointerType&&e.pointerType!=='mouse')return;
    var g=mouseGesture,x=e.clientX,y=e.clientY;
    // Coalesced pointer samples can precede the first visible motion. Keep the
    // gesture alive until primary-button release and redraw any changed range.
    dragTried=true;dragStart={learn:g.learn,x:g.x,y:g.y};
    var end=penWord(g.learn,x,y);
    if(end){g.moved=true;var rr=makeRange(g.word||end,end);if(rr){autoRange=rr;applyAutoRange(rr,g.learn);}}
  },{capture:true,passive:false});
  document.addEventListener('pointerup',function(e){
    if(!mouseGesture||e.pointerId!==mouseGesture.id)return;
    if(e.pointerType&&e.pointerType!=='mouse')return;
    var g=mouseGesture;
    var end=penWord(g.learn,e.clientX,e.clientY),range=end&&makeRange(g.word||end,end);
    // Input.dispatchMouseEvent reports buttons:0 on its compatibility move/up
    // events; the primary pointer and its movement are still the selection.
    if(!(g.moved&&range&&/\S/.test(range.toString())))return;
    mouseGesture=null;applyAutoRange(range,g.learn);draggingSel=false;dragStart=null;dragAnchorWord=null;dragTried=false;autoRange=null;
    if(g.moved){if(e.cancelable)e.preventDefault();}
    // Keep the chosen range in pendingRange. Only release the browser's
    // incidental character selection, never the toolbar's custom highlight.
    try{var s=window.getSelection();if(s&&!s.isCollapsed)s.removeAllRanges();}catch(ignore){}
  },true);
  document.addEventListener('pointercancel',function(e){
    if(mouseGesture&&e.pointerId===mouseGesture.id){mouseGesture=null;draggingSel=false;dragStart=null;autoRange=null;}
  },true);
  document.addEventListener('mousemove', function (e) {
    if (!draggingSel || !dragStart||mouseGesture&&e.pointerType==='mouse') return;
    if (currentModeBlocksDict()) return;

    var cx = e.clientX, cy = e.clientY;
    var sx = dragStart.x, sy = dragStart.y;

    // 距离阈值：超过 3px 就算拖拽
    if (!dragTried && Math.abs(cx - sx) < 3 && Math.abs(cy - sy) < 3) return;

    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(function () {
      rafPending = false;
      if (!draggingSel || !dragStart) return;
      var learn = dragStart.learn;

      // 起点词：第一次拖出去时确定，之后固定不变
      if (!dragAnchorWord) {
        dragAnchorWord = wordNear(learn, sx, sy, 16);
        if (!dragAnchorWord) dragAnchorWord = wordNear(learn, cx, cy, 16);
      }
      // 当前词：每次都按鼠标位置实时算
      var curWord = wordNear(learn, cx, cy, 16);

      // 两者都拿不到就保持原状（不误清）
      if (!dragAnchorWord && !curWord) return;
      if (!dragAnchorWord) dragAnchorWord = curWord;
      if (!curWord) curWord = dragAnchorWord;

      dragTried = true;
      var r = makeRange(dragAnchorWord, curWord);
      if (!r) return;
      autoRange = r;
      applyAutoRange(r, learn);
    });
  });

  document.addEventListener('mouseup', function (e) {
    if(mouseGesture)return;
    if(selectionGesture)return;
    var wasDragging = draggingSel;
    var hadRange = !!autoRange && !!autoRange.toString().trim();

    // 蒙版模式：先把划选范围内的句子显示出来，再清理选区
    if (isMasked() && hadRange && autoRange) {
      try {
        var txM = document.querySelector('#transcript .tx.learnable');
        if (txM) {
          var sids = {};
          Array.prototype.forEach.call(txM.querySelectorAll('.mask-sent'), function (n) {
            try {
              if (autoRange.intersectsNode(n)) {
                var sid = n.getAttribute('data-sent');
                if (sid) sids[sid] = 1;
              }
            } catch (err) { }
          });
          Object.keys(sids).forEach(function (k) { revealSentence(txM, k); });
        }
      } catch (err) { /* 忽略 */ }
    }

    draggingSel = false;
    dragStart = null;
    dragAnchorWord = null;
    dragTried = false;
    autoRange = null;

    // 松手后清掉浏览器可能产生的选区，避免弹原生菜单
    try {
      var s = window.getSelection();
      if (s && !s.isCollapsed) s.removeAllRanges();
    } catch (err) { /* 忽略 */ }

    // 现在的 click 由浏览器正常派发（selectstart 不阻断事件流）。
    // 只有「真的拖动出了选区」时才需要屏蔽随后的 click，避免拖选后误弹查词。

  });
  window.addEventListener('blur', function () {
    draggingSel = false;
    dragStart = null;
  });

  // 关闭选区工具条
  document.addEventListener('pointerdown', function (e) {
    if (!el.selbar || el.selbar.hidden) return;
    if(e.target.closest&&e.target.closest('#selBar,#sentCard,#wordCard'))return;
    if(e.isTrusted&&e.target.closest&&e.target.closest('.learnable'))return;
    hideSelBar();
  },true);
  document.addEventListener('mousedown', function (e) {
    if (!el.selbar || el.selbar.hidden) return;
    if (e.target.closest && e.target.closest('#selBar')) return;
    // 正在材料区开始新的拖选：这次由拖选逻辑接管，不要关掉刚弹出的提示条
    if (draggingSel) return;
    hideSelBar();
  });

  var dragCardRecord=null,cardResizeFrame=0;
  function dragCard(e,card,handle){
    if(dragCardRecord||card.hidden||e.button!==0&&e.pointerType!=='touch')return;
    if(card.contains(e.target)&&e.target.closest('button,a,input,textarea,select,[contenteditable="true"]'))return;
    var r=card.getBoundingClientRect();if(!r.width||!r.height)return;
    dragCardRecord={card:card,id:e.pointerId,type:e.pointerType,x:e.clientX,y:e.clientY,left:r.left,top:r.top};card.classList.add('card-moving');if(e.cancelable)e.preventDefault();
  }
  document.addEventListener('pointermove',function(e){var g=dragCardRecord;if(!g||g.id!==e.pointerId||g.type!==e.pointerType)return;e.stopPropagation();if(e.cancelable)e.preventDefault();fitFloatingCard(g.card,g.left+e.clientX-g.x,g.top+e.clientY-g.y);},{capture:true,passive:false});
  function finishCardDrag(e){var g=dragCardRecord;if(!g||g.id!==e.pointerId||g.type!==e.pointerType)return;dragCardRecord=null;g.card.classList.remove('card-moving');saveCardPositions();e.stopPropagation();}
  document.addEventListener('pointerup',finishCardDrag,true);document.addEventListener('pointercancel',finishCardDrag,true);
  window.addEventListener('resize',function(){cancelAnimationFrame(cardResizeFrame);cardResizeFrame=requestAnimationFrame(function(){getFloatingCards().forEach(function(c){if(c.hidden)return;var p=c._cetPosition||c.getBoundingClientRect();fitFloatingCard(c,p.x,p.y);});});});
  window.visualViewport&&window.visualViewport.addEventListener('resize',function(){getFloatingCards().forEach(function(c){if(c.hidden)return;var p=c._cetPosition||c.getBoundingClientRect();fitFloatingCard(c,p.x,p.y);});});
  var style=document.createElement('style');style.id='cet-floating-card-style';style.textContent='.word-card,.sent-card,.ink-card,.cet-card{animation:none!important;max-height:calc(100vh - 8px)!important;touch-action:pan-y!important;pointer-events:auto!important}[data-card-move],.wc-head,.sc-head,.card-drag{display:flex!important;cursor:grab!important;touch-action:none!important;user-select:none!important;-webkit-user-select:none!important}.card-grip{display:inline-block;flex:0 0 auto;padding:4px 0;color:var(--muted,#735e46);font-size:15px;cursor:grab;touch-action:none}.wc-head,.sc-head{flex-grow:0!important;flex-shrink:0!important}.word-card .wc-head,.sent-card .sc-head{position:sticky!important;top:0!important;background:var(--wb-paper,#fbf8f1)!important;z-index:6!important}.sent-card .sc-head{padding:14px 18px!important;border-bottom:1px solid var(--line-2,#d8ccba)!important}.word-card .wc-head{padding:2px 0 8px!important;min-height:40px;align-items:center!important}.word-card .wc-head .wc-close{margin-left:auto}.card-moving{box-shadow:0 6px 24px rgba(0,0,0,.15)!important;opacity:.98!important}.card-drag button,.card-drag a{touch-action:manipulation!important}';document.head.appendChild(style);
  /* ---------------- 划句工具条事件 ---------------- */
  var selTouch=null,lastSelRelease=null;
  if (el.selbar) el.selbar.addEventListener('pointerdown',function(e){if(e.pointerType!=='touch'&&e.pointerType!=='pen')return;var btn=e.target.closest('button');if(!btn)return;selTouch={id:e.pointerId,type:e.pointerType,x:e.clientX,y:e.clientY,btn:btn,at:Date.now()};},true);
  function releaseSelButton(e){
    var press=selTouch,target=e.target.closest&&e.target.closest('button');
    if(!press||!target||press.btn!==target||press.type!==e.pointerType||press.id!==e.pointerId||Date.now()-press.at>1800||Math.hypot(e.clientX-press.x,e.clientY-press.y)>16)return;
    selTouch=null;e.preventDefault();e.stopImmediatePropagation();lastSelRelease={btn:target,at:Date.now()};target.click();
  }
  document.addEventListener('pointerup',releaseSelButton,true);
  document.addEventListener('pointercancel',function(e){if(selTouch&&selTouch.id===e.pointerId)selTouch=null;},true);
  if(navigator.maxTouchPoints>0||'ontouchstart' in window)document.addEventListener('touchstart',function(e){if(e.touches.length!==1)return;var p=e.touches[0],btn=document.elementFromPoint(p.clientX,p.clientY);btn=btn&&btn.closest&&btn.closest('#selBar button,[data-card-move]');if(!btn)return;
    if(btn.closest('#selBar'))selTouch={id:p.identifier,type:'touch',x:p.clientX,y:p.clientY,btn:btn,at:Date.now()};
    else {var c=btn.closest('.word-card,.sent-card,.ink-card,.cet-card');if(c)dragCard(e,c,btn);}
  },{capture:true,passive:false});
  document.addEventListener('touchend',function(e){var p=selTouch,t=e.changedTouches&&e.changedTouches[0];if(!p||!t||p.id!==t.identifier)return;selTouch=null;if(Date.now()-p.at>1800||Math.hypot(t.clientX-p.x,t.clientY-p.y)>16)return;var u=document.elementFromPoint(t.clientX,t.clientY);u=u&&u.closest&&u.closest('button');if(u!==p.btn)return;
    e.preventDefault();e.stopImmediatePropagation();lastSelRelease={btn:u,at:Date.now()};u.click();
  },true);
  document.addEventListener('touchcancel',function(e){if(selTouch&&e.changedTouches&&Array.from(e.changedTouches).some(function(t){return t.identifier===selTouch.id;}))selTouch=null;},true);
  document.addEventListener('pointerdown',function(e){if(!e.target.closest||!e.target.closest('[data-card-move]'))return;var h=e.target.closest('[data-card-move]'),c=h.closest('.word-card,.sent-card,.ink-card,.cet-card');if(!c||e.target.closest('button,a,input,textarea,select,[contenteditable="true"]'))return;dragCard(e,c,h);},true);
  el.wcard.addEventListener('mousedown',function(e){if(e.target.closest&&e.target.closest('.wc-head,button,a,input,textarea,select'))e.stopPropagation();},true);
  document.addEventListener('click',function(e){
    var t=e.target.closest&&e.target.closest('#selBar [data-sel]');if(!t)return;e.preventDefault();e.stopImmediatePropagation();
    if(lastSelRelease&&lastSelRelease.btn===t&&Date.now()-lastSelRelease.at<650){lastSelRelease=null;if(e.isTrusted||e.detail>0)return;}
    var act=t.getAttribute('data-sel'),payload=selCtx&&{text:selCtx.text,src:selCtx.src,rect:selCtx.rect};
    if(!payload||currentModeBlocksDict()||isMasked()){if(act==='close')hideSelBar();return;}
    try{var s=getSelection();if(s&&!s.isCollapsed)s.removeAllRanges();}catch(ignore){}
    if(act==='analyze'){hideSelBar();openSentenceAnalysis(payload.text,payload.src);}
    else if(act==='copy'){copyText(payload.text);hideSelBar();}
    else if(act==='close')hideSelBar();
    else if(act==='markNo'||act==='markImp'){toggleMark(payload.text,act==='markNo'?'no':'imp');hideSelBar();}
    else if(act==='word'||act==='aiword'){
      var m=payload.text.match(/[A-Za-z][A-Za-z\u2019'\-]*/);if(!m){hideSelBar();toast('请选择英文单词');return;}
      var ai=act==='aiword';if(ai&&(!window.CETAI||!CETAI.isReady())){hideSelBar();toast('请先在设置中配置 AI');return;}
      hideSelBar();var anchor=findWordAnchor(m[0],payload.rect);if(!anchor){toast('请再点一下原文中的单词');return;}
      showWordCard(anchor.getAttribute('data-word'),anchor,payload.src);if(ai)forceWordAI(anchor.getAttribute('data-word'),anchor);
    }
  },true);

  /** 规范化单词：统一直/弯引号与连字符，去空白，转小写 */
  function normWord(s) {
    return String(s || '')
      .replace(/[\u2018\u2019\u02BC\u0060\u00B4]/g, "'")
      .replace(/[\u2010\u2011\u2012\u2013\u2014\u2212]/g, '-')
      .replace(/\s+/g, '')
      .toLowerCase();
  }

  /**
   * 找页面上对应的单词元素。
   * @param {string} word 目标词
   * @param {object} rect 参考位置（工具条附近的选区矩形），用于优先选最近的
   */
  function findWordAnchor(word, rect) {
    var target = normWord(word);
    if (!target) return null;
    var spans = document.querySelectorAll('.learnable .w[data-word]');
    var best = null, bestDist = Infinity;
    var cx = rect ? (rect.left + (rect.width || 0) / 2) : null;
    var cy = rect ? (rect.top + (rect.height || 0) / 2) : null;
    for (var i = 0; i < spans.length; i++) {
      var w = spans[i].getAttribute('data-word');
      if (normWord(w) !== target) continue;
      if (cx === null) return spans[i];          // 没给参考点：取第一个
      var r = spans[i].getBoundingClientRect();
      var dx = (r.left + r.width / 2) - cx;
      var dy = (r.top + r.height / 2) - cy;
      var d = dx * dx + dy * dy;
      if (d < bestDist) { bestDist = d; best = spans[i]; }
    }
    return best;
  }

  function copyText(t) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(function () { toast('已复制'); }, function () { fallbackCopy(t); });
      } else fallbackCopy(t);
    } catch (e) { fallbackCopy(t); }
  }
  function fallbackCopy(t) {
    try {
      var ta = document.createElement('textarea');
      ta.value = t;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      toast('已复制');
    } catch (e) { toast('复制失败，请手动选择'); }
  }

  /* ---------------- 句子分析卡片事件 ---------------- */
  if (el.scard) {
    el.scard.addEventListener('click', function (e) {
      e.stopPropagation();
      var t = e.target.closest ? e.target.closest('[data-sc]') : null;
      if (!t) return;
      if (t.getAttribute('data-sc') === 'close') { closeSentCard(); return; }
      if (t.getAttribute('data-sc') === 'copy') {
        var s = el.scard.querySelector('.sc-sent');
        if (s) copyText(s.textContent);
      }
    });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (el.scard && !el.scard.hidden) { closeSentCard(); return; }
      if (el.selbar && !el.selbar.hidden) hideSelBar();
    }
  });

  if (!storageOk) toast('当前环境禁用了浏览器本地存储（常见于内置预览窗口 / 隐私模式），作答进度刷新后会丢失。请用 Edge 或 Chrome 直接打开本页面。');
  boot();
})();
