/* Top bar, toasts / tooltips / theme, the AI assistant chat, the guided tour, circuit check and designs. */
/* ---------- top bar ---------- */
/* same rule as the keyboard: no circuit edits while the simulation runs */
const simLock=f=>(...a)=>{if(typeof SIM!=='undefined'&&SIM.on){$('#sMode').textContent='Stop the simulation to edit the circuit';toast('Stop the simulation to edit the circuit.');return}return f(...a)};
$('#bUndo').onclick=simLock(undo);$('#bRedo').onclick=simLock(redo);$('#bRot').onclick=simLock(rotSel);$('#bDel').onclick=simLock(delSel);$('#bFit').onclick=fit;
/* phones: Inspector, Help and Theme go in the first toolbar row instead of the end of a scrolling strip */
{const mq=matchMedia('(max-width:600px)'),home=$('#bTheme').parentNode;
 const place=()=>{if(mq.matches){let after=$('#bDes');for(const id of ['bSide','bHelp','bTheme']){const b=$('#'+id);after.after(b);after=b}}
   else for(const id of ['bTheme','bHelp','bSide'])home.append($('#'+id))};
 const strips=()=>[$('.top'),...$$('.top .grp')];
 const fade=()=>strips().forEach(g=>g.classList.toggle('more',g.scrollWidth-g.scrollLeft-g.clientWidth>2));
 strips().forEach(g=>g.addEventListener('scroll',fade,{passive:true}));addEventListener('resize',fade);
 mq.addEventListener('change',()=>{place();fade()});place();requestAnimationFrame(fade)}
$('#bZi').onclick=()=>zoomAt(1.2,stage.clientWidth/2,stage.clientHeight/2);$('#bZo').onclick=()=>zoomAt(1/1.2,stage.clientWidth/2,stage.clientHeight/2);
$('#pname').onchange=()=>{state.name=$('#pname').value.trim().slice(0,80)||'Untitled circuit';commit()};
$('#bLib').onclick=()=>{$('#lib').classList.toggle('open');$('#side').classList.remove('open');requestAnimationFrame(()=>$$('.pv .sc').forEach(fitPv))};
$('#bSide').onclick=()=>{$('#side').classList.toggle('open');$('#lib').classList.remove('open')};
new ResizeObserver(()=>sched()).observe(stage);
window.cbPins=()=>[...index()].map(([k,v])=>[k,Math.round(v.x*10)/10,Math.round(v.y*10)/10]);

/* ---------- toasts, tooltips, theme ---------- */
function toast(msg,kind='info',ms=4500){const t=document.createElement('div');t.className='toast '+kind;t.textContent=msg;$('#toasts').append(t);setTimeout(()=>{t.classList.add('out');setTimeout(()=>t.remove(),320)},ms)}
{const TT=$('#tt');let tm=0,pt='mouse';
 /* a tap also fires mouseover: no hover tooltips for touch, they would stick on screen */
 document.addEventListener('pointerover',e=>{pt=e.pointerType},true);document.addEventListener('pointerdown',e=>{pt=e.pointerType},true);
 document.addEventListener('mouseover',e=>{const el=e.target.closest&&e.target.closest('[data-tip]');clearTimeout(tm);if(!el||pt==='touch'){TT.style.display='none';return}
  tm=setTimeout(()=>{const [l,k]=el.dataset.tip.split('|');TT.innerHTML=esc(l)+(k?`<kbd>${esc(k)}</kbd>`:'');TT.style.display='block';const r=el.getBoundingClientRect(),w=TT.offsetWidth,h=TT.offsetHeight;
   let x=Math.max(6,Math.min(innerWidth-w-6,r.left+r.width/2-w/2)),y=r.bottom+8;if(y+h>innerHeight-6)y=r.top-h-8;TT.style.left=x+'px';TT.style.top=y+'px'},380)});
 document.addEventListener('pointerdown',()=>{clearTimeout(tm);TT.style.display='none'},true)}
const effTheme=()=>document.documentElement.dataset.theme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
function setTheme(t,save=true){document.documentElement.dataset.theme=t;if(save)try{localStorage.setItem('cb-theme',t)}catch(e){}const b=$('#bTheme');b.textContent=t==='dark'?'☀':'☾';b.dataset.tip=t==='dark'?'Switch to light mode':'Switch to dark mode'}
try{const t=localStorage.getItem('cb-theme');if(t)setTheme(t,false);else setTheme(effTheme(),false),document.documentElement.removeAttribute('data-theme')}catch(e){}
$('#bTheme').onclick=()=>setTheme(effTheme()==='dark'?'light':'dark');

/* ---------- AI assistant (optional Python server) ---------- */
const AI={base:'',status:'unknown',model:'',note:'',busy:false,chat:[]};
const aiDefault=()=>/^https?:$/.test(location.protocol)&&location.hostname&&!/claude|anthropic|usercontent/.test(location.hostname)?'':'http://localhost:8000';
try{AI.chat=JSON.parse(localStorage.getItem('cb-ai-chat')||'[]');const u=localStorage.getItem('cb-ai-url');AI.base=u!=null?u:aiDefault()}catch(e){AI.base=aiDefault()}
const aiSave=()=>{try{localStorage.setItem('cb-ai-chat',JSON.stringify(AI.chat.slice(-40)))}catch(e){}};
/* optional access token, for a server started with API_TOKEN set (asked for once, kept in this browser) */
function apiHeaders(){const h={'Content-Type':'application/json'};try{const t=localStorage.getItem('cb-api-token');if(t)h['X-API-Token']=t}catch(e){}return h}
function askToken(){const t=prompt('This server needs an access token (API_TOKEN in the server .env). Enter it to continue:','');if(t&&t.trim()){try{localStorage.setItem('cb-api-token',t.trim())}catch(e){}return true}return false}
async function aiFetch(path,body,ms,method,retry=true){const c=new AbortController(),t=setTimeout(()=>c.abort(),ms);
  try{const r=await fetch(AI.base.replace(/\/$/,'')+path,body||method?{method:method||'POST',headers:apiHeaders(),body:body?JSON.stringify(body):undefined,signal:c.signal}:{headers:apiHeaders(),signal:c.signal});
    if(r.status===401&&retry&&askToken()){clearTimeout(t);return aiFetch(path,body,ms,method,false)}
    const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.detail||j.error||('server error '+r.status));return j}
  catch(e){throw new Error(e.name==='AbortError'?'timed out':e.message==='Failed to fetch'?'network error — server not reachable':e.message)}finally{clearTimeout(t)}}
function aiUI(){$('#aiDot').className='dot '+AI.status;$('#bAI').dataset.tip=AI.status==='online'?'AI assistant · '+AI.model:'AI assistant (not connected — click for setup)';if(tab==='ai')side()}
async function aiCheck(){AI.status='checking';aiUI();try{const j=await aiFetch('/api/health',null,4000);AI.status=j.ok?'online':'offline';AI.model=j.model||'';AI.tools=j.tools||[];AI.vision=!!j.vision;AI.note=j.configured===false?(j.llm_error?'The server is running, but: '+j.llm_error:'The server is running but the LLM key looks missing'+(j.missing&&j.missing.length?': '+j.missing.join(', '):'')+'. Set it in the server .env file.'):''}catch(e){AI.status='offline';AI.note=''}aiUI()}
const TOOLNAME={web_search:'Searched',read_webpage:'Read',find_images:'Image search',view_image:'Looked at image',browser_navigate:'Opened',browser_snapshot:'Read page',browser_click:'Clicked',search_parts:'Parts',get_part_pins:'Pins',get_current_diagram:'Read circuit',create_custom_module:'Made module',create_diagram:'Built circuit',check_circuit:'Checked circuit',get_part_specs:'Specs',save_part_specs:'Saved specs',write_code:'Wrote code',ask_user:'Asked you',read_code:'Read code',replace_lines:'Replaced lines',insert_lines:'Inserted lines',delete_lines:'Deleted lines',replace_text:'Replaced text',rewrite_code:'Rewrote sketch',compile_code:'Compiled'};
const TOOLRUN={web_search:'Searching the web',read_webpage:'Reading a page',find_images:'Looking for pinout images',view_image:'Looking at an image',browser_navigate:'Opening a page',browser_snapshot:'Reading the page',browser_click:'Clicking',browser_wait_for:'Waiting for the page',browser_navigate_back:'Going back',
  search_parts:'Looking up parts',get_part_pins:'Checking pin names',get_current_diagram:'Reading your circuit',create_custom_module:'Making a custom module',create_diagram:'Building the circuit',check_circuit:'Checking the circuit',get_part_specs:'Reading part specs',save_part_specs:'Saving specs',write_code:'Writing and compiling the sketch',ask_user:'Asking you a question',read_code:'Reading the sketch',replace_lines:'Editing lines',insert_lines:'Inserting lines',delete_lines:'Deleting lines',replace_text:'Editing the sketch',rewrite_code:'Rewriting the sketch',compile_code:'Compiling'};
/* streamed agent call: POST, then read server-sent events off the response body */
async function aiStream(body,on,signal,retry=true){const r=await fetch(AI.base.replace(/\/$/,'')+'/api/chat/stream',{method:'POST',headers:apiHeaders(),body:JSON.stringify(body),signal}).catch(e=>{throw new Error(e.name==='AbortError'?'stopped':'network error — server not reachable')});
  if(r.status===401&&retry&&askToken())return aiStream(body,on,signal,false);
  if(r.status===404||r.status===405){const j=await aiFetch('/api/chat',body,180000);on({type:'done',...j});return j}/* older server without streaming */
  if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error(j.detail||'server error '+r.status)}
  const rd=r.body.getReader(),dec=new TextDecoder();let buf='',done=null;
  for(;;){let c;try{c=await rd.read()}catch(e){throw new Error(e.name==='AbortError'?'stopped':'connection lost')}if(c.done)break;buf+=dec.decode(c.value,{stream:true});let i;
    while((i=buf.indexOf('\n\n'))>=0){const blk=buf.slice(0,i);buf=buf.slice(i+2);const data=blk.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');if(!data)continue;
      let ev;try{ev=JSON.parse(data)}catch(e){continue}if(ev.type==='error')throw new Error(ev.error);on(ev);if(ev.type==='done')done=ev}}
  if(!done)throw new Error('the server closed the connection early');return done}
/* live state of a running reply: steps with spinners, streamed text, elapsed time */
function liveNew(){return {items:[],text:'',t0:Date.now(),status:'Thinking'}}
function liveEv(L,ev){if(ev.type==='status')L.status=ev.text;
  else if(ev.type==='turn'){if(L.text.trim())L.items.push({k:'th',label:L.text.trim()});L.text=''}
  else if(ev.type==='token')L.text+=ev.text;
  else if(ev.type==='tool_start'){if(L.text.trim()){L.items.push({k:'th',label:L.text.trim()})}L.text='';L.items.push({k:'run',id:ev.id,tool:ev.tool,arg:ev.arg});L.status=TOOLRUN[ev.tool]||ev.tool}
  else if(ev.type==='tool_end'){const it=L.items.find(x=>x.id===ev.id);if(it){it.k='ok';it.res=ev.result}L.status='Thinking'}}
function liveHTML(L){const s=Math.round((Date.now()-L.t0)/1000),run=L.items.some(x=>x.k==='run');
  return `<div class="lv-h"><span class="dot checking"></span>${esc(L.text&&!run?'Writing':L.status)}… · ${s}s</div>`+(L.items.length?`<ol>${L.items.map(x=>x.k==='th'?`<li class="th"><span class="ic"></span><span>${esc(x.label.slice(0,240))}</span></li>`:
    `<li class="${x.k}"><span class="ic"></span><span>${esc((x.k==='run'?TOOLRUN[x.tool]:TOOLNAME[x.tool])||x.tool)}${x.arg?` <small>${esc(String(x.arg).replace(/^https?:\/\//,'').slice(0,90))}</small>`:''}${x.res&&x.k==='ok'&&/^(Not |Error|No match|Unknown)/.test(x.res)?`<small style="color:#c27a00">${esc(x.res.slice(0,140))}</small>`:''}</span></li>`).join('')}</ol>`:'')+
    `<div class="txt">${L.text?fmtMsg(L.text,'<span class="caret"></span>'):''}</div>`}
/* just the step list of a finished run (for a log the user can open afterwards) */
function liveSteps(L){const d=document.createElement('div');d.innerHTML=liveHTML(L);d.querySelector('.lv-h')?.remove();d.querySelector('.txt')?.remove();return d.innerHTML}
let liveT=0;function liveTick(){const el=$('#aiLive');if(el&&AI.live){el.innerHTML=liveHTML(AI.live);const c=$('#chat');if(c&&c.scrollHeight-c.scrollTop-c.clientHeight<120)c.scrollTop=c.scrollHeight}}
/* shorten text at a word boundary without leaving half a **bold** or `code` marker behind */
function clipMsg(t,n){t=String(t||'');if(t.length<=n)return t;let c=t.slice(0,n);const sp=c.lastIndexOf(' ');if(sp>n*.6)c=c.slice(0,sp);
  if((c.match(/\*\*/g)||[]).length%2)c=c.slice(0,c.lastIndexOf('**'))+c.slice(c.lastIndexOf('**')+2);
  if((c.match(/`/g)||[]).length%2)c=c.slice(0,c.lastIndexOf('`'))+c.slice(c.lastIndexOf('`')+1);return c.trimEnd()+'…'}
/* ---------- Markdown for AI replies ----------
   Escapes everything first, then adds a safe subset: headings, lists (nested), code blocks, tables, quotes, rules,
   links (http/https only), bold, italic, strike, inline code. Tolerates half-streamed text (an open ``` shows as code). */
function mdInline(s){const H=[],keep=h=>'\u0001'+(H.push(h)-1)+'\u0001',link=(u,t)=>keep(`<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>`);
  s=String(s).replace(/`([^`\n]+)`/g,(m,c)=>keep('<code>'+esc(c)+'</code>'))
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,(m,t,u)=>link(u,esc(t)))
    .replace(/\bhttps?:\/\/[^\s<>()"'`]+/g,u=>{const m=u.match(/[.,;:!?*_]+$/),tail=m?m[0]:'';u=u.slice(0,u.length-tail.length);return link(u,esc(u))+tail});
  s=esc(s).replace(/\*\*(?=\S)(.+?)\*\*/g,'<b>$1</b>').replace(/(^|\W)__(?=\S)(.+?)__(?!\w)/g,'$1<b>$2</b>').replace(/~~(?=\S)(.+?)~~/g,'<s>$1</s>')
    .replace(/(^|[^\w*])\*(?=[^\s*])(.+?)\*(?![\w*])/g,'$1<i>$2</i>').replace(/(^|\W)_(?=[^\s_])(.+?)_(?!\w)/g,'$1<i>$2</i>');
  return s.replace(/\u0001(\d+)\u0001/g,(m,i)=>H[+i])}
const MD={fence:/^\s*(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/,li:/^(\s*)([-*+•]|\d{1,3}[.)])\s+(.*)$/,h:/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/,hr:/^\s{0,3}([-*_])(\s*\1){2,}\s*$/,q:/^\s{0,3}>\s?(.*)$/};
const mdCells=l=>l.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(c=>c.trim());
const mdSep=l=>/[|-]/.test(l)&&l.includes('-')&&mdCells(l).every(c=>/^:?-+:?$/.test(c));
const mdTable=(L,i)=>L[i].includes('|')&&i+1<L.length&&mdSep(L[i+1]);
const mdStart=(L,i)=>MD.fence.test(L[i])||MD.h.test(L[i])||MD.hr.test(L[i])||MD.q.test(L[i])||MD.li.test(L[i])||mdTable(L,i);
function mdList(L,i){const ind=n=>n.replace(/\t/g,'    ').length,m0=L[i].match(MD.li),base=ind(m0[1]),ord=/\d/.test(m0[2]),items=[];let cur=null;
  while(i<L.length){const l=L[i],m=l.match(MD.li);
    if(!l.trim()){let j=i+1;while(j<L.length&&!L[j].trim())j++;if(j>=L.length)break;const n=L[j].match(MD.li);
      if(n&&ind(n[1])>=base||!n&&ind(L[j].match(/^\s*/)[0])>base){i=j;if(cur)cur.loose=1;continue}break}
    if(m){const d=ind(m[1]);if(d<base)break;
      if(d>base+1){const [h,ni]=mdList(L,i);if(cur)cur.sub+=h;i=ni;continue}
      if(/\d/.test(m[2])!==ord)break;
      items.push(cur={t:[m[3]],sub:'',n:parseInt(m[2])});i++;continue}
    if(ind(l.match(/^\s*/)[0])>base&&cur||cur&&!mdStart(L,i)&&!cur.sub){cur.t.push(l.trim());i++;continue}
    break}
  const st=ord&&items[0]&&items[0].n!==1?` start="${items[0].n}"`:'';
  return [`<${ord?'ol':'ul'}${st}>`+items.map(x=>`<li>${x.t.map(mdInline).join('<br>')}${x.sub}</li>`).join('')+`</${ord?'ol':'ul'}>`,i]}
function fmtMsg(t,tail=''){const L=String(t??'').replace(/\r\n?/g,'\n').split('\n'),out=[];let i=0;
  while(i<L.length){const l=L[i];let m;
    if(!l.trim()){i++;continue}
    if(m=l.match(MD.fence)){const end=[];i++;while(i<L.length&&!new RegExp('^\\s*'+m[1][0]+'{'+m[1].length+',}\\s*$').test(L[i]))end.push(L[i++]);i++;
      out.push(`<pre><code${m[2]?` data-lang="${esc(m[2])}"`:''}>${esc(end.join('\n'))}</code></pre>`);continue}
    if(m=l.match(MD.h)){const n=m[1].length;out.push(`<h${Math.min(6,n+3)}>${mdInline(m[2])}</h${Math.min(6,n+3)}>`);i++;continue}
    if(MD.hr.test(l)){out.push('<hr>');i++;continue}
    if(MD.q.test(l)){const q=[];while(i<L.length&&L[i].trim()&&(m=L[i].match(MD.q)))q.push(m[1]),i++;out.push(`<blockquote>${fmtMsg(q.join('\n'),'',1)}</blockquote>`);continue}
    if(mdTable(L,i)){const hd=mdCells(L[i]),al=mdCells(L[i+1]).map(c=>c.endsWith(':')?(c.startsWith(':')?'center':'right'):''),rows=[];i+=2;
      while(i<L.length&&L[i].trim()&&L[i].includes('|'))rows.push(mdCells(L[i++]));
      const td=(tag,c,k)=>`<${tag}${al[k]?` style="text-align:${al[k]}"`:''}>${mdInline(c||'')}</${tag}>`;
      out.push(`<div class="md-tw"><table><thead><tr>${hd.map((c,k)=>td('th',c,k)).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${hd.map((_,k)=>td('td',r[k],k)).join('')}</tr>`).join('')}</tbody></table></div>`);continue}
    if(MD.li.test(l)){const [h,ni]=mdList(L,i);out.push(h);i=ni;continue}
    const p=[];while(i<L.length&&L[i].trim()&&(!p.length||!mdStart(L,i)))p.push(L[i++].trim());out.push(`<p>${p.map(mdInline).join('<br>')}</p>`)}
  if(tail){const k=out.length-1;if(k>=0&&/<\/(p|li|h\d)>(<\/[uo]l>)*$/.test(out[k]))out[k]=out[k].replace(/(<\/(?:p|li|h\d)>(?:<\/[uo]l>)*)$/,tail+'$1');else out.push(tail)}
  return arguments[2]?out.join(''):`<div class="md">${out.join('')}</div>`}
function aiTab(){const on=AI.status==='online',hosted=/claude|anthropic|usercontent/.test(location.hostname);
  return `<h2>AI assistant</h2><div class="sub" style="display:flex;align-items:center;flex-wrap:wrap"><span class="dot ${AI.status}"></span>${on?'Connected · '+esc(AI.model):AI.status==='checking'?'Checking the server…':'Not connected'}<button class="lnk" data-act="aicheck" data-tip="Check the server again">Retry</button></div>
  ${!on&&AI.status!=='checking'?`<div class="card2"><b>The designer works fully without AI.</b> To chat with the assistant, run the Python server:<ol><li><code>cd circuit-agent</code></li><li><code>pip install -r requirements.txt</code></li><li>Copy <code>.env.example</code> to <code>.env</code> and set <code>LLM_MODEL</code> and its key</li><li><code>python server.py</code></li><li>Open <code>http://localhost:8000</code></li></ol>${hosted?'<p style="margin:6px 0 0">This hosted copy can\'t reach a server on your computer, so use the copy the Python server opens.</p>':''}</div>`:''}
  ${on&&AI.tools&&AI.tools.length?`<p class="note" style="margin-top:-6px">Can use: ${[AI.tools.includes('web_search')&&'web search',AI.tools.includes('read_webpage')&&'page reader',AI.tools.includes('view_image')&&'image viewer',AI.tools.some(t=>t.startsWith('browser_'))&&'headless browser'].filter(Boolean).join(', ')}</p>`:''}
  ${AI.note?`<p class="note" style="color:#c27a00">${esc(AI.note)}</p>`:''}
  <div class="chat" id="chat">${AI.chat.length?AI.chat.map((m,mi)=>`<div class="msg ${m.role}">${fmtMsg(m.content)}${m.q&&mi===AI.chat.length-1&&!AI.busy?qHTML(m.q,'ai'):''}${m.steps&&m.steps.length?`<div class="steps">${m.steps.map(s=>`<span>${esc(TOOLNAME[s.tool]||s.tool)}${s.arg?' · '+esc(String(s.arg).replace(/^https?:\/\//,'').slice(0,48)):''}</span>`).join('')}</div>`:''}</div>`).join(''):'<p class="note">Try: “ESP32-C3 with a BME280 on I2C and a relay on GPIO3”, “add an LED with a 220 Ω resistor on GPIO4”, or “make a custom module for an MH-Z19B CO2 sensor”.</p>'}${AI.busy?`<div class="msg assistant live" id="aiLive">${AI.live?liveHTML(AI.live):''}</div>`:''}</div>
  <div class="f"><textarea id="aiIn" rows="3" placeholder="Describe a circuit, or ask for a change… (Enter to send)" ${AI.busy?'disabled':''} aria-label="Message to the AI"></textarea></div>
  <div class="row">${AI.busy?'<button class="tb danger" data-act="aistop" data-tip="Stop the assistant; nothing is changed">Stop</button>':'<button class="tb pri" data-act="aisend" data-tip="Send|Enter">Send</button>'}<button class="tb" data-act="aiclear" data-tip="Forget this conversation">Clear chat</button></div>
  <details><summary class="note" style="cursor:pointer">Server settings</summary><div class="f" style="margin-top:6px"><label for="aiUrl">Server URL (blank = the server that opened this page)</label><input id="aiUrl" value="${esc(AI.base)}" placeholder="http://localhost:8000"></div><button class="tb" data-act="aiurl">Save and reconnect</button></details>`}
let CAT=null;
function getCatalog(){const n=Object.keys(REG).length;if(CAT&&CAT.n===n)return CAT.d;const d={};
  for(const R of Object.values(REG)){let pins=[];try{if(R.kind==='s')pins=R.draw({...R.def}).pins.map(p=>p[0]);else if(customElements.get(R.tag)){const el=document.createElement(R.tag);for(const [k,v] of Object.entries(R.def))el.setAttribute(k,v);pins=(el.pinInfo||[]).map(p=>p.name)}}catch(e){}
    d[R.type]={name:R.name,category:R.cat,board:!!R.board,pins,options:Object.fromEntries((R.props||[]).filter(p=>p[2]==='sel').map(p=>[p[0],p[3]]))}}
  CAT={n,d};return d}
const diagramSummary=()=>({name:state.name,parts:state.parts.map(p=>({id:p.id,type:p.type,attrs:p.attrs})),wires:state.wires.map(w=>({a:w.a,b:w.b,color:w.color})),nets:checkPayload().nets,pcb_parts:typeof pcbPayload==='function'?pcbPayload().parts:undefined});
async function aiSend(text){if(AI.busy)return;AI.chat.push({role:'user',content:text});AI.busy=true;if(tab!=='ai'){tab='ai';$$('.tabs button').forEach(x=>x.setAttribute('aria-selected',x.dataset.t==='ai'))}side();
  try{if(AI.status!=='online')await aiCheck();if(AI.status!=='online')throw new Error('AI server not connected');
    /* tell the model what each earlier reply really changed, so it never copies a bare "Done!" without calling the tools */
    const hist=AI.chat.slice(0,-1).filter(m=>m.role!=='error').slice(-12).map(m=>m.role==='assistant'&&m.did?{role:m.role,content:m.content+`

[app note: ${m.did.length?'applied — '+m.did.join('; '):'no changes were made to the circuit or code'}]`}:{role:m.role,content:m.content});
    AI.live=liveNew();AI.ctrl=new AbortController();side();clearInterval(liveT);liveT=setInterval(liveTick,1000);
    const j=await aiStream({message:text,mode:'chat',history:hist,catalog:getCatalog(),diagram:diagramSummary()},ev=>{liveEv(AI.live,ev);liveTick()},AI.ctrl.signal);
    const did=applyActions(j.actions||[]);AI.chat.push({role:'assistant',content:j.reply||AI.live.text.trim()||'(no reply)',steps:(j.steps||[]).slice(0,16),q:qOf(j.actions),did})}
  catch(e){if(e.message==='stopped')AI.chat.push({role:'error',content:'Stopped. Your circuit is unchanged.'});
    else{AI.chat.push({role:'error',content:'Could not reach the AI: '+e.message+'. Your circuit is unchanged.'});toast('AI assistant: '+e.message,'err');if(/network|timed out|connection/.test(e.message)){AI.status='offline';aiUI()}}}
  finally{clearInterval(liveT);AI.busy=false;AI.live=null;AI.ctrl=null;aiSave();side();setTimeout(()=>$('#aiIn')?.focus(),30)}}
function saveLib(){try{localStorage.setItem('circuit-bench-mods',JSON.stringify(LIB))}catch(e){}}
function applyActions(acts){const did=[];let code=null;
  for(const a of acts)if(a.type==='code'&&typeof a.code==='string'){code=a.code;openDock();did.push('wrote the sketch (press ▶ Run)')}
  /* the sketch goes in with the circuit, so one Undo reverts the whole AI change */
  const putCode=()=>{if(code==null)return;$('#code').value=code;state.code=code;gutter()};
  for(const a of acts)if(a.type==='specs'&&a.part_type){CK.specs[a.part_type]=a.spec;did.push(`saved specs for ${a.part_type} (unverified)`)}
  for(const a of acts)if(a.type==='module'&&a.module&&/^custom-[\w-]+$/.test(a.module.type||'')){const d={...a.module,custom:1};LIB[d.type]=d;saveLib();state.mods={...(state.mods||{}),[d.type]:d};regMod(d);did.push(`created module “${d.name}”`)}
  for(const a of acts)if(a.type==='pcb'&&a.pcb_svg){setTimeout(()=>pcbShow(a),0);did.push('generated a PCB layout (opened in the PCB window)')}
  if(did.length)buildLib();
  const dg=acts.filter(a=>a.type==='diagram').pop();
  if(dg){const ok=(dg.parts||[]).filter(p=>REG[p.type]&&/^[A-Za-z][\w-]*$/.test(p.id||''));
    const np=ok.map(p=>({id:p.id,type:p.type,x:Number.isFinite(p.x)?p.x:null,y:Number.isFinite(p.y)?p.y:null,rot:+p.rot||0,attrs:{...REG[p.type].def,...(p.attrs||{})}}));
    const nw=(dg.wires||[]).filter(w=>typeof w.a==='string'&&typeof w.b==='string').map(w=>({id:wid(),a:w.a,b:w.b,color:WC[w.color]?w.color:'green',pts:[]}));
    /* keep the user's layout: parts that already exist keep their position and rotation, wires that already exist keep their bends */
    const oldP=new Map(state.parts.map(p=>[p.id,p])),wk=w=>[w.a,w.b].sort().join('|'),oldW=new Map(state.wires.map(w=>[wk(w),w]));
    for(const p of np){const o=oldP.get(p.id);if(o&&o.type===p.type){p.x=o.x;p.y=o.y;p.rot=o.rot}}
    for(const w of nw){const o=oldW.get(wk(w));if(o&&Array.isArray(o.pts))w.pts=o.pts.map(q=>[...q])}
    if(dg.replace===false){const ex=new Set(state.parts.map(p=>p.id));state.parts.push(...np.filter(p=>!ex.has(p.id)));state.wires.push(...nw)}else state={...state,name:dg.name||state.name,parts:np,wires:nw};
    const un=np.filter(p=>p.x==null||p.y==null);un.forEach(p=>{p.x=0;p.y=0});sel.clear();selWs.clear();selW=null;sync();
    setTimeout(()=>{putCode();autoLayout(un);commit();fit();side()},550);did.push(dg.replace===false?'added parts to the circuit':'built the circuit')}
  else if(code!=null)setTimeout(()=>{putCode();commit()},550);
  else if(did.length)commit();
  if(did.length)toast('AI '+did.join(' and ')+'. Undo reverts it.','ok',6000);return did}
function autoLayout(list){if(!list.length)return;const placed=state.parts.filter(p=>!list.includes(p));let x0=0,y0=0;
  if(placed.length){let mx=-1e9,my=1e9;for(const p of placed){const b=bbox(p);mx=Math.max(mx,b.x+b.w);my=Math.min(my,b.y)}x0=mx+100;y0=my}
  const sz=p=>{const g=RT[p.id]?.g;return g?((p.rot||0)%180?{w:g.h,h:g.w}:{w:g.w,h:g.h}):{w:120,h:80}};
  const boards=list.filter(p=>REG[p.type].board),rest=list.filter(p=>!REG[p.type].board);let y=y0,bw=0;
  for(const p of boards){const s=sz(p);p.x=snapV(x0);p.y=snapV(y);y+=s.h+70;bw=Math.max(bw,s.w)}
  const maxH=Math.max(420,y-y0);let x=x0+(bw?bw+160:0),cy=y0,cw=0;
  for(const p of rest){const s=sz(p);if(cy>y0&&cy+s.h>y0+maxH){x+=cw+120;cy=y0;cw=0}p.x=snapV(x);p.y=snapV(cy);cy+=s.h+60;cw=Math.max(cw,s.w)}
  for(const p of list)if(RT[p.id])place(p,RT[p.id]);dirty=true;sched()}
$('#bAI').onclick=()=>{tab='ai';$$('.tabs button').forEach(x=>x.setAttribute('aria-selected',x.dataset.t==='ai'));side();if(innerWidth<=900){$('#side').classList.add('open');$('#lib').classList.remove('open')}if(AI.status!=='online')aiCheck();setTimeout(()=>$('#aiIn')?.focus(),50)};

/* ---------- guided tour ---------- */
const ICO={code:'<svg viewBox="0 0 120 120" width="70%"><rect x="12" y="20" width="96" height="80" rx="8" fill="#101113"/><path d="M40 48l-12 12 12 12M80 48l12 12-12 12M66 42l-12 36" stroke="#d7f7d0" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="96" cy="32" r="5" fill="#22a559"/></svg>',parts:'<svg viewBox="0 0 120 120" width="70%"><rect x="14" y="22" width="40" height="34" rx="4" fill="#1c4f9c"/><rect x="66" y="22" width="40" height="34" rx="4" fill="#5a2d91"/><rect x="14" y="66" width="40" height="34" rx="4" fill="#1f6f3a"/><path d="M70 83h32M86 67v32" stroke="#ff4f00" stroke-width="6" stroke-linecap="round"/></svg>',
 wire:'<svg viewBox="0 0 120 120" width="70%"><circle cx="20" cy="30" r="7" fill="#d6b04c"/><circle cx="100" cy="90" r="7" fill="#d6b04c"/><path d="M20 30H60V90H100" fill="none" stroke="#16a34a" stroke-width="5" stroke-linejoin="round"/><circle cx="60" cy="60" r="6" fill="none" stroke="#ff4f00" stroke-width="3"/><path d="M68 60h22M82 52l8 8-8 8" fill="none" stroke="#ff4f00" stroke-width="3"/></svg>',
 edit:'<svg viewBox="0 0 120 120" width="70%"><rect x="20" y="30" width="56" height="44" rx="5" fill="#5a2d91" stroke="#ff4f00" stroke-width="3"/><circle cx="92" cy="40" r="10" fill="#1e7a3c"/><circle cx="92" cy="68" r="10" fill="#b8322a"/><circle cx="92" cy="96" r="10" fill="#1c4f9c"/></svg>',
 check:'<svg viewBox="0 0 120 120" width="70%"><rect x="20" y="20" width="80" height="80" rx="6" fill="none" stroke="currentColor" stroke-width="4"/><path d="M34 44h52M34 60h52M34 76h30" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>',
 mod:'<svg viewBox="0 0 120 120" width="70%"><rect x="22" y="26" width="76" height="60" rx="5" fill="#1c4f9c"/><rect x="50" y="36" width="20" height="20" fill="#c9ccd1"/><g fill="#d6b04c">'+[34,48,62,76,90].map(x=>`<circle cx="${x-4}" cy="78" r="4"/>`).join('')+'</g></svg>',
 ai:'<svg viewBox="0 0 120 120" width="70%"><rect x="16" y="24" width="70" height="40" rx="10" fill="currentColor" opacity=".85"/><rect x="40" y="58" width="66" height="36" rx="10" fill="#ff4f00"/><path d="M30 64l-6 14 18-10" fill="currentColor" opacity=".85"/></svg>',
 save:'<svg viewBox="0 0 120 120" width="70%"><path d="M60 20v56M38 54l22 22 22-22" fill="none" stroke="#ff4f00" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M24 80v16h72V80" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/></svg>'};

/* ---------- circuit check (server: datasheet specs; offline: basic rules) ---------- */
const CK={res:null,busy:false,src:'',stale:true,specs:{},sel:-1,t:0};
function checkPayload(){const N=nets(),parts=state.parts.filter(p=>!REG[p.type].bb&&!REG[p.type].virt).map(p=>({id:p.id,type:p.type,attrs:p.attrs||{},board:!!REG[p.type].board,pins:(RT[p.id]?.g?.pins||[]).map(q=>q.name)})),ids=new Set(parts.map(p=>p.id));
  return {parts,nets:N.list.map(n=>({name:n.name,global:n.glob,keys:n.keys.filter(k=>ids.has(split(k)[0]))})).filter(n=>n.keys.length)}}
function checkSoon(){CK.stale=true;clearTimeout(CK.t);if(tab==='chk'||CK.res)CK.t=setTimeout(()=>runCheck(true),600)}
async function runCheck(quiet){if(CK.busy)return;const body=checkPayload();
  if(AI.status!=='online'||!CK.res){CK.res=localCheck(body);CK.src='local';CK.stale=false;ckDone()}/* instant answer; the server's fuller check replaces it */
  if(AI.status!=='online')return;CK.busy=true;if(tab==='chk')side();
  try{CK.res=await aiFetch('/api/check',body,4000);CK.src='server'}catch(e){CK.res=localCheck(body);CK.src='local';if(/network|timed out/.test(e.message)){AI.status='offline';aiUI()}}
  CK.busy=false;CK.stale=false;ckDone()}
function ckDone(){if(CK.sel>=CK.res.issues.length)CK.sel=-1;HL=CK.sel>=0?CK.res.issues[CK.sel]:null;drawHL();ckBadges();if(tab==='chk')side()}
function ckBadges(){const s=CK.res?.summary||{},n=s.error||s.warn||0;for(const id of ['#ckBadge','#ckBadge2']){const b=$(id);b.textContent=n;b.className='badge'+(n?' on':'')+(s.error?'':' w')}}
/* offline: rough roles from pin names */
function localCheck({parts,nets}){const iss=[],P=Object.fromEntries(parts.map(p=>[p.id,p])),of=new Map();nets.forEach((n,i)=>n.keys.forEach(k=>of.set(k,i)));
  const base=k=>split(k)[1].split('.')[0].toUpperCase(),volt=b=>b==='5V'||b==='VBUS'?5:b==='3V3'||b==='3.3V'||b==='+3V3'?3.3:null,low=t=>/esp|c3|rp2040|pico|d1-mini|esp-01/.test(t);
  const role=k=>{const p=P[split(k)[0]],b=base(k);if(/^(GND|G|VSS|AGND)$/.test(b))return 'gnd';if(p.board&&volt(b))return 'src';if(!p.board&&/^(VCC|VIN|VDD|5V|3V3|3\.3V|V\+)$/.test(b))return 'pwr';
    if(/^(TX|TXD|TXO)$/.test(b))return 'tx';if(/^(RX|RXD|RXI)$/.test(b))return 'rx';if(b==='SDA')return 'sda';if(b==='SCL')return 'scl';return ''};
  const add=(level,title,detail,ps,pins)=>iss.push({level,code:'basic',title,detail,parts:[...new Set(ps)],pins:pins||[]});
  nets.forEach(n=>{const ks=n.keys,r=ks.map(role),src=ks.filter((k,i)=>r[i]==='src'),gnd=r.includes('gnd')||/^GND$/i.test(n.name);
    if(gnd&&src.length)add('error','Short circuit: supply wired to ground',`${src.join(', ')} is on the ground net.`,ks.map(k=>split(k)[0]),ks);
    const vs=[...new Set(src.map(k=>volt(base(k))))];if(vs.length>1)add('error','5 V and 3.3 V tied together',`${src.join(', ')} are on one net.`,src.map(k=>split(k)[0]),src);
    for(const [a,b,t] of [['tx','tx','TX wired to TX'],['rx','rx','RX wired to RX'],['sda','scl','SDA wired to SCL']]){const A=ks.filter((k,i)=>r[i]===a),B=ks.filter((k,i)=>r[i]===b);
      if(a===b?new Set(A.filter(k=>!P[split(k)[0]].board).map(k=>split(k)[0])).size>1:A.length&&B.length)add('error',t,`${[...A,...(a===b?[]:B)].join(', ')} are on one net. Swap the two wires.`,[...A,...B].map(k=>split(k)[0]),[...A,...B])}
    if(vs.includes(5))for(const k of ks){const p=P[split(k)[0]];if(p.board&&low(p.type)&&!role(k))add('error',`${k} gets 5 V`,`This board's pins are 3.3 V only. ${src.join(', ')} is a 5 V supply.`,[p.id,...src.map(k=>split(k)[0])],[k,...src])}});
  for(const p of parts){if(p.board)continue;const ks=p.pins.map(q=>p.id+':'+q),con=k=>of.has(k)&&(nets[of.get(k)].keys.length>1||nets[of.get(k)].global);
    if(!ks.some(con)){add('info',`${p.id} isn't wired yet`,'Nothing is connected to this part.',[p.id]);continue}
    const pw=ks.filter(k=>role(k)==='pwr'),g=ks.filter(k=>role(k)==='gnd');
    if(pw.length&&!pw.some(con))add('error',`${p.id} has no power`,`Connect ${pw.map(k=>split(k)[1]).join(' or ')} to a supply.`,[p.id],pw);
    if(g.length&&!g.some(con))add('error',`${p.id} has no ground`,`Connect ${split(g[0])[1]} to GND.`,[p.id],g)}
  const o={error:0,warn:1,info:2};iss.sort((a,b)=>o[a.level]-o[b.level]);
  return {summary:{error:iss.filter(x=>x.level==='error').length,warn:iss.filter(x=>x.level==='warn').length,info:iss.filter(x=>x.level==='info').length},issues:iss,rails:[],nets:[],coverage:{specs:[],missing:[],unverified:[]}}}
function checkTab(){if(!CK.res){CK.res=localCheck(checkPayload());CK.src='local';CK.stale=false;setTimeout(()=>{ckBadges();drawHL();if(AI.status==='online')runCheck()})}const r=CK.res;
  const s=r.summary,lv={error:'Error',warn:'Warning',info:'Note'};
  let h=`<h2>Circuit check</h2><div class="sub" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap"><span class="dot ${CK.src==='server'?'online':'offline'}"></span>${CK.src==='server'?'Datasheet check':'Basic check (AI server offline)'}${CK.busy?' · updating…':CK.stale?' · out of date':''}<button class="lnk" data-act="runcheck">Run again</button></div>
  <div class="ck-sum"><div><b style="color:#e5341d">${s.error}</b><span>errors</span></div><div><b style="color:#b88200">${s.warn}</b><span>warnings</span></div><div><b>${s.info}</b><span>notes</span></div></div>`;
  if(CK.src!=='server')h+=`<p class="note">Offline, the check guesses pin roles from their names. Start the Python server for supply ranges, logic levels, I2C addresses and current budgets from datasheets.</p>`;
  if(!r.issues.length)h+=`<p class="note">No problems found${CK.src==='server'?' against the specs on file':''}.</p>`;
  h+=r.issues.map((x,i)=>`<div class="iss ${x.level}${i===CK.sel?' on':''}" data-ii="${i}" role="button" tabindex="0"><b>${esc(x.title)}</b><p>${esc(x.detail)}</p>${x.source?`<a href="${esc(x.source)}" target="_blank" rel="noopener">Datasheet / source</a>`:''}</div>`).join('');
  if(r.rails?.length)h+=`<div class="lab" style="margin-top:12px">Power rails</div><table><thead><tr><th>Rail</th><th>V</th><th>Load</th><th>Budget</th></tr></thead><tbody>`+r.rails.map(x=>`<tr><td class="mono">${esc(x.net)}</td><td class="n">${x.v}</td><td class="n" title="${esc(x.loads.map(l=>l.part+': '+(l.ma??'?')+' mA').join(', '))}">${x.total_ma} mA</td><td class="n" style="${x.budget_ma!=null&&x.total_ma>x.budget_ma?'color:#e5341d':''}">${x.budget_ma!=null?x.budget_ma+' mA':'—'}</td></tr>`).join('')+'</tbody></table><p class="note">Load is the worst case from each part\'s specs.</p>';
  const c=r.coverage||{};if(c.missing?.length)h+=`<div class="lab" style="margin-top:12px">No specs yet</div><p class="note">Pins of these parts were guessed from their names. Draft specs with the AI (it reads the datasheet), or select the part and edit its specs.</p>`+c.missing.map(t=>`<div class="row" style="align-items:center;margin:4px 0"><span class="chip">${esc(t)}</span><span style="flex:1;font-size:12.5px">${esc(REG[t]?.name||t)}</span>${CK.draft&&CK.draft.t===t?'<span class="tag">AI drafting…</span>':`<button class="tb" data-draft="${esc(t)}" ${AI.status==='online'&&!CK.draft?'':'disabled'}${CK.draft?' data-tip="Wait for the current draft to finish"':''}>Draft with AI</button>`}</div>${CK.draft&&CK.draft.t===t?`<div class="spec"><div class="live" id="specLive">${liveHTML(CK.draft.L)}</div></div>`:''}`).join('');
  if(c.unverified?.length)h+=`<p class="note">Specs not verified yet: ${c.unverified.map(esc).join(', ')}. Check them against your board.</p>`;
  return h}
function focusIssue(i){CK.sel=CK.sel===i?-1:i;const x=CK.res.issues[CK.sel];HL=x||null;drawHL();
  if(x&&x.parts.length){const I=index();let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const id of x.parts){const p=byId(id);if(!p)continue;const b=bbox(p);x0=Math.min(x0,b.x);y0=Math.min(y0,b.y);x1=Math.max(x1,b.x+b.w);y1=Math.max(y1,b.y+b.h)}
    const W=stage.clientWidth,H=stage.clientHeight,sx=x0*view.z+view.x,sy=y0*view.z+view.y,ex=x1*view.z+view.x,ey=y1*view.z+view.y;
    if(x0<1e9&&(sx<0||sy<0||ex>W||ey>H)){view.x=W/2-(x0+x1)/2*view.z;view.y=H/2-(y0+y1)/2*view.z;applyView()}}
  side()}
/* specs for one part type (Inspect tab) */
async function loadSpec(t){if(t in CK.specs||AI.status!=='online')return;CK.specs[t]=undefined;
  try{CK.specs[t]=await aiFetch('/api/specs/'+encodeURIComponent(t)+'?missing=ok',null,6000)}catch(e){CK.specs[t]=null}if(tab==='ins')side()}
function specBox(p){const R=REG[p.type];if(R.bb||R.virt)return '';
  if(CK.draft&&CK.draft.t===p.type)return `<div class="spec"><b>Datasheet specs</b><span class="tag">AI drafting…</span><div class="live" id="specLive" style="margin-top:6px">${liveHTML(CK.draft.L)}</div></div>`;
  if(AI.status!=='online')return `<div class="spec"><b>Datasheet specs</b><p class="note" style="margin:4px 0 0">Start the AI server to see and edit this part's limits (supply range, logic level, I2C address). The Check tab still runs a basic check.</p></div>`;
  if(!(p.type in CK.specs)){loadSpec(p.type);return '<div class="spec"><b>Datasheet specs</b><p class="note">Loading…</p></div>'}
  const s=CK.specs[p.type];if(s===undefined)return '<div class="spec"><b>Datasheet specs</b><p class="note">Loading…</p></div>';
  if(!s)return `<div class="spec"><b>Datasheet specs</b><span class="tag">none</span><p class="note" style="margin:4px 0 8px">No specs on file: the check guesses pin roles from their names.</p><div class="row" style="margin:0"><button class="tb" data-spec="draft">Draft with AI</button><button class="tb" data-spec="edit">Write by hand</button></div></div>`;
  const pins=Object.entries(s.pins||{}),pw=pins.filter(([k,v])=>v.role==='power_in'),po=pins.filter(([k,v])=>v.role==='power_out'),cur=s.current_ma||{};
  const kv=[...pw.map(([k,v])=>[`Supply ${k}`,`${v.vmin??'?'}–${v.vmax??'?'} V`]),...po.map(([k,v])=>[`Output ${k}`,`${v.v??'adj.'} V${v.max_ma?` · ${v.max_ma} mA max`:''}${v.off?' · off by default':''}`]),
    s.logic_v?['Logic',s.logic_v+' V']:null,s.io_max_v?['Max on I/O',s.io_max_v+' V']:null,s.i2c_addr?.length?['I2C address',s.i2c_addr.join(' / ')]:null,
    cur.typ!=null||cur.max!=null?['Current',`${cur.typ??'?'} mA typ · ${cur.max??'?'} mA max`]:null].filter(Boolean);
  return `<div class="spec"><b>Datasheet specs</b><span class="tag ${s.verified?'ok':'un'}">${s.verified?'verified':'unverified'}</span><span class="tag">${esc(s.origin)}</span>
    <div class="kv">${kv.map(([a,b])=>`<span>${esc(a)}</span><span>${esc(b)}</span>`).join('')}</div>${s.notes?`<p class="note" style="margin:4px 0">${esc(s.notes)}</p>`:''}${s.source?`<a href="${esc(s.source)}" target="_blank" rel="noopener" style="font-size:12px;color:var(--acc)">Source</a>`:''}
    <div class="row" style="margin:8px 0 0"><button class="tb" data-spec="edit">Edit</button>${s.verified?'':'<button class="tb" data-spec="verify" data-tip="I checked these values against my board">Mark verified</button>'}<button class="tb" data-spec="draft" data-tip="Research the datasheet again and replace these specs">Redo with AI</button>${s.origin!=='seed'?'<button class="tb" data-spec="reset" data-tip="Drop your edits (back to the built-in version, if there is one)">Reset</button>':''}</div></div>`}
async function specAct(a,t){const R=REG[t];try{
  if(a==='edit'){const s=CK.specs[t]||{name:R.name,kind:R.board?'board':'module',pins:Object.fromEntries((getCatalog()[t]?.pins||[]).map(n=>[n,{role:''}])),source:'',notes:''};const sh={...s};for(const k of ['type','origin','updated','verified'])delete sh[k];
    openM('Specs · '+R.name,`<p class="note" style="margin-top:0">JSON, voltages in V and currents in mA. Leave out anything you don't know. Roles: power_in, power_out, ground, gpio, input, output, analog_in, analog_out, i2c_sda, i2c_scl, spi_mosi/miso/sck/cs, uart_tx, uart_rx, open_drain, passive, led_a, led_k, coil, nc. See specs_seed.json for examples.</p><textarea class="json" id="spJ" spellcheck="false">${esc(JSON.stringify(sh,null,2))}</textarea><label class="ck"><input type="checkbox" id="spV" ${s.verified?'checked':''}> I checked these values against the datasheet</label><div class="row"><button class="tb pri" id="spS">Save</button><span id="spE" class="danger" style="font-size:12.5px"></span></div>`);
    $('#spS').onclick=async()=>{let j;try{j=JSON.parse($('#spJ').value)}catch(e){$('#spE').textContent='Not valid JSON: '+e.message;return}
      try{CK.specs[t]=await aiFetch('/api/specs/'+encodeURIComponent(t),{spec:j,verified:$('#spV').checked},8000,'PUT');closeM();toast('Specs saved','ok');side();checkSoon()}catch(e){$('#spE').textContent=e.message}};return}
  if(a==='verify'){const s={...CK.specs[t]};CK.specs[t]=await aiFetch('/api/specs/'+encodeURIComponent(t),{spec:s,verified:true},8000,'PUT');toast('Marked as verified','ok');side();checkSoon()}
  if(a==='reset'){const r=await aiFetch('/api/specs/'+encodeURIComponent(t),null,8000,'DELETE');CK.specs[t]=r.spec;toast('Specs reset','ok');side();checkSoon()}
  if(a==='draft'){if(CK.draft){toast(`Already drafting specs for ${REG[CK.draft.t]?.name||CK.draft.t}. Wait for it to finish.`,'err');return}
    if(AI.status!=='online'){toast('Start the AI server to draft specs.','err');return}
    const cat=getCatalog(),info=cat[t]||{},L=liveNew();CK.draft={t,L};const show=()=>{const el=$('#specLive');if(el)el.innerHTML=liveHTML(L)};side();const tk=setInterval(show,1000);
    toast(`Drafting specs for ${R.name}: the AI is reading the datasheet. This can take a minute.`,'ok',5000);
    let r;try{r=await aiStream({message:`Create specs for part type '${t}' (${info.name||t}). Exact pin names: ${(info.pins||[]).join(', ')||'unknown'}.`,mode:'specs',history:[],catalog:cat,diagram:null},ev=>{liveEv(L,ev);show()})}finally{clearInterval(tk);CK.draft=null;side()}/* also on error: don't leave a frozen progress box */
    try{r.spec=await aiFetch('/api/specs/'+encodeURIComponent(t)+'?missing=ok',null,6000)}catch(e){r.spec=null}CK.specs[t]=r.spec;
    toast(r.spec?`Specs drafted for ${R.name} (unverified). ${r.reply||''}`.slice(0,300):`The AI didn't save specs: ${r.reply||'no reply'}`.slice(0,300),r.spec?'ok':'err',9000);side();checkSoon()}
  }catch(e){toast('Specs: '+e.message,'err',7000)}}
$('#bChk').onclick=()=>{tab='chk';$$('.tabs button').forEach(x=>x.setAttribute('aria-selected',x.dataset.t==='chk'));if(innerWidth<=900){$('#side').classList.add('open');$('#lib').classList.remove('open')}CK.res&&!CK.stale?side():(side(),runCheck())};

/* ---------- designs: several circuits, each saved on its own ---------- */
const DES={cur:'',list:[]};
const desId=()=>'d'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
function desSaveList(){try{localStorage.setItem('cb-designs',JSON.stringify(DES.list));localStorage.setItem('cb-cur',DES.cur)}catch(e){}}
function persist(str){if(!DES.cur)DES.cur=desId();try{localStorage.setItem('cb-d-'+DES.cur,str)}catch(e){toast('Browser storage is full: export your designs to keep them.','err')}
  let e=DES.list.find(x=>x.id===DES.cur);if(!e)DES.list.unshift(e={id:DES.cur});e.name=state.name;e.n=state.parts.length;e.t=Date.now();desSaveList()}
function freshDesign(){if(!state.parts.length&&!state.wires.length)return;DES.cur=desId();hist=[];hi=-1}
function openState(st,id){if(typeof SIM!=='undefined'&&SIM.on)simStopNow('Stopped');DES.cur=id;state={name:'Untitled circuit',mods:{},...st,opt:{...state.opt,...(st.opt||{})},parts:(st.parts||[]).filter(p=>REG[p.type]),wires:st.wires||[]};
  for(const m of Object.values(state.mods||{}))if(m&&m.type&&!REG[m.type])regMod({...m,custom:1});
  hist=[];hi=-1;sel.clear();selWs.clear();selW=null;HL=null;CK.res=null;CK.sel=-1;ckBadges();$('#code').value=state.code||'';SIM.errors=[];gutter();sync();commit();mode();btns();setTimeout(fit,300)}
function openDesign(id){let st=null;try{st=JSON.parse(localStorage.getItem('cb-d-'+id)||'null')}catch(e){}if(!st){toast('That design could not be read.','err');return}openState(st,id);desSaveList()}
function newDesign(name){openState({name:name||'Untitled circuit',parts:[],wires:[]},desId());toast('New design: drag parts in from the library, or pick a template.','ok')}
function clearCanvas(){if(!state.parts.length&&!state.wires.length)return;state.parts=[];state.wires=[];sel.clear();selWs.clear();selW=null;sync();commit();toast('Canvas cleared. Ctrl Z brings it back.','ok',6000)}
function desModal(){const fmt=t=>t?new Date(t).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'';
  openM('Your designs',`<div class="row" style="margin-top:0"><button class="tb pri" id="dNew">+ New design</button><button class="tb" id="dTpl">From a template</button><button class="tb danger" id="dClr" data-tip="Delete every part and wire in the open design (undo works)">Clear current canvas</button></div>
  <p class="note">Each design saves on its own in this browser. Use Export → project file to back one up.</p>
  ${DES.list.map(d=>`<div class="des${d.id===DES.cur?' cur':''}" data-did="${d.id}"><div><input value="${esc(d.name||'Untitled')}" aria-label="Design name" data-ren="${d.id}"><small>${d.n||0} part${d.n===1?'':'s'} · ${esc(fmt(d.t))}${d.id===DES.cur?' · open now':''}</small></div>
    <div class="row">${d.id===DES.cur?'':`<button class="tb" data-dop="${d.id}">Open</button>`}<button class="tb ic" data-ddup="${d.id}" data-tip="Duplicate" aria-label="Duplicate">⧉</button><button class="tb ic danger" data-ddel="${d.id}" data-tip="Delete this design" aria-label="Delete">✕</button></div></div>`).join('')}`);
  $('#dNew').onclick=()=>{closeM();newDesign()};$('#dTpl').onclick=()=>{closeM();$('#bTpl').click()};$('#dClr').onclick=()=>{closeM();clearCanvas()};
  for(const b of $$('[data-dop]'))b.onclick=()=>{closeM();openDesign(b.dataset.dop)};
  for(const i of $$('[data-ren]'))i.onchange=()=>{const v=i.value.trim()||'Untitled circuit',d=DES.list.find(x=>x.id===i.dataset.ren);d.name=v;
    if(d.id===DES.cur){state.name=v;$('#pname').value=v;commit()}else{try{const st=JSON.parse(localStorage.getItem('cb-d-'+d.id));st.name=v;localStorage.setItem('cb-d-'+d.id,JSON.stringify(st))}catch(e){}desSaveList()}};
  for(const b of $$('[data-ddup]'))b.onclick=()=>{const src=b.dataset.ddup,raw=src===DES.cur?JSON.stringify(state):localStorage.getItem('cb-d-'+src);if(!raw)return;const st=JSON.parse(raw);st.name=(st.name||'Untitled')+' copy';
    const id=desId();try{localStorage.setItem('cb-d-'+id,JSON.stringify(st))}catch(e){toast('Browser storage is full.','err');return}DES.list.unshift({id,name:st.name,n:(st.parts||[]).length,t:Date.now()});desSaveList();desModal()};
  for(const b of $$('[data-ddel]'))b.onclick=()=>{const id=b.dataset.ddel,d=DES.list.find(x=>x.id===id);if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Delete?';b.classList.remove('ic');b.dataset.tip='Click again to delete for good';return}
    try{localStorage.removeItem('cb-d-'+id)}catch(e){}DES.list=DES.list.filter(x=>x.id!==id);
    if(id===DES.cur){if(DES.list.length)openDesign(DES.list[0].id);else newDesign()}desSaveList();toast(`Deleted “${d?.name||'design'}”.`,'ok');desModal()}}
$('#bDes').onclick=desModal;

