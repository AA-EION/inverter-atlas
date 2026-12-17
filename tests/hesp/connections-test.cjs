'use strict'
const fs=require('node:fs'),assert=require('node:assert/strict')
const {Inverter,batteryWords,scheduleWords}=require('../../src/hesp/inverter')
const {defaults,groups,extras}=require('../../src/hesp/inputs')
const {Bench,frame}=require('../../src/hesp/bus'),{connectionRows,settingCoverage}=require('../../src/hesp/connections')
const Screen=require('../../src/hesp/screen'),Cpu=require('../../src/hesp/cpu'),ctrl=require('../../src/hesp/controller')
const {files}=require('../../src/hesp/release')
const m=new Inverter('dark'),panel=new Screen(files),b=new Bench(Cpu,files['T5L51.bin'],files['22_Config.bin'],defaults())
const c=b.cpu,pages=new Set(),locations=new Map(),buttons=panel.touches.flat(),widgets=panel.widgets.flat()
assert.equal(buttons.length,953);assert.equal(widgets.length,3783)
assert.ok(widgets.every(r=>[0,1,2,3,6,16,17].includes(r[1])))
const numeric=buttons.filter(t=>t.kind===0xfe00)
assert.equal(numeric.length,201)
for(const t of numeric){
 const {lo,hi,wide}=Screen.numeric(t)
 assert.ok(hi>lo&&hi<=(wide?0xffffffff:65535))
}
b.attach(m)
c.onPage=p=>pages.add(p)
b.trace=(f,r)=>{
 if(!r||![3,4].includes(f[1]))return
 for(let i=0;i<f[4]*256+f[5];i++){
  const a=f[2]*256+f[3]+i
  if(!locations.has(a))locations.set(a,new Set())
  locations.get(a).add(c.page)
 }
}
function tap(x,y,page,cycles=100){
 const t=panel.hit(c.page,x,y)
 assert.equal(t?.kind,0xfd05,'No action at '+[x,y]+' page '+c.page)
 c.v[t.addr]=t.val;b.run(cycles*1e6)
 if(page!==undefined)assert.equal(c.page,page,'After touch at '+[x,y])
}
function input(addr,value){
 const t=panel.touches[c.page].find(t=>t.addr===addr&&t.kind===0xfe00)
 assert.ok(t,'Missing numeric field '+addr.toString(16)+' on '+c.page)
 const {lo,hi,scale}=Screen.numeric(t),raw=Math.round(value*scale)
 assert.ok(raw>=lo&&raw<=hi)
 c.v[addr]=raw
}
function settings(x,y,p){tap(x,y,41);tap(320,280,p)}
function back(){tap(568,24,7)}
function save(extra=170){tap(710,25,c.page,extra)}
function applied(a,value){
 assert.equal(b.written.get(a)?.value,value,'Missing display write '+a.toString(16))
 assert.equal(b.reg[a],value,'Overwritten after poll '+a.toString(16))
}
b.run(450e6);assert.equal(c.page,63)
tap(640,440,7);settings(639,151,17)
tap(479,210,18);tap(410,402,18);tap(410,112,18);tap(25,370,17)
tap(82,435);save();applied(0xe215,2)
assert.equal(m.input.batteryPort,2)
tap(286,77,19)
input(0xa0f1,42);input(0xa0f3,21);input(0xa0f5,80);save()
applied(0xe20a,420);applied(0xe205,210);applied(0xe01d,80)
tap(763,247,81);input(0xa0f5,24);input(0xa0f7,15);input(0xa0fa,31);save(240)
applied(0xe01e,24);applied(0xe00f,15);applied(0xe021,310)
assert.ok(m.flow.discharge>0&&m.flow.discharge<1700)
tap(25,245,19)
assert.deepEqual([c.v[0xa0f1],c.v[0xa0f3],c.v[0xa0f5]],[420,210,80])
tap(763,247,81)
assert.deepEqual([c.v[0xa0f5],c.v[0xa0f7],c.v[0xa0fa]],[24,15,310])
console.log('Battery pages 17, 19, 81 saved and reloaded interface, current limits, charge stop, warning and outage cutoff.')
back();tap(163,144,27)
tap(181,150,40);tap(404,414,40);tap(401,126,40);tap(25,370,27)
const slider=panel.hit(27,511,325)
assert.equal(Screen.slider(slider,514,0x6401),0x3701)
tap(288,78,25)
input(0xb945,2027);input(0xb949,45);input(0xb94e,5);save()
assert.deepEqual(m.clockWords(),[0x1b01,0x010c,0x2d00]);assert.equal(m.weekday,5)
tap(98,73,27);tap(288,78,25)
assert.equal(c.v[0xb945],2027);assert.equal(c.v[0xb949],45)
back();settings(370,150,97);tap(294,73,16)
tap(32,124);tap(32,304);tap(702,170)
for(const [i,v] of [[0,11],[1,15],[2,13],[3,30],[12,18],[14,20],[24,83],[27,52],[39,2222],[36,3333]])input(0xa0f0+i,v)
save(400)
for(const [a,v] of [[0xe02c,1],[0xe033,1],[0xe026,0xb0f],[0xe027,0xd1e],[0xe02d,0x1200],[0xe02e,0x1400],[0xe03b,83],[0xe03e,52],[0xe04a,2222],[0xe047,3333],[0xe04d,1]])applied(a,v)
tap(760,336,101);tap(77,341);save();applied(0xe225,16)
assert.equal(m.flow.window.charge?.index,1)
assert.equal(m.flow.discharge,0)
console.log('Clock and peak shaving pages 25, 16 and 101 sent packed dates, times, source, weekday, SOC and power words.')
back();settings(280,306,23);tap(171,160,54);tap(25,370,53);back()
// The firmware returns from the list to the single-tab Basic variant.
// Reopen the category before visiting the remaining tabs.
settings(280,306,23);tap(290,75,30);tap(490,75,36);tap(690,75,37);back()
settings(502,308,111);tap(290,75,47);tap(490,75,48);back()
tap(100,442,63)
for(const [x,y] of [[139,101],[143,245],[665,111],[665,243]]){
 tap(x,y)
 if(x===665)tap(716,44)
 const back=panel.touches[c.page].find(t=>t.addr===0xb83f||t.addr===0xb828&&t.val===1)
 tap(back.x+5,back.y+5,63)
}
tap(390,440,14);tap(694,85,11,260);tap(292,81,10);tap(490,82,9)
assert.equal(b.bad,0)
const names={...scheduleWords}
for(const [a,[,label]] of Object.entries(batteryWords))names[a]=label
for(const [label,a] of [...Object.values(groups),...Object.values(extras)].flat())names[a]=label
const rows=connectionRows(b,ctrl.supported,names)
const coverage=settingCoverage(rows)
assert.deepEqual(['checked','modeled','partial','disconnected'].map(k=>coverage[k].length),[76,31,4,41])
console.log('76 controller checks. 31 modeled, 4 partial, 41 without a modeled response.')
console.log('Partial:',coverage.partial.map(r=>r.id).join(' '))
console.log('No modeled effect:',coverage.disconnected.map(r=>r.id).join(' '))
assert.equal(rows.find(r=>r.id==='E20A').source,'Model')
assert.equal(rows.find(r=>r.id==='E041').source,'Readback only')
assert.ok(rows.some(r=>r.source==='No source'))
const report=['Address,Label,Current source,Last reply,Last write,Controller check,Pages during polling']
for(const r of rows)report.push([r.id,r.label,r.source,r.value,r.write,r.handler?'available':'',[...locations.get(parseInt(r.id,16))||[]].join(' ')].join(','))
fs.writeFileSync(process.env.ATLAS_REPORTS+'/Connections.csv',report.join('\n')+'\n')
const guideReport=process.env.ATLAS_REPORTS+'/Screen-discoveries.csv'
const guided=new Set(fs.existsSync(guideReport)?fs.readFileSync(guideReport,'utf8').trim().split('\n').slice(1).flatMap(line=>line.split(',')[2].split(' > ').map(Number)):[])
const records=new Set(fs.readFileSync(process.env.ATLAS_REPORTS+'/Display-records.csv','utf8').trim().split('\n').slice(1).map(line=>+line.split(',')[1]))
const inventory=['Page,Display records,Buttons,Number fields,Sliders,Keyboard keys,Visited,Observed in screen guide']
for(const [i,t] of panel.touches.entries()){
 const n=panel.widgets[i].length
 if(!n&&!t.length)continue
 const counts=[0xfd05,0xfe00,0xfd03].map(k=>t.filter(b=>b.kind===k).length)
 inventory.push([i,n,...counts,t.length-counts.reduce((a,b)=>a+b,0),pages.has(i)?'yes':guided.has(i)?'guide only':records.has(i)?'record test':i===255?'embedded pattern':'unverified',guided.has(i)?'yes':''].join(','))
}
fs.writeFileSync(process.env.ATLAS_REPORTS+'/Screen-connections.csv',inventory.join('\n')+'\n')
console.log('Indexed',buttons.length,'touches and',widgets.length,'display records on',inventory.length-1,'pages. Visited',pages.size,'pages:',[...pages].join(' '))
console.log('Observed',rows.filter(r=>r.seen).length,'addresses. Sources across activity and controller checks:',JSON.stringify(rows.reduce((s,r)=>{s[r.source]=(s[r.source]||0)+1;return s},{})))
