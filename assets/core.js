/*!
 * cet-free · 题库解析与校验核心（题库格式 v1）
 * 纯函数、无依赖，浏览器中暴露为 window.CETCore，Node 中可直接 require。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CETCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SCHEMA_VERSION = 1;

  /* ------------------------------------------------------------------ *
   * 题型定义
   * ------------------------------------------------------------------ */
  var TYPES = {
    listening_news:         { label: '听力·短篇新闻', short: '短篇新闻', group: '听力', choice: true },
    listening_conversation: { label: '听力·长对话',   short: '长对话',   group: '听力', choice: true },
    listening_passage:      { label: '听力·篇章',     short: '听力篇章', group: '听力', choice: true },
    listening_lecture:      { label: '听力·讲座/讲话', short: '讲座/讲话', group: '听力', choice: true },
    reading_cloze:          { label: '阅读·选词填空', short: '选词填空', group: '阅读', choice: true },
    reading_matching:       { label: '阅读·段落匹配', short: '段落匹配', group: '阅读', choice: true },
    reading_careful:        { label: '阅读·仔细阅读', short: '仔细阅读', group: '阅读', choice: true },
    translation:            { label: '翻译',          short: '翻译',     group: '翻译', choice: false },
    writing:                { label: '写作',          short: '写作',     group: '写作', choice: false }
  };

  var TYPE_ORDER = [
    'writing', 'listening_news', 'listening_conversation', 'listening_passage', 'listening_lecture',
    'reading_cloze', 'reading_matching', 'reading_careful', 'translation'
  ];

  var TYPE_ALIAS = {
    'writing': 'writing', '作文': 'writing', '写作': 'writing', 'essay': 'writing',
    'translation': 'translation', '翻译': 'translation', 'translate': 'translation',
    'listening_news': 'listening_news', '短篇新闻': 'listening_news', '新闻': 'listening_news', 'news': 'listening_news',
    'listening_conversation': 'listening_conversation', '长对话': 'listening_conversation', 'conversation': 'listening_conversation',
    'listening_passage': 'listening_passage', '听力篇章': 'listening_passage', '篇章': 'listening_passage', 'passage': 'listening_passage',
    'listening_lecture': 'listening_lecture', '讲座': 'listening_lecture', '讲话': 'listening_lecture',
    '讲座/讲话': 'listening_lecture', '讲座讲话': 'listening_lecture', 'lecture': 'listening_lecture', 'talk': 'listening_lecture',
    'reading_cloze': 'reading_cloze', '选词填空': 'reading_cloze', 'cloze': 'reading_cloze', 'banked_cloze': 'reading_cloze',
    'reading_matching': 'reading_matching', '段落匹配': 'reading_matching', '长篇阅读': 'reading_matching',
    '匹配': 'reading_matching', 'matching': 'reading_matching', 'long_reading': 'reading_matching',
    'reading_careful': 'reading_careful', '仔细阅读': 'reading_careful', 'careful': 'reading_careful', 'reading': 'reading_careful'
  };

  function normType(v) {
    var s = String(v == null ? '' : v).trim();
    if (!s) return null;
    var k = s.toLowerCase().replace(/\s+/g, '');
    return TYPE_ALIAS[k] || TYPE_ALIAS[s] || null;
  }

  function normLevel(v) {
    var s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, '');
    if (['cet4', 'cet-4', 'cet_4', '4', '四级', '英语四级', 'cet四级', 'cet4级'].indexOf(s) >= 0) return 'CET4';
    if (['cet6', 'cet-6', 'cet_6', '6', '六级', '英语六级', 'cet六级', 'cet6级'].indexOf(s) >= 0) return 'CET6';
    return null;
  }

  /* ------------------------------------------------------------------ *
   * CSV 表头别名（中文 / 英文均可，匹配前会去掉空格、括号、下划线、连字符）
   * ------------------------------------------------------------------ */
  var HEADER_ALIAS = {
    'paperid': 'paperid', '试卷id': 'paperid', '试卷编号': 'paperid', '试卷': 'paperid',
    'level': 'level', '级别': 'level', '等级': 'level',
    'year': 'year', '年份': 'year',
    'month': 'month', '月份': 'month',
    'set': 'set', '套数': 'set', '第几套': 'set',
    'title': 'title', '试卷标题': 'title', '标题': 'title', '名称': 'title',
    'durationminutes': 'durationminutes', '考试时长分钟': 'durationminutes', '考试时长': 'durationminutes', '时长': 'durationminutes',
    'number': 'number', '题号': 'number', '序号': 'number',
    'type': 'type', '题型': 'type',
    'score': 'score', '分值': 'score',
    'stem': 'stem', '题干': 'stem', '题目': 'stem',
    'answer': 'answer', '答案': 'answer', '参考答案': 'answer',
    'explanation': 'explanation', '解析': 'explanation', '答案解析': 'explanation',
    'passageid': 'passageid', '材料id': 'passageid', '材料编号': 'passageid', '文章id': 'passageid',
    'passagetitle': 'passagetitle', '材料标题': 'passagetitle',
    'passagetext': 'passagetext', '材料正文': 'passagetext', '材料内容': 'passagetext',
    'passageaudio': 'passageaudio', '听力音频': 'passageaudio', '音频': 'passageaudio',
    'passagetranscript': 'passagetranscript', '听力原文': 'passagetranscript', '原文': 'passagetranscript',
    'passagetranslation': 'passagetranslation', '材料译文': 'passagetranslation', '参考译文': 'passagetranslation',
    'optionsetid': 'optionsetid', '词库id': 'optionsetid', '选项组id': 'optionsetid',
    'optionset': 'optionset', '词库': 'optionset', '选项组': 'optionset', '备选词': 'optionset'
  };
  ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].forEach(function (c) {
    var C = c.toUpperCase();
    HEADER_ALIAS['option' + c] = 'option' + c;
    HEADER_ALIAS['选项' + c] = 'option' + c;
    HEADER_ALIAS['选项' + C] = 'option' + c;
  });

  function normalizeHeader(h) {
    return String(h == null ? '' : h)
      .replace(/^\uFEFF/, '')
      .toLowerCase()
      .replace(/[\s_\-—()（）\[\]【】]/g, '');
  }

  /* ------------------------------------------------------------------ *
   * 小工具
   * ------------------------------------------------------------------ */
  function str(v) { return v == null ? '' : String(v).trim(); }

  function toInt(v) {
    if (v == null || v === '') return NaN;
    var m = String(v).replace(/[^\d]/g, '');
    return m === '' ? NaN : parseInt(m, 10);
  }

  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function splitWords(s) {
    return String(s == null ? '' : s).split(/[|｜\n]+/).map(function (x) { return x.trim(); }).filter(Boolean);
  }

  /* ------------------------------------------------------------------ *
   * CSV 解析
   * ------------------------------------------------------------------ */
  function parseCSV(text) {
    var rows = [], row = [], cur = '', inQ = false;
    var s = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (inQ) {
        if (ch === '"') {
          if (s[i + 1] === '"') { cur += '"'; i++; } else { inQ = false; }
        } else { cur += ch; }
      } else if (ch === '"') {
        inQ = true;
      } else if (ch === ',') {
        row.push(cur); cur = '';
      } else if (ch === '\r') {
        if (s[i + 1] === '\n') i++;
        row.push(cur); cur = ''; rows.push(row); row = [];
      } else if (ch === '\n') {
        row.push(cur); cur = ''; rows.push(row); row = [];
      } else {
        cur += ch;
      }
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }

  function csvToRecords(text) {
    var table = parseCSV(text).filter(function (r) {
      return r.some(function (c) { return String(c).trim() !== ''; });
    });
    if (!table.length) return { headers: [], records: [] };
    var cols = table[0].map(function (h) { return HEADER_ALIAS[normalizeHeader(h)] || null; });
    var records = [];
    for (var i = 1; i < table.length; i++) {
      var rec = {}, r = table[i], has = false;
      for (var j = 0; j < cols.length; j++) {
        if (!cols[j]) continue;
        var v = r[j] == null ? '' : String(r[j]).trim();
        if (v !== '') { rec[cols[j]] = v; has = true; }
      }
      if (!has) continue;
      rec._line = i + 1; // 表格中的行号（表头为第 1 行）
      records.push(rec);
    }
    return { headers: cols, records: records };
  }

  /* ------------------------------------------------------------------ *
   * CSV 记录 → 试卷对象（按「试卷ID」分组，材料/词库按 ID 去重）
   * ------------------------------------------------------------------ */
  function papersFromRows(records) {
    var issues = [], map = new Map(), order = [];

    records.forEach(function (r, idx) {
      var line = r._line || (idx + 2);
      var pid = str(r.paperid);
      if (!pid) { issues.push('第 ' + line + ' 行：缺少「试卷ID」，该行已跳过'); return; }

      var p = map.get(pid);
      if (!p) {
        p = {
          id: pid, level: r.level || '', year: r.year || '', month: r.month || '', set: r.set || '',
          title: r.title || '', durationMinutes: r.durationminutes || '', source: r.source || '',
          passages: {}, optionSets: {}, questions: []
        };
        map.set(pid, p); order.push(p);
      } else {
        if (!p.level && r.level) p.level = r.level;
        if (!p.year && r.year) p.year = r.year;
        if (!p.month && r.month) p.month = r.month;
        if (!p.set && r.set) p.set = r.set;
        if (!p.title && r.title) p.title = r.title;
        if (!p.durationMinutes && r.durationminutes) p.durationMinutes = r.durationminutes;
      }

      // 材料
      var pkey = str(r.passageid);
      var hasP = r.passagetitle || r.passagetext || r.passageaudio || r.passagetranscript || r.passagetranslation;
      if (!pkey && hasP) pkey = 'p' + (str(r.number) || (p.questions.length + 1));
      if (pkey) {
        var pg = p.passages[pkey] || (p.passages[pkey] = {});
        if (r.passagetitle && !pg.title) pg.title = r.passagetitle;
        if (r.passagetext) pg.text = r.passagetext;
        if (r.passageaudio) pg.audio = r.passageaudio;
        if (r.passagetranscript) pg.transcript = r.passagetranscript;
        if (r.passagetranslation) pg.translation = r.passagetranslation;
      }

      // 词库
      var okey = str(r.optionsetid);
      var words = splitWords(r.optionset || '');
      if (!okey && words.length) okey = 'bank' + (str(r.number) || (p.questions.length + 1));
      if (okey) {
        var cur = p.optionSets[okey];
        if (words.length && (!cur || !cur.length)) p.optionSets[okey] = words;
        else if (!p.optionSets[okey]) p.optionSets[okey] = [];
      }

      // 选项
      var opts = [];
      ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].forEach(function (c) {
        var v = str(r['option' + c]);
        if (v) opts.push(v);
      });

      var q = { type: r.type || '', stem: r.stem || '', answer: r.answer || '', explanation: r.explanation || '', _line: line };
      if (r.number) q.number = r.number;
      if (r.score) q.score = r.score;
      if (opts.length) q.options = opts;
      if (pkey) q.passageId = pkey;
      if (okey) q.optionSet = okey;
      p.questions.push(q);
    });

    return { papers: order, issues: issues };
  }

  /* ------------------------------------------------------------------ *
   * JSON 文本 → 试卷数组（支持三种顶层写法）
   * ------------------------------------------------------------------ */
  function parseJSONText(text) {
    var obj = JSON.parse(String(text == null ? '' : text).replace(/^\uFEFF/, ''));
    if (Array.isArray(obj)) return { papers: obj };
    if (obj && Array.isArray(obj.papers)) return { papers: obj.papers };
    if (obj && typeof obj === 'object' && Array.isArray(obj.questions)) return { papers: [obj] };
    throw new Error('无法识别 JSON 结构：顶层应为 { "schemaVersion": 1, "papers": [...] }、单个试卷对象，或试卷数组');
  }

  /* ------------------------------------------------------------------ *
   * 校验与清洗
   * 返回 { papers, issues, warnings }
   *   papers   —— 清洗后的有效试卷
   *   issues   —— 被跳过的内容及原因
   *   warnings —— 不影响导入的提示
   * ------------------------------------------------------------------ */
  function validateAll(rawPapers) {
    var issues = [], warnings = [], out = [], seenIds = new Set();
    if (!Array.isArray(rawPapers)) rawPapers = [];

    rawPapers.forEach(function (raw, pi) {
      var tag = '试卷 #' + (pi + 1);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { issues.push(tag + '：不是有效的试卷对象'); return; }

      var id = str(raw.id);
      if (!id) { issues.push(tag + '：缺少试卷 id'); return; }
      var at = '试卷「' + id + '」';
      if (!/^[\w.\-]+$/.test(id)) warnings.push(at + '：id 含特殊字符，建议只用字母、数字、-、_、.');
      if (seenIds.has(id)) { issues.push(at + '：本批次中 id 重复，后一份已跳过'); return; }

      var level = normLevel(raw.level);
      if (!level) { issues.push(at + '：level 必须是 CET4 或 CET6（也可以是「四级」「六级」）'); return; }

      var year = toInt(raw.year);
      if (!(year >= 1987 && year <= 2100)) { issues.push(at + '：year 应为 1987–2100 之间的年份'); return; }

      var month = toInt(raw.month);
      if (month !== 6 && month !== 12) { issues.push(at + '：month 只能是 6 或 12'); return; }

      var set = toInt(raw.set);
      if (!(set >= 1)) set = 1;

      var duration = toInt(raw.durationMinutes);
      if (!(duration > 0)) duration = 125;

      var title = str(raw.title) || ((level === 'CET4' ? '大学英语四级' : '大学英语六级') + ' ' + year + '年' + month + '月 第' + set + '套');

      // 材料
      var passages = {};
      if (raw.passages && typeof raw.passages === 'object' && !Array.isArray(raw.passages)) {
        Object.keys(raw.passages).forEach(function (k) {
          var src = raw.passages[k];
          if (!src || typeof src !== 'object') return;
          var pg = {};
          ['title', 'text', 'audio', 'transcript', 'translation'].forEach(function (f) {
            var v = str(src[f]);
            if (v) pg[f] = v;
          });
          if (Object.keys(pg).length) passages[k] = pg;
        });
      }

      // 词库
      var optionSets = {};
      if (raw.optionSets && typeof raw.optionSets === 'object' && !Array.isArray(raw.optionSets)) {
        Object.keys(raw.optionSets).forEach(function (k) {
          var arr = raw.optionSets[k];
          if (!Array.isArray(arr)) return;
          var words = arr.map(function (w) {
            return str(w && typeof w === 'object' ? (w.text || w.word || '') : w);
          }).filter(Boolean);
          if (words.length) optionSets[k] = words;
        });
      }

      if (!Array.isArray(raw.questions) || !raw.questions.length) {
        issues.push(at + '：缺少题目（questions 为空）'); return;
      }

      var questions = [], usedQids = new Set(), noExplain = 0, noMaterialAudio = 0;

      raw.questions.forEach(function (rq, qi) {
        var qtag = at + ' 第 ' + (qi + 1) + ' 题' + (rq && rq._line ? '（CSV 第 ' + rq._line + ' 行）' : '');
        if (!rq || typeof rq !== 'object' || Array.isArray(rq)) { issues.push(qtag + '：不是有效的题目对象'); return; }

        var type = normType(rq.type);
        if (!type) { issues.push(qtag + '：题型 type 无法识别（' + (str(rq.type) || '空') + '）'); return; }
        var info = TYPES[type];
        var q = { type: type };

        var number = toInt(rq.number);
        if (number > 0) q.number = number;

        var givenId = str(rq.id);
        var qid = givenId || ('q' + (number > 0 ? number : (qi + 1)));
        if (usedQids.has(qid)) {
          if (givenId) {
            var n = 2;
            while (usedQids.has(qid + '-' + n)) n++;
            warnings.push(qtag + '：题目 id「' + qid + '」重复，已自动改名为「' + qid + '-' + n + '」');
            qid = qid + '-' + n;
          } else {
            var baseId = 'q' + (qi + 1);
            if (!usedQids.has(baseId)) {
              qid = baseId;
            } else {
              var m = 2;
              while (usedQids.has(baseId + '-' + m)) m++;
              qid = baseId + '-' + m;
            }
          }
        }
        usedQids.add(qid);
        q.id = qid;

        if (rq.score !== '' && rq.score != null) {
          var sc = Number(rq.score);
          if (isFinite(sc) && sc > 0) q.score = sc;
        }

        var pid = str(rq.passageId);
        if (pid) {
          if (!passages[pid]) { issues.push(qtag + '：引用的材料 passageId「' + pid + '」不存在'); return; }
          q.passageId = pid;
        }

        q.stem = str(rq.stem);
        q.explanation = str(rq.explanation);

        if (info.choice) {
          var opts = [];
          if (Array.isArray(rq.options)) {
            opts = rq.options.map(function (o) {
              return str(o && typeof o === 'object' ? (o.text || o.label || '') : o);
            }).filter(function (s) { return s !== ''; });
          }

          var osid = str(rq.optionSet);
          var bank = null;
          if (osid) {
            if (!optionSets[osid] || optionSets[osid].length < 2) {
              issues.push(qtag + '：引用的词库 optionSet「' + osid + '」不存在或少于 2 项'); return;
            }
            bank = optionSets[osid];
          }

          if (!opts.length && !bank && type !== 'reading_matching') {
            issues.push(qtag + '：选择题缺少 options（选项），也未引用可用的 optionSet 词库'); return;
          }
          if (bank) q.optionSet = osid;
          if (opts.length) q.options = opts;

          var keyCount = opts.length || (bank ? bank.length : 26);
          if (keyCount > 26) { issues.push(qtag + '：选项超过 26 个'); return; }

          var ans = str(rq.answer).toUpperCase().replace(/[\s.．、:：)）]/g, '');
          if (!/^[A-Z]$/.test(ans)) {
            issues.push(qtag + '：答案 answer 应为单个选项字母（A–' + String.fromCharCode(64 + keyCount) + '）'); return;
          }
          if (ans.charCodeAt(0) - 65 >= keyCount) {
            issues.push(qtag + '：答案 ' + ans + ' 超出选项范围（共 ' + keyCount + ' 个选项）'); return;
          }
          q.answer = ans;
          if (!q.explanation) noExplain++;
        } else {
          if (!q.stem) { issues.push(qtag + '：' + info.label + '题缺少题干 stem'); return; }
          q.answer = str(rq.answer);
          if (!q.answer) warnings.push(qtag + '：未填写参考答案（answer）');
        }

        if (info.group === '听力' && !pid) noMaterialAudio++;
        questions.push(q);
      });

      if (!questions.length) { issues.push(at + '：没有可导入的有效题目'); return; }

      if (noExplain) warnings.push(at + '：' + noExplain + ' 道选择题未填写解析（explanation）');
      if (noMaterialAudio) warnings.push(at + '：' + noMaterialAudio + ' 道听力题未关联材料（passageId），无法绑定音频与原文');

      out.push({
        id: id, level: level, year: year, month: month, set: set, title: title,
        durationMinutes: duration, source: str(raw.source),
        passages: passages, optionSets: optionSets, questions: questions
      });
      seenIds.add(id);
    });

    return { papers: out, issues: issues, warnings: warnings };
  }

  /* ------------------------------------------------------------------ *
   * 合并（同 ID 覆盖 / 跳过）
   * ------------------------------------------------------------------ */
  function mergePapers(bankPapers, incoming, mode) {
    var list = (bankPapers || []).slice();
    var added = 0, replaced = 0, skipped = 0;
    (incoming || []).forEach(function (p) {
      var i = -1;
      for (var k = 0; k < list.length; k++) { if (list[k].id === p.id) { i = k; break; } }
      if (i >= 0) {
        if (mode === 'skip') { skipped++; return; }
        list[i] = p; replaced++;
      } else {
        list.push(p); added++;
      }
    });
    return { papers: list, added: added, replaced: replaced, skipped: skipped };
  }

  /* ------------------------------------------------------------------ *
   * 统计
   * ------------------------------------------------------------------ */
  function summarize(papers) {
    var papers_n = 0, questions = 0, choice = 0, subjective = 0;
    var byLevel = { CET4: 0, CET6: 0 }, byGroup = { '听力': 0, '阅读': 0, '翻译': 0, '写作': 0 };
    var usedTypes = {};
    (papers || []).forEach(function (p) {
      papers_n++;
      if (byLevel[p.level] != null) byLevel[p.level]++;
      (p.questions || []).forEach(function (q) {
        var info = TYPES[q.type];
        if (!info) return;
        questions++;
        if (info.choice) choice++; else subjective++;
        byGroup[info.group]++;
        usedTypes[q.type] = true;
      });
    });
    return {
      papers: papers_n, questions: questions, choice: choice, subjective: subjective,
      byLevel: byLevel, byGroup: byGroup,
      typeCoverage: Object.keys(TYPES).filter(function (t) { return usedTypes[t]; }).length,
      totalTypes: TYPE_ORDER.length
    };
  }

  return {
    SCHEMA_VERSION: SCHEMA_VERSION,
    TYPES: TYPES, TYPE_ORDER: TYPE_ORDER,
    HEADER_ALIAS: HEADER_ALIAS,
    normType: normType, normLevel: normLevel, normalizeHeader: normalizeHeader,
    parseCSV: parseCSV, csvToRecords: csvToRecords, papersFromRows: papersFromRows,
    parseJSONText: parseJSONText, validateAll: validateAll, mergePapers: mergePapers,
    summarize: summarize, splitWords: splitWords, clone: clone
  };
});
