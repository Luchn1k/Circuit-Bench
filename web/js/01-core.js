/* Small helpers shared by every other file ($, $$, esc, ...). */
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const P=9.6;
const shade=(h,f)=>{const n=parseInt(h.slice(1),16),c=[n>>16,n>>8&255,n&255].map(v=>Math.max(0,Math.min(255,Math.round(f<0?v*(1+f):v+(255-v)*f))));return '#'+c.map(v=>v.toString(16).padStart(2,'0')).join('')};
const WC={green:'#16a34a',red:'#dc2626',black:'var(--wk)',blue:'#2563eb',yellow:'#eab308',orange:'#f97316',purple:'#9333ea',white:'var(--ww)',gray:'#6b7280',brown:'#92400e',cyan:'#06b6d4',magenta:'#db2777'};
const WCX={...WC,black:'#1f1f1f',white:'#d0d0d0'};
const LEDC={red:'#e8312f',green:'#22b14c',blue:'#2f6fe0',yellow:'#f4c20d',white:'#ffffff',orange:'#ff8a00'};

