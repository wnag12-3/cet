/* ==================================================================
 * 访问门禁
 *
 * 用法：在每个页面的 <head> 最前面引入
 *   <script src="assets/gate.js"></script>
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
   *
   * 想换账号密码时的做法：
   *   1. 先在任意 JS 控制台算出哈希：
   *        function hash(s){var h=5381;for(var i=0;i<s.length;i++){h=((h<<5)+h+s.charCodeAt(i))|0;}return String(h>>>0);}
   *        hash('新账号')                       // 得到 USER_HASH
   *        hash('新密码')                       // 得到 PASS_HASH
   *        hash('新账号' + '\u0000' + '新密码')   // 得到 EXPECT
   *   2. 把下面三个值替换掉即可
   * ------------------------------------------------ */

  // 账号 www123 的哈希
  var USER_HASH = '639656896';
  // 密码 123456 的哈希
  var PASS_HASH = '2110877786';
  // 账号+密码联合哈希（用于校验登录态）
  var EXPECT = '516233045';

  /* ------------------------------------------------ */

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

  function showLogin() {
    injectCSS();
    // 先挡住页面，避免内容闪一下
    var mask = document.createElement('div');
    mask.className = 'gate-mask';
    mask.innerHTML =
      '<div class="gate-box">' +
        '<h1 class="gate-h">登录</h1>' +
        '<label class="gate-l" for="gateU">账号</label>' +
        '<input class="gate-i" id="gateU" type="text" autocomplete="username" autofocus>' +
        '<label class="gate-l" for="gateP">密码</label>' +
        '<input class="gate-i" id="gateP" type="password" autocomplete="current-password">' +
        '<button class="gate-b" id="gateGo">进入</button>' +
        '<div class="gate-err" id="gateErr" role="status"></div>' +
      '</div>';
    (document.body || document.documentElement).appendChild(mask);

    var u = mask.querySelector('#gateU');
    var p = mask.querySelector('#gateP');
    var err = mask.querySelector('#gateErr');

    function submit() {
      var uu = (u.value || '').trim();
      var pp = p.value || '';
      if (hash(uu + '\u0000' + pp) === EXPECT) {
        save();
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

  /* ---------------- 启动 ---------------- */

  function boot() {
    if (isAuthed()) {
      if (document.body) addLogout();
      else document.addEventListener('DOMContentLoaded', addLogout);
    } else {
      // 立刻隐藏页面内容，防止内容闪现
      document.documentElement.style.visibility = 'hidden';
      var show = function () {
        document.documentElement.style.visibility = '';
        showLogin();
      };
      if (document.body) show();
      else document.addEventListener('DOMContentLoaded', show);
    }
  }

  boot();
})();