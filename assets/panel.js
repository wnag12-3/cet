/*!
 * cet-free · 学习面板 + 今日复习清单
 * 纯函数 + 受限 DOM 操作；依赖 window.CETCore / CETExam / 宿主提供的钩子。
 *
 * 设计原则：
 *   1. 完全复用现有本地存储（cet_records_v1 / cet_vocab_v1 / cet_wrongq_v1），不新建一套数据
 *   2. 新增的只有 cet_review_v1 —— 记录「今天点过完成」，不是间隔重复算法
 *   3. 题量不足时明确说「练习题量不足」，绝不推测成绩
 */
(function (root) {
  'use strict';

  var K_REC = 'cet_records_v1';
  var K_SES = 'cet_session_v1';
  var K_VOCAB = 'cet_vocab_v1';
  var K_WRONGQ = 'cet_wrongq_v1';
  var K_REVIEW = 'cet_review_v1';

  var MIN_SAMPLE = 5;      // 少于这个题量就不给正确率
  var MAX_QUESTIONS = 12;  // 今日复习最多列几道题
  var MAX_WORDS = 8;       // 今日复习最多列几个词

  /* ---------------------------------------------------------------- *
   * 工具
   * ---------------------------------------------------------------- */
  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  /** 本地日期键，避免 toISOString 的时区偏移 */
  function dayKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function dayKeyOf(ts) {
    var n = Number(ts);
    if (!isFinite(n) || n <= 0) return '';
    return dayKey(new Date(n));
  }

  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var o = JSON.parse(raw);
      if (o && typeof o === 'object') return o;
    } catch (e) { /* 忽略损坏数据 */ }
    return fallback;
  }

  /** 统一读取现有记录，字段缺失时补默认值 */
  function readRecords() {
    var o = readJSON(K_REC, null) || {};
    var history = Array.isArray(o.history) ? o.history.filter(function (r) {
      return r && typeof r === 'object' && r.at;
    }) : [];
    var wrong = (o.wrong && typeof o.wrong === 'object' && !Array.isArray(o.wrong)) ? o.wrong : {};
    return { history: history, wrong: wrong };
  }

  function readVocab() {
    var o = readJSON(K_VOCAB, null) || {};
    var w = (o.words && typeof o.words === 'object' && !Array.isArray(o.words)) ? o.words : {};
    return w;
  }

  /* ---------------------------------------------------------------- *
   * 今日复习记录（新增，按本地日期区分）
   * ---------------------------------------------------------------- */
  function loadReview() {
    var o = readJSON(K_REVIEW, null);
    if (!o) return {};
    // 过滤掉结构不对的日期
    var out = {};
    Object.keys(o).forEach(function (k) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
      if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) out[k] = o[k];
    });
    return out;
  }

  var reviewData = loadReview();

  function saveReview() {
    try { localStorage.setItem(K_REVIEW, JSON.stringify(reviewData)); return true; }
    catch (e) { return false; }
  }

  /** 只保留最近 30 天，避免无限增长 */
  function pruneReview() {
    var cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 30);
    var limit = dayKey(cutoff);
    var changed = false;
    Object.keys(reviewData).forEach(function (k) {
      if (k < limit) { delete reviewData[k]; changed = true; }
    });
    if (changed) saveReview();
  }

  function todayMap() {
    var k = dayKey();
    if (!reviewData[k] || typeof reviewData[k] !== 'object') reviewData[k] = {};
    return reviewData[k];
  }
  function isDone(key) { return !!todayMap()[key]; }
  function mark(key, done) {
    var t = todayMap();
    if (done) t[key] = true; else delete t[key];
    saveReview();
  }

  /* ---------------------------------------------------------------- *
   * 学习面板数据
   * ---------------------------------------------------------------- */
  function computePanel(deps) {
    deps = deps || {};
    var rec = readRecords();
    var vocabWords = readVocab();
    var hist = rec.history;

    /* ---- 近 7 天 ---- */
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    var days = [];
    for (var i = 6; i >= 0; i--) {
      var d = new Date(today);
      d.setDate(d.getDate() - i);
      days.push({ key: dayKey(d), label: (d.getMonth() + 1) + '/' + d.getDate(), answered: 0, correct: 0, rounds: 0 });
    }
    var dayIdx = {};
    days.forEach(function (d, i) { dayIdx[d.key] = i; });

    var weekAnswered = 0, weekCorrect = 0, activeDays = 0;
    hist.forEach(function (r) {
      var k = dayKeyOf(r.at);
      var i = dayIdx[k];
      if (i === undefined) return;
      days[i].answered += Number(r.answered) || 0;
      days[i].correct += Number(r.correct) || 0;
      days[i].rounds += 1;
    });
    days.forEach(function (d) {
      weekAnswered += d.answered;
      weekCorrect += d.correct;
      if (d.rounds > 0) activeDays++;
    });

    /* ---- 分题型正确率（累加所有历史分组数据） ---- */
    var byGroup = {};
    hist.forEach(function (r) {
      if (!r.groups || typeof r.groups !== 'object') return;
      Object.keys(r.groups).forEach(function (g) {
        var x = r.groups[g];
        if (!x || typeof x !== 'object') return;
        var a = Number(x.answered) || 0, c = Number(x.correct) || 0;
        if (a <= 0) return;
        if (!byGroup[g]) byGroup[g] = { answered: 0, correct: 0 };
        byGroup[g].answered += a;
        byGroup[g].correct += c;
      });
    });

    /* ---- 未完成的练习 ---- */
    var pending = null;
    try {
      var s = readJSON(K_SES, null);
      if (s && s.p && s.answers && typeof s.answers === 'object') {
        var answered = Object.keys(s.answers).length;
        if (s.mode === 'practice' || s.mode === 'mock') {
          pending = {
            paperId: s.p,
            mode: s.mode || 'practice',
            idx: Number(s.idx) || 0,
            answered: answered
          };
        }
      }
    } catch (e) { pending = null; }

    /* ---- 最近一次练习（按完成时间取最新一条 practice / mock） ---- */
    var last = null;
    var lastRec = null;
    for (var hi = 0; hi < hist.length; hi++) {
      var hr = hist[hi];
      if (!hr) continue;
      var hmode = hr.mode || '';
      // 只认 练习 / 模考（错题重练、专项不写入 history，这里也排除掉）
      if (hmode !== 'practice' && hmode !== 'mock') continue;
      var ht = Number(hr.at) || 0;
      if (!ht) continue;
      if (!lastRec || ht > lastRec.at) lastRec = { r: hr, at: ht };
    }
    if (lastRec) {
      var lr = lastRec.r;
      var lpid = lr.p || '';
      var ltitle = lr.title || '';
      var lmode = lr.mode || 'practice';
      // 试卷是否还在题库里（由 home.js 传入的 findPaper 判断）
      // 注意：题库未加载完时 findPaper 恒为假，不能误判成「已下架」
      var bankReady = (typeof deps.bankReady === 'function') ? !!deps.bankReady() : true;
      var inBank = bankReady && !!(deps.findPaper && lpid && deps.findPaper(lpid));

      // 正确率（仅练习）：有作答数据且答对/作答字段齐全才算
      var lrate = null;
      var lcorrect = Number(lr.correct);
      var lanswered = Number(lr.answered);
      if (lmode === 'practice' && isFinite(lcorrect) && isFinite(lanswered) && lanswered > 0) {
        lrate = Math.round(lcorrect / lanswered * 100);
      }

      // 模考估算分：earned / full
      var lest = null;
      var learned = Number(lr.earned);
      var lfull = Number(lr.full);
      if (lmode === 'mock' && isFinite(learned) && isFinite(lfull) && lfull > 0) {
        lest = Math.round(learned);
      }

      last = {
        id: lr.id || '',
        paperId: lpid,
        title: ltitle,
        mode: lmode,
        at: lastRec.at,
        day: dayKeyOf(lastRec.at),
        rate: lrate,
        correct: isFinite(lcorrect) ? lcorrect : null,
        answered: isFinite(lanswered) ? lanswered : null,
        estimate: lest,
        inBank: inBank,
        bankReady: bankReady
      };
    }

    return {
      week: {
        days: days,
        activeDays: activeDays,
        answered: weekAnswered,
        correct: weekCorrect,
        rate: weekAnswered >= MIN_SAMPLE ? Math.round(weekCorrect / weekAnswered * 100) : null,
        sampleEnough: weekAnswered >= MIN_SAMPLE
      },
      last: last,
      byGroup: byGroup,
      wrongCount: Object.keys(rec.wrong).length,
      vocabCount: Object.keys(vocabWords).length,
      pending: pending,
      totalRounds: hist.length,
      hasHistory: hist.length > 0
    };
  }

  /* ---------------------------------------------------------------- *
   * 今日复习清单
   * ---------------------------------------------------------------- */
  function computeReview(deps) {
    deps = deps || {};
    var rec = readRecords();
    var vocabWords = readVocab();
    var wrongQ = readJSON(K_WRONGQ, {}) || {};

    /* ---- 错题项 ---- */
    var questions = [];
    Object.keys(rec.wrong).forEach(function (k) {
      var w = rec.wrong[k];
      if (!w || typeof w !== 'object') return;
      var pid = w.p, qid = w.q;
      if (!pid || !qid) return;
      var snap = wrongQ[k];
      var q = (snap && snap.q && typeof snap.q === 'object') ? snap.q : null;

      // 题库里还在的题优先（答案可能已修正）
      if (deps.findPaper && deps.infoOf) {
        var p = deps.findPaper(pid);
        if (p && Array.isArray(p.questions)) {
          for (var i = 0; i < p.questions.length; i++) {
            if (String(p.questions[i].id) === String(qid)) { q = p.questions[i]; break; }
          }
        }
      }

      // 找不到题库也照样列出——错题本本身有效，只是暂时没有题干可显示
      var info = (q && deps.infoOf) ? deps.infoOf(q) : null;
      if (!info) {
        var lab = (snap && snap.q && snap.q.type) ? snap.q.type : '';
        var g = '阅读';
        if (/^listening_/.test(lab)) g = '听力';
        else if (lab === 'writing') g = '写作';
        else if (lab === 'translation') g = '翻译';
        info = { group: g, label: lab || '题目' };
      }
      questions.push({
        key: 'q:' + k,
        rawKey: k,
        kind: 'question',
        pid: pid,
        qid: qid,
        title: w.title || (snap ? snap.ptitle : '') || '',
        number: (q && q.number != null) ? q.number : (w.n != null ? w.n : null),
        stem: (q && q.stem) ? q.stem : '',
        group: info.group || '阅读',
        label: info.label || '题目',
        answer: (q && q.answer) ? q.answer : '',
        count: Number(w.count) || 1,
        at: Number(w.at) || 0
      });
    });
    // 错的次数多的、最近的排前面
    questions.sort(function (a, b) {
      if (b.count !== a.count) return b.count - a.count;
      return b.at - a.at;
    });
    questions = questions.slice(0, MAX_QUESTIONS);

    /* ---- 生词项 ---- */
    var words = Object.keys(vocabWords).map(function (k) {
      var v = vocabWords[k] || {};
      return {
        key: 'w:' + k,
        rawKey: k,
        kind: 'word',
        word: v.w || k,
        def: v.def || '',
        pos: v.pos || '',
        src: v.src || '',
        at: Number(v.at) || 0
      };
    }).sort(function (a, b) { return b.at - a.at; }).slice(0, MAX_WORDS);

    var all = questions.concat(words);
    var done = all.filter(function (it) { return isDone(it.key); }).length;

    return {
      questions: questions,
      words: words,
      total: all.length,
      done: done,
      allDone: all.length > 0 && done === all.length
    };
  }

  /* ---------------------------------------------------------------- *
   * 渲染：学习面板
   * ---------------------------------------------------------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var GROUP_ORDER = ['听力', '阅读', '写作', '翻译'];

  function renderPanel(mount, panel) {
    if (!mount) return;
    var w = panel.week;

    var h = '';

    if (!panel.hasHistory) {
      mount.innerHTML = '<p class="lp-empty">暂无练习记录</p>';
      return;
    }

    /* ---- 最近一次练习（紧凑一行，放在概览上方） ---- */
    var last = panel.last;
    if (last) {
      h += '<div class="lp-last">';
      h += '<div class="lp-last-main">';
      var modeLabel = (last.mode === 'mock') ? '模考' : '';
      h += '<div class="lp-last-k">最近一次练习' + (modeLabel ? '<span class="lp-last-mode">' + modeLabel + '</span>' : '') + '</div>';
      h += '<div class="lp-last-t">' + esc(last.title || last.paperId || '未命名试卷') + '</div>';
      h += '<div class="lp-last-meta">' + esc(last.day || '') + '</div>';
      // 指标：模考显示估算分，练习显示正确率（无作答数据则省略）
      if (last.mode === 'mock' && last.estimate !== null) {
        h += '<div class="lp-last-stat">估算分 <b>' + last.estimate + '</b></div>';
      } else if (last.mode === 'practice' && last.rate !== null) {
        h += '<div class="lp-last-stat">正确率 <b>' + last.rate + '%</b></div>';
      }
      h += '</div>';
      // 查看解析：试卷还在题库里才给链接
      if (last.inBank) {
        var anaHref = 'practice.html?paper=' + encodeURIComponent(last.paperId) + '&mode=analysis';
        h += '<a class="lp-last-link" href="' + anaHref + '">查看解析</a>';
      }
      h += '</div>';
    }

    /* ---- 顶部三项概览 ---- */
    h += '<div class="lp-cards">';

    h += '<div class="lp-card">';
    h += '<div class="lp-k">练习天数</div>';
    h += '<div class="lp-v">' + w.activeDays + '<small>天</small></div>';
    h += '<div class="lp-days">';
    w.days.forEach(function (d) {
      var cls = d.rounds > 0 ? ' on' : '';
      h += '<i class="' + cls.trim() + '" title="' + d.label + '：' + d.rounds + ' 次练习"></i>';
    });
    h += '</div></div>';

    h += '<div class="lp-card">';
    h += '<div class="lp-k">答题量</div>';
    h += '<div class="lp-v">' + w.answered + '<small>题</small></div>';
    h += '<div class="lp-sub">' + (w.answered === 0 ? '还没有作答' : '答对 ' + w.correct + ' 题') + '</div>';
    h += '</div>';

    h += '<div class="lp-card">';
    h += '<div class="lp-k">选择题正确率</div>';
    if (w.rate === null) {
      h += '<div class="lp-v lp-na">—</div>';
      h += '<div class="lp-sub lp-warn">练习题量不足</div>';
    } else {
      h += '<div class="lp-v">' + w.rate + '<small>%</small></div>';
      h += '<div class="lp-sub">基于 ' + w.answered + ' 道选择题</div>';
    }
    h += '</div>';

    h += '</div>';

    /* ---- 分题型正确率 ---- */
    h += '<div class="lp-groups">';
    h += '<div class="lp-groups-t">各题型正确率</div>';
    var anyGroup = false;
    GROUP_ORDER.forEach(function (g) {
      var x = panel.byGroup[g];
      if (!x || x.answered <= 0) return;
      anyGroup = true;
      var rate = Math.round(x.correct / x.answered * 100);
      var enough = x.answered >= MIN_SAMPLE;
      h += '<div class="lp-g-row">';
      h += '<span class="lp-g-name">' + esc(g) + '</span>';
      if (enough) {
        h += '<span class="lp-g-bar"><i style="width:' + rate + '%"></i></span>';
        h += '<span class="lp-g-val">' + rate + '%<em>' + x.answered + ' 题</em></span>';
      } else {
        h += '<span class="lp-g-bar"><i style="width:0"></i></span>';
        h += '<span class="lp-g-val lp-na2">练习题量不足<em>' + x.answered + ' / ' + MIN_SAMPLE + '</em></span>';
      }
      h += '</div>';
    });
    if (!anyGroup) {
      h += '<div class="lp-g-none">暂无分题型数据</div>';
    }
    h += '</div>';

    mount.innerHTML = h;
  }

  /* ---------------------------------------------------------------- *
   * 渲染：今日复习清单
   * ---------------------------------------------------------------- */
  function renderReview(mount, list) {
    if (!mount) return;
    var h = '';

    h += '<div class="rv-head">';
    h += '<div class="rv-head-l">';
    h += '<h2 class="rv-title">今日复习</h2>';
    h += '<div class="rv-date">' + dayKey() + '</div>';
    h += '</div>';
    if (list.total > 0) {
      var pct = Math.round(list.done / list.total * 100);
      h += '<div class="rv-prog">';
      h += '<span>' + list.done + ' / ' + list.total + '</span>';
      h += '<span class="rv-prog-bar"><i style="width:' + pct + '%"></i></span>';
      h += '</div>';
    }
    h += '</div>';

    if (list.total === 0) {
      h += '<p class="rv-empty">暂无待复习内容</p>';
      mount.innerHTML = h;
      return;
    }

    if (list.allDone) h += '<p class="rv-done-tip">今日复习已完成</p>';

    /* ---- 错题项 ---- */
    if (list.questions.length) {
      h += '<div class="rv-sec">';
      h += '<div class="rv-sec-t">错题复习 <em>' + list.questions.length + '</em></div>';
      h += '<div class="rv-list">';
      list.questions.forEach(function (it) {
        var done = isDone(it.key);
        h += '<div class="rv-item' + (done ? ' done' : '') + '" data-rk="' + esc(it.key) + '">';
        h += '<div class="rv-item-main">';
        h += '<div class="rv-item-head">';
        h += '<span class="rv-no">' + (it.number != null ? esc(it.number) : '·') + '</span>';
        h += '<span class="rv-tag">' + esc(it.label) + '</span>';
        if (it.count > 1) h += '<span class="rv-cnt">错 ' + it.count + ' 次</span>';
        h += '</div>';
        if (it.stem) h += '<div class="rv-stem">' + esc(it.stem) + '</div>';
        h += '<div class="rv-src">' + esc(it.title) + '</div>';
        h += '</div>';
        h += '<div class="rv-item-acts">';
        h += '<button type="button" class="btn primary sm" data-rv="go" data-rk="' + esc(it.key) + '">去复习</button>';
        h += '<button type="button" class="btn ghost sm' + (done ? ' on' : '') + '" data-rv="toggle" data-rk="' + esc(it.key) + '">'
          + (done ? '已完成' : '标记完成') + '</button>';
        h += '</div></div>';
      });
      h += '</div>';
      h += '</div>';
    }

    /* ---- 生词项 ---- */
    if (list.words.length) {
      h += '<div class="rv-sec">';
      h += '<div class="rv-sec-t">生词回顾 <em>' + list.words.length + '</em></div>';
      h += '<div class="rv-list rv-words">';
      list.words.forEach(function (it) {
        var done = isDone(it.key);
        h += '<div class="rv-word' + (done ? ' done' : '') + '" data-rk="' + esc(it.key) + '">';
        h += '<div class="rv-w-main">';
        h += '<div class="rv-w-word">' + esc(it.word)
          + (it.pos ? '<span class="rv-w-pos">' + esc(it.pos) + '</span>' : '') + '</div>';
        h += '<div class="rv-w-def">' + (it.def ? esc(it.def) : '<i>暂无释义</i>') + '</div>';
        h += '</div>';
        h += '<div class="rv-item-acts">';
        h += '<button type="button" class="btn ghost sm" data-rv="word" data-rk="' + esc(it.key) + '">看释义</button>';
        h += '<button type="button" class="btn ghost sm' + (done ? ' on' : '') + '" data-rv="toggle" data-rk="' + esc(it.key) + '">'
          + (done ? '已完成' : '标记完成') + '</button>';
        h += '</div></div>';
      });
      h += '</div>';
      h += '</div>';
    }

    mount.innerHTML = h;
  }

  /* ---------------------------------------------------------------- *
   * 对外接口
   * ---------------------------------------------------------------- */
  root.CETPanel = {
    MIN_SAMPLE: MIN_SAMPLE,
    dayKey: dayKey,
    readRecords: readRecords,
    readVocab: readVocab,
    computePanel: computePanel,
    computeReview: computeReview,
    renderPanel: renderPanel,
    renderReview: renderReview,
    isDone: isDone,
    mark: mark,
    reloadReview: function () { reviewData = loadReview(); pruneReview(); },
    currentKeyList: function () { return Object.keys(todayMap()); }
  };

  pruneReview();

})(typeof window !== 'undefined' ? window : this);
