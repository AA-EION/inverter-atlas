'use strict'
// Normal local touchscreen regression. No device I/O or page injection.
const fs=require('node:fs'),assert=require('node:assert/strict')
const Cpu=require('../../src/hesp/cpu'),Screen=require('../../src/hesp/screen'),{Inverter}=require('../../src/hesp/inverter')
const {Bench,crc}=require('../../src/hesp/bus'),{defaults}=require('../../src/hesp/inputs')
const {files}=require('../../src/hesp/release')
const screen=new Screen(files)
let bus,c,storage,accepted,checked,saved
function boot(){
 bus=new Bench(Cpu,files['T5L51.bin'],files['22_Config.bin'],defaults(),undefined,storage)
 storage=bus.panelStorage;c=bus.cpu
 bus.attach(new Inverter())
 checked=0;saved=0;accepted=false
 bus.onAccess=(stage,steps)=>{
  assert.ok(steps>0)
  if(stage==='change')saved++
  else checked++
 }
 bus.trace=(f,r)=>{
  if((f[2]<<8|f[3])===0x211){
   assert.equal(f[1],3);assert.ok(f[0]&&r)
   assert.equal(crc(r),0)
   accepted=!!(r[3]||r[4])
  }
 }
 bus.run(435e6)
 assert.equal(c.page,63)
 assert.equal(bus.panelStatus,0)
}
function tap(x,y,p){
 const t=screen.hit(c.page,x,y)
 assert.equal(t?.kind,0xfd05)
 c.v[t.addr]=t.val
 bus.run(94e6)
 assert.equal(c.page,p)
}
function enter(x,y,value){
 const t=screen.hit(c.page,x,y)
 assert.equal(t?.kind,0xfe00)
 screen.beginEntry(c,t)
 assert.ok(screen.entry.secret)
 for(const digit of String(value)){
  const target=screen.touches[screen.entry.layout].find(t=>(t.kind&255)===digit.charCodeAt(0))
  screen.entryTap(c,(target.x+target.right)/2,(target.y+target.bottom)/2)
  bus.run(1e6)
 }
 screen.entryTap(c,699,374)
 assert.equal(screen.entry,null)
 bus.run(16e6)
}
function confirm(value,page){
 const n=checked
 enter(400,211,value)
 tap(482,287,page)
 assert.equal(checked,n+1)
 assert.equal(accepted,page!==41)
 assert.equal(bus.bad,0)
}
boot()
tap(640,440,7);tap(163,144,27);tap(490,78,41)
confirm(2718,50)
console.log('Password setting opened after original controller verification and display readback.')
const replacement=2468
enter(500,242,replacement);enter(500,323,replacement)
tap(711,27,50)
assert.equal(saved,1)
console.log('Original keypad, both change fields and controller write queue passed.')
boot()
tap(640,440,7);tap(505,314,41)
confirm(2718,41)
confirm(replacement,111)
console.log('A display restart retained the change. The prior value stayed at the prompt. The new value opened Advanced setup.')
storage=undefined
boot()
tap(640,440,7);tap(280,306,41)
confirm(2718,23)
console.log('A fresh bench accepts the requested initial value for On grid setup.')
