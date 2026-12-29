/* ==================================================================
 * 批注模式（全站通用）
 *   任意页面引入即可：覆盖一层 canvas，用触控笔/手指/鼠标书写
 *   工具：钢笔 / 铅笔 / 荧光笔 / 马克笔 / 橡皮
 *   文字工具：手写后直接转成所选字体的文字
 *   支持：调色、粗细、撤销、清空、保存图片
 *   数据按「页面 + 模式」存本地，刷新不丢
 * ================================================================== */
(function () {
  'use strict';

  var K_INK = 'cet_ink_v1';
  var K_CFG = 'cet_ink_cfg_v1';
  var K_READING = 'cet_ink_read_v1';

  /*
   * 注意：canvas 是独立的一层透明画布，盖在 HTML 文字上方。
   * multiply 只作用于 canvas 内部像素，无法「透过」到下面的 HTML 文字，
   * 所以真正让文字透出来的唯一办法是——降低 alpha 并让每笔只画一次。
   *   - 钢笔 / 铅笔：不透明，正常书写
   *   - 荧光笔 / 马克笔：半透明，颜色淡淡的，文字清晰可读
   */
  var TOOLS = [
    { key: 'pen',    name: '圆珠笔', w: 2.6, alpha: 1,    comp: 'source-over' },
    { key: 'pencil', name: '铅笔',   w: 1.6, alpha: 0.72, comp: 'source-over', dash: [2, 2] },
    { key: 'hiliter',name: '荧光笔', w: 18,  alpha: 0.26, comp: 'source-over' },
    { key: 'marker', name: '马克笔', w: 9,   alpha: 0.20, comp: 'source-over' },
    { key: 'eraser', name: '橡皮',   w: 22,  alpha: 1,    comp: 'destination-out' },
    { key: 'custom', name: '文字',   w: 1,   alpha: 1,    comp: 'source-over' }
  ];
  // The former OCR prototype was never a tested recognizer. This local ink
  // tool draws the handwriting itself: no recognition, upload or input box.
  TOOLS[TOOLS.length-1].name='美化';

  var COLORS = ['#1d1d1f', '#e5484d', '#f5a524', '#30a46c',
                '#0091ff', '#8e4ec6', '#e93d82', '#8a8a8e'];

  var state = {
    gestureId:null,toolbarFolded:false,wipeBackup:null,
    eraseBackup:null,
    color: '#e5484d', // Default until the user explicitly selects a palette color.
    onDevice: /Android|iPad|iPhone|iPod|Mobile|Tablet/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
    on: false,
    tool: 'pen', // Selectors use the canonical ink tool, independent of saved text/pen preferences.
    beauty:{brush:'fountain'},
    beauty: { brush: 'fountain', font: 'cedarville-cursive' },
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
    textFont: 'system',     // 文字工具独立选择，手写和键盘输入共用
    fontSize: 22,           // px
    bold: false,
    italic: false,
    underline: false,
    editing: null,          // 正在编辑的文字块 id
    handwriting: true,      // 文字工具默认手写，不弹出输入框
    wipeBackup: null,       // 清屏前的备份（供撤销恢复）
    dragText: null,         // 正在拖动的文字块
    barFolded: false,       // 工具栏是否收起
    barPos: null            // 工具栏拖动后的位置 {x,y}
  };
  var reader = { ref: '', strokes: [], at: 0, down: false, pointer: null, job: 0, busy: false,
    key: '', hover: '', last: '', error: '', loading: null, inkAt: 0, strokesAt:0, sent:0, receiving:false };

  /* 可选字体；导入字体另由 CustomFonts 注册，手写转文字使用同一字体列表。 */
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

  var props = {};
  if(document.fonts&&typeof FontFace==='function'){
    var assetBase=document.currentScript&&document.currentScript.src;
    var meiRenFace=new FontFace('CET MeiRen Hand','url("'+new URL('ink-beautify/fonts/MeiRenDeZi-2.ttf',assetBase)+'")');
    meiRenFace.load().then(function(){document.fonts.add(meiRenFace);if(state.ctx)redraw();}).catch(function(){});
  }
  function fontCssOf(key) {
    if(key==='custom')return '"CET MeiRen Hand", sans-serif';
    for(var i=0;i<FONTS.length;i++)if(FONTS[i].key===key)return FONTS[i].css;return FONTS[0].css;
    if (key==='cedarville-cursive') return '"Cedarville Cursive", cursive';
    if (key==='reenie-beanie') return '"Reenie Beanie", cursive';
 }

  /* HANDWRITING: each character is a resizable glyph document in the current scene.
   * Resolved characters live in a text block, alongside ordinary typed text.
   * Writing frames exist only while drawing; they are never a text input or a saved stroke. */
  var readingFonts = {};
  function readingFontFor(ref) {
    if (readingFonts[ref]) return readingFonts[ref];
    var a = String(ref).split('.'), family = a.shift();
    var b = a.join('.') || '0', variant = /^(0|b|i|bi)$/.test(b) ? b : '0';
    return { id: ref, family: family, weight: variant.indexOf('b') >= 0 ? 700 : 400,
      style: variant.indexOf('i') >= 0 ? 'italic' : 'normal', variant: variant };
  }
  function glyphFont(t) {
    var ref = readingFontFor(t.font);
    return (t.italic || ref.style === 'italic' ? 'italic ' : '') +
      (t.bold || ref.weight === 700 ? 'bold ' : '') + t.size + 'px ' + fontCssOf(t.font);
  }
  function glyphOf(value) {
    if (typeof value !== 'string' || value.slice(0, 3) !== 'hg:') return '';
    return value;
  }


  function isIndexKey(t, key) { return t && t.type === 'inkhand-index' && t.key === key; }
  function parsedIndex(doc) {
    var parts = doc.key.slice(3).split('.'), value = { cols: {}, key: doc.key };
    parts.slice(1).forEach(function (part) {
      if (/^[0-9a-z]+:\d+$/.test(part)) { var a = part.split(':'); value.cols[a[0]] = Number(a[1]); }
      else if (/^[a-z]:-?\d+$/.test(part)) { var b = part.split(':'); value[b[0]] = Number(b[1]); }
    });
    return value;
  }
  function writeDoc(doc) {
    if (!doc) return;
    var p = parsedIndex(doc);
    return { key: doc.key, id: doc.id, x: Number(p.x) || 0, y: Number(p.y) || 0,
      size: Number(p.size) || 64, cell: Number(p.cell) || 5, cols: p.cols };
  }
  function writeKey(d) {
    return 'hg:' + d.id + '.x' + Math.round(d.x) + '.y' + Math.round(d.y) + '.s' + d.size + '.cell' + d.cell +
      Object.keys(d.cols).sort().map(function (k) { return '.' + k + ':' + d.cols[k]; }).join('');
  }
  function spaceAfter(t, char) {
    state.ctx.save(); state.ctx.font = glyphFont(t);
    var w = state.ctx.measureText(char || '中').width;
    state.ctx.restore(); return w;
  }
  function glyphWidth(t, value) {
    var arr = String(value).split('\n'), w = 0;
    arr.forEach(function (line) {
      var f = glyphOf(line), i = 0;
      state.ctx.save(); state.ctx.font = glyphFont(t);
      while (i < line.length) {
        if (f && line.indexOf(f, i) === i) { w += spaceAfter(t, line[i]); i += f.length + 1; }
        else { var ch = line[i++]; w += state.ctx.measureText(ch).width; }
      }
      state.ctx.restore();
    });
    return w;
  }
  function readingWidth(t) {
    var ctx = state.ctx, max = 0;
    String(t.text || '').split('\n').forEach(function (line) {
      var x = 0, i = 0, f;
      while (i < line.length) {
        f = glyphOf(line);
        if (f && line.indexOf(f, i) === i) {
          var raw = state.strokes.filter(function (s) { return s.type === 'inkhand' && s.key === f; })[0];
          if (raw && raw.recognition === 'glyph') { x += raw.data.advance || t.size; i += f.length + 1; continue; }
        }
        ctx.save(); ctx.font = textFont(t);
        var next = f ? line.indexOf(f, i) : -1;
        if (next < 0) next = line.length;
        x += ctx.measureText(line.slice(i, next)).width; i = next;
        ctx.restore();
      }
      max = Math.max(max, x);
    });
    return Math.ceil(max) + 4;
  }


  function loadReadingFont(ref) {
    var r = readingFontFor(ref);
    if (!readingFonts[ref]) return Promise.reject(new Error('font unavailable'));
    if (findReadingFace(ref)) return readingFontFace(r);
    if (r.custom) return CustomFonts.restore().then(function () { return readingFontFace(r); });
    return readingFontFace(r);
  }
  function findReadingFace(ref) {
    var r = readingFontFor(ref), all = CustomFonts.all();
    for (var i = 0; i < all.length; i++) if (all[i].family === r.family) return all[i];
    return null;
  }
  function registerReadingFonts(rec, bold, italic) {
    var variant = (bold ? 'b' : '0') + (italic ? 'i' : '0');
    var ref = 'UserFont_' + rec.family + '.' + variant;
    readingFonts[ref] = { id: ref, family: rec.family, variant: variant, weight: bold ? 700 : 400,
      style: italic ? 'italic' : 'normal', owner: 'uf:' + rec.family, custom: true, label: rec.name };
    saveReading({ font: readingFonts });
  }
  function fromBinary(s) {
    var b = atob(s), bytes = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) bytes[i] = b.charCodeAt(i);
    return bytes.buffer;
  }
  function drawGlyphText(t) {
    var ctx = state.ctx, lines = textLines(t), lh = textLineHeight(t);
    ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = t.color; ctx.textBaseline = 'top';
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i], x = t.x + 2, y = t.y + 2 + i * lh, j = 0, f, raw, width = readingWidth(t) - 4;
      while (j < line.length) {
        f = glyphOf(line);
        if (f && line.indexOf(f, j) === j) {
          raw = state.strokes.filter(function (s) { return s.type === 'inkhand' && s.key === f; })[0];
          if (raw && raw.recognition === 'glyph') {
            drawStoredGlyph(raw, x, y, t, ctx);
            x += raw.data.advance; j += f.length + 1;
          } else { j++; x += Math.max(t.size, t.size + 4); }
        } else {
          var next = f ? line.indexOf(f, j) : -1; if (next < 0) next = line.length;
          var chunk = line.slice(j, next);
          ctx.save(); ctx.font = textFont(t); ctx.fillText(chunk, x, y);
          x += ctx.measureText(chunk).width; j = next; ctx.restore();
        }
      }
      if (t.underline) {
        ctx.save(); ctx.strokeStyle = t.color; ctx.lineWidth = Math.max(1, t.size / 16);
        ctx.beginPath(); ctx.moveTo(t.x + 2, Math.round(y + t.size * 1.06));
        ctx.lineTo(t.x + 2 + width, Math.round(y + t.size * 1.06)); ctx.stroke(); ctx.restore();
      }
    }
    ctx.restore();
  }
  function drawStoredGlyph(raw, x, y, t, ctx) {
    var g = raw.data, pts = g.strokes;
    if (!pts || !pts.length || !g.cursor || !g.cursor[2]) return;
    var s = t.size / g.cursor[2], cx = x + g.cursor[0] * s, cy = y + g.cursor[1] * s;
    ctx.save(); ctx.fillStyle = t.color; ctx.strokeStyle = t.color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2.35, t.size * 0.072);
    ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-2.1, -2.1);
    pts.forEach(function (line) {
      if (!line.length) return;
      ctx.beginPath();
      line.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      if (line.length === 1) { ctx.beginPath(); ctx.arc(line[0][0], line[0][1], ctx.lineWidth / 2 / s, 0, 2 * Math.PI); ctx.fill(); }
      else ctx.stroke();
    });
    ctx.restore();
  }
  function drawRawInk(raw) {
    var data = raw.data, st = data && data.strokes;
    if (!st || !st.length || !data || !data.cell) return;
    var ctx = state.ctx, dx = data.x, dy = data.y, scale = data.size / data.cell;
    ctx.save(); ctx.strokeStyle = data.color || state.color; ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    st.forEach(function (line) {
      if (!line.length) return;
      ctx.beginPath(); line.forEach(function (pt, i) { i ? ctx.lineTo(dx + pt[0] * scale, dy + pt[1] * scale) : ctx.moveTo(dx + pt[0] * scale, dy + pt[1] * scale); });
      ctx.stroke();
    });
    ctx.restore();
  }

  function applyIndex(doc, key, text) {
    var at = state.strokes.indexOf(doc);
    if (at < 0) return;
    var idx = state.strokes[at + 1];
    if (!isIndexKey(idx, key)) {
      idx = { type: 'inkhand-index', key: key, cols: {} };
      state.strokes.splice(at + 1, 0, idx);
    }
    idx.cols = text;
  }


  function redrawWriting() {
    var ctx = state.ctx, d = reader.target;
    if (!ctx) return;
    redraw();
    if (!d || !reader.record || reader.job <= 0 || reader.strokes.length === 0) return;
    // A normal writing frame: pen-position points use screen pixels directly, so what
    // appears beneath the finger is the exact ink sent to recognition on lift.
    var dx = d.x, dy = d.y, s = d.size / d.cell;
    ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.92;
    ctx.strokeStyle = '#007aff'; ctx.lineWidth = 2.0; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    reader.strokes.forEach(function (st) {
      ctx.beginPath();
      st.forEach(function (p, i) {
        if (i) ctx.lineTo(dx + p[0] * s, dy + p[1] * s); else ctx.moveTo(dx + p[0] * s, dy + p[1] * s);
      });
      if (st.length === 1) { ctx.arc(dx + st[0][0] * s, dy + st[0][1] * s, 1.4, 0, Math.PI * 2); ctx.fillStyle = '#007aff'; ctx.fill(); }
      else ctx.stroke();
    });
    ctx.restore();
  }
  function finishWriting(save) {
    if (save && reader.target) {
      saveReading({ state: reader.job > 0 ? { ref: reader.ref, target: reader.target, strokes: reader.strokes, at: reader.at } : {} });
    }
  }
  function setReader(force) {
    applyReaderUI();
    if (force || (state.tool === 'text' && state.handwriting)) redraw();
  }
  function applyReaderUI() {
    var wr = false;
    var fp = document.getElementById('ikFontPanel'); if (fp) fp.hidden = state.tool !== 'text' || state.handwriting;
    var bar = document.getElementById('inkBar');
    if (bar) {
      var beautify=bar.querySelector('.ik-beauty-controls');
      if (beautify) beautify.hidden=state.tool!=='text';
      var btn = bar.querySelector('[data-ik-hand]');
      if (btn) {
        btn.hidden = state.tool !== 'text';
        btn.setAttribute('aria-pressed', String(wr)); btn.classList.toggle('on', wr);
        btn.textContent = wr ? '美化' : '键盘';
      }
    }
    var cv = state.canvas;
    if (cv) cv.style.cursor = state.tool === 'eraser' ? 'cell' : wr ? 'crosshair' : 'text';
  }
  function createWriting(x, y) {
    if (state.beauty.font==='cedarville-cursive' || state.beauty.font==='reenie-beanie') {
      if (!CETInkBeauty.isReady(state.beauty.font)) throw Error('英文墨迹没有加载');
      var t={type:'text',id:newTextId(),x:x+2,y:y+2,text:state.beauty.font==='cedarville-cursive'?'CEDAR ENGLISH':'REENIE ENGLISH',color:state.color,font:'user',brush:state.beauty.brush,size:fontSizePx(),bold:false,italic:false,underline:false,alpha:1,w:0,comp:'source-over',pts:[]};
      state.strokes.push(t);return;
    }
    if (x > 32) x -= 32;
    if (y > 32) y -= 32;
    var originX = Math.max(0, x), originY = Math.max(0, y), cell = 5;
    var d = { id: 'glyph-' + Date.now().toString(36) + (++textSeq).toString(36), key: 'glyph-' + Date.now().toString(36),
      x: originX, y: originY, size: 64, cell: cell, cols: { x: 0, y: 0 } };
    var t = { type: 'text', id: newTextId(), x: originX, y: originY, text: '', color: state.color, font: state.textFont,
      size: fontSizePx(), bold: state.bold, italic: state.italic, underline: state.underline,
      alpha: 1, w: 0, comp: 'source-over', pts: [] };
    var raw = { type: 'inkhand', recognition: 'pending', id: d.id, key: d.id,
      data: { id: d.id, x: originX, y: originY, size: 64, cell: cell, cols: {}, first: [(x - originX) * cell / 64, (y - originY) * cell / 64], strokes: [] } };
    // Stroke storage and text layout stay separate. The raw trace is metadata for the
    // converted character, never a printable placeholder or a second editor.
    t.font = state.textFont === 'user' ? (readingFonts[reader.ref] ? readingFonts[reader.ref].family : state.textFont) : state.textFont;
    state.strokes.push(raw, t);
    reader.targetPtr = raw; reader.ptr = raw; reader.target = d; reader.record = raw;
    reader.key = d.id; reader.ref = state.textFont; reader.strokes = []; reader.at = 0; reader.error = '';
    redrawWriting(); refreshWriting();
    return d;
  }
  function refreshWriting() {
    var box = document.getElementById('ikWritingStatus');
    if (box) {
      box.textContent = reader.error ? '暂未识别，可点撤销' : reader.job > 0 ? '识别中…' : '笔尖落纸即写';
      box.classList.toggle('ik-err', !!reader.error);
    }
  }
  function startReader(ev) {
    if (reader.job > 0) return false;
    var rect = state.canvas.getBoundingClientRect();
    var mx = ev.clientX - rect.left, my = ev.clientY - rect.top;
    if (mx < 0 || my < 0 || mx > window.innerWidth || my > window.innerHeight) return false;
    if (reader.pending) {
      var saved = reader.pending;
      reader.pending = null;
      var t0 = state.strokes[state.strokes.findIndex(function (s) { return s.type === 'text'; })];
      if (!t0 || t0.text || !reader.ref || !Array.isArray(reader.strokes)) return false;
      var restored = reader.strokes;
      createWriting(saved.x + (saved.x > 32 ? 32 : 0), saved.y + (saved.y > 32 ? 32 : 0));
      reader.strokes = restored; reader.job = Math.max(1, restored.length);
      reader.record.data.font = reader.ref;
      reader.record.data.restored = restored;
    }
    // Only an unfinished trace can receive more strokes. Completed rows are committed to
    // the page; the next stroke begins a new character, without moving focus to an editor.
    var pending = reader.job > 0 && reader.record && reader.record.recognition === 'pending' && state.strokes.indexOf(reader.record) >= 0;
    if (!pending) createWriting(mx, my);
    var d = reader.target;
    var c = { stroke: [], start: [(mx - d.x) * d.cell / d.size, (my - d.y) * d.cell / d.size] };
    reader.job++; reader.strokes.push(c.stroke); reader.down = true; reader.pointer = ev.pointerId; reader.at = Date.now();
    reader.start = c.start; reader.startedAt = Date.now(); reader.dist = 0;
    // An actual pointer lift commits the trace. A recognition timer is only a safety net;
    // it never splits a character into separate strokes while the pen or finger is down.
    if (reader.timer) clearTimeout(reader.timer);
    reader.timer = setTimeout(function () {
      reader.timer = null;
      if (reader.down || reader.job === 0) return;
      var r = reader, strokes = r.strokes.map(function (line) { return line.slice(); });
      if (!r.record || state.strokes.indexOf(r.record) < 0) return;
      if (r.record.recognition === 'pending') r.record.data.strokes = strokes;
      commitReading(strokes);
    }, 850);
    redrawWriting(); refreshWriting(); return true;
  }
  function moveReader(ev) {
    if (!reader.down || ev.pointerId !== reader.pointer) return;
    var d = reader.target, rect = state.canvas.getBoundingClientRect();
    var pt = [
      Math.max(0, Math.min(d.cell - 1, (ev.clientX - rect.left - d.x) * d.cell / d.size)),
      Math.max(0, Math.min(d.cell - 1, (ev.clientY - rect.top - d.y) * d.cell / d.size))], line = reader.strokes[reader.strokes.length - 1];
    var last = line[line.length - 1] || reader.start;
    if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 0.055) return;
    reader.dist = (reader.dist || 0) + Math.hypot(pt[0] - last[0], pt[1] - last[1]); line.push(pt);
    if (reader.record) reader.record.data.strokes = reader.strokes.map(function (st) { return st.slice(); });
    reader.at = Date.now(); redrawWriting();
  }
  function cancelReader() {
    reader.down = false; reader.pointer = null;
    if (reader.strokes.length) reader.at = Date.now();
    redrawWriting();
  }
  function commitReader() {
    if (!reader.down) return;
    reader.down = false; reader.pointer = null; reader.at = Date.now();
    var line = reader.strokes[reader.strokes.length - 1] || [];
    if (reader.dist < 0.42) {
      if (line.length === 0 && reader.startedAt && reader.startedAt < reader.at - 60) { reader.strokes.pop(); reader.job--; }
      finishWriting(true); redrawWriting(); return;
    }
    reader.receiving = false;
    var rawStrokes = reader.strokes.map(function (line) { return line.slice(); });
    if (reader.timer) { clearTimeout(reader.timer); reader.timer = null; }
    commitReading(rawStrokes);
    reader.record.data.strokes = rawStrokes.map(function (line) { return line.slice(); });
    redrawWriting();
  }
  var recognitionSeq = 0, ctxForMetrics = document.createElement('canvas').getContext('2d');
  function commitReading(strokes) {
    var w = reader;
    if (w.job <= 0 || w.down || !w.record || state.strokes.indexOf(w.record) < 0 || !strokes.length) return;
    var id = ++recognitionSeq, scene = pageKey();
    w.job = -w.job;
    w.pendingStrokes = strokes;
    saveReading({ font:readingFonts, state:{pending:true, ref:w.ref, target:{x:w.target.x,y:w.target.y}, strokes:strokes, at:Date.now()} });
    redraw(); refreshWriting();
    CETInkWriting.recognize(w, strokes, {}).then(function (result) {
      settleReading(id, scene, result);
    }).catch(function () { settleReading(id, scene, { error: 'recognition failed' }); });
  }
  function settleReading(id, scene, result) {
    if (id !== recognitionSeq || scene !== pageKey()) return;
    var w = reader, d = w.target, t = w.ptr && state.strokes[state.strokes.indexOf(w.ptr) + 1];
    var raw = w.record, c = result && result.candidates && result.candidates.length && result.candidates[0],
        ch = c && String(c.character || '').trim().charAt(0);
    if (!raw || !t || state.strokes.indexOf(w.record) < 0) { w.job = 0; refreshWriting(); return; }
    w.job = 0; w.pendingStrokes = null;
    if (ch && raw && t && state.strokes.indexOf(w.ptr) >= 0) {
      raw.recognition = 'converted';
      raw.data.font = state.textFont;
      t.text += ch;
      t.bold = state.bold; t.italic = state.italic; t.underline = state.underline;
      t.color = state.color; t.size = state.fontSize;
      t.font = state.textFont === 'user' ? readingFontFor(w.ref).family : state.textFont;
      raw.data.strokes = JSON.parse(JSON.stringify(w.strokes));
      raw.data.createdAt = Date.now();
      saveReading({ font:readingFonts, state:{ target:{ref:w.ref}, strokes:[], at:0 } });
    } else {
      // Keep the actual ink visible if recognition is uncertain; an empty glyph must not
      // silently swallow what the user wrote.
      raw.recognition = 'ink';
      raw.data.createdAt = Date.now(); saveReading({ state:{} });
    }
    w.key = ''; w.error = !ch; w.strokes = []; w.at = 0; w.dist = 0;
    w.job = 0; w.receiving = false;
    redraw(); saveStrokes(); refreshWriting();
  }


  var onDeviceSeq = 0;




  function selectTextFont(value) {
    if (!value) return;
    var builtin = FONTS.some(function(f) { return f.key===value; });
    var custom = value.indexOf('uf:')===0;
    var english = window.CETInkBeauty && CETInkBeauty.isReady(value);
    if (english && state.editing && state.strokes.some(function(s){return s.type==='text'&&s.id===state.editing;})) { state.fontFamily=value; saveCfg(); applyStyleToEditing(); return; }
    var inkMode=english && state.tool==='text';
    if (!builtin && !custom) {
      if (!readingFonts[value]) { toast('请先导入一个字体作为手写字形'); return; }
      var record = readingFontFor(value);
      state.bold = record.variant.indexOf('b')>=0; state.italic = record.variant.indexOf('i')>=0;
    }
    state.textFont = value; state.fontFamily = builtin || custom || english ? value : 'user'; if (inkMode) { state.beauty.font=value; closeEditor(); saveCfg(); buildBar(); return; } saveCfg();
    var selects = document.querySelectorAll('.ik-text-font');
    Array.prototype.forEach.call(selects, function(s) { s.value = builtin || custom ? value : (value === (reader.ref||'') ? 'user' : ''); });
    if (state.drawing && reader.target) {
      reader.ref = value;
      loadReadingFont(value).then(function() {
        if (reader.ref !== value) return;
        if (state.tool === 'text' && state.handwriting) renderReader();
        redraw(); saveStrokes(); refreshWriting();
      }).catch(function() {
        if (state.tool !== 'text' || !state.handwriting) applyStyleToEditing();
        else toast('当前字体不包含手写所需字形，请重新选择');
        redraw();
      });
    }
    redraw(); saveStrokes();
  }




  function leafText(doc, strokes) {
    var found = null;
    strokes.forEach(function (s, i) {
      if (s.key === doc.key && s.type !== 'text' && strokes[i + 1] && strokes[i + 1].type === 'text') found = strokes[i + 1];
      if (s.type === 'text' && s.text && s.text.indexOf('hg:' + doc.key.slice(3)) >= 0) found = s;
    });
    return found;
  }
  function renderReader() {
    var d = reader.target, ptr = reader.ptr;
    if (!d || !ptr || state.strokes.indexOf(ptr) < 0) return;
    var font = reader.ref || d.ref, t = state.strokes[state.strokes.indexOf(ptr) + 1];
    if (!t || t.type !== 'text') return;
    t.font = font; t.text = ''; t.x = d.x; t.y = d.y; t.size = state.fontSize;
    t.bold = state.bold; t.italic = state.italic; t.underline = state.underline; t.color = state.color;
    if (font.indexOf('hg:') === 0) {
      // Model font: show a typeface proof while the chosen style is still applied to the new stroke.
      var probe = { type: 'text', text: '中' + d.ref, font: font, size: state.fontSize, bold: state.bold, italic: state.italic };
      d.size = Math.ceil(Math.max(glyphWidth(probe, probe.text), state.fontSize * 1.42) + 8); d.cell = 5;
      d.cols = { x: 0, y: 0 }; reader.key = ptr.key = writeKey(d);
      ptr.data = { id: d.id, x: d.x, y: d.y, size: d.size, cell: d.cell, cols: d.cols };
      reader.strokes = []; reader.down = false; reader.pointer = null;
      reader.loading = null;
      var old = state.strokes[state.strokes.indexOf(ptr) + 2];
      if (isIndexKey(old, ptr.key)) state.strokes.splice(state.strokes.indexOf(old), 1);
    } else {
      reader.key = ptr.key = writeKey(d);
      ptr.data = { id: d.id, x: d.x, y: d.y, size: d.size, cell: d.cell, cols: d.cols };
    }
  }



  function escHTML(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function loadCfg() {
    try {
      var c = JSON.parse(localStorage.getItem(K_CFG) || '{}');
      state.tool='pen';
      if(c.beauty&&/^(ballpoint|fountain|pencil)$/.test(c.beauty.brush))state.beauty.brush=c.beauty.brush;
      if(!window.CETInkBeauty||!window.CETInkBeauty.styles[state.beauty.brush])state.beauty.brush='fountain';
      if (c.beauty && typeof c.beauty.brush==='string' && typeof c.beauty.font==='string') state.beauty=c.beauty;
      if (COLORS.includes(c.color))state.color=c.color;
      if (c.size===0||c.size===1||c.size===2)state.size=c.size;
      if (typeof c.handwriting === 'boolean') state.handwriting = c.handwriting;
      if (c.fontFamily) state.fontFamily = c.fontFamily;
      if (isIndexKey({ type: 'inkhand-index', key: c.textFont || '' })) state.textFont = c.textFont;
      else if (state.fontFamily !== 'user' && /^(hg:|uf:)/.test(state.fontFamily)) state.textFont = state.fontFamily;
      if (typeof c.fontSize === 'number') state.fontSize = c.fontSize;
      if (typeof c.bold === 'boolean') state.bold = c.bold;
      if (typeof c.italic === 'boolean') state.italic = c.italic;
      if (typeof c.underline === 'boolean') state.underline = c.underline;
      if (typeof c.barFolded === 'boolean') state.barFolded = c.barFolded;
      if (c.barPos && typeof c.barPos.x === 'number' && typeof c.barPos.y === 'number') state.barPos = {x:c.barPos.x,y:c.barPos.y};
    } catch (e) { }
  }
  function saveCfg() {
    try {
      var saved=JSON.parse(localStorage.getItem(K_CFG)||'{}');
      saved.tool='pen'; // Each session starts with the red pen; preserve the other preferences.
      saved.color=state.color; saved.size=state.size; saved.handwriting=state.handwriting;
      saved.fontFamily=state.fontFamily; saved.textFont=state.textFont; saved.fontSize=state.fontSize;
      saved.bold=state.bold; saved.italic=state.italic; saved.underline=state.underline;
      saved.barFolded=state.barFolded; saved.barPos=state.barPos; saved.beauty=state.beauty;
      localStorage.setItem(K_CFG, JSON.stringify(saved));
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
    if(state.drawing)endStroke();
    saveStrokes();
    if (reader.timer) clearTimeout(reader.timer);
    reader.timer = null;
    recognitionSeq++;
    reader.job = 0; reader.down = false; reader.pointer = null; reader.pending = null;
    reader.record = null; reader.target = null; reader.targetPtr = null; reader.ptr = null;
    currentScene = scene;
    currentDetail = detail;
    state.wipeBackup=null;state.eraseBackup=null;state.drawing=false;state.gestureId=null;
    if (!state.on) { redraw(); return; }

    // 先把画布擦干净，避免旧场景的批注残留
    try {
      if (state.ctx && state.canvas) {
        state.ctx.clearRect(0, 0, state.canvas.width, state.canvas.height);
      }
    } catch (e) { }

    state.strokes = loadStrokes();
    reader.inkAt = 0;
    reader.strokes = []; reader.key = '';
    loadReading();
    state.wipeBackup = null;
    state.eraseBackup = null;
    state.dragText = null;
    state.drawing = false;
    closeEditor();

    resize();      // 尺寸没变的话内部会 return，所以下面再强制重绘一次
    redraw();
  }

  function loadStrokes() {
    try {
      var all = JSON.parse(localStorage.getItem(K_INK) || '{}');
      return Array.isArray(all[pageKey()]) ? all[pageKey()].filter(function (s) {
        return s && (!Array.isArray(s.pts)||s.type==='text'||s.type==='beauty'||s.pts.length>0) && (s.type === 'beauty' && s.brush!=='eraser' && typeof s.brush === 'string' && Array.isArray(s.points) && s.points.length > 0 || s.type === 'inkhand-index' || s.type === 'inkhand' && s.recognition !== 'pending' || s.type === 'text' || s.type === 'track' && typeof s.trackTool === 'string' && s.trackTool!=='eraser' && Array.isArray(s.pts) || typeof s.tool === 'string' && s.tool!=='eraser' && Array.isArray(s.pts));
      }).map(function(s){if(s&&s.type==='track'){delete s.scratch;delete s.painted;}return s;}) : [];
    } catch (e) { return []; }
  }
  function saveStrokes() {
    try {
      var all = JSON.parse(localStorage.getItem(K_INK) || '{}');
      var saved = state.strokes.filter(function (s) { return s && s.tool!=='eraser' && s.trackTool!=='eraser' && (s.type==='text'||s.type==='beauty'||s.type==='inkhand'||s.type==='inkhand-index'||!Array.isArray(s.pts)||s.pts.length>0); });
      if (!state.on&&!state.drawing&&!all[pageKey()]&&window.__cetStoreKey){state.strokes=loadStrokes();if(saved.length===0){localStorage.setItem(K_INK,JSON.stringify(all));return;}}
      if (saved.length) all[pageKey()] = saved; else delete all[pageKey()];
      localStorage.setItem(K_INK, JSON.stringify(all));
    } catch (e) { }
  }
  function readStore() {
    try { var v = JSON.parse(localStorage.getItem(K_READING) || '{}'); return v && typeof v === 'object' ? v : {}; }
    catch (e) { return {}; }
  }
  function saveReading(value) {
    var all = readStore();
    if (value && value.font) all.fonts = value.font;
    all[pageKey()] = value && value.state;
    all.v = 2;
    try { localStorage.setItem(K_READING, JSON.stringify(all)); } catch (e) { }
  }
  function loadReading() {
    var all = readStore(), saved = all[pageKey()];
    if (all.font && typeof all.font === 'object') {
      Object.keys(all.font).forEach(function (k) {
        var v = all.font[k];
        if (v && typeof v.family === 'string' && v.family.indexOf('uf:UserFont_') === 0 && /^(0|b|i|bi)$/.test(v.variant || '')) {
          readingFonts[k] = {
            id: k, family: v.family, variant: v.variant || '0', weight: v.bold ? 700 : 400, style: v.italic ? 'italic' : 'normal',
            owner: v.owner || '', custom: !!v.owner, label: v.label || ''
          };
        }
      });
    }
    if (saved && Array.isArray(saved.strokes) && saved.strokes.length) {
      reader.ref = saved.target.ref || '';
      reader.strokes = saved.strokes || [];
      reader.key = saved.target.key || '';
      reader.pending = saved.pending && saved.target.x != null ? {
        x:Number(saved.target.x) || 0, y:Number(saved.target.y) || 0
      } : null;
    }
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
    // getBoundingClientRect is in the visual viewport; scroll and pinch zoom must
    // both be accounted for, or the ink is displaced from the physical nib.
    var r = state.canvas.getBoundingClientRect(), d = state.dpr || 1;
    var cx = (e.clientX !== undefined) ? e.clientX : (e.touches && e.touches[0].clientX);
    var cy = (e.clientY !== undefined) ? e.clientY : (e.touches && e.touches[0].clientY);
    return [(cx - r.left) * state.canvas.width / (r.width * d), (cy - r.top) * state.canvas.height / (r.height * d)];
  }

  /** 组装 canvas 的 font 字符串 */
  function textFont(t) {
    if (t.font === 'user') return glyphFont(t);
    if (t.font && (t.font.indexOf('hg:') === 0 || window.CETInkBeauty && CETInkBeauty.isReady(t.font))) return t.size + 'px ' + fontCssOf(t.font);
    var css = fontCssOf(t.font);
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
    if (window.CETInkBeauty && CETInkBeauty.isReady(t.font)) maxW = Math.max(maxW, .55 * t.size * Array.from(t.text).length);
    return { w: Math.ceil(maxW) + 4, h: lines.length * textLineHeight(t) + 4 };
  }

  /** 在 canvas 上绘制一个文字块 */
  function drawText(t) {
    var ctx = state.ctx;
    if (!ctx || !t.text) return;
    if (t.font === 'user') { drawGlyphText(t); return; }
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

  function openEnglishEditor(t) {
    closeEditor();state.editing=t.id;
    var layer=document.getElementById('inkLayer'),wrap=document.createElement('div');
    wrap.id='inkTextEditor';wrap.className='ink-text-editor';wrap.style.position='absolute';wrap.style.left=t.x+'px';wrap.style.top=t.y+'px';
    var ta=document.createElement('textarea');ta.className='ink-text-area';ta.value=t.text||'';
    ta.style.font=t.size+'px '+CETInkBeauty.fontCss(t.font||'cedarville-cursive');ta.style.color=t.color;
    wrap.appendChild(ta);layer.appendChild(wrap);
    ta.addEventListener('input',function(){t.text=ta.value;redraw();});
    ta.addEventListener('keydown',function(e){e.stopPropagation();if(e.key==='Escape'||(e.key==='Enter'&&(e.ctrlKey||e.metaKey)))ta.blur();});
    ta.addEventListener('blur',function(){state.editing=null;saveStrokes();closeEditor();redraw();});
    ta.addEventListener('pointerdown',function(e){e.stopPropagation();});
    requestAnimationFrame(function(){ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length);});
  }
  function addEnglishText(x,y) {
    var t=state.strokes.filter(function(s){return s.type==='text'&&s.english;}).pop();
    if(t){t.x=x;t.y=y;redraw();saveStrokes();openEnglishEditor(t);}else{
      t={id:newTextId(),type:'text',english:true,x:x,y:y,text:'English handwriting',font:state.beauty.font,brush:state.beauty.brush,size:fontSizePx(),color:state.color};
      state.strokes.push(t);openEnglishEditor(t);
    }
  }
  function openEditor(t) {
    if (t.font==='user' && (t.text.indexOf('CEDAR ENGLISH')>=0 || t.text.indexOf('REENIE ENGLISH')>=0)) { state.fontFamily=t.font; applyStyleToEditing(); return; }
    if (t.font === 'user') {
      if (!state.onDevice && !(reader.inkAt && Date.now() - reader.inkAt < 2400)) return;
      setReaderMode(false); openEditor(fossilize(t));
    }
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
    if (state.handwriting) { createWriting(x, y); return null; }
    var t = {
      type: 'text',
      id: newTextId(),
      x: x, y: y,
      text: '',
      color: state.color,
      font: state.textFont,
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
    if (state.tool === 'text' && state.handwriting) return;
    t.font = state.textFont;
    t.size = state.fontSize;
    t.bold = state.bold;
    t.italic = state.italic;
    t.underline = state.underline;

    // 同步编辑框样式
    var ta = document.querySelector('#inkTextEditor .ink-text-area'); t.brush=state.beauty.brush;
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
    // <html> is the scrolling container on the practice pages. An absolutely
    // positioned layer at document origin keeps every stroke in document space.
    if(layer.style.position!=='absolute'||Math.abs(layer.getBoundingClientRect().height-document.documentElement.scrollHeight)>2){layer.style.position='absolute';layer.style.top='0px';layer.style.left='0px';layer.style.right='auto';layer.style.bottom='auto';layer.style.height=(document.documentElement.scrollHeight||document.body.scrollHeight)+'px';layer.style.minHeight='0';layer.style.overflow='visible';}
    var cv = layer.querySelector('canvas');
    if (!cv) {
      cv = document.createElement('canvas');
      cv.className = 'ink-canvas';
      layer.appendChild(cv);
    }
    state.canvas = cv;
    cv.style.position='absolute';cv.style.left='0px';cv.style.top='0px';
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

  // Each real lift can recapacitate the next palm contact. Whole-document tiles
  // keep panning cheap and avoid full-document rasterisation on tablet GPUs.
  var inkTracks = new WeakMap(), inkBatch=[];
  function inkDamage(note){
    if(!note||!Array.isArray(note.pts)||!note.pts.length)return null;
    var first=note.pts.findIndex(p=>p[0]>=0),pts=note.pts.slice(Math.max(0,first)),tail=pts.at(-1);
    if(first<0||!isFinite(tail[0])||!isFinite(tail[1])||tail[0]===-2)return pts.slice(-1).length?[[-30,-30,30,30]]:null;
    var w=note.w||3.2,pad=w/2+3;return [[tail[0]-pad,tail[1]-pad,tail[0]+pad*2,tail[1]+pad*2]];
  }
  function paintInk(g,note){
    if(!note||!Array.isArray(note.pts))return;
    var erase=note.trackTool==='eraser'||note.tool==='eraser',raw=note.pts,w=note.w||(erase?24:3.2),p=state.dpr||window.devicePixelRatio||1;
    var from=note.partStart||0,base=from>0?raw[from]:raw[0];
    if(erase||!base||base.length<2||!isFinite(base[0])||!isFinite(base[1])||base[0]<0)return;
    // Each stroke replays its own geometry. Redraw clears the page once;
    // clearing here or reusing a last-stroke bitmap would remove earlier ink.
    g.save();g.setTransform(p,0,0,p,0,0);g.globalAlpha=note.alpha??1;g.strokeStyle=g.fillStyle=note.color||'#1d1d1f';g.lineWidth=w;g.lineCap=g.lineJoin='round';g.beginPath();
    for(var i=from;i<raw.length;i++){
      var t=raw[i];if(!t||t.length<2||!isFinite(t[0])||!isFinite(t[1])||t[0]<0)continue;
      if(i===from||raw[i-1][0]===-2){g.moveTo(t[0],t[1]);if(i===raw.length-1){g.arc(t[0],t[1],w/2,0,Math.PI*2);g.fill();}}
      else {g.lineTo(t[0],t[1]);if(i===raw.length-1)g.stroke();}
    }
    g.restore();
  }
  /** 重放所有笔画（半透明笔分组合成，保证涂多遍不加深） */
  function paintNative(g,note){
    if(!note)return;g.save();
    if(note.type==='track'){g.restore();paintInk(state.ctx,note);return;}
    if(note.type==='beauty'){
      var b=window.CETInkBeauty;if(b&&b.paint)g.save(),b.paint(g,note),g.restore();return;
    }
    if(note.type==='text'){window.CETInkPort.text&&window.CETInkPort.text.paint&&window.CETInkPort.text.paint(g,note);return;}
    if(note.type==='inkhand-index')return;
    if(note.type==='inkhand'&&note.points){g.save();g.strokeStyle=note.color||'#1d1d1f';g.lineWidth=note.w||2;g.lineCap='round';g.lineJoin='round';g.stroke(new Path2D('M'+note.points.join(' L')));g.restore();return;}
    if(note.type!=='track'){g.restore();paintInk(g,note);return;}
    g.restore();
    paintInk(g,note);
  }
  function redraw(){
    var g=state.ctx;if(!g)return;
    g.save();g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';g.clearRect(0,0,state.canvas.width,state.canvas.height);g.restore();
    var dpr=state.dpr||window.devicePixelRatio||1;
    g.save();g.setTransform(dpr,0,0,dpr,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';
    state.strokes.forEach(function(note){paintNative(g,note);});g.restore();
  }

  function pos(e) {
    var r = state.canvas.getBoundingClientRect();
    var cx = (e.clientX !== undefined ? e.clientX : (e.touches && e.touches[0].clientX));
    var cy = (e.clientY !== undefined ? e.clientY : (e.touches && e.touches[0].clientY));
    // 改用文档坐标：记录在画布内的绝对位置，滚动后依然对得上
    return [cx - r.left, cy - r.top];
  }

  function widthOf(tool,size){return ({pen:3.2,marker:18,hiliter:28,eraser:24}[tool]||3.2)*(tool==='pen'?([.68,1,1.4][size]||1):([.8,1,1.2][size]||1));}
  function startStroke(e){
    if(!state.on||state.drawing||state.tool==='exit')return;
    var eraser=state.tool==='eraser',point=canvasPos(e),tool=state.tool;
    if(eraser&&!state.strokes.some(function(s){return s.tool!=='eraser';}))return;
    if(state.wipeBackup)state.wipeBackup=null;
    state.drawing=true;state.gestureId=e.pointerId;state.last=point;state.erasing=eraser;
    state.lastPointer={id:e.pointerId,type:e.pointerType};
    if(eraser){
      state.strokes.push({tool:'eraser',w:widthOf('eraser',1),pts:[[point[0],point[1],e.timeStamp||0]]});
      window.CETInkPort.brushes.start(e,point);
    }else{
      state.eraseBackup=null;
      state.strokes.push({type:'track',trackTool:tool,color:state.color,w:widthOf(tool,state.size),alpha:tool==='marker'?.24:tool==='hiliter'?.32:1,pts:[[point[0],point[1],e.timeStamp||0]]});
    }
    redraw();
  }
  function moveStroke(e){
    if(e.target&&e.target.classList&&e.target.classList.contains('ink-bar'))return;
    if(!state.drawing||(e.pointerId!==state.gestureId&&!(state.erasing&&e.pointerType==='pen'&&state.lastPointer&&state.lastPointer.type==='pen')))return;
    var active=state.strokes[state.strokes.length-1];if(!active)return;
    var p=canvasPos(e),prev;
    if(state.erasing){
      prev=active.pts[active.pts.length-1];
      if(e.pointerType==='pen')state.gestureId=e.pointerId;
      // Only the actual contact advances the eraser. A stationary press has
      // one circular footprint; never extrapolate or halve an end point.
      active.pts.push([p[0],p[1],e.timeStamp||0]);
      window.CETInkPort.brushes.extend(e,active);state.last=p;return;
    }
    if(e.pointerType==='mouse'&&e.buttons===0)return;
    // Do not merge deliberate pen-up pauses into a straight bridge.
    if(e.timeStamp&&active.pts.length&&active.pts[active.pts.length-1][2]&&e.timeStamp-active.pts[active.pts.length-1][2]>110)active.pts.push([-2,-2,e.timeStamp||0],active.pts[active.pts.length-1].slice());
    prev=active.pts[active.pts.length-1];var n=Math.max(1,Math.ceil(Math.hypot(p[0]-prev[0],p[1]-prev[1])/1.5));
    for(var i=1;i<=n;i++)active.pts.push([prev[0]+(p[0]-prev[0])*i/n,prev[1]+(p[1]-prev[1])*i/n,e.timeStamp||0]);
    window.CETInkPort.brushes.extend(e,active);state.last=p;redraw();
  }
  function endStroke(e){
    if(!state.drawing)return;
    var pointer=state.gestureId;if(e&&e.pointerId!==pointer)return;
    if(state.canvas){state.canvas.__inkCapture=null;try{if(state.canvas.hasPointerCapture(pointer))state.canvas.releasePointerCapture(pointer);}catch(ignore){}}
    if(handling){handling=false;state.canvas.style.cursor=state.tool==='move'?'grab':state.tool==='eraser'?'cell':'crosshair';}
    if(e&&e.type==='pointerup')moveStroke(e);
    var active=state.strokes[state.strokes.length-1];
    if(state.erasing){
      if(window.CETInkPort&&window.CETInkPort.brushes&&window.CETInkPort.brushes.finish)window.CETInkPort.brushes.finish(active);
      // finish owns snapshot lifetime and must see the live state. Remove a
      // scratch eraser on every exit (cancel, lost capture) without touching ink.
      state.strokes=state.strokes.filter(note=>note.tool!=='eraser');
    }else if(active&&active.pts&&active.pts.length<2)state.strokes=state.strokes.filter(note=>note!==active);
    const wasErasing=state.erasing;
    state.erasing=false;state.drawing=false;state.gestureId=null;state.last=null;
    if(state.wipeBackup&&state.strokes.length)state.wipeBackup=null;
    saveStrokes();redraw();
    if(wasErasing){var bar=document.getElementById('inkBar');if(bar&&window.CETInkPort.brushes)window.CETInkPort.brushes.mount(bar);}
  }

  function restoreErase(){
    if(window.CETInkPort&&window.CETInkPort.brushes)window.CETInkPort.brushes.restore();
  }
  function clearMarks(){
    if(!state.on||state.drawing)return;
    window.CETInkPort.brushes.clear();
  }
  function undoMarks(){
    if(!state.on||state.drawing)return;
    window.CETInkPort.brushes.restore();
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

  function buildBar(){
    var box=ensureContainer(),bar=box.bar;if(!bar)return;
    bar.classList.add('polished');bar.removeAttribute('data-studio');bar.setAttribute('data-ik-tool','');
    bar.innerHTML='<div class="ik-head"><span class="ik-grip" title="拖动移动">⠿</span><span class="ik-title">页面批注</span></div><div class="ik-body"><div class="ik-top"><div class="ik-colors">'+COLORS.map(function(c){return '<button type="button" class="ik-color'+(c===state.color?' on':'')+'" data-ik-color="'+c+'" style="--c:'+c+'" aria-label="颜色 '+c+'" aria-pressed="'+(c===state.color)+'"></button>';}).join('')+'</div><div class="ik-sizes">'+[['细',0],['中',1],['粗',2]].map(function(sz){return '<button type="button" class="ik-size'+(state.size===sz[1]?' on':'')+'" data-ik-size="'+sz[1]+'"><i style="width:'+(3+sz[1]*4)+'px;height:'+(3+sz[1]*4)+'px"></i><span>'+sz[0]+'</span></button>';}).join('')+'</div></div><div class="ik-tools"></div><div class="ik-actions"><button type="button" class="ik-tool ik-undo" data-ink-undo disabled>撤销</button><button type="button" class="ik-tool ik-wipe" data-ink-clear disabled>清屏</button><button type="button" class="ik-tool ik-done" data-ink-close>完成</button></div><p class="ik-brush-hint">红笔：用笔或鼠标直接书写。单指滑动翻页，双指缩放；橡皮兼容手指。</p></div>';
    applyBarState(bar);bindBar();
    if(window.CETInkPort&&window.CETInkPort.brushes)window.CETInkPort.brushes.mount(bar);
  }
  function replaceBar(){
    var bar=document.getElementById('inkBar');if(!bar)return;applyBarState(bar);bindBar();
    if(window.CETInkPort&&window.CETInkPort.brushes)window.CETInkPort.brushes.mount(bar);
  }
  function beginCanvasGesture(){var cv=state.canvas;if(cv&&cv.__endPointer)cv.__endPointer();}
  function renderToolButton(){
    var bar=document.getElementById('inkBar');if(!bar||!window.CETInkPort||!window.CETInkPort.brushes)return;
    window.CETInkPort.brushes.mount(bar);
    var clear=bar.querySelector('[data-ink-clear]'),undo=bar.querySelector('[data-ink-undo]');if(clear)clear.disabled=!state.strokes.some(s=>s&&s.tool!=='eraser'&&Array.isArray(s.pts)||s&&s.type==='beauty'||s&&s.type==='text');if(undo)undo.disabled=!state.wipeBackup&&!(state.eraseBackup&&!state.eraseBackup.pending);
    bar.classList.toggle('ik-folded',!!state.barFolded);
    var cv=state.canvas;if(cv){cv.style.cursor=state.tool==='move'?'grab':state.tool==='eraser'?'cell':'crosshair';cv.style.touchAction='manipulation';}
  }
  function bindBarClick(e){
    if(e.__inkForwarded)return;var t=e.target.closest('button');if(!t)return;
    e.preventDefault();e.stopPropagation();if(t.hasAttribute('data-ink-close')){toggle(false);return;}beginCanvasGesture();
    if(t.hasAttribute('data-ik-color')){
      var chosen=t.getAttribute('data-ik-color');if(!COLORS.includes(chosen))return;
      state.color=chosen;if(state.tool==='eraser'||state.tool==='move')state.tool='pen';
      window.CETInkPort.brushes.setTool(state.tool);
      saveCfg();redraw();renderToolButton();return;
    }
    if(t.hasAttribute('data-ik-size')){
      var size=Number(t.getAttribute('data-ik-size'));if(size!==0&&size!==1&&size!==2)return;
      state.size=size;if(state.tool==='eraser'||state.tool==='move')state.tool='pen';
      window.CETInkPort.brushes.setTool(state.tool);
      saveCfg();renderToolButton();return;
    }
    if(t.hasAttribute('data-brush')){
      var mode=t.getAttribute('data-brush');if(!['pen','marker','hiliter','eraser','move'].includes(mode))return;
      if(state.drawing)return;
      if(state.tool!=='eraser')state.eraseBackup=null;
      state.tool=mode;state.erasing=false;state.gestureId=null;state.last=null;state.toolbarFolded=false;
      window.CETInkPort.brushes.setTool(mode);
      saveCfg();redraw();renderToolButton();return;
    }
    if(t.hasAttribute('data-ink-clear')){clearMarks();renderToolButton();return;}
    if(t.hasAttribute('data-ink-undo')){undoMarks();renderToolButton();return;}
    if(t.hasAttribute('data-clear')){window.CETInkPort.brushes.restore();renderToolButton();}
  }
  function applyBarState(bar){
    bar=bar||document.getElementById('inkBar');if(!bar)return;
    bar.classList.toggle('ik-folded',!!state.barFolded);
    if(state.barPos&&Number.isFinite(state.barPos.x)&&Number.isFinite(state.barPos.y)){
      var left=state.barPos.x,top=state.barPos.y;
      bar.style.left=left+'px';bar.style.top=top+'px';bar.style.right='auto';bar.style.bottom='auto';bar.style.transform='none';
      bar.style.left=Math.max(4,Math.min(innerWidth-bar.offsetWidth-4,left))+'px';
      bar.style.top=Math.max(4,Math.min(innerHeight-bar.offsetHeight-4,top))+'px';
    }else{
      bar.style.left='';bar.style.top='';bar.style.right='';bar.style.bottom='';bar.style.transform='';
    }
  }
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
      bar.__nativeDrag=function(){
        if(!drag)return;
        drag=null;bar.classList.remove('ik-dragging');saveCfg();
      };

      // 双击标题栏 = 复位
      bar.addEventListener('dblclick', function (e) {
        if (e.target.closest && e.target.closest('button[data-ik-act2]')) return;
        if (!e.target.closest('.ik-head') && !e.target.closest('.ik-mini')) return;
        resetBarPos();
        saveCfg();
        toast('工具栏已复位');
      });
    }

    var brushSelect=bar.querySelector('#ikBrushStyle');
    if (brushSelect) brushSelect.addEventListener('change',function () {
      state.beauty.brush=brushSelect.value;saveCfg();
    });
    var inkSelect=bar.querySelector('#ikInkFont');
    if (inkSelect) inkSelect.addEventListener('change',function () {
      state.beauty.font=inkSelect.value;saveCfg();
    });
    // 字体下拉
    Array.prototype.forEach.call(bar.querySelectorAll('.ik-text-font'), function (sel) {
      sel.addEventListener('change', function () { selectTextFont(sel.value); });
    });
    var sSel = bar.querySelector('#ikFontSize');
    if (sSel) {
      sSel.addEventListener('change', function () {
        state.fontSize = Number(sSel.value) || 20;
        saveCfg();
        if (state.tool === 'text' && state.handwriting) selectTextFont(state.textFont); else applyStyleToEditing();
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
        var importing = state.tool === 'text' && state.handwriting;
        CustomFonts.importFile(f).then(function (rec) {
          if (importing) {
            registerReadingFonts(rec, state.bold, state.italic);
            state.textFont = 'UserFont_' + rec.family + '.' + ((state.bold ? 'b' : '0') + (state.italic ? 'i' : '0'));
            state.fontFamily = 'uf:' + rec.family; saveCfg(); buildBar();
            selectTextFont(state.textFont);
          } else {
            state.fontFamily = 'uf:' + rec.family;
            state.textFont = state.fontFamily; saveCfg();
            buildBar();
          }
          toast('已导入：' + rec.name);
        }).catch(function (err) {
          toast('导入失败：' + (err && err.message ? err.message : '未知'));
        });
        fileInput.value = '';
      });
    }

  }

  function bindBar(){
    var bar=document.getElementById('inkBar');if(!bar||bar.__brushBound)return;bar.__brushBound=true;
    bar.addEventListener('click',bindBarClick);
    var drag=null;
    bar.addEventListener('pointerdown',function(e){
      var btn=e.target.closest('button');
      if(btn){var r=btn.getBoundingClientRect();btn.__inkAt={x:r.left,y:r.top,id:e.pointerId};return;}
      if(e.target.closest('.ik-brush-hint'))return;
      e.preventDefault();drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:bar.getBoundingClientRect().left,top:bar.getBoundingClientRect().top};
      try{bar.setPointerCapture(e.pointerId);}catch(ignore){}
    });
    bar.addEventListener('pointermove',function(e){
      if(!drag||drag.id!==e.pointerId||e.buttons===0)return;
      e.preventDefault();var r=bar.getBoundingClientRect();
      state.barPos={x:Math.max(4,Math.min(innerWidth-r.width-4,drag.left+e.clientX-drag.x)),y:Math.max(4,Math.min(innerHeight-r.height-4,drag.top+e.clientY-drag.y))};
      applyBarState(bar);
    });
    function finish(e){
      if(drag){drag=null;saveCfg();}
      bar.querySelectorAll('button').forEach(function(btn){if(btn.__inkAt&&btn.__inkAt.id===e.pointerId)btn.__inkAt=null;});
    }
    bar.addEventListener('pointerup',finish);bar.addEventListener('pointercancel',finish);
    bar.__nativeDrag=function(){if(drag){drag=null;saveCfg();}};
  }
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
    if(force===false&&state.drawing&&state.gestureId!==null)return; // A pointer is still down; finish its stroke before closing.
    var box = ensureContainer();
    var layer = box.layer;
    var bar = box.bar;
    if (!layer || !bar) return;

    var next = (typeof force === 'boolean') ? force : !state.on;
    if(next&&state.on){if(state.drawing&&state.gestureId===null)endStroke();return;}
    if(!next){if(state.drawing&&state.gestureId===null)endStroke();saveStrokes();}
    if(!next){beginCanvasGesture();saveStrokes();}
    state.on = next;

    if (next) {
      layer.hidden = false;
      bar.hidden = false;
      document.body.classList.add('ink-on');
      initCanvas();
      // 首次打开时先确定当前场景，保证读对那一组批注
      if (!currentScene) currentScene = detectScene();
      // The practice app publishes its pane key after load; always reopen the pane actually shown.
      if(location.pathname.indexOf('practice.html')>=0&&document.getElementById('examView'))currentScene=detectScene();
      state.strokes = loadStrokes();
      recognitionSeq++; reader.inkAt = 0; reader.down = false; reader.pointer = null;
      reader.strokes = []; reader.key = ''; reader.target = null; reader.busy = false;
      reader.record = null; reader.pending = null; reader.job = 0;
      loadReading();
      redraw();
      bindCanvasEvents();
      state.canvas.style.cursor='crosshair';state.canvas.style.touchAction='manipulation';state.canvas.style.pointerEvents='';

      resetBarPos();state.tool='pen';state.toolbarFolded=false;state.barFolded=false;state.eraseBackup=null;state.drawing=false;state.erasing=false;
      state.barPos={x:Math.max(8,window.innerWidth-428),y:Math.max(96,window.innerHeight-370)};
      bar.hidden=false;bar.classList.remove('polished','ik-folded');
      replaceBar();bar.classList.add('polished');
      applyBarState(bar);
      toast('批注：手写笔书写，单指滑动翻页');
    } else {
      beginCanvasGesture();
      saveStrokes();
      layer.hidden = true;
      bar.hidden = true;
      document.body.classList.remove('ink-on');
      state.drawing=false;state.gestureId=null;state.last=null;state.dragText=null;
      if(state.canvas){try{state.canvas.releasePointerCapture(reader.pointer);}catch(ignored){}}
      recognitionSeq++;
      if (reader.timer) clearTimeout(reader.timer);
      reader.timer = null; reader.job = 0; reader.down = false; reader.pointer = null;
    }

    // 同步顶栏按钮状态
    var btn = document.querySelector('[data-act="ink"]');
    if (btn) {
      btn.classList.toggle('on', next);
      btn.setAttribute('aria-pressed', String(next));
    }
    var button=document.getElementById('cetInkFab');
    if(button){button.classList.toggle('on',next);button.setAttribute('aria-pressed',String(next));}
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
    if (target.closest && target.closest('#inkBar')) { target.click(); return; }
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
      if(target.closest('#inkBar')){srcEvent.__inkDirect=true;window.__inkPointer=srcEvent.pointerId;target.click();return;}
      target.dispatchEvent(new PointerEvent('pointerdown', Object.assign({}, common, { pointerId: 1, isPrimary: true })));
      target.dispatchEvent(new MouseEvent('mousedown', common));
      target.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, common, { pointerId: 1, isPrimary: true })));
      target.dispatchEvent(new MouseEvent('mouseup', common));
      common.__inkForwarded=true;
      target.dispatchEvent(new MouseEvent('click', common));
    } catch (e) {
      // 老浏览器退回到 el.click()
      try { target.click(); } catch (e2) { }
    }
  }

  var pan=null,handling=false;
  function bindCanvasEvents(){
    var cv=state.canvas;if(!cv||cv.__bound)return;cv.__bound=true;pan=null;handling=false;
    function releasePan(){
      if(!pan)return;
      try { cv.releasePointerCapture(pan.id); } catch(ignore){}
      cv.style.cursor='grab';pan=null;handling=false;
    }
    // Capture inside the pointerdown handler so movement which stays over a
    // moving child, iframe or page edge still belongs to the active stroke.
    function startPen(e){
      var cv=state.canvas,was=pan;
      if(pan)releasePan();
      if(e.pointerType==='touch'&&state.tool==='move')return;
      if(e.pointerType==='mouse'&&e.button!==0)return;
      if(state.tool==='move'&&e.pointerType!=='touch'){
        pan={id:e.pointerId,x:e.clientX,y:e.clientY,left:scrollX,top:scrollY,type:e.pointerType};
        cv.style.cursor='grabbing';try{cv.setPointerCapture(e.pointerId);}catch(ignore){}
        handling=true;return;
      }
      if(state.drawing){beginCanvasGesture();}
      handling=true;
      try{cv.setPointerCapture(e.pointerId);}catch(ignore){}
      cv.__inkCapture=e.pointerId;
      e.preventDefault();startStroke(e);
    }
    cv.__startPen=startPen;
    var touchTap={};
    function passTapToWord(e){
      if(e.pointerType!=='touch'||state.tool!=='pen'||!state.on)return;
      var cv=state.canvas,layer=document.getElementById('inkLayer');
      var old=cv.style.pointerEvents,oldLayer=layer?layer.style.pointerEvents:null;
      cv.style.pointerEvents='none';
      if(layer)layer.style.pointerEvents='none';
      var target=document.elementFromPoint(e.clientX,e.clientY);
      cv.style.pointerEvents=old;
      if(layer)layer.style.pointerEvents=oldLayer;
      var word=target&&target.closest&&target.closest('.w[data-word]');
      if(word)word.dispatchEvent(new CustomEvent('ink-word-touch',{bubbles:false,cancelable:true}));
      else if(target&&target.closest&&target.closest('button,a,[data-act]'))target.closest('button,a,[data-act]').click();
    }
    cv.addEventListener('pointerdown',function(e){
      if(!state.on)return;
      if(e.isTrusted&&e.pointerType==='touch'&&e.isPrimary&&state.tool==='pen')touchTap[e.pointerId]={x:e.clientX,y:e.clientY};
      else delete touchTap[e.pointerId];
      startPen(e);
    });
    cv.__endPointer=function(){releasePan();if(state.drawing)endStroke();};
    window.addEventListener('resize',function(){if(state.on)resize();});
    var overlay=document.getElementById('inkLayer');
    if(overlay&&!overlay.__cec){
      overlay.__cec=true;
      overlay.addEventListener('pointermove',function(e){
        if(!state.on)return;
        if(pan&&e.pointerId===pan.id){if(e.cancelable)e.preventDefault();scrollTo(pan.left+pan.x-e.clientX,pan.top+pan.y-e.clientY);return;}
        if(!state.drawing||e.pointerId!==state.gestureId)return;
        if(e.pointerType==='touch'&&state.tool==='move')return;
        if(e.pointerType==='mouse'&&e.buttons===0)return;
        if(e.cancelable)e.preventDefault();moveStroke(e);
      },{passive:false});
      var end=function(e){
        if(!state.on)return;
        if(pan&&e.pointerId===pan.id){releasePan();}
        var origin=touchTap[e.pointerId];
        if(origin&&e.type==='pointerup'){
          delete touchTap[e.pointerId];
          if(Math.hypot(origin.x-e.clientX,origin.y-e.clientY)<8&&state.drawing){
            var hit=state.strokes[state.strokes.length-1];
            if(hit&&hit.type==='track'&&hit.pts.length<=2){
              state.strokes.pop();state.drawing=false;state.gestureId=null;state.erasing=false;state.last=null;
              if(state.canvas){try{state.canvas.releasePointerCapture(e.pointerId);}catch(ignore){}}
              redraw();passTapToWord(e);return;
            }
          }
        }
        if(state.drawing&&state.gestureId===e.pointerId){if(e.cancelable)e.preventDefault();endStroke(e);}
      };
      overlay.addEventListener('pointerup',end,true);
      overlay.addEventListener('pointercancel',end,true);
      overlay.addEventListener('lostpointercapture',function(e){if(pan&&e.pointerId===pan.id)releasePan();});
      overlay.addEventListener('pointerdown',function(e){
        if(e.target!==state.canvas)return;
        if(!state.on)return;
        // Let the pointer bubble to the canvas handler so the same event is
        // captured on the canvas path and never processed twice.
        if(e.target===state.canvas)return;
      },true);
      // When an Android WebView withdraws a pointer via motion history instead of
      // pointermove, absorb all co-located events without dropping the pen's tail.
      var absorb=function(e){if(!state.on||e.pointerType==='touch'&&state.tool!=='eraser')return;if(e.pointerType==='mouse')return;e.preventDefault();};
      ['touchstart','touchmove','touchend','touchcancel'].forEach(function(n){overlay.addEventListener(n,absorb,{capture:true,passive:false});});
    }
  }
  function bindFab(){
    var fab=document.getElementById('cetInkFab');if(!fab||fab.__cetBrush)return;
    fab.__cetBrush=true;
    if(fab.classList.contains('study-ink-button')){
      // This entry used to live inside the footer. Keep it reachable while the page is scrolled.
      fab.classList.remove('study-ink-button','btn','ghost','sm');
      fab.classList.add('cet-ink-fab');fab.removeAttribute('hidden');
      fab.textContent='✎';fab.setAttribute('aria-label','批注模式');fab.title='批注模式';
    }
    fab.addEventListener('click',function(){toggle();});
  }

  function renderToolButtons(){var bar=document.getElementById('inkBar');if(bar&&window.CETInkPort.brushes&&window.CETInkPort.brushes.mount)window.CETInkPort.brushes.mount(bar);}
  window.CETInkPort={state:state,COLORS:COLORS,document:document,saveStrokes:saveStrokes,redraw:redraw,canvasPos:canvasPos,restoreErase:restoreErase,paintNative:paintNative};
  window.CETInk={toggle:toggle,isOn:function(){return state.on;},setScene:switchScene,clear:function(){if(state.on)window.CETInkPort.brushes.clear();},restoreClear:function(){if(state.on)window.CETInkPort.brushes.restore();}};
  window.CETCustomFonts=CustomFonts;
  window.__cetStoreKey=pageKey;
  function toast(msg){var t=document.getElementById("toast");if(!t){t=document.createElement("div");t.id="toast";t.className="toast";document.body.appendChild(t);}t.textContent=msg;t.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(function(){t.hidden=true;},1400);}
  loadCfg();buildBar();bindFab();
})();
