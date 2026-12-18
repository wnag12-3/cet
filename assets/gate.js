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

  /* ---------- 配置：改这里换账号密码 ---------- */
  var USER = 'cet4';
  var PASS = 'cet2026';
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

  var EXPECT = hash(USER + '\u0000' + PASS);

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
    '.gate-mask{position:fixed;inset:0;z-index:99999;background:linear-gradient(135deg,#0a5bdb 0%,#007aff 100%);',
    'display:flex;align-items:center;justify-content:center;padding:20px;',
    'font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}',
    '.gate-box{background:#fff;border-radius:18px;padding:28px 26px 24px;width:100%;max-width:340px;',
    'box-shadow:0 24px 60px -20px rgba(0,0,0,.5)}',
    '.gate-logo{width:46px;height:46px;border-radius:12px;background:#007AFF;color:#fff;',
    'display:flex;align-items:center;justify-content:center;font-weight:800;font-size:15px;',
    'letter-spacing:.5px;margin-bottom:16px}',
    '.gate-h{font-size:19px;font-weight:750;color:#1C1C1E;margin-bottom:6px}',
    '.gate-p{font-size:12.5px;color:#8E8E93;line-height:1.65;margin-bottom:20px}',
    '.gate-l{display:block;font-size:12px;font-weight:700;color:#3C3C43;margin-bottom:6px}',
    '.gate-i{width:100%;box-sizing:border-box;padding:11px 13px;font-size:15px;',
    'border:1px solid #E5E5EA;border-radius:11px;outline:none;margin-bottom:14px;',
    'color:#1C1C1E;background:#fff;font-family:inherit}',
    '.gate-i:focus{border-color:#007AFF;box-shadow:0 0 0 3px rgba(0,122,255,.14)}',
    '.gate-b{width:100%;padding:12px;font-size:15px;font-weight:700;color:#fff;background:#007AFF;',
    'border:0;border-radius:11px;cursor:pointer;font-family:inherit;transition:.15s}',
    '.gate-b:hover{background:#0062CC}',
    '.gate-b:active{transform:scale(.985)}',
    '.gate-err{font-size:12.5px;color:#FF3B30;margin-top:12px;min-height:18px;text-align:center}',
    '.gate-tip{font-size:11.5px;color:#8E8E93;text-align:center;margin-top:16px;line-height:1.6}',
    '.gate-out{position:fixed;right:14px;bottom:14px;z-index:9998;',
    'background:rgba(28,28,30,.82);color:#fff;border:0;border-radius:999px;',
    'padding:9px 16px;font-size:12.5px;cursor:pointer;font-family:inherit;',
    'box-shadow:0 6px 20px -6px rgba(0,0,0,.4);opacity:.75;transition:.15s}',
    '.gate-out:hover{opacity:1;background:#FF3B30}'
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
        '<div class="gate-logo">CET</div>' +
        '<div class="gate-h">需要登录</div>' +
        '<div class="gate-p">这是一个私人使用的刷题工具，请输入访问账号。</div>' +
        '<label class="gate-l" for="gateU">账号</label>' +
        '<input class="gate-i" id="gateU" type="text" autocomplete="username" autofocus>' +
        '<label class="gate-l" for="gateP">密码</label>' +
        '<input class="gate-i" id="gateP" type="password" autocomplete="current-password">' +
        '<button class="gate-b" id="gateGo">进入</button>' +
        '<div class="gate-err" id="gateErr"></div>' +
        '<div class="gate-tip">登录一次后，这台设备会记住你</div>' +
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
    document.body.appendChild(b);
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