'use strict'
const fs=require('node:fs'),assert=require('node:assert/strict')
const {Inverter}=require('../../src/hesp/inverter'),{Bench}=require('../../src/hesp/bus'),{defaults}=require('../../src/hesp/inputs')
const Cpu=require('../../src/hesp/cpu'),Screen=require('../../src/hesp/screen'),guide=require('../../src/hesp/discoveries')
const {files}=require('../../src/hesp/release')
const panel=new Screen(files),b=new Bench(Cpu,files['T5L51.bin'],files['22_Config.bin'],defaults()),c=b.cpu
b.attach(new Inverter())
const trail=[],report=['Page,Name,Observed route from Home,Return page']
c.onPage=p=>trail.push(p)
function send(t){
 assert.equal(t?.kind,0xfd05)
 c.v[t.addr]=t.val
 b.run(88e6)
}
function back(){
 const t=panel.touches[c.page].find(t=>t.addr===0xb83f&&t.val===1)
 send(t)
 if(c.page===7)send(panel.hit(7,100,440))
 assert.equal(c.page,63)
}
assert.equal(panel.touches[255].length,8)
assert.equal(panel.touches[255].filter(t=>t.addr===0xa228).length,5)
assert.equal(panel.resource(0,255),undefined)
assert.equal(panel.touches[38].length,1)
assert.equal(panel.touches[39].length,1)
assert.ok(panel.widgets[39].some(w=>w.readUInt16BE(16)===1210))
assert.ok(panel.resource(1,1702))
assert.equal(b.holdAutoTest(),false)
b.run(435e6)
assert.equal(c.page,63)
c.drive(0xa4,1);assert.equal(b.holdAutoTest(),false);c.drive(0xa4,-1)
let writes=0
b.onCommand=()=>writes++
for(const route of guide.routes){
 const [id,title,,path]=route,previous=trail.length
 assert.equal(guide.action(panel,41,route),null)
 for(const [from] of path){
  // In local test fixtures the supplied display offers its own Skip button.
  // The app guide stops and never handles any authentication prompt.
  if(c.page===41)send(panel.hit(41,320,282))
  assert.equal(c.page,from)
  if(id===38){
   assert.ok(b.holdAutoTest())
   assert.equal(b.pressPanel(0),false)
   assert.equal(b.holdAutoTest(),false)
   assert.equal(c.pinLevel(0xa5),0);assert.equal(c.pinLevel(0xb0),0)
   b.run(110e6)
   assert.equal(c.pinLevel(0xa5),1);assert.equal(c.pinLevel(0xb0),1)
   assert.equal(c.v[0xb9d6],1702)
   assert.equal(writes,0)
  }else send(guide.action(panel,c.page,route))
 }
 assert.equal(c.page,id);assert.equal(trail.at(-1),id)
 const observed=[63,...trail.slice(previous)]
 console.log(title+' · display commands '+observed.join(' → '))
 assert.equal(b.holdAutoTest(),false)
 if(id===38){
  send(guide.action(panel,c.page,route));assert.equal(c.page,63)
 }else back()
 report.push([id,title,observed.join(' > '),c.page].join(','))
}
assert.equal(b.bad,0)
assert.equal(new Set(guide.routes.map(r=>r[0])).size,9)
assert.equal(writes,0)
fs.writeFileSync(process.env.ATLAS_REPORTS+'/Screen-discoveries.csv',report.join('\n')+'\n')
console.log('All nine routes and returns passed without a setting write. No equipment self-test result was simulated.')
