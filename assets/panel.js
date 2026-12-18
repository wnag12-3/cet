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
        if (answered > 0 && s.mode !== 'analysis') {
          pending = {
            paperId: s.p,
            mode: s.mode || 'practice',
            idx: Number(s.idx) || 0,
            answered: answered
          };
        }
      }
    } catch (e) { pending = null; }

    return {
      week: {
        days: days,
        activeDays: activeDays,
        answered: weekAnswered,
        correct: weekCorrect,
        rate: weekAnswered >= MIN_SAMPLE ? Math.round(weekCorrect / weekAnswered * 100) : null,
        sampleEnough: weekAnswered >= MIN_SAMPLE
      },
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

  function renderPanel(mount, panel, deps) {
    if (!mount) return;
    deps = deps || {};
    var w = panel.week;

    var h = '';

    /* ---- 无记录：引导状态 ---- */
    if (!panel.hasHistory) {
      h += '<div class="lp-empty">';
      h += '<div class="lp-empty-ico" data-icon="chart"></div>';
      h += '<div class="lp-empty-t">还没有练习记录</div>';
      h += '<div class="lp-empty-d">完成第一套练习后，这里会显示你的练习天数、答题量和各题型正确率。</div>';
      h += '<div class="lp-empty-acts"><a class="btn primary" href="practice.html">开始第一次练习 →</a></div>';
      h += '</div>';
      mount.innerHTML = h;
      return;
    }

    /* ---- 顶部三项概览 ---- */
    h += '<div class="lp-cards">';

    h += '<div class="lp-card">';
    h += '<div class="lp-k">近 7 天练习</div>';
    h += '<div class="lp-v">' + w.activeDays + '<small>天</small></div>';
    h += '<div class="lp-sub">' + (w.activeDays === 0 ? '这周还没练' : (w.activeDays >= 5 ? '保持得不错' : '继续加油')) + '</div>';
    h += '<div class="lp-days">';
    w.days.forEach(function (d) {
      var cls = d.rounds > 0 ? ' on' : '';
      h += '<i class="' + cls.trim() + '" title="' + d.label + '：' + d.rounds + ' 次练习"></i>';
    });
    h += '</div></div>';

    h += '<div class="lp-card">';
    h += '<div class="lp-k">近 7 天答题</div>';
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
      h += '<div class="lp-g-none">还没有分题型数据。完成一次练习或模考后，这里会按听力 / 阅读 / 写作 / 翻译分别统计。</div>';
    }
    h += '</div>';

    /* ---- 待办入口 ---- */
    h += '<div class="lp-links">';
    if (panel.pending) {
      var pw = null;
      try { pw = deps.findPaper ? deps.findPaper(panel.pending.paperId) : null; } catch (e) { pw = null; }
      var pTitle = pw ? pw.title : panel.pending.paperId;
      var pTotal = pw && pw.questions ? pw.questions.length : 0;
      h += '<a class="lp-link lp-resume" href="practice.html?paper=' + encodeURIComponent(panel.pending.paperId)
        + '&mode=' + encodeURIComponent(panel.pending.mode) + '">';
      h += '<span class="lp-link-ico">▶</span>';
      h += '<span class="lp-link-b"><b>继续上次未完成的练习</b>';
      h += '<em>' + esc(pTitle) + (pTotal ? '　已答 ' + panel.pending.answered + ' / ' + pTotal + ' 题' : '') + '</em></span>';
      h += '<span class="lp-link-go">继续 →</span>';
      h += '</a>';
    }
    h += '<div class="lp-quick">';
    h += '<a class="lp-q" href="practice.html?goto=wrong"><b>' + panel.wrongCount + '</b><span>错题</span></a>';
    h += '<a class="lp-q" href="practice.html?goto=vocab"><b>' + panel.vocabCount + '</b><span>生词</span></a>';
    h += '<a class="lp-q" href="practice.html?goto=special"><b>专项</b><span>按题型练</span></a>';
    h += '<a class="lp-q" href="practice.html?goto=data"><b>备份</b><span>导出记录</span></a>';
    h += '</div>';
    h += '</div>';

    mount.innerHTML = h;
  }

  /* ---------------------------------------------------------------- *
   * 渲染：今日复习清单
   * ---------------------------------------------------------------- */
  function renderReview(mount, list, handlers) {
    if (!mount) return;
    handlers = handlers || {};
    var h = '';

    h += '<div class="rv-head">';
    h += '<div class="rv-head-l">';
    h += '<div class="rv-title">今日复习清单</div>';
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

    /* ---- 空状态 ---- */
    if (list.total === 0) {
      var noWrong = (handlers.wrongCount || 0) === 0;
      var noVocab = (handlers.vocabCount || 0) === 0;
      h += '<div class="rv-empty">';
      h += '<div class="rv-empty-ico" data-icon="check"></div>';
      h += '<div class="rv-empty-t">今天没有待复习的内容</div>';
      h += '<div class="rv-empty-d">';
      if (noWrong && noVocab) {
        h += '错题本和生词本都是空的。先去练几道题，答错的题会自动收进错题本，点过的单词也会进生词本。';
      } else {
        h += '今天的复习项目都完成了。（错题 ' + (handlers.wrongCount || 0) + ' · 生词 ' + (handlers.vocabCount || 0) + '）';
      }
      h += '</div>';
      h += '<div class="rv-empty-acts">';
      h += '<a class="btn primary" href="practice.html">开始练习 →</a>';
      h += '<a class="btn ghost" href="practice.html?goto=wrong">查看错题本</a>';
      h += '</div>';
      h += '</div>';
      mount.innerHTML = h;
      return;
    }

    /* ---- 全部完成 ---- */
    if (list.allDone) {
      h += '<div class="rv-done-tip"><span class="ico-inline" data-icon="check"></span>今天的复习清单已全部完成，明天再来看看。</div>';
    }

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
          + (done ? '✓ 已完成' : '标记完成') + '</button>';
        h += '</div></div>';
      });
      h += '</div>';
      h += '<div class="rv-sec-note">点「去复习」会进入错题重练，答对后这道题会自动从错题本移除。</div>';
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
          + (done ? '✓ 已完成' : '标记完成') + '</button>';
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
