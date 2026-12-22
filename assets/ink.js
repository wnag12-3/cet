/* ==================================================================
 * 批注模式（全站通用）
 *   任意页面引入即可：覆盖一层 canvas，用触控笔/手指/鼠标书写
 *   工具：钢笔 / 铅笔 / 荧光笔 / 马克笔 / 橡皮
 *   支持：调色、粗细、撤销、清空、保存图片
 *   数据按「页面 + 模式」存本地，刷新不丢
 * ================================================================== */
(function () {
  'use strict';

  var K_INK = 'cet_ink_v1';
  var K_CFG = 'cet_ink_cfg_v1';

  /*
   * 注意：canvas 是独立的一层透明画布，盖在 HTML 文字上方。
   * multiply 只作用于 canvas 内部像素，无法「透过」到下面的 HTML 文字，
   * 所以真正让文字透出来的唯一办法是——降低 alpha 并让每笔只画一次。
   *   - 钢笔 / 铅笔：不透明，正常书写
   *   - 荧光笔 / 马克笔：半透明，颜色淡淡的，文字清晰可读
   */
  var TOOLS = [
    { key: 'pen',    name: '钢笔',   w: 2.2, alpha: 1,    comp: 'source-over' },
    { key: 'pencil', name: '铅笔',   w: 1.6, alpha: 0.72, comp: 'source-over', dash: [2, 2] },
    { key: 'hiliter',name: '荧光笔', w: 18,  alpha: 0.26, comp: 'source-over' },
    { key: 'marker', name: '马克笔', w: 9,   alpha: 0.20, comp: 'source-over' },
    { key: 'eraser', name: '橡皮',   w: 22,  alpha: 1,    comp: 'destination-out' }
  ];

  var COLORS = ['#1d1d1f', '#e5484d', '#f5a524', '#30a46c',
                '#0091ff', '#8e4ec6', '#e93d82', '#8a8a8e'];

  var state = {
    on: false,
    tool: 'pen',
    color: COLORS[1],
    size: 1,          // 0细 1中 2粗
    drawing: false,
    last: null,
    strokes: [],      // 当前页的笔画（用于撤销）
    canvas: null,
    ctx: null,
    dpr: 1
  };

  function loadCfg() {
    try {
      var c = JSON.parse(localStorage.getItem(K_CFG) || '{}');
      if (c.tool) state.tool = c.tool;
      if (c.color) state.color = c.color;
      if (typeof c.size === 'number') state.size = c.size;
    } catch (e) { }
  }
  function saveCfg() {
    try {
      localStorage.setItem(K_CFG, JSON.stringify({
        tool: state.tool, color: state.color, size: state.size
      }));
    } catch (e) { }
  }

  /** 当前页面的存储键 */
  function pageKey() {
    var loc = location.pathname.split('/').pop() || 'index.html';
    var qs = location.search || '';
    return loc + qs;
  }

  function loadStrokes() {
    try {
      var all = JSON.parse(localStorage.getItem(K_INK) || '{}');
      return Array.isArray(all[pageKey()]) ? all[pageKey()] : [];
    } catch (e) { return []; }
  }
  function saveStrokes() {
    try {
      var all = JSON.parse(localStorage.getItem(K_INK) || '{}');
      all[pageKey()] = state.strokes;
      localStorage.setItem(K_INK, JSON.stringify(all));
    } catch (e) { }
  }

  function toolDef() {
    for (var i = 0; i < TOOLS.length; i++) {
      if (TOOLS[i].key === state.tool) return TOOLS[i];
    }
    return TOOLS[0];
  }

  function lineWidth() {
    var t = toolDef();
    var scale = [0.6, 1, 1.7][state.size] || 1;
    return t.w * scale;
  }

  /* ---------------- 画布 ---------------- */

  function initCanvas() {
    var layer = document.getElementById('inkLayer');
    if (!layer) return;
    var cv = layer.querySelector('canvas');
    if (!cv) {
      cv = document.createElement('canvas');
      cv.className = 'ink-canvas';
      layer.appendChild(cv);
    }
    state.canvas = cv;
    state.ctx = cv.getContext('2d');
    resize();
  }

  function resize() {
    if (!state.canvas) return;
    var cv = state.canvas;
    var dpr = window.devicePixelRatio || 1;
    state.dpr = dpr;
    var w = window.innerWidth;
    var h = Math.max(document.documentElement.scrollHeight, window.innerHeight);
    cv.width = Math.floor(w * dpr);
    cv.height = Math.floor(h * dpr);
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
    var ctx = state.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    redraw();
  }

  /** 重放所有笔画（半透明笔分组合成，保证涂多遍不加深） */
  function redraw() {
    var ctx = state.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, state.canvas.width, state.canvas.height);

    var dpr = state.dpr || 1;
    var W = ctx.canvas.width, H = ctx.canvas.height;

    // 1. 先画不透明笔（钢笔/铅笔/橡皮）
    state.strokes.forEach(function (s) {
      if (s.alpha >= 1) drawStroke(s);
    });

    // 2. 半透明笔：按 tool+color 分组
    var groups = {};
    state.strokes.forEach(function (s) {
      if (s.alpha >= 1) return;
      var key = s.tool + '|' + s.color;
      if (!groups[key]) {
        groups[key] = { alpha: s.alpha, color: s.color, w: s.w, list: [] };
      }
      groups[key].list.push(s);
    });

    Object.keys(groups).forEach(function (gk) {
      var g = groups[gk];

      // 离屏层：把该组所有笔画以不透明画在一起
      var off = document.createElement('canvas');
      off.width = W; off.height = H;
      var octx = off.getContext('2d');
      octx.setTransform(dpr, 0, 0, dpr, 0, 0);
      octx.lineCap = 'round';
      octx.lineJoin = 'round';
      octx.strokeStyle = g.color;
      octx.fillStyle = g.color;
      octx.lineWidth = g.w;

      g.list.forEach(function (s) {
        if (!s.pts || !s.pts.length) return;
        if (s.pts.length === 1) {
          octx.beginPath();
          octx.arc(s.pts[0][0], s.pts[0][1], s.w / 2, 0, Math.PI * 2);
          octx.fill();
        } else {
          octx.beginPath();
          octx.moveTo(s.pts[0][0], s.pts[0][1]);
          for (var k = 1; k < s.pts.length; k++) octx.lineTo(s.pts[k][0], s.pts[k][1]);
          octx.stroke();
        }
      });

      // 整层以固定 alpha 合成 → 同色叠加不变深
      ctx.save();
      ctx.globalAlpha = g.alpha;
      ctx.drawImage(off, 0, 0, W, H, 0, 0, W / dpr, H / dpr);
      ctx.restore();
    });
  }

    function drawStroke(s) {
    var ctx = state.ctx;
    if (!ctx || !s.pts || !s.pts.length) return;

    // alpha = 1 的笔（钢笔/橡皮）直接画
    if (s.alpha >= 1) {
      if (s.pts.length === 1) {
        ctx.save();
        ctx.globalCompositeOperation = s.comp;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.pts[0][0], s.pts[0][1], s.w / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }
      ctx.save();
      ctx.globalCompositeOperation = s.comp;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.w;
      if (s.dash) ctx.setLineDash(s.dash); else ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(s.pts[0][0], s.pts[0][1]);
      for (var i = 1; i < s.pts.length; i++) ctx.lineTo(s.pts[i][0], s.pts[i][1]);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 半透明笔（荧光笔/马克笔）：
    // 先把整条笔画以不透明画到离屏 canvas，再整体以固定 alpha 合成，
    // 这样同一笔里反复涂抹也不会越涂越深。
    var dpr = state.dpr || 1;
    var off = document.createElement('canvas');
    off.width = ctx.canvas.width;
    off.height = ctx.canvas.height;
    var octx = off.getContext('2d');
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    octx.lineCap = 'round';
    octx.lineJoin = 'round';
    octx.strokeStyle = s.color;
    octx.fillStyle = s.color;
    octx.lineWidth = s.w;

    if (s.pts.length === 1) {
      octx.beginPath();
      octx.arc(s.pts[0][0], s.pts[0][1], s.w / 2, 0, Math.PI * 2);
      octx.fill();
    } else {
      octx.beginPath();
      octx.moveTo(s.pts[0][0], s.pts[0][1]);
      for (var j = 1; j < s.pts.length; j++) octx.lineTo(s.pts[j][0], s.pts[j][1]);
      octx.stroke();
    }

    ctx.save();
    ctx.globalAlpha = s.alpha;
    ctx.drawImage(off, 0, 0, ctx.canvas.width, ctx.canvas.height, 0, 0, ctx.canvas.width / dpr, ctx.canvas.height / dpr);
    ctx.restore();
  }

  /* ---------------- 输入处理 ---------------- */

  function pos(e) {
    var r = state.canvas.getBoundingClientRect();
    var x = (e.clientX !== undefined ? e.clientX : (e.touches && e.touches[0].clientX)) - r.left;
    var y = (e.clientY !== undefined ? e.clientY : (e.touches && e.touches[0].clientY)) - r.top;
    return [x, y];
  }

  function startStroke(e) {
    if (!state.on) return;
    var t = toolDef();
    state.drawing = true;
    state.last = pos(e);
    state.strokes.push({
      tool: t.key,
      color: state.color,
      w: lineWidth(),
      alpha: t.alpha,
      comp: t.comp,
      dash: t.dash || null,
      pts: [state.last]
    });
  }

  function moveStroke(e) {
    if (!state.drawing) return;
    var p = pos(e);
    var s = state.strokes[state.strokes.length - 1];
    if (!s) return;
    s.pts.push(p);

    if (s.alpha >= 1) {
      // 不透明笔：增量绘制最省性能
      var ctx = state.ctx;
      ctx.save();
      ctx.globalCompositeOperation = s.comp;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.w;
      if (s.dash) ctx.setLineDash(s.dash); else ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(state.last[0], state.last[1]);
      ctx.lineTo(p[0], p[1]);
      ctx.stroke();
      ctx.restore();
    } else {
      // 半透明笔：整层重绘，保证同一笔内不会叠加变深
      redraw();
    }
    state.last = p;
  }

  function endStroke() {
    if (!state.drawing) return;
    state.drawing = false;
    state.last = null;
    saveStrokes();
  }

  /* ---------------- UI ---------------- */

  /** 确保 #inkLayer / #inkBar 存在（非练习页没有静态容器） */
  function ensureContainer() {
    var layer = document.getElementById('inkLayer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'inkLayer';
      layer.className = 'ink-layer';
      layer.hidden = true;
      document.body.appendChild(layer);
    }
    var bar = document.getElementById('inkBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'inkBar';
      bar.className = 'ink-bar';
      bar.hidden = true;
      document.body.appendChild(bar);
    }
    return { layer: layer, bar: bar };
  }

  function buildBar() {
    var box = ensureContainer();
    var bar = box.bar;
    if (!bar) return;

    var h = '';

    // 顶部：颜色 + 粗细
    h += '<div class="ik-top">';
    h += '<div class="ik-colors">';
    COLORS.forEach(function (c) {
      h += '<button type="button" class="ik-color' + (c === state.color ? ' on' : '') + '"'
        + ' data-ik-color="' + c + '" style="--c:' + c + '" aria-label="颜色 ' + c + '"></button>';
    });
    h += '</div>';
    h += '<div class="ik-sizes">';
    [['细', 0], ['中', 1], ['粗', 2]].forEach(function (s) {
      h += '<button type="button" class="ik-size' + (state.size === s[1] ? ' on' : '') + '"'
        + ' data-ik-size="' + s[1] + '"><i style="width:' + (3 + s[1] * 4) + 'px;height:' + (3 + s[1] * 4) + 'px"></i>'
        + '<span>' + s[0] + '</span></button>';
    });
    h += '</div>';
    h += '</div>';

    // 底部：工具
    h += '<div class="ik-tools">';
    TOOLS.forEach(function (t) {
      h += '<button type="button" class="ik-tool' + (state.tool === t.key ? ' on' : '') + '"'
        + ' data-ik-tool="' + t.key + '" aria-label="' + t.name + '">'
        + iconSVG(t.key) + '<span>' + t.name + '</span></button>';
    });
    h += '</div>';

    // 操作
    h += '<div class="ik-acts">';
    h += '<button type="button" class="ik-act" data-ik-act="undo" aria-label="撤销">↶<span>撤销</span></button>';
    h += '<button type="button" class="ik-act" data-ik-act="clear" aria-label="清空">🗑<span>清空</span></button>';
    h += '<button type="button" class="ik-act" data-ik-act="save" aria-label="保存">⤓<span>保存</span></button>';
    h += '<button type="button" class="ik-act ik-exit" data-ik-act="exit" aria-label="退出批注">✕<span>退出</span></button>';
    h += '</div>';

    bar.innerHTML = h;
    bindBar();
  }

  function iconSVG(key) {
    var s = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">';
    if (key === 'pen') return s + '<path d="M3 21l3.5-1 11-11a2.5 2.5 0 0 0-3.5-3.5l-11 11L3 21z"/><path d="M14.5 6.5l3 3"/></svg>';
    if (key === 'pencil') return s + '<path d="M4 20l2-6 9-9 4 4-9 9-6 2z"/><path d="M15 5l4 4"/><path d="M4 20l2.5-.6"/></svg>';
    if (key === 'hiliter') return s + '<path d="M6 15l6-6 5 5-6 6H6v-5z"/><path d="M12 9l3-3a2 2 0 0 1 3 3l-3 3"/><path d="M3 21h10"/></svg>';
    if (key === 'marker') return s + '<rect x="7" y="3" width="7" height="8" rx="1.4"/><path d="M8.5 11v4l2 2 2-2v-4"/><path d="M9 19h6"/></svg>';
    if (key === 'eraser') return s + '<path d="M8 19l-4-4a2 2 0 0 1 0-2.8l7-7a2 2 0 0 1 2.8 0l4 4a2 2 0 0 1 0 2.8l-5 5H8z"/><path d="M10 8l6 6"/>' + '</svg>';
    return s + '</svg>';
  }

  function bindBar() {
    var bar = document.getElementById('inkBar');
    if (!bar || bar.__bound) return;
    bar.__bound = true;

    bar.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('button') : null;
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();

      var c = t.getAttribute('data-ik-color');
      if (c) {
        state.color = c; saveCfg();
        Array.prototype.forEach.call(bar.querySelectorAll('.ik-color'), function (b) {
          b.classList.toggle('on', b.getAttribute('data-ik-color') === c);
        });
        return;
      }
      var sz = t.getAttribute('data-ik-size');
      if (sz !== null) {
        state.size = Number(sz); saveCfg();
        Array.prototype.forEach.call(bar.querySelectorAll('.ik-size'), function (b) {
          b.classList.toggle('on', b.getAttribute('data-ik-size') === sz);
        });
        return;
      }
      var tl = t.getAttribute('data-ik-tool');
      if (tl) {
        state.tool = tl; saveCfg();
        Array.prototype.forEach.call(bar.querySelectorAll('.ik-tool'), function (b) {
          b.classList.toggle('on', b.getAttribute('data-ik-tool') === tl);
        });
        var cv = state.canvas;
        if (cv) cv.style.cursor = (tl === 'eraser') ? 'cell' : 'crosshair';
        return;
      }
      var act = t.getAttribute('data-ik-act');
      if (act === 'undo') {
        if (state.strokes.length) {
          state.strokes.pop();
          redraw();
          saveStrokes();
        } else {
          toast('没有可撤销的笔画');
        }
      } else if (act === 'clear') {
        if (!state.strokes.length) return;
        if (window.confirm('清空本页所有批注？')) {
          state.strokes = [];
          redraw();
          saveStrokes();
        }
      } else if (act === 'save') {
        saveImage();
      } else if (act === 'exit') {
        toggle(false);
      }
    });
  }

  /** 导出当前页面 + 批注为图片 */
  function saveImage() {
    try {
      var cv = state.canvas;
      var a = document.createElement('a');
      a.download = '批注_' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.png';
      a.href = cv.toDataURL('image/png');
      a.click();
      toast('已保存批注图片');
    } catch (e) {
      toast('保存失败：' + (e && e.message ? e.message : '未知'));
    }
  }

  /* ---------------- 开关 ---------------- */

  function toggle(force) {
    var box = ensureContainer();
    var layer = box.layer;
    var bar = box.bar;
    if (!layer || !bar) return;

    var next = (typeof force === 'boolean') ? force : !state.on;
    state.on = next;

    if (next) {
      layer.hidden = false;
      bar.hidden = false;
      document.body.classList.add('ink-on');
      initCanvas();
      state.strokes = loadStrokes();
      redraw();
      bindCanvasEvents();
      toast('批注模式：用笔或手指在页面上书写');
    } else {
      layer.hidden = true;
      bar.hidden = true;
      document.body.classList.remove('ink-on');
      state.drawing = false;
    }

    // 同步顶栏按钮状态
    var btn = document.querySelector('[data-act="ink"]');
    if (btn) {
      btn.classList.toggle('on', next);
      btn.setAttribute('aria-pressed', String(next));
    }
  }

  function bindCanvasEvents() {
    var cv = state.canvas;
    if (!cv || cv.__bound) return;
    cv.__bound = true;
    cv.style.cursor = 'crosshair';

    // Pointer Events 一套搞定鼠标/触摸/触控笔
    cv.addEventListener('pointerdown', function (e) {
      if (!state.on) return;
      e.preventDefault();
      cv.setPointerCapture(e.pointerId);
      startStroke(e);
    });
    cv.addEventListener('pointermove', function (e) {
      if (!state.drawing) return;
      e.preventDefault();
      moveStroke(e);
    });
    cv.addEventListener('pointerup', function (e) {
      e.preventDefault();
      endStroke();
    });
    cv.addEventListener('pointercancel', function () { endStroke(); });
    cv.addEventListener('pointerleave', function () { endStroke(); });

    // 阻止默认滚动/缩放干扰书写
    cv.addEventListener('touchstart', function (e) { if (state.on) e.preventDefault(); }, { passive: false });
    cv.addEventListener('touchmove', function (e) { if (state.on) e.preventDefault(); }, { passive: false });
  }

  // 窗口尺寸变化时重算画布
  window.addEventListener('resize', function () {
    if (state.on) resize();
  });

  // 全局 API
  window.CETInk = {
    toggle: toggle,
    isOn: function () { return state.on; },
    clear: function () { state.strokes = []; redraw(); saveStrokes(); }
  };

  function toast(msg) {
    var t = document.getElementById('toast');
    if (!t) { return; }
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 1800);
  }

  loadCfg();

  // DOM 就绪后预建工具栏（隐藏）
  window.addEventListener('DOMContentLoaded', function () {
    buildBar();
    var bar = document.getElementById('inkBar');
    if (bar) bar.hidden = true;
    bindFab();
  });

  /** 浮动入口（首页/设置页等没有顶栏按钮的页面） */
  function bindFab() {
    var fab = document.getElementById('cetInkFab');
    if (!fab || fab.__bound) return;
    fab.__bound = true;
    fab.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      toggle();
    });
  }

  // 若 DOM 已就绪也补一次
  if (document.readyState !== 'loading') {
    buildBar();
  }
})();
