/* Local handwriting ink. No recognition, no network; a stroke stays ink.
 * Curve points carry pressure, time and measured speed (not a retained input layer). */
(function (g) {
  'use strict';
  var styles = {
    ballpoint: { name: '自然软笔', ink: .86, min: .38, wet: .9, lean: .10 },
    fountain: { name: '提按毛笔', ink: 1.35, min: .13, wet: 1.65, lean: .20 },
    pencil: { name: '铅笔', ink: .80, min: .48, wet: .85, lean: .04 }
  };
  
  var caps = {
    'cedarville-cursive': 'Cedarville 连笔', 'reenie-beanie': 'Reenie 轻笔'
  };
  var uid = 0;
  function clamp(x,a,b){return Math.max(a,Math.min(b,x));}
  function cap(s, n){n=clamp(n,0,s.length-1);var i=Math.floor(n),f=n-i,t=s[i],u=s[Math.min(i+1,s.length-1)];return [t[0]+(u[0]-t[0])*f,t[1]+(u[1]-t[1])*f,t[2]+(u[2]-t[2])*f, t[3]+(u[3]-t[3])*f];}
  // Centripetal Catmull-Rom resampling smooths mouse jitter while respecting stroke ends.
  function curve(line, k) {
    if (!line.length) return [];
    if (line.length < 2) return [line[0].concat(line[0][2]||1)];
    var out=[], i, j;
    for(i=0;i<line.length-1;i++){
      var a=line[Math.max(0,i-1)],b=line[i],c=line[i+1],d=line[Math.min(line.length-1,i+2)];
      var ad=Math.pow(Math.hypot(b[0]-a[0],b[1]-a[1])||.0001,.5),bd=Math.pow(Math.hypot(c[0]-b[0],c[1]-b[1])||.0001,.5),cd=Math.pow(Math.hypot(d[0]-c[0],d[1]-c[1])||.0001,.5);
      var steps=Math.ceil(Math.max(Math.hypot(c[0]-b[0],c[1]-b[1])/k,2));
      for(j=0;j<steps;j++){
        var t=j/steps,t0=0,t1=t0+ad,t2=t1+bd,t3=t2+cd,pt=[0,0];
        for(var q=0;q<2;q++){
          var A=(t1-t)/(t1-t0),B=(t-t0)/(t1-t0),C=(t2-t)/(t2-t1),D=(t-t1)/(t2-t1),E=(t3-t)/(t3-t2),F=(t-t2)/(t3-t2);
          pt[q]=A*a[q]-B*b[q]+C*b[q]-D*c[q]+E*c[q]-F*d[q];
        }
        var p=clamp(.5*t/(1+.5*t),0,1);
        var pa=cap(b,p), pb=cap(c,p); out.push([pt[0],pt[1],pa[2]*(1-t)+pb[2]*t,pa[3]*(1-t)+pb[3]*t]);
      }
    }
    var e=line[line.length-1];out.push([e[0],e[1],e[2]||1,e[3]||1]);return out;
  }
  function begin(p, pressure, time) {
    return {type:'beauty', brush:'ballpoint', points:[[p[0],p[1],pressure||.5,0]], time:time||Date.now()};
  }
  function add(s, p, pressure, time) {
    if(!s || s.type!=='beauty') return;
    var old=s.points[s.points.length-1], dx=p[0]-old[0], dy=p[1]-old[1],dist=Math.hypot(dx,dy);
    if(dist<.55) return;
    var dt=Math.max(1,time-(s.time||time)), speed=dist/dt;
    // Low-pass velocity: late samples do not turn a long stroke into alternating fat/thin beads.
    var prev=s._v==null?.82:(s._v*.76+speed*.24), v=.62*prev+.38*Math.min(1,(pressure==null?.5:pressure));
    s._v=prev; s.points.push([p[0],p[1],v,clamp((speed-.2)*.95,0,1)]);
    s.time=time;
  }
  function finish(s) {
    if (!s.points.length) return s;
    var a=s.points;
    // The final dot is not printed as a spatter when the pointer merely left the canvas.
    if (a.length>1 && a[a.length-1][3]>.85) { a[a.length-1][2]=a[a.length-2][2]*.93; a[a.length-1][3]*=.5; }
    return s;
  }
  function path(ctx, s, base, live) {
    var mode=styles[s.brush]||styles.ballpoint;
    var line=s.points;
    if(!line.length)return;
    ctx.save();ctx.globalCompositeOperation='source-over';ctx.globalAlpha=mode.ink;ctx.fillStyle=s.color||'#1d1d1f';ctx.strokeStyle=s.color||'#1d1d1f';ctx.lineCap='round';ctx.lineJoin='round';
    if(line.length===1){ctx.beginPath();ctx.arc(line[0][0],line[0][1],Math.max(.9,base*.28),0,Math.PI*2);ctx.fill();ctx.restore();return;}
    for(var i=1;i<line.length;i++){
      var prev=line[i-1], next=line[i], p=next, px=prev[0]-(next[0]-prev[0])*.12, py=prev[1]-(next[1]-prev[1])*.12;
      var t=i/(line.length-1), enter=Math.min(1,i/2), exit=Math.min(1,(line.length-1-i)/1.7);
      var speed=clamp(next[3],0,1),press=clamp(next[2],0,1);
      var r=.50*base*(.46+.54*press)*(1-.24*speed)*(.52+.48*enter)*(.36+.64*exit);
      if(s.brush==='fountain')r*=.48+.62*Math.sin(Math.PI*t);
      var w=Math.max(.55,r*1.35);
      ctx.lineWidth=1+(w-1)*Math.min(1,i/4);
      ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(p[0],p[1]);ctx.stroke();
    }
    ctx.restore();
  }
  var local={ 'cedarville-cursive':'Cedarville Cursive','reenie-beanie':'Reenie Beanie' };
  function fontCss(f) {return '"'+local[f]+'", cursive';}
  var faceUrl={ 'cedarville-cursive':'fonts/cedarville-cursive.woff','reenie-beanie':'fonts/reenie-beanie.woff' };
  var bsrc=document.currentScript && document.currentScript.src;
  Object.keys(faceUrl).forEach(function(f){if(!document.fonts||typeof FontFace!=='function')return;var face=new FontFace(local[f],'url("'+new URL(faceUrl[f],bsrc)+'")',{weight:'400'});face.load().then(function(){document.fonts.add(face);}).catch(function(){});});
  g.CETInkBeauty={styles:styles,caps:caps,begin:begin,add:add,finish:finish,path:path,isReady:function(font){return font==='cedarville-cursive'||font==='reenie-beanie';} };
  g.CETInkBeauty.fontCss=fontCss;
  g.CETInkBeauty.forms=Object.keys(local).map(function(id){return [id];});
})(window);
