(function () {
  'use strict';

  var panelApi = window.CETPanel;
  var panelMount = document.getElementById('panelMount');
  var reviewCard = document.getElementById('reviewCard');
  var reviewMount = document.getElementById('reviewMount');
  var reviewStatus = document.getElementById('reviewStatus');
  var reviewCompleted = document.getElementById('reviewCompleted');
  var latestHeading = document.getElementById('latestTitle');
  var today = document.getElementById('studyToday');
  var detail = document.getElementById('studyDetail');
  var progress = document.getElementById('studyProgress');
  var primary = document.getElementById('studyPrimary');
  var latest = document.getElementById('studyLatest');
  var levels = document.getElementById('studyLevels');
  var levelNames = { CET4: '英语四级', CET6: '英语六级' };
  var levelKey = 'cet_home_level_v1';
  var selectedLevel = readLocal(levelKey) === 'CET6' ? 'CET6' : 'CET4';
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

  function sortPapers(list) {
    return list.filter(function (paper) { return paper && paper.id; }).sort(function (a, b) {
      return (Number(b.year) || 0) - (Number(a.year) || 0)
        || (Number(b.month) || 0) - (Number(a.month) || 0)
        || (Number(a.set) || Infinity) - (Number(b.set) || Infinity)
        || String(a.level).localeCompare(String(b.level));
    });
  }

  function practiceLink(paperId, mode) {
    return 'practice.html?paper=' + encodeURIComponent(paperId) + '&mode=' + encodeURIComponent(mode);
  }

  function paperName(paper) {
    return paper.year && paper.month && paper.set
      ? paper.year + ' 年 ' + paper.month + ' 月 第 ' + paper.set + ' 套'
      : (paper.title || '真题练习');
  }

  function renderToday(pending, questionsLeft, wordsLeft, recommended) {
    var paper = pending && findPaper(pending.paperId);
    var canResume = pending && (paper || bankStatus !== 'ready');
    var label = '';
    var meta = '';
    var action = '';
    var href = '';

    if (canResume) {
      label = paper && paper.title || (pending.mode === 'mock' ? '未完成的模考' : '未完成的练习');
      var questions = paper && (paper.questions || paper.q);
      var total = Array.isArray(questions) ? questions.length : 0;
      meta = '已答 ' + pending.answered + (total ? ' / ' + total : '') + ' 题';
      action = '继续答题';
      href = practiceLink(pending.paperId, pending.mode);
    } else if (questionsLeft || wordsLeft) {
      var items = [];
      if (questionsLeft) items.push(questionsLeft + ' 道错题');
      if (wordsLeft) items.push(wordsLeft + ' 个生词');
      label = '复习 ' + items.join('、');
      action = '开始复习';
      href = '#reviewCard';
    } else if (recommended) {
      label = levelNames[recommended.level] + ' ' + paperName(recommended);
      meta = recommended.durationMinutes > 0 ? recommended.durationMinutes + ' 分钟' : '';
      action = '开始练习';
      href = practiceLink(recommended.id, 'practice') + '&confirmReplace=1';
    }

    today.hidden = !action;
    detail.textContent = label;
    progress.textContent = meta;
    progress.hidden = !meta;
    primary.textContent = action;
    if (href) primary.href = href;
    else primary.removeAttribute('href');
  }

  function draw() {
    var deps = { findPaper: findPaper, infoOf: window.CETExam && window.CETExam.infoOf,
                 bankReady: function () { return bankStatus === 'ready'; } };
    panelApi.reloadReview();
    var panel = panelApi.computePanel(deps);
    var review = panelApi.computeReview(deps);
    function toReview(item) { return !panelApi.isDone(item.key); }
    var questionsLeft = review.questions.filter(toReview).length;
    var wordsLeft = review.words.filter(toReview).length;
    var hasTodo = questionsLeft + wordsLeft > 0;

    var recommended = papers && papers.find(function (item) { return item.level === selectedLevel; });
    renderToday(panel.pending, questionsLeft, wordsLeft, recommended);
    reviewCard.classList.toggle('has-review-tasks', hasTodo);
    reviewStatus.hidden = review.total > 0;
    reviewStatus.textContent = review.total ? '' : '今天暂无待复习';
    reviewCompleted.hidden = !review.allDone;
    if (!review.allDone) reviewCompleted.open = false;
    var reviewParent = review.allDone ? reviewCompleted : reviewCard;
    if (reviewMount.parentElement !== reviewParent) reviewParent.appendChild(reviewMount);
    reviewMount.hidden = !review.total;
    if (review.total) panelApi.renderReview(reviewMount, review);

    panelApi.renderPanel(panelMount, panel, deps);
  }

  primary.addEventListener('click', function () {
    if (primary.getAttribute('href') === '#reviewCard') reviewCard.focus({ preventScroll: true });
  });

  function renderLatest() {
    latest.replaceChildren();
    levels.querySelectorAll('button').forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.level === selectedLevel));
    });
    var rows = (papers || []).filter(function (paper) { return paper.level === selectedLevel; }).slice(0, 2);
    if (rows.length) {
      var list = document.createElement('ul');
      list.className = 'study-paper-list';
      rows.forEach(function (paper) {
        var row = document.createElement('li');
        var info = document.createElement('div');
        var name = document.createElement('strong');
        name.textContent = paperName(paper);
        var time = document.createElement('span');
        time.className = 'study-paper-time';
        time.textContent = paper.durationMinutes > 0 ? paper.durationMinutes + ' 分钟' : '';
        var link = document.createElement('a');
        link.className = 'btn ghost sm';
        link.href = practiceLink(paper.id, 'practice') + '&confirmReplace=1';
        link.textContent = '练习';
        link.setAttribute('aria-label', '练习 ' + paper.title);
        info.append(name, time);
        row.append(info, link);
        list.appendChild(row);
      });
      latest.appendChild(list);
    } else {
      var message = document.createElement('p');
      message.className = 'study-paper-status';
      message.setAttribute('role', 'status');
      message.textContent = bankStatus === 'loading' ? '正在加载真题…'
        : (bankStatus === 'error' ? '真题加载失败' : '暂无' + levelNames[selectedLevel] + '试卷');
      latest.appendChild(message);
      if (bankStatus === 'error') {
        var retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'btn ghost sm';
        retry.textContent = '重试';
        retry.addEventListener('click', function () {
          latestHeading.focus({ preventScroll: true });
          loadBank();
        });
        latest.appendChild(retry);
      }
    }
  }

  levels.addEventListener('click', function (event) {
    var button = event.target.closest('button[data-level]');
    if (!button || selectedLevel === button.dataset.level) return;
    selectedLevel = button.dataset.level;
    try { localStorage.setItem(levelKey, JSON.stringify(selectedLevel)); } catch (e) { /* 当前页面仍可切换 */ }
    draw();
    renderLatest();
  });

  function loadBank() {
    var metaUrl = (window.CET_DEPLOY && window.CET_DEPLOY.metaUrl) || 'data/bank-meta.json';
    var local = listOf(readLocal('cet_bank_v1'));
    if (local && local.length) papers = sortPapers(local);
    bankStatus = 'loading';
    draw();
    renderLatest();
    fetch(metaUrl, { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (bank) {
        var list = listOf(bank);
        if (!list) throw new Error('无法读取真题索引');
        if (list.length || !papers) papers = sortPapers(list);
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
      if (!reviewCompleted.hidden && !reviewCompleted.open) {
        reviewCompleted.querySelector('summary').focus({ preventScroll: true });
        return;
      }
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

