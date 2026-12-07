/* Code editor + in-browser simulation (AVR CPU, power model, simulated sensors and displays). */
/* ---------- code + simulation ----------
   The server compiles the sketch (arduino-cli). Uno and Nano run here, in the browser, on avr8js
   (Wokwi's open-source AVR engine), and drive the parts on the canvas through your actual wiring:
   LEDs, RGB LEDs, buzzer, servo, LCD 16x2/20x4 (I2C or 4-bit), buttons, switches, pots,
   HC-SR04, PIR, analog sensor modules, BME280 and SGP30 (I2C), and the Serial monitor. */
const SIMB={'arduino-uno':1,'arduino-nano':1};
const INTERACTIVE=new Set(['pushbutton','pushbutton-6mm','potentiometer','slide-potentiometer','slide-switch','analog-joystick','dip-switch-8','ky-040','membrane-keypad']);
const SIM={on:false,sens:{},ser:'',rxq:[]};let AVR=null;
const CAI={chat:[],busy:false,live:null,ctrl:null,marks:new Set(),markT:0};
/* clarifying questions from the AI: options become buttons; w = which chat answers (ai | cai | mod) */
let MODQ=null;const qOf=acts=>(acts||[]).filter(a=>a.type==='question').pop()||null;
const qHTML=(q,w)=>q&&q.options&&q.options.length?`<div class="qopts">${q.options.map(o=>`<button class="tb" data-qa="${esc(o)}" data-qw="${w}">${esc(o)}</button>`).join('')}</div><div class="note" style="margin-top:4px">Pick one, or type your own answer.</div>`:'';
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-qa]');if(!b)return;const v=b.dataset.qa,w=b.dataset.qw;
  if(w==='ai')aiSend(v);else if(w==='cai')caiSend(v);else if(w==='mod'&&MODQ)MODQ(v)});/* coding assistant in the sketch editor */
/* voltage sources the simulator understands, and what each board accepts on its supply pins (min, max V) */
const SRCT={psu:1,battery:1,dcsrc:1};
const PROF={'arduino-uno':{vin:[6,20],v5:[4.5,5.5]},'arduino-nano':{vin:[6,20],v5:[4.5,5.5]},'arduino-mega':{vin:[6,20],v5:[4.5,5.5]},
  'esp32-devkit-v1':{vin:[4.5,12],v33:[3,3.6],usbVin:1},'nano-rp2040-connect':{vin:[4.5,21],v33:[3,3.6]},franzininho:{v5:[2.7,5.5]}};
const PROF0={vin:[6,20],v5:[4.5,5.5],v33:[3,3.6]};
const PIN_LBL={vin:'VIN',v5:'5V',v33:'3.3V'};
const srcV=s=>SIM.sens[s.id+':v']??pV(s.p.attrs?.value??REG[s.p.type].def.value);
const srcOn=s=>SIM.sens[s.id+':on']??true;
function simToggleSrc(id){SIM.sens[id+':on']=!(SIM.sens[id+':on']??true);simEval();sensUI()}
async function loadAVR(){if(AVR)return AVR;const own=/^https?:$/.test(location.protocol)&&!/claude|anthropic|usercontent/.test(location.hostname);
  for(const u of [...(own?[new URL('avr8js.mjs',location.href).href]:[]),'https://cdn.jsdelivr.net/npm/avr8js@0.21.1/+esm']){try{AVR=await import(u);return AVR}catch(e){}}
  throw new Error('could not load the AVR simulator (avr8js)')}
/* editor */
let codeT=0;
function setCode(v){$('#code').value=v;state.code=v;gutter();clearTimeout(codeT);commit()}
function gutter(){const n=($('#code').value.match(/\n/g)||[]).length+1,er=new Map();for(const e of SIM.errors||[])if(!er.has(e.line)||e.kind==='error')er.set(e.line,e);
  let h='';for(let i=1;i<=n;i++){const e=er.get(i);h+=`<div${e?` class="${e.kind==='error'?'e':'w'}" title="${esc(e.msg)}"`:CAI.marks.has(i)?' class="c" title="Changed by the AI"':''}>${i}</div>`}$('#gut').innerHTML=h;$('#gut').scrollTop=$('#code').scrollTop}
function openDock(){const was=$('#dock').hidden;$('#dock').hidden=false;if(was)setTimeout(fit,30);if(!$('#code').value)$('#code').value=state.code||genCode();gutter();sched();setTimeout(()=>{applyView()},0)}
function simStatus(t,k){const e=$('#simSt');e.textContent=t;e.className='dk-st'+(k?' '+k:'')}
function serWrite(t){SIM.ser=(SIM.ser+t).slice(-20000);const el=$('#ser');const stick=el.scrollHeight-el.scrollTop-el.clientHeight<30;el.textContent=SIM.ser;if(stick)el.scrollTop=el.scrollHeight}
function showLog(t){const l=$('#clog');l.hidden=!t;l.textContent=t||''}
/* intel hex -> program memory */
function loadHex(hex,prog){const b=new Uint8Array(prog.buffer);let base=0;for(const line of hex.split(/\r?\n/)){if(line[0]!==':')continue;const n=parseInt(line.substr(1,2),16),addr=parseInt(line.substr(3,4),16),type=parseInt(line.substr(7,2),16);
  if(type===4)base=parseInt(line.substr(9,4),16)<<16;if(type!==0)continue;for(let i=0;i<n;i++)b[base+addr+i]=parseInt(line.substr(9+i*2,2),16)}}
/* Uno/Nano pin -> [port, bit, adc channel] */
function pinMap(name){const n=name.split('.')[0];if(/^\d+$/.test(n)){const d=+n;return d<8?['D',d,null]:d<14?['B',d-8,null]:null}const a=/^A(\d)$/.exec(n);if(a){const k=+a[1];return k<6?['C',k,k]:[null,null,k]}return null}
const sh=(x,n)=>Math.floor(x/2**n);
/* BME280: registers, calibration (BMP280 datasheet example values + typical humidity trim), raw values found by inverting Bosch's own compensation */
class BME280{constructor(addr){this.addr=addr;this.r=new Uint8Array(256);this.p=0;const C={T1:27504,T2:26435,T3:-1000,P1:36477,P2:-10685,P3:3024,P4:2855,P5:140,P6:-7,P7:15500,P8:-14600,P9:6000,H1:75,H2:370,H3:0,H4:313,H5:50,H6:30};this.c=C;
    const w16=(a,v)=>{v&=0xffff;this.r[a]=v&255;this.r[a+1]=v>>8};w16(0x88,C.T1);w16(0x8A,C.T2);w16(0x8C,C.T3);['P1','P2','P3','P4','P5','P6','P7','P8','P9'].forEach((k,i)=>w16(0x8E+2*i,C[k]));
    this.r[0xA1]=C.H1;w16(0xE1,C.H2);this.r[0xE3]=C.H3;this.r[0xE4]=(C.H4>>4)&255;this.r[0xE5]=(C.H4&15)|((C.H5&15)<<4);this.r[0xE6]=(C.H5>>4)&255;this.r[0xE7]=C.H6&255;this.r[0xD0]=0x60;this.set(24,50,1013.25)}
  tfine(aT){const C=this.c,v1=sh((sh(aT,3)-C.T1*2)*C.T2,11),d=sh(aT,4)-C.T1,v2=sh(sh(sh(d*d,12)*C.T3,0),14);return v1+v2}
  temp(aT){return sh(this.tfine(aT)*5+128,8)/100}
  pres(aP,tf){const C=this.c,B=BigInt;let v1=B(tf)-128000n,v2=v1*v1*B(C.P6);v2+=(v1*B(C.P5))<<17n;v2+=B(C.P4)<<35n;v1=((v1*v1*B(C.P3))>>8n)+((v1*B(C.P2))<<12n);v1=(((1n<<47n)+v1)*B(C.P1))>>33n;if(v1===0n)return 0;
    let p=1048576n-B(aP);p=(((p<<31n)-v2)*3125n)/v1;v1=(B(C.P9)*(p>>13n)*(p>>13n))>>25n;v2=(B(C.P8)*p)>>19n;p=((p+v1+v2)>>8n)+(B(C.P7)<<4n);return Number(p)/256/100}
  hum(aH,tf){const C=this.c,td=(a,b)=>Math.trunc(a/b),i32=x=>x|0;let v1=tf-76800,v2=i32(aH*16384),v3=i32(C.H4*1048576),v4=C.H5*v1,v5=td(v2-v3-v4+16384,32768);
    v2=td(v1*C.H6,1024);v3=td(v1*C.H3,2048);v4=td(v2*(v3+32768),1024)+2097152;v2=td(v4*C.H2+8192,16384);v3=i32(v5*v2);v4=td(td(v3,32768)*td(v3,32768),128);v5=v3-td(v4*C.H1,16);
    v5=Math.max(0,Math.min(v5,419430400));return td(v5,4096)/1024}
  find(f,lo,hi,target,up){for(let i=0;i<40&&lo<hi;i++){const m=Math.floor((lo+hi)/2),v=f(m);if(up?v<target:v>target)lo=m+1;else hi=m}return lo}
  set(t,h,p){this.vals={t,h,p};const aT=this.find(a=>this.temp(a),0,(1<<20)-1,t,true),tf=this.tfine(aT),aP=this.find(a=>this.pres(a,tf),0,(1<<20)-1,p,false),aH=this.find(a=>this.hum(a,tf),0,65535,h,true);
    this.r[0xFA]=aT>>12;this.r[0xFB]=(aT>>4)&255;this.r[0xFC]=(aT&15)<<4;this.r[0xF7]=aP>>12;this.r[0xF8]=(aP>>4)&255;this.r[0xF9]=(aP&15)<<4;this.r[0xFD]=aH>>8;this.r[0xFE]=aH&255}
  start(w){this.first=w}write(v){if(this.first){this.p=v;this.first=false}else{if(this.p===0xE0&&v===0xB6){}else this.r[this.p]=v;this.p=(this.p+1)&255}return true}read(){const v=this.r[this.p];this.p=(this.p+1)&255;return v}}
/* SGP30: the Adafruit library's commands, with Sensirion CRC */
class SGP30{constructor(){this.addr=[0x58];this.out=[];this.cmd=[];this.set(400,0)}set(co2,tvoc){this.vals={co2,tvoc}}
  crc(a,b){let c=0xff;for(const x of [a,b]){c^=x;for(let i=0;i<8;i++)c=c&0x80?((c<<1)^0x31)&255:(c<<1)&255}return c}
  words(ws){this.out=[];for(const w of ws){const a=(w>>8)&255,b=w&255;this.out.push(a,b,this.crc(a,b))}}
  start(w){if(w)this.cmd=[]}write(v){this.cmd.push(v);if(this.cmd.length===2){const c=(this.cmd[0]<<8)|this.cmd[1];
    if(c===0x3682)this.words([0x0000,0x0102,0x0304]);else if(c===0x202F)this.words([0x0022]);else if(c===0x2008)this.words([Math.round(this.vals.co2),Math.round(this.vals.tvoc)]);
    else if(c===0x2050)this.words([13000,18000]);else if(c===0x2015)this.words([0x8973,0x8aae]);else if(c===0x2032)this.words([0xD400])}return true}
  read(){return this.out.length?this.out.shift():0xff}}
/* HD44780 text LCD fed with 4-bit nibbles (from a PCF8574 backpack or straight from GPIO) */
class HD44780{constructor(el,cols,rows){this.el=el;this.cols=cols;this.rows=rows;this.dd=new Uint8Array(128).fill(32);this.a=0;this.inc=1;this.four=false;this.half=null;this.on=true;this.cur=false;this.blk=false;this.dirty=true}
  nib(rs,n){if(!this.four){this.byte(rs,n<<4);return}if(this.half===null){this.half=n;return}const b=(this.half<<4)|n;this.half=null;this.byte(rs,b)}
  byte(rs,b){this.dirty=true;if(rs){this.dd[this.a&127]=b;this.a=(this.a+this.inc)&127;return}
    if(b&0x80){this.a=b&0x7f}else if(b&0x40){}else if(b&0x20){this.four=!(b&0x10);this.half=null}else if(b&0x10){}else if(b&0x08){this.on=!!(b&4);this.cur=!!(b&2);this.blk=!!(b&1)}
    else if(b&0x04){this.inc=b&2?1:-1}else if(b&0x02){this.a=0}else if(b&0x01){this.dd.fill(32);this.a=0}}
  render(bl){if(!this.dirty&&bl===this.bl)return;this.dirty=false;this.bl=bl;const R=[0,0x40,this.cols,0x40+this.cols],ch=new Uint8Array(this.cols*this.rows);
    for(let r=0;r<this.rows;r++)for(let c=0;c<this.cols;c++)ch[r*this.cols+c]=this.on?this.dd[(R[r]+c)&127]:32;
    const el=this.el;el.characters=ch;el.backlight=bl!==false;el.cursor=this.cur&&this.on;el.blink=this.blk&&this.on;let cx=0,cy=0;for(let r=0;r<this.rows;r++){const o=this.a-R[r];if(o>=0&&o<this.cols){cx=o;cy=r}}el.cursorX=cx;el.cursorY=cy}}
class PCF8574LCD{constructor(addr,hd){this.addr=addr;this.hd=hd;this.v=0;this.bl=true}start(){}write(v){if((this.v&4)&&!(v&4))this.hd.nib(v&1,(v>>4)&15);this.v=v;this.bl=!!(v&8);return true}read(){return this.v|0xf0}}
/* build the electrical model from the canvas */
function simModel(board){const I=index(),N=nets(),ids=new Map();let n=0;const nid=k=>{const o=N.of.get(k);if(!o)return -1;if(!ids.has(o))ids.set(o,n++);return ids.get(o)};
  for(const k of I.keys())nid(k);
  const M={n,nid,rail:new Array(n).fill(null),volt:new Array(n).fill(null),res:[],sw:[],bits:[],adc:[],leds:[],lamps:[],rgbs:[],buzz:[],servos:[],lcds:[],i2c:[],pots:[],ext:new Array(n).fill(null),analog:new Array(n).fill(null),sensors:[],sr04:[],pir:[],boards:[],srcs:[]};
  const key=(id,p)=>id+':'+p,pins=p=>[...I.entries()].filter(([k,v])=>v.p===p).map(([k,v])=>v.q.name);
  /* every board: ground pins are always ground; supply pins are inputs (external supply) or outputs (when powered) */
  for(const p of state.parts){if(!REG[p.type].board)continue;const B={p,id:p.id,el:RT[p.id]?.el,wrap:RT[p.id]?.wrap,sim:p===board,prof:PROF[p.type]||PROF0,vin:[],v5:[],v33:[],st:'off',why:''};M.boards.push(B);
    for(const [k,v] of I){if(v.p!==p)continue;const name=v.q.name,b=name.split('.')[0].toUpperCase(),id=nid(k);if(id<0)continue;
      if(/^GND/.test(b)){M.rail[id]=0;M.volt[id]=0}else if(b==='5V'||b==='IOREF'||b==='VBUS'||b==='VUSB')B.v5.push(id);else if(b==='3.3V'||b==='3V3')B.v33.push(id);else if(b==='VIN')B.vin.push(id);
      else if(p===board){const m=pinMap(name);if(m){if(m[0])M.bits.push({port:m[0],bit:m[1],net:id,name:b});if(m[2]!=null)M.adc.push({ch:m[2],net:id})}}}}
  for(const p of state.parts){if(REG[p.type].board)continue;const R=REG[p.type],a={...R.def,...p.attrs},pn=pins(p),N2=x=>nid(key(p.id,x)),rt=RT[p.id],el=rt&&rt.el;
    if(SRCT[p.type])M.srcs.push({id:p.id,p,wrap:rt&&rt.wrap,pos:N2('+'),neg:N2('-')});
    if(p.type==='lamp')M.lamps.push({wrap:rt&&rt.wrap,a:N2('1'),c:N2('2')});
    if(R.virt&&R.net){const nm=String(R.net(a)||'').toUpperCase();for(const x of pn){const id=N2(x);if(id<0)continue;if(nm==='GND'){M.rail[id]=0;M.volt[id]=0}else{const v=parseFloat(nm.replace(/V/,'.'))||(/VCC|5V/.test(nm)?5:null);if(v){M.rail[id]=1;M.volt[id]=v}}}}
    if(p.type==='resistor'||p.type==='resistor_s')M.res.push([N2('1'),N2('2')]);
    if(p.type==='led'&&el)M.leds.push({el,a:N2('A'),c:N2('C')});
    if(p.type==='led_s')M.leds.push({el:null,wrap:rt&&rt.wrap,a:N2('A'),c:N2('K')});
    if(p.type==='rgb-led'&&el)M.rgbs.push({el,r:N2('R'),g:N2('G'),b:N2('B'),com:N2('COM'),anode:a.common==='anode'});
    if(p.type==='buzzer'&&el)M.buzz.push({el,a:N2('1'),b:N2('2')});
    if(p.type==='servo'&&el)M.servos.push({el,pwm:N2('PWM')});
    if((p.type==='pushbutton'||p.type==='pushbutton-6mm')&&el)M.sw.push({el,type:'btn',a:N2('1.l'),b:N2('2.l'),on:false});
    if(p.type==='slide-switch'&&el)M.sw.push({el,type:'slide',p1:N2('1'),p2:N2('2'),p3:N2('3'),on:false});
    if((p.type==='potentiometer'||p.type==='slide-potentiometer')&&el){const sig=N2(p.type==='potentiometer'?'SIG':'SIG'),vcc=N2('VCC'),gnd=N2('GND');M.pots.push({el,sig,vcc,gnd})}
    if((p.type==='lcd1602'||p.type==='lcd2004')&&el){const rows=p.type==='lcd2004'?4:2,cols=p.type==='lcd2004'?20:16,hd=new HD44780(el,cols,rows);
      if((a.pins||'i2c')==='i2c'){const dev=new PCF8574LCD([0x27,0x3F],hd);M.lcds.push({hd,dev});M.i2c.push({dev,sda:N2('SDA'),scl:N2('SCL'),vcc:N2('VCC'),name:p.id})}
      else M.lcds.push({hd,gpio:{rs:N2('RS'),e:N2('E'),d:[N2('D4'),N2('D5'),N2('D6'),N2('D7')]}})}
    if(p.type==='bme280'||p.type==='bmp280'){const dev=new BME280([0x76,0x77]);M.i2c.push({dev,sda:N2('SDA'),scl:N2('SCL'),vcc:N2(pn.includes('VIN')?'VIN':'VCC'),name:p.id});M.sensors.push({id:p.id,kind:'bme',dev,hum:p.type==='bme280'})}
    if(p.type==='sgp30'){const dev=new SGP30();M.i2c.push({dev,sda:N2('SDA'),scl:N2('SCL'),vcc:N2('VIN'),name:p.id});M.sensors.push({id:p.id,kind:'sgp',dev})}
    if(p.type==='hc-sr04')M.sr04.push({id:p.id,trig:N2('TRIG'),echo:N2('ECHO'),cm:SIM.sens[p.id+':cm']??100});
    if(p.type==='pir-motion-sensor'){const o={id:p.id,out:N2('OUT')};M.pir.push(o);M.sensors.push({id:p.id,kind:'pir',o})}
    const AN={'photoresistor-sensor':['AO','DO','Light'],'ntc-temperature-sensor':['OUT',null,'Temperature'],'gas-sensor':['AOUT','DOUT','Gas'],'flame-sensor':['AOUT','DOUT','Flame'],'small-sound-sensor':['AOUT','DOUT','Sound'],'big-sound-sensor':['AOUT','DOUT','Sound'],'heart-beat-sensor':['OUT',null,'Pulse'],mq135:['AO','DO','Gas'],'soil-cap':['AOUT',null,'Moisture']};
    if(AN[p.type]){const [ao,dout,label]=AN[p.type];M.sensors.push({id:p.id,kind:'an',label,ao:N2(ao),dout:dout?N2(dout):-1,vcc:N2('VCC')})}}
  /* a board runs from an external supply when one is wired to its VIN / 5V / 3.3V pins (switches count as closed here); otherwise from USB */
  const par=[...Array(n).keys()],f=x=>{while(par[x]!==x)x=par[x]=par[par[x]];return x},u=(a,b)=>{if(a>=0&&b>=0)par[f(a)]=f(b)};
  for(const s of M.sw){if(s.type==='btn')u(s.a,s.b);else{u(s.p1,s.p2);u(s.p2,s.p3)}}
  const fed=new Set(M.srcs.filter(s=>s.pos>=0).map(s=>f(s.pos)));
  for(const B of M.boards)B.ext=[...B.vin,...B.v5,...B.v33].some(id=>fed.has(f(id)));
  return M}
/* board power from the external voltages on its supply pins: on, off (too low) or over (too high) */
function boardPower(B,vg){if(!B.ext){B.st='on';B.why='USB power';return}
  let best='',low='';for(const k of ['vin','v5','v33']){const r=B.prof[k];if(!r)continue;for(const id of B[k]){const v=vg(id);if(v==null)continue;
    if(v>r[1]+.05){B.st='over';B.why=`${v.toFixed(1)} V on ${PIN_LBL[k]} is too high (max ${r[1]} V)`;return}
    if(v>=r[0]-.05)best=best||`${PIN_LBL[k]} ${v.toFixed(1)} V`;else if(v>0)low=low||`${v.toFixed(1)} V on ${PIN_LBL[k]} is too low (needs ${r[0]}–${r[1]} V)`}}
  if(best){B.st='on';B.why='external supply · '+best}else{B.st='off';B.why=low||'external supply is off or not connected'}}
/* logic levels: closed switches join nets; rails and output pins drive strongly, resistors pass a weak level on */
function simEval(){const M=SIM.M;if(!M)return;const par=[...Array(M.n).keys()],f=x=>{while(par[x]!==x)x=par[x]=par[par[x]];return x},u=(a,b)=>{if(a>=0&&b>=0)par[f(a)]=f(b)};
  for(const s of M.sw){if(s.type==='btn'&&s.on)u(s.a,s.b);if(s.type==='slide')u(s.p2,s.on?s.p3:s.p1)}
  const strong=new Map(),volt=new Map(),drv=new Map(),set=(g,v,V)=>{if(!strong.has(g)){strong.set(g,v);if(V!=null)volt.set(g,V)}};
  for(let i=0;i<M.n;i++){if(M.rail[i]!=null)set(f(i),M.rail[i],M.volt[i]);if(M.ext[i]!=null)set(f(i),M.ext[i],M.ext[i]?5:0)}
  /* external supplies, then each board decides whether it is powered and drives its own 5V / 3.3V pins */
  for(const s of M.srcs){const v=srcV(s);s.v=v;s.on=srcOn(s)&&v>0;if(!s.on)continue;if(s.neg>=0)set(f(s.neg),0,0);if(s.pos>=0)set(f(s.pos),1,v)}
  for(const B of M.boards){const was=B.st;boardPower(B,id=>volt.get(f(id)));
    if(B.st==='on'){for(const id of B.v5)set(f(id),1,5);for(const id of B.v33)set(f(id),1,3.3);if(B.prof.usbVin&&!B.ext)for(const id of B.vin)set(f(id),1,5)}
    if(was!==B.st&&B.seen){if(B.st==='over')toast(`${B.id}: ${B.why}. The board shuts down to protect itself.`,'warn',7000);else if(B.st==='off')toast(`${B.id} lost power: ${B.why}.`,'warn',5000);else if(was!=='on')toast(`${B.id} powered on (${B.why}).`,'ok',3000)}
    B.seen=true}
  /* the simulated board's CPU runs only while it has power: losing power halts it, getting power back reboots the sketch */
  const SB=M.boards.find(B=>B.sim);if(SB&&SIM.hex){const want=SB.st==='on';if(want&&!SIM.cpuOn)simBoot();else if(!want&&SIM.cpuOn)SIM.cpuOn=false}
  if(SIM.cpuOn)for(const b of M.bits){const st=SIM.port[b.port].pinState(b.bit);if(st===AVR.PinState.High||st===AVR.PinState.Low){const g=f(b.net);set(g,st===AVR.PinState.High?1:0,st===AVR.PinState.High?5:0);drv.set(g,b)}}
  const weak=new Map();let grow=true;while(grow){grow=false;for(const [a,b] of M.res){if(a<0||b<0)continue;const A=f(a),B=f(b),va=strong.get(A)??weak.get(A),vb=strong.get(B)??weak.get(B);
    if(va!=null&&vb==null&&!weak.has(B)){weak.set(B,va);grow=true}if(vb!=null&&va==null&&!weak.has(A)){weak.set(A,vb);grow=true}}}
  /* analog: pots and sensor modules */
  const an=new Map();for(const p of M.pots){const vv=volt.get(f(p.vcc))??5,v0=volt.get(f(p.gnd))??0,max=p.el.max||1023;an.set(f(p.sig),v0+(vv-v0)*((+p.el.value||0)/max))}
  for(const s of M.sensors)if(s.kind==='an'){const lv=(SIM.sens[s.id+':lv']??50)/100,vv=volt.get(f(s.vcc))??0;if(s.ao>=0)an.set(f(s.ao),lv*vv);if(s.dout>=0&&vv){const g=f(s.dout);if(!strong.has(g))strong.set(g,lv>=.5?0:1)}}
  M.lv=g=>strong.get(g)??weak.get(g);M.f=f;M.drv=drv;M.vmap=volt;/* not M.volt: that array holds the fixed rail voltages for the next pass */
  if(!SIM.cpuOn)return;
  for(const b of M.bits){const st=SIM.port[b.port].pinState(b.bit);if(st===AVR.PinState.High||st===AVR.PinState.Low)continue;const g=f(b.net);let v=strong.get(g)??weak.get(g);
    if(v==null)v=st===AVR.PinState.InputPullUp?1:0;const want=!!v;if(b.last!==want){b.last=want;SIM.port[b.port].setPin(b.bit,want)}}
  for(const c of M.adc){const g=f(c.net);SIM.adc.channelValues[c.ch]=an.has(g)?an.get(g):(volt.get(g)??((strong.get(g)??weak.get(g))?5:0))}}
/* per-pin duty cycle and pulse widths, from port writes */
function bitKey(port,bit){return port+bit}
/* hex: compiled sketch for the simulated board, or null to only power the circuit (no code runs) */
function simStart(hex,board){const M=simModel(board);
  Object.assign(SIM,{sig:JSON.stringify([state.parts,state.wires]),on:true,hex,cpu:null,cpuOn:false,M,board,last:performance.now(),tStart:performance.now(),rxq:[],stale:false,i2cMissing:[]});
  /* inputs from the canvas */
  SIM.off=[];const on=(el,ev,fn)=>{el.addEventListener(ev,fn);SIM.off.push(()=>el.removeEventListener(ev,fn))};
  for(const s of M.sw){if(s.type==='btn'){on(s.el,'button-press',()=>{s.on=true;simEval()});on(s.el,'button-release',()=>{s.on=false;simEval()});s.on=!!s.el.pressed}
    else{on(s.el,'input',()=>{s.on=!!s.el.value;simEval()});s.on=!!s.el.value}}
  for(const p of M.pots)on(p.el,'input',()=>simEval());
  simEval();sensUI();simUI();SIM.raf=requestAnimationFrame(simFrame)}
/* (re)start the CPU from the sketch: on Run, and every time the board gets its power back */
function simBoot(){const A=AVR,M=SIM.M,prog=new Uint16Array(16384);loadHex(SIM.hex,prog);
  const cpu=new A.CPU(prog),port={B:new A.AVRIOPort(cpu,A.portBConfig),C:new A.AVRIOPort(cpu,A.portCConfig),D:new A.AVRIOPort(cpu,A.portDConfig)};
  const timers=[new A.AVRTimer(cpu,A.timer0Config),new A.AVRTimer(cpu,A.timer1Config),new A.AVRTimer(cpu,A.timer2Config)],usart=new A.AVRUSART(cpu,A.usart0Config,16e6),adc=new A.AVRADC(cpu,A.adcConfig),twi=new A.AVRTWI(cpu,A.twiConfig,16e6);
  Object.assign(SIM,{cpu,cpuOn:true,port,usart,adc,twi,timers,t0:cpu.cycles,acc:{},edges:{},pulse:{},lastV:{B:0,C:0,D:0},lastC:{}});
  for(const L of ['B','C','D'])for(let b=0;b<8;b++){const k=L+b;SIM.acc[k]=0;SIM.edges[k]=0;SIM.lastC[k]=0}
  for(const b of M.bits)b.last=undefined;
  for(const l of M.lcds){l.hd.dd.fill(32);l.hd.a=0;l.hd.four=false;l.hd.half=null;l.hd.dirty=true}
  usart.onByteTransmit=v=>{serWrite(String.fromCharCode(v));SIM.txT=performance.now()};
  /* I2C: devices answer only if their SDA/SCL are wired to A4/A5 and they have power */
  const sda=M.bits.find(b=>b.port==='C'&&b.bit===4),scl=M.bits.find(b=>b.port==='C'&&b.bit===5);
  const bus=M.i2c.filter(d=>sda&&scl&&d.sda===sda.net&&d.scl===scl.net);SIM.i2cMissing=M.i2c.filter(d=>!bus.includes(d)).map(d=>d.name);
  twi.eventHandler={start(){twi.completeStart()},stop(){SIM.cur=null;twi.completeStop()},
    connectToSlave(addr,write){const d=bus.find(x=>(Array.isArray(x.dev.addr)?x.dev.addr:[x.dev.addr]).includes(addr)&&(x.vcc<0||SIM.M.lv&&SIM.M.lv(SIM.M.f(x.vcc))===1));SIM.cur=d?d.dev:null;if(SIM.cur&&SIM.cur.start)SIM.cur.start(write);twi.completeConnect(!!SIM.cur)},
    writeByte(v){twi.completeWrite(SIM.cur?SIM.cur.write(v)!==false:false)},readByte(){twi.completeRead(SIM.cur?SIM.cur.read():0xff)}};
  for(const L of ['B','C','D'])port[L].addListener((v,old)=>{if(SIM.cpu!==cpu)return;const ch=v^old,c=cpu.cycles;if(!ch)return;
    for(let b=0;b<8;b++){if(!(ch&(1<<b)))continue;const k=L+b;if(old&(1<<b)){SIM.acc[k]+=c-SIM.lastC[k];SIM.pulse[k]=(c-SIM.lastC[k])/16}SIM.lastC[k]=c;SIM.edges[k]++}
    SIM.lastV[L]=v;simPins(L,v,old)})}
/* react to output changes: GPIO LCDs, HC-SR04 trigger, and anything that feeds another input */
function simPins(L,v,old){const M=SIM.M;
  for(const l of M.lcds)if(l.gpio){const g=l.gpio,b=x=>{const d=M.bits.find(q=>q.net===x);return d&&d.port===L?d:null},e=b(g.e);if(e&&(old&(1<<e.bit))&&!(v&(1<<e.bit))){const rd=x=>{const d=M.bits.find(q=>q.net===x);return d?(SIM.lastV[d.port]>>d.bit)&1:0};l.hd.nib(rd(g.rs),rd(g.d[0])|rd(g.d[1])<<1|rd(g.d[2])<<2|rd(g.d[3])<<3)}}
  for(const s of M.sr04){const t=M.bits.find(q=>q.net===s.trig&&q.port===L);if(t&&(old&(1<<t.bit))&&!(v&(1<<t.bit))&&!s.busy){s.busy=true;const cm=SIM.sens[s.id+':cm']??100,us=Math.min(38000,cm*58);
    SIM.cpu.addClockEvent(()=>{M.ext[s.echo]=1;simEval();SIM.cpu.addClockEvent(()=>{M.ext[s.echo]=null;s.busy=false;simEval()},us*16)},400*16)}}
  simEval()}
function simFrame(){if(!SIM.on)return;const A=AVR,cpu=SIM.cpu,now=performance.now(),dt=Math.min(60,now-SIM.last);SIM.last=now;
  let span=0;if(SIM.cpuOn){const start=cpu.cycles,target=start+Math.round(16e3*dt),t0=performance.now();
    try{while(SIM.cpuOn&&SIM.cpu===cpu&&cpu.cycles<target){for(let i=0;i<4000;i++){A.avrInstruction(cpu);cpu.tick()}if(performance.now()-t0>12)break}}catch(e){simStopNow('Simulation error: '+e.message,'err');return}
    if(SIM.cpu===cpu){if(SIM.rxq.length){const c=SIM.rxq[0];if(SIM.usart.writeByte(c)!==false)SIM.rxq.shift()}SIM.ran=cpu.cycles-start;SIM.want=target-start;span=cpu.cycles-start}}
  simVisual(span);SIM.raf=requestAnimationFrame(simFrame)}
function duty(k,span){const c=SIM.cpu.cycles;let h=SIM.acc[k];const L=k[0],b=+k[1];if((SIM.lastV[L]>>b)&1)h+=c-SIM.lastC[k];SIM.acc[k]=0;if((SIM.lastV[L]>>b)&1)SIM.lastC[k]=c;return span?Math.min(1,h/span):((SIM.lastV[L]>>b)&1)}
function simVisual(span){const M=SIM.M,f=M.f,D={},run=SIM.cpuOn;
  if(run)for(const b of M.bits){const st=SIM.port[b.port].pinState(b.bit),out=st===AVR.PinState.High||st===AVR.PinState.Low;D[b.net]={d:out?duty(b.port+b.bit,span):null,k:b.port+b.bit}}
  const dOf=n=>D[n]&&D[n].d;
  /* the level of a net as a 0..1 duty: from a pin, a rail, or through a resistor */
  const lvl=id=>{if(id<0)return null;const g=f(id);for(const b of M.bits)if(f(b.net)===g&&dOf(b.net)!=null)return dOf(b.net);const s=M.lv(g);if(s!=null){for(const [a,c] of M.res){const o=f(a)===g?c:f(c)===g?a:-1;if(o<0)continue;const G=f(o);for(const b of M.bits)if(f(b.net)===G&&dOf(b.net)!=null)return dOf(b.net)}return s}return null};
  for(const l of M.leds){const a=lvl(l.a),c=lvl(l.c),v=a!=null&&c!=null?Math.max(0,a-c):0;if(l.el){l.el.value=v>.02;l.el.brightness=Math.max(.15,v)}if(l.wrap)l.wrap.classList.toggle('lit',v>.02)}
  for(const l of M.lamps){const a=lvl(l.a),c=lvl(l.c);if(l.wrap)l.wrap.classList.toggle('lit',a!=null&&c!=null&&Math.abs(a-c)>.02)}
  for(const r of M.rgbs){const com=lvl(r.com)??(r.anode?1:0),ch=x=>{const v=lvl(x);return v==null?0:Math.max(0,r.anode?com-v:v-com)};r.el.ledRed=ch(r.r);r.el.ledGreen=ch(r.g);r.el.ledBlue=ch(r.b)}
  if(run){for(const z of M.buzz){const k=[z.a,z.b].map(x=>M.bits.find(b=>b.net>=0&&f(b.net)===f(x))).find(Boolean);z.el.hasSignal=!!(k&&SIM.edges[k.port+k.bit]>4)}
    for(const s of M.servos){const b=M.bits.find(q=>f(q.net)===f(s.pwm));if(b){const w=SIM.pulse[b.port+b.bit];if(w>400&&w<2600)s.el.angle=Math.max(0,Math.min(180,(w-544)/(2400-544)*180))}}}
  else for(const z of M.buzz)z.el.hasSignal=false;
  for(const l of M.lcds)l.hd.render(run&&(l.dev?l.dev.bl:true));
  /* boards: power LED and a glow while powered, red glow on overvoltage; the simulated board's LEDs follow its pins */
  for(const B of M.boards){const on=B.st==='on',el=B.el;if(B.wrap){B.wrap.classList.add('brd');B.wrap.classList.toggle('pwr',on);B.wrap.classList.toggle('over',B.st==='over')}
    if(el){el.ledPower=on;if(B.sim){el.led13=run&&(duty('B5',span)>.05||((SIM.lastV.B>>5)&1)===1);el.ledTX=run&&performance.now()-(SIM.txT||0)<80}}}
  for(const s of M.srcs){if(!s.wrap)continue;s.wrap.classList.toggle('pwr',!!s.on);const t=s.wrap.querySelector('.psu-txt');if(t){const txt=s.v.toFixed(1)+' V';if(t.textContent!==txt)t.textContent=txt}}
  if(run)for(const k in SIM.edges)SIM.edges[k]=0;
  if(!SIM.ft||performance.now()-SIM.ft>250){SIM.ft=performance.now();pwrUI();
    const SB=M.boards.find(B=>B.sim);let txt;
    if(SIM.hex&&SB&&SB.st!=='on')txt=`${SB.id} is ${SB.st==='over'?'shut down (overvoltage)':'off (no power)'}`;
    else if(run){const t=(SIM.cpu.cycles-SIM.t0)/16e6,sp=SIM.want?Math.round(SIM.ran/SIM.want*100):100;txt=`Simulating · ${t.toFixed(1)} s · ${sp}% speed`}
    else txt=`Powered · ${((performance.now()-SIM.tStart)/1000).toFixed(1)} s · no code running`;
    $('#simTxt').textContent=txt+(SIM.stale?' · circuit changed, restart to apply':'')}}
/* one line per board: what powers it, or why it is off */
function pwrUI(){const el=$('#pwrSt');if(!el)return;const M=SIM.on&&SIM.M;if(!M||!M.boards.length){el.innerHTML='';return}
  const h=M.boards.map(B=>`<div class="${B.st==='on'?'ok':B.st==='over'?'err':'off'}">${B.st==='on'?'●':B.st==='over'?'⚠':'○'} <strong>${esc(B.id)}</strong> ${B.st==='on'?'on':B.st==='over'?'shut down':'off'} · ${esc(B.why)}</div>`).join('');
  if(el.innerHTML!==h)el.innerHTML=h}
function simStopNow(msg,kind){if(SIM.on){cancelAnimationFrame(SIM.raf);for(const f of SIM.off||[])f();SIM.on=false;SIM.cpuOn=false;SIM.cpu=null;const M=SIM.M;
    for(const l of M.leds)if(l.el){l.el.value=false;l.el.brightness=1}for(const r of M.rgbs){r.el.ledRed=r.el.ledGreen=r.el.ledBlue=0}for(const z of M.buzz)z.el.hasSignal=false;
    for(const B of M.boards)if(B.el){B.el.ledPower=false;B.el.led13=false;B.el.ledTX=false}
    for(const s of M.srcs){const t=s.wrap&&s.wrap.querySelector('.psu-txt');if(t)t.textContent=pV(s.p.attrs?.value??REG[s.p.type].def.value).toFixed(1)+' V'}
    for(const w of $$('#parts .part'))w.classList.remove('pwr','over','lit','brd')}
  simStatus(msg||'Stopped',kind);simUI();sensUI()}
function simUI(){$('#simRun').disabled=!!SIM.busy;$('#simStop').disabled=!SIM.on;$('#simRun').textContent=SIM.on&&SIM.hex?'↻ Restart':'▶ Run';$('#simPill').hidden=!SIM.on;stage.classList.toggle('simming',SIM.on);$('#bCode').textContent=SIM.on&&SIM.hex?'● Code':'▶ Code';
  const b=$('#bPower');b.textContent='⏻ Power';b.classList.toggle('pri',SIM.on);b.setAttribute('aria-pressed',SIM.on);b.dataset.tip=SIM.on?'Circuit is powered: click to power off':'Power the circuit without running code'}
/* power the circuit without running code: supplies, switches, LEDs and board power only */
function simPower(){if(SIM.busy)return;if(SIM.on){simStopNow('Powered off');return}
  simStart(null,null);const M=SIM.M;
  if(!M.boards.length&&!M.srcs.length){simStopNow();simStatus('Nothing to power: add a board or a power supply.','err');return}
  if(M.srcs.length||M.sensors.length||M.boards.length)openDock();
  simStatus(M.boards.length||M.srcs.length?'Powered on · no code running. ▶ Run compiles the sketch (Uno / Nano).':'Nothing to power: add a board or a power supply.',M.boards.length||M.srcs.length?'ok':'err')}
/* sensor sliders for the parts in this circuit */
function sensUI(){const M=SIM.on&&SIM.M,el=$('#sens');if(!M){el.innerHTML='';return}
  const row=(id,label,min,max,step,val,unit)=>`<div class="sr"><span>${esc(label)}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-sens="${esc(id)}"><span data-sv="${esc(id)}">${val}${unit}</span></div>`;let h='';
  for(const s of M.sensors){if(s.kind==='bme'){const v=s.dev.vals;h+=`<b>${esc(s.id)} · BME280</b>`+row(s.id+':t','Temp',-20,60,.5,v.t,' °C')+(s.hum?row(s.id+':h','Humidity',0,100,1,v.h,' %'):'')+row(s.id+':p','Pressure',870,1080,1,v.p,' hPa')}
    if(s.kind==='sgp'){const v=s.dev.vals;h+=`<b>${esc(s.id)} · SGP30</b>`+row(s.id+':co2','eCO2',400,5000,10,v.co2,' ppm')+row(s.id+':tvoc','TVOC',0,2000,5,v.tvoc,' ppb')}
    if(s.kind==='an')h+=`<b>${esc(s.id)}</b>`+row(s.id+':lv',s.label,0,100,1,SIM.sens[s.id+':lv']??50,' %');
    if(s.kind==='pir')h+=`<b>${esc(s.id)} · PIR</b><label class="ck"><input type="checkbox" data-pir="${esc(s.id)}" ${s.o.on?'checked':''}> Motion</label>`}
  for(const s of M.sr04)h+=`<b>${esc(s.id)} · HC-SR04</b>`+row(s.id+':cm','Distance',2,400,1,SIM.sens[s.id+':cm']??100,' cm');
  if(SIM.i2cMissing&&SIM.i2cMissing.length)h+=`<p class="note" style="color:#c27a00">Not on the I2C bus (wire SDA→A4, SCL→A5 and power): ${SIM.i2cMissing.map(esc).join(', ')}</p>`;
  let ph='';for(const s of M.srcs)ph+=`<b>${esc(s.id)} · ${esc(REG[s.p.type].name)}</b><label class="ck"><input type="checkbox" data-src="${esc(s.id)}" ${srcOn(s)?'checked':''}> Output on</label>`+row(s.id+':v','Voltage',0,24,.1,srcV(s),' V');
  const pw=M.boards.length||M.srcs.length?'<div class="dk-h">Power</div><div id="pwrSt"></div>'+ph+(M.srcs.length?'':'<p class="note" style="margin:4px 0">Boards run on USB power. For external power, add a <b>Power supply</b> from Power &amp; sources and wire + to VIN (or 5V) and − to GND.</p>'):'';
  el.innerHTML=pw+(h?'<div class="dk-h">Sensors</div>'+h:'');pwrUI();
  for(const c of $$('[data-src]'))c.onchange=()=>{SIM.sens[c.dataset.src+':on']=c.checked;simEval();pwrUI()};
  for(const i of $$('[data-sens]'))i.oninput=()=>{const id=i.dataset.sens,v=+i.value,[pid,k]=id.split(':');SIM.sens[id]=v;$(`[data-sv="${CSS.escape(id)}"]`).textContent=v+(i.parentNode.lastChild.textContent.replace(/^[\d.\-]+/,''));
    const s=M.sensors.find(x=>x.id===pid);if(s&&s.kind==='bme'){const o=s.dev.vals;s.dev.set(k==='t'?v:o.t,k==='h'?v:o.h,k==='p'?v:o.p)}if(s&&s.kind==='sgp'){const o=s.dev.vals;s.dev.set(k==='co2'?v:o.co2,k==='tvoc'?v:o.tvoc)}simEval()};
  for(const c of $$('[data-pir]'))c.onchange=()=>{const s=M.sensors.find(x=>x.id===c.dataset.pir);s.o.on=c.checked;M.ext[s.o.out]=c.checked?1:0;simEval()}}
async function simRun(){if(SIM.busy)return;openDock();const code=$('#code').value;state.code=code;
  const boards=state.parts.filter(p=>REG[p.type].board),board=boards.find(p=>SIMB[p.type]);
  if(!boards.length){if(SIM.on)simStopNow();simPower();simStatus('No Arduino on the canvas, so no code runs: the circuit is powered so you can see LEDs and supplies.','err');return}
  if(!board){if(SIM.on)simStopNow();simPower();simStatus(`${REG[boards[0].type].name} code can't run in the browser (use “Run on Wokwi”), so the circuit is only powered.`,'err');toast('Live code simulation supports Arduino Uno and Nano. ESP32 boards run on Wokwi (needs a token on the server).','warn',8000);return}
  if(AI.status!=='online')await aiCheck();
  if(AI.status!=='online'){simStatus('Running code needs the Python server: it compiles the sketch.','err');toast('Start the Python server (python server.py) to compile and run code.','warn',7000);return}
  simStopNow('Compiling…');SIM.busy=true;simUI();SIM.errors=[];gutter();showLog('');
  try{const [r]=await Promise.all([aiFetch('/api/sim/compile',{code,board:board.type},300000),loadAVR()]);
    SIM.errors=r.errors||[];gutter();
    if(!r.ok){simStatus(r.setup?'Compiler not set up on the server':'Compile failed: '+(SIM.errors[0]?`line ${SIM.errors[0].line}: ${SIM.errors[0].msg}`:'see the log'),'err');showLog(r.log);SIM.busy=false;simUI();return}
    if(r.installed&&r.installed.length)toast('Installed on the server: '+r.installed.join(', '),'ok');
    SIM.ser='';$('#ser').textContent='';SIM.busy=false;simStart(r.hex,board);
    simStatus(`Running on ${board.id} · ${r.size?`${r.size.flash} bytes flash (${r.size.flash_pct}%), ${r.size.ram} bytes RAM (${r.size.ram_pct}%)`:''}`,'ok')}
  catch(e){SIM.busy=false;simUI();simStatus('Could not run: '+e.message,'err')}}
async function simWokwi(){openDock();const code=$('#code').value,boards=state.parts.filter(p=>REG[p.type].board);if(!boards.length){simStatus('Add a board first.','err');return}
  if(AI.status!=='online')await aiCheck();if(AI.status!=='online'){simStatus('Run on Wokwi needs the Python server.','err');return}
  const d=JSON.parse(toWokwi().json);simStopNow('Compiling and running on Wokwi… (up to a minute)');SIM.busy=true;simUI();showLog('');
  try{const r=await aiFetch('/api/sim/wokwi',{code,board:boards[0].type,diagram:d},180000);SIM.busy=false;simUI();SIM.errors=r.errors||[];gutter();
    if(!r.ok){simStatus(r.setup?'Wokwi isn\'t set up on the server (see the log)':'Wokwi run failed (see the log)','err');showLog(r.log||'');return}
    SIM.ser='';serWrite(r.serial||'(no serial output)');simStatus('Wokwi run finished · serial output below','ok');showLog(r.log||'')}
  catch(e){SIM.busy=false;simUI();simStatus('Wokwi: '+e.message,'err')}}
/* wiring */
$('#bCode').onclick=()=>{const d=$('#dock');if(d.hidden)openDock();else{d.hidden=true;applyView()}};
$('#dockX').onclick=()=>{$('#dock').hidden=true;applyView()};
