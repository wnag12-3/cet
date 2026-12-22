/* cet-free · 导入与管理页面逻辑 */
(function () {
  'use strict';

  var C = window.CETCore;
  if (!C) {
    document.body.insertAdjacentHTML('beforeend', '<p style="padding:20px">核心脚本 assets/core.js 加载失败，请确认文件完整。</p>');
    return;
  }

  var STORE_KEY = 'cet_bank_v1';
  var GROUP_CLASS = { '听力': 'g-listen', '阅读': 'g-read', '翻译': 'g-trans', '写作': 'g-write' };

  /* ------------------------------ 工具 ------------------------------ */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  var el = {
    stats: $('#stats'), drop: $('#drop'), file: $('#file'), report: $('#report'),
    list: $('#paperList'), empty: $('#empty'), search: $('#search'),
    chips: $('#levelChips'), toast: $('#toast')
  };

  var storageOk = true;
  var bank = loadBank();
  var serverBank = null;   // 站点共享题库 data/bank.json（首页/刷题页实际读的是它）
  var staged = null;   // 待确认导入的结果 { papers, issues, warnings, files }
  var filter = { level: 'ALL', kw: '' };
  var expanded = {};   // 已展开题目的试卷 id
  var busy = false;
  var toastTimer = null;

  /* ------------------------------ 存储 ------------------------------ */
  function loadBank() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        var obj = JSON.parse(raw);
        if (obj && Array.isArray(obj.papers)) return { schemaVersion: 1, papers: obj.papers };
      }
    } catch (e) { storageOk = false; }
    return { schemaVersion: 1, papers: [] };
  }

  function saveBank() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        schemaVersion: 1, papers: bank.papers, updatedAt: new Date().toISOString()
      }));
      storageOk = true;
      return true;
    } catch (e) {
      storageOk = false;
      return false;
    }
  }

  /* ------------------------------ 提示 ------------------------------ */
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    // 强制回流后再加 show，保证过渡生效
    void el.toast.offsetWidth;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.toast.classList.remove('show');
      setTimeout(function () { if (!el.toast.classList.contains('show')) el.toast.hidden = true; }, 220);
    }, 2800);
  }

  /* ------------------------------ 统计 ------------------------------ */
  function stat(valueHTML, label, sub) {
    return '<div class="stat"><div class="v">' + valueHTML + '</div><div class="k">' + label + '</div><div class="s">' + sub + '</div></div>';
  }

  function renderStats() {
    // 站点共享题库 data/bank.json 存在且比本机导入更全时，统计以它为准：
    // 首页 / 刷题页读的都是这份文件，本机 localStorage 的旧题库只在此管理页可见
    var useServer = serverBank && serverBank.papers.length > bank.papers.length;
    var src = useServer ? serverBank.raw : bank;
    var s = C.summarize(src.papers);
    var bytes = useServer ? serverBank.bytes : 0;
    if (!bytes) { try { bytes = new Blob([JSON.stringify(src)]).size; } catch (e) { bytes = JSON.stringify(src).length * 2; } }
    var sizeTxt = bytes < 1024 ? bytes + ' B'
      : (bytes >= 1048576 ? (bytes / 1048576).toFixed(2) + ' MB'
                           : (bytes / 1024).toFixed(bytes < 10240 ? 1 : 0) + ' KB');
    var covSub = s.typeCoverage === s.totalTypes
      ? '9 类题型已全部录入'
      : '还差 ' + (s.totalTypes - s.typeCoverage) + ' 类题型未录入';

    el.stats.innerHTML =
      stat(s.papers + '<small>套</small>', '试卷', (useServer ? '共享题库 · ' : '') + '四级 ' + s.byLevel.CET4 + ' · 六级 ' + s.byLevel.CET6) +
      stat(s.questions + '<small>题</small>', '题目', '客观题 ' + s.choice + ' · 主观题 ' + s.subjective) +
      stat(s.typeCoverage + '<small>/ ' + s.totalTypes + '</small>', '题型覆盖', covSub) +
      stat(sizeTxt, useServer ? '共享文件体积' : '本地存储占用',
           useServer ? 'data/bank.json · ' + serverBank.sessions + ' 个场次' : '浏览器上限约 5 MB');
    renderServerNotice();
  }

  /* 站点共享题库与本机题库的来源说明，避免把「本机 21 套」误当成全站题库 */
  function renderServerNotice() {
    var box = document.getElementById('serverNotice');
    if (!box) return;
    if (!serverBank) { box.hidden = true; box.innerHTML = ''; return; }
    var local = bank.papers.length;
    box.hidden = false;
    box.innerHTML = '<b>站点共享题库已生效</b>：首页与刷题页优先读取 <code>data/bank.json</code>（'
      + serverBank.papers.length + ' 套 / ' + serverBank.questions + ' 题 / '
      + serverBank.sessions + ' 个考试场次）。'
      + (local
          ? '你本机浏览器另存有 <b>' + local + ' 套</b>旧导入题库（下方「我的题库」列表与导入/备份功能），只在这台设备可见，不影响实际刷题。'
          : '本机 localStorage 中还没有自定义题库。')
      + ' 全量题库 ' + serverBank.sizeMB + ' MB 超过浏览器 localStorage 约 5 MB 上限，'
      + '请勿用本机题库导出的文件覆盖站点 <code>data/bank.json</code>。';
  }

  /* 探测服务器共享题库（file:// 或本地导入场景读不到时，沿用本机题库） */
  function probeServerBank() {
    if (!window.fetch) return;
    fetch('data/bank.json?v=' + Date.now(), { cache: 'no-cache' })
      .then(function (r) {
        if (!r.ok) return null;
        var len = parseInt(r.headers.get('content-length'), 10) || 0;
        return r.json().then(function (d) { return d ? { d: d, len: len } : null; });
      })
      .then(function (o) {
        var d = o && o.d;
        if (!d || !Array.isArray(d.papers) || !d.papers.length) return;
        var qn = 0, sessions = {};
        d.papers.forEach(function (p) {
          qn += (p.questions || []).length;
          if (p.year && p.month) sessions[p.year + '-' + p.month] = 1;
        });
        var bytes = o.len;
        if (!bytes) { try { bytes = new Blob([JSON.stringify(d)]).size; } catch (e) { bytes = JSON.stringify(d).length; } }
        serverBank = {
          raw: d, papers: d.papers, questions: qn,
          sessions: Object.keys(sessions).length, bytes: bytes,
          sizeMB: (bytes / 1048576).toFixed(2)
        };
        renderAll();
      })
      .catch(function () { /* 忽略：无共享文件时按本机题库显示 */ });
  }

  /* ------------------------------ 题库列表 ------------------------------ */
  function paperMatches(p, kw) {
    if (!kw) return true;
    if (String(p.title || '').toLowerCase().indexOf(kw) >= 0) return true;
    if (String(p.id || '').toLowerCase().indexOf(kw) >= 0) return true;
    for (var i = 0; i < p.questions.length; i++) {
      var q = p.questions[i];
      if (String(q.stem || '').toLowerCase().indexOf(kw) >= 0) return true;
      if (String(q.explanation || '').toLowerCase().indexOf(kw) >= 0) return true;
      if (q.options && q.options.some(function (o) { return String(o).toLowerCase().indexOf(kw) >= 0; })) return true;
    }
    return false;
  }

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

  function passageHTML(pg, pid) {
    pg = pg || {};
    var h = '<div class="pg"><div class="pg-head"><span class="pg-tag">材料</span><span class="pg-id">' + esc(pid) + '</span>';
    if (pg.title) h += '<span class="pg-title">' + esc(pg.title) + '</span>';
    h += '</div>';
    if (pg.audio) h += '<div class="pg-audio">音频 ' + esc(pg.audio) + '</div>';
    if (pg.text) h += '<div class="pg-text">' + esc(pg.text) + '</div>';
    if (pg.transcript) h += '<details class="pg-fold"><summary>听力原文</summary><div class="pg-text">' + esc(pg.transcript) + '</div></details>';
    if (pg.translation) h += '<details class="pg-fold"><summary>参考译文</summary><div class="pg-text">' + esc(pg.translation) + '</div></details>';
    h += '</div>';
    return h;
  }

  function questionHTML(p, q, i, shownSet) {
    var info = C.TYPES[q.type] || { label: q.type, group: '阅读', choice: true };
    var h = '<div class="q"><div class="q-head">';
    if (q.number) h += '<span class="q-no">' + q.number + '</span>';
    h += '<span class="tbadge ' + (GROUP_CLASS[info.group] || 'g-read') + '">' + esc(info.label) + '</span>';
    if (q.score) h += '<span class="q-score">' + q.score + ' 分</span>';
    if (q.passageId) h += '<span class="q-ref">材料 ' + esc(q.passageId) + '</span>';
    if (q.optionSet) h += '<span class="q-ref">词库 ' + esc(q.optionSet) + '</span>';
    h += '</div>';

    if (q.stem) h += '<div class="q-stem">' + esc(q.stem) + '</div>';

    if (q.optionSet && !shownSet[q.optionSet]) {
      shownSet[q.optionSet] = true;
      var words = (p.optionSets && p.optionSets[q.optionSet]) || [];
      h += '<div class="bank"><span class="bank-label">词库</span>' + words.map(function (w, wi) {
        return '<span class="bank-item"><b>' + String.fromCharCode(65 + wi) + '</b>' + esc(w) + '</span>';
      }).join('') + '</div>';
    }

    if (q.options && q.options.length) {
      h += '<ol class="opts">' + q.options.map(function (o, oi) {
        return '<li><b>' + String.fromCharCode(65 + oi) + '</b><span>' + esc(o) + '</span></li>';
      }).join('') + '</ol>';
    }

    if (info.choice) {
      h += '<div class="q-ans">答案 <b>' + esc(q.answer) + '</b></div>';
    } else {
      h += '<div class="q-ans-text"><span class="lbl">参考答案</span>';
      h += '<div class="val">' + (q.answer ? esc(q.answer) : '<i class="muted">（未填写）</i>') + '</div></div>';
    }

    if (q.explanation) h += '<div class="q-exp"><span class="lbl">解析</span>' + esc(q.explanation) + '</div>';
    h += '</div>';
    return h;
  }

  function paperBodyHTML(p) {
    var h = '<div class="p-body">', shownPg = {}, shownSet = {};
    p.questions.forEach(function (q, i) {
      if (q.passageId && !shownPg[q.passageId]) {
        shownPg[q.passageId] = true;
        h += passageHTML(p.passages ? p.passages[q.passageId] : null, q.passageId);
      }
      h += questionHTML(p, q, i, shownSet);
    });
    h += '</div>';
    return h;
  }

  function paperCardHTML(p) {
    var open = !!expanded[p.id];
    var s = C.summarize([p]);
    var dist = ['听力', '阅读', '翻译', '写作'].filter(function (g) { return s.byGroup[g] > 0; })
      .map(function (g) { return g + ' ' + s.byGroup[g]; }).join(' · ');

    var h = '<article class="paper' + (open ? ' open' : '') + '" data-id="' + esc(p.id) + '">';
    h += '<div class="p-head"><div class="p-main">';
    h += '<div class="p-title">' + esc(p.title) + '<span class="pid">' + esc(p.id) + '</span></div>';
    h += '<div class="p-meta">';
    h += '<span class="tag ' + (p.level === 'CET4' ? 'lv4' : 'lv6') + '">' + (p.level === 'CET4' ? '英语四级' : '英语六级') + '</span>';
    h += '<span class="tag">' + p.year + ' 年 ' + p.month + ' 月 · 第 ' + p.set + ' 套</span>';
    h += '<span class="tag">' + p.questions.length + ' 题</span>';
    if (dist) h += '<span class="tag">' + esc(dist) + '</span>';
    h += '<span class="tag">' + p.durationMinutes + ' 分钟</span>';
    if (p.source) h += '<span class="tag src">' + esc(p.source) + '</span>';
    h += '</div></div>';
    h += '<div class="p-actions">';
    h += '<button type="button" class="btn primary sm" data-action="practice" data-id="' + esc(p.id) + '">练习</button>';
    h += '<button type="button" class="btn ghost sm" data-action="mock" data-id="' + esc(p.id) + '">模考</button>';
    h += '<button type="button" class="btn ghost sm" data-action="analysis" data-id="' + esc(p.id) + '">解析</button>';
    h += '<button type="button" class="btn ghost sm" data-action="toggle" data-id="' + esc(p.id) + '">' + (open ? '收起题目' : '查看题目') + '</button>';
    h += '<button type="button" class="btn ghost sm" data-action="export" data-id="' + esc(p.id) + '">导出</button>';
    h += '<button type="button" class="btn danger-ghost sm" data-action="delete" data-id="' + esc(p.id) + '">删除</button>';
    h += '</div></div>';
    if (open) h += paperBodyHTML(p);
    h += '</article>';
    return h;
  }

  function renderBank() {
    var list = sortPapers(bank.papers.filter(function (p) {
      if (filter.level !== 'ALL' && p.level !== filter.level) return false;
      return paperMatches(p, filter.kw);
    }));

    if (!list.length) {
      el.list.innerHTML = '';
      el.empty.hidden = false;
      if (!bank.papers.length) {
        el.empty.innerHTML = '<b>题库还是空的</b>先点上方「载入示例题库」看看效果，或把你自己整理的 JSON / CSV / Excel 文件拖进来。';
      } else {
        el.empty.innerHTML = '<b>没有符合条件的试卷</b>换一个关键词，或把筛选切回「全部」。';
      }
      return;
    }
    el.empty.hidden = true;
    el.list.innerHTML = list.map(paperCardHTML).join('');
  }

  function renderAll() { renderStats(); renderBank(); }

  /* ------------------------------ 解析报告 ------------------------------ */
  function clearStage() {
    staged = null;
    el.report.hidden = true;
    el.report.innerHTML = '';
  }

  function renderReport() {
    if (!staged) { clearStage(); return; }
    var nP = staged.papers.length;
    var nQ = staged.papers.reduce(function (s, p) { return s + p.questions.length; }, 0);
    var kind = nP ? (staged.issues.length ? 'warn' : 'ok') : 'err';

    var h = '<div class="rep ' + kind + '">';
    h += '<div class="rep-title">' + (nP
      ? '解析完成：可导入 ' + nP + ' 套试卷 / ' + nQ + ' 道题'
      : '没有解析出可导入的试卷，请对照下面的原因修改源文件') + '</div>';
    if (staged.files && staged.files.length) h += '<div class="rep-files">来源：' + staged.files.map(esc).join('、') + '</div>';

    if (staged.warnings.length) {
      h += '<div class="rep-sub">提示（不影响导入）</div><ul class="rep-list warn">';
      h += staged.warnings.slice(0, 30).map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('');
      if (staged.warnings.length > 30) h += '<li>……还有 ' + (staged.warnings.length - 30) + ' 条提示</li>';
      h += '</ul>';
    }
    if (staged.issues.length) {
      h += '<div class="rep-sub">以下内容未导入（' + staged.issues.length + ' 项）</div><ul class="rep-list err">';
      h += staged.issues.slice(0, 40).map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('');
      if (staged.issues.length > 40) h += '<li>……还有 ' + (staged.issues.length - 40) + ' 条</li>';
      h += '</ul>';
    }

    h += '<div class="rep-actions">';
    if (nP) h += '<button type="button" class="btn primary" id="btnConfirm">确认导入 ' + nP + ' 套试卷</button>';
    h += '<button type="button" class="btn ghost" id="btnCancel">' + (nP ? '取消' : '知道了') + '</button>';
    h += '</div></div>';

    el.report.hidden = false;
    el.report.innerHTML = h;
    var ok = $('#btnConfirm');
    if (ok) ok.addEventListener('click', confirmImport);
    $('#btnCancel').addEventListener('click', function () { clearStage(); });
  }

  function stageResult(papers, issues, warnings, files) {
    staged = { papers: papers, issues: issues, warnings: warnings, files: files || [] };
    renderReport();
    try { el.report.scrollIntoView({ behavior: (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'auto' : 'smooth', block: 'nearest' }); } catch (e) { /* 忽略 */ }
  }

  function confirmImport() {
    if (!staged || !staged.papers.length) return;
    var checked = document.querySelector('input[name="merge"]:checked');
    var mode = checked ? checked.value : 'overwrite';
    var res = C.mergePapers(bank.papers, staged.papers, mode);
    var firstId = staged.papers[0].id;
    var issueCount = staged.issues.length;

    bank.papers = res.papers;
    var saved = saveBank();

    clearStage();
    if (mode !== 'skip' || bank.papers.some(function (p) { return p.id === firstId; })) expanded[firstId] = true;
    renderAll();

    var msg = [];
    if (res.added) msg.push('新增 ' + res.added + ' 套');
    if (res.replaced) msg.push('覆盖 ' + res.replaced + ' 套');
    if (res.skipped) msg.push('跳过同 ID ' + res.skipped + ' 套');
    if (issueCount) msg.push('忽略 ' + issueCount + ' 项有问题的内容');

    if (!saved) {
      toast('已导入到当前页面，但本地保存失败（存储空间不足或被浏览器禁用），请马上「导出全部 JSON」备份');
      return;
    }
    toast('导入完成：' + (msg.join('，') || '题库无变化'));
  }

  /* ------------------------------ 文件读取 ------------------------------ */
  function decodeText(buf) {
    var u8 = new Uint8Array(buf);
    if (u8.length >= 3 && u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) {
      return new TextDecoder('utf-8').decode(u8.subarray(3));
    }
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(u8);
    } catch (e) {
      try { return new TextDecoder('gbk').decode(u8); } catch (e2) { return new TextDecoder('utf-8').decode(u8); }
    }
  }

  var xlsxPromise = null;
  function loadXLSX() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (xlsxPromise) return xlsxPromise;
    xlsxPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
      s.onload = function () {
        if (window.XLSX) resolve(window.XLSX);
        else { xlsxPromise = null; reject(new Error('解析库加载异常')); }
      };
      s.onerror = function () { xlsxPromise = null; reject(new Error('解析库加载失败')); };
      document.head.appendChild(s);
    });
    return xlsxPromise;
  }

  function xlsxRecords(rows) {
    var records = [];
    rows.forEach(function (o, i) {
      var rec = {}, has = false;
      Object.keys(o).forEach(function (k) {
        var ck = C.HEADER_ALIAS[C.normalizeHeader(k)];
        if (!ck) return;
        var v = String(o[k] == null ? '' : o[k]).trim();
        if (v !== '') { rec[ck] = v; has = true; }
      });
      if (has) { rec._line = i + 2; records.push(rec); }
    });
    return records;
  }

  function handleFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length || busy) return;
    busy = true;

    var allRaw = [], rowIssues = [], parseIssues = [], names = [];

    el.report.hidden = false;
    el.report.innerHTML = '<div class="rep"><div class="rep-title">正在解析文件…</div></div>';
    staged = null;

    var chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () { return readOne(f); });
    });
    chain.then(finish, function (err) {
      parseIssues.push('解析过程出错：' + (err && err.message ? err.message : String(err)));
      finish();
    });

    function readOne(f) {
      names.push(f.name);
      var name = f.name.toLowerCase();
      return f.arrayBuffer().then(function (buf) {
        if (name.slice(-5) === '.json') {
          var parsed = C.parseJSONText(decodeText(buf));
          parsed.papers.forEach(function (p) { allRaw.push(p); });
          return null;
        }
        if (name.slice(-4) === '.csv' || name.slice(-4) === '.txt') {
          var text = decodeText(buf);
          var res = C.csvToRecords(text);
          if (!res.headers.some(Boolean)) throw new Error('没有识别到表头行（第一行应为列名，如：试卷ID、级别、年份、月份、题型……）');
          var r = C.papersFromRows(res.records);
          r.papers.forEach(function (p) { allRaw.push(p); });
          r.issues.forEach(function (e) { rowIssues.push(f.name + '：' + e); });
          return null;
        }
        if (name.slice(-5) === '.xlsx' || name.slice(-4) === '.xls') {
          return loadXLSX().then(function (XLSX) {
            var wb = XLSX.read(buf, { type: 'array' });
            if (!wb.SheetNames.length) throw new Error('工作簿里没有工作表');
            var rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
            var records = xlsxRecords(rows);
            if (!records.length) throw new Error('第一个工作表里没有识别到有效内容（第一行应为列名）');
            var r = C.papersFromRows(records);
            r.papers.forEach(function (p) { allRaw.push(p); });
            r.issues.forEach(function (e) { rowIssues.push(f.name + '：' + e); });
          }, function () {
            throw new Error('无法解析 Excel：需要联网加载解析库（当前可能离线）。请用 Excel 打开后「另存为 → CSV UTF-8」，再导入 CSV 文件');
          });
        }
        throw new Error('不支持的文件类型，请选择 .json / .csv / .xlsx 文件');
      }).catch(function (err) {
        parseIssues.push(f.name + '：' + (err && err.message ? err.message : String(err)));
      });
    }

    function finish() {
      var v = C.validateAll(allRaw);
      busy = false;
      stageResult(v.papers, parseIssues.concat(rowIssues, v.issues), v.warnings, names);
    }
  }

  /* ------------------------------ 下载 ------------------------------ */
  function download(filename, text, mime) {
    var blob = new Blob([text], { type: mime || 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function exportAll() {
    if (!bank.papers.length) { toast('题库是空的，没有可导出的内容'); return; }
    var payload = {
      schemaVersion: 1,
      meta: { name: '我的四六级题库', exportedAt: new Date().toISOString(), generator: 'cet-free v1' },
      papers: bank.papers
    };
    var d = new Date();
    download('四六级题库-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '.json', JSON.stringify(payload, null, 2));
    toast('已导出 ' + bank.papers.length + ' 套试卷，请妥善保存文件');
  }

  /* ------------------------------ 事件 ------------------------------ */
  el.drop.addEventListener('click', function () { el.file.click(); });
  el.drop.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.file.click(); }
  });
  el.file.addEventListener('change', function () {
    if (el.file.files && el.file.files.length) handleFiles(el.file.files);
    el.file.value = '';
  });
  ['dragenter', 'dragover'].forEach(function (ev) {
    el.drop.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); el.drop.classList.add('over'); });
  });
  el.drop.addEventListener('dragleave', function (e) {
    e.preventDefault();
    if (!el.drop.contains(e.relatedTarget)) el.drop.classList.remove('over');
  });
  el.drop.addEventListener('drop', function (e) {
    e.preventDefault(); e.stopPropagation();
    el.drop.classList.remove('over');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
  });
  // 防止文件拖到页面其他位置时被浏览器直接打开
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });

  el.list.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!btn) return;
    var id = btn.getAttribute('data-id');
    var action = btn.getAttribute('data-action');
    var idx = -1;
    for (var i = 0; i < bank.papers.length; i++) { if (bank.papers[i].id === id) { idx = i; break; } }
    if (idx < 0) return;

    if (action === 'toggle') {
      if (expanded[id]) delete expanded[id]; else expanded[id] = true;
      renderBank();
    } else if (action === 'practice' || action === 'mock' || action === 'analysis') {
      window.location.href = 'practice.html?paper=' + encodeURIComponent(id) + '&mode=' + action;
    } else if (action === 'export') {
      var p = bank.papers[idx];
      download('试卷-' + p.id + '.json', JSON.stringify({ schemaVersion: 1, papers: [p] }, null, 2));
      toast('已导出「' + p.title + '」');
    } else if (action === 'delete') {
      var target = bank.papers[idx];
      if (!window.confirm('确定删除试卷「' + target.title + '」吗？\n删除后需要重新导入才能恢复。')) return;
      bank.papers.splice(idx, 1);
      delete expanded[id];
      if (!saveBank()) toast('已删除，但本地保存失败，请检查浏览器存储设置');
      else toast('已删除「' + target.title + '」');
      renderAll();
    }
  });

  el.chips.addEventListener('click', function (e) {
    var chip = e.target.closest ? e.target.closest('.chip') : null;
    if (!chip) return;
    filter.level = chip.getAttribute('data-level') || 'ALL';
    Array.prototype.forEach.call(el.chips.querySelectorAll('.chip'), function (c) {
      c.classList.toggle('on', c === chip);
    });
    renderBank();
  });

  var searchTimer = null;
  el.search.addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      filter.kw = el.search.value.trim().toLowerCase();
      renderBank();
    }, 140);
  });

  $('#btnDemo').addEventListener('click', function () {
    var raw = (window.DEMO_BANK && window.DEMO_BANK.papers) || [];
    if (!raw.length) { toast('示例数据未加载'); return; }
    var v = C.validateAll(C.clone(raw));
    stageResult(v.papers, v.issues, v.warnings, ['内置示例题库（原创，20 题）']);
  });

  $('#btnDlJson').addEventListener('click', function () {
    download('四六级题库-示例.json', JSON.stringify(window.DEMO_BANK, null, 2));
  });

  $('#btnDlCsv').addEventListener('click', function () {
    download('四六级题库-CSV模板.csv', '\uFEFF' + window.CSV_TEMPLATE, 'text/csv;charset=utf-8');
  });

  $('#btnExportAll').addEventListener('click', exportAll);

  $('#btnClear').addEventListener('click', function () {
    if (!bank.papers.length) { toast('题库本来就是空的'); return; }
    if (!window.confirm('确定清空全部 ' + bank.papers.length + ' 套试卷吗？\n此操作不可恢复，建议先点「导出全部 JSON」备份。')) return;
    bank.papers = [];
    expanded = {};
    clearStage();
    saveBank();
    renderAll();
    toast('题库已清空');
  });

  /* ------------------------------ 启动 ------------------------------ */
  function initAdmin() {
    if (!storageOk) {
    toast('当前环境禁用了浏览器本地存储（常见于内置预览窗口 / 隐私模式），导入的数据刷新后会丢失。请改用 Edge 或 Chrome 直接打开本页面（双击 index.html，或访问本地服务器地址）再导入。');
    }
    renderAll();
    probeServerBank();
  }

  // 带密码锁的管理页（admin.html）会先等解锁，再派发 admin:ready
  if (document.body.hasAttribute('data-need-unlock') ||
      document.getElementById('lockView')) {
    document.addEventListener('admin:ready', function () {
      try { initAdmin(); } catch (e) { /* 忽略重复初始化 */ }
    }, { once: true });
  } else {
    initAdmin();
  }
})();
