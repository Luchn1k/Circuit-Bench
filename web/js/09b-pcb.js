/* PCB view: sends the circuit to POST /api/pcb (tscircuit places and routes it) and shows the board.
   The AI assistant can open the same window with its generate_pcb tool (action type 'pcb').
   Controls: trace thickness, part outlines / labels on or off (regenerate), interactive zoom/pan,
   exports: SVG, PNG at a chosen size, KiCad project, Gerber + drill, BOM and circuit JSON. */
const PCBX={last:null,busy:false,opts:{router:'freerouting',layers:2,packing:'normal',trace_width:.25,power_width:.5,outlines:true,labels:true},png:{mode:'px',w:2000,h:0,lock:true,dpi:300,mirror:false},prints:[],selPrint:null};
const pcbEsc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function pcbDownload(name,data,type){const a=document.createElement('a');a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type:type||'text/plain'}));a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},800)}
/* shared CRC32 table for ZIP and PNG pHYs DPI chunk */
const PCB_CRC=(()=>{const T=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;T[n]=c>>>0}return b=>{let c=~0;for(let i=0;i<b.length;i++)c=T[(c^b[i])&255]^(c>>>8);return ~c>>>0}})();
/* minimal store-only ZIP writer (no library) for KiCad / Gerber bundles */
function pcbZip(files){const te=new TextEncoder(),u16=v=>[v&255,v>>>8&255],u32=v=>[v&255,v>>>8&255,v>>>16&255,v>>>24&255];
  const parts=[],cd=[];let off=0;
  for(const [name,text] of Object.entries(files)){const nb=te.encode(name),db=te.encode(text),c=PCB_CRC(db);
    const lh=new Uint8Array([0x50,0x4b,3,4,...u16(20),...u16(0),...u16(0),...u16(0),...u16(0x21),...u32(c),...u32(db.length),...u32(db.length),...u16(nb.length),...u16(0),...nb]);
    parts.push(lh,db);cd.push(new Uint8Array([0x50,0x4b,1,2,...u16(20),...u16(20),...u16(0),...u16(0),...u16(0),...u16(0x21),...u32(c),...u32(db.length),...u32(db.length),...u16(nb.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(off),...nb]));off+=lh.length+db.length}
  const cdSize=cd.reduce((a,b)=>a+b.length,0);
  return new Blob([...parts,...cd,new Uint8Array([0x50,0x4b,5,6,0,0,0,0,...u16(cd.length),...u16(cd.length),...u32(cdSize),...u32(off),0,0])],{type:'application/zip'})}
/* inject PNG pHYs chunk (pixels per meter) so printers and editors open the PNG at exact 1:1 physical mm */
async function pcbInjectDpi(blob,dpi){
  const buf=new Uint8Array(await blob.arrayBuffer());
  if(buf.length<33||buf[0]!==0x89||buf[1]!==0x50)return blob;
  const ppm=Math.round(dpi/0.0254), be32=v=>[(v>>>24)&255,(v>>>16)&255,(v>>>8)&255,v&255];
  const body=new Uint8Array([0x70,0x48,0x59,0x73,...be32(ppm),...be32(ppm),1]); // "pHYs" + X ppm + Y ppm + meter
  const chunk=new Uint8Array([0,0,0,9,...body,...be32(PCB_CRC(body))]);
  const out=new Uint8Array(buf.length+chunk.length);
  out.set(buf.subarray(0,33),0);out.set(chunk,33);out.set(buf.subarray(33),33+chunk.length);
  return new Blob([out],{type:'image/png'});
}
/* crop SVG viewBox tightly to the pcb_board outline so 1:1 print width/height equals exact board_mm */
function pcbCropToBoard(svg){
  const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
  const bd=doc.querySelector('[data-type="pcb_board"]');
  if(!bd)return svg;
  const d=bd.getAttribute('d')||'';
  const nums=(d.match(/-?\d*\.?\d+(?:e[+-]?\d+)?/gi)||[]).map(Number);
  if(nums.length<4)return svg;
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(let i=0;i+1<nums.length;i+=2){minX=Math.min(minX,nums[i]);maxX=Math.max(maxX,nums[i]);minY=Math.min(minY,nums[i+1]);maxY=Math.max(maxY,nums[i+1])}
  if(!(maxX>minX&&maxY>minY))return svg;
  const root=doc.documentElement;
  root.setAttribute('viewBox',`${minX} ${minY} ${maxX-minX} ${maxY-minY}`);
  return new XMLSerializer().serializeToString(root);
}
const PCB_OUTLINE_SEL='[data-type="pcb_silkscreen_rect"],[data-type="pcb_silkscreen_path"],[data-type="pcb_silkscreen_line"],[data-type="pcb_silkscreen_circle"],[data-type="pcb_fabrication_note_path"],[data-type="pcb_fabrication_note_rect"]';
const PCB_LABEL_SEL='[data-type="pcb_silkscreen_text"],[data-type="pcb_fabrication_note_text"]';
function pcbPrintMarkup(p,forExport){
  const tf=`translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${p.rot||0})`;
  const op=(p.opacity??1).toFixed(2);
  if(p.kind==='text'){
    const fs=p.size||18, wt=p.bold?'700':'500';
    const estW=Math.max(fs*2,(p.text||'').length*fs*0.64), estH=fs*1.25;
    const body=`<text x="0" y="0" text-anchor="middle" dominant-baseline="central" fill="${pcbEsc(p.color||'#f2eda1')}" font-family="Geist Mono,monospace" font-size="${fs}" font-weight="${wt}" opacity="${op}">${pcbEsc(p.text||'')}</text>`;
    if(forExport)return `<g transform="${tf}">${body}</g>`;
    return `<g class="pcb-pr-item" data-pid="${p.id}" transform="${tf}"><rect x="${(-estW/2-4).toFixed(1)}" y="${(-estH/2-3).toFixed(1)}" width="${(estW+8).toFixed(1)}" height="${(estH+6).toFixed(1)}" fill="transparent"/>${body}</g>`;
  }
  const w=p.w||80, h=p.h||80;
  const flt=p.tint==='white'?'brightness(0) invert(1)':p.tint==='silk'?'brightness(0) invert(1) sepia(1) saturate(2.2) hue-rotate(12deg)':'';
  const st=flt?` style="filter:${flt}"`:'';
  const body=`<image href="${p.src}" x="${(-w/2).toFixed(2)}" y="${(-h/2).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" preserveAspectRatio="none" opacity="${op}"${st}/>`;
  if(forExport)return `<g transform="${tf}">${body}</g>`;
  return `<g class="pcb-pr-item" data-pid="${p.id}" transform="${tf}">${body}</g>`;
}
function pcbFilterSvg(svg,outlines,labels,prints){
  if(!svg)return svg;
  const hasPrints=prints&&prints.length>0;
  if(outlines&&labels&&!hasPrints)return svg;
  const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
  if(!outlines)doc.querySelectorAll(PCB_OUTLINE_SEL).forEach(el=>el.remove());
  if(!labels)doc.querySelectorAll(PCB_LABEL_SEL).forEach(el=>el.remove());
  if(hasPrints){
    const g=doc.createElementNS('http://www.w3.org/2000/svg','g');
    g.setAttribute('id','cb-custom-prints');
    const frag=new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${prints.map(p=>pcbPrintMarkup(p,true)).join('')}</svg>`,'image/svg+xml');
    while(frag.documentElement.firstChild)g.appendChild(doc.importNode(frag.documentElement.firstChild,true));
    doc.documentElement.appendChild(g);
  }
  return new XMLSerializer().serializeToString(doc.documentElement);
}
function pcbApplyLayers(vp,outlines,labels){
  vp.querySelectorAll(PCB_OUTLINE_SEL).forEach(el=>{el.style.display=outlines?'':'none'});
  vp.querySelectorAll(PCB_LABEL_SEL).forEach(el=>{el.style.display=labels?'':'none'});
}
function pcbSvgSize(svg){const m=svg.match(/viewBox="[-\d.e]+[ ,]+[-\d.e]+[ ,]+([\d.e]+)[ ,]+([\d.e]+)"/),w=svg.match(/<svg[^>]*\swidth="([\d.]+)/),h=svg.match(/<svg[^>]*\sheight="([\d.]+)/);
  const W=m?+m[1]:w?+w[1]:1000,H=m?+m[2]:h?+h[1]:700;return {w:W,h:H,r:W/H||1}}
function pcbPng(svg,W,H,name,opts){const {dpi,mirror}=opts||{};
  return new Promise((ok,no)=>{const s=svg.replace(/<svg([^>]*)>/,(a,at)=>'<svg'+at.replace(/\s(width|height)="[^"]*"/g,'')+` width="${W}" height="${H}">`),img=new Image();
  img.onload=()=>{const c=document.createElement('canvas');c.width=W;c.height=H;const ctx=c.getContext('2d');
    if(mirror){ctx.translate(W,0);ctx.scale(-1,1)}
    ctx.drawImage(img,0,0,W,H);
    c.toBlob(async b=>{if(!b){no(new Error('Image too large for this browser; try a smaller DPI or size'));return}
      const out=dpi?await pcbInjectDpi(b,dpi):b;pcbDownload(name,out);ok()},'image/png')};
  img.onerror=()=>no(new Error('Could not draw the image'));img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(s)})}

function pcbShow(r){PCBX.last=r;const s=r.stats||{},o=Object.assign({},PCBX.opts,r.options||{});PCBX.opts=o;
  const kf=r.kicad||{},gf=r.gerber||{},ex=r.extra||{},aspect=pcbSvgSize(r.pcb_svg||'').r;
  const P=PCBX.png;if(!P.w)P.w=2000;P.h=Math.round(P.w/aspect);
  const probs=(r.errors||[]).length?`<div class="pcb-alert err"><b>Routing issues:</b> ${r.errors.slice(0,4).map(pcbEsc).join(' · ')}</div>`:'';
  const warns=(r.warnings||[]).length?`<div class="pcb-alert warn">${r.warnings.slice(0,3).map(pcbEsc).join(' · ')}</div>`:'';
  openM('PCB Layout',`<div class="pcb-ui">
    <div class="pcb-main">
      <div class="pcb-top">
        <div class="pcb-seg" role="tablist">
          <button type="button" data-pv="pcb" aria-pressed="true">PCB</button>
          <button type="button" data-pv="sch" aria-pressed="false">Schematic</button>
        </div>
        <div class="pcb-stats">
          <span>${s.router==='freerouting'?'Freerouting':'Built-in'}</span>
          <span>${o.layers===1?'1-layer':'2-layer'}</span>
          <span>${s.parts||0} parts</span>
          <span>${(s.board_mm||[0,0]).join(' × ')} mm</span>
          <span>${s.traces||0} traces</span>
          <span>${s.nets||0} nets</span>
        </div>
        <div class="pcb-zoom">
          <button type="button" id="pvZo" title="Zoom out">−</button>
          <span class="pcb-zl" id="pvZl">100%</span>
          <button type="button" id="pvZi" title="Zoom in">+</button>
          <button type="button" id="pvFit" title="Reset view">Fit</button>
        </div>
      </div>
      ${probs}${warns}
      <div class="pcb-stage" id="pvStage"><div class="pcb-vp" id="pvVp"></div></div>
      <p class="pcb-hint">${o.layers===1?'Single copper layer (red, no crossings)':'Red = top copper · Blue = bottom copper'} · Scroll or double-click to zoom · grab &amp; drag to pan.</p>
    </div>
    <div class="pcb-side">
      <section class="pcb-sec">
        <h3>Design</h3>
        <div class="pcb-fld">Autorouter
          <div class="pcb-seg" style="width:100%" role="group" aria-label="Autorouter">
            <button type="button" style="flex:1" data-rt="freerouting" aria-pressed="${o.router!=='builtin'?'true':'false'}">Freerouting</button>
            <button type="button" style="flex:1" data-rt="builtin" aria-pressed="${o.router==='builtin'?'true':'false'}">Built-in</button>
          </div>
        </div>
        <div class="pcb-fld">Copper layers
          <div class="pcb-seg" style="width:100%" role="group" aria-label="Copper layers">
            <button type="button" style="flex:1" data-ly="1" aria-pressed="${o.layers===1?'true':'false'}">Single (1L)</button>
            <button type="button" style="flex:1" data-ly="2" aria-pressed="${o.layers!==1?'true':'false'}">Double (2L)</button>
          </div>
        </div>
        <div class="pcb-fld">Board fit
          <div class="pcb-seg" style="width:100%" role="group" aria-label="Board fit">
            <button type="button" style="flex:1" data-pk="normal" aria-pressed="${o.packing!=='tight'?'true':'false'}">Normal</button>
            <button type="button" style="flex:1" data-pk="tight" aria-pressed="${o.packing==='tight'?'true':'false'}">Tight</button>
          </div>
        </div>
        <div class="pcb-grid2">
          <label class="pcb-fld">Signal trace<div class="pcb-inp"><input id="pvTw" type="number" value="${o.trace_width}" min="0.1" max="2" step="0.05"><span>mm</span></div></label>
          <label class="pcb-fld">Power / GND<div class="pcb-inp"><input id="pvPw" type="number" value="${o.power_width}" min="0.1" max="2" step="0.05"><span>mm</span></div></label>
        </div>
        <div class="pcb-togs">
          <label class="pcb-tog"><span>Part outlines</span><input type="checkbox" id="pvOut" ${o.outlines?'checked':''}></label>
          <label class="pcb-tog"><span>Pin &amp; part labels</span><input type="checkbox" id="pvLab" ${o.labels?'checked':''}></label>
        </div>
        <button type="button" class="tb pri pcb-btn-full" id="pvRegen">Regenerate PCB</button>
      </section>
      <section class="pcb-sec">
        <h3>Board Print (Overlay)</h3>
        <div class="pcb-grid2">
          <button type="button" class="tb" style="justify-content:center" id="pvAddTxt">+ Text</button>
          <button type="button" class="tb" style="justify-content:center" id="pvAddImg">+ PNG</button>
          <input type="file" id="pvImgIn" accept="image/png,image/jpeg,image/svg+xml,image/webp" hidden>
        </div>
        <div class="pcb-pr-list" id="pvPrList"></div>
        <div id="pvPrEdit"></div>
      </section>
      <section class="pcb-sec">
        <h3>Export PNG</h3>
        <div class="pcb-seg" style="width:100%" role="group" aria-label="PNG scale mode">
          <button type="button" style="flex:1" data-pm="px" aria-pressed="${P.mode!=='scale'?'true':'false'}">Custom px</button>
          <button type="button" style="flex:1" data-pm="scale" aria-pressed="${P.mode==='scale'?'true':'false'}">1:1 Print</button>
        </div>
        <div id="pvPngPx" style="display:${P.mode==='scale'?'none':'flex'};flex-direction:column;gap:8px">
          <div class="pcb-grid2">
            <label class="pcb-fld">Width<div class="pcb-inp"><input id="pvW" type="number" value="${P.w}" min="16" max="16000" step="100"><span>px</span></div></label>
            <label class="pcb-fld">Height<div class="pcb-inp"><input id="pvH" type="number" value="${P.h}" min="16" max="16000" step="100"><span>px</span></div></label>
          </div>
          <div class="pcb-presets">
            <button type="button" data-pre="1024">1K</button>
            <button type="button" data-pre="2048">2K</button>
            <button type="button" data-pre="4096">4K</button>
            <button type="button" data-pre="8192">8K</button>
          </div>
          <label class="pcb-tog"><span>Lock aspect ratio</span><input type="checkbox" id="pvLock" ${P.lock?'checked':''}></label>
        </div>
        <div id="pvPngSc" style="display:${P.mode==='scale'?'flex':'none'};flex-direction:column;gap:8px">
          <div class="pcb-stats" style="justify-content:space-between">
            <span>${(s.board_mm||[0,0])[0]} × ${(s.board_mm||[0,0])[1]} mm</span>
            <span id="pvScPx"></span>
          </div>
          <label class="pcb-fld">Print resolution<div class="pcb-inp"><input id="pvDpi" type="number" value="${P.dpi||300}" min="72" max="1200" step="50"><span>DPI</span></div></label>
          <div class="pcb-presets">
            <button type="button" data-dpi="300">300</button>
            <button type="button" data-dpi="600">600</button>
            <button type="button" data-dpi="1200">1200</button>
          </div>
          <label class="pcb-tog" title="Flip horizontally for toner-transfer / iron-on etching"><span>Mirror (toner transfer)</span><input type="checkbox" id="pvMir" ${P.mirror?'checked':''}></label>
        </div>
        <button type="button" class="tb pcb-btn-full" id="pvPng">${P.mode==='scale'?'Download 1:1 Print PNG':'Download PNG'}</button>
      </section>
      <section class="pcb-sec">
        <h3>CAD &amp; Manufacturing</h3>
        <div class="pcb-exps">
          ${Object.keys(kf).length?'<button type="button" class="pcb-exp" id="pvKi"><div><b>KiCad project</b><small>.zip · pcb, sch, pro</small></div><span class="pcb-dl">↓</span></button>':''}
          ${Object.keys(gf).length?'<button type="button" class="pcb-exp" id="pvGb"><div><b>Gerber + Drill</b><small>.zip · fab ready</small></div><span class="pcb-dl">↓</span></button>':''}
          <button type="button" class="pcb-exp" id="pvSvg"><div><b>Vector SVG</b><small>current view</small></div><span class="pcb-dl">↓</span></button>
          ${Object.keys(ex).length?'<button type="button" class="pcb-exp" id="pvEx"><div><b>BOM &amp; Circuit JSON</b><small>.csv + .circuit.json</small></div><span class="pcb-dl">↓</span></button>':''}
        </div>
      </section>
    </div>
    <div class="pcb-busy" id="pvBusy" aria-live="polite"><div class="pcb-busy-card"><div class="pcb-spin"></div><b id="pvBusyT">Working…</b><small id="pvBusyS"></small></div></div>
  </div>`);

  const stage=$('#pvStage'),vp=$('#pvVp'),zl=$('#pvZl'),busyEl=$('#pvBusy'),busyT=$('#pvBusyT'),busyS=$('#pvBusyS'),base=(s.name||'pcb').toString().replace(/[^\w-]+/g,'_');
  const withLoad=async(title,sub,fn)=>{
    busyT.textContent=title;busyS.textContent=sub||'';busyEl.classList.add('on');
    await new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)));
    try{return await fn()}finally{busyEl.classList.remove('on')}
  };
  let view='pcb',svgEl=null,baseVB=null,vb=null,ptrs=new Map(),drag=null,pinch=null,prDrag=null;
  const curRaw=()=>(view==='pcb'?r.pcb_svg:r.schematic_svg)||'';
  const cur=()=>view==='pcb'?pcbFilterSvg(curRaw(),$('#pvOut').checked,$('#pvLab').checked,PCBX.prints):curRaw();
  const applyVB=()=>{if(!svgEl||!vb||!baseVB)return;
    svgEl.setAttribute('viewBox',`${vb.x.toFixed(2)} ${vb.y.toFixed(2)} ${vb.w.toFixed(2)} ${vb.h.toFixed(2)}`);
    zl.textContent=Math.round((baseVB.w/vb.w)*100)+'%'};
  const reset=()=>{if(!baseVB)return;vb={...baseVB};applyVB()};
  const applyVis=()=>{if(view==='pcb')pcbApplyLayers(vp,$('#pvOut').checked,$('#pvLab').checked)};

  const printBounds=p=>{
    if(p.kind==='text'){const fs=p.size||18;return {w:Math.max(fs*2,(p.text||'').length*fs*0.64)+8,h:fs*1.25+6}}
    return {w:p.w||80,h:p.h||80};
  };
  const renderPrints=()=>{
    if(!svgEl||view!=='pcb')return;
    let g=svgEl.querySelector('#cb-custom-prints');
    if(!g){g=document.createElementNS('http://www.w3.org/2000/svg','g');g.id='cb-custom-prints';svgEl.appendChild(g)}
    const sw=vb?Math.max(1,vb.w/450):1.5, hs=sw*4.5;
    g.innerHTML=PCBX.prints.map(p=>{
      let out=pcbPrintMarkup(p,false);
      if(p.id===PCBX.selPrint){
        const b=printBounds(p), tf=`translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${p.rot||0})`;
        out+=`<g transform="${tf}"><rect x="${(-b.w/2).toFixed(1)}" y="${(-b.h/2).toFixed(1)}" width="${b.w.toFixed(1)}" height="${b.h.toFixed(1)}" fill="none" stroke="#ff4f00" stroke-width="${sw.toFixed(2)}" stroke-dasharray="${(sw*3).toFixed(1)} ${(sw*2).toFixed(1)}"/>`
          +`<rect class="pcb-pr-handle" data-rh="${p.id}" x="${(b.w/2-hs).toFixed(1)}" y="${(b.h/2-hs).toFixed(1)}" width="${(hs*2).toFixed(1)}" height="${(hs*2).toFixed(1)}" rx="${(hs*0.3).toFixed(1)}" fill="#ff4f00" stroke="#fff" stroke-width="${(sw*0.8).toFixed(2)}"/></g>`;
      }
      return out;
    }).join('');
  };
  const renderPrintUI=()=>{
    const list=$('#pvPrList'), ed=$('#pvPrEdit');
    if(!list||!ed)return;
    list.innerHTML=PCBX.prints.length?PCBX.prints.map(p=>`<button type="button" class="pcb-pr-chip" data-psel="${p.id}" aria-selected="${p.id===PCBX.selPrint?'true':'false'}"><span>${p.kind==='text'?'T · '+pcbEsc(p.text||'(empty)'):'🖼 · '+pcbEsc(p.name||'PNG')}</span><small style="color:var(--mut)">${p.kind==='text'?Math.round(p.size):Math.round(p.w)}</small></button>`).join(''):'<p class="note" style="margin:0">Add logos or labels onto the board print (non-copper). Drag to place.</p>';
    list.querySelectorAll('[data-psel]').forEach(b=>b.onclick=()=>{PCBX.selPrint=b.dataset.psel;renderPrints();renderPrintUI()});
    const p=PCBX.prints.find(x=>x.id===PCBX.selPrint);
    if(!p){ed.innerHTML='';return}
    if(p.kind==='text'){
      ed.innerHTML=`<div class="pcb-pr-box">
        <label class="pcb-fld">Text<div class="pcb-inp"><input id="prTxt" type="text" value="${pcbEsc(p.text)}"></div></label>
        <div class="pcb-grid2">
          <label class="pcb-fld">Size<div class="pcb-inp"><input id="prSz" type="number" value="${Math.round(p.size)}" min="4" max="300" step="2"></div></label>
          <label class="pcb-fld">Rotate<div class="pcb-inp"><input id="prRot" type="number" value="${Math.round(p.rot||0)}" min="-360" max="360" step="15"><span>°</span></div></label>
        </div>
        <div class="pcb-pr-row">
          <input id="prCol" type="color" value="${pcbEsc(p.color||'#f2eda1')}" title="Print colour">
          <label class="pcb-tog" style="flex:1"><span>Bold</span><input type="checkbox" id="prBold" ${p.bold?'checked':''}></label>
        </div>
        <button type="button" class="pcb-pr-del" id="prDel">Delete text</button>
      </div>`;
      $('#prTxt').oninput=e=>{p.text=e.target.value;renderPrints();const c=list.querySelector(`[data-psel="${p.id}"] span`);if(c)c.textContent='T · '+(p.text||'(empty)')};
      $('#prSz').oninput=e=>{p.size=Math.max(4,+e.target.value||18);renderPrints()};
      $('#prRot').oninput=e=>{p.rot=+e.target.value||0;renderPrints()};
      $('#prCol').oninput=e=>{p.color=e.target.value;renderPrints()};
      $('#prBold').onchange=e=>{p.bold=e.target.checked;renderPrints()};
    }else{
      ed.innerHTML=`<div class="pcb-pr-box">
        <div class="pcb-grid2">
          <label class="pcb-fld">Size<div class="pcb-inp"><input id="prW" type="number" value="${Math.round(p.w)}" min="8" max="2000" step="5"></div></label>
          <label class="pcb-fld">Rotate<div class="pcb-inp"><input id="prRot" type="number" value="${Math.round(p.rot||0)}" min="-360" max="360" step="15"><span>°</span></div></label>
        </div>
        <div class="pcb-pr-row">
          <select id="prTint" title="Print style"><option value="" ${!p.tint?'selected':''}>Original colour</option><option value="silk" ${p.tint==='silk'?'selected':''}>Yellow silkscreen</option><option value="white" ${p.tint==='white'?'selected':''}>White silkscreen</option></select>
          <div class="pcb-inp" style="width:74px" title="Opacity"><input id="prOp" type="number" value="${Math.round((p.opacity??1)*100)}" min="10" max="100" step="10"><span>%</span></div>
        </div>
        <button type="button" class="pcb-pr-del" id="prDel">Delete image</button>
      </div>`;
      $('#prW').oninput=e=>{const nw=Math.max(8,+e.target.value||80);p.h=nw/(p.aspect||1);p.w=nw;renderPrints()};
      $('#prRot').oninput=e=>{p.rot=+e.target.value||0;renderPrints()};
      $('#prTint').onchange=e=>{p.tint=e.target.value;renderPrints()};
      $('#prOp').oninput=e=>{p.opacity=Math.min(1,Math.max(.1,(+e.target.value||100)/100));renderPrints()};
    }
    $('#prDel').onclick=()=>{PCBX.prints=PCBX.prints.filter(x=>x.id!==p.id);PCBX.selPrint=null;renderPrints();renderPrintUI()};
  };

  $('#pvAddTxt').onclick=()=>{
    if(!baseVB)return;
    const id='pr_'+Math.random().toString(36).slice(2,7);
    const sz=Math.max(10,Math.round(baseVB.h*0.045));
    PCBX.prints.push({id,kind:'text',text:state.name||'BOARD v1.0',x:baseVB.x+baseVB.w/2,y:baseVB.y+baseVB.h/2,size:sz,rot:0,color:'#f2eda1',bold:true,opacity:1});
    PCBX.selPrint=id;renderPrints();renderPrintUI();
  };
  $('#pvAddImg').onclick=()=>$('#pvImgIn').click();
  $('#pvImgIn').onchange=e=>{
    const f=e.target.files?.[0];e.target.value='';if(!f||!baseVB)return;
    withLoad('Loading image…',f.name,()=>new Promise((ok,no)=>{
      const rd2=new FileReader();
      rd2.onerror=()=>no(new Error('Could not read image'));
      rd2.onload=()=>{
        const im=new Image();
        im.onerror=()=>no(new Error('Unsupported image file'));
        im.onload=()=>{
          const aspect=(im.naturalWidth||1)/(im.naturalHeight||1);
          const w=Math.max(24,Math.round(baseVB.w*0.18)), h=w/aspect;
          const id='pr_'+Math.random().toString(36).slice(2,7);
          PCBX.prints.push({id,kind:'img',name:f.name,src:rd2.result,x:baseVB.x+baseVB.w/2,y:baseVB.y+baseVB.h/2,w,h,aspect,rot:0,opacity:1,tint:''});
          PCBX.selPrint=id;renderPrints();renderPrintUI();ok();
        };
        im.src=rd2.result;
      };
      rd2.readAsDataURL(f);
    })).catch(x=>toast(x.message,'err'));
  };

  const draw=()=>{vp.innerHTML=curRaw()||'<p class="note">Nothing to show.</p>';
    svgEl=vp.querySelector('svg');
    if(svgEl){
      const raw=svgEl.getAttribute('viewBox');
      if(raw){const [x,y,w,h]=raw.trim().split(/[\s,]+/).map(Number);baseVB={x,y,w,h}}
      else{const sz=pcbSvgSize(curRaw());baseVB={x:0,y:0,w:sz.w,h:sz.h}}
      svgEl.removeAttribute('width');svgEl.removeAttribute('height');
      svgEl.setAttribute('preserveAspectRatio','xMidYMid meet');
      applyVis();reset();renderPrints();renderPrintUI();
    }};
  const screenToSvg=(cx,cy)=>{
    const rc=stage.getBoundingClientRect();
    const s=Math.min(rc.width/vb.w,rc.height/vb.h);
    const ox=rc.left+(rc.width-vb.w*s)/2, oy=rc.top+(rc.height-vb.h*s)/2;
    return {x:vb.x+(cx-ox)/s, y:vb.y+(cy-oy)/s, s};
  };
  const zoomAt=(factor,cx,cy)=>{
    if(!vb||!baseVB)return;
    const curZ=baseVB.w/vb.w, nextZ=Math.min(25,Math.max(.4,curZ*factor));
    const f=curZ/nextZ;
    const rc=stage.getBoundingClientRect();
    const pt=screenToSvg(cx??(rc.left+rc.width/2),cy??(rc.top+rc.height/2));
    vb.x=pt.x-(pt.x-vb.x)*f;
    vb.y=pt.y-(pt.y-vb.y)*f;
    vb.w*=f; vb.h*=f;
    applyVB();renderPrints();
  };

  $('#pvOut').onchange=()=>{PCBX.opts.outlines=$('#pvOut').checked;applyVis()};
  $('#pvLab').onchange=()=>{PCBX.opts.labels=$('#pvLab').checked;applyVis()};

  $('#pvZi').onclick=()=>zoomAt(1.35);
  $('#pvZo').onclick=()=>zoomAt(1/1.35);
  $('#pvFit').onclick=()=>{reset();renderPrints()};
  stage.addEventListener('wheel',e=>{e.preventDefault();e.stopPropagation();zoomAt(e.deltaY<0?1.2:1/1.2,e.clientX,e.clientY)},{passive:false});
  stage.ondblclick=e=>{if(e.target.closest('.pcb-pr-item,.pcb-pr-handle'))return;e.preventDefault();zoomAt(2,e.clientX,e.clientY)};
  stage.onpointerdown=e=>{
    e.preventDefault();e.stopPropagation();
    const rh=view==='pcb'&&e.target.closest('.pcb-pr-handle');
    const itEl=view==='pcb'&&!rh&&e.target.closest('.pcb-pr-item');
    stage.setPointerCapture(e.pointerId);
    if(rh){
      const p=PCBX.prints.find(x=>x.id===rh.dataset.rh);
      if(p){const pt=screenToSvg(e.clientX,e.clientY);prDrag={mode:'resize',p,d0:Math.max(4,Math.hypot(pt.x-p.x,pt.y-p.y)),s0:p.kind==='text'?p.size:p.w}}
      return;
    }
    if(itEl){
      const p=PCBX.prints.find(x=>x.id===itEl.dataset.pid);
      if(p){
        PCBX.selPrint=p.id;renderPrints();renderPrintUI();
        const pt=screenToSvg(e.clientX,e.clientY);
        prDrag={mode:'move',p,ox:pt.x-p.x,oy:pt.y-p.y};
      }
      return;
    }
    if(PCBX.selPrint){PCBX.selPrint=null;renderPrints();renderPrintUI()}
    ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(ptrs.size===1){
      drag={x:e.clientX,y:e.clientY,vx:vb.x,vy:vb.y};
      stage.classList.add('drag');
    }else if(ptrs.size===2){
      drag=null;
      const [a,b]=[...ptrs.values()];
      pinch={d:Math.hypot(a.x-b.x,a.y-b.y)};
    }
  };
  stage.onpointermove=e=>{
    if(prDrag&&vb){
      const pt=screenToSvg(e.clientX,e.clientY), p=prDrag.p;
      if(prDrag.mode==='move'){p.x=pt.x-prDrag.ox;p.y=pt.y-prDrag.oy;renderPrints()}
      else{
        const sc=Math.max(.15,Math.hypot(pt.x-p.x,pt.y-p.y)/prDrag.d0);
        if(p.kind==='text'){p.size=Math.max(4,prDrag.s0*sc);const inp=$('#prSz');if(inp)inp.value=Math.round(p.size)}
        else{p.w=Math.max(8,prDrag.s0*sc);p.h=p.w/(p.aspect||1);const inp=$('#prW');if(inp)inp.value=Math.round(p.w)}
        renderPrints();
      }
      return;
    }
    if(!ptrs.has(e.pointerId)||!vb)return;
    ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(ptrs.size===2&&pinch){
      const [a,b]=[...ptrs.values()],d=Math.hypot(a.x-b.x,a.y-b.y);
      if(pinch.d>4&&d>4)zoomAt(d/pinch.d,(a.x+b.x)/2,(a.y+b.y)/2);
      pinch.d=d;
    }else if(drag){
      const rc=stage.getBoundingClientRect();
      const s=Math.min(rc.width/vb.w,rc.height/vb.h);
      vb.x=drag.vx-(e.clientX-drag.x)/s;
      vb.y=drag.vy-(e.clientY-drag.y)/s;
      applyVB();
    }
  };
  const endPtr=e=>{prDrag=null;ptrs.delete(e.pointerId);if(ptrs.size<2)pinch=null;if(ptrs.size===0){drag=null;stage.classList.remove('drag')}};
  stage.onpointerup=stage.onpointercancel=endPtr;

  $$('[data-pv]').forEach(b=>b.onclick=()=>{view=b.dataset.pv;$$('[data-pv]').forEach(x=>x.setAttribute('aria-pressed',x===b));
    const ar2=pcbSvgSize(cur()).r;if($('#pvLock').checked){P.h=Math.round((+$('#pvW').value||2000)/ar2);$('#pvH').value=P.h}draw()});
  let selLayers=o.layers===1?1:2, selRouter=o.router==='builtin'?'builtin':'freerouting', selPack=o.packing==='tight'?'tight':'normal';
  $$('[data-rt]').forEach(b=>b.onclick=()=>{selRouter=b.dataset.rt;$$('[data-rt]').forEach(x=>x.setAttribute('aria-pressed',x===b))});
  $$('[data-ly]').forEach(b=>b.onclick=()=>{selLayers=+b.dataset.ly;$$('[data-ly]').forEach(x=>x.setAttribute('aria-pressed',x===b))});
  $$('[data-pk]').forEach(b=>b.onclick=()=>{selPack=b.dataset.pk;$$('[data-pk]').forEach(x=>x.setAttribute('aria-pressed',x===b))});
  const rd=()=>({router:selRouter,layers:selLayers,packing:selPack,trace_width:Math.min(2,Math.max(.1,+$('#pvTw').value||.25)),power_width:Math.min(2,Math.max(.1,+$('#pvPw').value||.25)),outlines:$('#pvOut').checked,labels:$('#pvLab').checked});
  $('#pvRegen').onclick=()=>{PCBX.opts=rd();pcbGenerate(PCBX.opts)};
  $('#pvSvg').onclick=()=>withLoad('Preparing SVG…','Embedding layers and board prints',()=>{pcbDownload(base+(view==='pcb'?'_pcb':'_schematic')+'.svg',cur(),'image/svg+xml')});
  const wI=$('#pvW'),hI=$('#pvH'),lk=$('#pvLock'),dpiI=$('#pvDpi'),mirI=$('#pvMir'),scPx=$('#pvScPx'),pngBtn=$('#pvPng');
  const bmm=s.board_mm||[50,50];
  const updScale=()=>{const d=Math.min(1200,Math.max(72,+dpiI.value||300));P.dpi=d;
    const pw=Math.round((bmm[0]/25.4)*d), ph=Math.round((bmm[1]/25.4)*d);
    if(scPx)scPx.textContent=`${pw} × ${ph} px`;return {d,pw,ph}};
  updScale();
  dpiI.oninput=updScale;
  mirI.onchange=()=>{P.mirror=mirI.checked};
  $$('[data-dpi]').forEach(b=>b.onclick=()=>{dpiI.value=b.dataset.dpi;updScale()});
  $$('[data-pm]').forEach(b=>b.onclick=()=>{
    P.mode=b.dataset.pm;
    $$('[data-pm]').forEach(x=>x.setAttribute('aria-pressed',x===b));
    $('#pvPngPx').style.display=P.mode==='scale'?'none':'flex';
    $('#pvPngSc').style.display=P.mode==='scale'?'flex':'none';
    pngBtn.textContent=P.mode==='scale'?'Download 1:1 Print PNG':'Download PNG';
  });
  wI.oninput=()=>{const ar=pcbSvgSize(cur()).r;P.w=+wI.value||1;if(lk.checked){P.h=Math.round(P.w/ar);hI.value=P.h}else P.h=+hI.value};
  hI.oninput=()=>{const ar=pcbSvgSize(cur()).r;P.h=+hI.value||1;if(lk.checked){P.w=Math.round(P.h*ar);wI.value=P.w}};
  lk.onchange=()=>{P.lock=lk.checked};
  $$('[data-pre]').forEach(b=>b.onclick=()=>{wI.value=b.dataset.pre;wI.oninput()});
  pngBtn.onclick=async()=>{
    if(P.mode==='scale'&&view==='pcb'){
      const {d,pw,ph}=updScale(), mir=mirI.checked;
      try{await withLoad(`Rendering 1:1 PNG (${d} DPI)…`,`Exact ${bmm[0]} × ${bmm[1]} mm (${pw} × ${ph} px)`,()=>pcbPng(pcbCropToBoard(cur()),pw,ph,`${base}_1to1_${bmm[0]}x${bmm[1]}mm_${d}dpi${mir?'_mirror':''}.png`,{dpi:d,mirror:mir}))}
      catch(x){toast(x.message,'err')}
      return;
    }
    const W=Math.round(+wI.value),H=Math.round(+hI.value);
    try{await withLoad(`Rendering ${W} × ${H} PNG…`,'Rasterizing board and custom prints',()=>pcbPng(cur(),W,H,base+(view==='pcb'?'_pcb':'_schematic')+`_${W}x${H}.png`))}
    catch(x){toast(x.message,'err')}
  };
  if($('#pvKi'))$('#pvKi').onclick=()=>withLoad('Packaging KiCad project…','Bundling .kicad_pcb, .kicad_sch, .kicad_pro',()=>{pcbDownload(base+'_kicad.zip',pcbZip(kf))});
  if($('#pvGb'))$('#pvGb').onclick=()=>withLoad('Packaging Gerber files…','Bundling copper, mask, silkscreen & drill',()=>{pcbDownload(base+'_gerber.zip',pcbZip(gf))});
  if($('#pvEx'))$('#pvEx').onclick=()=>withLoad('Exporting BOM & JSON…','Preparing files for download',()=>{for(const [n,t] of Object.entries(ex))pcbDownload(n,t,n.endsWith('.csv')?'text/csv':'application/json')});
  draw()}

function pcbPayload(){const N=nets(),parts=state.parts.filter(p=>!REG[p.type].bb&&!REG[p.type].virt).map(p=>{const g=RT[p.id]?.g;
    return {id:p.id,type:p.type,model:REG[p.type]?.name||p.type,attrs:p.attrs||{},board:!!REG[p.type].board,
      x:Math.round(p.x*10)/10,y:Math.round(p.y*10)/10,rot:p.rot||0,
      w:g?Math.round(g.w*10)/10:null,h:g?Math.round(g.h*10)/10:null,
      pins:(g?.pins||[]).map(q=>q.name),
      pin_pos:(g?.pins||[]).map(q=>({name:q.name,x:Math.round(q.x*10)/10,y:Math.round(q.y*10)/10}))}}),ids=new Set(parts.map(p=>p.id));
  const wired=new Set(state.wires.flatMap(w=>[w.a,w.b]));
  return {name:state.name,parts,wired_pins:[...wired],nets:N.list.map(n=>({name:n.name,global:n.glob,keys:n.keys.filter(k=>ids.has(split(k)[0]))})).filter(n=>n.keys.length)}}

async function pcbGenerate(opts){if(PCBX.busy)return;const body=Object.assign(pcbPayload(),{options:opts||PCBX.opts});
  if(!body.parts.length){toast('Add some parts first');return}
  PCBX.busy=true;const b=$('#bPcb');b.disabled=true;b.textContent='PCB…';
  const useOpts=opts||PCBX.opts;
  const rName=useOpts.router==='builtin'?'built-in router':'Freerouting';
  const lName=useOpts.layers===1?'1-layer':'2-layer';
  openM('PCB Layout',`<div class="pcb-load"><div class="pcb-spin"></div><div><b>Generating ${lName} PCB (${rName})…</b><p class="note">Placing footprints and autorouting traces. This can take a few seconds.</p></div></div>`);
  try{const r=await aiFetch('/api/pcb',body,180000);
    if(!r.ok){openM('PCB Layout',`<div class="pcb-alert err">${(r.errors||['PCB generation failed']).map(pcbEsc).join('<br>')}</div>`+(r.setup?'<p class="note">One-time setup: install Node.js, then run <code>npm install</code> in <code>circuit-agent/pcb</code> and restart the server.</p>':''))}
    else{r.stats=Object.assign({name:state.name},r.stats);pcbShow(r)}}
  catch(e){openM('PCB Layout',`<div class="pcb-alert err">Could not reach the server (${pcbEsc(e.message)}). Start it with <code>python server.py</code>.</div>`)}
  finally{PCBX.busy=false;b.disabled=false;b.textContent='PCB'}}
$('#bPcb').onclick=()=>pcbGenerate();
