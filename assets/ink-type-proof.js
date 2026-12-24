/* 字形对照间：不写批注，不调用识别器，不改变原始字库。 */
(function () {
  'use strict';
  var root = document.getElementById('typeProof');
  if (!root) return;
  var names = ['CET MeiRen Hand', 'CET MeiRen Supplement', 'CET Mei Ren Draft'];
  var files = ['MeiRenDeZi-2.ttf', 'workbench-safe.otf', 'draft-refined.otf'];
  var original = { 明: 1, 杆: 1, 材: 1, 杜: 1, 林: 1, 极: 1, 构: 1 };
  var ext = { 权: 1, 术: 1 }; var review = { 明: 1 };
  var rows = [
    { ch: '术', kind: '试用补字', where: '补字一' },
    { ch: '权', kind: '试用补字', where: '补字一' },
    { ch: '明', kind: '试排稿', where: '补字二' },
    { ch: '材', kind: '补字已含此字', where: '原字优先，保留补字对照' }
  ];
  var rawFonts = [];
  var baseURL = new URL(document.currentScript.src, document.baseURI);
  var local = function (path) { return new URL('ink-beautify/fonts/' + path, baseURL).href; };
  for (var i = 0; i < names.length; i++) {
    var f = new FontFace(names[i], 'url("' + local(files[i]) + '")');
    rawFonts.push(f);
  }
  var loadAll = Promise.all(rawFonts.map(function (f) { return f.load().then(function () { document.fonts.add(f); return true; }, function () { return false; }); }));
  function esc(s) { return String(s).replace(/[&<>"']/g, function (ch) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]; }); }
  function charList(text) {
    var chars = [];
    for (var s of text || '') {
      if (/[\u3400-\u9fff]/.test(s) && chars.indexOf(s) < 0) chars.push(s);
      if (chars.length >= 32) break;
    }
    return chars;
  }
  function heading() { return '<div class="tp-head"><h1>美人字 · 看字</h1><p>查看原字和已做的少量补字。不是全量字库；两个候选组用于对照，不保证字形或字距与原字一致。</p><p><a href="../index.html">返回正式学习页</a> · 这里是独立的字体对照页，不会修改原有批注。</p></div>'; }
  function picker(chars, label) {
    return '<section class="tp-check" aria-label="' + esc(label) + '"><h2>' + esc(label) + '</h2><div class="tp-choices">' +
      chars.map(function (c, i) { return '<button type="button" class="tp-sample" data-proof-char="' + esc(c) + '" aria-pressed="' + i + '"><span>' + esc(c) + '</span><small>' + (original[c] ? '原字库已有' : '缺字 · 已试补') + '</small></button>'; }).join('') + '</div></section>';
  }
  function table(c) {
    return '<table class="tp-compare"><thead><tr><th scope="col">来源</th><th scope="col">显示</th><th scope="col">可以确认什么</th></tr></thead><tbody>' +
      '<tr data-proof-row="original"><th scope="row">原字库</th><td><span lang="zh-CN" style="font-family:\'CET MeiRen Hand\'">' + esc(c) + '</span></td><td>' + (original[c] ? '原字库已有，轮廓来自原件' : '原字库没有这个字；浏览器用后备字体显示，不是原字') + '</td></tr>' +
      '<tr data-proof-row="supplement"><th scope="row">补字一</th><td><span lang="zh-CN" style="font-family:\'CET MeiRen Supplement\'">' + esc(c) + '</span></td><td>补字文件仅含权、术、极、构、材、杜、林、杆；其余示例不用于证明补字覆盖</td></tr>' +
      '<tr data-proof-row="draft"><th scope="row">补字二 · 试排</th><td><span lang="zh-CN" style="font-family:\'CET Mei Ren Draft\'">' + esc(c) + '</span></td><td>独立试排：明、杆、材、杜，仅用于字形对照，不是完稿</td></tr></tbody></table>';
  }
  function download(name,label,href){var a=document.createElement('a');a.href=href;a.download=name;a.textContent=label;return a.outerHTML;}
  function sampleStatus(c) { return original[c] ? '原字库已有' : (ext[c] || review[c]) ? '缺字 · 已有试补' : '不在样例内'; }
  async function ready(){
    var status=await loadAll;
    root.innerHTML=heading()+'<section class="tp-build" aria-label="安装字体"><h2>安装文件</h2><p>下载后在字体预览器中打开，对照正式页面的效果。这是独立的候选字体，不覆盖原字库。</p><div class="tp-downloads">'+
      download('MeiRenDeZi-2.ttf','下载原字库',local(files[0]))+download('workbench-safe.otf','下载补字一',local(files[1]))+download('draft-refined.otf','下载补字二（试排）',local(files[2]))+'</div></section>'+picker(['术','权','明','材'],'选择一个现成样例')+'<div class="tp-picture" aria-live="polite"></div>';
    root.querySelectorAll('[data-proof-char]').forEach(function(btn){btn.onclick=function(){var c=btn.getAttribute('data-proof-char');root.querySelectorAll('[data-proof-char]').forEach(function(other){other.setAttribute('aria-pressed',String(other===btn));});root.querySelector('.tp-picture').innerHTML=table(c);};});
    var first=root.querySelector('[data-proof-char]');first.click();
    var state=window.CETTypeProof.state();
    root.querySelector('.tp-picture').insertAdjacentHTML('afterbegin','<p class="tp-state" role="status">'+(state.loaded===3?'三份字体已载入。当前只显示选定的单个字形，不代表另外的字也已补齐。':state.loaded===0?'当前预览服务器未能载入本地字库；请使用独立字体安装文件查看。':'部分字体未载入；请下载独立文件核对。')+'</p>');
    window.__inkTypeProofReady=true;
  }
  window.CETTypeProof={
    state:function(){return {loaded:rawFonts.filter(function(f){return f.status==='loaded';}).length,names:names.slice()};},
    checkText:function(text){var list=charList(text);return list.map(function(c){return {ch:c,original:!!original[c],supplement:'权术极构件杜林杆'.indexOf(c)>=0,draft:'明杆材杜'.indexOf(c)>=0};});}
  };
  ready();
})();
