/* Page inks. The core owns active pen strokes; eraser commands operate on saved samples. */
(function () {
  'use strict';
  const host=window.CETInkPort;if(!host)return;
  const {state,COLORS,saveStrokes,redraw,canvasPos}=host;
  const gap=[-2,-2,0];
  const defs={pen:{name:'红笔',icon:'<path d="M4 20l4.5-1L20 7.5 16.5 4 5 15.5zM13 7.5l3.5 3.5"/>'},marker:{name:'马克笔',icon:'<path d="M12 7l-7 7v4h4l7-7zM9 10l5 5M14 8l3-3 3 3-3 3z"/>'},hiliter:{name:'荧光笔',icon:'<path d="M6 15l8-9 4 3-8 10H6zM4 21h16"/>'},eraser:{name:'橡皮',icon:'<path d="M4 15l10-11 6 6-9 10H8zM10 8l6 6M8 20h12"/>'},move:{name:'移动',icon:'<path d="M12 3v18M3 12h18"/>'},clear:{name:'清屏',icon:'<path d="M4 7h16M8 7V4h8v3M6 7l1 13h10l1-13"/>'},undo:{name:'撤销',icon:'<path d="M8 5L4 9l4 4M4 9h9a6 6 0 012 11"/>'}};
  function width(tool,size){return ({pen:3.2,marker:18,hiliter:28,eraser:24}[tool]||3.2)*(tool==='pen'?[.68,1,1.4]:[.8,1,1.2])[size||0];}
  function isInk(s){return !!s&&Array.isArray(s.pts)&&s.tool!=='eraser'&&!s.points;}
  function clone(s){return Object.assign({},s,{pts:s.pts.map(p=>p.slice())});}
  function snapshot(arr){return arr.map(clone);}
  function parts(s){const out=[];let run=[];for(const p of s.pts){if(p[0]===-2&&p[1]===-2){if(run.length)out.push(run);run=[];}else {const last=run[run.length-1];if(!last||last[0]!==p[0]||last[1]!==p[1])run.push(p);}}if(run.length)out.push(run);return out;}
  function cuts(run,eraser,r){
    // Exact capsule clip in logical canvas coordinates. Stroke width is retained
    // on the saved vector so clear, fractional DPR and re-selected tools agree.
    const path=[],raw=eraser.pts;if(!raw||!raw.length)return [run];
    for(let i=0;i<raw.length;i++){const p=raw[i];if(p[0]<0||!Number.isFinite(p[0])||!Number.isFinite(p[1]))continue;if(!path.length||Math.hypot(p[0]-path[path.length-1][0],p[1]-path[path.length-1][1])>1e-8)path.push([p[0],p[1]]);}
    if(!path.length||r<=0)return [run];
    // Clip each pen segment against the actual union of discs swept along the
    // eraser. The two crossing radii bound a hole; kept lengths form pen-up gaps.
    const result=[];
    for(let i=0;i+1<run.length;i++){
      const a=run[i],b=run[i+1],dx=b[0]-a[0],dy=b[1]-a[1],A=dx*dx+dy*dy;let cuts=[];
      if(A<1e-12)continue;
      for(let j=0;j<path.length;j++){
        const wx=a[0]-path[j][0],wy=a[1]-path[j][1],C=wx*wx+wy*wy-r*r,D=wx*dx+wy*dy,disc=D*D-A*C;if(disc>0){const root=Math.sqrt(disc);for(const t of [(-D-root)/A,(-D+root)/A])if(t>0&&t<1)cuts.push(t);}

      }
      if(!cuts.length)continue;
      cuts.sort((a,b)=>a-b);let previous=0,part=[];
      if(cuts[0]>1e-9)cuts.unshift(0);
      if(cuts[cuts.length-1]<1-1e-9)cuts.push(1);
      for(let j=1;j<cuts.length;j++){
        const t=cuts[j];if(t-previous<1e-9)continue;
        const mx=a[0]+dx*(previous+t)/2,my=a[1]+dy*(previous+t)/2;let erased=false;
        for(let k=0;k<path.length;k++)if((mx-path[k][0])**2+(my-path[k][1])**2<r*r){erased=true;break;}
        if(erased){if(part.length){result.push(part);part=[];}}
        else {if(!part.length)part.push([a[0]+dx*previous,a[1]+dy*previous,a[2]]);part.push([a[0]+dx*t,a[1]+dy*t,a[2]]);}
        previous=t;
      }
      if(part.length)result.push(part);
    }
    if(!result.length)return [];
    if(result.length===1&&result[0].length===run.length&&result[0].every((p,i)=>p[0]===run[i][0]&&p[1]===run[i][1]))return [run];
    return result;
  }
  function cut(old,c){
    if(!isInk(old)||!Array.isArray(c.pts))return null;
    const r=((c.w||24)+(old.w||3.2))/2,all=parts(old),kept=[];
    for(const run of all)for(const p of cuts(run,c,r))if(p.length)kept.push(p);
    if(!kept.length)return Object.assign({},old,{pts:[]});
    const unchanged=kept.length===all.length&&kept.every((seg,i)=>seg.length===all[i].length&&seg.every((p,j)=>Math.hypot(p[0]-all[i][j][0],p[1]-all[i][j][1])<1e-7));
    if(unchanged)return null;
    return Object.assign({},old,{pts:kept.flatMap((run,i)=>i?[gap,...run]:run)});
  }
  function start(e,p){
    if(!state.drawing||!state.erasing||state.eraseBackup)return;
    // Snapshot the marks, never the transient eraser stroke itself.
    state.eraseBackup={canvas:state.canvas,strokes:snapshot(state.strokes.filter(s=>s&&s.tool!=='eraser')),pending:true};
  }
  function extend(e,s){
    if(!state.drawing||!state.erasing||!s||s.tool!=='eraser')return;
    for(let i=state.strokes.length-1;i>=0;i--){const old=state.strokes[i];if(old===s||!isInk(old)||!old.pts.length)continue;const reduced=cut(old,s);if(reduced)state.strokes[i]=reduced;}
    redraw();
  }
  function finish(s){
    if(!state.drawing||!state.erasing||!s||s.tool!=='eraser')return;
    state.strokes=state.strokes.filter(n=>n.tool!=='eraser');
    if(state.eraseBackup&&snapshot(state.eraseBackup.strokes).some(n=>n.pts&&n.pts.length||n.type==='text'||n.type==='beauty'||n.points))state.eraseBackup.pending=false;else state.eraseBackup=null;
    saveStrokes();redraw();
  }
  function restoreErase(){
    const er=state.eraseBackup;if(!er||er.pending||er.canvas!==state.canvas)return;
    state.strokes=snapshot(er.strokes);state.eraseBackup=null;saveStrokes();redraw();if(host.onUpdate)host.onUpdate();
  }
  function paint(g,s){
    if(!isInk(s)||!s.pts.length)return;
    g.save();g.globalCompositeOperation='source-over';g.globalAlpha=s.alpha??1;g.strokeStyle=s.color||'#1d1d1f';g.fillStyle=s.color||'#1d1d1f';g.lineWidth=Math.max(1,s.w||3.2);g.lineJoin='round';g.lineCap='round';
    for(const run of parts(s)){
      if(!run.length)continue;
      const p=run[0];if(run.length===1){g.beginPath();g.arc(p[0],p[1],g.lineWidth/2,0,Math.PI*2);g.fill();}
      else {g.beginPath();run.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));g.stroke();}
    }
    g.restore();
  }
  function paintAll(g){for(const s of state.strokes)paint(g,s);}
  function icon(key){return '<svg viewBox="0 0 24 24">'+defs[key].icon+'</svg>';}
  function setTool(tool){if(defs[tool]||tool==='move'){state.tool=tool;state.toolbarFolded=false;}}
  function clear(){if(state.drawing||!state.strokes.length)return;state.eraseBackup=null;state.wipeBackup=snapshot(state.strokes);state.strokes=[];saveStrokes();redraw();}
  function restore(){if(state.drawing)return;if(state.eraseBackup){restoreErase();return;}if(!state.wipeBackup)return;state.strokes=snapshot(state.wipeBackup);state.wipeBackup=null;saveStrokes();redraw();}
  function mount(bar){
    const tools=bar&&bar.querySelector('.ik-tools');if(!tools)return;
    const labels={pen:'红笔：直接在页面划注。',marker:'马克笔：半透明，叠加不遮住原文。',hiliter:'荧光笔：半透明，划过可保留原文。',eraser:'橡皮：只擦笔迹，不删除页面文字。',move:'移动：桌面按住并拖动画布；平板可用单指滑动、双指缩放。'};
    tools.dataset.inkTool=state.tool;
    bar.querySelectorAll('[data-ik-color]').forEach(c=>{const on=c.getAttribute('data-ik-color').toLowerCase()===String(state.color).toLowerCase();c.classList.toggle('on',on);c.setAttribute('aria-pressed',String(on));});
    bar.querySelectorAll('[data-ik-size]').forEach(b=>b.classList.toggle('on',Number(b.getAttribute('data-ik-size'))===Number(state.size)));
    tools.innerHTML='';
    for(const key of ['pen','marker','hiliter','eraser','move']){
      const b=document.createElement('button');b.type='button';b.className='ik-tool ik-brush-tool'+(state.tool===key?' on':'');b.dataset.brush=key;b.setAttribute('aria-label',defs[key].name);b.setAttribute('aria-pressed',String(state.tool===key));b.innerHTML=icon(key)+'<span>'+defs[key].name+'</span>';tools.appendChild(b);
    }
    bar.querySelector('.ik-brush-hint').textContent=labels[state.tool]||labels.pen;
    bar.querySelector('[data-ink-clear]').disabled=!state.strokes.some(s=>isInk(s)||s&&(s.type==='text'||s.type==='beauty'));
    bar.querySelector('[data-ink-undo]').disabled=!state.wipeBackup&&!(state.eraseBackup&&!state.eraseBackup.pending);
  }
  host.brushes={start,extend,finish,paint,paintAll,mount,setTool,clear,restore,defs,COLORS,restoreErase};
})();
