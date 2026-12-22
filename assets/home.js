(function () {
  'use strict';

  var panelApi = window.CETPanel;
  var panelMount = document.getElementById('panelMount');
  var reviewMount = document.getElementById('reviewMount');
  var resume = document.getElementById('studyResume');
  var title = document.getElementById('studyTitle');
  var detail = document.getElementById('studyDetail');
  var progress = document.getElementById('studyProgress');
  var primary = document.getElementById('studyPrimary');
  var latest = document.getElementById('studyLatest');
  var papers = null;
  var bankStatus = 'loading';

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
    var canResume = pending && (paper || bankStatus !== 'ready');
    resume.hidden = !canResume;
    if (canResume) {
      title.textContent = pending.mode === 'mock' ? '继续模考' : '继续练习';
      detail.textContent = paper ? paper.title : '';
      detail.hidden = !paper;
      var questions = paper && (paper.questions || paper.q);
      var total = Array.isArray(questions) ? questions.length : 0;
      progress.textContent = '已答 ' + pending.answered + (total ? ' / ' + total : '') + ' 题';
      primary.href = 'practice.html?paper=' + encodeURIComponent(pending.paperId) + '&mode=' + encodeURIComponent(pending.mode);
    }
    panelApi.renderPanel(panelMount, panel, deps);
    panelApi.renderReview(reviewMount, review);
  }

  function renderLatest() {
    var restoreFocus = latest.contains(document.activeElement);
    latest.replaceChildren();
    var sorted = (papers || []).filter(function (paper) { return paper && paper.id; }).sort(function (a, b) {
      return (Number(b.year) || 0) - (Number(a.year) || 0)
        || (Number(b.month) || 0) - (Number(a.month) || 0)
        || (Number(a.set) || 0) - (Number(b.set) || 0);
    });

    [['CET4', '英语四级'], ['CET6', '英语六级']].forEach(function (level) {
      var rows = sorted.filter(function (paper) { return paper.level === level[0]; }).slice(0, 2);
      if (!rows.length) return;
      var heading = document.createElement('h3');
      heading.className = 'study-paper-level';
      heading.textContent = level[1];
      var list = document.createElement('ul');
      list.className = 'study-paper-list';
      rows.forEach(function (paper) {
        var row = document.createElement('li');
        var info = document.createElement('div');
        var name = document.createElement('strong');
        name.textContent = paper.year && paper.month && paper.set
          ? paper.year + ' 年 ' + paper.month + ' 月 第 ' + paper.set + ' 套'
          : paper.title;
        var time = document.createElement('span');
        time.className = 'study-paper-time';
        time.textContent = paper.durationMinutes > 0 ? paper.durationMinutes + ' 分钟' : '';
        var link = document.createElement('a');
        link.className = 'btn ghost sm';
        link.href = 'practice.html?paper=' + encodeURIComponent(paper.id) + '&mode=practice&confirmReplace=1';
        link.textContent = '开始练习';
        link.setAttribute('aria-label', '开始练习 ' + paper.title);
        info.append(name, time);
        row.append(info, link);
        list.appendChild(row);
      });
      latest.append(heading, list);
    });

    if (!latest.children.length) {
      var message = document.createElement('p');
      message.className = 'study-paper-status';
      message.setAttribute('role', 'status');
      message.textContent = bankStatus === 'loading' ? '正在加载真题…'
        : (bankStatus === 'error' ? '真题加载失败' : '暂无可练习的试卷');
      latest.appendChild(message);
      if (bankStatus === 'error') {
        var retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'btn ghost sm';
        retry.textContent = '重试';
        retry.addEventListener('click', loadBank);
        latest.appendChild(retry);
        if (restoreFocus) retry.focus();
      }
    }
  }

  function loadBank() {
    var metaUrl = (window.CET_DEPLOY && window.CET_DEPLOY.metaUrl) || 'data/bank-meta.json';
    var local = listOf(readLocal('cet_bank_v1'));
    if (local && local.length) papers = local;
    bankStatus = 'loading';
    draw();
    renderLatest();
    fetch(metaUrl, { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (bank) {
        var list = listOf(bank);
        if (!list) throw new Error('无法读取真题索引');
        if (list.length || !papers) papers = list;
        bankStatus = 'ready';
      })
      .catch(function () { bankStatus = 'error'; })
      .then(function () {
        draw();
        renderLatest();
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

  /* 选中胶囊的滑块：位置在这里量，动画在 motion.css */
  var markCard = document.getElementById('markCard');
  var mkInd = null;
  function positionMarkInd(animate) {
    if (!tabs) return;
    if (!mkInd) {
      mkInd = document.createElement('span');
      mkInd.className = 'mk-ind';
      mkInd.setAttribute('aria-hidden', 'true');
      tabs.appendChild(mkInd);
      tabs.classList.add('has-ind');
    }
    var on = tabs.querySelector('.mk-tab.on');
    if (!on || !on.offsetWidth) { mkInd.style.opacity = '0'; return; }
    if (!animate) mkInd.style.transition = 'none';
    mkInd.style.opacity = '1';
    mkInd.style.width = on.offsetWidth + 'px';
    mkInd.style.height = on.offsetHeight + 'px';
    mkInd.style.transform = 'translate(' + on.offsetLeft + 'px,' + on.offsetTop + 'px)';
    if (!animate) { void mkInd.offsetWidth; mkInd.style.transition = ''; }
  }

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
      empty.textContent = '暂无标记。在题目或原文里划选文字，点「不懂」或「重要」就会记在这里。';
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
    positionMarkInd(true);
  });

  if (markCard) markCard.addEventListener('toggle', function () { if (markCard.open) positionMarkInd(false); });
  window.addEventListener('resize', function () { positionMarkInd(false); });

  loadBank();
  renderMarks();
  positionMarkInd(false);
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    draw();
    renderMarks();
    positionMarkInd(false);
  });
})();

