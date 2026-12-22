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
    { key: 'pen',    name: '圆珠笔', w: 2.0, alpha: 1,    comp: 'source-over' },
    { key: 'pencil', name: '铅笔',   w: 1.6, alpha: 0.72, comp: 'source-over', dash: [2, 2] },
    { key: 'hiliter',name: '荧光笔', w: 18,  alpha: 0.26, comp: 'source-over' },
    { key: 'marker', name: '马克笔', w: 9,   alpha: 0.20, comp: 'source-over' },
    { key: 'eraser', name: '橡皮',   w: 22,  alpha: 1,    comp: 'destination-out' },
    { key: 'text',   name: '文字',   w: 1,   alpha: 1,    comp: 'source-over' }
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
    strokes: [],      // 当前页的笔画 + 文字块
    canvas: null,
    ctx: null,
    dpr: 1,
    // 文字工具属性
    fontFamily: 'system',   // 字体键
    fontSize: 22,           // px
    bold: false,
    italic: false,
    underline: false,
    editing: null,          // 正在编辑的文字块 id
    wipeBackup: null,       // 清屏前的备份（供撤销恢复）
    dragText: null,         // 正在拖动的文字块
    barFolded: false,       // 工具栏是否收起
    barPos: null            // 工具栏拖动后的位置 {x,y}
  };

  /* 可选字体（都在系统里，无需加载 web font） */
  var FONTS = [
    { key: 'system',   name: '默认',   css: '-apple-system, "Segoe UI", "Microsoft YaHei", sans-serif' },
    { key: 'serif',    name: '宋体',   css: '"SimSun", "Songti SC", serif' },
    { key: 'hei',      name: '黑体',   css: '"SimHei", "Heiti SC", sans-serif' },
    { key: 'kai',      name: '楷体',   css: '"KaiTi", "Kaiti SC", serif' },
    { key: 'fangsong', name: '仿宋',   css: '"FangSong", "STFangsong", serif' },
    { key: 'yahei',    name: '雅黑',   css: '"Microsoft YaHei", "PingFang SC", sans-serif' },
    { key: 'arial',    name: 'Arial',  css: 'Arial, Helvetica, sans-serif' },
    { key: 'times',    name: 'Times',  css: '"Times New Roman", Times, serif' }
  ];

  function fontCSS() {
    // 导入的自定义字体：key 形如 'uf:UserFont_xxx'
    if (state.fontFamily && state.fontFamily.indexOf('uf:') === 0) {
      return '"' + state.fontFamily.slice(3) + '", sans-serif';
    }
    for (var i = 0; i < FONTS.length; i++) {
      if (FONTS[i].key === state.fontFamily) return FONTS[i].css;
    }
    return FONTS[0].css;
  }

  /** 取字体 css（供 textFont 用，同时处理自定义字体） */
  function fontCssOf(key) {
    if (key && key.indexOf('uf:') === 0) {
      return '"' + key.slice(3) + '", sans-serif';
    }
    for (var i = 0; i < FONTS.length; i++) {
      if (FONTS[i].key === key) return FONTS[i].css;
    }
    return FONTS[0].css;
  }

  function escHTML(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function loadCfg() {
    try {
      var c = JSON.parse(localStorage.getItem(K_CFG) || '{}');
      if (c.tool) state.tool = c.tool;
      if (c.color) state.color = c.color;
      if (typeof c.size === 'number') state.size = c.size;
      if (c.fontFamily) state.fontFamily = c.fontFamily;
      if (typeof c.fontSize === 'number') state.fontSize = c.fontSize;
      if (typeof c.bold === 'boolean') state.bold = c.bold;
      if (typeof c.italic === 'boolean') state.italic = c.italic;
      if (typeof c.underline === 'boolean') state.underline = c.underline;
      if (typeof c.barFolded === 'boolean') state.barFolded = c.barFolded;
      if (c.barPos && typeof c.barPos.x === 'number') state.barPos = c.barPos;
    } catch (e) { }
  }
  function saveCfg() {
    try {
      localStorage.setItem(K_CFG, JSON.stringify({
        tool: state.tool, color: state.color, size: state.size,
        fontFamily: state.fontFamily, fontSize: state.fontSize,
        bold: state.bold, italic: state.italic, underline: state.underline,
        barFolded: state.barFolded, barPos: state.barPos
      }));
    } catch (e) { }
  }

  /** 当前页面的存储键 */
  /** 当前所在「场景」——练习/列表/错题本/专项等，由 practice.js 设置 */
  var currentScene = '';
  /** 场景细节（比如「哪套卷、第几题」），让每道题有各自独立的批注 */
  var currentDetail = '';

  function pageKey() {
    var loc = location.pathname.split('/').pop() || 'index.html';
    var qs = location.search || '';
    // 把场景（视图）也当成分区键的一部分，
    // 这样从练习页退回真题列表时，批注不会跑到列表上
    var base = loc + qs + (currentScene ? '#' + currentScene : '');
    return base + (currentDetail ? '@' + currentDetail : '');
  }

  /** 从 DOM 推断当前场景（首次打开批注时用） */
  function detectScene() {
    try {
      if (document.getElementById('examView') && !document.getElementById('examView').hidden) return 'exam';
      if (document.getElementById('resultView') && !document.getElementById('resultView').hidden) return 'result';
      if (document.getElementById('wrongView') && !document.getElementById('wrongView').hidden) return 'wrong';
      if (document.getElementById('vocabView') && !document.getElementById('vocabView').hidden) return 'vocab';
      if (document.getElementById('specialView') && !document.getElementById('specialView').hidden) return 'special';
      if (document.getElementById('startView') && !document.getElementById('startView').hidden) return 'start';
    } catch (e) { }
    return location.pathname.split('/').pop() || 'index.html';
  }

  /** 切换场景时：重载批注、重算画布 */
  function switchScene(scene, detail) {
    detail = detail || '';
    if (scene === currentScene && detail === currentDetail) return;
    currentScene = scene;
    currentDetail = detail;
    if (!state.on) return;

    // 先把画布擦干净，避免旧场景的批注残留
    try {
      if (state.ctx && state.canvas) {
        state.ctx.clearRect(0, 0, state.canvas.width, state.canvas.height);
      }
    } catch (e) { }

    state.strokes = loadStrokes();
    state.wipeBackup = null;
    state.dragText = null;
    state.drawing = false;
    closeEditor();

    resize();      // 尺寸没变的话内部会 return，所以下面再强制重绘一次
    redraw();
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



  /* ================================================================== *
   * CustomFonts —— 导入字体（类「自由笔记」）
   *   1. 用户选 .ttf/.otf/.woff/.woff2 文件
   *   2. 读成 ArrayBuffer → FontFace 注册 → document.fonts.add
   *   3. 同时存 IndexedDB，下次打开自动恢复
   *   4. 加入字体下拉列表，选中即可用
   * ================================================================== */
  var CustomFonts = (function () {
    var DB_NAME = 'cet_fonts_v1';
    var STORE = 'fonts';
    var dbPromise = null;
    var loaded = [];        // [{ id, name, family, data }]
    var readyCb = [];

    function openDB() {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise(function (resolve, reject) {
        if (!window.indexedDB) { reject(new Error('no idb')); return; }
        var req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function (e) {
          var db = e.target.result;
          if (!db.objectStoreNames.contains(STORE)) {
            db.createObjectStore(STORE, { keyPath: 'id' });
          }
        };
        req.onsuccess = function (e) { resolve(e.target.result); };
        req.onerror = function () { reject(req.error); };
      });
      return dbPromise;
    }

    function listAll() {
      return openDB().then(function (db) {
        return new Promise(function (resolve) {
          var tx = db.transaction(STORE, 'readonly');
          var req = tx.objectStore(STORE).getAll();
          req.onsuccess = function () { resolve(req.result || []); };
          req.onerror = function () { resolve([]); };
        });
      }).catch(function () { return []; });
    }

    function save(rec) {
      return openDB().then(function (db) {
        return new Promise(function (resolve) {
          var tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).put(rec);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        });
      }).catch(function () { return false; });
    }

    function remove(id) {
      return openDB().then(function (db) {
        return new Promise(function (resolve) {
          var tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).delete(id);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        });
      }).catch(function () { return false; });
    }

    /** ArrayBuffer → base64 */
    function toBase64(buf) {
      var bytes = new Uint8Array(buf);
      var bin = '';
      var CHUNK = 0x8000;
      for (var i = 0; i < bytes.length; i += CHUNK) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
      }
      return btoa(bin);
    }
    function fromBase64(b64) {
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes.buffer;
    }

    /** 注册一个字体到 document.fonts */
    function register(rec) {
      return new Promise(function (resolve, reject) {
        if (!window.FontFace || !document.fonts) {
          reject(new Error('浏览器不支持 FontFace'));
          return;
        }
        try {
          var buf = rec.data instanceof ArrayBuffer ? rec.data : fromBase64(rec.data);
          var ff = new FontFace(rec.family, buf);
          ff.load().then(function (f) {
            document.fonts.add(f);
            resolve(f);
          }).catch(reject);
        } catch (e) { reject(e); }
      });
    }

    var restorePromise = null;

    /** 启动时恢复所有已导入字体（幂等） */
    function restore() {
      if (restorePromise) return restorePromise;
      restorePromise = listAll().then(function (recs) {
        var chain = Promise.resolve();
        recs.forEach(function (rec) {
          chain = chain.then(function () {
            // 已恢复过就跳过
            var exist = loaded.some(function (x) { return x.id === rec.id; });
            var inDom = false;
            try {
              document.fonts.forEach(function (f) {
                if (f.family === rec.family) inDom = true;
              });
            } catch (e) { }
            if (exist && inDom) return;
            return register(rec).then(function () {
              if (!exist) loaded.push(rec);
            }).catch(function () {
              // 单个字体坏了不影响其他
            });
          });
        });
        return chain;
      }).then(function () {
        var cbs = readyCb.slice();
        readyCb = [];
        cbs.forEach(function (f) { try { f(loaded); } catch (e) { } });
        return loaded;
      });
    }

    /** 导入一个字体文件 */
    function importFile(file) {
      return new Promise(function (resolve, reject) {
        var name = file.name.replace(/\.(ttf|otf|woff2?|TTF|OTF|WOFF2?)$/i, '');
        var id = 'uf_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        // family 名不能有空格等特殊字符
        var family = 'UserFont_' + id;

        var reader = new FileReader();
        reader.onload = function () {
          var buf = reader.result;
          var rec = { id: id, name: name, family: family, data: toBase64(buf), size: file.size };

          register(rec).then(function () {
            save(rec).then(function () {
              loaded.push(rec);
              resolve(rec);
            });
          }).catch(function (e) {
            reject(new Error('字体解析失败：' + (e && e.message ? e.message : '文件可能已损坏')));
          });
        };
        reader.onerror = function () { reject(new Error('文件读取失败')); };
        reader.readAsArrayBuffer(file);
      });
    }

    /** 删除一个导入字体 */
    function removeFont(id) {
      loaded = loaded.filter(function (f) { return f.id !== id; });
      return remove(id);
    }

    function all() { return loaded; }

    function onReady(cb) {
      if (loaded.length) { cb(loaded); return; }
      readyCb.push(cb);
    }

    return {
      restore: restore,
      importFile: importFile,
      removeFont: removeFont,
      all: all,
      onReady: onReady
    };
  })();

  /* ================================================================== *
   * TEXT_TOOL 文字工具（类 WPS 文本框）
   *   数据结构（存在 state.strokes 里，与笔画并存）：
   *   { type:'text', id, x, y, text, color, font, size, bold, italic,
   *     underline, alpha:1, w:0, comp:'source-over', pts:[] }
   * ================================================================== */

  var textSeq = 0;
  function newTextId() {
    textSeq++;
    return 'tx' + Date.now().toString(36) + textSeq;
  }

  /** 从事件取画布坐标 */
  function canvasPos(e) {
    var r = state.canvas.getBoundingClientRect();
    var cx = (e.clientX !== undefined) ? e.clientX : (e.touches && e.touches[0].clientX);
    var cy = (e.clientY !== undefined) ? e.clientY : (e.touches && e.touches[0].clientY);
    // 画布锚定在文档原点（absolute），rect 已包含滚动偏移，
    // 相减得到的就是文档坐标，滚动后仍然正确
    return [cx - r.left, cy - r.top];
  }

  /** 组装 canvas 的 font 字符串 */
  function textFont(t) {
    var css = (typeof fontCssOf === 'function') ? fontCssOf(t.font) : FONTS[0].css;
    return (t.italic ? 'italic ' : '') + (t.bold ? 'bold ' : '') + t.size + 'px ' + css;
  }

  /** 按换行拆行（canvas 需要手动分行） */
  function textLines(t) {
    return String(t.text || '').split('\n');
  }

  function textLineHeight(t) {
    return Math.round(t.size * 1.42);
  }

  /** 计算文字块尺寸 */
  function textBoxSize(t) {
    var ctx = state.ctx;
    if (!ctx) return { w: 0, h: 0 };
    ctx.save();
    ctx.font = textFont(t);
    var lines = textLines(t);
    var maxW = 0;
    for (var i = 0; i < lines.length; i++) {
      var m = ctx.measureText(lines[i]).width;
      if (m > maxW) maxW = m;
    }
    ctx.restore();
    return { w: Math.ceil(maxW) + 4, h: lines.length * textLineHeight(t) + 4 };
  }

  /** 在 canvas 上绘制一个文字块 */
  function drawText(t) {
    var ctx = state.ctx;
    if (!ctx || !t.text) return;
    var lh = textLineHeight(t);
    var lines = textLines(t);

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.font = textFont(t);
    ctx.textBaseline = 'top';
    ctx.fillStyle = t.color;

    for (var i = 0; i < lines.length; i++) {
      var y = t.y + 2 + i * lh;
      var x = t.x + 2;
      ctx.fillText(lines[i], x, y);

      if (t.underline) {
        var w = ctx.measureText(lines[i]).width;
        ctx.beginPath();
        ctx.lineWidth = Math.max(1, t.size / 16);
        ctx.strokeStyle = t.color;
        ctx.moveTo(x, Math.round(y + t.size * 1.06));
        ctx.lineTo(x + w, Math.round(y + t.size * 1.06));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** 命中测试：点是否落在某个文字块上 */
  function hitText(x, y) {
    for (var i = state.strokes.length - 1; i >= 0; i--) {
      var t = state.strokes[i];
      if (t.type !== 'text') continue;
      var s = textBoxSize(t);
      if (x >= t.x - 4 && x <= t.x + s.w + 4 && y >= t.y - 4 && y <= t.y + s.h + 4) {
        return t;
      }
    }
    return null;
  }

  /* ---------------- 编辑框 ---------------- */

  function openEditor(t) {
    closeEditor();
    state.editing = t.id;

    var layer = document.getElementById('inkLayer');
    var wrap = document.createElement('div');
    wrap.className = 'ink-text-editor';
    wrap.id = 'inkTextEditor';

    // 现在 canvas 锚定在文档原点（absolute 铺满全文），t.x / t.y 就是文档坐标。
    // ink-layer 同样是 absolute 铺满全文，所以编辑框用 absolute 直接放即可。
    wrap.style.position = 'absolute';
    wrap.style.left = t.x + 'px';
    wrap.style.top = t.y + 'px';

    var ta = document.createElement('textarea');
    ta.className = 'ink-text-area';
    ta.value = t.text || '';
    ta.style.font = textFont(t);
    ta.style.color = t.color;
    ta.style.width = Math.max(120, textBoxSize(t).w + 20) + 'px';
    ta.rows = Math.max(1, textLines(t).length);
    wrap.appendChild(ta);

    // 删除按钮
    var del = document.createElement('button');
    del.type = 'button';
    del.className = 'ink-text-del';
    del.textContent = '×';
    del.title = '删除这个文字';
    wrap.appendChild(del);

    layer.appendChild(wrap);

    requestAnimationFrame(function () {
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
      autoGrow(ta);
    });

    function commit() {
      var v = ta.value;
      var idx = findTextIndex(t.id);
      if (!v.trim()) {
        // 空文字 → 删除
        if (idx >= 0) state.strokes.splice(idx, 1);
      } else if (idx >= 0) {
        var cur = state.strokes[idx];
        cur.text = v;
        // 同步当前样式
        cur.color = t.color;
        cur.font = t.font;
        cur.size = t.size;
        cur.bold = t.bold;
        cur.italic = t.italic;
        cur.underline = t.underline;
      }
      state.editing = null;
      closeEditor();
      redraw();
      saveStrokes();
    }

    ta.addEventListener('input', function () { autoGrow(ta); });
    ta.addEventListener('blur', function () { setTimeout(commit, 120); });
    ta.addEventListener('keydown', function (ev) {
      ev.stopPropagation();
      if (ev.key === 'Escape') { ta.blur(); }
      if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ta.blur(); }
    });
    del.addEventListener('mousedown', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      var idx = findTextIndex(t.id);
      if (idx >= 0) state.strokes.splice(idx, 1);
      state.editing = null;
      closeEditor();
      redraw();
      saveStrokes();
    });
    wrap.addEventListener('mousedown', function (ev) { ev.stopPropagation(); });
    wrap.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
  }

  function autoGrow(ta) {
    ta.style.height = 'auto';
    ta.style.height = (ta.scrollHeight + 2) + 'px';
    var w = Math.max(120, ta.scrollWidth + 24);
    ta.style.width = Math.min(w, Math.max(160, window.innerWidth - 80)) + 'px';
  }

  function closeEditor() {
    var el = document.getElementById('inkTextEditor');
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  function findTextIndex(id) {
    for (var i = 0; i < state.strokes.length; i++) {
      if (state.strokes[i].type === 'text' && state.strokes[i].id === id) return i;
    }
    return -1;
  }

  /** 新建文字块 */
  function createText(x, y) {
    var t = {
      type: 'text',
      id: newTextId(),
      x: x, y: y,
      text: '',
      color: state.color,
      font: state.fontFamily,
      size: fontSizePx(),
      bold: state.bold,
      italic: state.italic,
      underline: state.underline,
      alpha: 1,
      w: 0,
      comp: 'source-over',
      pts: []
    };
    state.strokes.push(t);
    openEditor(t);
    return t;
  }

  /** 字号：直接用面板里选的（默认 22px） */
  function fontSizePx() {
    return state.fontSize || 22;
  }

  /** 把当前样式同步到所有选中/新建文字（用于改样式时实时生效） */
  function applyStyleToEditing() {
    if (!state.editing) return;
    var idx = findTextIndex(state.editing);
    if (idx < 0) return;
    var t = state.strokes[idx];
    t.color = state.color;
    t.font = state.fontFamily;
    t.size = state.fontSize;
    t.bold = state.bold;
    t.italic = state.italic;
    t.underline = state.underline;

    // 同步编辑框样式
    var ta = document.querySelector('#inkTextEditor .ink-text-area');
    if (ta) {
      ta.style.font = textFont(t);
      ta.style.color = t.color;
      autoGrow(ta);
    }
    redraw();
    saveStrokes();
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

    // 画布铺满整个文档（不是视口），这样滚动时批注跟着内容一起走
    var w = document.documentElement.clientWidth || window.innerWidth;
    var h = Math.max(
      document.documentElement.scrollHeight,
      document.body ? document.body.scrollHeight : 0,
      window.innerHeight
    );

    var oldW = cv.width, oldH = cv.height;

    // 尺寸没变就不重绘（避免滚动时反复清屏闪烁）
    if (oldW === Math.floor(w * dpr) && oldH === Math.floor(h * dpr)) return;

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

    // 1. 先画不透明笔（钢笔/铅笔/橡皮）+ 文字块
    state.strokes.forEach(function (s) {
      if (s.type === 'text') { drawText(s); return; }
      if (s.alpha >= 1) drawStroke(s);
    });

    // 2. 半透明笔：按 tool+color 分组
    var groups = {};
    state.strokes.forEach(function (s) {
      if (s.type === 'text') return;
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
    var cx = (e.clientX !== undefined ? e.clientX : (e.touches && e.touches[0].clientX));
    var cy = (e.clientY !== undefined ? e.clientY : (e.touches && e.touches[0].clientY));
    // 改用文档坐标：记录在画布内的绝对位置，滚动后依然对得上
    return [cx - r.left, cy - r.top];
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
      bar.className = 'ink-bar polished';
      bar.hidden = true;
      document.body.appendChild(bar);
    }
    return { layer: layer, bar: bar };
  }

  function buildBar() {
    var box = ensureContainer();
    var bar = box.bar;
    if (!bar) return;
    try { bar.classList.add('polished'); } catch (e) { }

    var h = '';

    /* 拖动把手 + 收起按钮 */
    h += '<div class="ik-head" data-ik-drag="1">';
    h += '<span class="ik-grip" title="拖动移动">⠿</span>';
    h += '<span class="ik-title">批注</span>';
    h += '<button type="button" class="ik-fold" data-ik-act2="fold" title="收起 / 展开">－</button>';
    h += '</div>';

    /* 收起后只显示的小圆点 */
    h += '<button type="button" class="ik-mini" data-ik-act2="unfold" title="展开批注工具">✎</button>';

    /* 主体 */
    h += '<div class="ik-body">';

    /* 第 1 行：颜色 + 粗细 */
    h += '<div class="ik-top">';
    h += '<div class="ik-colors">';
    COLORS.forEach(function (c) {
      h += '<button type="button" class="ik-color' + (c === state.color ? ' on' : '') + '"'
        + ' data-ik-color="' + c + '" style="--c:' + c + '" aria-label="颜色 ' + c + '"></button>';
    });
    h += '</div>';
    h += '<div class="ik-sizes">';
    [['细', 0], ['中', 1], ['粗', 2]].forEach(function (sz) {
      h += '<button type="button" class="ik-size' + (state.size === sz[1] ? ' on' : '') + '"'
        + ' data-ik-size="' + sz[1] + '"><i style="width:' + (3 + sz[1] * 4) + 'px;height:' + (3 + sz[1] * 4) + 'px"></i>'
        + '<span>' + sz[0] + '</span></button>';
    });
    h += '</div>';
    h += '</div>';

    /* 字体面板（文字工具时才显示） */
    h += '<div class="ik-font" id="ikFontPanel"' + (state.tool === 'text' ? '' : ' hidden') + '>';
    h += '<select class="ik-font-sel" id="ikFontFamily" aria-label="字体">';
    FONTS.forEach(function (f) {
      h += '<option value="' + f.key + '"'
        + (f.key === state.fontFamily ? ' selected' : '')
        + ' style="font-family:' + f.css + '">' + f.name + '</option>';
    });
    var ufs = (typeof CustomFonts !== 'undefined') ? CustomFonts.all() : [];
    if (ufs.length) {
      h += '<optgroup label="我导入的字体">';
      ufs.forEach(function (u) {
        var v = 'uf:' + u.family;
        h += '<option value="' + v + '"'
          + (v === state.fontFamily ? ' selected' : '')
          + ' style="font-family:\'' + u.family + '\'">' + escHTML(u.name) + '</option>';
      });
      h += '</optgroup>';
    }
    h += '</select>';
    h += '<button type="button" class="ik-fmt ik-import" data-ik-act2="importFont" title="导入字体文件（.ttf / .otf / .woff）">+</button>';
    if (state.fontFamily && state.fontFamily.indexOf('uf:') === 0) {
      h += '<button type="button" class="ik-fmt ik-delfont" data-ik-act2="delFont" title="删除这个字体">−</button>';
    }
    h += '<input type="file" id="ikFontFile" accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2" hidden>';
    h += '<select class="ik-font-size" id="ikFontSize" aria-label="字号">';
    [12, 14, 16, 18, 20, 22, 24, 28, 32, 40, 48].forEach(function (n) {
      h += '<option value="' + n + '"' + (n === state.fontSize ? ' selected' : '') + '>' + n + '</option>';
    });
    h += '</select>';
    h += '<button type="button" class="ik-fmt' + (state.bold ? ' on' : '') + '" data-ik-fmt="bold" title="粗体"><b>B</b></button>';
    h += '<button type="button" class="ik-fmt' + (state.italic ? ' on' : '') + '" data-ik-fmt="italic" title="斜体"><i>I</i></button>';
    h += '<button type="button" class="ik-fmt' + (state.underline ? ' on' : '') + '" data-ik-fmt="underline" title="下划线"><u>U</u></button>';
    h += '</div>';

    /* 第 2 行：工具 + 操作（同一行，可横向滚动） */
    h += '<div class="ik-tools">';
    TOOLS.forEach(function (t) {
      h += '<button type="button" class="ik-tool' + (state.tool === t.key ? ' on' : '') + '"'
        + ' data-ik-tool="' + t.key + '" aria-label="' + t.name + '">'
        + iconSVG(t.key) + '<span>' + t.name + '</span></button>';
    });
    h += '<span class="ik-sep"></span>';
    h += '<button type="button" class="ik-tool ik-tool-act" data-ik-act="undo" aria-label="撤销">'
      + iconSVG('undo') + '<span>撤销</span></button>';
    h += '<button type="button" class="ik-tool ik-tool-act ik-tool-wipe" data-ik-act="wipe" aria-label="清屏">'
      + iconSVG('wipe') + '<span>清屏</span></button>';
    h += '<button type="button" class="ik-tool ik-tool-act" data-ik-act="save" aria-label="保存">'
      + iconSVG('save') + '<span>保存</span></button>';
    h += '<button type="button" class="ik-tool ik-tool-act ik-tool-exit" data-ik-act="exit" aria-label="退出">'
      + iconSVG('close') + '<span>退出</span></button>';
    h += '</div>';

    h += '</div>';  /* ik-body */

    bar.innerHTML = h;

    /* 恢复折叠 / 位置 */
    applyBarState(bar);
    bindBar();
  }

  function iconSVG(key) {
    var s = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">';
    if (key === 'pen') return s + '<path d="M4 20l1.5-4.5 9.5-9.5a2.1 2.1 0 0 1 3 3L8.5 18.5 4 20z"/><path d="M13.5 5.5l3 3"/><circle cx="6.2" cy="17.8" r="1"/></svg>';
    if (key === 'pencil') return s + '<path d="M4 20l2-6 9-9 4 4-9 9-6 2z"/><path d="M15 5l4 4"/><path d="M4 20l2.5-.6"/></svg>';
    if (key === 'hiliter') return s + '<path d="M6 15l6-6 5 5-6 6H6v-5z"/><path d="M12 9l3-3a2 2 0 0 1 3 3l-3 3"/><path d="M3 21h10"/></svg>';
    if (key === 'marker') return s + '<rect x="7" y="3" width="7" height="8" rx="1.4"/><path d="M8.5 11v4l2 2 2-2v-4"/><path d="M9 19h6"/></svg>';
    if (key === 'eraser') return s + '<path d="M8 19l-4-4a2 2 0 0 1 0-2.8l7-7a2 2 0 0 1 2.8 0l4 4a2 2 0 0 1 0 2.8l-5 5H8z"/><path d="M10 8l6 6"/>' + '</svg>';
    if (key === 'text') return s + '<path d="M5 5h14"/><path d="M12 5v14"/><path d="M9 19h6"/>' + '</svg>';
    if (key === 'undo') return s + '<path d="M4 9h9a5 5 0 0 1 0 10h-3"/><path d="M8 5L4 9l4 4"/></svg>';
    if (key === 'wipe') return s + '<path d="M3 8h18"/><path d="M6 8l1 11a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-11"/><path d="M9 8V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v3"/><path d="M10 12l4 4"/><path d="M14 12l-4 4"/></svg>';
    if (key === 'save') return s + '<path d="M12 3v11"/><path d="M8 10l4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>';
    if (key === 'close') return s + '<path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>';
    return s + '</svg>';
  }

  /** 应用折叠状态与位置 */
  function applyBarState(bar) {
    bar = bar || document.getElementById('inkBar');
    if (!bar) return;
    bar.classList.toggle('ik-folded', !!state.barFolded);
    var head = bar.querySelector('.ik-head');
    var fold = bar.querySelector('.ik-fold');
    if (fold) fold.textContent = state.barFolded ? '＋' : '－';
    if (state.barPos && typeof state.barPos.x === 'number') {
      bar.style.left = state.barPos.x + 'px';
      bar.style.top = state.barPos.y + 'px';
      bar.style.right = 'auto';
      bar.style.bottom = 'auto';
      bar.style.transform = 'none';
    }
  }

  /** 让工具栏回到默认位置 */
  function resetBarPos() {
    state.barPos = null;
    var bar = document.getElementById('inkBar');
    if (!bar) return;
    bar.style.left = '';
    bar.style.top = '';
    bar.style.right = '';
    bar.style.bottom = '';
    bar.style.transform = '';
  }

  /** 每次 innerHTML 重建后，重新绑定下拉 / 文件输入 */
  /* ================================================================== *
   * BAR_DRAG 工具栏拖动 + 折叠
   * ================================================================== */
  function bindBarControls(bar) {
    // ---- 折叠按钮 ----
    var foldBtn = bar.querySelector('.ik-fold');
    if (foldBtn && !foldBtn.__bound) {
      foldBtn.__bound = true;
      foldBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        state.barFolded = !state.barFolded;
        saveCfg();
        applyBarState(bar);
      });
    }
    // ---- 收起后的小圆点：单击展开（拖动时不展开）----
    var mini = bar.querySelector('.ik-mini');
    if (mini && !mini.__bound) {
      mini.__bound = true;
      var downPt = null;
      mini.addEventListener('pointerdown', function (e) {
        downPt = { x: e.clientX, y: e.clientY };
      }, true);
      mini.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        // 刚拖动过（同一次手势内移动超阈值）就不展开
        if (downPt && (Math.abs(e.clientX - downPt.x) > 6 || Math.abs(e.clientY - downPt.y) > 6)) {
          downPt = null;
          return;
        }
        downPt = null;
        downPt = null;
        state.barFolded = false;
        saveCfg();
        applyBarState(bar);
        bindBarControls(bar);
      });
    }

    // ---- 拖动（整个工具栏都能拖，收起后的小圆点也行）----
    if (!bar.__dragBound) {
      bar.__dragBound = true;
      var drag = null;

      /** 判断点到的元素是否能拖：不能是按钮/下拉/输入 */
      function draggingTarget(el) {
        if (!el) return false;
        if (el.closest && (
          el.closest('button') ||
          el.closest('select') ||
          el.closest('input') ||
          el.closest('textarea')
        )) return false;
        return true;
      }

      bar.addEventListener('pointerdown', function (e) {
        if (!state.on) return;

        var tgt = e.target;
        var onFoldBtn = tgt.closest && tgt.closest('.ik-fold');

        // 可拖动区域：
        //   收起时 → 整个工具栏（含小圆点、折叠按钮，但按钮要能点，用阈值区分）
        //   展开时 → 只有标题栏 .ik-head
        var canDrag = false;
        if (state.barFolded) {
          canDrag = true;                       // 收起：整块都能拖
        } else {
          var onHead = tgt.closest && tgt.closest('.ik-head');
          if (onHead && !onFoldBtn) canDrag = true;
        }
        if (!canDrag) return;

        e.preventDefault();
        var r = bar.getBoundingClientRect();
        drag = {
          dx: e.clientX - r.left,
          dy: e.clientY - r.top,
          sx: e.clientX,
          sy: e.clientY,
          moved: false,
          id: e.pointerId
        };
        try { bar.setPointerCapture(e.pointerId); } catch (err) { }
        bar.classList.add('ik-dragging');
      });

      bar.addEventListener('pointermove', function (e) {
        if (!drag) return;
        e.preventDefault();
        var x = e.clientX - drag.dx;
        var y = e.clientY - drag.dy;
        if (Math.abs(x - (state.barPos ? state.barPos.x : x)) > 2 ||
            Math.abs(y - (state.barPos ? state.barPos.y : y)) > 2) {
          drag.moved = true;
        }
        var bw = bar.offsetWidth, bh = bar.offsetHeight;
        x = Math.max(2, Math.min(window.innerWidth - bw - 2, x));
        y = Math.max(2, Math.min(window.innerHeight - bh - 2, y));
        bar.style.left = x + 'px';
        bar.style.top = y + 'px';
        bar.style.right = 'auto';
        bar.style.bottom = 'auto';
        bar.style.transform = 'none';
        state.barPos = { x: x, y: y };
        drag.moved = true;
      });

      bar.addEventListener('pointerup', function () {
        if (!drag) return;
        var moved = drag.moved;
        drag = null;
        bar.classList.remove('ik-dragging');
        if (moved) {
          saveCfg();
          bar.__lastDragEnd = Date.now();
        } else if (state.barFolded) {
          // 收起状态下「没移动」= 想展开
          state.barFolded = false;
          bar.__unfoldAt = Date.now();
          saveCfg();
          applyBarState(bar);
          bindBarControls(bar);
        }
      });
      bar.addEventListener('pointercancel', function () {
        drag = null;
        bar.classList.remove('ik-dragging');
      });

      // 双击标题栏 = 复位
      bar.addEventListener('dblclick', function (e) {
        if (e.target.closest && e.target.closest('button[data-ik-act2]')) return;
        if (!e.target.closest('.ik-head') && !e.target.closest('.ik-mini')) return;
        resetBarPos();
        saveCfg();
        toast('工具栏已复位');
      });
    }

    // 字体下拉
    var fSel = bar.querySelector('#ikFontFamily');
    if (fSel) {
      fSel.addEventListener('change', function () {
        state.fontFamily = fSel.value;
        saveCfg();
        applyStyleToEditing();
      });
    }
    var sSel = bar.querySelector('#ikFontSize');
    if (sSel) {
      sSel.addEventListener('change', function () {
        state.fontSize = Number(sSel.value) || 20;
        saveCfg();
        applyStyleToEditing();
      });
    }

    // 导入字体
    var fileInput = bar.querySelector('#ikFontFile');
    if (fileInput && !fileInput.__bound) {
      fileInput.__bound = true;
      fileInput.addEventListener('change', function () {
        var f = fileInput.files && fileInput.files[0];
        if (!f) return;
        var tip = document.getElementById('toast');
        if (tip) { tip.textContent = '正在导入字体…'; tip.hidden = false; }
        CustomFonts.importFile(f).then(function (rec) {
          state.fontFamily = 'uf:' + rec.family;
          saveCfg();
          buildBar();
          var fp = document.getElementById('ikFontPanel');
          if (fp) fp.hidden = (state.tool !== 'text');
          toast('已导入：' + rec.name);
        }).catch(function (err) {
          toast('导入失败：' + (err && err.message ? err.message : '未知'));
        });
        fileInput.value = '';
      });
    }

  }

  function bindBar() {
    var bar = document.getElementById('inkBar');
    if (!bar) return;

    // bar 元素本身始终是同一个（只换 innerHTML），
    // 所以 click 监听只绑一次，否则会叠加导致一次点击执行多次。
    if (bar.__clickBound) {
      // 已绑过：只重新绑「下拉」和「文件输入」这类 innerHTML 重建后失效的控件
      bindBarControls(bar);
      return;
    }
    bar.__clickBound = true;

    // 首次也要绑控件
    bindBarControls(bar);


    bar.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('button') : null;
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();

      // 触发字体文件选择
      if (t.getAttribute('data-ik-act2') === 'importFont') {
        var fi = bar.querySelector('#ikFontFile');
        if (fi) fi.click();
        return;
      }

      // 删除当前导入字体
      if (t.getAttribute('data-ik-act2') === 'delFont') {
        var key = state.fontFamily || '';
        if (key.indexOf('uf:') !== 0) return;
        var fam = key.slice(3);
        var hit = CustomFonts.all().filter(function (u) { return u.family === fam; })[0];
        if (!hit) return;
        if (!window.confirm('删除字体「' + hit.name + '」？已用它写过的文字会显示为默认字体。')) return;
        CustomFonts.removeFont(hit.id).then(function () {
          state.fontFamily = 'system';
          saveCfg();
          buildBar();
          var fp = document.getElementById('inkFontPanel');
          if (fp) fp.hidden = (state.tool !== 'text');
          redraw();
          toast('已删除字体');
        });
        return;
      }

      // 粗体 / 斜体 / 下划线
      var fmt = t.getAttribute('data-ik-fmt');
      if (fmt) {
        state[fmt] = !state[fmt];
        t.classList.toggle('on', state[fmt]);
        saveCfg();
        applyStyleToEditing();
        return;
      }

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
        // 字体面板只在文字工具时出现
        var fp = bar.querySelector('#ikFontPanel');
        if (fp) fp.hidden = (tl !== 'text');
        var cv = state.canvas;
        if (cv) {
          cv.style.cursor = (tl === 'eraser') ? 'cell'
            : (tl === 'text' ? 'text' : 'crosshair');
        }
        if (tl !== 'text') closeEditor();
        return;
      }
      var act = t.getAttribute('data-ik-act');
      if (act === 'wipe') {
        // 清屏：立刻清掉整页，不弹确认；保留一份以便撤销
        if (!state.strokes.length) {
          toast('当前没有内容');
          return;
        }
        state.wipeBackup = state.strokes.slice();
        state.strokes = [];
        redraw();
        saveStrokes();
        toast('已清屏（可点撤销恢复）');
      } else if (act === 'undo') {
        // 清屏后的撤销 = 恢复内容
        if (!state.strokes.length && state.wipeBackup && state.wipeBackup.length) {
          state.strokes = state.wipeBackup;
          state.wipeBackup = null;
          redraw();
          saveStrokes();
          toast('已恢复');
          return;
        }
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
          state.wipeBackup = null;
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
      // 首次打开时先确定当前场景，保证读对那一组批注
      if (!currentScene) currentScene = detectScene();
      state.strokes = loadStrokes();
      redraw();
      bindCanvasEvents();

      // 确保导入字体已恢复并出现在下拉里
      try {
        CustomFonts.restore().then(function () {
          buildBar();
          var fp = document.getElementById('ikFontPanel');
          if (fp) fp.hidden = (state.tool !== 'text');
        }).catch(function () { });
      } catch (e) { }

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


  /* ================================================================== *
   * PASSTHROUGH 让批注模式下的按钮仍可点击
   *   画布铺满全屏，但点到「可交互元素」时要把事件放行给下面的 DOM。
   *   做法：pointerdown 时用 elementFromPoint 找到画布下面的元素，
   *   如果是按钮/链接/输入框等，就临时把画布设为 pointer-events:none，
   *   让浏览器原生处理这次点击，随后立刻恢复。
   * ================================================================== */
  var PASS_SELECTOR = [
    'button', 'a', 'input', 'select', 'textarea', 'label',
    'summary', '[role="button"]', '[data-act]', '[data-goto]',
    '[data-act2]', '[data-pact]', '[contenteditable="true"]',
    '.opt-btn', '.seg-chip', '.rp-btn', '.mk-tab', '.hint-toggle',
    '.sheet-cell', '.sq', '.tab', '.btn'
  ].join(',');

  /** 判断一个元素是不是「应该放行的」控件 */
  function isPassable(el) {
    if (!el || !el.closest) return false;
    var hit = el.closest(PASS_SELECTOR);
    if (!hit) return false;
    // 批注自己的工具栏不在此列（它层级更高，本来就点得到）
    if (hit.closest('#inkBar')) return false;
    return true;
  }

  /** 取画布下面那一层的元素（临时让画布不接收事件） */
  function elementUnderCanvas(x, y) {
    var cv = state.canvas;
    if (!cv) return null;
    var prev = cv.style.pointerEvents;
    cv.style.pointerEvents = 'none';
    var layer = document.getElementById('inkLayer');
    var prevLayer = layer ? layer.style.pointerEvents : null;
    if (layer) layer.style.pointerEvents = 'none';

    var el = document.elementFromPoint(x, y);

    cv.style.pointerEvents = prev;
    if (layer) layer.style.pointerEvents = prevLayer;

    return el;
  }


  /** 把点击转交给画布下面的控件（因为画布吃掉了原始事件） */
  function forwardClick(el, srcEvent) {
    if (!el) return;
    // 找到真正可点的元素（可能是按钮内部的 span）
    var target = el.closest ? (el.closest('button, a, input, select, textarea, label, summary, [role="button"], [data-act], [data-goto], .opt-btn, .seg-chip, .sq') || el) : el;

    // 输入类：聚焦
    var tag = (target.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      try { target.focus(); } catch (e) { }
      if (tag === 'SELECT') {
        try { target.click(); } catch (e) { }
      }
      return;
    }

    // 其余控件：派发完整点击序列
    try {
      var x = srcEvent.clientX, y = srcEvent.clientY;
      var common = { bubbles: true, cancelable: true, view: window,
                     clientX: x, clientY: y, button: 0, buttons: 0 };
      target.dispatchEvent(new PointerEvent('pointerdown', Object.assign({}, common, { pointerId: 1, isPrimary: true })));
      target.dispatchEvent(new MouseEvent('mousedown', common));
      target.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, common, { pointerId: 1, isPrimary: true })));
      target.dispatchEvent(new MouseEvent('mouseup', common));
      target.dispatchEvent(new MouseEvent('click', common));
    } catch (e) {
      // 老浏览器退回到 el.click()
      try { target.click(); } catch (e2) { }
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

      // 点在按钮/链接/输入框上 → 不画，直接把点击转交给它
      var under = elementUnderCanvas(e.clientX, e.clientY);
      if (isPassable(under)) {
        // 阻止画布继续处理，并手动派发一次点击给下面的控件
        e.preventDefault();
        e.stopPropagation();
        forwardClick(under, e);
        return;
      }

      e.preventDefault();
      var cp = canvasPos(e);

      // 文字工具
      if (state.tool === 'text') {
        var hit = hitText(cp[0], cp[1]);
        if (hit) {
          // 点到已有文字 → 编辑
          openEditor(hit);
        } else {
          // 空白处 → 新建
          createText(cp[0], cp[1]);
        }
        return;
      }

      // 其他工具时，点到文字块 → 拖动它
      var ht = hitText(cp[0], cp[1]);
      if (ht && state.tool !== 'eraser') {
        state.dragText = { t: ht, dx: cp[0] - ht.x, dy: cp[1] - ht.y };
        cv.setPointerCapture(e.pointerId);
        return;
      }

      cv.setPointerCapture(e.pointerId);
      startStroke(e);
    });
    cv.addEventListener('pointermove', function (e) {
      // 拖动文字块
      if (state.dragText) {
        e.preventDefault();
        var cp = canvasPos(e);
        var dt = state.dragText;
        dt.t.x = cp[0] - dt.dx;
        dt.t.y = cp[1] - dt.dy;
        redraw();
        return;
      }
      if (!state.drawing) return;
      e.preventDefault();
      moveStroke(e);
    });
    cv.addEventListener('pointerup', function (e) {
      e.preventDefault();
      if (state.dragText) {
        state.dragText = null;
        saveStrokes();
        return;
      }
      endStroke();
    });
    cv.addEventListener('pointercancel', function () { endStroke(); });
    cv.addEventListener('pointerleave', function () { endStroke(); });

    // 双击文字块 → 编辑
    cv.addEventListener('dblclick', function (e) {
      if (!state.on) return;
      var cp = canvasPos(e);
      var ht = hitText(cp[0], cp[1]);
      if (ht) { e.preventDefault(); openEditor(ht); }
    });

    // 阻止默认滚动/缩放干扰书写
    cv.addEventListener('touchstart', function (e) {
      if (!state.on) return;
      var t = e.touches && e.touches[0];
      if (t) {
        var under2 = elementUnderCanvas(t.clientX, t.clientY);
        if (isPassable(under2)) return;   // 放行
      }
      e.preventDefault();
    }, { passive: false });
    cv.addEventListener('touchmove', function (e) {
      if (!state.on) return;
      var t = e.touches && e.touches[0];
      if (t) {
        var under3 = elementUnderCanvas(t.clientX, t.clientY);
        if (isPassable(under3)) return;
      }
      e.preventDefault();
    }, { passive: false });
  }

  // 窗口尺寸变化时重算画布
  window.addEventListener('resize', function () {
    if (state.on) resize();
  });

  // 内容高度变化（展开原文 / 切题 / 加载题库）时重算画布
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(function () {
      if (state.on) resize();
    });
    window.addEventListener('DOMContentLoaded', function () {
      try { ro.observe(document.body); } catch (e) { }
    });
  }

  // 全局 API
  window.CETInk = {
    toggle: toggle,
    isOn: function () { return state.on; },
    clear: function () { state.strokes = []; redraw(); saveStrokes(); },
    setScene: switchScene,
    fonts: function () { return CustomFonts.all(); },
    refreshFonts: function () {
      buildBar();
      var fp = document.getElementById('ikFontPanel');
      if (fp) fp.hidden = (state.tool !== 'text');
    }
  };
  window.CETCustomFonts = CustomFonts;

  function toast(msg) {
    var t = document.getElementById('toast');
    if (!t) {
      // 没有 toast 容器的页面：临时造一个
      t = document.createElement('div');
      t.id = 'toast';
      t.className = 'toast';
      t.setAttribute('role', 'status');
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 1800);
  }

  loadCfg();

  // DOM 就绪后预建工具栏（隐藏）
  window.addEventListener('DOMContentLoaded', function () {
    // 先恢复已导入的字体（IndexedDB），再建工具栏
    try {
      CustomFonts.restore().then(function () {
        buildBar();
        var bar = document.getElementById('inkBar');
        if (bar) bar.hidden = true;
        bindBar();
        bindFab();
        // 若之前用的是导入字体，重建后确保它还选中
        redraw();
      }).catch(function () {
        buildBar();
        var bar = document.getElementById('inkBar');
        if (bar) bar.hidden = true;
        bindFab();
      });
    } catch (e) {
      buildBar();
      var bar2 = document.getElementById('inkBar');
      if (bar2) bar2.hidden = true;
      bindFab();
    }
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
