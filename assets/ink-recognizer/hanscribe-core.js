/* HanScribe core from @startsi/vue-handwriting 0.1.2 (MIT). Local Worker assets; no network model URL. */
let m = null, y = null, M = null, R = null, D = null, p = 0, S = [], U = false;
function b(A, t) {
  return new Promise((e, n) => {
    if (!m)
      return n(new Error("Worker not initialized"));
    const o = ++p;
    S.push({ id: o, resolve: e, reject: n });
    const r = { type: "recognize", strokes: A, topK: t };
    m.postMessage(r);
  });
}
function L() {
  M && (M.destroy(), M = null), R && (clearTimeout(R), R = null);
}
const v = { async create(A) {
  const { element: t, onRecognize: e, modelUrl: n = d, strokeColor: o = "#000", strokeWidth: r = 3, topK: s = 10, debounceMs: i = 300 } = A;
  if (L(), U = false, !m) {
    const A2 = function() {
      const A3 = new Blob(['!function(){"use strict";const A=[72,90,80,68];function t(t){const n=function(A){if(1146116680!==A.getUint32(0,!0))throw new Error("Invalid .hzmodel file: bad magic");return{version:A.getUint16(4,!0),flags:A.getUint16(6,!0),vocabOffset:A.getUint32(8,!0),vocabLength:A.getUint32(12,!0),weightsOffset:A.getUint32(16,!0),weightsLength:A.getUint32(20,!0),numLayers:A.getUint32(24,!0),hiddenSize:A.getUint32(28,!0),numClasses:A.getUint32(32,!0),numFeatures:A.getUint32(36,!0)}}(new DataView(t)),e=new Uint8Array(t,n.vocabOffset,n.vocabLength);return{header:n,vocab:(new TextDecoder).decode(e).split("\\n"),weights:function(t){const n=new Uint8Array(t.length);for(let e=0;e<t.length;e++)n[e]=t[e]^A[e%A.length];return n}(new Uint8Array(t,n.weightsOffset,n.weightsLength))}}function n(A,t,n){return{runInference(n,e,g){const o=A.getFeaturesPtr();new Float32Array(A.memory.buffer,o,e*t).set(n.subarray(0,e*t));const I=A.infer(e,g),r=[],B=[];for(let t=0;t<I;t++)r.push(A.getResultIndex(t)),B.push(A.getResultScore(t));return{indices:r,scores:B}},getMemoryBuffer:()=>n.buffer.slice(0)}}function e(A,t){return[A[0]+t[0],A[1]+t[1]]}function g(A,t){return[A[0]-t[0],A[1]-t[1]]}function o(A,t){return[A[0]*t,A[1]*t]}function I(A,t){return A[0]*t[0]+A[1]*t[1]}function r(A){return Math.sqrt(A[0]*A[0]+A[1]*A[1])}function B(A){const t=r(A);return 0===t?[0,0]:[A[0]/t,A[1]/t]}function i(A,t){const n=1-t;return[n*n*n*A[0][0]+3*n*n*t*A[1][0]+3*n*t*t*A[2][0]+t*t*t*A[3][0],n*n*n*A[0][1]+3*n*n*t*A[1][1]+3*n*t*t*A[2][1]+t*t*t*A[3][1]]}function s(A,t,n,B){const s=[A[0],[0,0],[0,0],A[A.length-1]],Q=[];for(const A of t)Q.push([o(n,3*(1-A)*(1-A)*A),o(B,3*(1-A)*A*A)]);let E=0,C=0,a=0,c=0,w=0;for(let n=0;n<A.length;n++){E+=I(Q[n][0],Q[n][0]),C+=I(Q[n][0],Q[n][1]),a+=I(Q[n][1],Q[n][1]);const e=g(A[n],i([A[0],A[0],A[A.length-1],A[A.length-1]],t[n]));c+=I(Q[n][0],e),w+=I(Q[n][1],e)}const f=E*a-C*C,u=0===f?0:(c*a-w*C)/f,l=0===f?0:(E*w-C*c)/f,h=r(g(A[0],A[A.length-1])),D=1e-6*h;return u<D||l<D?(s[1]=e(s[0],o(n,h/3)),s[2]=e(s[3],o(B,h/3))):(s[1]=e(s[0],o(n,u)),s[2]=e(s[3],o(B,l))),s}function Q(A,t,n){return n.map((n,e)=>function(A,t,n){const e=g(i(A,n),t),o=function(A,t){const n=1-t;return[3*n*n*(A[1][0]-A[0][0])+6*n*t*(A[2][0]-A[1][0])+3*t*t*(A[3][0]-A[2][0]),3*n*n*(A[1][1]-A[0][1])+6*n*t*(A[2][1]-A[1][1])+3*t*t*(A[3][1]-A[2][1])]}(A,n),r=function(A,t){const n=1-t;return[6*n*(A[2][0]-2*A[1][0]+A[0][0])+6*t*(A[3][0]-2*A[2][0]+A[1][0]),6*n*(A[2][1]-2*A[1][1]+A[0][1])+6*t*(A[3][1]-2*A[2][1]+A[1][1])]}(A,n),B=I(e,o),s=I(o,o)+I(e,r);return 0===s?n:n-B/s}(A,t[e],n))}function E(A,t,n){let e=0,o=Math.floor(A.length/2);for(let I=0;I<A.length;I++){const r=g(i(t,n[I]),A[I]),B=r[0]*r[0]+r[1]*r[1];B>e&&(e=B,o=I)}return[e,o]}function C(A,t,n,I){if(2===A.length){const I=r(g(A[0],A[1]))/3;return[[A[0],e(A[0],o(t,I)),e(A[1],o(n,I)),A[1]]]}let i=function(A){const t=[0];for(let n=1;n<A.length;n++)t.push(t[n-1]+r(g(A[n],A[n-1])));const n=t[t.length-1];if(n>0)for(let A=0;A<t.length;A++)t[A]/=n;return t}(A),a=s(A,i,t,n),[c,w]=E(A,a,i);if(c<I)return[a];if(c<I*I)for(let e=0;e<20;e++){const e=Q(a,A,i);if(a=s(A,e,t,n),[c,w]=E(A,a,e),c<I)return[a];i=e}const f=B(g(A[w-1],A[w+1]));return[...C(A.slice(0,w+1),t,f,I),...C(A.slice(w),o(f,-1),n,I)]}function a(A,t){if(A.length<2)return[];return C(A,B(g(A[1],A[0])),B(g(A[A.length-2],A[A.length-1])),t)}function c(A,t,n,e){let g=0,o=0,I=0,r=0,B=0;for(let i=0;i<A.length;i++){const s=t[i],Q=1-s,E=3*Q*Q*s,C=3*Q*s*s;g+=E*E,o+=E*C,I+=C*C;const a=A[i]-(Q*Q*Q*n+s*s*s*e);r+=E*a,B+=C*a}const i=g*I-o*o;if(Math.abs(i)<1e-12)return[n+(e-n)/3,e-(e-n)/3];return[(r*I-B*o)/i,(g*B-o*r)/i]}function w(A){const t=[0];for(let n=1;n<A.length;n++){const e=A[n][0]-A[n-1][0],g=A[n][1]-A[n-1][1];t.push(t[n-1]+Math.sqrt(e*e+g*g))}const n=t[t.length-1];if(n>0)for(let A=0;A<t.length;A++)t[A]/=n;return t}function f(A,t,n,e){const[g,o,I,r]=A,B=new Float32Array(10),i=r[0]-g[0],s=r[1]-g[1],Q=Math.sqrt(i*i+s*s),E=o[0]-g[0],C=o[1]-g[1],a=I[0]-r[0],c=I[1]-r[1];B[0]=t?1:0,B[1]=i/n,B[2]=s/n;const w=i*C-s*E,f=i*E+s*C;B[3]=Math.atan2(w,f),Q>0&&(B[4]=Math.sqrt(E*E+C*C)/Q);const u=s*a-i*c,l=-(i*a+s*c);if(B[5]=Math.atan2(u,l),Q>0&&(B[6]=Math.sqrt(a*a+c*c)/Q),e)B[7]=e[0],B[8]=e[1],B[9]=e[2];else{const A=Q/n;B[7]=A,B[8]=A/3,B[9]=-A/3}return B}function u(A,t=7,n=.04){const e=function(A,t){let n=1/0,e=1/0,g=-1/0,o=-1/0;for(const t of A)for(const[A,I]of t)A<n&&(n=A),A>g&&(g=A),I<e&&(e=I),I>o&&(o=I);const I=Math.max(g-n,o-e),r=I>0?t/I:1;return A.map(A=>A.map(([A,t,g])=>[(A-n)*r,(t-e)*r,g]))}(A,t),g=[];for(let A=0;A<e.length;A++){const o=e[A],I=o.map(([A,t])=>[A,t]);if(I.length<2)continue;if(A>0){const n=e[A-1],I=[n[n.length-1][0],n[n.length-1][1]],r=[o[0][0],o[0][1]],B=[I[0]+(r[0]-I[0])/3,I[1]+(r[1]-I[1])/3],i=[r[0]-(r[0]-I[0])/3,r[1]-(r[1]-I[1])/3];g.push(f([I,B,i,r],!1,t))}let r;try{r=a(I,n)}catch{r=[[I[0],I[0],I[I.length-1],I[I.length-1]]]}if(0===r.length)continue;const B=o[0][2]>0&&o[o.length-1][2]>0?o.map(A=>A[2]/1e3):null;for(const A of r){let n;if(B){const t=I.indexOf(A[0]),e=I.indexOf(A[3]);if(t>=0&&e>t){const A=I.slice(t,e+1),g=B.slice(t,e+1),o=g[0],r=g[g.length-1];if(A.length>=4){const t=w(A),[e,I]=c(g,t,o,r);n=[r-o,e-o,I-r]}else{const A=r-o;n=[A,A/3,-A/3]}}}g.push(f(A,!0,t,n))}}const o=g.length,I=new Float32Array(10*o);for(let A=0;A<o;A++)I.set(g[A],10*A);return{data:I,numSegments:o}}const l="engine";function h(){return new Promise((A,t)=>{const n=indexedDB.open("hanscribe",1);n.onupgradeneeded=()=>{const A=n.result;A.objectStoreNames.contains(l)||A.createObjectStore(l,{keyPath:"modelUrl"})},n.onsuccess=()=>A(n.result),n.onerror=()=>t(n.error)})}let D=null,d=[];async function y(A){const e=function(A){const t=atob(A),n=new Uint8Array(t.length);for(let A=0;A<t.length;A++)n[A]=t.charCodeAt(A);return n}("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"),g=await async function(A){try{const t=await h();return new Promise((n,e)=>{const g=t.transaction(l,"readonly").objectStore(l).get(A);g.onsuccess=()=>n(g.result??null),g.onerror=()=>e(g.error)})}catch{return null}}(A);if(g)return D=await async function(A,t,e,g){const o=Math.ceil(t.byteLength/65536),I=new WebAssembly.Memory({initial:o,maximum:256});new Uint8Array(I.buffer).set(new Uint8Array(t));const{instance:r}=await WebAssembly.instantiate(A,{env:{memory:I}}),B=r.exports;return B.init(e.numLayers,e.hiddenSize,e.numClasses,e.numFeatures,g),n(B,e.numFeatures,I)}(e,g.memory,g.header,g.weightsLength),void(d=g.vocab);const o=await fetch(A);if(!o.ok)throw new Error(`Failed to fetch model: ${o.status} ${o.statusText}`);const I=t(await o.arrayBuffer());D=await async function(A,t,e){const g=new WebAssembly.Memory({initial:16,maximum:256}),{instance:o}=await WebAssembly.instantiate(A,{env:{memory:g}}),I=o.exports;I.init(t.numLayers,t.hiddenSize,t.numClasses,t.numFeatures,e.length);const r=I.getWeightsPtr();return new Uint8Array(I.memory.buffer,r,e.length).set(e),n(I,t.numFeatures,g)}(e,I.header,I.weights),d=I.vocab,async function(A,t,n,e){try{const g=await h(),o={modelUrl:A,header:t,memory:n,vocab:e,weightsLength:t.weightsLength};return new Promise((A,t)=>{const n=g.transaction(l,"readwrite").objectStore(l).put(o);n.onsuccess=()=>A(),n.onerror=()=>t(n.error)})}catch{}}(A,I.header,D.getMemoryBuffer(),I.vocab).catch(()=>{})}function R(A){return 13312<=A&&A<=19903||19968<=A&&A<=40956||63744<=A&&A<=64109||64112<=A&&A<=64217||131072<=A&&A<=173789||173824<=A&&A<=177972||177984<=A&&A<=178205||178208<=A&&A<=183969||183984<=A&&A<=191456||196608<=A&&A<=201546||194560<=A&&A<=195101}function M(A){self.postMessage(A)}self.onmessage=async A=>{const t=A.data;try{switch(t.type){case"init":await y(t.modelUrl),M({type:"ready"});break;case"recognize":M({type:"result",results:function(A,t){if(!D)throw new Error("Model not loaded");const{data:n,numSegments:e}=u(A);if(0===e)return[];const{indices:g,scores:o}=D.runInference(n,e,2*t),I=[];for(let A=0;A<g.length&&I.length<t;A++){const t=d[g[A]],n=t.codePointAt(0);void 0!==n&&R(n)&&I.push({char:t,score:o[A]})}return I}(t.strokes,t.topK)});break}}catch(A){M({type:"error",message:String(A)})}}}();\n'], { type: "application/javascript" }), t2 = URL.createObjectURL(A3), e2 = new Worker(t2);
      return setTimeout(() => URL.revokeObjectURL(t2), 5e3), e2;
    }();
    m = A2, A2.onmessage = (A3) => {
      const t2 = A3.data;
      if ("result" === t2.type) {
        const A4 = S.shift();
        A4 && A4.resolve(t2.results);
      } else if ("error" === t2.type) {
        const A4 = S.shift();
        A4 && A4.reject(new Error(t2.message));
      }
    }, A2.onerror = (A3) => {
      const t2 = S.shift();
      t2 && t2.reject(new Error(A3.message));
    }, y = new Promise((t2, e2) => {
      const o2 = (n2) => {
        const r3 = n2.data;
        "ready" === r3.type ? (A2.removeEventListener("message", o2), t2()) : "error" === r3.type && (A2.removeEventListener("message", o2), e2(new Error(r3.message)));
      };
      A2.addEventListener("message", o2);
      const r2 = { type: "init", modelUrl: new URL(n, location.href).href };
      A2.postMessage(r2);
    });
  }
  D = e ?? null;
  const g = function(A2, t2) {
    const e2 = document.createElement("canvas");
    e2.style.width = "100%", e2.style.height = "100%", e2.style.display = "block", e2.style.touchAction = "none", e2.style.cursor = "crosshair", A2.appendChild(e2);
    const n2 = e2.getContext("2d"), o2 = [];
    let r2 = null, s2 = 1;
    function i2() {
      s2 = window.devicePixelRatio || 1;
      const A3 = e2.getBoundingClientRect();
      e2.width = A3.width * s2, e2.height = A3.height * s2, n2.scale(s2, s2), n2.lineWidth = t2.strokeWidth, n2.lineCap = "round", n2.lineJoin = "round", n2.strokeStyle = t2.strokeColor, g2();
    }
    function g2() {
      const A3 = e2.getBoundingClientRect();
      n2.clearRect(0, 0, A3.width, A3.height), n2.lineWidth = t2.strokeWidth, n2.lineCap = "round", n2.lineJoin = "round", n2.strokeStyle = t2.strokeColor;
      for (const A4 of o2)
        if (!(A4.length < 2)) {
          n2.beginPath(), n2.moveTo(A4[0][0], A4[0][1]);
          for (let t3 = 1; t3 < A4.length; t3++)
            n2.lineTo(A4[t3][0], A4[t3][1]);
          n2.stroke();
        }
    }
    function c(A3) {
      const t3 = e2.getBoundingClientRect();
      return [A3.clientX - t3.left, A3.clientY - t3.top, A3.timeStamp];
    }
    function a(A3) {
      e2.setPointerCapture(A3.pointerId);
      const [t3, o3, s3] = c(A3);
      r2 = [[t3, o3, s3]], n2.beginPath(), n2.moveTo(t3, o3);
    }
    function I(A3) {
      if (!r2)
        return;
      const [t3, e3, o3] = c(A3);
      r2.push([t3, e3, o3]), n2.lineTo(t3, e3), n2.stroke(), n2.beginPath(), n2.moveTo(t3, e3);
    }
    function l() {
      r2 && r2.length > 1 ? (o2.push(r2), r2 = null, t2.onStrokeEnd()) : r2 = null;
    }
    e2.addEventListener("pointerdown", a), e2.addEventListener("pointermove", I), e2.addEventListener("pointerup", l), e2.addEventListener("pointercancel", l);
    const u = new ResizeObserver(() => i2());
    return u.observe(A2), i2(), { clear() {
      o2.length = 0, r2 = null;
      const A3 = e2.getBoundingClientRect();
      n2.clearRect(0, 0, A3.width, A3.height);
    }, undo() {
      0 !== o2.length && (o2.pop(), g2());
    }, getStrokes: () => o2.map((A3) => A3.map((A4) => [...A4])), destroy() {
      e2.removeEventListener("pointerdown", a), e2.removeEventListener("pointermove", I), e2.removeEventListener("pointerup", l), e2.removeEventListener("pointercancel", l), u.disconnect(), A2.removeChild(e2);
    } };
  }(t, { strokeColor: o, strokeWidth: r, onStrokeEnd() {
    U || (R && clearTimeout(R), R = setTimeout(() => {
      if (U)
        return;
      const A2 = g.getStrokes();
      0 !== A2.length && b(A2, s).then((A3) => {
        D && !U && D(A3);
      }).catch((A3) => {
        console.error("HanScribe recognition error:", A3);
      });
    }, i));
  } });
  return M = g, await y, { clear() {
    g.clear(), R && clearTimeout(R);
  }, undo() {
    g.undo(), R && clearTimeout(R);
    const A2 = g.getStrokes();
    0 !== A2.length ? b(A2, s).then((A3) => {
      D && !U && D(A3);
    }).catch((A3) => {
      console.error("HanScribe recognition error:", A3);
    }) : D && !U && D([]);
  }, detach() {
    L();
  }, destroy() {
    U = true, L(), m && (m.terminate(), m = null), y = null, D = null, S.forEach((A2) => A2.reject(new Error("Destroyed"))), S = [];
  }, getStrokes: () => g.getStrokes(), recognize() {
    const A2 = g.getStrokes();
    return 0 === A2.length ? Promise.resolve([]) : b(A2, s);
  } };
} };

export default v;
