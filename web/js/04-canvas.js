/* Editing operations, mouse/touch interaction on the canvas, wire editing and keyboard shortcuts. */
/* ---------- operations ---------- */
function addPart(type,x,y,attrs){const R=REG[type];const p={id:newId(R.pre),type,x:snapV(x),y:snapV(y),rot:0,attrs:{...R.def,...attrs}};state.parts.push(p);mount(p);sel=new Set([p.id]);selW=null;refreshSel();commit();sched();return p}
function delSel(){if(!selW&&!sel.size&&!selWs.size)return;const n=sel.size,m=new Set(selWs);if(selW)m.add(selW);
  state.parts=state.parts.filter(p=>!sel.has(p.id));state.wires=state.wires.filter(w=>!m.has(w.id)&&!sel.has(split(w.a)[0])&&!sel.has(split(w.b)[0]));
  sel.clear();selWs.clear();selW=null;sync();commit();if(n+m.size>1)toast(`Deleted ${n?n+' part'+(n>1?'s':''):''}${n&&m.size?' and ':''}${m.size?m.size+' wire'+(m.size>1?'s':''):''}. Ctrl Z brings them back.`,'ok')}
function rotSel(){if(!sel.size)return;for(const id of sel){const p=byId(id);p.rot=((p.rot||0)+90)%360;place(p,RT[id])}dirty=true;for(const w of state.wires)if(sel.has(split(w.a)[0])||sel.has(split(w.b)[0]))tidy(w);sched();commit()}
function copySel(){if(!sel.size)return;const ids=sel;clip={parts:state.parts.filter(p=>ids.has(p.id)).map(p=>JSON.parse(JSON.stringify(p))),wires:state.wires.filter(w=>ids.has(split(w.a)[0])&&ids.has(split(w.b)[0])).map(w=>JSON.parse(JSON.stringify(w)))}}
function paste(){if(!clip)return;const map={};sel=new Set();
  for(const p of clip.parts){const q={...JSON.parse(JSON.stringify(p)),id:newId(REG[p.type].pre),x:p.x+30,y:p.y+30};map[p.id]=q.id;state.parts.push(q);sel.add(q.id)}
  for(const w of clip.wires){const [a,ap]=split(w.a),[b,bp]=split(w.b);state.wires.push({...w,id:wid(),a:map[a]+':'+ap,b:map[b]+':'+bp,pts:w.pts.map(([x,y])=>[x+30,y+30])})}
  clip={parts:state.parts.filter(p=>sel.has(p.id)),wires:[]};copySel();sync();commit()}
function finishWire(b){const w={id:wid(),a:wiring.a,b,color:state.opt.wc,pts:wiring.pts};state.wires.push(w);tidy(w);wiring=null;stage.classList.remove('wiring');mode();commit();sched()}
function cancelWire(){wiring=null;stage.classList.remove('wiring');mode();sched()}
const selText=()=>[sel.size?sel.size+' part'+(sel.size>1?'s':''):'',selWs.size?selWs.size+' wire'+(selWs.size>1?'s':''):''].filter(Boolean).join(' and ');
function mode(){$('#sMode').textContent=wiring?`Wiring from ${wiring.a} — click a pin to finish`:sel.size||selWs.size?`${selText()} selected — Del deletes`:selW?'Wire selected':'Ready'}
function zoomAt(f,sx,sy){const z=Math.min(4,Math.max(.15,view.z*f));view.x=sx-(sx-view.x)*z/view.z;view.y=sy-(sy-view.y)*z/view.z;view.z=z;applyView()}
function fit(){if(!state.parts.length){view.x=40;view.y=40;view.z=1;applyView();return}let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(const p of state.parts){const b=bbox(p);x0=Math.min(x0,b.x);y0=Math.min(y0,b.y);x1=Math.max(x1,b.x+b.w);y1=Math.max(y1,b.y+b.h+14)}
  for(const w of state.wires)for(const [x,y] of w.pts){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)}
  const W=stage.clientWidth,H=stage.clientHeight,z=Math.min(2,Math.max(.2,Math.min((W-60)/(x1-x0||1),(H-90)/(y1-y0||1))));view.z=z;view.x=(W-(x1-x0)*z)/2-x0*z;view.y=44+(H-84-(y1-y0)*z)/2-y0*z;/* leave room for the simulation bar on top and the hint below */applyView()}

/* ---------- pointer interaction ---------- */
let lastTap={t:0,x:0,y:0,k:''};
function isDouble(k,e){const now=performance.now(),d=lastTap.k===k&&now-lastTap.t<450&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<8;lastTap=d?{t:0,x:0,y:0,k:''}:{t:now,x:e.clientX,y:e.clientY,k};return d}
/* ---------- wire editing ----------
   Every wire is kept as an explicit square path: pin → corners → pin.
   Edits move whole segments or corners, keep every segment horizontal or vertical,
   and drop corners that stop being corners (so lines that line up merge back into one). */
const R1=v=>Math.round(v*10)/10,STUB=10;
let KEEP=null; /* a bend added by double-click survives clean-up until the next edit */
function fullRoute(w){const I=index(),A=I.get(w.a),B=I.get(w.b);if(!A||!B)return null;return route(A,w.pts.map(([x,y])=>({x,y})),B,B.d).filter((p,i,a)=>!i||Math.hypot(p.x-a[i-1].x,p.y-a[i-1].y)>.3).map(p=>({x:p.x,y:p.y}))}
const segKind=(a,b)=>Math.abs(a.y-b.y)<.6?'h':Math.abs(a.x-b.x)<.6?'v':'f';
function clean(P){P=P.map(p=>({x:p.x,y:p.y}));const kept=p=>KEEP&&Math.abs(p.x-KEEP.x)<.3&&Math.abs(p.y-KEEP.y)<.3;
  for(let go=1;go;){go=0;for(let k=1;k<P.length-1;k++){const a=P[k-1],b=P[k],c=P[k+1];
    const dup=Math.hypot(a.x-b.x,a.y-b.y)<.3||Math.hypot(b.x-c.x,b.y-c.y)<.3&&k<P.length-2,line=(Math.abs(a.x-b.x)<.3&&Math.abs(b.x-c.x)<.3)||(Math.abs(a.y-b.y)<.3&&Math.abs(b.y-c.y)<.3);
    if(dup||line&&!kept(b)){P.splice(k,1);go=1;break}}}
  if(P.length>2&&Math.hypot(P.at(-1).x-P.at(-2).x,P.at(-1).y-P.at(-2).y)<.3)P.splice(-2,1);return P}
const setPath=(w,P)=>{w.pts=P.slice(1,-1).map(p=>[R1(p.x),R1(p.y)])};
function tidy(w){const P=fullRoute(w);if(P)setPath(w,state.opt.ortho?clean(P):P)}
const ends=w=>{const I=index();return [I.get(w.a)?.d||'h',I.get(w.b)?.d||'h']};
/* alignment targets: pins and the corners of other wires; the wire's own end pins pull hardest */
function alignTargets(ws){const own={x:new Set(),y:new Set()},all={x:new Set(),y:new Set()},I=index(),skip=new Set(ws.map(w=>w.id));
  for(const w of ws)for(const k of [w.a,w.b]){const p=I.get(k);if(p){own.x.add(R1(p.x));own.y.add(R1(p.y))}}
  for(const v of I.values()){all.x.add(R1(v.x));all.y.add(R1(v.y))}
  for(const w of state.wires)if(!skip.has(w.id))for(const [x,y] of w.pts){all.x.add(x);all.y.add(y)}
  return {own,all}}
function snapAxis(v,ax,T){let best=null,bd=10/view.z;for(const c of T.own[ax]){const d=Math.abs(c-v);if(d<bd){bd=d;best=c}}
  if(best==null){bd=5/view.z;for(const c of T.all[ax]){const d=Math.abs(c-v);if(d<bd){bd=d;best=c}}}
  return best!=null?{v:best,g:best}:{v:snapV(v),g:null}}
let GUIDE=null;function drawGuide(){const g=$('#guide');if(!g)return;if(!GUIDE){g.setAttribute('d','');return}const r=stage.getBoundingClientRect(),x0=-view.x/view.z,y0=-view.y/view.z,x1=x0+r.width/view.z,y1=y0+r.height/view.z;
  g.setAttribute('d',(GUIDE.x!=null?`M${GUIDE.x} ${y0}V${y1}`:'')+(GUIDE.y!=null?`M${x0} ${GUIDE.y}H${x1}`:''));g.setAttribute('stroke-width',1/view.z);g.setAttribute('stroke-dasharray',`${4/view.z} ${3/view.z}`)}
/* segment drag: split off short stubs at pins so the pin end doesn't move, then slide the segment */
function segPrep(P,i,dirs){const L=P.map(p=>({...p})),kind=segKind(L[i],L[i+1]);
  const stub=(pin,to,d)=>{if(d!==kind)return {...pin};const len=Math.hypot(to.x-pin.x,to.y-pin.y),t=len?Math.min(.5,STUB/len):0;return {x:pin.x+(to.x-pin.x)*t,y:pin.y+(to.y-pin.y)*t}};
  if(i===0){L.splice(1,0,stub(L[0],L[1],dirs[0]));i=1}
  if(i===L.length-2)L.splice(i+1,0,stub(L.at(-1),L.at(-2),dirs[1]));
  /* a neighbour running the same way (a bend on a straight line, or a pin stub) stays put: split off a riser so only this segment moves */
  if(kind!=='f'){if(i>0&&segKind(L[i-1],L[i])===kind){L.splice(i,0,{...L[i]});i++}
    if(i+2<L.length&&segKind(L[i+1],L[i+2])===kind)L.splice(i+2,0,{...L[i+1]})}
  return {L,j:i,kind}}
function segApply(o,c,dx,dy){const L=o.L.map(p=>({...p})),j=o.j;
  if(o.kind==='h')L[j].y=L[j+1].y=c;else if(o.kind==='v')L[j].x=L[j+1].x=c;else for(const k of [j,j+1]){L[k].x=snapV(L[k].x+dx);L[k].y=snapV(L[k].y+dy)}
  setPath(o.w,state.opt.ortho?clean(L):L)}
/* corner drag: the corner follows the pointer and both neighbouring segments stay square */
function cornerApply(w,P,k,q,dirs){let L=P.map(p=>({...p}));if(!state.opt.ortho){L[k]=q;setPath(w,L);return}
  const pk=segKind(L[k-1],L[k]),nk=segKind(L[k],L[k+1]);
  if(pk===nk&&pk!=='f'){/* a bend on a straight line: the bend follows the pointer; the wire steps out to it and back in on the far side */
    const X=pk==='h'?'x':'y',Y=pk==='h'?'y':'x',pt=(u,v)=>({[X]:u,[Y]:v}),a=L[k-1],c=L[k+1],mid=[pt(q[X],a[Y]),{...q}];
    if(k+1===L.length-1){/* far side is the end pin: come back in square to it, with a short stub if the pin points along the wire */
      if(dirs[1]===pk){const s=Math.sign(a[X]-c[X])||1,sx=c[X]+s*STUB;mid.push(pt(sx,q[Y]),pt(sx,c[Y]))}else mid.push(pt(c[X],q[Y]))}
    else c[Y]=q[Y];/* far side is a corner: its other segment runs across, so just slide it */
    L.splice(k,1,...mid);setPath(w,clean(L));return}
  L[k]={...q};
  if(k-1===0){const A=L[0];L.splice(1,0,dirs[0]==='v'?{x:A.x,y:q.y}:{x:q.x,y:A.y});k++}else if(pk==='h')L[k-1].y=q.y;else if(pk==='v')L[k-1].x=q.x;
  if(k+1===L.length-1){const B=L.at(-1);L.splice(k+1,0,dirs[1]==='v'?{x:B.x,y:q.y}:{x:q.x,y:B.y})}else if(nk==='h')L[k+1].y=q.y;else if(nk==='v')L[k+1].x=q.x;
  setPath(w,clean(L))}
/* rubber-banding: when a part moves, the wire's first corner slides with the pin so the wire stays square */
function rubberPrep(ids){const out=[];for(const w of state.wires){const a=ids.has(split(w.a)[0]),b=ids.has(split(w.b)[0]);if(a===b)continue;const P=fullRoute(w);if(P)out.push({w,P:clean(P),e:a?'a':'b'})}return out}
function rubberApply(rb,dx,dy){for(const {w,P,e} of rb){const L=P.map(p=>({...p})),i=e==='a'?0:L.length-1,n=e==='a'?1:L.length-2;
  L[i].x+=dx;L[i].y+=dy;if(L.length<3||!state.opt.ortho){w.pts=L.length<3?[]:w.pts;continue}
  const k=segKind(P[i],P[n]);if(k==='h')L[n].y+=dy;else if(k==='v')L[n].x+=dx;
  if(L.length===3){const o=e==='a'?L[2]:L[0];if(segKind(L[1],o)==='f'){w.pts=[];continue}}setPath(w,clean(L))}}
/* does segment p-q touch the box a (top-left) .. b (bottom-right)? (Liang–Barsky clip) */
function segInBox(p,q,a,b){let t0=0,t1=1;const dx=q.x-p.x,dy=q.y-p.y;
  for(const [P,Q] of [[-dx,p.x-a.x],[dx,b.x-p.x],[-dy,p.y-a.y],[dy,b.y-p.y]]){if(Math.abs(P)<1e-9){if(Q<0)return false;continue}const r=Q/P;if(P<0){if(r>t1)return false;if(r>t0)t0=r}else{if(r<t0)return false;if(r<t1)t1=r}}return true}
function nearestSeg(P,w){let bi=0,bd=1e9;for(let i=0;i<P.length-1;i++){const a=P[i],b=P[i+1],L2=(b.x-a.x)**2+(b.y-a.y)**2||1,t=Math.max(0,Math.min(1,((w.x-a.x)*(b.x-a.x)+(w.y-a.y)*(b.y-a.y))/L2)),d=Math.hypot(w.x-a.x-t*(b.x-a.x),w.y-a.y-t*(b.y-a.y));if(d<bd){bd=d;bi=i}}return bi}
function addBend(w,p){const P=clean(fullRoute(w)||[]);if(P.length<2)return;const i=nearestSeg(P,p),a=P[i],b=P[i+1],k=segKind(a,b);
  const q=k==='h'?{x:snapV(p.x),y:a.y}:k==='v'?{x:a.x,y:snapV(p.y)}:{x:snapV(p.x),y:snapV(p.y)};P.splice(i+1,0,q);KEEP=q;setPath(w,P);return q}
/* start dragging the corner of wire ww at (px,py); corners of joined wires of the same net at that spot move with it (Alt: alone) */
function startCorner(ww,px,py,s,e){let P=fullRoute(ww);if(!P)return false;P=clean(P);
  const k=P.findIndex((q,i)=>i&&i<P.length-1&&Math.hypot(q.x-px,q.y-py)<.6);if(k<0)return false;const N=nets(),n=N.of.get(ww.a),mates=[];
  if(!e.altKey&&n)for(const o of state.wires){if(o===ww||N.of.get(o.a)!==n)continue;const Q=fullRoute(o);if(!Q)continue;const Qc=clean(Q),j=Qc.findIndex((q,i)=>i&&i<Qc.length-1&&Math.hypot(q.x-px,q.y-py)<.6);if(j>0)mates.push({w:o,P:Qc,k:j})}
  drag={m:'wp',w:ww,P,k,s,o:{x:px,y:py},mates,T:alignTargets([ww,...mates.map(m=>m.w)]),moved:false};stage.setPointerCapture(e.pointerId);return true}
function overlaps(a,b,c,d){const k=segKind(a,b);if(k==='f'||segKind(c,d)!==k)return false;
  if(k==='h'){if(Math.abs(a.y-c.y)>.6)return false;const l=Math.max(Math.min(a.x,b.x),Math.min(c.x,d.x)),r=Math.min(Math.max(a.x,b.x),Math.max(c.x,d.x));return r-l>1}
  if(Math.abs(a.x-c.x)>.6)return false;const t=Math.max(Math.min(a.y,b.y),Math.min(c.y,d.y)),u=Math.min(Math.max(a.y,b.y),Math.max(c.y,d.y));return u-t>1}
/* wires of the same net that run on top of each other (a joint/bus) move together; Alt moves one alone */
function busMates(w,a,b,alt){if(alt)return [];const N=nets(),n=N.of.get(w.a),out=[];if(!n)return out;
  for(const o of state.wires){if(o===w||N.of.get(o.a)!==n)continue;const f=fullRoute(o);if(!f)continue;const P=clean(f);for(let i=0;i<P.length-1;i++)if(overlaps(a,b,P[i],P[i+1])){out.push({w:o,P,i});break}}return out}
function toW(e){const r=stage.getBoundingClientRect();return {x:(e.clientX-r.left-view.x)/view.z,y:(e.clientY-r.top-view.y)/view.z}}
function nearPin(w){const I=index(),t=Math.max(4,8/view.z),r=Math.ceil(t/24),cx=Math.floor(w.x/24),cy=Math.floor(w.y/24);let best=null,bd=t;
  for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++)for(const k of PG.get((cx+i)+','+(cy+j))||[]){const v=I.get(k),d=Math.hypot(v.x-w.x,v.y-w.y);if(d<bd){bd=d;best=k}}return best}
stage.addEventListener('dragstart',e=>e.preventDefault());
/* two fingers: pinch to zoom around them and move them to pan; one finger keeps its normal behaviour */
{const P=new Map();let pin=null;
  const mid=()=>{const [a,b]=[...P.values()];return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)||1}};
  stage.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch')return;P.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(P.size===2){drag=null;stage.classList.remove('panning');world.classList.add('moving');pin={...mid(),z:view.z};e.stopImmediatePropagation();e.preventDefault()}},true);
  stage.addEventListener('pointermove',e=>{if(!P.has(e.pointerId))return;P.set(e.pointerId,{x:e.clientX,y:e.clientY});if(!pin||P.size<2)return;
    e.stopImmediatePropagation();const m=mid(),r=stage.getBoundingClientRect();view.x+=m.x-pin.x;view.y+=m.y-pin.y;pin.x=m.x;pin.y=m.y;
    zoomAt(pin.z*(m.d/pin.d)/view.z,m.x-r.left,m.y-r.top);sched()},true);
  const end=e=>{if(!P.delete(e.pointerId))return;if(pin){if(P.size<2){pin=null;drag=null;world.classList.remove('moving');$('#zl')&&($('#zl').textContent=Math.round(view.z*100)+'%')}e.stopImmediatePropagation()}};
  stage.addEventListener('pointerup',end,true);stage.addEventListener('pointercancel',end,true)}
stage.addEventListener('pointerdown',e=>{
  if(e.target.closest&&e.target.closest('#simPill'))return;/* the floating Stop button: capturing the pointer here would swallow its click */
  if(SIM.on&&e.button===0&&!space){const pe=e.target.closest&&e.target.closest('.part'),pt=pe&&byId(pe.dataset.id)?.type;if(pe&&INTERACTIVE.has(pt))return;/* buttons and knobs work while simulating */
    if(pe&&SRCT[pt]){simToggleSrc(pe.dataset.id);return}/* click a supply to switch it on/off */
    e.preventDefault();drag={m:'pan',sx:e.clientX,sy:e.clientY,vx:view.x,vy:view.y};stage.classList.add('panning');world.classList.add('moving');stage.setPointerCapture(e.pointerId);return}
  if(e.button!==2)e.preventDefault();/* no text selection or native drag on the canvas: they swallow the rest of a drag */
  stage.focus({preventScroll:true});const w=toW(e);lastW=w;
  if(e.button===1||e.button===2&&!wiring||(e.button===0&&space)){drag={m:'pan',sx:e.clientX,sy:e.clientY,vx:view.x,vy:view.y};stage.classList.add('panning');world.classList.add('moving');stage.setPointerCapture(e.pointerId);return}
  if(e.button!==0)return;
  if(e.pointerType!=='mouse'){hov=nearPin(w)}
  if(wiring){if(hov&&hov!==wiring.a)finishWire(hov);else{wiring.pts.push([snapV(w.x),snapV(w.y)]);sched()}return}
  const t=e.target,wp=t.closest&&t.closest('[data-wp]'),we=t.closest&&t.closest('[data-we]');
  if(we&&selW){const ww=state.wires.find(x=>x.id===selW);drag={m:'end',w:ww,end:we.dataset.we,moved:false};stage.setPointerCapture(e.pointerId);return}
  if(wp&&selW&&isDouble('wp:'+selW+':'+wp.dataset.wp,e)){const ww=state.wires.find(x=>x.id===selW);ww.pts.splice(+wp.dataset.wp,1);KEEP=null;tidy(ww);commit();sched();$('#sMode').textContent='Corner removed';return}
  if(wp){const ww=state.wires.find(x=>x.id===selW);const [px,py]=ww.pts[+wp.dataset.wp];startCorner(ww,px,py,w,e);return}
  if(hov&&!e.altKey){wiring={a:hov,pts:[]};selW=null;sel.clear();selWs.clear();refreshSel();stage.classList.add('wiring');mode();side();sched();return}
  const wl=t.closest&&t.closest('[data-w]');
  if(wl&&isDouble('w:'+wl.dataset.w,e)){const ww=state.wires.find(x=>x.id===wl.dataset.w);const q=addBend(ww,w);selW=ww.id;commit();
    if(q)startCorner(ww,q.x,q.y,w,e);/* keep holding after the double-click to drag the new bend straight away */
    sched();$('#sMode').textContent='Bend added: drag the new handle to pull a step out of the wire';return}
  if(wl&&e.shiftKey){const id=wl.dataset.w;if(selW&&selW!==id)selWs.add(selW);selW=null;selWs.has(id)?selWs.delete(id):selWs.add(id);refreshSel();btns();mode();side();sched();return}
  if(wl){selW=wl.dataset.w;sel.clear();selWs.clear();refreshSel();btns();mode();side();
    const ww=state.wires.find(x=>x.id===selW),f=fullRoute(ww);
    if(f){const P=state.opt.ortho?clean(f):f,bi=nearestSeg(P,w);
      drag={m:'seg',w:ww,P,i:bi,s:w,moved:false,mates:state.opt.ortho?busMates(ww,P[bi],P[bi+1],e.altKey):[]};stage.setPointerCapture(e.pointerId)}
    sched();return}
  const pe=t.closest&&t.closest('.part');
  if(pe){const id=pe.dataset.id;if(e.shiftKey){sel.has(id)?sel.delete(id):sel.add(id)}else if(!sel.has(id)){sel=new Set([id]);selWs.clear()}selW=null;refreshSel();btns();mode();side();
    const ids=new Set(sel);drag={m:'move',s:w,o:[...sel].map(id=>{const p=byId(id);return [p,p.x,p.y]}),ws:state.wires.filter(x=>ids.has(split(x.a)[0])&&ids.has(split(x.b)[0])).map(x=>[x,x.pts.map(q=>[...q])]),rb:rubberPrep(ids),moved:false};
    if(drag.o.length===1&&!REG[drag.o[0][0].type].bb){const p=drag.o[0][0],I=index(),H=new Map(),off=[];for(const v of I.values()){if(REG[v.p.type].bb){const c=Math.floor(v.x/10)+','+Math.floor(v.y/10);let a=H.get(c);if(!a)H.set(c,a=[]);a.push(v)}else if(v.p===p)off.push([v.x-p.x,v.y-p.y])}if(H.size)drag.snap={H,off}}
    stage.setPointerCapture(e.pointerId);sched();return}
  if(!e.shiftKey){sel.clear();selWs.clear();selW=null;refreshSel();btns();mode();side();sched()}
  if(e.pointerType==='touch'){drag={m:'pan',sx:e.clientX,sy:e.clientY,vx:view.x,vy:view.y};stage.classList.add('panning');world.classList.add('moving')}else drag={m:'mq',sx:e.clientX,sy:e.clientY}
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove',e=>{
  const w=toW(e);lastW=w;$('#sXY').textContent=`x ${Math.round(w.x)} · y ${Math.round(w.y)}`;
  if(drag){
    if(drag.m==='pan'){view.x=drag.vx+e.clientX-drag.sx;view.y=drag.vy+e.clientY-drag.sy;applyView()}
    else if(drag.m==='move'){let dx=w.x-drag.s.x,dy=w.y-drag.s.y;if(!drag.moved&&Math.hypot(dx,dy)*view.z<3)return;drag.moved=true;
      for(const [p,ox,oy] of drag.o){p.x=snapV(ox+dx);p.y=snapV(oy+dy)}
      if(drag.snap){const p=drag.o[0][0],{H,off}=drag.snap;let best=null,bd=6;
        for(const [ox,oy] of off){const x=p.x+ox,y=p.y+oy,cx=Math.floor(x/10),cy=Math.floor(y/10);for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const o of H.get((cx+i)+','+(cy+j))||[]){const d=Math.hypot(o.x-x,o.y-y);if(d<bd){bd=d;best=[o.x-x,o.y-y]}}}
        if(best){p.x+=best[0];p.y+=best[1]}}
      const ddx=drag.o[0][0].x-drag.o[0][1],ddy=drag.o[0][0].y-drag.o[0][2];for(const [x,pts] of drag.ws)x.pts=pts.map(([a,b])=>[a+ddx,b+ddy]);rubberApply(drag.rb,ddx,ddy);
      for(const [p] of drag.o)place(p,RT[p.id]);dirty=true;sched()}
    else if(drag.m==='seg'){const dx=w.x-drag.s.x,dy=w.y-drag.s.y;if(!drag.moved&&Math.hypot(dx,dy)*view.z<6)return;
      if(!drag.moved){drag.moved=true;const k=segKind(drag.P[drag.i],drag.P[drag.i+1]);
        drag.segs=[{w:drag.w,...segPrep(drag.P,drag.i,ends(drag.w))},...drag.mates.map(m=>({w:m.w,...segPrep(m.P,m.i,ends(m.w))}))].filter((o,i)=>!i||o.kind===k);drag.T=alignTargets(drag.segs.map(o=>o.w));
        $('#sMode').textContent=drag.segs.length>1?`Moving ${drag.segs.length} joined wires — hold Alt to move one alone`:'Moving segment — it snaps to pins and other wires'}
      const o0=drag.segs[0];let c=null;GUIDE=null;
      if(o0.kind==='h'){const r=snapAxis(o0.L[o0.j].y+dy,'y',drag.T);c=r.v;if(r.g!=null)GUIDE={y:r.g}}else if(o0.kind==='v'){const r=snapAxis(o0.L[o0.j].x+dx,'x',drag.T);c=r.v;if(r.g!=null)GUIDE={x:r.g}}
      for(const o of drag.segs)segApply(o,c,dx,dy);drawGuide();sched()}
    else if(drag.m==='end'){drag.moved=true;drag.pos=w;const k=nearPin(w);hov=k&&k!==(drag.end==='a'?drag.w.b:drag.w.a)?k:null;drawHover();sched()}
    else if(drag.m==='wp'){const dx=w.x-drag.s.x,dy=w.y-drag.s.y;if(!drag.moved&&Math.hypot(dx,dy)*view.z<3)return;drag.moved=true;
      const rx=snapAxis(drag.o.x+dx,'x',drag.T),ry=snapAxis(drag.o.y+dy,'y',drag.T),q={x:rx.v,y:ry.v};GUIDE=rx.g!=null||ry.g!=null?{x:rx.g,y:ry.g}:null;
      const dirs=ends(drag.w);cornerApply(drag.w,drag.P,drag.k,q,dirs);for(const m of drag.mates)cornerApply(m.w,m.P,m.k,q,ends(m.w));drawGuide();sched()}
    else if(drag.m==='mq'){const r=stage.getBoundingClientRect(),m=$('#mq');m.style.display='block';m.style.left=Math.min(drag.sx,e.clientX)-r.left+'px';m.style.top=Math.min(drag.sy,e.clientY)-r.top+'px';m.style.width=Math.abs(e.clientX-drag.sx)+'px';m.style.height=Math.abs(e.clientY-drag.sy)+'px'}
    return}
  const k=nearPin(w);if(k!==hov){hov=k;drawHover();stage.style.cursor=k?'crosshair':''}
  if(wiring)drawPreview();
});
stage.addEventListener('pointerup',e=>{
  if(!drag)return;const d=drag;drag=null;stage.classList.remove('panning');world.classList.remove('moving');
  if(GUIDE){GUIDE=null;drawGuide()}
  if(d.m==='move'&&d.moved){KEEP=null;for(const r of d.rb)tidy(r.w);commit()}
  if(d.m==='wp'&&d.moved){KEEP=null;tidy(d.w);for(const m of d.mates)tidy(m.w);commit();sched()}
  if(d.m==='seg'){if(d.moved){KEEP=null;for(const o of d.segs)tidy(o.w);commit();mode()}sched()}
  if(d.m==='end'){const k=hov;hov=null;if(d.moved&&k&&k!==(d.end==='a'?d.w.b:d.w.a)){d.w[d.end]=k;tidy(d.w);commit();$('#sMode').textContent='Wire moved to '+k}else if(d.moved)$('#sMode').textContent='Drop the end on a pin to reconnect it';drawHover();side();sched()}
  if(d.m==='mq'){$('#mq').style.display='none';const r=stage.getBoundingClientRect(),a=toW({clientX:Math.min(d.sx,e.clientX),clientY:Math.min(d.sy,e.clientY)}),b=toW({clientX:Math.max(d.sx,e.clientX),clientY:Math.max(d.sy,e.clientY)});
    if(Math.abs(e.clientX-d.sx)+Math.abs(e.clientY-d.sy)>4){for(const p of state.parts){const q=bbox(p);if(q.x<b.x&&q.x+q.w>a.x&&q.y<b.y&&q.y+q.h>a.y)sel.add(p.id)}
      for(const w of state.wires){const P=fullRoute(w);if(P&&P.some((p,i)=>i<P.length-1&&segInBox(p,P[i+1],a,b)))selWs.add(w.id)}if(selWs.size)selW=null}
    refreshSel();btns();mode();side();sched()}
});
stage.addEventListener('contextmenu',e=>{e.preventDefault();if(wiring){if(wiring.pts.length)wiring.pts.pop();else cancelWire();sched()}});
stage.addEventListener('wheel',e=>{e.preventDefault();const r=stage.getBoundingClientRect();world.classList.add('moving');clearTimeout(wheelT);wheelT=setTimeout(()=>world.classList.remove('moving'),180);
  if(e.shiftKey){view.x-=e.deltaY;applyView();return}zoomAt(Math.exp(-e.deltaY*(e.ctrlKey?.01:.0016)),e.clientX-r.left,e.clientY-r.top)},{passive:false});
stage.addEventListener('pointerleave',()=>{if(!drag){hov=null;drawHover()}});
stage.addEventListener('dragover',e=>e.preventDefault());
stage.addEventListener('drop',e=>{e.preventDefault();const t=e.dataTransfer.getData('text/x-part');if(!REG[t])return;const w=toW(e);dropAt(t,w.x,w.y)});
/* nearest spot around (cx,cy) where a w×h part doesn't overlap any other part (searched in rings of 20 px) */
function freeSpot(cx,cy,w,h,skip){const pad=14,boxes=state.parts.filter(q=>q.id!==skip).map(bbox);
  const clear=(x,y)=>boxes.every(b=>x+w+pad<=b.x||b.x+b.w+pad<=x||y+h+pad<=b.y||b.y+b.h+pad<=y);
  for(let r=0;r<=60;r++)for(let i=-r;i<=r;i++)for(const [dx,dy] of [[i,-r],[i,r],[-r,i],[r,i]]){const x=cx-w/2+dx*20,y=cy-h/2+dy*20;if(clear(x,y))return [x,y]}
  return [cx-w/2,cy-h/2]}
function dropAt(t,x,y,free){const p=addPart(t,x,y);const fix=()=>{const g=RT[p.id]?.g;if(g){const [nx,ny]=free?freeSpot(x,y,g.w,g.h,p.id):[x-g.w/2,y-g.h/2];p.x=snapV(nx);p.y=snapV(ny);if(free){/* if the free spot is off screen, scroll just enough to show the new part */const b=bbox(p),m=24,W=stage.clientWidth,H=stage.clientHeight,x0=b.x*view.z+view.x,y0=b.y*view.z+view.y,x1=x0+b.w*view.z,y1=y0+b.h*view.z;if(x0<m)view.x+=m-x0;else if(x1>W-m)view.x-=Math.min(x1-(W-m),x0-m);if(y0<m)view.y+=m-y0;else if(y1>H-m)view.y-=Math.min(y1-(H-m),y0-m);applyView()}place(p,RT[p.id]);dirty=true;sched();hist[hi]=JSON.stringify(state);persist(hist[hi])}};
  if(RT[p.id].g)fix();else if(!window.__wkFail)customElements.whenDefined(REG[t].tag).then(()=>RT[p.id]?.el.updateComplete).then(()=>setTimeout(fix,0))}

/* ---------- keyboard ---------- */
document.addEventListener('keydown',e=>{
  if(e.target.closest&&e.target.closest('input,textarea,select'))return;
  if($('#modal').classList.contains('on')){if(e.key==='Escape')closeM();return}
  if(SIM.on&&/^(delete|backspace|r|arrow.*)$/i.test(e.key)||SIM.on&&(e.ctrlKey||e.metaKey)&&/^[zyvdx]$/i.test(e.key)){$('#sMode').textContent='Stop the simulation to edit the circuit';return}
  const k=e.key.toLowerCase(),c=e.ctrlKey||e.metaKey;
  if(k===' '){space=true;e.preventDefault();return}
  if(c&&k==='z'){e.preventDefault();e.shiftKey?redo():undo();return}
  if(c&&k==='y'){e.preventDefault();redo();return}
  if(c&&k==='c'){copySel();return}
  if(c&&k==='v'){paste();return}
  if(c&&k==='d'){e.preventDefault();copySel();paste();return}
  if(c&&k==='a'){e.preventDefault();sel=new Set(state.parts.map(p=>p.id));selWs=new Set(state.wires.map(w=>w.id));selW=null;sched();refreshSel();btns();mode();side();return}
  if(k==='escape'){if(wiring)cancelWire();else{sel.clear();selWs.clear();selW=null;refreshSel();btns();mode();side();sched()}return}
  if(k==='delete'||k==='backspace'){e.preventDefault();if(wiring){wiring.pts.pop();sched()}else delSel();return}
  if(k==='r'&&!c){rotSel();return}
  if(k==='f'&&!c){fit();return}
  if(k==='+'||k==='='){zoomAt(1.2,stage.clientWidth/2,stage.clientHeight/2);return}
  if(k==='-'){zoomAt(1/1.2,stage.clientWidth/2,stage.clientHeight/2);return}
  const ar={arrowleft:[-1,0],arrowright:[1,0],arrowup:[0,-1],arrowdown:[0,1]}[k];
  if(ar&&sel.size){e.preventDefault();const s=e.shiftKey?10:1,rb=rubberPrep(sel);for(const w of state.wires)if(sel.has(split(w.a)[0])&&sel.has(split(w.b)[0]))w.pts=w.pts.map(([x,y])=>[x+ar[0]*s,y+ar[1]*s]);
    for(const id of sel){const p=byId(id);p.x+=ar[0]*s;p.y+=ar[1]*s;place(p,RT[id])}rubberApply(rb,ar[0]*s,ar[1]*s);dirty=true;sched();commit()}
});
document.addEventListener('keyup',e=>{if(e.key===' ')space=false});

