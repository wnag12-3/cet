/* 字形路径预览：本地字件重绘；缺字由 Canvas 后备字体显示并标记，不是手写转换为特定字体。 */
(function () {
 'use strict';
 var root=document.getElementById('pathProof');
 if(!root)return;
 var fonts=['main','supplement','draft'];
 var label={main:'原美人字',supplement:'补字一（候选）',draft:'补字二（试排）'};
 var samples=['明','材','术','权','明材春三','术权明材春三','软件春三'];
 var imgs={};var current=samples[0],currentFont='main';
 function displayName(key){return key==='main'?'CET MeiRen Hand':key==='supplement'?'CET MeiRen Supplement':'CET Mei Ren Draft';}
 function markPaint(){
  var m=CETFontDraft.prepare(current,currentFont,88),c=root.querySelector('canvas');
  var w=c.width,h=c.height;var before=document.createElement('canvas');before.width=w;before.height=h;
  var g=c.getContext('2d'),d=window.devicePixelRatio||1;g.setTransform(d,0,0,d,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';g.fillStyle='#fffdf8';g.fillRect(0,0,w,h);
  var b=before.getContext('2d');b.drawImage(c,0,0);
  g.fillStyle='#292621';g.font='88px "KaiTi", "Microsoft YaHei", sans-serif';g.textBaseline='alphabetic';
  var drawn=CETFontDraft.drawText(g,m);
  var a=g.getImageData(0,0,w,h).data,bp=b.getImageData(0,0,w,h).data,changed=0;
  for(var i=0;i<a.length;i+=4)if(a[i]!==bp[i]||a[i+1]!==bp[i+1]||a[i+2]!==bp[i+2])changed++;
  var vector=drawn?m.glyphs.filter(function(x){return !!x.path;}).map(function(x){return x.char;}).join(''):'';
  var back=drawn?m.glyphs.filter(function(x){return !x.path&&x.char!=='\n';}).map(function(x){return x.char;}).join(''):m.glyphs.map(function(x){return x.char;}).join('');
  root.querySelector('[data-sources]').textContent=drawn?'实际字体轮廓：'+(vector||'无')+'；后备显示：'+(back||'无')+'。':'所选字库未能绘出可显示的字形；请勿使用本次预览作字形证据。';
  root.querySelector('[data-count]').textContent=drawn?(vector.length+' 字使用已有矢量轮廓；'+back.length+' 字为后备显示'):'画布没有获得可见字形';
  root.querySelector('[data-save]').disabled=!drawn||!m.glyphs.length;return {value:m,vector:vector,backup:back,changed:changed};
 }
 async function paint(){
  if(!await ready()){root.querySelector('[data-sources]').textContent='本地字体资源未成功解析，未生成预览。';return;}
  imgs={};var result=markPaint();var canvas=root.querySelector('canvas');
  imgs[currentFont+'|'+current]=canvas.toDataURL('image/png');
  var exported=await fetch(imgs[currentFont+'|'+current]).then(function(r){return r.blob();});
  console.info('type-proof-state',JSON.stringify({picture:currentFont+'|'+current,pixels:result.changed,drawn:result.changed>0,unrendered:result.changed===0,bytes:exported.size,hash:Array.from(new Uint8Array(await exported.arrayBuffer())).reduce(function(h,v){return (Math.imul(h,31)+v)|0;},0),visible:[...canvas.getContext('2d').getImageData(0,0,800,220).data].filter(function(v,i){return i%4===0&&v<200;}).length}));
  root.querySelector('[data-count]').textContent=result.vector.length+' 字使用已有矢量轮廓；其余 '+result.backup.length+' 字为后备显示';
 }
 function bind(){root.innerHTML='<header><h1>原字 · 现有补字 · 后备</h1><p>这页检验已有字件的真实轮廓和缺字回退。所选样例不会上传；这里不会把手写<b>自动变成</b>这些字。</p></header><section class="pf-field"><div class="pf-title"><strong>显示字体</strong><div id="pfFonts" role="group" aria-label="显示字体"></div></div><div class="pf-title"><strong>现成样例</strong><div id="pfSamples" role="group" aria-label="现成样例"></div></div><canvas width="800" height="220" aria-label="字体轮廓预览"></canvas><p data-count class="pf-count" role="status">正在解析字体文件…</p><p data-sources class="pf-sources">按字形逐个确认；不会把后备字形记作原字。</p><div class="pf-actions"><button type="button" data-save>导出当前画布 PNG</button><button type="button" data-reset>清空预览</button></div></section><footer><a href="font-preview.html">返回看字</a> · <a href="../index.html">返回学习页</a> · 本页只用于字形渲染检验</footer>';
  var f=root.querySelector('#pfFonts'),s=root.querySelector('#pfSamples');
  for(var k of fonts){var b=document.createElement('button');b.type='button';b.className='pf-choice';b.textContent=label[k];b.setAttribute('aria-pressed',String(k===currentFont));b.dataset.key=k;b.onclick=function(){var key=this.dataset.key;currentFont=key;for(var z of f.children)z.setAttribute('aria-pressed',String(z.dataset.key===currentFont));paint();};f.appendChild(b);}
  for(var t of samples){var b=document.createElement('button');b.type='button';b.className='pf-sample';b.lang='zh-CN';b.style.fontFamily='"'+displayName(currentFont)+'"';b.textContent=t;b.dataset.sample=t;s.appendChild(b);b.onclick=function(){current=this.dataset.sample;for(var z of s.children)z.setAttribute('aria-pressed',String(z===this));paint();};}
  f.firstChild.setAttribute('aria-pressed','true');s.firstChild.setAttribute('aria-pressed','true');
  root.querySelector('[data-save]').onclick=function(){var src=imgs[currentFont+'|'+current];if(!src)return;var a=document.createElement('a');a.download=currentFont==='main'?'原字明细.png':currentFont==='supplement'?'补字一对照.png':'补字二试排.png';a.href=src;a.click();};root.querySelector('[data-reset]').onclick=function(){imgs={};root.querySelector('canvas').getContext('2d').clearRect(0,0,800,220);root.querySelector('[data-save]').disabled=true;root.querySelector('[data-count]').textContent='画布已清空，可换样例或字体重绘。';root.querySelector('[data-sources]').textContent='没有可导出的字形。';};root.querySelector('#pfFonts').addEventListener('click',function(){for(var z of s.children)z.style.fontFamily='"'+displayName(currentFont)+'"';});
 }
 async function ready(){await CETFontDraft.ready;return CETFontDraft.state().main==='ready';}
 window.CETPathProof={ready:ready,paint:paint,snapshot:function(){return {font:currentFont,sample:current,images:Object.keys(imgs).filter(function(k){return k===currentFont+'|'+current;})};}};bind();paint();window.addEventListener('cet-fontdraft-ready',paint);
})();
