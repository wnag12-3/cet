/* 原 HanScribe 手写板负责采集与候选，本适配层只负责成字、来源标记与保存。 */
import HanScribe from './ink-recognizer/hanscribe-core.js';
const host = document.getElementById('handwriting-slot');
const embedded = new URLSearchParams(location.search).has('embedded');
if(embedded){
  document.getElementById('answer-font').value='main';
  const heading=document.querySelector('header h1'),intro=document.querySelector('header p'),nav=document.querySelector('nav');
  if(heading)heading.textContent='手写成字';
  if(intro)intro.textContent='直接在画布上写，待候选出现后点选。左侧保留原笔迹，右侧是成字。';
  if(nav)nav.hidden=true;
}
if (host) {
  const $ = selector => host.querySelector(selector);
  const buttons = $('#answer-controls');
  const choices = $('#answer-choices');
  const notes = $('#answer-status');
  const sheet = $('#answer-sheet');
  const assetBase = new URL('ink-recognizer/hz.hzmodel', import.meta.url).href;
  const storageKey = 'cet_hand_trial_v1';
  let requestResolve = null;
  let pad = null, latest = [], saved = ['',[]], font = 'kai', word = '', art = null;
  let disposed = false;
  const label = {kai:'字体对照', main:'原美人字', supplement:'补字对照', draft:'试排对照'};
  function say(text,error=false){notes.textContent=text;notes.dataset.error=String(error);}
  function status(){buttons.hidden=!latest.length; }
  function clearAnswers(){choices.replaceChildren();latest=[];status();}
  function remember(text,extra){
    if(embedded){
      if(text)latest=[];
      const shaped=word?CETFontDraft.prepare(word,font,104):null;
      const payload={text,font:word?(shaped?.style||font):font,missing:shaped?shaped.glyphs.filter(g=>!g.source).length:0};
      window.parent.postMessage({source:'cet-handwriting-trial',type:word?'commit':'cancel',payload},location.origin);return;
    }
    try{localStorage.setItem(storageKey,JSON.stringify({version:1,text,ink:saved[1],font,style:extra||{}}));}catch(e){console.warn('此浏览器不允许本机保存试验状态');}
  }
  function exportPNG(){
    if(!word||latest.length){say('先识别并点选正确汉字，再导出图片。',true);return;}
    if(!sheet||!art||!sheet.width){say('本地字体尚未加载，原笔迹保留。',true);return;}
    const labelText=$('#answer-meta').textContent.replace('原美人字（缺字后备）','原美人字');
    $('#answer-meta').textContent=labelText;
    sheet.toBlob(blob=>{if(!blob){say('导出失败，本机仍保留墨迹。',true);return;}const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download='手写成字.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);say('已从成字画布生成 PNG；'+labelText);},'image/png');
  }
  function draw(text,points){
    if(!sheet||!window.CETFontDraft)return false;
    const dpr=Math.min(window.devicePixelRatio||1,2),w=Math.max(300,sheet.clientWidth),h=Math.max(236,sheet.clientHeight);
    sheet.width=Math.round(w*dpr);sheet.height=Math.round(h*dpr);art=sheet.getContext('2d');art.setTransform(dpr,0,0,dpr,0,0);art.textAlign='left';
    art.fillStyle='#fffdf8';art.fillRect(0,0,w,h);art.lineWidth=3.2;art.lineCap='round';art.lineJoin='round';art.strokeStyle='#242328';
    const split=Math.round(w*.38),sz=Math.min(108,h*.49),base=h*.84;
    art.save();art.strokeStyle='#d8cfbe';art.lineWidth=1;art.beginPath();art.moveTo(split,18);art.lineTo(split,h-18);art.stroke();art.restore();
    // 原始墨迹保留左侧，只缩放显示，不改模型的采样；右侧是真实字库，后备字体明确标出。
    let minx=Infinity,miny=Infinity,maxx=-Infinity,maxy=-Infinity;
    for(const stroke of points)for(const [x,y] of stroke){minx=Math.min(minx,x);miny=Math.min(miny,y);maxx=Math.max(maxx,x);maxy=Math.max(maxy,y);}
    if(points.length&&minx<=maxx){const k=Math.min((split-44)/Math.max(1,maxx-minx),(h-42)/Math.max(1,maxy-miny),1.3),cx=(split-(maxx-minx)*k)/2,cy=(h-(maxy-miny)*k)/2;
      art.save();art.beginPath();art.rect(0,0,split-6,h);art.clip();for(const stroke of points){art.beginPath();stroke.forEach(([x,y],i)=>{let px=cx+(x-minx)*k,py=cy+(y-miny)*k;i?art.lineTo(px,py):art.moveTo(px,py);});art.stroke();}art.restore();
    }
    if(!text)return true;
    const model=window.CETFontDraft.prepare(text,font,sz,'#14141a');if(!model){say('本地字形尚未加载，原笔迹仍在。',true);return false;}
    const m=window.CETFontDraft.bounds(model),tx=split+Math.max(16,(w-split-m.width)/2);
    art.save();art.beginPath();art.rect(split+1,0,w-split,h);art.clip();art.translate(tx,base-sz*1.24);art.fillStyle='#14141a';window.CETFontDraft.drawText(art,model);art.restore();
    const missing=model.glyphs.filter(g=>!g.source).length,used=model.glyphs.filter(g=>g.source);
    art.fillStyle='#675f52';art.font='13px "Microsoft YaHei",sans-serif';art.textBaseline='top';art.fillText('原笔迹',16,10);art.fillText('成字 · '+label[model.style],split+16,10);art.textBaseline='alphabetic';
    if(!used.length)art.fillText('（后备字体）',split+200,10);
    $('#answer-meta').textContent='显示：'+label[font]+'。'+used.length+' 字取自有轮廓字库'+(used.length?'（'+[...new Set(used.map(g=>label[g.source]))].join('、')+'）':'')+(missing?'，'+missing+' 字使用后备字体，不能当作原字库已补齐。':'。');
    return true;
  }
  function chosen(char){
    if(!char)return;
    clearAnswers();const points=saved[1];word=char;saved=[char,points];remember(char);
    const ok=draw(char,points);
    if(pad){saved[1]=pad.getStrokes().map(x=>x.map(y=>y.slice()));pad.clear();}
    remember(char);const stillFine=draw(char,saved[1]);say(ok&&stillFine?'已选中 '+char+'，可换字体或导出图片。':'字形暂未画出，原笔迹保留。',!(ok&&stillFine));
  }
  function prefer(char){
    if(!latest.length)return;
    const found=latest.find(x=>x.char===char);if(!found){say('本轮没有识别到这个候选。可以重新写，或保留下面的候选供核对。',true);return;}
    chosen(char);
  }
  function undo(){
    if(!pad||requestResolve)return;clearAnswers();pad.undo();if(embedded)remember('');
    const lines=pad.getStrokes().map(x=>x.map(p=>p.slice()));saved=['',lines];word='';remember('',{draft:true});draw('',lines);say(lines.length?'已撤回最后一笔，原笔迹保留。':'笔迹已撤回，可以重新写。');
  }
  function clearAll(){
    if(requestResolve)return;clearAnswers();if(pad)pad.clear();saved=['',[]];word='';draw('',[]);remember('');say(embedded?'已清空本次候选，未改动已有批注。':'已清空本机画布。');
  }
  function dispose(){clearAnswers();if(pad){try{pad.destroy();}catch(e){}pad=null;}}
  function paintUnsaved(){if(saved[1].length)draw('',saved[1]);}
  window.addEventListener('pagehide',dispose);
  async function start(){
    let recovery=null;if(!embedded)try{recovery=JSON.parse(localStorage.getItem(storageKey)||'null');}catch(e){}
    if(recovery&&recovery.version===1){font=recovery.font||font;word=recovery.text||'';saved=['',recovery.ink||[]];}
    if(!window.CETFontDraft)throw Error('本地字体渲染未加载');
    try{await window.CETFontDraft.ready;}catch(e){}
    $('#answer-status').textContent='加载本地识别模型…';
    pad=await HanScribe.create({element:$('#answer-native-pad'),modelUrl:assetBase,
      strokeColor:'#242328',strokeWidth:3.4,topK:6,debounceMs:900,onRecognize:out=>{
        if(disposed||!pad)return;
        latest=Array.isArray(out)?out.slice(0,6):[];choices.replaceChildren();const lines=pad.getStrokes().map(x=>x.map(p=>p.slice()));saved=['',lines];remember('',{draft:word?false:true});
        for(const c of latest){const b=document.createElement('button');b.type='button';b.textContent=c.char;b.title='选择 '+c.char;b.onclick=()=>chosen(c.char);choices.appendChild(b);}
        status();draw(word,lines);say(latest.length?'候选已出现。点选正确汉字，原笔迹仍保留供撤回。':'这一轮未识别成字，原笔迹保留，可撤回最后一笔。',!latest.length);
      }});
    const c=$('#answer-native-pad canvas');
    if(disposed){pad.destroy();pad=null;return;}
    if(c)c.setAttribute('aria-label','手写画布：直接书写，抬笔后返回候选');
    if(embedded&&!$('#answer-close')){
      if(c)c.addEventListener('pointerdown',()=>{if(!word&&!latest.length){word='';remember('');}});
      document.querySelector('details p').textContent='识别可能出错，请点选正确候选。缺字用后备字体并注明，不视为原字库已有。模型不可用时不会写入批注。';
      const oldClose=$('#answer-close');if(oldClose)oldClose.hidden=true;const exportBar=host.querySelector('.export-actions');if(exportBar)exportBar.querySelector('[data-answer="png"]').hidden=true;host.style.maxHeight='calc(100vh - 24px)';host.style.overflowY='auto';host.style.overflowX='hidden';const back=document.createElement('button');back.type='button';back.id='answer-close';back.textContent='返回批注';back.onclick=()=>window.parent.postMessage({source:'cet-handwriting-trial',type:'close'},location.origin);host.querySelector('.appline').appendChild(back);
    }
    draw(word,saved[1]);if(word)say('已恢复上次成字及原笔迹。可直接改显示字体；继续写会先保留此字供对照，请重新选择后再保存。');
    else say('直接写一个字。可连写多笔；停顿后给出候选，不用输入框。');
  }
  if(!embedded)$('#answer-font').onchange=function(){font=this.value;draw(word,saved[1]);if(word)remember(word);};
  $('[data-answer="undo"]').onclick=undo; $('[data-answer="clear"]').onclick=clearAll; $('[data-answer="png"]').onclick=exportPNG;
  window.CETScribeTrial={choose:prefer,undo,clear:clearAll,export:exportPNG,chars:()=>latest.map(x=>x.char),state:()=>{const shaped=word?CETFontDraft.prepare(word,font,104):null;return {active:!!pad,word,font,ink:saved[1],draft:!CETFontDraft.state().main,missing:shaped?shaped.glyphs.filter(g=>!g.source).length:0,sources:shaped?shaped.glyphs.map(g=>g.source):[]};}};
  if(!embedded)$('#answer-close').onclick=()=>{dispose();host.hidden=true;};
  start().catch(e=>{if(disposed)return;console.warn('手写试验未能启动',e);say('本机试验未能启动：'+e.message+'。未写入正式页批注。',true);buttons.hidden=true;});
}
