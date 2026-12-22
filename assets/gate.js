/* ==================================================================
 * 访问门禁
 *
 * 用法：在每个页面的 <head> 里 defer 引入（未登录时的首帧隐藏由页面内联的
 *   html.gate-pending 规则完成，见各页面 <head>）：
 *   <script defer src="assets/gate.js"></script>
 *
 * 行为：
 *   - 未登录 → 用遮罩盖住整页，显示登录框
 *   - 登录成功 → 存 localStorage，刷新后仍有效
 *   - 点「退出」→ 清除登录状态
 *
 * 注意：
 *   - 这是前端门禁，能挡住普通访客，但挡不住懂技术的人看源码。
 *   - 音频走公开的 R2 地址，知道链接就能直接听（已与你确认过这个取舍）。
 *   - 想改账号密码，改下面的 USER / PASS 即可。
 * ================================================================== */
(function () {
  'use strict';

  /* ---------- 配置（已哈希，源码里看不到明文）----------
   * 换账号密码：算 hash('账号'+'\u0000'+'密码') 后替换下面的 EXPECT
   *   function hash(s){var h=5381;for(var i=0;i<s.length;i++){h=((h<<5)+h+s.charCodeAt(i))|0;}return String(h>>>0);}
   * ------------------------------------------------ */
  var EXPECT = '516233045';   // 账号+密码联合哈希（明文不入库）

  var KEY = 'cet_gate_v1';

  function hash(s) {
    // 简单的字符串散列，避免明文存在 localStorage 里
    var h = 5381;
    for (var i = 0; i < s.length; i++) {
      h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    }
    return String(h >>> 0);
  }

  function isAuthed() {
    try {
      var v = localStorage.getItem(KEY);
      if (!v) return false;
      var o = JSON.parse(v);
      return o && o.t === EXPECT;
    } catch (e) { return false; }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ t: EXPECT, at: Date.now() }));
    } catch (e) { /* 无痕模式下会失败，不影响本次会话 */ }
  }

  function clear() {
    try { localStorage.removeItem(KEY); } catch (e) { }
  }

  /* ---------------- 登录界面 ---------------- */

  var CSS = [
    /* Material 3 登录：tonal surface + 药丸按钮 + state layer */
    '.gate-mask{position:fixed;inset:0;z-index:99999;background:var(--md-primary,#2E4B73);',
    'display:flex;align-items:center;justify-content:center;padding:20px;',
    'font-family:Roboto,"Roboto Flex",-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}',
    '.gate-box{background:var(--md-surface-container-lowest,#fff);border-radius:28px;padding:30px 26px 24px;width:100%;max-width:360px;',
    'box-shadow:0 8px 24px -6px rgba(0,0,0,.24)}',
    '.gate-logo{width:48px;height:48px;border-radius:16px;background:var(--md-primary-container,#E7EDF5);color:var(--md-on-primary-container,#1B2F4A);',
    'display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px;',
    'letter-spacing:.5px;margin-bottom:18px}',
    '.gate-h{font-size:22px;font-weight:500;color:var(--md-on-surface,#1C1B1F);margin-bottom:6px;line-height:28px}',
    '.gate-p{font-size:13px;color:var(--md-on-surface-variant,#49454F);line-height:20px;margin-bottom:22px}',
    '.gate-l{display:block;font-size:12px;font-weight:500;color:var(--md-on-surface-variant,#49454F);margin-bottom:7px}',
    '.gate-i{width:100%;box-sizing:border-box;padding:12px 14px;font-size:15px;',
    'border:1px solid var(--md-outline,#79747E);border-radius:8px;outline:none;margin-bottom:16px;',
    'color:var(--md-on-surface,#1C1B1F);background:var(--md-surface-container-high,#ECE6F0);font-family:inherit}',
    '.gate-i:focus{border:2px solid var(--md-primary,#2E4B73);box-shadow:none;padding:11px 13px}',
    '.gate-b{width:100%;padding:13px;font-size:14px;font-weight:500;color:var(--md-on-primary,#fff);background:var(--md-primary,#2E4B73);',
    'border:0;border-radius:999px;cursor:pointer;font-family:inherit;transition:box-shadow .15s,background .15s;position:relative;overflow:hidden}',
    '.gate-b:hover{background:var(--md-primary,#2E4B73);box-shadow:0 2px 6px 2px rgba(0,0,0,.15),0 1px 2px rgba(0,0,0,.1)}',
    '.gate-b:active{transform:scale(.985)}',
    '.gate-err{font-size:12.5px;color:var(--md-error,#B3261E);margin-top:12px;min-height:18px;text-align:center}',
    '.gate-tip{font-size:11.5px;color:var(--md-on-surface-variant,#49454F);text-align:center;margin-top:18px;line-height:1.6}',
    '.gate-out{position:fixed;right:14px;bottom:14px;z-index:9998;',
    'background:var(--md-inverse-surface,#322F35);color:var(--md-inverse-on-surface,#F5EFF7);border:0;border-radius:999px;',
    'padding:10px 18px;font-size:12.5px;font-weight:500;cursor:pointer;font-family:inherit;',
    'box-shadow:var(--elev-1,0 1px 2px rgba(0,0,0,.1));opacity:.9;transition:.15s}',
    '.gate-out:hover{opacity:1;background:var(--md-error,#B3261E)}'
  ].join('');

  function injectCSS() {
    if (document.getElementById('gate-style')) return;
    var s = document.createElement('style');
    s.id = 'gate-style';
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  var PREVIEW_SLIDES = [
    { image: 'practice', title: '学习工作台', detail: '选一套近期真题，或继续上次的练习。' },
    { image: 'library', title: '历年真题', detail: '按级别、年份和场次找卷。' },
    { image: 'special', title: '专项练习', detail: '按题型练习听力、阅读、写作和翻译。' },
    { image: 'exam', title: '同屏答题', detail: '阅读材料和题目并排显示。' },
    { image: 'result', title: '模考结果', detail: '交卷后看分项成绩和逐题解析。' },
    { image: 'wrong', title: '错题本', detail: '集中回顾答错的题，按题型重练。' },
    { image: 'vocab', title: '生词本', detail: '收藏阅读和听力里遇到的单词。' }
  ];

  function previewHTML() {
    var images = PREVIEW_SLIDES.map(function (slide, index) {
      return '<img src="assets/login-' + slide.image + '-preview.png" width="764" height="365" alt="' +
        slide.title + '界面截图" decoding="async"' + (index ? ' loading="lazy"' : '') + '>';
    }).join('');
    return '<aside class="gate-preview" aria-labelledby="gatePreviewTitle">' +
      '<h2 id="gatePreviewTitle">四六级学习工作台</h2>' +
      '<div class="gate-preview-track" id="gatePreviewTrack" role="group" tabindex="0" aria-label="功能截图，可左右滑动或用方向键切换">' + images + '</div>' +
      '<div class="gate-preview-footer">' +
        '<div class="gate-preview-caption" role="status">' +
          '<strong class="gate-preview-name">' + PREVIEW_SLIDES[0].title + '</strong>' +
          '<span class="gate-preview-count">1 / ' + PREVIEW_SLIDES.length + '</span>' +
          '<p class="gate-preview-detail">' + PREVIEW_SLIDES[0].detail + '</p>' +
        '</div>' +
        '<div class="gate-preview-buttons">' +
          '<button type="button" data-preview-step="-1" aria-label="上一张截图" aria-controls="gatePreviewTrack">‹</button>' +
          '<button type="button" data-preview-step="1" aria-label="下一张截图" aria-controls="gatePreviewTrack">›</button>' +
        '</div>' +
      '</div></aside>';
  }

  function bindPreview(mask) {
    var track = mask.querySelector('.gate-preview-track');
    var title = mask.querySelector('.gate-preview-name');
    var count = mask.querySelector('.gate-preview-count');
    var detail = mask.querySelector('.gate-preview-detail');
    var active = 0;
    var total = PREVIEW_SLIDES.length;
    var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    function move(step) {
      var next = (active + step + total) % total;
      var animate = !reducedMotion.matches && Math.abs(next - active) === 1;
      track.scrollTo({ left: next * track.clientWidth, behavior: animate ? 'smooth' : 'auto' });
    }

    track.addEventListener('scroll', function () {
      var width = track.clientWidth;
      if (!width) return;
      var index = Math.min(total - 1, Math.max(0, Math.round(track.scrollLeft / width)));
      if (index === active) return;
      active = index;
      title.textContent = PREVIEW_SLIDES[index].title;
      count.textContent = (index + 1) + ' / ' + total;
      detail.textContent = PREVIEW_SLIDES[index].detail;
    }, { passive: true });
    track.addEventListener('keydown', function (event) {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      move(event.key === 'ArrowLeft' ? -1 : 1);
    });
    mask.querySelectorAll('[data-preview-step]').forEach(function (button) {
      button.addEventListener('click', function () {
        move(Number(button.dataset.previewStep));
        restartAuto();          // 手动操作后重新计时
      });
    });

    /* ---------- 自动滚动播放 ---------- */
    var AUTO_MS = 4000;          // 每张停 4 秒
    var autoTimer = null;

    function autoNext() {
      var next = (active + 1) % total;
      var animate = !reducedMotion.matches;
      track.scrollTo({ left: next * track.clientWidth, behavior: animate ? 'smooth' : 'auto' });
    }

    function startAuto() {
      stopAuto();
      if (reducedMotion.matches) return;   // 用户开了「减少动效」就不自动播
      autoTimer = setInterval(autoNext, AUTO_MS);
    }
    function stopAuto() {
      if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
    }
    function restartAuto() {
      stopAuto();
      startAuto();
    }

    // 用户手动滑动 / 键盘操作时暂停一下，避免打架
    var pauseTimer = null;
    function pauseBriefly() {
      stopAuto();
      if (pauseTimer) clearTimeout(pauseTimer);
      pauseTimer = setTimeout(startAuto, 6000);   // 暂停 6 秒后继续
    }
    track.addEventListener('pointerdown', pauseBriefly);
    track.addEventListener('touchstart', pauseBriefly, { passive: true });
    track.addEventListener('keydown', pauseBriefly);

    // 页面看不见时暂停（省电）
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stopAuto();
      else startAuto();
    });

    // 登录成功后清掉定时器
    mask.__stopPreviewAuto = stopAuto;

    startAuto();
  }

  function showLogin() {
    injectCSS();
    // 先挡住页面，避免内容闪一下
    var mask = document.createElement('div');
    var studentPage = document.body && document.body.classList.contains('study-ui');
    mask.className = 'gate-mask';
    mask.innerHTML =
      (studentPage ? '<div class="gate-layout"><div class="gate-login"><p class="gate-message">知道你在改变</p>' : '') +
      '<div class="gate-box">' +
        '<h1 class="gate-h">登录</h1>' +
        '<label class="gate-l" for="gateU">账号</label>' +
        '<input class="gate-i" id="gateU" type="text" autocomplete="username" autofocus>' +
        '<label class="gate-l" for="gateP">密码</label>' +
        '<input class="gate-i" id="gateP" type="password" autocomplete="current-password">' +
        '<button class="gate-b" id="gateGo">进入</button>' +
        '<div class="gate-err" id="gateErr" role="status"></div>' +
      '</div>' +
      (studentPage ? '<p class="gate-signature">四六级刷题</p></div>' + previewHTML() + '</div>' : '');
    (document.body || document.documentElement).appendChild(mask);
    if (studentPage) bindPreview(mask);

    var viewport = studentPage ? window.visualViewport : null;
    function fitViewport() {
      // 软键盘可能只缩小可见视口。让登录层在剩余空间内滚动。
      mask.style.top = viewport.scale === 1 ? viewport.offsetTop + 'px' : '';
      mask.style.height = viewport.scale === 1 ? viewport.height + 'px' : '';
    }
    if (viewport) {
      viewport.addEventListener('resize', fitViewport);
      viewport.addEventListener('scroll', fitViewport);
      fitViewport();
    }

    var u = mask.querySelector('#gateU');
    var p = mask.querySelector('#gateP');
    var err = mask.querySelector('#gateErr');

    function submit() {
      var uu = (u.value || '').trim();
      var pp = p.value || '';
      if (hash(uu + '\u0000' + pp) === EXPECT) {
        save();
        if (viewport) {
          viewport.removeEventListener('resize', fitViewport);
          viewport.removeEventListener('scroll', fitViewport);
        }
        if (mask.__stopPreviewAuto) mask.__stopPreviewAuto();
        mask.remove();
        addLogout();
      } else {
        err.textContent = '账号或密码不对';
        p.value = '';
        p.focus();
      }
    }

    mask.querySelector('#gateGo').addEventListener('click', submit);
    [u, p].forEach(function (el) {
      el.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') submit();
      });
    });
    setTimeout(function () { u.focus(); }, 60);
  }

  function addLogout() {
    injectCSS();   // 已登录用户从未经过 showLogin，这里补注入样式，避免“退出登录”退回浏览器默认按钮外观
    if (document.getElementById('gateOut')) return;
    var b = document.createElement('button');
    b.id = 'gateOut';
    b.className = 'gate-out';
    b.textContent = '退出登录';
    b.addEventListener('click', function () {
      clear();
      location.reload();
    });
    (document.querySelector('[data-logout]') || document.body).appendChild(b);
  }

  /* ---------------- 启动 ---------------- *
   * 本文件以 defer 加载，不再阻塞首屏解析。
   * 未登录时的首帧隐藏由页面 <head> 里的 gate-pending 类负责，
   * 这里校验通过后移除它；校验失败则直接弹出登录层。
   * ---------------------------------------- */

  function boot() {
    if (isAuthed()) {
      document.documentElement.classList.remove('gate-pending');
      if (document.body) addLogout();
      else document.addEventListener('DOMContentLoaded', addLogout);
    } else {
      var show = function () {
        document.documentElement.classList.remove('gate-pending');
        showLogin();
      };
      if (document.body) show();
      else document.addEventListener('DOMContentLoaded', show);
    }
  }

  boot();
})();
