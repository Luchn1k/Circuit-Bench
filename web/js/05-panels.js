/* Parts library, inspector and Arduino code generation. */
/* ---------- library ---------- */
function buildLib(){
  sortCats();const q=$('#q').value.trim().toLowerCase();let h=`<button class="tb newmod" id="bNewMod">+ Create custom module</button>`;
  if(!q&&!Object.values(REG).some(r=>r.custom))h+=`<div class="cat"><h3>My modules<span>0</span></h3><p class="note">Your own breakout boards land here. Use the button above, or select any module and choose “Customize a copy”.</p></div>`;
  for(const c of CATS){const items=Object.values(REG).filter(r=>r.cat===c&&(!q||(r.name+' '+r.type+' '+(r.kw||'')+' '+c).toLowerCase().includes(q)));if(!items.length)continue;
    h+=`<div class="cat"><h3>${esc(c)}<span>${items.length}</span></h3><div class="tiles">`+items.map(r=>`<button class="tile" draggable="true" data-t="${r.type}" data-tip="${esc(r.name)}|drag or click to add"><div class="pv" data-pv="${r.type}"></div>${esc(r.name)}</button>`).join('')+'</div></div>'}
  $('#cats').innerHTML=h+(h.includes('class="tile"')||!q?'':'<p class="note">No parts match.</p>');$('#bNewMod').onclick=()=>modEditor(null);
  for(const el of $$('[data-pv]')){const R=REG[el.dataset.pv];
    if(R.kind==='s'){const d=R.draw({...R.def});el.innerHTML=d.raw?`<svg viewBox="-2 -2 ${d.w+4} ${d.h+4}" width="100%" height="48">${d.svg}</svg>`:`<svg viewBox="-4 -14 ${d.w+8} ${d.h+18}" width="100%" height="48"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${d.svg}</g></svg>`}
    else if(!window.__wkFail){const sc=document.createElement('div');sc.className='sc';const w=document.createElement(R.tag);for(const [k,v] of Object.entries(R.def))w.setAttribute(k,v);sc.append(w);el.append(sc);
      customElements.whenDefined(R.tag).then(()=>w.updateComplete).then(()=>fitPv(sc))}}
}
function fitPv(sc){const w=sc.firstChild,bw=w.offsetWidth,bh=w.offsetHeight;if(!bw)return;const s=Math.min(1,Math.min(96/bw,44/bh));sc.style.transform=`scale(${s}) translate(-50%,-50%)`}
$('#q').addEventListener('input',buildLib);
$('#cats').addEventListener('dragstart',e=>{const t=e.target.closest('.tile');if(t){e.dataTransfer.setData('text/x-part',t.dataset.t);e.dataTransfer.effectAllowed='copy'}});
$('#cats').addEventListener('click',e=>{const t=e.target.closest('.tile');if(!t)return;const W=stage.clientWidth,H=stage.clientHeight;dropAt(t.dataset.t,(W/2-view.x)/view.z,(H/2-view.y)/view.z,true);/* next to what's there, not on top of it */if(innerWidth<=900)$('#lib').classList.remove('open')});

/* ---------- inspector ---------- */
/* arrow wrappers: checkTab and aiTab live in 07-ui.js, which loads after this file */
const TABS={ins:()=>inspect(),net:()=>netTab(),chk:()=>checkTab(),bom:()=>bomTab(),code:()=>codeTab(),ai:()=>aiTab()};
$$('.tabs button').forEach(b=>b.onclick=()=>{tab=b.dataset.t;$$('.tabs button').forEach(x=>x.setAttribute('aria-selected',x===b));side()});
function side(){$('#pane').innerHTML=TABS[tab]();bindPane()}
function swatches(cur,attr){return '<div class="row">'+Object.keys(WC).map(c=>`<button class="sw" ${attr}="${c}" aria-label="${c}" aria-pressed="${c===cur}" style="background:${WCX[c]}"></button>`).join('')+'</div>'}
function inspect(){
  if(selW){const w=state.wires.find(x=>x.id===selW);const N=nets(),n=N.of.get(w.a);
    return `<h2>Wire</h2><div class="sub mono">${esc(w.a)} → ${esc(w.b)}</div><div class="lab">Colour</div>${swatches(w.color,'data-wc')}
    <div class="lab">Net ${n?`<span class="chip">${esc(n.name||'—')}</span>`:''}</div><div style="margin:6px 0 12px">${n?n.keys.map(k=>`<span class="chip">${esc(k)}</span>`).join(''):''}</div>
    <div class="row"><button class="tb" data-act="straight" data-tip="Forget the corners and let the designer route it">Auto-route</button><button class="tb danger" data-act="del">Delete wire</button></div>
    <div class="kbd" style="margin-top:4px"><span>drag a segment</span><span>slide it sideways; corners that line up merge</span><span>drag a round handle</span><span>move a corner; both sides stay square</span><span>drag a square end</span><span>reconnect to another pin</span><span>double-click wire</span><span>add a bend, then drag it to make a step</span><span>double-click handle</span><span>remove that corner</span><span>Alt + drag</span><span>move one wire off a shared joint</span></div>
    <p class="note">Segments snap to the grid and line up with pins and other wires (a dashed guide shows the line).</p>`}
  if(sel.size>1||selWs.size){const ws=state.wires.filter(w=>selWs.has(w.id));return `<h2>${selText()}</h2>${sel.size?`<div class="sub">${[...sel].map(esc).join(', ')}</div>`:''}
    ${ws.length?`<div class="lab">Wire colour</div>${swatches(ws.every(w=>w.color===ws[0].color)?ws[0].color:'','data-wcm')}`:''}
    <div class="row">${sel.size?'<button class="tb" data-act="rot">Rotate</button><button class="tb" data-act="dup">Duplicate</button>':''}${ws.length?'<button class="tb" data-act="tidysel" data-tip="Remove extra corners from the selected wires">Tidy wires</button>':''}<button class="tb danger" data-act="del">Delete ${sel.size&&ws.length?'all':''}</button></div>
    <p class="note">Deleting parts also deletes the wires on them. Shift-click adds or removes parts and wires; Shift-drag adds a box.</p>`}
  if(sel.size===1){const p=byId([...sel][0]),R=REG[p.type],a={...R.def,...p.attrs};
    let h=`<h2>${esc(R.name)}</h2><div class="sub">${esc(R.cat)}${R.kind==='w'?' · Wokwi model':R.mod?(R.custom?' · your module':' · breakout module'):' · schematic symbol'}</div>
    <div class="f"><label for="pid">Reference / ID</label><input id="pid" value="${esc(p.id)}" spellcheck="false"></div>`;
    for(const [k,l,t,o] of R.props){h+=`<div class="f"><label for="pp_${k}">${esc(l)}</label>`;
      if(t==='sel')h+=`<select id="pp_${k}" data-k="${k}">${o.map(v=>`<option ${String(a[k])===v?'selected':''}>${esc(v)}</option>`).join('')}</select>`;
      else if(t==='bool')h+=`<select id="pp_${k}" data-k="${k}"><option value="" ${a[k]?'':'selected'}>Off</option><option value="1" ${a[k]?'selected':''}>On</option></select>`;
      else if(t==='color'){const dc=(R.md?.variants?.[a.variant]?.color)||R.md?.color||R.pcbc||'#1c4f9c';h+=`<div class="row" style="margin:0;align-items:center"><input type="color" id="pp_${k}" data-k="${k}" value="${/^#[\da-f]{6}$/i.test(a[k]||'')?a[k]:dc}" style="width:52px;height:36px;padding:2px;border:1px solid var(--line);border-radius:7px;background:var(--paper)" data-tip="Pick any PCB colour"><button class="tb" data-act="pcbreset" data-tip="Back to the board's real colour">Default</button></div>`}
      else h+=`<input id="pp_${k}" data-k="${k}" value="${esc(a[k]??'')}">`;h+='</div>'}
    h+=`<div class="row"><button class="tb" data-act="rot">Rotate ${p.rot||0}° → ${((p.rot||0)+90)%360}°</button><button class="tb" data-act="dup">Duplicate</button><button class="tb danger" data-act="del">Delete</button></div>`;
    if(R.mod)h+=`<div class="row" style="margin-top:-4px">${R.custom?'<button class="tb" data-act="editmod">Edit module</button>':''}<button class="tb" data-act="copymod">Customize a copy</button></div>`+(R.md.board&&R.md.mcu==='esp'?'<p class="note">3.3 V logic. Hover a pin on the canvas for its notes.</p>':'');
    h+=specBox(p);
    const I=index(),N=nets(),pins=[...I].filter(([k,v])=>v.p===p);
    if(pins.length&&!R.bb){h+=`<div class="lab">Pins (${pins.length})</div><table><thead><tr><th>Pin</th><th>Connected to</th></tr></thead><tbody>`+pins.map(([k,v])=>{const n=N.of.get(k);const o=n&&n.show?n.keys.filter(x=>split(x)[0]!==p.id):[];return `<tr><td class="mono">${esc(v.q.label)}${v.q.desc&&R.mod?`<div style="font:11px Geist,sans-serif;color:var(--mut)">${esc(v.q.desc)}</div>`:''}</td><td>${o.length?o.slice(0,4).map(x=>`<span class="chip">${esc(x)}</span>`).join('')+(o.length>4?` +${o.length-4}`:''):'<span style="color:var(--mut)">—</span>'}</td></tr>`}).join('')+'</tbody></table>'}
    return h}
  const N=nets();
  return `<h2>Project</h2><div class="sub">Nothing selected — canvas settings</div>
  <div class="stat"><div><b>${state.parts.length}</b><span>parts</span></div><div><b>${state.wires.length}</b><span>wires</span></div><div><b>${N.list.length}</b><span>nets</span></div></div>
  <label class="ck"><input type="checkbox" id="oOrtho" ${state.opt.ortho?'checked':''}> Right-angle wire routing</label>
  <label class="ck"><input type="checkbox" id="oSnap" ${state.opt.snap?'checked':''}> Snap to 5 px grid</label>
  <div class="lab" style="margin-top:6px">New wire colour</div>${swatches(state.opt.wc,'data-dc')}
  <div class="lab">Shortcuts</div><div class="kbd" style="margin-top:6px"><span>click pin</span><span>start / finish a wire</span><span>click empty</span><span>add a bend while wiring</span><span>right-click</span><span>undo last bend</span><span>R</span><span>rotate</span><span>Del</span><span>delete</span><span>Ctrl D</span><span>duplicate</span><span>Ctrl C / V</span><span>copy / paste</span><span>Ctrl Z / Y</span><span>undo / redo</span><span>drag empty space</span><span>box select</span><span>Shift drag</span><span>add to selection</span><span>right-drag</span><span>pan (or Space + drag)</span><span>Ctrl A, Del</span><span>delete everything</span><span>wheel</span><span>zoom</span><span>F</span><span>fit to screen</span><span>Alt click</span><span>grab part under a pin</span><span>Alt drag wire</span><span>move one wire off a joint</span></div>
  <div class="row" style="margin-top:12px"><button class="tb" data-act="tidyall" data-tip="Remove corners that don't change direction from every wire">Tidy all wires</button><button class="tb" data-act="newdes">New design</button><button class="tb danger" data-act="clear" ${state.parts.length||state.wires.length?'':'disabled'}>Clear canvas</button></div>
  <p class="note" style="margin-top:12px">Parts dropped onto the breadboard connect through its strips automatically. Your work autosaves in this browser.</p>`;
}
function netTab(){const N=nets();if(!N.list.length)return '<h2>Nets</h2><p class="note">No connections yet. Wire two pins together and the net shows up here.</p>';
  return `<h2>Nets</h2><div class="sub">${N.list.length} connected nets</div><table><thead><tr><th>Net</th><th>Pins</th></tr></thead><tbody>`+N.list.map(n=>`<tr><td class="mono">${esc(n.name)}</td><td>${n.keys.filter(k=>!REG[index().get(k).p.type].bb||n.keys.length<6).map(k=>`<span class="chip">${esc(k)}</span>`).join('')}</td></tr>`).join('')+`</tbody></table><div class="row"><button class="tb" data-act="copynet">Copy netlist</button></div>`}
function bomRows(){const m=new Map();for(const p of state.parts){const R=REG[p.type];if(R.virt)continue;const a={...R.def,...p.attrs};let v=a.value||'';if(p.type==='resistor')v=a.value+' Ω';if(p.type==='led'||p.type==='led_s'||p.type==='pushbutton')v=[a.color,v].filter(Boolean).join(' ');if(p.type==='ic')v=a.value||a.chip;const key=R.name+'|'+v;if(!m.has(key))m.set(key,{name:R.name,v,refs:[]});m.get(key).refs.push(p.id)}return [...m.values()].sort((a,b)=>a.name.localeCompare(b.name))}
function bomTab(){const r=bomRows();if(!r.length)return '<h2>Bill of materials</h2><p class="note">Add parts to build a BOM.</p>';
  return `<h2>Bill of materials</h2><div class="sub">${r.reduce((s,x)=>s+x.refs.length,0)} items · ${r.length} lines</div><table><thead><tr><th>Qty</th><th>Part</th><th>Value</th><th>Refs</th></tr></thead><tbody>`+r.map(x=>`<tr><td class="n">${x.refs.length}</td><td>${esc(x.name)}</td><td>${esc(x.v)}</td><td class="mono">${x.refs.map(esc).join(', ')}</td></tr>`).join('')+`</tbody></table><div class="row"><button class="tb" data-act="copybom">Copy as CSV</button></div>`}
function codeTab(){return `<h2>Arduino starter</h2><div class="sub">Pin map and setup() worked out from your wiring</div><div class="row"><button class="tb pri" data-act="toeditor" data-tip="Put this sketch in the code panel to edit and run it">Open in editor</button><button class="tb" data-act="copycode">Copy code</button></div><pre class="code">${esc(genCode())}</pre><p class="note">Pin modes are guessed from what each pin drives. Check them before uploading.</p>`}
function bindPane(){
  const pid=$('#pid');if(pid)pid.onchange=()=>{const p=byId([...sel][0]),v=pid.value.trim();if(!/^[A-Za-z][\w-]{0,30}$/.test(v)||(v!==p.id&&byId(v))){pid.value=p.id;pid.style.borderColor='#d23a1c';return}
    const old=p.id;p.id=v;for(const w of state.wires){if(split(w.a)[0]===old)w.a=v+':'+split(w.a)[1];if(split(w.b)[0]===old)w.b=v+':'+split(w.b)[1]}RT[v]=RT[old];delete RT[old];RT[v].wrap.dataset.id=v;sel=new Set([v]);dirty=true;sched();commit()};
  for(const el of $$('[data-k]'))el.onchange=()=>{const p=byId([...sel][0]),k=el.dataset.k;p.attrs={...p.attrs,[k]:el.value};if(k==='value'&&typeof SIM!=='undefined')delete SIM.sens[p.id+':v'];/* a typed voltage wins over an earlier slider setting */
    if(p.type==='ic'&&k==='chip'&&el.value!=='Custom')p.attrs.value=el.value;
    const rt=RT[p.id];applyAttrs(p,rt,()=>{const ok=new Set(rt.g.pins.map(q=>q.name)),before=state.wires.length;state.wires=state.wires.filter(w=>{const [a,ap]=split(w.a),[b,bp]=split(w.b);return !(a===p.id&&!ok.has(ap))&&!(b===p.id&&!ok.has(bp))});dirty=true;sched();commit()})};
  for(const b of $$('[data-wc]'))b.onclick=()=>{state.wires.find(x=>x.id===selW).color=b.dataset.wc;sched();commit()};
  for(const b of $$('[data-wcm]'))b.onclick=()=>{for(const w of state.wires)if(selWs.has(w.id))w.color=b.dataset.wcm;sched();commit()};
  for(const b of $$('[data-dc]'))b.onclick=()=>{state.opt.wc=b.dataset.dc;commit()};
  const ai=$('#aiIn');if(ai){ai.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();const v=ai.value.trim();if(v)aiSend(v)}};const c=$('#chat');if(c)c.scrollTop=c.scrollHeight}
  const o=$('#oOrtho');if(o)o.onchange=()=>{state.opt.ortho=o.checked;sched();commit()};
  const s=$('#oSnap');if(s)s.onchange=()=>{state.opt.snap=s.checked;commit()};
  for(const el of $$('[data-ii]')){el.onclick=e=>{if(e.target.closest('a'))return;focusIssue(+el.dataset.ii)};el.onkeydown=e=>{if(e.key==='Enter')focusIssue(+el.dataset.ii)}}
  for(const b of $$('[data-draft]'))b.onclick=()=>specAct('draft',b.dataset.draft);
  for(const b of $$('[data-spec]'))b.onclick=()=>specAct(b.dataset.spec,byId([...sel][0]).type);
  for(const b of $$('[data-act]'))b.onclick=()=>{const a=b.dataset.act;if(a==='runcheck')runCheck();if(a==='toeditor'){openDock();setCode(genCode())}if(a==='tidysel'){for(const w of state.wires)if(selWs.has(w.id))tidy(w);commit();sched()}if(a==='tidyall'){for(const w of state.wires)tidy(w);commit();sched();toast('Wires tidied: extra corners removed.','ok')}if(a==='newdes')newDesign();if(a==='clear')clearCanvas();
    if(a==='del')delSel();if(a==='rot')rotSel();if(a==='dup'){copySel();paste()}
    if(a==='pcbreset'){const p=byId([...sel][0]);const at={...p.attrs};delete at.pcb;p.attrs=at;applyAttrs(p,RT[p.id]);commit();side()}
    if(a==='aicheck')aiCheck();if(a==='aistop'&&AI.ctrl)AI.ctrl.abort();if(a==='aiclear'){AI.chat=[];aiSave();side()}if(a==='aisend'){const v=$('#aiIn').value.trim();if(v)aiSend(v)}
    if(a==='aiurl'){AI.base=$('#aiUrl').value.trim();try{localStorage.setItem('cb-ai-url',AI.base)}catch(e){}aiCheck()}
    if(a==='editmod'||a==='copymod'){const p=byId([...sel][0]);modEditor(REG[p.type].md,{copy:a==='copymod',variant:p.attrs.variant,part:p.id})}
    if(a==='straight'){state.wires.find(x=>x.id===selW).pts=[];sched();commit()}
    if(a==='copynet')copy(netText(),b);if(a==='copycode')copy(genCode(),b);
    if(a==='copybom')copy('Qty,Part,Value,Refs\n'+bomRows().map(x=>[x.refs.length,x.name,x.v,x.refs.join(' ')].map(v=>`"${String(v).replace(/"/g,'""')}"`).join(',')).join('\n'),b)};
}
function copy(t,b){const done=ok=>{const o=b.textContent;b.textContent=ok?'Copied':'Select and copy below';setTimeout(()=>b.textContent=o,1400)};try{navigator.clipboard.writeText(t).then(()=>done(1),()=>done(0))}catch(e){done(0)}}
function netText(){return nets().list.map(n=>`${n.name}: ${n.keys.join(', ')}`).join('\n')}

/* ---------- Arduino code generation ---------- */
function genCode(){
  const boards=state.parts.filter(p=>REG[p.type].board);if(!boards.length)return '// Add an Arduino or ESP32 board to generate a pin map.';
  const b=boards[0],I=index(),N=nets(),POW=/^(GND|5V|3\.3V|3V3|VIN|IOREF|AREF|RESET|VCC|EN|VN|VP|VBUS|VSYS|3V3_EN|ADC_VREF|AGND|RUN|RST)$/i,PASS=new Set(['resistor','resistor_s']);
  const recs=[];
  for(const [k,v] of I){if(v.p!==b||v.q.name.includes('.')||POW.test(v.q.name))continue;const n=N.of.get(k);if(!n||!n.show)continue;
    let others=n.keys.filter(x=>split(x)[0]!==b.id&&!REG[I.get(x).p.type].bb&&!REG[I.get(x).p.type].virt),via=null;
    let t=others.find(x=>!PASS.has(I.get(x).p.type));
    if(!t){const r=others.find(x=>PASS.has(I.get(x).p.type));if(r){const [rid,rp]=split(r);const o=[...I].find(([kk,vv])=>vv.p.id===rid&&vv.q.name!==rp);if(o){const n2=N.of.get(o[0]);t=n2&&n2.keys.find(x=>split(x)[0]!==rid&&split(x)[0]!==b.id&&!REG[I.get(x).p.type].bb&&!REG[I.get(x).p.type].virt);via=rid}}}
    if(!t&&others.length)t=others[0];if(!t)continue;
    const [tid,tp]=split(t);recs.push({pin:v.q.name,tid,tp,type:I.get(t).p.type,via,all:[...new Set(others.map(x=>split(x)[0]).filter(x=>!PASS.has(byId(x).type)))]})}
  if(!recs.length)return `// ${b.id}: no signal pins are wired yet.`;
  const per={};for(const r of recs)per[r.tid]=(per[r.tid]||0)+1;
  const esp=/esp|c3/.test(b.type)||/esp/.test(REG[b.type].md?.mcu||''),num=s=>/^GPIO(\d+)$/.test(s)?s.slice(4):/^GP(\d+)$/.test(s)?s.slice(2):/^\d+$/.test(s)?s:/^A\d+$/.test(s)?s:/^D(\d+)$/.test(s)&&b.type==='esp32-devkit-v1'?s.slice(1):/^D\d+$/.test(s)?s:/^PB\d$/.test(s)?s.slice(2):s;
  const OUT=new Set(['led','rgb-led','buzzer','led-bar-graph','ks2e-m-dc5','led_s','npn','pnp','nmos','pmos','motor','lamp','relay_s','speaker','7segment','stepper-motor','biaxial-stepper','ldr_s']),PUP=new Set(['pushbutton','pushbutton-6mm','slide-switch','dip-switch-8','switch','pushbtn_s','spdt']);
  const lines=[],setup=[],inc=new Set(),glob=[],i2c=new Set(),notes=[],i2cP={},uart={};
  for(const r of recs){const name=(r.tid+'_'+(per[r.tid]>1?r.tp:'PIN')).toUpperCase().replace(/[^A-Z0-9_]/g,'_'),pn=num(r.pin),R=REG[r.type];
    if(/^(SDA|SCL|XDA|XCL)$/i.test(r.tp)&&r.type!=='dht22'){r.all.forEach(x=>i2c.add(x));i2cP[/DA$/i.test(r.tp)?'SDA':'SCL']=pn;continue}
    if(/^(TX|RX|TXD|RXD)$/i.test(r.tp)&&!REG[r.type].board){(uart[r.tid]=uart[r.tid]||{})[/^T/i.test(r.tp)?'tx':'rx']=pn;lines.push(`const int ${(r.tid+'_'+(/^T/i.test(r.tp)?'TX':'RX')).toUpperCase().replace(/[^A-Z0-9_]/g,'_')} = ${pn};`.padEnd(34)+`// ${r.tid} ${r.tp} (${/^T/i.test(r.tp)?'board receives here':'board sends here'})`);continue}
    lines.push(`const int ${name} = ${pn};`.padEnd(34)+`// ${r.tid} (${R.name}) pin ${r.tp}${r.via?' via '+r.via:''}`);
    let m;if(r.type==='servo'){inc.add('#include <Servo.h>');glob.push(`Servo ${r.tid};`);setup.push(`  ${r.tid}.attach(${name});`);continue}
    if(r.type==='dht22'){notes.push(`  // ${r.tid}: DHT22 data on ${name} — use the "DHT sensor library"`);continue}
    if(/^neopixel|led-ring/.test(r.type)){notes.push(`  // ${r.tid}: NeoPixel data on ${name} — use Adafruit_NeoPixel`);continue}
    if(/^A\d+$/.test(r.pin)&&/^(SIG|AOUT|AO|OUT|VERT|HORZ|W|1|2)$/.test(r.tp)&&!OUT.has(r.type)&&!PUP.has(r.type)){notes.push(`  // ${r.tid}: read with analogRead(${name})`);continue}
    if(r.type==='hc-sr04')m=r.tp==='TRIG'?'OUTPUT':'INPUT';else if(OUT.has(r.type))m='OUTPUT';else if(PUP.has(r.type))m='INPUT_PULLUP';else m='INPUT';
    setup.push(`  pinMode(${name}, ${m});`)}
  if(i2c.size){inc.add('#include <Wire.h>');notes.push(`  // I2C bus devices: ${[...i2c].join(', ')}`);if(esp&&i2cP.SDA&&i2cP.SCL){lines.push(`const int I2C_SDA = ${i2cP.SDA};`,`const int I2C_SCL = ${i2cP.SCL};`);setup.push('  Wire.begin(I2C_SDA, I2C_SCL);')}else setup.push('  Wire.begin();')}
  for(const [id,u] of Object.entries(uart)){const pre=(id+'_').toUpperCase().replace(/[^A-Z0-9_]/g,'_'),pms=/^pms/.test(byId(id)?.type||'')?' — PMS7003 sends 32-byte frames at 9600 baud':'';
    if(esp&&u.tx!=null)setup.push(`  Serial1.begin(9600, SERIAL_8N1, ${pre}TX, ${u.rx!=null?pre+'RX':'-1'});  // ${id} UART${pms}`);else notes.push(`  // ${id}: UART at ${pre}TX/${pre}RX — use SoftwareSerial or a hardware port${pms}`)}
  return [`// ${state.name} — pin map for ${b.id} (${REG[b.type].name})`,boards.length>1?`// ${boards.length} boards in the circuit; this map covers ${b.id}.`:null,'',...inc,inc.size?'':null,...lines,'',...glob,glob.length?'':null,'void setup() {',`  Serial.begin(${esp?115200:9600});`,...setup,...notes,'}','','void loop() {','  // your code here','}'].filter(x=>x!==null).join('\n');
}

