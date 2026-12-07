/* Circuit state, mounting parts, geometry, the wire/label overlay, connectivity (nets) and undo history. */
/* ---------- state ---------- */
const view={x:40,y:40,z:1};
let state={name:'Untitled circuit',parts:[],wires:[],opt:{ortho:true,snap:true,wc:'green'}};
const RT={};let sel=new Set(),selWs=new Set(),selW=null,hist=[],hi=-1,dirty=true,PIX=null,tab='ins',clip=null,wiring=null,hov=null,lastW={x:0,y:0},drag=null,space=false;
const byId=id=>state.parts.find(p=>p.id===id);
const split=k=>{const i=k.indexOf(':');return [k.slice(0,i),k.slice(i+1)]};
const stage=$('#stage'),world=$('#world'),partsL=$('#parts'),labelsL=$('#labels'),gw=$('#gw');

/* ---------- mounting parts ---------- */
function mount(p){
  const R=REG[p.type];if(!R)return;
  const wrap=document.createElement('div');wrap.className='part'+(R.bb?' bb':'')+(INTERACTIVE.has(p.type)?' ia':'');wrap.dataset.id=p.id;
  const rt={wrap,type:p.type,ak:null,g:null,el:null};RT[p.id]=rt;partsL.append(wrap);
  if(R.kind==='w'){const el=document.createElement(R.tag);el.style.display='inline-block';rt.el=el;wrap.append(el)}
  applyAttrs(p,rt);place(p,rt);
}
function applyAttrs(p,rt,after){
  const R=REG[p.type],a={...R.def,...p.attrs,_rot:p.rot||0};rt.ak=akOf(p);
  if(R.kind==='w'){
    const el=rt.el;
    for(const [k,v] of Object.entries(a)){if(k==='_rot'||k==='pcb')continue;const pr=R.props.find(x=>x[0]===k);if(pr&&pr[2]==='bool'){if(v&&v!=='0'&&v!=='false')el.setAttribute(k,'');else el.removeAttribute(k)}else el.setAttribute(k,v)}
    if(window.__wkFail)return;
    customElements.whenDefined(R.tag).then(()=>el.updateComplete).then(()=>{wkTint(el,R,a.pcb);measure(p.id);after&&after()});
  }else{
    const d=R.draw(a);rt.g={w:d.w,h:d.h,pins:d.pins.map(([name,x,y,label,desc])=>({name,x,y,label:label||name,desc:desc||''}))};
    rt.wrap.innerHTML=d.raw?`<svg width="${d.w}" height="${d.h}" style="display:block;overflow:visible">${d.svg}</svg>`:`<svg class="s" width="${d.w}" height="${d.h}"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d.svg}</g></svg>`;
    place(p,rt);dirty=true;sched();after&&after();
  }
}
function measure(id){
  const rt=RT[id];if(!rt||!rt.el)return;const el=rt.el,w=el.offsetWidth,h=el.offsetHeight;
  rt.g={w,h,pins:(el.pinInfo||[]).map(q=>({name:q.name,x:q.x,y:q.y,label:q.name,desc:q.description||''}))};
  const p=byId(id);if(p)place(p,rt);dirty=true;sched();sideSoon();
}
let st=0;function sideSoon(){clearTimeout(st);st=setTimeout(side,120)}
const akOf=p=>JSON.stringify(p.attrs||{})+(REG[p.type]?.mod?'@'+(p.rot||0):'');
function place(p,rt){if(REG[p.type]?.mod&&rt.ak!==akOf(p)){applyAttrs(p,rt);return}const s=rt.wrap.style;s.left=p.x+'px';s.top=p.y+'px';if(rt.g){s.width=rt.g.w+'px';s.height=rt.g.h+'px'}s.transform=p.rot?`rotate(${p.rot}deg)`:''}
function regState(){for(const m of Object.values(state.mods||{}))if(m&&m.type&&(!REG[m.type]||REG[m.type].custom))regMod({...m,custom:1})}
function sync(){regState();
  for(const p of state.parts){let rt=RT[p.id];if(rt&&rt.type!==p.type){rt.wrap.remove();delete RT[p.id];rt=null}
    if(!rt)mount(p);else{if(rt.ak!==akOf(p))applyAttrs(p,rt);place(p,rt)}}
  for(const id in RT)if(!byId(id)){RT[id].wrap.remove();delete RT[id]}
  for(const id of [...sel])if(!byId(id))sel.delete(id);
  if(selW&&!state.wires.find(w=>w.id===selW))selW=null;
  for(const id of [...selWs])if(!state.wires.find(w=>w.id===id))selWs.delete(id);
  $('#pname').value=state.name;dirty=true;refreshSel();sched();side();
}

/* ---------- geometry ---------- */
function index(){
  if(!dirty&&PIX)return PIX;PIX=new Map();
  for(const p of state.parts){const rt=RT[p.id];if(!rt||!rt.g)continue;const {w,h,pins}=rt.g,cx=w/2,cy=h/2,r=(p.rot||0)*Math.PI/180,c=Math.round(Math.cos(r)),s=Math.round(Math.sin(r));
    for(const q of pins){const dx=q.x-cx,dy=q.y-cy;let d=Math.abs(dx)/(w||1)>=Math.abs(dy)/(h||1)?'h':'v';if(c===0)d=d==='h'?'v':'h';
      PIX.set(p.id+':'+q.name,{x:p.x+cx+dx*c-dy*s,y:p.y+cy+dx*s+dy*c,d,p,q})}}
  PG=new Map();for(const [k,v] of PIX){const c=Math.floor(v.x/24)+','+Math.floor(v.y/24);let a=PG.get(c);if(!a)PG.set(c,a=[]);a.push(k)}
  dirty=false;return PIX;
}
let PG=new Map();
function bbox(p){const g=RT[p.id]?.g||{w:60,h:40},sw=(p.rot||0)%180!==0,w=sw?g.h:g.w,h=sw?g.w:g.h,cx=p.x+g.w/2,cy=p.y+g.h/2;return {x:cx-w/2,y:cy-h/2,w,h}}
const snapV=v=>state.opt.snap?Math.round(v/5)*5:Math.round(v*10)/10;
function route(A,mid,B,endDir){
  const pts=[A,...mid,B],out=[{x:A.x,y:A.y}];
  if(!state.opt.ortho){for(let i=1;i<pts.length;i++)out.push(pts[i]);return out}
  for(let i=0;i<pts.length-1;i++){const a=pts[i],b=pts[i+1],sd=i===0?A.d:null,ed=i===pts.length-2?endDir:null;
    if(Math.abs(a.x-b.x)<.6||Math.abs(a.y-b.y)<.6){out.push(b);continue}
    if(sd&&ed&&sd===ed){if(sd==='v'){const m=(a.y+b.y)/2;out.push({x:a.x,y:m},{x:b.x,y:m})}else{const m=(a.x+b.x)/2;out.push({x:m,y:a.y},{x:m,y:b.y})}}
    else{const first=sd||(ed?(ed==='h'?'v':'h'):'h');out.push(first==='h'?{x:b.x,y:a.y}:{x:a.x,y:b.y})}
    out.push(b)}
  return out;
}
const dstr=pts=>'M'+pts.map(p=>p.x.toFixed(1)+' '+p.y.toFixed(1)).join('L');

/* ---------- render overlay (wires, labels, hover) ---------- */
let raf=0;function sched(){if(!raf)raf=requestAnimationFrame(()=>{raf=0;renderOverlay()})}
const WG=new Map(),LG=new Map(),SVGNS='http://www.w3.org/2000/svg';
function renderOverlay(){
  const I=index();const cnt=new Map(),seen=new Set();
  let netSet=null;if(selW){const N=nets(),w=state.wires.find(x=>x.id===selW);if(w){const n=N.of.get(w.a);netSet=new Set(n?n.keys:[])}}
  for(const w of state.wires){let A=I.get(w.a),B=I.get(w.b);if(!A||!B)continue;cnt.set(w.a,(cnt.get(w.a)||0)+1);cnt.set(w.b,(cnt.get(w.b)||0)+1);
    if(drag&&drag.m==='end'&&drag.w===w&&drag.pos){const h=hov&&I.get(hov),p=h?{x:h.x,y:h.y,d:h.d}:{...drag.pos,d:null};if(drag.end==='a')A=p;else B=p}
    const on=w.id===selW,net=!on&&netSet&&netSet.has(w.a),cls=on?'on':selWs.has(w.id)?'msel':net?'net':'',key=[A.x,A.y,A.d,B.x,B.y,B.d,w.pts.join(';'),w.color,cls,on?view.z:0,state.opt.ortho].join('|');
    let e=WG.get(w.id);if(!e){e={g:document.createElementNS(SVGNS,'g'),key:''};e.g.dataset.w=w.id;gw.append(e.g);WG.set(w.id,e)}seen.add(w.id);
    if(e.key===key)continue;e.key=key;const R=route(A,w.pts.map(([x,y])=>({x,y})),B,B.d),d=dstr(R);e.g.setAttribute('class',cls);
    let s='';for(let i=0;i<R.length-1;i++){const k=segKind(R[i],R[i+1]);if(Math.hypot(R[i+1].x-R[i].x,R[i+1].y-R[i].y)<.5)continue;s+=`<path class="hit ${k}" d="M${R[i].x} ${R[i].y}L${R[i+1].x} ${R[i+1].y}"/>`}
    s+=`<path class="ul${w.color==='black'&&!on&&!net?' nb':''}" d="${d}"/><path class="wl" d="${d}" stroke="${WC[w.color]||esc(w.color)}"/>`;
    if(on){const r=5/view.z;w.pts.forEach(([x,y],i)=>s+=`<circle class="wp" data-wp="${i}" cx="${x}" cy="${y}" r="${r}"/>`);
      for(const [k,p] of [['a',A],['b',B]])s+=`<rect class="we" data-we="${k}" x="${p.x-r}" y="${p.y-r}" width="${2*r}" height="${2*r}" rx="${r*.3}"/>`}e.g.innerHTML=s}
  for(const [id,e] of WG)if(!seen.has(id)){e.g.remove();WG.delete(id)}
  const sw=WG.get(selW);if(sw&&sw.g.nextSibling)gw.append(sw.g);
  let j='';for(const [k,n] of cnt)if(n>1){const p=I.get(k);j+=`<circle class="jd" cx="${p.x}" cy="${p.y}" r="3.2" fill="var(--sch)"/>`}$('#gj').innerHTML=j;
  drawHL();
  const ctx=lblCtx(I),lseen=new Set();
  for(const p of state.parts){const R=REG[p.type];if(R.kind!=='s'||!R.lbl)continue;const v=(p.attrs?.value??R.def.value)||'',L=lblPos(p,v,ctx),tf={b:'translateX(-50%)',t:'translateX(-50%)',r:'translateY(-50%)',l:'translate(-100%,-50%)',br:'none'}[L.m];
    const key=[L.x,L.y,L.m,L.two,p.id,v].join('|');let e=LG.get(p.id);lseen.add(p.id);if(!e){e={el:document.createElement('div'),key:''};e.el.className='pl';labelsL.append(e.el);LG.set(p.id,e)}
    if(e.key===key)continue;e.key=key;e.el.style.cssText=`left:${L.x}px;top:${L.y}px;transform:${tf};text-align:${L.m==='l'?'right':L.m==='r'||L.m==='br'?'left':'center'}`;e.el.innerHTML=`<b>${esc(p.id)}</b>${v?(L.two?'<br>':' ')+esc(v):''}`}
  for(const [id,e] of LG)if(!lseen.has(id)){e.el.remove();LG.delete(id)}
  drawPreview();drawHover();
  $('#empty').style.display=state.parts.length?'none':'flex';
  $('#sCnt').textContent=`${state.parts.length} parts · ${state.wires.length} wires`;
}
let HL=null;function drawHL(){const g=$('#ghl');if(!g)return;for(const id in RT)RT[id].wrap.classList.remove('hl-e','hl-w');if(!HL){g.innerHTML='';return}const I=index();let h='';const c={error:'e',warn:'w',info:'i'}[HL.level]||'e';
  for(const k of HL.pins){const p=I.get(k);if(p)h+=`<circle class="${c}" cx="${p.x}" cy="${p.y}" r="${7/view.z+2}"/>`}g.innerHTML=h;for(const id of HL.parts)RT[id]?.wrap.classList.add(c==='i'?'hl-w':'hl-'+c)}
function drawPreview(){const pv=$('#pv');if(!wiring){pv.setAttribute('d','');return}const A=index().get(wiring.a);if(!A){pv.setAttribute('d','');return}
  const B=hov&&hov!==wiring.a?index().get(hov):null;pv.setAttribute('d',dstr(route(A,wiring.pts.map(([x,y])=>({x,y})),B||lastW,B?B.d:null)));pv.setAttribute('stroke',WC[state.opt.wc])}
function drawHover(){const hr=$('#hr'),tip=$('#tip');const p=hov&&index().get(hov);if(!p){hr.style.display='none';tip.style.display='none';return}
  hr.style.display='block';hr.setAttribute('cx',p.x);hr.setAttribute('cy',p.y);hr.setAttribute('r',5/view.z+1.5);
  const conn=state.wires.filter(w=>w.a===hov||w.b===hov).length;tip.textContent=`${p.p.id} · ${p.q.label}${p.q.desc?' — '+p.q.desc:''}${conn?` · ${conn} wire${conn>1?'s':''}`:''}`;
  tip.style.display='block';tip.style.left=(p.x*view.z+view.x+12)+'px';tip.style.top=(p.y*view.z+view.y-30)+'px'}
function lblCtx(I){const pins=new Map(),boxes=[];for(const v of I.values()){let a=pins.get(v.p);if(!a)pins.set(v.p,a=[]);a.push(v)}for(const o of state.parts)if(!REG[o.type].bb)boxes.push([o,bbox(o)]);return {pins,boxes}}
function lblPos(p,v,ctx){ctx=ctx||lblCtx(index());
  const b=bbox(p),pins=ctx.pins.get(p)||[],cx=b.x+b.w/2,cy=b.y+b.h/2,W1=(p.id.length+1+String(v).length)*6.4+6,W2=Math.max(p.id.length,String(v).length)*6.4+6,h2=v?26:13;
  const others=ctx.boxes.filter(o=>o[0]!==p).map(o=>o[1]);let strict=1;const clash=(x,y,w,h)=>strict&&others.some(o=>x<o.x+o.w&&x+w>o.x&&y<o.y+o.h&&y+h>o.y);
  const pb=(x0,x1,ey)=>pins.some(q=>Math.abs(q.y-ey)<7&&q.x>x0-4&&q.x<x1+4),pr=(y0,y1,ex)=>pins.some(q=>Math.abs(q.x-ex)<7&&q.y>y0-4&&q.y<y1+4);
  const C=[
    ()=>!pb(cx-W1/2,cx+W1/2,b.y+b.h)&&!clash(cx-W1/2,b.y+b.h+4,W1,13)&&{m:'b',x:cx,y:b.y+b.h+4},
    ()=>!pr(cy-h2/2,cy+h2/2,b.x+b.w)&&!clash(b.x+b.w+6,cy-h2/2,W2,h2)&&{m:'r',x:b.x+b.w+6,y:cy,two:1},
    ()=>!pb(cx+14,cx+14+W1,b.y+b.h)&&!clash(cx+14,b.y+b.h+4,W1,13)&&{m:'br',x:cx+14,y:b.y+b.h+4},
    ()=>!pr(cy-h2/2,cy+h2/2,b.x)&&!clash(b.x-6-W2,cy-h2/2,W2,h2)&&{m:'l',x:b.x-6,y:cy,two:1},
    ()=>!pb(cx-W1/2,cx+W1/2,b.y)&&!clash(cx-W1/2,b.y-18,W1,13)&&{m:'t',x:cx,y:b.y-18}];
  for(const f of C){const r=f();if(r)return r}strict=0;for(const f of C){const r=f();if(r)return r}return {m:'b',x:cx,y:b.y+b.h+4};
}
function refreshSel(){for(const id in RT)RT[id].wrap.classList.toggle('sel',sel.has(id))}
function applyView(){world.style.transform=`translate(${view.x}px,${view.y}px) scale(${view.z})`;let g=20*view.z;while(g<8)g*=2;const gr=$('#grid');if(gr._g!==g){gr._g=g;gr.style.backgroundSize=`${g}px ${g}px`;gr.style.right=gr.style.bottom=-Math.ceil(g*2)+'px'}
  gr.style.transform=`translate(${((view.x%g)+g)%g-g}px,${((view.y%g)+g)%g-g}px)`;$('#zl').textContent=Math.round(view.z*100)+'%';if(view.z!==lastZ){lastZ=view.z;sched()}else drawHover()}
let lastZ=0,wheelT=0;

/* ---------- connectivity ---------- */
let NC=null;
function nets(){const I=index(),ws=state.wires.map(w=>w.a+'|'+w.b).join(',');if(NC&&NC.I===I&&NC.ws===ws)return NC.r;NC={I,ws,r:netsRaw(I)};return NC.r}
function netsRaw(I){
  const par=new Map(),find=k=>{if(!par.has(k))par.set(k,k);let r=k;while(par.get(r)!==r)r=par.get(r);while(par.get(k)!==r){const n=par.get(k);par.set(k,r);k=n}return r},uni=(a,b)=>{a=find(a);b=find(b);if(a!==b)par.set(a,b)};
  const alias=new Map(),holes=new Map();
  for(const [k,v] of I){find(k);const R=REG[v.p.type];
    if(R.kind==='w'||R.mod){const base=v.p.id+'|'+v.q.name.split('.')[0];if(alias.has(base))uni(k,alias.get(base));else alias.set(base,k)}
    if(R.bb){const c=`${Math.round(v.x/6)},${Math.round(v.y/6)}`;if(!holes.has(c))holes.set(c,[]);holes.get(c).push(k);
      const m=v.q.name.match(/^(\d+)([tb])\.\w$/),r=v.q.name.match(/^([tb][np])\.\d+$/);const g=m?`${v.p.id}|${m[1]}${m[2]}`:r?`${v.p.id}|${r[1]}`:null;
      if(g){if(alias.has(g))uni(k,alias.get(g));else alias.set(g,k)}}
    if(R.net)uni(k,'@'+R.net({...R.def,...v.p.attrs}))}
  if(holes.size)for(const [k,v] of I){if(REG[v.p.type].bb)continue;const cx=Math.round(v.x/6),cy=Math.round(v.y/6);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const h of holes.get(`${cx+i},${cy+j}`)||[]){const o=I.get(h);if(Math.hypot(o.x-v.x,o.y-v.y)<3.2)uni(k,h)}}
  for(const w of state.wires)if(I.has(w.a)&&I.has(w.b))uni(w.a,w.b);
  const groups=new Map();for(const k of par.keys()){const r=find(k);if(!groups.has(r))groups.set(r,{keys:[],glob:null});const g=groups.get(r);if(k[0]==='@')g.glob=k.slice(1);else g.keys.push(k)}
  const list=[],of=new Map();let n=1;
  for(const g of groups.values()){if(!g.keys.length)continue;const parts=new Set(g.keys.map(k=>split(k)[0]));
    const real=g.keys.filter(k=>!REG[I.get(k).p.type].virt&&!REG[I.get(k).p.type].bb);
    let name=g.glob;if(!name){const bk=g.keys.find(k=>REG[I.get(k).p.type].board);name=bk?bk.replace(/\.\d+$/,''):null}
    const net={name:name||'',keys:g.keys,real,glob:!!g.glob,show:parts.size>1&&real.length>0};
    for(const k of g.keys)of.set(k,net);if(net.show){if(!net.name)net.name='N$'+n++;list.push(net)}}
  list.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
  return {list,of};
}

/* ---------- history & persistence ---------- */
function commit(){const s=JSON.stringify(state);if(s===hist[hi])return;if(SIM.on&&SIM.sig!==JSON.stringify([state.parts,state.wires]))SIM.stale=true;hist=hist.slice(0,hi+1);hist.push(s);if(hist.length>200)hist.shift();hi=hist.length-1;persist(s);btns();side();checkSoon()}
function restore(s){state=JSON.parse(s);sync();btns();persist(s);checkSoon();const c=$('#code');if(c&&c.value!==(state.code||'')){c.value=state.code||'';gutter()}}
function undo(){if(hi>0){hi--;restore(hist[hi])}}
function redo(){if(hi<hist.length-1){hi++;restore(hist[hi])}}
function btns(){$('#bUndo').disabled=hi<=0;$('#bRedo').disabled=hi>=hist.length-1;$('#bRot').disabled=!sel.size;$('#bDel').disabled=!sel.size&&!selW&&!selWs.size}
function newId(pre){const used=new Set(state.parts.map(p=>p.id));let i=1;while(used.has(pre+i))i++;return pre+i}
const wid=()=>'w'+Math.random().toString(36).slice(2,9);

