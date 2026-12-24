/* Five drawing tools. Ink is local; translucent marks use source-over, never opaque sheets. */
(function () {
  'use strict';
  const host = window.CETInkPort;
  if (!host) return;
  const {state, COLORS, document, saveStrokes, redraw} = host;
  const defs = {
    marker: {name:'马克笔', icon:'<path d="M12 7l-7 7v4h4l7-7z"/><path d="M9 10l5 5M14 8l3-3 3 3-3 3z"/>'},
    hiliter: {name:'荧光笔', icon:'<path d="M6 15l8-9 4 3-8 10H6z"/><path d="M4 21h16"/>'},
    eraser: {name:'橡皮', icon:'<path d="M4 15l10-11 6 6-9 10H8z"/><path d="M10 8l6 6M8 20h12"/>'},
    exit: {name:'退出', icon:'<path d="M6 6l12 12M18 6L6 18"/>'}
  };
  function width(tool, size) {
    return {pen:3.2,marker:18,hiliter:28,eraser:24}[tool] * (tool==='pen'?[.68,1,1.4]:[.8,1,1.2])[size];
  }
  function alpha(tool) { return tool==='marker'?.24:tool==='hiliter'?.32:1; }
  function start(e, p) {
    state.drawing=true; state.gestureId=e.pointerId;
    state.strokes.push({tool:state.tool,color:state.color,w:width(state.tool,state.size)+(state.tool==='eraser'?state.size*4:0),alpha:alpha(state.tool),comp:state.tool==='eraser'?'destination-out':'source-over',pts:[[p[0],p[1],e.timeStamp||0]]});
    redraw();
  }
  function extend(e,s) {
    const box=state.canvas.getBoundingClientRect();
    const events=e.nativeEvent&&e.nativeEvent.getCoalescedEvents?e.nativeEvent.getCoalescedEvents():[];
    for(const ev of events.length?events:[e]) {
      const x=ev.clientX-box.left,y=ev.clientY-box.top,prev=s.pts[s.pts.length-1];
      const steps=Math.max(1,Math.ceil(Math.hypot(x-prev[0],y-prev[1])/1.5));
      for(let i=1;i<=steps;i++)s.pts.push([prev[0]+(x-prev[0])*i/steps,prev[1]+(y-prev[1])*i/steps,ev.timeStamp||e.timeStamp||0]);
    }
    if(s.tool==='eraser') {
      const r=s.w/2,pts=s.pts;
      state.strokes=state.strokes.filter(old=>{
        const points=old.type==='beauty'?old.points:old.pts;
        if(!points)return true;
        const dx=old.type==='beauty'?9:0;
        for(const a of points)for(const b of pts)if(Math.hypot(a[0]-b[0]+dx,a[1]-b[1]+dx)<r+old.w/2)return false;
        return old.type==='text';
      });
    }
    redraw();
  }
  function finish(s) {
    if(s.pts&&s.pts.length<2)state.strokes.pop();
    state.drawing=false;state.gestureId=null;saveStrokes();redraw();
  }
  function paint(g,s) {
    if(!s.pts||!s.pts.length)return;
    g.save();g.globalCompositeOperation=s.tool==='eraser'?'destination-out':'source-over';g.globalAlpha=s.alpha;g.strokeStyle=s.color;g.fillStyle=s.color;g.lineWidth=s.w;g.lineCap='round';g.lineJoin='round';
    g.beginPath();s.pts.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));
    if(s.pts.length===1){g.arc(s.pts[0][0],s.pts[0][1],s.w/2,0,Math.PI*2);g.fill();}else g.stroke();
    g.restore();
  }
  function icon(key) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true">'+(defs[key]?defs[key].icon:'')+'</svg>';
  }
  function setTool(tool) {
    if(tool==='pen'||tool==='marker'||tool==='hiliter'||tool==='eraser'||tool==='exit')state.tool=tool;
    state.toolbarFolded=false;
  }
  function clear() {
    if(state.drawing||!state.strokes.length)return;
    state.wipeBackup=state.strokes.slice();state.strokes=[];saveStrokes();redraw();
  }
  function restore() {
    if(state.drawing||!state.wipeBackup)return;
    state.strokes=state.wipeBackup;state.wipeBackup=null;saveStrokes();redraw();
  }
  function mount(bar,actions) {
    const tools=bar.querySelector('.ik-tools');if(!tools)return;
    tools.innerHTML='';
    for(const key of ['marker','hiliter','eraser','exit']) {
      const b=document.createElement('button');b.type='button';b.className='ik-tool ik-brush-tool'+(state.tool===key?' on':'');b.dataset.brush=key;b.setAttribute('aria-label',defs[key].name);b.setAttribute('aria-pressed',String(state.tool===key));b.innerHTML=icon(key)+'<span>'+defs[key].name+'</span>';tools.appendChild(b);
    }
    const pen=document.createElement('button');pen.type='button';pen.className='ik-tool ik-red'+(state.tool==='pen'?' on':'');pen.dataset.brush='pen';pen.setAttribute('aria-label','红笔');pen.setAttribute('aria-pressed',String(state.tool==='pen'));pen.innerHTML='<i class="ik-red-dot"></i><span>红笔</span>';tools.appendChild(pen);
    const wipe=document.createElement('button');wipe.type='button';wipe.className='ik-tool ik-clear';wipe.dataset.clear=state.wipeBackup?'': '1';wipe.setAttribute('aria-label',state.wipeBackup?'恢复清屏前笔迹':'清屏');wipe.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M8 7V4h8v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg><span>'+(state.wipeBackup?'恢复':'清屏')+'</span>';tools.appendChild(wipe);
    const info=bar.querySelector('.ik-brush-hint');if(info){info.textContent=state.wipeBackup?'刚清屏，还没有新笔迹。可点“恢复”找回。':{pen:'红笔：直接在页面划注。',marker:'马克笔半透明，叠加不遮住原文。',hiliter:'荧光笔半透明，划过可保留原文。',eraser:'橡皮只擦笔迹，不删除页面文字。'}[state.tool];info.onclick=state.wipeBackup?restore:null;}
    if(actions)actions();
  }
  host.brushes={start,extend,finish,paint,mount,setTool,clear,restore,defs,COLORS};
})();
