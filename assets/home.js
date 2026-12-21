(function () {
  'use strict';

  var panelApi = window.CETPanel;
  var panelMount = document.getElementById('panelMount');
  var reviewMount = document.getElementById('reviewMount');
  var title = document.getElementById('studyTitle');
  var detail = document.getElementById('studyDetail');
  var primary = document.getElementById('studyPrimary');
  var library = document.getElementById('studyLibrary');
  var papers = null;

  function readLocal(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }

  function findPaper(id) {
    return papers && papers.find(function (paper) { return paper.id === id; });
  }

  function listOf(bank) {
    return Array.isArray(bank) ? bank : (bank && Array.isArray(bank.papers) ? bank.papers : null);
  }

  function draw() {
    var deps = { findPaper: findPaper, infoOf: window.CETExam && window.CETExam.infoOf };
    panelApi.reloadReview();
    var panel = panelApi.computePanel(deps);
    var review = panelApi.computeReview(deps);
    var pending = panel.pending;
    var paper = pending && findPaper(pending.paperId);
    var canResume = pending && (paper || !papers);
    title.textContent = canResume ? (pending.mode === 'mock' ? '继续模考' : '继续练习') : '历年真题';
    primary.textContent = canResume ? '继续答题' : '选一套真题';
    primary.href = canResume
      ? 'practice.html?paper=' + encodeURIComponent(pending.paperId) + '&mode=' + encodeURIComponent(pending.mode)
      : 'practice.html?goto=start';
    library.hidden = !canResume;

    if (canResume) {
      var progress = '已答 ' + pending.answered + ' 题';
      if (paper) progress = paper.title + ' · 已答 ' + pending.answered + ' / ' + paper.questions.length + ' 题';
      detail.textContent = progress;
    } else if (papers && papers.length) {
      var dated = papers.filter(function (p) { return p.year; });
      var years = dated.map(function (p) { return p.year; });
      var oldest = Math.min.apply(null, years);
      var newest = Math.max.apply(null, years);
      var range = years.length ? (oldest === newest ? oldest + ' 年' : oldest + '–' + newest + ' 年') + ' · ' : '';
      detail.textContent = range + papers.length + ' 套试卷';
    } else {
      detail.textContent = papers ? '题库暂不可用' : '';
    }
    detail.hidden = !detail.textContent;
    panelApi.renderPanel(panelMount, panel, deps);
    panelApi.renderReview(reviewMount, review);
  }

  function loadBank() {
    var bankUrl = (window.CET_DEPLOY && window.CET_DEPLOY.bankUrl) || 'data/bank.json';
    // 首页优先用轻量索引（约 16KB），拿不到再回退完整题库
    var metaUrl = (window.CET_DEPLOY && window.CET_DEPLOY.metaUrl) || 'data/bank-meta.json';
    var local = listOf(readLocal('cet_bank_v1'));
    if (local && local.length) papers = local;
    draw();
    fetch(metaUrl || bankUrl, { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (bank) {
        var list = listOf(bank);
        if (list && list.length) papers = list;
        else if (!papers) papers = [];
        draw();
      })
      .catch(function () {
        if (!papers) papers = [];
        draw();
      });
  }

  reviewMount.addEventListener('click', function (e) {
    var button = e.target.closest('[data-rv]');
    if (!button) return;
    var key = button.dataset.rk;
    if (button.dataset.rv === 'toggle') {
      panelApi.mark(key, !panelApi.isDone(key));
      draw();
      Array.prototype.some.call(reviewMount.querySelectorAll('[data-rv="toggle"]'), function (item) {
        if (item.dataset.rk !== key) return false;
        item.focus();
        return true;
      });
    } else if (button.dataset.rv === 'go') {
      location.href = 'practice.html?goto=wrong&redo=' + encodeURIComponent(key.slice(2));
    } else if (button.dataset.rv === 'word') {
      location.href = 'practice.html?goto=vocab&hl=' + encodeURIComponent(key.slice(2));
    }
  });

  var tabs = document.getElementById('mkTabs');
  var marksList = document.getElementById('mkList');
  var activeMark = 'no';

  function renderMarks() {
    var stored = readLocal('cet_marks_v1');
    var marks = Object.values(stored && stored.marks || {}).filter(function (item) {
      return item && typeof item.t === 'string' && (item.k === 'no' || item.k === 'imp');
    });
    var items = marks.filter(function (item) { return item.k === activeMark; });
    items.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    var unclear = marks.filter(function (item) { return item.k === 'no'; }).length;
    document.getElementById('mkN_no').textContent = unclear;
    document.getElementById('mkN_imp').textContent = marks.length - unclear;
    document.getElementById('mkCount').textContent = marks.length ? marks.length + ' 条' : '';
    marksList.replaceChildren();

    if (!items.length) {
      var empty = document.createElement('p');
      empty.className = 'mk-empty';
      empty.textContent = '暂无标记';
      marksList.appendChild(empty);
      return;
    }

    items.slice(0, 60).forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'mk-item';
      var quote = document.createElement('p');
      quote.className = 'mk-quote';
      quote.textContent = item.t;
      var meta = document.createElement('div');
      meta.className = 'mk-meta';
      if (item.title) {
        var source = document.createElement('span');
        source.textContent = item.title + (item.qnum ? ' · 第 ' + item.qnum + ' 题' : '');
        meta.appendChild(source);
      }
      if (item.pid) {
        var link = document.createElement('a');
        link.className = 'mk-go';
        link.href = 'practice.html?mk=' + encodeURIComponent(item.pid + '::' + item.t);
        link.textContent = '查看原题';
        meta.appendChild(link);
      }
      row.append(quote, meta);
      marksList.appendChild(row);
    });
    if (items.length > 60) {
      var count = document.createElement('p');
      count.className = 'mk-empty';
      count.textContent = '最近 60 条，共 ' + items.length + ' 条';
      marksList.appendChild(count);
    }
  }

  tabs.addEventListener('click', function (e) {
    var tab = e.target.closest('[data-mk]');
    if (!tab) return;
    activeMark = tab.dataset.mk;
    tabs.querySelectorAll('[data-mk]').forEach(function (button) {
      button.classList.toggle('on', button === tab);
      button.setAttribute('aria-pressed', String(button === tab));
    });
    renderMarks();
  });

  loadBank();
  renderMarks();
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    draw();
    renderMarks();
  });
})();

