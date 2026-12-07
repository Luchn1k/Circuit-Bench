/* Coding assistant in the sketch editor (applies line-level edits). */
/* ---------- coding assistant (sketch editor) ----------
   The server agent edits a copy of the sketch with line tools and returns each edit; they are replayed here in order,
   so only the touched lines change. Edits: {op: replace|insert|delete|rewrite, start, end, text, old}, 1-based inclusive. */
Object.assign(TOOLNAME,{read_code:'Read code',replace_lines:'Edited lines',insert_lines:'Inserted lines',delete_lines:'Deleted lines',replace_text:'Edited text',rewrite_code:'Rewrote sketch',compile_code:'Compiled'});
Object.assign(TOOLRUN,{read_code:'Reading the sketch',replace_lines:'Editing lines',insert_lines:'Inserting lines',delete_lines:'Deleting lines',replace_text:'Editing',rewrite_code:'Writing the sketch',compile_code:'Compiling'});
function dkTab(t){for(const b of $$('.dk-tabs button'))b.setAttribute('aria-selected',b.dataset.dk===t);$('#dkSer').hidden=t!=='ser';$('#dkAi').hidden=t!=='ai';if(t==='ai'){caiRender();caiCtx();setTimeout(()=>$('#cAiIn').focus(),20)}}
for(const b of $$('.dk-tabs button'))b.onclick=()=>dkTab(b.dataset.dk);
/* which lines the user means: the selection, else the cursor line (remembered when focus moves to the chat box) */
function caiSel(){const c=$('#code'),v=c.value,ln=i=>v.slice(0,i).split('\n').length;let s=document.activeElement===c?{a:c.selectionStart,b:c.selectionEnd}:CAI.sel;
  if(!s)return null;s={a:Math.min(s.a,v.length),b:Math.min(s.b,v.length)};const l1=ln(s.a),l2=ln(Math.max(s.a,s.b-(s.b>s.a&&v[s.b-1]==='\n'?1:0)));return {l1,l2,sel:s.b>s.a}}
function caiCtx(){const el=$('#cAiCtx');if(!el)return;const s=caiSel();el.textContent=!s?'':s.sel?(s.l1===s.l2?`Targets line ${s.l1} (selected)`:`Targets lines ${s.l1}–${s.l2} (selected)`):`Cursor on line ${s.l1}`}
{const c=$('#code');for(const ev of ['keyup','mouseup','select'])c.addEventListener(ev,()=>{CAI.sel={a:c.selectionStart,b:c.selectionEnd};caiCtx()})}
function caiContext(){const s=caiSel(),L=$('#code').value.split('\n');if(!s)return '';
  const pick=(a,b)=>L.slice(a-1,b).map((x,i)=>`${a+i}| ${x}`).join('\n');
  return s.sel?`The user selected lines ${s.l1}–${s.l2}:\n${pick(s.l1,s.l2)}`:`The cursor is on line ${s.l1}:\n${pick(s.l1,s.l1)}`}
function caiEditHTML(e){const lbl=e.op==='rewrite'?'Rewrote the whole sketch':e.op==='insert'?`Inserted after line ${e.start-1}`:e.op==='delete'?(e.start===e.end?`Deleted line ${e.start}`:`Deleted lines ${e.start}–${e.end}`):(e.start===e.end?`Line ${e.start}`:`Lines ${e.start}–${e.end}`);
  const cut=t=>{const a=String(t||'').split('\n');return a.length>14?a.slice(0,14).join('\n')+`\n… ${a.length-14} more lines`:a.join('\n')};
  return `<div class="ced"><div class="hd">${esc(lbl)}</div>${e.old&&e.op!=='rewrite'?`<pre class="del">${esc(cut(e.old).replace(/^/gm,'- '))}</pre>`:''}${e.text&&e.op!=='delete'?`<pre class="add">${esc(cut(e.text).replace(/^/gm,'+ '))}</pre>`:''}</div>`}
function caiRender(){const el=$('#cAiLog');if(!el||$('#dkAi').hidden)return;const on=AI.status==='online';
  el.innerHTML=(CAI.chat.length?CAI.chat.map((m,mi)=>`<div class="msg ${m.role}">${fmtMsg(m.content)}${m.q&&mi===CAI.chat.length-1&&!CAI.busy?qHTML(m.q,'cai'):''}${(m.edits||[]).map(caiEditHTML).join('')}${m.steps&&m.steps.length&&!(m.edits||[]).length?`<div class="steps">${m.steps.map(s=>`<span>${esc(TOOLNAME[s.tool]||s.tool)}</span>`).join('')}</div>`:''}</div>`).join(''):
    `<p class="note">${on?'Ask for a change to the sketch. The assistant edits only the lines that need it (Undo works), and compiles to check.':'Start the Python server (python server.py) to use the coding assistant.'}</p>`)+
    (CAI.busy?`<div class="msg assistant live" id="cAiLive">${CAI.live?liveHTML(CAI.live):''}</div>`:'');
  el.scrollTop=el.scrollHeight;const g=$('#cAiGo');g.textContent=CAI.busy?'Stop':'Send';g.classList.toggle('danger',CAI.busy);g.classList.toggle('pri',!CAI.busy);$('#cAiIn').disabled=CAI.busy}
function caiTick(){const el=$('#cAiLive');if(el&&CAI.live){el.innerHTML=liveHTML(CAI.live);const g=$('#cAiLog');g.scrollTop=g.scrollHeight}}
/* replay the edits on the editor text; only the changed span of the textarea is replaced */
function caiApply(edits){const c=$('#code'),before=c.value;let L=before===''?[]:before.split('\n');const marks=[];
  for(const e of edits){const s=Math.max(1,+e.start||1),nw=e.op==='delete'?[]:String(e.text??'').split('\n');
    const cut=e.op==='insert'?0:e.op==='rewrite'?L.length:(+e.end)-s+1;
    if(e.op!=='rewrite'&&(cut<0||s-1+cut>L.length||(e.op==='insert'&&s-1>L.length)))throw new Error(`an edit for lines ${e.start}–${e.end} doesn't fit the sketch`);
    const d=nw.length-cut;L=e.op==='rewrite'?nw:[...L.slice(0,s-1),...nw,...L.slice(s-1+cut)];
    for(const m of marks){if(m[0]>=s+cut){m[0]+=d;m[1]+=d}else if(m[1]>=s){m[1]=Math.max(m[0]-1,m[1]+d)}}
    if(nw.length)marks.push(e.op==='rewrite'?[1,nw.length]:[s,s+nw.length-1])}
  const after=L.join('\n');if(after===before)return 0;
  let a=0;while(a<before.length&&a<after.length&&before[a]===after[a])a++;let b=0;while(b<before.length-a&&b<after.length-a&&before[before.length-1-b]===after[after.length-1-b])b++;
  c.setRangeText(after.slice(a,after.length-b),a,before.length-b,'end');
  state.code=c.value;CAI.marks=new Set();for(const [x,y] of marks)for(let i=x;i<=y;i++)CAI.marks.add(i);SIM.errors=[];gutter();clearTimeout(codeT);commit();
  const first=marks.length?Math.min(...marks.map(m=>m[0])):1;c.scrollTop=Math.max(0,(first-3)*18);$('#gut').scrollTop=c.scrollTop;
  clearTimeout(CAI.markT);CAI.markT=setTimeout(()=>{CAI.marks=new Set();gutter()},8000);return edits.length}
async function caiSend(text){if(CAI.busy){CAI.ctrl&&CAI.ctrl.abort();return}text=String(text||'').trim();if(!text)return;
  const c=$('#code'),code=c.value,context=caiContext();CAI.chat.push({role:'user',content:text});CAI.busy=true;CAI.live=liveNew();CAI.ctrl=new AbortController();c.readOnly=true;caiRender();
  const t=setInterval(caiTick,1000);
  try{if(AI.status!=='online')await aiCheck();if(AI.status!=='online')throw new Error('AI server not connected — start python server.py');
    const boards=state.parts.filter(p=>REG[p.type].board),board=(boards.find(p=>SIMB[p.type])||boards[0]||{}).type||'';
    const hist=CAI.chat.slice(0,-1).filter(m=>m.role!=='error').slice(-10).map(m=>({role:m.role,content:m.content+((m.edits||[]).length?`\n(edited ${m.edits.map(e=>e.op==='insert'?'after line '+(e.start-1):'lines '+e.start+'–'+e.end).join(', ')})`:'')}));
    const j=await aiStream({message:text,mode:'code',history:hist,catalog:getCatalog(),diagram:diagramSummary(),code,board,context},ev=>{liveEv(CAI.live,ev);caiTick()},CAI.ctrl.signal);
    const edits=(j.actions||[]).filter(a=>a.type==='code_edit');c.readOnly=false;
    if(c.value!==code)throw new Error('the sketch changed while the assistant was working, so nothing was applied');
    const n=edits.length?caiApply(edits):0;
    CAI.chat.push({role:'assistant',content:j.reply||CAI.live.text.trim()||(n?'Done.':'(no changes)'),edits,steps:(j.steps||[]).slice(0,12),q:qOf(j.actions)});
    if(n&&SIM.on&&SIM.hex)toast('Code changed: press ↻ Restart to run the new version.','info',5000)}
  catch(e){CAI.chat.push({role:'error',content:e.message==='stopped'?'Stopped. Your code is unchanged.':'Could not finish: '+e.message+'. Your code is unchanged.'})}
  finally{clearInterval(t);c.readOnly=false;CAI.busy=false;CAI.live=null;CAI.ctrl=null;caiRender();setTimeout(()=>$('#cAiIn')?.focus(),30)}}
$('#cAiGo').onclick=()=>{const i=$('#cAiIn');if(CAI.busy){caiSend()}else{const v=i.value;i.value='';caiSend(v)}};
$('#cAiIn').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();const v=e.target.value;if(!v.trim()||CAI.busy)return;e.target.value='';caiSend(v)}};
$('#cAiClr').onclick=()=>{if(CAI.busy)return;CAI.chat=[];caiRender()};
$('#simRun').onclick=simRun;$('#simStop').onclick=$('#simStop2').onclick=()=>simStopNow('Stopped');$('#bPower').onclick=simPower;$('#simWokwi').onclick=simWokwi;
$('#simStarter').onclick=()=>{const v=$('#code').value.trim();if(v&&v!==genCode().trim()&&!confirm('Replace your code with a starter sketch made from the wiring?'))return;setCode(genCode())};
$('#serClr').onclick=()=>{SIM.ser='';$('#ser').textContent=''};
$('#serIn').onkeydown=e=>{if(e.key==='Enter'){const v=e.target.value+'\n';e.target.value='';if(SIM.on){SIM.rxq.push(...[...v].map(c=>c.charCodeAt(0)));serWrite('')}else toast('Run the sketch first.','warn')}};
{const c=$('#code');c.addEventListener('input',()=>{state.code=c.value;gutter();clearTimeout(codeT);codeT=setTimeout(commit,900)});c.addEventListener('scroll',()=>{$('#gut').scrollTop=c.scrollTop});
  c.addEventListener('keydown',e=>{if(e.key==='Tab'){e.preventDefault();const s=c.selectionStart,en=c.selectionEnd;c.setRangeText('  ',s,en,'end');c.dispatchEvent(new Event('input'))}
    if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();simRun()}if(e.key==='Enter'&&!e.ctrlKey&&!e.metaKey){const s=c.selectionStart,ln=c.value.lastIndexOf('\n',s-1)+1,ind=(c.value.slice(ln,s).match(/^\s*/)||[''])[0]+(/[{(]\s*$/.test(c.value.slice(ln,s))?'  ':'');if(ind){e.preventDefault();c.setRangeText('\n'+ind,s,c.selectionEnd,'end');c.dispatchEvent(new Event('input'))}}})}
{const g=$('#dockGrip');g.addEventListener('pointerdown',e=>{e.preventDefault();g.setPointerCapture(e.pointerId);const y0=e.clientY,h0=$('#dock').offsetHeight;
  const mv=ev=>{const h=Math.max(150,Math.min(innerHeight*.75,h0+y0-ev.clientY));document.documentElement.style.setProperty('--dockH',h+'px')};g.addEventListener('pointermove',mv);g.addEventListener('pointerup',()=>{g.removeEventListener('pointermove',mv);applyView()},{once:true})})}
const TOUR=[
 ['Welcome to Circuit Bench','parts','<p>Design circuits with real Arduino and ESP boards, breakout modules and schematic symbols, all in your browser. Everything saves automatically.</p><p>This tour takes a minute. Open it again any time with the <kbd>?</kbd> button.</p>'],
 ['Add parts','parts','<ul><li><b>Drag</b> a part from the left library onto the canvas, or <b>click</b> it to drop it in the middle.</li><li>Use the <b>search</b> box: try “servo”, “555” or “BME280”.</li><li><b>Templates</b> (top bar) loads ready-made circuits.</li></ul>'],
 ['Wire it up','wire','<ul><li>Hover a pin to see its name, then <b>click a pin</b> to start a wire.</li><li>While drawing, click empty space to add a corner. <b>Right-click</b> removes the last corner.</li><li><b>Click another pin</b> to finish. <kbd>Esc</kbd> cancels.</li><li>Parts dropped onto the breadboard connect through its strips by themselves.</li></ul>'],
 ['Reshape wires','wire','<ul><li><b>Click</b> a wire to select it. Its whole net lights up.</li><li><b>Drag</b> a straight segment to slide it sideways. Wires stay square, snap to pins and other wires, and corners that line up merge away.</li><li>Drag a <b>round handle</b> to move a corner, or a <b>square end</b> to reconnect the wire to another pin.</li><li><b>Double-click</b> a wire to add a bend, then drag it to make a step. Wires sharing a joint move together; <kbd>Alt</kbd> moves one alone.</li><li>Change the wire colour, or <b>Auto-route</b> it, in the Inspect panel.</li></ul>'],
 ['Edit parts','edit','<ul><li><b>Click</b> a part to select it. <b>Drag on empty space</b> to box-select several (<kbd>Shift</kbd> adds more). <kbd>Del</kbd> deletes them with their wires.</li><li><b>Right-drag</b> moves the canvas; the wheel zooms.</li><li>The <b>Inspect</b> tab edits its ID, value, pinout and <b>board colour</b>.</li><li><kbd>R</kbd> rotates, <kbd>Del</kbd> deletes, <kbd>Ctrl D</kbd> duplicates and the arrow keys nudge.</li><li>If a pin is in the way, <kbd>Alt</kbd>-click grabs the part instead of starting a wire.</li></ul>'],
 ['Check your circuit','check','<ul><li><b>Check</b> (top bar) looks for shorts, wrong supply voltages, 5 V on 3.3 V pins, TX/RX and SDA/SCL mix-ups, I2C address clashes and overloaded rails. Click an issue to see it on the canvas.</li><li>With the Python server running it uses datasheet specs; select a part to see or edit its specs.</li><li><b>Nets</b> lists every connection.</li><li><b>BOM</b> lists your parts and can copy them as CSV.</li><li><b>Code</b> writes an Arduino starter sketch from your wiring, with pins, I2C and UART set up.</li></ul>'],
 ['Run your code','code','<ul><li><b>▶ Code</b> (top bar) opens the code panel under the canvas. <b>Starter sketch</b> writes one from your wiring; templates come with code.</li><li><b>▶ Run</b> compiles on the Python server and runs Uno and Nano sketches live on your circuit: LEDs, servos, LCDs, buttons, knobs, sensors with sliders (BME280, SGP30, HC-SR04, PIR, analog modules) and the Serial monitor.</li><li>ESP32 and other boards: <b>Run on Wokwi</b> (needs a Wokwi token on the server).</li><li>The AI can write and compile the code for the circuit it builds.</li></ul>'],
 ['Make your own modules','mod','<ul><li><b>+ Create custom module</b> (top of the library) opens the module builder: pins per edge, size, colour and chip.</li><li>Select any module and choose <b>Customize a copy</b> to fix a clone with a different pin order.</li><li>Type a description and press <b>Generate</b> to let the AI fill in the form.</li></ul>'],
 ['AI assistant (optional)','ai','<ul><li>Click <b>AI</b> in the top bar and describe what you want: “ESP32-C3 + BME280 on I2C”.</li><li>It builds or edits the circuit, and can create custom modules. <kbd>Ctrl Z</kbd> undoes anything it did.</li><li>It needs the small Python server from the circuit-agent folder. Without it, everything else still works.</li></ul>'],
 ['Save and share','save','<ul><li>Your work autosaves in this browser. <b>Designs ▾</b> (next to the name) holds several circuits: new, open, duplicate, delete.</li><li><b>Export</b> gives you a PNG or SVG image, a project file, a Wokwi diagram.json (for simulation), a netlist or a sketch.</li><li><b>Import</b> opens project files and Wokwi diagrams.</li><li><kbd>☾</kbd> / <kbd>☀</kbd> switches between dark and light mode.</li></ul>']];
function tour(i=0){const [t,ic,body]=TOUR[i];
  openM('Quick tour',`<div class="tour"><div><h3>${t}</h3>${body}</div><div class="tpic">${ICO[ic]}</div></div>
   <div class="row" style="justify-content:space-between;align-items:center;margin-top:16px"><div class="tdots">${TOUR.map((_,k)=>`<span class="${k===i?'on':''}"></span>`).join('')}</div>
   <div class="row" style="margin:0">${i?'<button class="tb" id="tPrev">Back</button>':'<button class="tb" id="tSkip">Skip tour</button>'}<button class="tb pri" id="tNext">${i===TOUR.length-1?'Start designing':'Next'}</button></div></div>`);
  try{localStorage.setItem('cb-tour','1')}catch(e){}
  if($('#tPrev'))$('#tPrev').onclick=()=>tour(i-1);if($('#tSkip'))$('#tSkip').onclick=closeM;$('#tNext').onclick=()=>i===TOUR.length-1?closeM():tour(i+1)}
$('#bHelp').onclick=()=>tour(0);
document.addEventListener('keydown',e=>{if(!$('#modal').classList.contains('on')||!$('.tour'))return;if(e.key==='ArrowRight')$('#tNext')?.click();if(e.key==='ArrowLeft')$('#tPrev')?.click()});

