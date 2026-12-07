/* Start-up: runs last, after every other file has been loaded. */
/* ---------- boot ---------- */
if(window.__wkFail)$('#cdnNote').style.display='block';
buildLib();applyView();
try{DES.list=JSON.parse(localStorage.getItem('cb-designs')||'[]').filter(d=>d&&d.id);DES.cur=localStorage.getItem('cb-cur')||''}catch(e){DES.list=[]}
if(!DES.list.length){let old=null;try{old=JSON.parse(localStorage.getItem('circuit-bench-v1')||'null')}catch(e){}  /* move the single saved circuit of older versions into the designs list */
  if(old&&Array.isArray(old.parts)&&Array.isArray(old.wires))openState(old,desId());else{DES.cur=desId();loadTpl(TPL.find(t=>t.n==="Blink")||TPL[1])}}
else openDesign(DES.list.some(d=>d.id===DES.cur)?DES.cur:DES.list[0].id);
mode();btns();
aiCheck();
/* keep the AI dot honest: a quiet health check every 30 s while the tab is visible; redraw only when the status changes */
setInterval(async()=>{if(document.hidden||AI.busy||AI.status==='checking')return;let st;
  try{const j=await aiFetch('/api/health',null,4000);st=j.ok?'online':'offline'}catch(e){st='offline'}
  if(st!==AI.status){if(st==='online')aiCheck();else{AI.status='offline';aiUI()}}},30000);
try{if(!localStorage.getItem('cb-tour'))setTimeout(()=>{if(!$('#modal').classList.contains('on'))tour(0)},900)}catch(e){}
