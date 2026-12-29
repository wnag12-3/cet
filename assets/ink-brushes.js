/* Page inks. The core owns live pen contacts. Saved strokes are cut by the eraser. */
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
    // Sweep a circular eraser mask; original geometry outside the mask is untouched.
    var contacts=(eraser.pts||[]).filter(function(q){return q&&Number.isFinite(q[0])&&Number.isFinite(q[1])&&q[0]>=0;}).map(function(q){return [q[0],q[1]];});
    var radius=Number(r);if(!contacts.length||!run.length||!Number.isFinite(radius)||radius<=0)return [run];
    var centers=contacts.slice();for(var j=0;j+1<contacts.length;j++){var p=contacts[j],q=contacts[j+1],dx=q[0]-p[0],dy=q[1]-p[1],n=Math.max(1,Math.ceil(Math.hypot(dx,dy)/Math.max(.5,radius*.1)));for(var ik=1;ik<n;ik++)centers.push([p[0]+dx*ik/n,p[1]+dy*ik/n]);}
    function covered(x,y){for(var i=0;i<centers.length;i++){var dx=x-centers[i][0],dy=y-centers[i][1];if(dx*dx+dy*dy<radius*radius)return true;}return false;}
    var result=[],pending=[],radius2=radius*radius;
    function emitRun(){if(pending.length)result.push(pending);pending=[];}
    function addSample(a,b,t){var endpoint=a[0]+(b[0]-a[0])*t,x1=a[1]+(b[1]-a[1])*t;if(!pending.length||Math.hypot(pending[pending.length-1][0]-endpoint,pending[pending.length-1][1]-x1)>1e-7)pending.push([endpoint,x1,a[2]]);}
    for(var i=0;i+1<run.length;i++){
      var a=run[i],b=run[i+1],dx=b[0]-a[0],dy=b[1]-a[1],L=Math.max(1,Math.ceil(Math.hypot(dx,dy)/Math.max(.5,radius*.2)));if(!Number.isFinite(L))continue;
      // Classify each pen edge interval using actual distance to one of the
      // contact masks. Tangent intersections are found analytically only where
      // both endpoint and midpoint disagree; no unrelated sample can be dropped.
      for(var j=0;j<L;j++){var u=j/L,v=(j+1)/L;var p=covered(a[0]+dx*u,a[1]+dy*u),q=covered(a[0]+dx*v,a[1]+dy*v);
        var ts=null;
        if(p!==q||!p&&!q){
          var boundary=null;for(var c=0;c<contacts.length;c++){var x=a[0]-contacts[c][0],y=a[1]-contacts[c][1],D=x*dx+y*dy;var C=x*x+y*y-radius2;var discr=D*D-(dx*dx+dy*dy)*C;if(discr>0){var root=Math.sqrt(discr),den=dx*dx+dy*dy;for(var k=0;k<2;k++){var tt=(k? -D+root:-D-root)/den;if(tt>u&&tt<v)(boundary||(boundary=[])).push(tt);}}}
          if(boundary){boundary.sort(function(a,b){return a-b;});ts=[u].concat(boundary,[v]);}else if(p!==q){var uu=u,vv=v;for(var k=0;k<10;k++){var mid=(uu+vv)/2;if(covered(a[0]+dx*mid,a[1]+dy*mid)===p)uu=mid;else vv=mid;}ts=[u,(uu+vv)/2,v];}
        }
        if(ts){for(var k=0;k+1<ts.length;k++){var m=(ts[k]+ts[k+1])/2;if(covered(a[0]+dx*m,a[1]+dy*m))emitRun();else {addSample(a,b,ts[k]);addSample(a,b,ts[k+1]);}}}
        else if(p)emitRun();else {addSample(a,b,u);addSample(a,b,v);}
      }
    }
    emitRun();
    if(result.length===1&&result[0].length===run.length&&result[0].every(function(p,i){return p[0]===run[i][0]&&p[1]===run[i][1];}))return [run];
    return result.map(function(s){return s.filter(function(p,index){return index===0||index===s.length-1||p[2]!==undefined;});});
  }
  function cut(old,c){
    if(!isInk(old)||!Array.isArray(c.pts))return null;
    const r=((c.w||24)+(old.w||3.2))/2,all=parts(old),kept=[];
    for(const run of all)for(const p of cuts(run,c,r))if(p.length)kept.push(p);
    if(!kept.length)return Object.assign({},old,{pts:[],parts:[]});
    const unchanged=kept.length===all.length&&kept.every((seg,i)=>seg.length===all[i].length&&seg.every((p,j)=>Math.hypot(p[0]-all[i][j][0],p[1]-all[i][j][1])<1e-7));
    if(unchanged)return null;
    return Object.assign({},old,{pts:kept.flatMap((run,i)=>i?[gap,...run]:run),parts:kept.map(run=>run.slice())});
  }
  function applyCut(c){
    // Whole-sample geometry cuts keep the true caps at the cut boundary.
    // A stationary mask can cross a sample that is between two contacts.
    const parts=[];
    for(let i=state.strokes.length-1;i>=0;i--){const old=state.strokes[i];if(old===c||!isInk(old)||!old.pts.length)continue;const reduced=cut(old,c);if(!reduced)continue;if(reduced.pts.length){parts.push({x:reduced,was:old});}else state.strokes.splice(i,1);}
    // Rebuild only changes this mask actually intersected. Original samples
    // in untouched strokes (including separate paragraphs) stay intact.
    const hits=parts.map(p=>({was:p.was,now:p.x}));
    state.strokes=state.strokes.map(note=>{
      const hit=hits.find(h=>h.was===note);return hit?hit.now:note;
    }).filter(Boolean);
  }
  function start(e,p){
    if(!state.drawing||!state.erasing||state.eraseBackup&&state.eraseBackup.pending)return;
    // Snapshot the marks, never the transient eraser stroke itself.
    state.eraseBackup={canvas:state.canvas,strokes:snapshot(state.strokes.filter(s=>s&&s.tool!=='eraser')),pending:true};
  }
  function extend(e,s){
    if(!state.drawing||!state.erasing||!s||s.tool!=='eraser')return;
    const r=Number(s.w)||width('eraser',1),last=s._last||(s._last={x:s.pts[0][0],y:s.pts[0][1]});
    const end=s.pts[s.pts.length-1];if(!end||!Number.isFinite(end[0])||!Number.isFinite(end[1])||end[0]<0)return;
    if(Math.hypot(end[0]-last.x,end[1]-last.y)>.1){last.x=end[0];last.y=end[1];}else if(!s._fresh)s._fresh=true;
    if(!s._fresh)return;
    s._fresh=false;applyCut(s);redraw();
  }
  function finish(s){
    if(!state.drawing||!state.erasing||!s||s.tool!=='eraser')return;
    if(s.pts.some(p=>p[0]>=0&&Math.hypot(p[0]-s.pts[0][0],p[1]-s.pts[0][1])>.1))s._fresh=true;
    if(s._fresh){s._fresh=false;applyCut(s);}
    s._fresh=false;
    delete s._last;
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
