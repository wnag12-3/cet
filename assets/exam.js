/*!
 * cet-free · 刷题与判分核心
 * 纯函数、无副作用；浏览器中暴露为 window.CETExam，Node 中可直接 require。
 * 依赖 core.js 的题型表（优先读取，加载不到时用内置兜底）。
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./core.js'));
  else root.CETExam = factory(root.CETCore);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Core) {
  'use strict';

  var TYPES = (Core && Core.TYPES) || {};
  var GROUPS = ['听力', '阅读', '写作', '翻译'];

  var FALLBACK_INFO = {
    listening_news:         { label: '听力·短篇新闻', group: '听力', choice: true },
    listening_conversation: { label: '听力·长对话',   group: '听力', choice: true },
    listening_passage:      { label: '听力·篇章',     group: '听力', choice: true },
    listening_lecture:      { label: '听力·讲座/讲话', group: '听力', choice: true },
    reading_cloze:          { label: '阅读·选词填空', group: '阅读', choice: true },
    reading_matching:       { label: '阅读·段落匹配', group: '阅读', choice: true },
    reading_careful:        { label: '阅读·仔细阅读', group: '阅读', choice: true },
    translation:            { label: '翻译',          group: '翻译', choice: false },
    writing:                { label: '写作',          group: '写作', choice: false }
  };

  function infoOf(q) {
    return TYPES[q && q.type] || FALLBACK_INFO[q && q.type] || { label: (q && q.type) || '题目', group: '阅读', choice: true };
  }
  function isChoice(q) { return !!infoOf(q).choice; }
  function groupOf(q) { return infoOf(q).group || '阅读'; }
  function isListening(q) { return /^listening_/.test(String((q && q.type) || '')); }
  function isSubjective(q) { return !isChoice(q); }

  /* ------------------------------------------------------------------ *
   * 710 分制分值
   * 真实卷面：听力 35%（短篇新闻/长对话 7.1 分，听力篇章四级 14.2、六级 7.1，
   * 讲座/讲话 14.2）；阅读 35%（选词填空 3.55、段落匹配 7.1、仔细阅读 14.2）；
   * 写作 15% = 106.5；翻译 15% = 106.5。
   * 题库里 writing / translation 的 score 常按 15 分制写，这里自动折算 ×7.1。
   * ------------------------------------------------------------------ */
  var DEFAULT_SCORES = {
    listening_news: 7.1, listening_conversation: 7.1, listening_passage: 14.2, listening_lecture: 14.2,
    reading_cloze: 3.55, reading_matching: 7.1, reading_careful: 14.2,
    writing: 106.5, translation: 106.5
  };

  function round2(n) { return Math.round(Number(n) * 100) / 100; }

  function defaultScore(q, level) {
    if (q && q.type === 'listening_passage' && level === 'CET6') return 7.1;
    var d = q ? DEFAULT_SCORES[q.type] : null;
    return d != null ? d : 0;
  }

  /** 单题满分（710 分制） */
  function fullScore(q, level) {
    var s = Number(q && q.score);
    if (!(s > 0)) s = defaultScore(q, level || 'CET4');
    if (!isChoice(q)) return s <= 15 ? round2(s * 7.1) : round2(s);
    return round2(s);
  }

  /* ------------------------------------------------------------------ *
   * 写作 / 翻译自评档次（四六级 15 分制常见分档）
   * ------------------------------------------------------------------ */
  var BANDS = [
    { v: 14, label: '13–15 分', desc: '切题，表达清楚，基本无语言错误' },
    { v: 11, label: '10–12 分', desc: '基本切题，意思连贯，有少量语言错误' },
    { v: 8,  label: '7–9 分',   desc: '大体切题，有些地方表达不清，语言错误较多' },
    { v: 5,  label: '4–6 分',   desc: '勉强切题，连贯性差，语言错误多且严重' },
    { v: 2,  label: '1–3 分',   desc: '条理不清，思路紊乱，多数句子有错误' },
    { v: 0,  label: '0 分',     desc: '未作答，或内容与题目完全无关' }
  ];

  function bandOf(v) {
    for (var i = 0; i < BANDS.length; i++) { if (Number(v) === BANDS[i].v) return BANDS[i]; }
    return null;
  }

  /** 按自评档次把满分折算成得分（四舍五入到 0.01） */
  function subjectiveEarned(full, bandV) {
    var b = Number(bandV);
    if (!isFinite(b) || b < 0) return 0;
    return round2(Number(full) * b / 15);
  }

  /* ------------------------------------------------------------------ *
   * 作答清洗：answers[qid] 可以是 "B"（或 {picked:"B"}）或 {text:"..."}
   * ------------------------------------------------------------------ */
  function cleanPicked(a) {
    if (a == null) return '';
    if (typeof a === 'string') return a.trim().toUpperCase();
    return String(a.picked != null ? a.picked : (a.answer != null ? a.answer : '')).trim().toUpperCase();
  }
  function cleanText(a) {
    if (a == null) return '';
    if (typeof a === 'string') return a;
    return String(a.text != null ? a.text : '');
  }

  /* ------------------------------------------------------------------ *
   * 判分
   *   paper    —— 题库里的一套试卷
   *   answers  —— { qid: "B" | { picked } | { text } }
   *   bands    —— { qid: 14 } 写作 / 翻译的自评档次分值（0,2,5,8,11,14）
   * 返回 { items, groups, choice, subjective, total }
   * ------------------------------------------------------------------ */
  function grade(paper, answers, bands) {
    answers = answers || {};
    bands = bands || {};
    var groups = {};
    GROUPS.forEach(function (g) {
      groups[g] = { name: g, earned: 0, full: 0, total: 0, choiceTotal: 0, choiceCorrect: 0, choiceAnswered: 0, subTotal: 0, subScored: 0, subAnswered: 0 };
    });

    var items = [];
    var choice = { total: 0, answered: 0, correct: 0, earned: 0, full: 0 };
    var subjective = { total: 0, answered: 0, scored: 0, earned: 0, full: 0 };

    (paper.questions || []).forEach(function (q, idx) {
      var info = infoOf(q);
      var g = info.group || '阅读';
      var full = fullScore(q, paper.level);
      var qid = q.id || ('q' + (idx + 1));
      var grp = groups[g] || (groups[g] = { name: g, earned: 0, full: 0, total: 0, choiceTotal: 0, choiceCorrect: 0, choiceAnswered: 0, subTotal: 0, subScored: 0, subAnswered: 0 });

      var it = {
        id: qid, number: q.number != null ? q.number : null, index: idx, type: q.type,
        group: g, full: full, choice: !!info.choice,
        picked: '', correct: false, answered: false, earned: 0,
        text: '', band: null, hasBand: false
      };

      grp.total++; grp.full += full;

      if (info.choice) {
        it.picked = cleanPicked(answers[qid]);
        it.answered = !!it.picked;
        it.correct = !!it.picked && it.picked === q.answer;
        it.earned = it.correct ? full : 0;

        choice.total++; choice.full += full;
        if (it.answered) { choice.answered++; grp.choiceAnswered++; }
        if (it.correct) { choice.correct++; grp.choiceCorrect++; }
        choice.earned += it.earned;
        grp.choiceTotal++; grp.earned += it.earned;
      } else {
        it.text = cleanText(answers[qid]);
        it.answered = !!it.text.trim();
        var rawBand = bands[qid];
        var hasBand = rawBand !== null && rawBand !== undefined && rawBand !== '' && isFinite(Number(rawBand));
        it.hasBand = hasBand;
        it.band = hasBand ? Number(rawBand) : null;
        it.earned = hasBand ? subjectiveEarned(full, it.band) : 0;

        subjective.total++; subjective.full += full;
        if (it.answered) { subjective.answered++; grp.subAnswered++; }
        if (hasBand) { subjective.scored++; grp.subScored++; }
        subjective.earned += it.earned;
        grp.subTotal++; grp.earned += it.earned;
      }
      items.push(it);
    });

    choice.full = round2(choice.full); choice.earned = round2(choice.earned);
    subjective.full = round2(subjective.full); subjective.earned = round2(subjective.earned);
    GROUPS.forEach(function (g) {
      groups[g].full = round2(groups[g].full);
      groups[g].earned = round2(groups[g].earned);
    });

    var totalFull = round2(choice.full + subjective.full);
    var totalEarned = round2(choice.earned + subjective.earned);
    return {
      paperId: paper.id, level: paper.level,
      items: items, groups: groups,
      choice: choice, subjective: subjective,
      total: { earned: totalEarned, full: totalFull, percent: totalFull > 0 ? Math.round(totalEarned / totalFull * 100) : 0 }
    };
  }

  /* ------------------------------------------------------------------ *
   * 杂项辅助
   * ------------------------------------------------------------------ */
  /** 秒 → mm:ss（超过 60 分钟时分钟数继续累加，如 125:00） */
  function fmtTime(sec) {
    var s = Math.max(0, Math.floor(Number(sec) || 0));
    var m = Math.floor(s / 60), r = s % 60;
    return (m < 10 ? '0' + m : '' + m) + ':' + (r < 10 ? '0' + r : '' + r);
  }

  /** 从段落匹配正文里取段落字母（A) / B. / C、 开头） */
  function paragraphLetters(text) {
    var out = [], re = /(?:^|\n)[\s\u3000]*([A-Z])\s*[).、:：]\s?/g, m;
    while ((m = re.exec(String(text || '')))) {
      if (out.indexOf(m[1]) < 0) out.push(m[1]);
    }
    return out;
  }

  /** 选词填空正文里的空格编号，如 [26] → ["26"] */
  function blankNumbers(text) {
    var out = [], re = /\[(\d{1,3})\]/g, m;
    while ((m = re.exec(String(text || '')))) out.push(m[1]);
    return out;
  }

  /**
   * 音频候选地址：原样优先；相对路径再尝试 data/ 前缀（兼容文档里 data/audio/... 的放法）
   */
  function audioSources(audio) {
    var a = String(audio || '').trim();
    if (!a) return [];
    if (/^(?:https?:|data:|blob:|\/\/|\/)/i.test(a)) return [a];
    var list = [a];
    var norm = a.replace(/^\.\//, '');
    if (norm.indexOf('data/') !== 0) list.push('data/' + norm);
    return list;
  }

  /** 英文词数（翻译/写作的篇幅提示）；含中文时按字数提示 */
  function textStat(text) {
    var s = String(text || '').trim();
    if (!s) return { words: 0, chars: 0, cjk: 0 };
    var cjk = (s.match(/[\u4e00-\u9fff]/g) || []).length;
    return { words: s.split(/\s+/).filter(Boolean).length, chars: s.length, cjk: cjk };
  }

  return {
    GROUPS: GROUPS, BANDS: BANDS, DEFAULT_SCORES: DEFAULT_SCORES,
    infoOf: infoOf, isChoice: isChoice, isSubjective: isSubjective, isListening: isListening, groupOf: groupOf,
    defaultScore: defaultScore, fullScore: fullScore,
    bandOf: bandOf, subjectiveEarned: subjectiveEarned,
    grade: grade,
    fmtTime: fmtTime, paragraphLetters: paragraphLetters, blankNumbers: blankNumbers,
    audioSources: audioSources, textStat: textStat
  };
});
