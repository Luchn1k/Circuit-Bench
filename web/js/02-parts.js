/* Schematic symbols, the part registry, Wokwi board colours and breakout modules. */
/* ---------- schematic symbol drawings (ANSI style) ---------- */
const T=(x,y,t,a='middle',s=11)=>`<text x="${x}" y="${y}" text-anchor="${a}" font-size="${s}" font-family="Geist Mono,monospace" fill="currentColor" stroke="none">${esc(t)}</text>`;
const ZZ='M0 10H12l3-6 6 12 6-12 6 12 6-12 6 12 3-6H60';
const IC={
 'NE555':['GND','TRIG','OUT','RESET','CTRL','THR','DIS','VCC'],
 'LM358':['OUT1','IN1-','IN1+','GND','IN2+','IN2-','OUT2','VCC'],
 '74HC595':['Q1','Q2','Q3','Q4','Q5','Q6','Q7','GND',"Q7'",'MR','SHCP','STCP','OE','DS','Q0','VCC'],
 'L293D':['EN1','1A','1Y','GND','GND','2Y','2A','VS','EN2','3A','3Y','GND','GND','4Y','4A','VSS'],
 'ULN2003':['1B','2B','3B','4B','5B','6B','7B','GND','COM','7C','6C','5C','4C','3C','2C','1C'],
 'ATmega328P':['RESET','RXD/D0','TXD/D1','D2','D3','D4','VCC','GND','XTAL1','XTAL2','D5','D6','D7','D8','D9','D10','MOSI/D11','MISO/D12','SCK/D13','AVCC','AREF','GND','A0','A1','A2','A3','A4/SDA','A5/SCL'],
 'CD4017':['Q5','Q1','Q0','Q2','Q6','Q7','Q3','VSS','Q8','Q4','Q9','CO','CLK','EN','RST','VDD']
};
const D={
 resistor_s:a=>({w:60,h:20,pins:[['1',0,10],['2',60,10]],svg:`<path d="${ZZ}"/>`}),
 pot_s:a=>({w:60,h:40,pins:[['1',0,10],['2',60,10],['W',30,40,'wiper']],svg:`<path d="${ZZ}M30 40V20"/><path d="M25.5 25 30 17l4.5 8z" fill="currentColor"/>`}),
 cap:a=>({w:40,h:30,pins:[['1',0,15],['2',40,15]],svg:`<path d="M0 15H17M17 4V26M23 4V26M23 15H40"/>`}),
 cap_pol:a=>({w:40,h:30,pins:[['1',0,15,'+'],['2',40,15,'−']],svg:`<path d="M0 15H17M17 4V26M40 15H24"/><path d="M28 4Q21 15 28 26"/><path d="M6 6h6M9 3v6" stroke-width="1.5"/>`}),
 inductor:a=>({w:60,h:20,pins:[['1',0,14],['2',60,14]],svg:`<path d="M0 14H10a5 5 0 0 1 10 0a5 5 0 0 1 10 0a5 5 0 0 1 10 0a5 5 0 0 1 10 0H60"/>`}),
 crystal:a=>({w:60,h:30,pins:[['1',0,15],['2',60,15]],svg:`<path d="M0 15H16M16 6V24M44 6V24M44 15H60"/><rect x="21" y="4" width="18" height="22"/>`}),
 fuse:a=>({w:60,h:20,pins:[['1',0,10],['2',60,10]],svg:`<rect x="14" y="4" width="32" height="12"/><path d="M0 10H60"/>`}),
 ldr_s:a=>({w:60,h:36,pins:[['1',0,26],['2',60,26]],svg:`<rect x="14" y="20" width="32" height="12"/><path d="M0 26H14M46 26H60M14 2l9 11M25 2l9 11"/><path d="M24 15l-5.5-1.5 3.5-3z M35 15l-5.5-1.5 3.5-3z" fill="currentColor"/>`}),
 ntc_s:a=>({w:60,h:30,pins:[['1',0,15],['2',60,15]],svg:`<rect x="14" y="9" width="32" height="12"/><path d="M0 15H14M46 15H60M12 27L44 3H52"/>`}),
 diode:a=>({w:60,h:20,pins:[['A',0,10],['K',60,10]],svg:`<path d="M0 10H22M38 10H60M38 2V18"/><path d="M22 2V18L38 10Z" fill="currentColor"/>`}),
 zener:a=>({w:60,h:20,pins:[['A',0,10],['K',60,10]],svg:`<path d="M0 10H22M38 10H60M34 2H38V18H42"/><path d="M22 2V18L38 10Z" fill="currentColor"/>`}),
 schottky:a=>({w:60,h:20,pins:[['A',0,10],['K',60,10]],svg:`<path d="M0 10H22M38 10H60M42 5V2H38V18H34V15"/><path d="M22 2V18L38 10Z" fill="currentColor"/>`}),
 led_s:a=>({w:60,h:32,pins:[['A',0,22],['K',60,22]],svg:`<path d="M0 22H22M38 22H60M38 14V30"/><path d="M22 14V30L38 22Z" fill="${LEDC[a.color]||LEDC.red}"/><path d="M33 11l7-8M41 13l7-8"/><path d="M42 1l-5.5 1.6 3.6 3.2zM50 3l-5.5 1.6 3.6 3.2z" fill="currentColor"/>`}),
 photodiode:a=>({w:60,h:32,pins:[['A',0,22],['K',60,22]],svg:`<path d="M0 22H22M38 22H60M38 14V30"/><path d="M22 14V30L38 22Z" fill="currentColor"/><path d="M47 3l-7 8M39 1l-7 8"/><path d="M39 13l1.6-5.5 3.2 3.6zM31 11l1.6-5.5 3.2 3.6z" fill="currentColor"/>`}),
 npn:a=>({w:50,h:60,pins:[['B',0,30],['C',40,0],['E',40,60]],svg:`<circle cx="27" cy="30" r="19"/><path d="M0 30H18M18 18V42M18 24L40 10V0M18 36L40 50V60"/><path d="M40 50L31.4 48.6L35.2 42.8Z" fill="currentColor"/>`}),
 pnp:a=>({w:50,h:60,pins:[['B',0,30],['E',40,0],['C',40,60]],svg:`<circle cx="27" cy="30" r="19"/><path d="M0 30H18M18 18V42M18 24L40 10V0M18 36L40 50V60"/><path d="M24 20.2L32.6 18.9L28.8 13Z" fill="currentColor"/>`}),
 nmos:a=>({w:50,h:60,pins:[['G',0,40],['D',40,0],['S',40,60]],svg:`<path d="M0 40H12M12 18V42M18 16V24M18 26V34M18 36V44M18 20H40V0M18 40H40V60M18 30H40V40"/><path d="M19 30l7-4v8z" fill="currentColor"/>`}),
 pmos:a=>({w:50,h:60,pins:[['G',0,40],['S',40,0],['D',40,60]],svg:`<path d="M0 40H12M12 18V42M18 16V24M18 26V34M18 36V44M18 20H40V0M18 40H40V60M18 30H40V20"/><path d="M28 30l-7-4v8z" fill="currentColor"/>`}),
 opamp:a=>({w:80,h:80,pins:[['IN-',0,25,'−'],['IN+',0,55,'+'],['OUT',80,40],['V+',45,0],['V-',45,80,'V−']],svg:`<path d="M15 10L75 40L15 70Z"/><path d="M0 25H15M0 55H15M75 40H80M45 25V0M45 55V80"/><path d="M20 25h8M20 55h8M24 51v8" stroke-width="1.6"/>`}),
 battery:a=>({w:40,h:40,pins:[['+',0,20],['-',40,20,'−']],svg:`<path d="M0 20H14M14 8V32M20 14V26M26 8V32M32 14V26M32 20H40"/><path d="M4 9h6M7 6v6" stroke-width="1.5"/>`}),
 dcsrc:a=>({w:40,h:60,pins:[['+',20,0],['-',20,60,'−']],svg:`<circle cx="20" cy="30" r="15"/><path d="M20 0V15M20 45V60M16 24h8M20 20v8M16 37h8"/>`}),
 acsrc:a=>({w:40,h:60,pins:[['+',20,0,'L'],['-',20,60,'N']],svg:`<circle cx="20" cy="30" r="15"/><path d="M20 0V15M20 45V60M11 30q4.5-10 9 0t9 0"/>`}),
 gnd:a=>({w:30,h:26,pins:[['GND',15,0]],svg:`<path d="M15 0V12M3 12H27M8 18H22M12 24H18"/>`}),
 vcc:a=>({w:40,h:30,pins:[['V',20,30,a.value]],svg:`<path d="M20 30V14M8 14H32"/>`+T(20,10,a.value||'VCC','middle',10.5)}),
 netlabel:a=>{const f=a.flip==='right';return {w:70,h:20,pins:[['N',f?70:0,10,a.value]],svg:(f?`<path d="M70 10H62L54 2H4V18H54Z"/>`:`<path d="M0 10H8L16 2H66V18H16Z"/>`)+T(f?29:41,14,a.value||'NET','middle',10)}},
 reg:a=>({w:80,h:50,pins:[['IN',0,15],['OUT',80,15],['GND',40,50]],svg:`<rect x="12" y="2" width="56" height="30" rx="2"/><path d="M0 15H12M68 15H80M40 32V50"/>`+T(16,19,'IN','start',8.5)+T(64,19,'OUT','end',8.5)+T(40,29,'GND','middle',8.5)}),
 switch:a=>({w:60,h:24,pins:[['1',0,16],['2',60,16]],svg:`<path d="M0 16H14M46 16H60M19 15L42 3"/><circle cx="17" cy="16" r="2.6"/><circle cx="43" cy="16" r="2.6"/>`}),
 spdt:a=>({w:60,h:40,pins:[['COM',0,20],['A',60,8],['B',60,32]],svg:`<path d="M0 20H14M46 8H60M46 32H60M19 19L42 9"/><circle cx="17" cy="20" r="2.6"/><circle cx="43" cy="8" r="2.6"/><circle cx="43" cy="32" r="2.6"/>`}),
 pushbtn_s:a=>({w:60,h:30,pins:[['1',0,24],['2',60,24]],svg:`<path d="M0 24H14M46 24H60M12 14H48M30 14V3M24 3H36"/><circle cx="17" cy="24" r="2.6"/><circle cx="43" cy="24" r="2.6"/>`}),
 relay_s:a=>({w:90,h:60,pins:[['COIL1',0,15],['COIL2',0,45],['COM',90,30],['NO',90,8],['NC',90,52]],svg:`<rect x="12" y="18" width="22" height="24"/><path d="M0 15H23V18M0 45H23V42M12 42L34 18M90 30H66L80 13M90 8H80V11M90 52H80V46"/><path d="M34 30H62" stroke-dasharray="3 3" stroke-width="1.5"/>`}),
 motor:a=>({w:40,h:60,pins:[['1',20,0],['2',20,60]],svg:`<circle cx="20" cy="30" r="15"/><path d="M20 0V15M20 45V60"/>`+T(20,34.5,'M','middle',13)}),
 lamp:a=>({w:60,h:40,pins:[['1',0,20],['2',60,20]],svg:`<circle cx="30" cy="20" r="14"/><path d="M0 20H16M44 20H60M20 10L40 30M40 10L20 30"/>`}),
 speaker:a=>({w:40,h:50,pins:[['1',0,15],['2',0,35]],svg:`<rect x="8" y="10" width="10" height="30"/><path d="M18 10L34 0V50L18 40M0 15H8M0 35H8"/>`}),
 and:a=>({w:60,h:40,pins:[['A',0,10],['B',0,30],['Y',60,20]],svg:`<path d="M12 0H30A20 20 0 0 1 30 40H12Z"/><path d="M0 10H12M0 30H12M50 20H60"/>`}),
 nand:a=>({w:60,h:40,pins:[['A',0,10],['B',0,30],['Y',60,20]],svg:`<path d="M12 0H28A20 20 0 0 1 28 40H12Z"/><circle cx="51.5" cy="20" r="3.5"/><path d="M0 10H12M0 30H12M55 20H60"/>`}),
 or:a=>({w:60,h:40,pins:[['A',0,10],['B',0,30],['Y',60,20]],svg:`<path d="M10 0Q34 0 50 20Q34 40 10 40Q20 20 10 0Z"/><path d="M0 10H14M0 30H14M50 20H60"/>`}),
 nor:a=>({w:60,h:40,pins:[['A',0,10],['B',0,30],['Y',60,20]],svg:`<path d="M10 0Q30 0 46 20Q30 40 10 40Q20 20 10 0Z"/><circle cx="49.5" cy="20" r="3.5"/><path d="M0 10H14M0 30H14M53 20H60"/>`}),
 xor:a=>({w:60,h:40,pins:[['A',0,10],['B',0,30],['Y',60,20]],svg:`<path d="M14 0Q38 0 54 20Q38 40 14 40Q24 20 14 0Z"/><path d="M8 0Q18 20 8 40M0 10H12M0 30H12M54 20H60"/>`}),
 not:a=>({w:60,h:40,pins:[['A',0,20],['Y',60,20]],svg:`<path d="M12 6L44 20L12 34Z"/><circle cx="47.5" cy="20" r="3.5"/><path d="M0 20H12M51 20H60"/>`}),
 ic:a=>{
  let L=a.chip==='Custom'?String(a.pinlist||'').split(',').map(s=>s.trim()).filter(Boolean):(IC[a.chip]||IC.NE555);
  if(!L.length)L=['1','2'];if(L.length%2)L=[...L,'NC'];
  const n=L.length,h2=n/2,ml=Math.max(...L.map(s=>s.length));
  const bw=Math.max(60,Math.ceil((2*ml*6+18)/10)*10),w=bw+40,h=h2*20+10;
  let s=`<rect x="20" y="0" width="${bw}" height="${h}" rx="2"/><path d="M${20+bw/2-6} 0a6 6 0 0 0 12 0"/>`;const pins=[];
  for(let i=0;i<h2;i++){const y=15+20*i;s+=`<path d="M0 ${y}H20M${w-20} ${y}H${w}"/>`+T(9,y-3,i+1,'middle',8)+T(w-9,y-3,n-i,'middle',8)+T(25,y+3.5,L[i],'start',9)+T(w-25,y+3.5,L[n-1-i],'end',9);pins.push([String(i+1),0,y,`${i+1} ${L[i]}`],[String(n-i),w,y,`${n-i} ${L[n-1-i]}`])}
  return {w,h,pins,svg:s}},
 bb:(a={})=>{
  const x=c=>14+c*P,R={a:40,b:40+P,c:40+2*P,d:40+3*P,e:40+4*P,f:107.2,g:107.2+P,h:107.2+2*P,i:107.2+3*P,j:107.2+4*P},rl={tn:10,tp:19.6,bn:166,bp:175.6};
  const pins=[];let hp='';const hole=(px,py)=>{hp+=`M${(px-1.7).toFixed(1)} ${(py-1.7).toFixed(1)}h3.4v3.4h-3.4z`};
  for(let c=0;c<30;c++)for(const r in R){pins.push([`${c+1}${'abcde'.includes(r)?'t':'b'}.${r}`,x(c),R[r]]);hole(x(c),R[r])}
  for(const k in rl)for(let i=0;i<25;i++){const c=1+i+Math.floor(i/5);pins.push([`${k}.${i+1}`,x(c),rl[k]]);hole(x(c),rl[k])}
  let lb='';for(const c of [0,4,9,14,19,24,29])lb+=`<text x="${x(c)}" y="34" text-anchor="middle">${c+1}</text><text x="${x(c)}" y="157" text-anchor="middle">${c+1}</text>`;
  for(const r in R)lb+=`<text x="5" y="${R[r]+2.5}" text-anchor="middle">${r}</text>`;
  const body=/^#[\da-f]{6}$/i.test(a.pcb||'')?a.pcb:'#f2f0ea';
  return {w:306.4,h:186,pins,raw:true,svg:`<rect x="0" y="0" width="306.4" height="186" rx="5" fill="${body}" stroke="${shade(body,-.12)}"/><rect x="2" y="92.5" width="302.4" height="5" fill="${shade(body,-.07)}"/><path d="M8 3.5H298M8 182H298" stroke="#2f6fe0" stroke-width="1.4"/><path d="M8 26H298M8 159.5H298" stroke="#d93025" stroke-width="1.4"/><path d="${hp}" fill="#4b4b4b"/><g font-size="6.5" font-family="Geist Mono,monospace" fill="#8b877c">${lb}</g>`}}
};

/* ---------- part registry ---------- */
const REG={},CATS=[];
const cat=c=>{if(!CATS.includes(c))CATS.push(c);return c};
const COL=['red','green','blue','yellow','orange','white','purple'];
const Wk=(type,name,c,pre,def={},props=[],x={})=>REG[type]={type,name,cat:cat(c),pre,kind:'w',tag:'wokwi-'+type,def,props,...x};
const Sc=(type,name,c,pre,def={},props=[],x={})=>REG[type]={type,name,cat:cat(c),pre,kind:'s',draw:D[x.d||type],def,props,lbl:true,...x};
const VAL=(l='Value')=>['value',l,'text'];
Wk('arduino-uno','Arduino Uno','Boards','uno',{},[],{board:1,kw:'atmega328 board'});
Wk('arduino-nano','Arduino Nano','Boards','nano',{},[],{board:1});
Wk('arduino-mega','Arduino Mega 2560','Boards','mega',{},[],{board:1});
Wk('esp32-devkit-v1','ESP32 DevKit v1','Boards','esp',{},[],{board:1,kw:'wifi'});
Wk('nano-rp2040-connect','Nano RP2040 Connect','Boards','rp',{},[],{board:1});
Wk('franzininho','Franzininho (ATtiny85)','Boards','attiny',{},[],{board:1});
Sc('breadboard-half','Half breadboard','Boards','bb',{},[],{d:'bb',lbl:false,bb:1,kw:'protoboard'});
Wk('led','LED','Arduino basics','led',{color:'red'},[['color','Colour','sel',COL]]);
Wk('rgb-led','RGB LED','Arduino basics','rgb');
Wk('resistor','Resistor','Arduino basics','r',{value:'220'},[['value','Resistance (Ω)','text']]);
Wk('pushbutton','Push button 12 mm','Arduino basics','btn',{color:'green'},[['color','Cap colour','sel',['red','green','blue','yellow','black','grey','white']]]);
Wk('pushbutton-6mm','Push button 6 mm','Arduino basics','btn',{color:'red'},[['color','Cap colour','sel',['red','green','blue','yellow','black','grey','white']]]);
Wk('slide-switch','Slide switch','Arduino basics','sw');
Wk('dip-switch-8','DIP switch ×8','Arduino basics','dip');
Wk('potentiometer','Potentiometer','Arduino basics','pot',{},[],{kw:'knob rotary'});
Wk('slide-potentiometer','Slide potentiometer','Arduino basics','pot');
Wk('buzzer','Piezo buzzer','Arduino basics','bz',{},[],{kw:'sound speaker'});
Wk('tilt-switch','Tilt switch','Arduino basics','tilt');
Wk('ky-040','Rotary encoder KY-040','Arduino basics','enc');
Wk('analog-joystick','Analog joystick','Arduino basics','joy');
Wk('membrane-keypad','Membrane keypad','Arduino basics','keypad',{columns:'4'},[['columns','Columns','sel',['3','4']]]);
Wk('lcd1602','LCD 16×2','Displays','lcd',{pins:'i2c'},[['pins','Interface','sel',['i2c','full']],['background','Backlight','sel',['green','blue']],['color','Text','sel',['black','white']]],{kw:'liquidcrystal i2c'});
Wk('lcd2004','LCD 20×4','Displays','lcd',{pins:'i2c'},[['pins','Interface','sel',['i2c','full']],['background','Backlight','sel',['green','blue']],['color','Text','sel',['black','white']]]);
Wk('ssd1306','OLED SSD1306','Displays','oled',{},[],{kw:'128x64 screen'});
Wk('7segment','7-segment display','Displays','seg',{digits:'1',color:'red'},[['digits','Digits','sel',['1','2','3','4']],['color','Colour','sel',['red','green','blue','yellow','white']],['colon','Colon','bool']]);
Wk('led-bar-graph','LED bar graph','Displays','bar',{color:'red'},[['color','Colour','sel',['red','green','blue','yellow','white']]]);
Wk('neopixel','NeoPixel WS2812','Displays','px',{},[],{kw:'rgb addressable'});
Wk('neopixel-matrix','NeoPixel matrix','Displays','pxm',{rows:'8',cols:'8'},[['rows','Rows','text'],['cols','Columns','text']]);
Wk('led-ring','NeoPixel ring','Displays','ring',{pixels:'16'},[['pixels','Pixels','text']]);
Wk('ili9341','TFT ILI9341','Displays','tft',{},[],{kw:'spi screen'});
Wk('hc-sr04','Ultrasonic HC-SR04','Sensors','ultra',{},[],{kw:'distance sonar'});
Wk('dht22','DHT22 temp / humidity','Sensors','dht');
Wk('pir-motion-sensor','PIR motion sensor','Sensors','pir');
Wk('photoresistor-sensor','LDR light module','Sensors','ldr',{},[],{kw:'photoresistor light'});
Wk('ntc-temperature-sensor','NTC temperature module','Sensors','ntc');
Wk('mpu6050','MPU6050 IMU','Sensors','imu',{},[],{kw:'accelerometer gyro i2c'});
Wk('gas-sensor','Gas sensor MQ-2','Sensors','gas');
Wk('flame-sensor','Flame sensor','Sensors','flame');
Wk('heart-beat-sensor','Heartbeat sensor','Sensors','hb',{},[],{kw:'pulse'});
Wk('small-sound-sensor','Sound sensor (small)','Sensors','mic',{},[],{kw:'microphone'});
Wk('big-sound-sensor','Sound sensor (big)','Sensors','mic');
Wk('ir-receiver','IR receiver','Sensors','ir');
Wk('hx711','HX711 load-cell amp','Sensors','hx',{},[],{kw:'weight scale'});
Wk('ds1307','RTC DS1307','Sensors','rtc',{},[],{kw:'clock i2c'});
Wk('servo','Servo motor','Actuators & modules','servo',{horn:'single'},[['horn','Horn','sel',['single','double','cross']]],{kw:'sg90'});
Wk('stepper-motor','Stepper motor','Actuators & modules','stp');
Wk('biaxial-stepper','Biaxial stepper','Actuators & modules','stp');
Wk('ks2e-m-dc5','Relay KS2E-M-DC5','Actuators & modules','k');
Wk('microsd-card','microSD card','Actuators & modules','sd');
Wk('rotary-dialer','Rotary dialer','Actuators & modules','dial');
/* PCB fill used by each Wokwi model, so its board colour can be changed */
const PCBC={'arduino-uno':'#2b6b99','arduino-nano':'#1b7e84','arduino-mega':'#2b6b99','esp32-devkit-v1':'#1a1a1a','nano-rp2040-connect':'#1a466b','franzininho':'#2c8240',
  lcd1602:'#087f45',lcd2004:'#087f45',ssd1306:'#025caf','hc-sr04':'#456f93','pir-motion-sensor':'#253674','photoresistor-sensor':'#1c2546','ntc-temperature-sensor':'#0f3661',
  mpu6050:'#16619d','gas-sensor':'#0664af','flame-sensor':'#1c2546','heart-beat-sensor':'#19365e','small-sound-sensor':'#931917','big-sound-sensor':'#931917',hx711:'#1c8944',
  ds1307:'#015abe','ky-040':'#1a1a1a','analog-joystick':'#bd1e34','microsd-card':'#a1111b',ili9341:'#931917','ir-receiver':'#171514'};
for(const [t,c] of Object.entries(PCBC))if(REG[t]){REG[t].pcbc=c;REG[t].props=[...REG[t].props,['pcb','Board colour','color']]}
REG['breadboard-half'].pcbc='#f2f0ea';REG['breadboard-half'].props=[['pcb','Body colour','color']];
function wkTint(el,R,col){const sr=el.shadowRoot;if(!sr||!R.pcbc)return;const f=R.pcbc.toLowerCase();
  for(const n of sr.querySelectorAll('[fill]')){const o=n.dataset.of||(n.getAttribute('fill')||'').toLowerCase();if(o!==f)continue;n.dataset.of=o;n.setAttribute('fill',col&&/^#[\da-f]{6}$/i.test(col)?col:o)}}
Sc('resistor_s','Resistor','Passives','R',{value:'10kΩ'},[VAL('Resistance')],{kw:'ohm'});
Sc('pot_s','Potentiometer','Passives','RV',{value:'10kΩ'},[VAL()]);
Sc('cap','Capacitor','Passives','C',{value:'100nF'},[VAL('Capacitance')],{kw:'ceramic'});
Sc('cap_pol','Electrolytic cap','Passives','C',{value:'10µF'},[VAL('Capacitance')],{kw:'polarized capacitor'});
Sc('inductor','Inductor','Passives','L',{value:'10µH'},[VAL('Inductance')],{kw:'coil'});
Sc('crystal','Crystal','Passives','Y',{value:'16MHz'},[VAL('Frequency')],{kw:'oscillator'});
Sc('fuse','Fuse','Passives','F',{value:'1A'},[VAL('Rating')]);
Sc('ldr_s','Photoresistor (LDR)','Passives','R',{value:'GL5528'},[VAL()]);
Sc('ntc_s','Thermistor','Passives','TH',{value:'10k NTC'},[VAL()]);
Sc('diode','Diode','Semiconductors','D',{value:'1N4007'},[VAL('Part')],{kw:'rectifier'});
Sc('zener','Zener diode','Semiconductors','D',{value:'5V1'},[VAL('Voltage')]);
Sc('schottky','Schottky diode','Semiconductors','D',{value:'1N5819'},[VAL('Part')]);
Sc('led_s','LED','Semiconductors','LED',{value:'',color:'red'},[['color','Colour','sel',Object.keys(LEDC)],VAL('Part')]);
Sc('photodiode','Photodiode','Semiconductors','D',{value:'BPW34'},[VAL('Part')]);
Sc('npn','NPN transistor','Semiconductors','Q',{value:'2N2222'},[VAL('Part')],{kw:'bjt bc547 tip120'});
Sc('pnp','PNP transistor','Semiconductors','Q',{value:'2N2907'},[VAL('Part')],{kw:'bjt'});
Sc('nmos','N-MOSFET','Semiconductors','Q',{value:'IRLZ44N'},[VAL('Part')],{kw:'mosfet fet'});
Sc('pmos','P-MOSFET','Semiconductors','Q',{value:'IRF9540'},[VAL('Part')],{kw:'mosfet fet'});
Sc('opamp','Op-amp','Semiconductors','U',{value:'LM358'},[VAL('Part')],{kw:'amplifier'});
/* bench power supply: adjustable output, display lights up while the circuit is powered */
const pV=s=>{const m=String(s??'').replace(',','.').replace(/(\d)V(\d)/i,'$1.$2').match(/-?\d+(\.\d+)?/);return m?+m[0]:0};
D.psu=a=>{const v=pV(a.value);return {w:110,h:80,raw:true,pins:[['+',35,80,'+','Positive output'],['-',75,80,'−','Negative output (0 V)']],svg:
  `<rect x="0" y="0" width="110" height="70" rx="5" fill="#3a3f46" stroke="#1d2024"/><rect x="0" y="0" width="110" height="12" rx="5" fill="#2a2e33"/>`+
  `<text x="8" y="9" font-size="7" font-weight="700" font-family="Geist,Arial,sans-serif" fill="#c9ccd1">DC POWER SUPPLY</text>`+
  `<rect class="psu-scr" x="8" y="17" width="62" height="24" rx="2" stroke="#000"/><text class="psu-txt" x="66" y="35" text-anchor="end" font-size="14" font-weight="700" font-family="Geist Mono,monospace">${v.toFixed(1)} V</text>`+
  `<circle cx="91" cy="29" r="11" fill="#25282c" stroke="#111"/><circle cx="91" cy="29" r="8" fill="#55595f"/><path d="M91 22V27" stroke="#ddd" stroke-width="2" stroke-linecap="round"/>`+
  `<circle class="psu-led" cx="12" cy="56" r="3" stroke="#000" stroke-width=".5"/><text x="18" y="58.5" font-size="6" font-family="Geist,Arial,sans-serif" fill="#c9ccd1">ON</text>`+
  `<path d="M35 64V80M75 64V80" stroke="#888" stroke-width="2"/><circle cx="35" cy="59" r="7" fill="#c0281e" stroke="#6d140e"/><circle cx="75" cy="59" r="7" fill="#1a1a1a" stroke="#000"/>`+
  `<text x="35" y="62" text-anchor="middle" font-size="9" font-weight="700" fill="#fff">+</text><text x="75" y="62" text-anchor="middle" font-size="9" font-weight="700" fill="#fff">−</text>`}};
Sc('psu','Power supply (adjustable)','Power & sources','PS',{value:'9V'},[VAL('Voltage')],{kw:'bench supply psu adjustable external power battery vin',lbl:false});
Sc('battery','Battery','Power & sources','BT',{value:'9V'},[VAL('Voltage')],{kw:'cell'});
Sc('dcsrc','DC source','Power & sources','V',{value:'5V'},[VAL('Voltage')],{kw:'supply'});
Sc('acsrc','AC source','Power & sources','V',{value:'230V 50Hz'},[VAL()],{kw:'mains'});
Sc('gnd','Ground','Power & sources','GND',{},[],{lbl:false,net:()=>'GND',virt:1});
Sc('vcc','Power flag','Power & sources','PWR',{value:'+5V'},[VAL('Net name')],{lbl:false,net:a=>a.value||'VCC',virt:1,kw:'vcc rail'});
Sc('netlabel','Net label','Power & sources','NL',{value:'SIG',flip:'left'},[VAL('Net name'),['flip','Pin side','sel',['left','right']]],{lbl:false,net:a=>a.value||'NET',virt:1});
Sc('reg','Voltage regulator','Power & sources','U',{value:'LM7805'},[VAL('Part')],{kw:'7805 ldo ams1117'});
Sc('switch','Switch SPST','Switches & electromech','SW',{value:''},[VAL()]);
Sc('spdt','Switch SPDT','Switches & electromech','SW',{value:''},[VAL()]);
Sc('pushbtn_s','Push button','Switches & electromech','SW',{value:''},[VAL()],{kw:'tactile'});
Sc('relay_s','Relay','Switches & electromech','K',{value:'5V'},[VAL('Coil')]);
Sc('motor','DC motor','Switches & electromech','M',{value:''},[VAL()]);
Sc('lamp','Lamp','Switches & electromech','LP',{value:'12V'},[VAL()]);
Sc('speaker','Speaker','Switches & electromech','LS',{value:'8Ω'},[VAL()]);
for(const g of ['and','nand','or','nor','xor','not'])Sc(g,g.toUpperCase()+' gate','Logic & ICs','U',{value:''},[VAL('Part')],{kw:'logic gate'});
Sc('ic','IC (DIP)','Logic & ICs','U',{chip:'NE555',value:'NE555',pinlist:''},[['chip','Chip','sel',[...Object.keys(IC),'Custom']],VAL('Label'),['pinlist','Custom pins (comma list)','text']],{kw:'555 timer 74hc595 l293d uln2003 atmega lm358 4017 chip'});

/* ---------- breakout modules (built-in + custom) ---------- */
const MM=3.78;
function pinParse(s){const [n,l,d]=String(s).split('|').map(x=>(x||'').trim());return {name:n,label:l||n.replace(/\.\d+$/,''),desc:d}}
function lum(hex){const m=/^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex||'');return m?(0.299*parseInt(m[1],16)+0.587*parseInt(m[2],16)+0.114*parseInt(m[3],16))/255:0}
function modDraw(m,variant,rot=0){
  const sd=(m.variants&&(m.variants[variant]||Object.values(m.variants)[0]))||m,S={};
  for(const k of 'LRTB')S[k]=(sd[k]||[]).filter(x=>String(x).trim()).map(pinParse);
  const dc=String(m.deco||''),metal=dc.includes('metal'),cw=3.6,ml=a=>Math.max(0,...a.map(p=>p.label.length))*cw;
  const nV=Math.max(S.L.length,S.R.length),nH=Math.max(S.T.length,S.B.length);
  const lW=S.L.length?12+ml(S.L):4,rW=S.R.length?12+ml(S.R):4,tH=S.T.length?12+ml(S.T):4,bH=S.B.length?12+ml(S.B):4,title=String(m.short||m.name);
  const midW=dc.includes('mcu')?26:dc.includes('screen')?48:22,midH=14+(dc.includes('sensor')||dc.includes('to92')?14:0)+(dc.includes('mcu')?26:0)+(dc.includes('relay')?30:0);
  const w=Math.round(Math.max((m.w||0)*MM,nH*P+12,lW+rW+midW,36)*10)/10;
  const h=Math.round(Math.max((m.h||0)*MM,nV*P+12,tH+bH+midH,28)*10)/10;
  const ink=metal?'#26282b':lum(m.color)>0.6?'#1d1d1d':'#ffffff',pins=[],st=(n,len,o)=>(len-(n-1)*P)/2+(o||0);
  let s=metal?`<rect x="0" y="0" width="${w}" height="${h}" rx="4" fill="#c9ccd1" stroke="#8d9198"/><rect x="3" y="3" width="${w-6}" height="${h-6}" rx="3" fill="none" stroke="#e7e9ec"/>`:`<rect x="0" y="0" width="${w}" height="${h}" rx="3" fill="${esc(m.color||'#1d4f91')}" stroke="rgba(0,0,0,.45)"/>`;
  const cx=lW+(w-lW-rW)/2,top=tH,bot=h-bH,mid=(top+bot)/2;let ty=mid+2.5;
  if(dc.includes('fan')){const r=Math.min(w-lW-rW,bot-top)*.32,fy=mid-7;s+=`<circle cx="${cx}" cy="${fy}" r="${r}" fill="#b5b9bf" stroke="#8d9198"/>`;for(let i=0;i<6;i++){const a=i*Math.PI/3;s+=`<path d="M${cx} ${fy}l${(Math.cos(a)*r*.9).toFixed(1)} ${(Math.sin(a)*r*.9).toFixed(1)}" stroke="#8d9198" stroke-width="1.4"/>`}s+=`<circle cx="${cx}" cy="${fy}" r="${r*.25}" fill="#8d9198"/>`;ty=fy+r+10}
  if(dc.includes('usb'))s+=`<rect x="${w/2-12}" y="-3" width="24" height="10" rx="3" fill="#c9ccd1" stroke="#7f838a"/>`;
  if(dc.includes('mcu')){const cy=mid-5;s+=`<rect x="${cx-11}" y="${cy-11}" width="22" height="22" rx="1.5" fill="#24262a" stroke="#000"/>`+(m.chip?`<text x="${cx}" y="${cy+1.8}" text-anchor="middle" font-size="${Math.min(5,20/(String(m.chip).length*.6))}" font-family="Geist Mono,monospace" fill="#9a9ea6">${esc(m.chip)}</text>`:'');ty=cy+20}
  if(dc.includes('sensor')){s+=`<rect x="${cx-5}" y="${mid-12}" width="10" height="10" rx="1" fill="#c9ccd1" stroke="#7f838a"/><circle cx="${cx+2.5}" cy="${mid-4.5}" r="1" fill="#555"/>`;ty=mid+7}
  if(dc.includes('to92')){s+=`<path d="M${cx-9} ${mid+1}V${mid-6}a9 9 0 0 1 18 0V${mid+1}Z" fill="#222"/>`;ty=mid+9}
  if(dc.includes('screen')){const sh=(bot-top)*.62;s+=`<rect x="${lW+2}" y="${top+3}" width="${w-lW-rW-4}" height="${sh}" rx="2" fill="#0d1b2a" stroke="#000"/>`;ty=top+3+sh+9}
  if(dc.includes('relay')){s+=`<rect x="${cx-15}" y="${mid-19}" width="30" height="26" rx="2" fill="#2b59c3" stroke="#1a3a85"/>`;ty=mid+16}
  const fs=Math.max(3.6,Math.min(7,(w-lW-rW-4)/(title.length*.62)));
  s+=`<text x="${cx}" y="${ty}" text-anchor="middle" font-size="${fs.toFixed(1)}" font-weight="700" font-family="Geist,sans-serif" fill="${ink}"${rot===180?` transform="rotate(180 ${cx} ${ty-fs/3})"`:''}>${esc(title)}</text>`;
  const pad=(x,y)=>`<circle cx="${x}" cy="${y}" r="3.4" fill="#d6b04c" stroke="#8a6d1a" stroke-width=".6"/><circle cx="${x}" cy="${y}" r="1.4" fill="#1a1a1a"/>`,lt=(x,y,t,a,r)=>{if(((r+rot)%360+360)%360===180){r+=180;a=a==='start'?'end':'start'}const rd=r*Math.PI/180,X=(x-2*Math.sin(rd)).toFixed(1),Y=(y+2*Math.cos(rd)).toFixed(1);return `<text x="${X}" y="${Y}" text-anchor="${a}" font-size="5.6" font-family="Geist Mono,monospace" fill="${ink}"${r%360?` transform="rotate(${r} ${X} ${Y})"`:''}>${esc(t)}</text>`};
  S.L.forEach((p,i)=>{const y=st(S.L.length,h,m.dy)+i*P;s+=pad(5.5,y)+lt(11,y,p.label,'start',0);pins.push([p.name,5.5,y,p.label,p.desc])});
  S.R.forEach((p,i)=>{const y=st(S.R.length,h,m.dy)+i*P;s+=pad(w-5.5,y)+lt(w-11,y,p.label,'end',0);pins.push([p.name,w-5.5,y,p.label,p.desc])});
  S.T.forEach((p,i)=>{const x=st(S.T.length,w,m.dx)+i*P;s+=pad(x,5.5)+lt(x,11,p.label,'start',90);pins.push([p.name,x,5.5,p.label,p.desc])});
  S.B.forEach((p,i)=>{const x=st(S.B.length,w,m.dx)+i*P;s+=pad(x,h-5.5)+lt(x,h-11,p.label,'start',-90);pins.push([p.name,x,h-5.5,p.label,p.desc])});
  return {w,h,pins,svg:s,raw:true};
}
/* ---- mm-accurate module drawings (v2) ---- */
const SIL='#c9ccd1',EDG='#7f838a',PUR='#5a2d91',BLU='#1c4f9c',RED='#b8322a',GRN='#1f6f3a',BLK='#161616';
const Rr=(x,y,w,h,f,rx=0,st='none',sw=.15)=>['r',x,y,w,h,f,rx,st,sw],Cc=(cx,cy,r,f,st='none',sw=.15)=>['c',cx,cy,r,f,st,sw],Tt=(x,y,t,sz,f='#fff',an='middle',wt=600,r=0)=>['t',x,y,t,sz,f,an,wt,r],Pp=(d,f='none',st='none',sw=.2)=>['p',d,f,st,sw];
const chip=(x,y,w,h,t='')=>[Rr(x,y,w,h,'#25272b',.3,'#000',.1),...(t?[Tt(x+w/2,y+h/2+Math.min(w/(t.length*.62),h*.5,1.2)*.35,t,Math.min(w/(t.length*.62),h*.5,1.2),'#9a9ea6','middle',500)]:[])];
const smd=(x,y,c='#2a2a2a',w=1.6,h=.8)=>Rr(x,y,w,h,c,.1,'#000',.05),led=(x,y,c)=>Rr(x,y,1.6,.8,c,.15,'#fff',.08);
const btn=(x,y,s=3)=>[Rr(x,y,s,s,'#d5d6d8',.4,'#8a8d92',.12),Cc(x+s/2,y+s/2,s*.3,'#2a2a2a')];
const cap=(cx,cy,r,c='#1d1d1d')=>[Cc(cx,cy,r,c,'#555',.15),Pp(`M${cx-r*.7} ${cy-r*.7}A${r} ${r} 0 0 1 ${cx+r*.7} ${cy-r*.7}`,'none','#9a9ea6',r*.35)];
const meander=(x,y,w,h,n)=>{let d=`M${x} ${y+h}`;const s=w/n;for(let i=0;i<n;i++)d+=`V${y}h${s/2}V${y+h-(i===n-1?0:.6)}h${s/2}`;return Pp(d,'none','#c8a84a',.45)};
const term=(x,y,n,vert=1)=>{const p=5.08,L=n*p+1;return [Rr(x,y,vert?7.6:L,vert?L:7.6,'#2d6ad1',.5,'#1a3a85',.2)]};
const H=(x,y,names,lab='u',o={})=>({at:[x,y],dir:'h',names,lab,...o}),V=(x,y,names,lab='r',o={})=>({at:[x,y],dir:'v',names,lab,...o});
function prim(a,rot){const f=n=>+(+n).toFixed(3);switch(a[0]){
  case 'r':return `<rect x="${f(a[1])}" y="${f(a[2])}" width="${f(a[3])}" height="${f(a[4])}" rx="${a[6]||0}" fill="${a[5]}" stroke="${a[7]||'none'}" stroke-width="${a[8]||0}"/>`;
  case 'c':return `<circle cx="${f(a[1])}" cy="${f(a[2])}" r="${f(a[3])}" fill="${a[4]}" stroke="${a[5]||'none'}" stroke-width="${a[6]||0}"/>`;
  case 'p':return `<path d="${a[1]}" fill="${a[2]||'none'}" stroke="${a[3]||'none'}" stroke-width="${a[4]||0}" stroke-linejoin="round"/>`;
  case 't':{let [,x,y,t,sz,fl,an,wt,r]=a;r=r||0;if(((r+rot)%360+360)%360===180){r+=180;an=an==='start'?'end':an==='end'?'start':an}const cy=y-sz*.35;
    return `<text x="${f(x)}" y="${f(y)}" text-anchor="${an||'middle'}" font-size="${sz}" font-weight="${wt||600}" font-family="Geist,Arial,sans-serif" fill="${fl}"${r?` transform="rotate(${r} ${f(x)} ${f(cy)})"`:''}>${esc(t)}</text>`}}return ''}
function modDraw2(m,variant,rot=0){
  const d={...m,...((m.variants&&(m.variants[variant]||Object.values(m.variants)[0]))||{})};if(m._pcb)d.color=m._pcb;const W=d.w*MM,Hh=d.h*MM;
  let s=d.nopcb?'':`<rect x="0" y="0" width="${W.toFixed(1)}" height="${Hh.toFixed(1)}" rx="${((d.rx??.8)*MM).toFixed(1)}" fill="${d.color}" stroke="rgba(0,0,0,.5)" stroke-width=".8"/>`;
  for(const [x,y,dd] of d.holes||[])s+=`<circle cx="${(x*MM).toFixed(1)}" cy="${(y*MM).toFixed(1)}" r="${(dd/2*MM+1.3).toFixed(1)}" fill="#cfae52"/><circle cx="${(x*MM).toFixed(1)}" cy="${(y*MM).toFixed(1)}" r="${(dd/2*MM).toFixed(1)}" fill="#2b2d31"/>`;
  s+=`<g transform="scale(${MM})">${(d.art||[]).map(a=>prim(a,rot)).join('')}</g>`;
  const ink=d.ink||(lum(d.color)>.6?'#1d1d1d':'#ffffff'),pins=[];
  for(const r of d.rows||[]){const p=r.p||2.54,ap=Math.abs(p)*MM,pr=r.pad==='s'?Math.min(4.2,ap*.3):Math.min(3.4,ap*.36),fs=Math.abs(p)>=2?5.2:3.3,col=r.out?'#7a7f87':ink;
    r.names.forEach((nm,i)=>{if(!nm)return;const q=pinParse(nm),x=(r.at[0]+(r.dir==='h'?i*p:0))*MM,y=(r.at[1]+(r.dir==='v'?i*p:0))*MM;
      if(r.pad==='s')s+=`<circle cx="${x}" cy="${y}" r="${pr+.8}" fill="#d9dadc" stroke="#7f838a" stroke-width=".5"/><path d="M${x-pr*.7} ${y+pr*.7}L${x+pr*.7} ${y-pr*.7}" stroke="#55585e" stroke-width="1.1"/>`;
      else if(r.pad==='sq')s+=`<rect x="${x-3.6}" y="${y-3}" width="7.2" height="6" rx=".8" fill="#d6b04c" stroke="#8a6d1a" stroke-width=".5"/>`;
      else s+=`<circle cx="${x}" cy="${y}" r="${pr}" fill="#d6b04c" stroke="#8a6d1a" stroke-width=".5"/><circle cx="${x}" cy="${y}" r="${(pr*.42).toFixed(2)}" fill="#1a1a1a"/>`+(i===0&&r.p1?`<rect x="${x-pr-.6}" y="${y-pr-.6}" width="${2*pr+1.2}" height="${2*pr+1.2}" fill="none" stroke="#d6b04c" stroke-width=".7"/>`:'');
      const g=pr+2,lb=r.lab;let txt='';
      const T=(X,Y,a,rr)=>{let an=a;if(((rr+rot)%360+360)%360===180){rr+=180;an=a==='start'?'end':'start'}const rd=rr*Math.PI/180,XX=(X-1.8*Math.sin(rd)*(fs/5.2)).toFixed(1),YY=(Y+1.8*Math.cos(rd)*(fs/5.2)).toFixed(1);
        return `<text x="${XX}" y="${YY}" text-anchor="${an}" font-size="${fs}" font-family="Geist Mono,monospace" fill="${col}"${rr%360?` transform="rotate(${rr} ${XX} ${YY})"`:''}>${esc(q.label)}</text>`};
      if(lb==='r')txt=T(x+g,y,'start',0);else if(lb==='l')txt=T(x-g,y,'end',0);else if(lb==='u')txt=T(x,y-g,'start',-90);else if(lb==='d')txt=T(x,y+g,'end',-90);
      s+=txt;pins.push([q.name,+x.toFixed(2),+y.toFixed(2),q.label,q.desc])})}
  return {w:+W.toFixed(1),h:+Hh.toFixed(1),pins,svg:s,raw:true};
}
const I2C4=['VIN|VIN|3.3–5 V','GND','SCL|SCL|I2C clock','SDA|SDA|I2C data'];
const MODS=[
 {v2:1,type:'esp32-c3-supermini',name:'ESP32-C3 Super Mini',cat:'Boards',pre:'c3',board:1,mcu:'esp',kw:'esp32c3 risc-v wifi ble supermini',w:18,h:22.52,color:'#1e3a6e',
  art:[Rr(4.53,-1.4,8.94,7.35,SIL,1.4,EDG,.2),Rr(5.6,-1.2,6.8,1.1,'#55585e',.4),...btn(5.7,7,2.6),...btn(10.2,7,2.6),Tt(7,10.6,'BOOT',.8,'#fff','middle',500),Tt(11.5,10.6,'RST',.8,'#fff','middle',500),
   led(5.6,11.6,'#e33'),led(11,11.6,'#3b82f6'),...chip(6.5,12.9,5,5,'C3'),smd(5.2,17.6,'#c9a77a',1,.5),smd(11.7,17.6,'#c9a77a',1,.5),Rr(5.3,19.2,7.4,2.3,'#2b2b2b',.3),Rr(5.3,19.2,1,2.3,SIL),Rr(11.7,19.2,1,2.3,SIL)],
  rows:[V(1.38,3.37,['5V|5V|USB 5 V in/out','GND|G','3V3|3.3|3.3 V regulator out','GPIO4|4|ADC1 · SPI SCK','GPIO3|3|ADC1','GPIO2|2|ADC1 · strapping','GPIO1|1|ADC1','GPIO0|0|ADC1'],'r'),
        V(16.62,3.37,['GPIO5|5|ADC2 · SPI MISO','GPIO6|6|SPI MOSI','GPIO7|7|SPI SS','GPIO8|8|default SDA · blue LED · strapping','GPIO9|9|default SCL · BOOT button · strapping','GPIO10|10','GPIO20|20|RX (UART0)','GPIO21|21|TX (UART0)'],'l')]},
 {v2:1,type:'wemos-d1-mini',name:'Wemos D1 mini (ESP8266)',cat:'Boards',pre:'d1',board:1,mcu:'esp8266',kw:'esp8266 wifi d1mini',w:25.6,h:34.2,color:'#1c4f9c',
  art:[Rr(4.8,0.6,16,24,'#1b2a44',.4),meander(6,1.4,13.6,4.6,7),Rr(5.5,8,14.6,15.8,SIL,.6,EDG,.2),Tt(12.8,14.8,'ESP8266MOD',1.15,'#4a4d52'),Tt(12.8,17,'WI-FI',1.2,'#4a4d52'),Rr(8.8,30.4,8,5,SIL,.8,EDG,.2),...btn(6,25.8,2.6),...chip(14.4,25.4,5,4,'CH340'),led(18.5,1.2,'#3b82f6')],
  rows:[V(1.37,13.42,['RST|RST|reset (active low)','A0|A0|analog in 0–3.2 V','D0|D0|GPIO16','D5|D5|GPIO14 · SCK','D6|D6|GPIO12 · MISO','D7|D7|GPIO13 · MOSI','D8|D8|GPIO15 · SS · boot pull-down','3V3'],'r'),
        V(24.23,13.42,['TX|TX|GPIO1','RX|RX|GPIO3','D1|D1|GPIO5 · SCL','D2|D2|GPIO4 · SDA','D3|D3|GPIO0 · boot','D4|D4|GPIO2 · LED · boot','GND|G','5V'],'l')]},
 {v2:1,type:'esp-01',name:'ESP-01 (ESP8266)',cat:'Boards',pre:'esp',board:1,mcu:'esp8266',w:24.8,h:14.3,color:BLK,
  art:[meander(1,1.2,7.4,11.6,6),...chip(9.3,2,5,5,'8266'),...chip(9.6,8.4,4.4,4.6,'FLASH'),led(14.6,11.8,'#e33'),led(14.6,9.8,'#3b82f6'),Tt(12,13.6,'ESP-01',1,'#9a9ea6','middle',500)],
  rows:[V(20.66,3.34,['GND|GND|pin 1','GPIO2|IO2|boot: keep high','GPIO0|IO0|low = flash mode','RX|RX|GPIO3'],'l',{p1:1}),V(23.2,3.34,['3V3|3V3|3.3 V only, ~300 mA','EN|EN|CH_PD, pull high','RST|RST|active low','TX|TX|GPIO1'],'r',{out:1})]},
 {v2:1,type:'rpi-pico',name:'Raspberry Pi Pico',cat:'Boards',pre:'pico',board:1,mcu:'rp2040',kw:'rp2040',w:21,h:51,color:'#1f6f3a',
  art:[Rr(6.5,-1.3,8,5.6,SIL,.8,EDG,.2),led(7,5.4,'#3ddc84'),...btn(9,7.6,3),Tt(10.5,11.8,'BOOTSEL',.8,'#fff','middle',500),...chip(7,16.5,7,7,'RP2040'),...chip(7.6,25.6,5.8,4.4,'FLASH'),Rr(8.2,31.2,4.6,2.2,SIL,.4,EDG,.12),Tt(10.5,39.2,'Raspberry Pi Pico',1,'#fff','middle',600,-90)],
  rows:[V(1.61,1.37,['GP0|GP0|UART0 TX · I2C0 SDA','GP1|GP1|UART0 RX · I2C0 SCL','GND.1|GND','GP2','GP3','GP4|GP4|I2C0 SDA','GP5|GP5|I2C0 SCL','GND.2|GND','GP6','GP7','GP8','GP9','GND.3|GND','GP10','GP11','GP12','GP13','GND.4|GND','GP14','GP15'],'r',{p1:1}),
        V(19.39,1.37,['VBUS|VBUS|USB 5 V','VSYS|VSYS|1.8–5.5 V in','GND.5|GND','3V3_EN|3V3EN|3.3 V regulator enable','3V3|3V3|3V3(OUT)','ADC_VREF|VREF|ADC_VREF','GP28|GP28|ADC2','AGND','GP27|GP27|ADC1','GP26|GP26|ADC0','RUN|RUN|reset','GP22','GND.6|GND','GP21','GP20','GP19','GP18','GND.7|GND','GP17','GP16'],'l'),
        H(7.96,49.9,['SWCLK','GND.8|GND','SWDIO'],'u')]},
 {v2:1,type:'bme280',name:'BME280 temp / humidity / pressure',cat:'Environment',pre:'bme',kw:'gy-bme280 barometer i2c',color:PUR,variants:{
  '4-pin I2C (VIN GND SCL SDA)':{w:12.5,h:10,art:[Rr(7.9,1,2.5,2.5,SIL,.2,EDG,.12),Cc(9.6,1.7,.3,'#333'),...chip(1.4,1.1,2.9,1.6),smd(5,1.4)],rows:[H(2.44,8.6,I2C4,'u')]},
  '6-pin I2C/SPI (VCC GND SCL SDA CSB SDO)':{w:15.5,h:11.5,holes:[[2.3,2.3,2.6],[13.2,2.3,2.6]],art:[Rr(6.5,1.2,2.5,2.5,SIL,.2,EDG,.12),Cc(8.2,1.9,.3,'#333'),Tt(7.75,5.4,'GY-BME280',1)],rows:[H(1.4,10.1,['VCC|VCC|3.3 V','GND','SCL|SCL|I2C clock / SPI SCK','SDA|SDA|I2C data / SPI MOSI','CSB|CSB|high = I2C (pulled up)','SDO|SDO|addr: GND 0x76, VCC 0x77'],'u')]}}},
 {v2:1,type:'bmp280',name:'BMP280 pressure',cat:'Environment',pre:'bmp',kw:'gy-bmp280 barometer',color:PUR,w:15.5,h:11.5,holes:[[2.3,2.3,2.6],[13.2,2.3,2.6]],
  art:[Rr(6.5,1.2,2,2.5,SIL,.2,EDG,.12),Tt(7.75,5.4,'GY-BMP280',1)],rows:[H(1.4,10.1,['VCC|VCC|3.3 V, no regulator','GND','SCL','SDA','CSB|CSB|high = I2C','SDO|SDO|addr: open 0x76, VCC 0x77'],'u')]},
 {v2:1,type:'sgp30',name:'SGP30 TVOC / eCO2',cat:'Environment',pre:'sgp',kw:'gas voc co2 i2c sensirion',variants:{
  '4-pin module (VIN GND SCL SDA)':{w:15,h:12.5,color:PUR,art:[Rr(6.3,1.2,2.4,2.4,SIL,.2,EDG,.12),Cc(7.5,2.4,.55,'#f4f4f4'),...chip(1.3,1.3,2.9,1.6),smd(10.4,1.6),Tt(7.5,5.6,'SGP30',1.2)],rows:[H(3.69,11.1,I2C4,'u')]},
  'Adafruit 5-pin (VIN 1V8 GND SCL SDA)':{w:25.5,h:17.7,color:'#1a1f2b',holes:[[2.5,2.5,2.5],[23,2.5,2.5],[2.5,15.2,2.5],[23,15.2,2.5]],art:[Rr(.3,6.6,3.4,4.6,'#f2f2f2',.3),Rr(21.8,6.6,3.4,4.6,'#f2f2f2',.3),Rr(11.55,2,2.4,2.4,SIL,.2,EDG,.12),Cc(12.75,3.2,.55,'#f4f4f4'),Tt(12.75,7.8,'SGP30',1.4)],rows:[H(7.67,16.3,['VIN|VIN|3–5 V','1V8|1V8|1.8 V out','GND','SCL','SDA'],'u')]}}},
 {v2:1,type:'pms7003',name:'PMS7003 particulate sensor',cat:'Environment',pre:'pms',kw:'plantower pm2.5 dust uart pmsa003',w:48,h:37,color:'#c4c7cc',ink:'#26282b',rx:1.5,variants:{
  '10-pin connector (datasheet)':{art:[Rr(1.2,1.2,45.6,34.6,'none',1,'#e7e9ec',.3),Rr(4,4,30,21,'#f4f4f2',.8,'#d0d0d0',.2),Tt(19,10.5,'PLANTOWER',2.2,'#1d5aa6','middle',700),Tt(19,16.2,'PMS7003',3.2,'#222','middle',700),Tt(19,21,'PM1.0 · PM2.5 · PM10',1.4,'#555','middle',500),
     Rr(37.4,28.8,8.6,5.4,'#2a2a2a',.6),Tt(46.4,24.4,'1·2 VCC 5V · 3·4 GND',1.15,'#26282b','end',600),Tt(46.4,26.4,'5 RST · 7 RX · 9 TX · 10 SET',1.15,'#26282b','end',600),Tt(45.6,35.9,'1',1,'#26282b','middle',700)],
   rows:[H(44.3,32.9,['VCC.1|VCC|pin 1 · 5 V for the fan','GND.1|GND|pin 3','RESET|RST|pin 5 · active low, 3.3 V','RX|RX|pin 7 · UART in, 3.3 V — to MCU TX','TX|TX|pin 9 · UART out, 3.3 V — to MCU RX'],'none',{p:-1.27}),H(44.3,31.63,['VCC.2|VCC|pin 2 · 5 V','GND.2|GND|pin 4','NC6|NC|pin 6 · leave open','NC8|NC|pin 8 · leave open','SET|SET|pin 10 · high/float = run, low = sleep'],'none',{p:-1.27})]},
  '4-pin adapter (VCC GND RX TX)':{art:[Rr(4,4,30,21,'#f4f4f2',.8,'#d0d0d0',.2),Tt(19,10.5,'PLANTOWER',2.2,'#1d5aa6','middle',700),Tt(19,16.2,'PMS7003',3.2,'#222','middle',700),Rr(33,26.5,13.5,9.5,'#1f6f3a',.6,'#0f3d1f',.2)],
   rows:[H(35.95,34.4,['VCC|VCC|5 V','GND','RX|RX|to MCU TX','TX|TX|to MCU RX'],'u',{})]}}},
 {v2:1,type:'sht31',name:'SHT31 temp / humidity',cat:'Environment',pre:'sht',kw:'gy-sht31-d',color:PUR,w:17,h:13,holes:[[2.4,2.4,2.4],[14.6,2.4,2.4]],
  art:[Rr(7.25,1.4,2.5,2.5,SIL,.2,EDG,.12),Tt(8.5,6.3,'SHT31',1.2)],rows:[H(2.15,11.6,['VIN|VIN|2.4–5.5 V','GND','SCL','SDA','AD|ADR|addr: low 0x44, high 0x45','AL|ALR|alert'],'u')]},
 {v2:1,type:'mq135',name:'MQ-135 gas module',cat:'Environment',pre:'mq',kw:'air quality gas mq2 mq7 fc-22',color:BLU,w:32,h:22,
  art:[Cc(12,11,9.7,'#c2772c','#8a4f17',.3),Cc(12,11,8.1,SIL,EDG,.3),Pp('M6 7h12M5 9h14M4.5 11h15M5 13h14M6 15h12M8 4.5v13M10 4v14M12 3.8v14.4M14 4v14M16 4.5v13','none','#9a9ea6',.25),Cc(12,11,2.6,'#b5b9bf',EDG,.2),
   Rr(21.6,1.4,4.8,4.8,'#2d6ad1',.4,'#1a3a85',.2),Cc(24,3.8,1.4,'#d4b15a'),Pp('M23 3.8h2','none','#7a5a1a',.35),...chip(21.8,8.6,4.2,4.8,'393'),led(21.8,17.6,'#e33'),led(24.4,17.6,'#3ddc84')],
  rows:[V(30.6,7.19,['VCC|VCC|5 V (heater ~150 mA)','GND','DO|DO|threshold out (pot)','AO|AO|analog out'],'l')]},
 {v2:1,type:'soil-cap',name:'Capacitive soil moisture v1.2',cat:'Environment',pre:'soil',kw:'capacitive moisture',w:23,h:98,color:'#151515',nopcb:1,
  art:[Pp('M0 0H23V92L19.5 98H3.5L0 92Z','#151515','#3a3a3a',.25),Rr(6.8,.8,9.4,3.4,'#efeee6',.4,'#bbb',.15),...chip(5,10.6,5,4,'555'),...chip(13.5,10.8,3,2.2),smd(13.6,14.2),Pp('M1.5 30H21.5','none','#e8e8e8',.35),Tt(11.5,29,'max insertion',1,'#e8e8e8','middle',500),
   Rr(4,34,15,50,'none',2,'#3a3020',.6),Tt(11.5,60,'Capacitive Soil Moisture Sensor v1.2',1.7,'#d8d8d8','middle',500,-90)],
  rows:[H(9.5,2.6,['GND','VCC|VCC|3.3–5.5 V','AOUT|AOUT|analog: drier = higher'],'d',{p:2})]},
 {v2:1,type:'ds18b20',name:'DS18B20 (TO-92)',cat:'Environment',pre:'ds',kw:'onewire temperature 1-wire',w:7.62,h:9,nopcb:1,color:'#ffffff',
  art:[Pp('M1.2 6.2V2.6A2.6 2.6 0 0 1 6.4 2.6V6.2Z','#1d1d1d','#000',.1),Pp('M2.1 6.2L1.27 8.2M3.81 6.2V8.2M5.5 6.2L6.35 8.2','none','#b0b3b8',.42),Tt(3.81,4.4,'18B20',.75,'#c8c8c8','middle',500)],
  rows:[H(1.27,8.4,['GND|GND|flat face toward you: left','DQ|DQ|1-Wire data · 4.7 kΩ pull-up','VDD|VDD|3–5.5 V'],'d',{out:1})]},
 {v2:1,type:'oled-i2c',name:'OLED 0.96" I2C (SSD1306)',cat:'Modules',pre:'oled',kw:'ssd1306 display screen 128x64',w:27.3,h:27.8,color:'#1c3d7a',holes:[[2,2,2],[25.3,2,2],[2,25.8,2],[25.3,25.8,2]],
  art:[Rr(.3,5.4,26.7,19.1,'#0b0d10',.4,'#000',.2),Rr(2.8,8.2,21.74,10.86,'#05070a'),Pp('M2.8 10.9H24.54','none','#1c1c10',.15),Tt(13.65,10.1,'0.96" OLED',1.1,'#d9c43a','middle',600),Tt(13.65,14.8,'128 × 64',1.6,'#3b8fe0','middle',600),Rr(9.2,24.5,8.9,2.6,'#c58b2b',.3)],
  variants:{'GND VCC SCL SDA (most common)':{rows:[H(9.84,1.5,['GND','VCC|VCC|3.3–5 V','SCL','SDA'],'d')]},'VCC GND SCL SDA':{rows:[H(9.84,1.5,['VCC|VCC|3.3–5 V','GND','SCL','SDA'],'d')]}}},
 {v2:1,type:'ads1115',name:'ADS1115 16-bit ADC',cat:'Modules',pre:'adc',kw:'adc analog i2c',color:PUR,w:28,h:17.5,holes:[[2.5,2.5,3],[25.5,2.5,3]],
  art:[...chip(12.5,3,3,3,'1115'),Tt(14,8.6,'ADS1115',1.3)],rows:[H(2.57,16.1,['VDD|VDD|2–5.5 V','GND','SCL','SDA','ADDR|ADDR|GND 0x48 · VDD 0x49 · SDA 0x4A · SCL 0x4B','ALRT|ALRT|alert / ready','A0','A1','A2','A3'],'u')]},
 {v2:1,type:'ina219',name:'INA219 current sensor',cat:'Modules',pre:'ina',kw:'current power i2c shunt',color:PUR,w:25.5,h:22.3,holes:[[2.4,2.4,3],[23.1,2.4,3]],
  art:[...term(6.5,0.6,2,0),Tt(9.21,9.6,'VIN+',1.1),Tt(14.29,9.6,'VIN−',1.1),Rr(5.8,11,7.2,3.4,'#222',.2),Tt(9.4,13.2,'R100',1.1,'#c9ccd1','middle',500),...chip(15.6,10.6,4,4.4,'219')],
  rows:[H(9.21,4.4,['VIN+.t|VIN+|shunt high side (terminal)','VIN-.t|VIN-|shunt load side (terminal)'],'none',{p:5.08,pad:'s'}),H(6.4,20.9,['VCC|VCC|3–5.5 V','GND','SCL','SDA','VIN-|VIN-|shunt load side','VIN+|VIN+|shunt high side'],'u')]},
 {v2:1,type:'hc05',name:'HC-05 Bluetooth',cat:'Modules',pre:'bt',kw:'bluetooth serial',color:BLU,w:37.3,h:15.5,
  art:[Rr(.8,1.2,27,13.1,'#1e7a3c',.5,'#0f3d1f',.2),meander(1.4,2.2,6,11,4),...chip(10,3.2,6.5,6.5,'BC417'),...chip(18.5,3.6,4.6,5.2,'FLASH'),Tt(14,12.6,'HC-05',1.3),led(29.2,1.8,'#e33')],
  rows:[V(35.9,1.4,['EN|EN|AT-mode key','VCC|VCC|3.6–6 V','GND','RXD|RXD|3.3 V logic — divider from 5 V TX','TXD|TXD|to MCU RX','STATE|STATE|high when paired'],'l')]},
 {v2:1,type:'neo6m',name:'NEO-6M GPS (GY-GPS6MV2)',cat:'Modules',pre:'gps',kw:'gps uart ublox',color:BLU,w:25,h:35,holes:[[2.3,2.3,3],[22.7,2.3,3],[2.3,26.5,3],[22.7,26.5,3]],
  art:[Rr(4.4,4.6,16.2,12.2,'#e9e9e6',.6,'#b8b8b8',.2),Tt(12.5,10.2,'u-blox',1.5,'#333'),Tt(12.5,12.6,'NEO-6M',1.6,'#333'),Cc(21,19.4,1,'#d4b15a','#8a6d1a',.15),Cc(9.5,22.5,4.2,SIL,EDG,.25),Tt(9.5,22.9,'ML1220',1,'#55585e','middle',500),led(16,22,'#e33'),Tt(16.5,26.4,'GY-GPS6MV2',1.1)],
  rows:[H(8.69,33.6,['VCC|VCC|3.3–5 V','RX|RX|to MCU TX','TX|TX|NMEA out 9600 baud — to MCU RX','GND'],'u')]},
 {v2:1,type:'nrf24',name:'nRF24L01 radio',cat:'Modules',pre:'rf',kw:'2.4ghz radio spi',color:'#1f6f3a',w:15,h:29,
  art:[meander(1.6,1.2,11.8,7.6,6),...chip(5.3,10,4.4,4.4,'24L01'),Rr(4.8,15.4,5.4,2,SIL,.6,EDG,.12),Tt(7.5,19.2,'nRF24L01+',.9)],
  rows:[H(3.69,24.86,['GND|GND|pin 1','CE|CE|chip enable','SCK','MISO'],'u',{p1:1}),H(3.69,27.4,['VCC|VCC|1.9–3.6 V only','CSN|CSN|SPI chip select','MOSI','IRQ|IRQ|interrupt, active low'],'d',{out:1})]},
 {v2:1,type:'rc522',name:'RC522 RFID',cat:'Modules',pre:'rfid',kw:'rfid nfc spi mfrc522',color:BLU,w:40,h:60,holes:[[3.4,3.4,3],[36.6,3.4,3],[3.4,46,3],[36.6,46,3]],
  art:[Rr(5.5,5.5,29,30,'none',4,'#d4b15a',.5),Rr(7.3,7.3,25.4,26.4,'none',3.4,'#d4b15a',.5),Rr(9.1,9.1,21.8,22.8,'none',2.8,'#d4b15a',.5),...chip(17,38.5,6,6,'RC522'),Rr(25.5,39.5,5,2.2,SIL,.6,EDG,.12),Tt(20,51,'RFID-RC522',1.7)],
  rows:[H(11.11,58.5,['SDA|SDA|SPI SS (not I2C)','SCK','MOSI','MISO','IRQ','GND','RST|RST|reset, active low','3.3V|3.3V|3.3 V only'],'u')]},
 {v2:1,type:'sd-spi',name:'MicroSD card module (SPI)',cat:'Modules',pre:'sd',kw:'catalex sd card spi storage',color:BLU,w:42,h:24,
  art:[Rr(24,4.6,15.6,14.8,SIL,.6,EDG,.25),Rr(27,6.4,11,11.2,'#3a3d42',.4),Tt(32.5,12.6,'microSD',1.2,'#d8d8d8','middle',500),...chip(9.5,2.6,6.5,3.5,'1117'),...chip(10.2,12.6,5,4.6,'125')],
  rows:[V(1.4,5.65,['GND','VCC|VCC|4.5–5.5 V (onboard 3.3 V LDO)','MISO','MOSI','SCK','CS'],'r')]},
 {v2:1,type:'max7219',name:'MAX7219 8×8 LED matrix',cat:'Modules',pre:'mx',kw:'fc-16 dot matrix display',color:'#1f6f3a',w:38,h:32,
  art:[Rr(3,0,32,32,'#141414',.3),...Array.from({length:64},(_,i)=>Cc(5+(i%8)*4,2+Math.floor(i/8)*4,1.35,'#4a1515'))],
  rows:[V(1.4,10.92,['VCC|VCC|5 V','GND','DIN|DIN|data in','CS|CS|load','CLK'],'r'),V(36.6,10.92,['VCC.o|VCC','GND.o|GND','DOUT|DOUT|to next module DIN','CS.o|CS','CLK.o|CLK'],'l')]},
 {v2:1,type:'relay1',name:'Relay module 1-channel 5 V',cat:'Modules',pre:'k',kw:'relay srd-05vdc',color:BLU,w:50,h:26,holes:[[3.2,3.2,3],[3.2,22.8,3]],
  art:[Rr(17,3.4,19,15.6,'#2b59c3',.6,'#1a3a85',.25),Tt(26.5,10.6,'SRD-05VDC-SL-C',1.1),Tt(26.5,13.2,'10A 250VAC',1),...term(40.6,3,3,1),Tt(39.6,6.3,'NO',1.2,'#fff','end'),Tt(39.6,11.4,'COM',1.2,'#fff','end'),Tt(39.6,16.5,'NC',1.2,'#fff','end'),...chip(7.5,19.4,4.6,3.4,'817'),led(8,4.4,'#e33'),led(12.6,21.2,'#3ddc84')],
  variants:{'DC+ DC- IN':{rows:[V(1.4,10.46,['DC+|DC+|5 V coil supply','DC-|DC-|ground','IN|IN|control input'],'r'),V(44.8,5.5,['NO|NO|normally open','COM|COM|common','NC|NC|normally closed'],'none',{p:5.08,pad:'s'})]},
   'VCC GND IN':{rows:[V(1.4,10.46,['VCC|VCC|5 V','GND','IN|IN|control input'],'r'),V(44.8,5.5,['NO|NO|normally open','COM|COM|common','NC|NC|normally closed'],'none',{p:5.08,pad:'s'})]}}},
 {v2:1,type:'l298n',name:'L298N motor driver',cat:'Modules',pre:'drv',kw:'h-bridge motor dc stepper',color:RED,w:43,h:43,holes:[[3,3,3],[40,3,3]],
  art:[Rr(9,.8,25,14.5,'#1d1d1d',.6),Pp('M11 1.5V14.6M13.5 1.5V14.6M16 1.5V14.6M18.5 1.5V14.6M21 1.5V14.6M23.5 1.5V14.6M26 1.5V14.6M28.5 1.5V14.6M31 1.5V14.6','none','#3a3a3a',.5),Tt(21.5,9,'L298N',1.8,'#d8d8d8'),
   ...term(.6,15.3,2,1),...term(34.8,15.3,2,1),Tt(9.4,19.4,'OUT1',1.1,'#fff','start'),Tt(9.4,24.5,'OUT2',1.1,'#fff','start'),Tt(33.6,19.4,'OUT3',1.1,'#fff','end'),Tt(33.6,24.5,'OUT4',1.1,'#fff','end'),
   ...cap(16,23,3),...cap(27,23,3),...chip(19.4,27.4,4.6,4.2,'78M05'),...term(1.5,34.6,3,0),Tt(4.2,33.6,'12V',1.1),Tt(9.28,33.6,'GND',1.1),Tt(14.36,33.6,'5V',1.1)],
  rows:[V(4.35,18.2,['OUT1|OUT1|motor A','OUT2|OUT2|motor A'],'none',{p:5.08,pad:'s'}),V(38.65,18.2,['OUT3|OUT3|motor B','OUT4|OUT4|motor B'],'none',{p:5.08,pad:'s'}),
        H(4.2,38.4,['12V|+12V|motor supply 5–35 V','GND','5V|+5V|5 V out (regulator jumper on) or logic in'],'none',{p:5.08,pad:'s'}),H(21.5,40.6,['ENA|ENA|motor A enable / PWM','IN1','IN2','IN3','IN4','ENB|ENB|motor B enable / PWM'],'u')]},
 {v2:1,type:'level-shifter',name:'Logic level shifter 4-ch (BSS138)',cat:'Modules',pre:'ls',kw:'level converter 3.3 5v bss138',color:RED,w:16.5,h:13,
  art:[],rows:[H(1.9,1.4,['HV1','HV2','HV|HV|high-side supply (5 V)','GND.h|GND','HV3','HV4'],'d'),H(1.9,11.6,['LV1','LV2','LV|LV|low-side supply (3.3 V)','GND.l|GND','LV3','LV4'],'u')]},
 {v2:1,type:'tp4056',name:'TP4056 Li-ion charger (USB-C, protected)',cat:'Modules',pre:'chg',kw:'charger lipo 18650 battery',color:BLU,w:28,h:17,
  art:[Rr(-1.2,4.03,7.35,8.94,SIL,1.4,EDG,.2),Rr(-1,5.4,1.1,6.2,'#55585e',.4),...chip(9.2,3.2,5,4,'4056'),...chip(15.6,3.4,3.6,3,'8205'),...chip(16,9.8,2.8,2.2,'DW01'),led(9.6,12.6,'#e33'),led(12.2,12.6,'#3b82f6')],
  rows:[V(2.2,1.6,['IN+|IN+|5 V in (same as USB)'],'r',{pad:'sq'}),V(2.2,15.4,['IN-|IN-|input ground'],'r',{pad:'sq'}),V(25.8,1.6,['OUT+|OUT+|protected output +'],'l',{pad:'sq'}),V(25.8,6.2,['B+|B+|battery +','B-|B-|battery −'],'l',{pad:'sq',p:4.6}),V(25.8,15.4,['OUT-|OUT-|protected output −'],'l',{pad:'sq'})]},
 {v2:1,type:'lm2596',name:'LM2596 buck converter',cat:'Modules',pre:'buck',kw:'step down regulator dc-dc',color:BLU,w:43,h:21,
  art:[...chip(5.4,5.6,7.6,9,'LM2596'),Rr(14.2,4.4,12,12,'#3a3a3a',1.2,'#222',.2),Tt(20.2,11,'330',1.6,'#c9ccd1'),...cap(31.2,6.4,3.1),...cap(31.2,14.6,3.1),Rr(35.6,8.3,4.4,4.4,'#2d6ad1',.4,'#1a3a85',.2),Cc(37.8,10.5,1.2,'#d4b15a')],
  rows:[V(2,2,['IN+|IN+|4.5–40 V'],'r',{pad:'sq'}),V(2,19,['IN-|IN-'],'r',{pad:'sq'}),V(41,2,['OUT+|OUT+|1.25–37 V (trim pot)'],'l',{pad:'sq'}),V(41,19,['OUT-|OUT-'],'l',{pad:'sq'})]}
];
function regMod(m){REG[m.type]={type:m.type,name:m.name,cat:cat(m.cat||'My modules'),pre:m.pre||'m',kind:'s',mod:1,md:m,def:m.variants?{variant:Object.keys(m.variants)[0]}:{},props:[...(m.variants?[['variant','Pinout','sel',Object.keys(m.variants)]]:[]),['pcb','Board colour','color']],draw:a=>{const mm=a.pcb?{...m,_pcb:a.pcb,color:a.pcb}:m;return m.v2?modDraw2(mm,a.variant,a._rot||0):modDraw(mm,a.variant,a._rot||0)},lbl:true,board:m.board?1:0,kw:(m.kw||'')+' module breakout',custom:!!m.custom}}
MODS.forEach(regMod);
let LIB={};try{LIB=JSON.parse(localStorage.getItem('circuit-bench-mods')||'{}')||{}}catch(e){}
for(const m of Object.values(LIB))if(m&&m.type)regMod({...m,custom:1});
const ORDER=['My modules','Boards','Arduino basics','Environment','Sensors','Displays','Modules','Actuators & modules','Passives','Semiconductors','Power & sources','Switches & electromech','Logic & ICs'];
const sortCats=()=>CATS.sort((a,b)=>(ORDER.indexOf(a)+99)%99-(ORDER.indexOf(b)+99)%99||0);

