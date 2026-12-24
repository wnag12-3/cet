/* 字形成字：保留输入者字形，按字记录来源；导出只使用真正可得的字形。 */
(function(){
 'use strict';
 var source=document.currentScript?new URL('ink-beautify/fonts/',document.currentScript.src):null;
 if(!window.opentype||!source)return;
 var defs=[
  ['main','原美人字','MeiRenDeZi-2.ttf'],
  ['supplement','补字一（试用）','workbench-safe.otf'],
  ['draft','补字二（试排）','draft-refined.otf']
 ];
 var fonts={},states={};
 var ready=Promise.all(defs.map(function(d){
  return fetch(new URL(d[2],source)).then(function(r){if(!r.ok)throw Error('字体来源不可用');return r.arrayBuffer();}).then(function(buf){fonts[d[0]]=opentype.parse(buf);states[d[0]]='ready';}).catch(function(e){states[d[0]]='unavailable';console.warn('字体载入失败',d[2],e.message);});
 }));
 function list(){return defs.map(function(d){return {key:d[0],name:d[1],ready:!!fonts[d[0]]};});}
 function outline(font,c,h){if(!font)return null;var index=font.charToGlyphIndex(c);if(!index)return null;var glyph=font.charToGlyph(c),path=glyph.getPath(0,0,h||20).toPathData(2);return path&&path.length>15&&/[QCL]/.test(path)?path:null;}
 function options(){return ['kai','hei','yahei','song','main','supplement','draft']; }
 function prepare(text,style,size){
  var h=+size||22,main=fonts[style]||fonts.main;if(!main)return null;
  var out={text:String(text||''),size:h,style:fonts[style]?style:'main',advances:[],glyphs:[]};if(!fonts[style])out.style='main';
  for(var c of Array.from(out.text)){
   var found=out.text.length===1?[out.style,'supplement','draft','main']:['main'];
   var from=null,path=null;for(var k of found){path=outline(fonts[k],c,h);if(path){from=k;break;}}
   var font=fonts[from],measure=font||main,g=measure.charToGlyph(c),advance=g.advanceWidth/measure.unitsPerEm*h;
   if(!font)advance=c.codePointAt(0)>127?h:Math.max(advance,h/2);
   out.advances.push(advance);out.glyphs.push({char:c,source:font?from:null,path:path,width:advance});
  }return out;
 }
 function serializePaths(m){return m.glyphs.map(function(s){return s.path;}).filter(function(p){return !!p;});}
 function drawText(g,m){
  if(!m||!m.glyphs||!m.glyphs.length)return false;var x=0,y=m.size*1.24,before=g.getImageData(0,0,g.canvas.width,g.canvas.height).data;
  for(var i=0;i<m.glyphs.length;i++){
   var s=m.glyphs[i],b=m.advances[i];if(s.char==='\n'){g.fillRect(x,y-m.size*.3,Math.max(1,m.size*.09),Math.max(1,m.size*.09));x+=b;continue;}
   if(s.path){g.save();g.translate(x,y);var painted=g.fillStyle;g.fill(new Path2D(s.path),'nonzero');g.fillStyle=painted;g.restore();}
   else{var painted=g.fillStyle;g.fillText(s.char,x,y-m.size*.27);g.fillStyle=painted;}
   x+=b;
  }
  var after=g.getImageData(0,0,g.canvas.width,g.canvas.height).data,changed=false;for(var i=0;i<before.length;i++){if(before[i]!==after[i]){changed=true;break;}}
  if(!changed){
   g.save();g.setTransform(1,0,0,1,0,0);g.fillStyle=g.fillStyle||'#292621';
   for(var j=0;j<m.glyphs.length;j++){var item=m.glyphs[j],fall=m.advances.slice(0,j).reduce(function(n,v){return n+v;},0);if(item.char!=='\n'){g.font=(m.size*0.6)+'px "KaiTi","Microsoft YaHei",sans-serif';g.fillText('所选字形未能渲染，仅后备样例',24,74+fall*.10);break;}}
   g.restore();return false;
  }
  return true;
 }
 function bounds(m){if(!m)return {width:0,height:0};return {width:m.advances.reduce(function(n,v){return n+v;},0),height:m.size*1.55};}
 window.CETFontDraft={ready:ready,list:list,options:options,prepare:prepare,drawText:drawText,bounds:bounds,state:function(){return Object.assign({},states);},windows:function(text){var text=String(text||""),windows=[],all=Object.keys(fonts).filter(function(k){return fonts[k];});if(text.length!==1)return windows;for(var font of all){var path=outline(fonts[font],text,104);if(path&&path.length<21000)windows.push({char:text,source:font,path:path,advance:fonts[font].charToGlyph(text).advanceWidth/fonts[font].unitsPerEm*104});}return windows;}};
 window.CETInkWriting={
  ready:ready,
  make:function(text,style,missing){
   var m=prepare(text,style,104);if(!m||Array.from(text).length!==1||m.glyphs[0]?.char!==text||!m.glyphs[0]?.path)return null;
   return {glyphs:m.glyphs.map(function(g){return {char:g.char,path:g.path,advance:g.advance,source:g.source};}),advances:m.advances,style:m.style,missing:Number(missing)||0};
  }
 };
 window.dispatchEvent(new CustomEvent('cet-fontdraft-ready'));
})();
