'use strict'
const fs=require('node:fs'),assert=require('node:assert/strict')
const {Bench,crc}=require('../../src/hesp/bus'),{Inverter}=require('../../src/hesp/inverter'),{defaults}=require('../../src/hesp/inputs')
const Cpu=require('../../src/hesp/cpu'),Screen=require('../../src/hesp/screen'),History=require('../../src/hesp/history'),ctrl=require('../../src/hesp/controller')
const {files}=require('../../src/hesp/release')
const code=files['T5L51.bin'],cfg=files['22_Config.bin']
const m=new Inverter(),b=new Bench(Cpu,code,cfg,defaults()),c=b.cpu,requests=new Set()
let panel=new Screen(files)
b.attach(m)
b.trace=(f,r)=>{assert.equal(crc(f),0);if(r)assert.equal(crc(r),0);requests.add((f[2]<<8)+f[3])}
function until(fn,limit=420){
 for(let i=0;i<limit&&!fn();i++)b.run(1000000)
 assert.ok(fn(),'Timeout p'+c.page+' pc='+c.pc.toString(16))
}
function tap(x,y){
 const t=panel.hit(c.page,x,y)
 assert.ok(t,'No touch on '+c.page);assert.equal(t.kind,0xfd05)
 c.v[t.addr]=t.val
 b.run(15e6)
}
function str(a,n){
 return Array.from(c.v.slice(a,a+n),w=>String.fromCharCode(w>>8,w&255)).join('').split('\0')[0]
}
function unit(){
 const excluded=[1,3,4,23,24,30,31,32,35,45,55,58,59]
 const snapshot=Array.from({length:15},(_,i)=>i+10),time=[0x1a03,0x0102,0x1432]
 for(let code=1;code<=63;code++){
  const log=ctrl.recordFault(code,{time,slot:31,snapshot,previous:0})
  assert.equal(!!log.record,!excluded.includes(code),'filter '+code)
  if(log.record){
   assert.deepEqual(log.record.slice(0,4),[code,...time]);assert.equal(log.next,0)
   assert.equal(log.record.length,16)
  }
  assert.equal(ctrl.recordFault(code,{time,slot:7,snapshot,previous:code}).record,null)
 }
 assert.equal(ctrl.recordFault(50,{time,slot:1,snapshot,previous:0,inhibited:true}).record,null)
 let h=new History()
 for(let code=1;code<=35;code++)h.observe(code,time,true)
 assert.equal(h.count,32);assert.equal(h.next,3)
 assert.equal(h.words[32],35);assert.equal(h.words[48],4)
 let restored=new History();assert.ok(restored.restore(JSON.parse(JSON.stringify(h.save()))))
 assert.deepEqual(restored.list(),h.list())
 restored.observe(50,time,true)
 restored.clear()
 restored.observe(50,time,true)
 assert.equal(restored.count,0)
 assert.equal(restored.active,50)
 restored.observe(0,time)
 restored.observe(50,time,true)
 assert.equal(restored.count,1)
 const days=new Inverter()
 days.advance(43200)
 for(let i=1;i<=9;i++){
  days.set('sun',1000+i*100)
  days.advance(86400)
 }
 assert.equal(days.days.length,7)
 assert.deepEqual(days.days.map(d=>Math.round(d.pv)),[1900,1800,1700,1600,1500,1400,1300].map(x=>24*x))
 assert.ok(!restored.restore({version:1,count:255,words:[]}))
 console.log('Original C28x fault paths: 63 codes tested, 13 filtered, held and inhibited faults suppressed. Ring wrap and restore passed.')
}
async function check(){
 unit()
 until(()=>c.page===63,550)
 m.set('volts',190);m.advance(4)
 until(()=>c.v[0xb80d]===50)
 m.set('volts',230);m.advance(65);until(()=>c.v[0xb80d]===0)
 assert.equal(m.history.count,1)
 assert.deepEqual(m.history.list()[0],{time:'26-01-01 12:00:01',code:50,page:1,row:1})
 tap(390,440);until(()=>c.page===14);tap(694,85);until(()=>c.page===11)
 until(()=>str(0xb87b,2)==='50'&&str(0xb887,18)==='26-01-01 12:00:01'&&c.v[0xb883]===1250+50)
 console.log('Cleared voltage dip visible on original page 11:',str(0xb87b,2),str(0xb887,18),'icon',c.v[0xb883])
 assert.equal(str(0xb87d,2),'')
 for(const [field,trip,reset] of [['volts',270,230],['hz',54,50],['hz',46,50],['grid',false,true]]){
  m.set(field,trip);m.advance(5);m.set(field,reset);m.advance(65)
 }
 assert.equal(m.history.count,5)
 until(()=>str(0xb881,2)==='52'&&str(0xb87d,2)==='49'&&str(0xb87f,2)==='51')
 tap(431,364);until(()=>c.v[0xb9aa]===2&&str(0xb87b,2)==='53')
 console.log('Second page',str(0xb87b,2),str(0xb887,18))
 tap(348,360);until(()=>c.v[0xb9aa]===1&&str(0xb87b,2)==='50')
 b.attach(null);b.reg[0x204]=26;b.run(15e6);b.reg[0x204]=0;b.run(25e6)
 assert.equal(m.history.count,6)
 tap(430,360);until(()=>str(0xb87d,2)==='26')
 b.attach(m)
 console.log('Manual fault recorded through the controller writer and read back after clearing.')
 m.history.clear()
 until(()=>str(0xb87b,2)===''&&str(0xb87d,2)===''&&c.v[0xb883]===0)
 for(let i=0;i<32;i++)assert.ok(requests.has(0xf800+16*i))
 console.log('All 32 slots requested. Explicit clear removed historical rows.')
 m.set('sun',5200);m.advance(43200-m.elapsed);until(()=>c.v[0xb941]===2)
 assert.equal(m.days.length,1)
 tap(292,81);until(()=>c.page===10)
 const yesterday=Math.floor(m.days[0].pv/100)
 until(()=>c.v[0xb8c6]===yesterday)
 b.run(140e6)
 assert.equal(c.v[0xb99a],1);assert.equal(c.v[0xb9a1],1)
 console.log('Prior day solar',yesterday/10,'kWh. HMI calendar',c.v[0xb99a],c.v[0xb9a1],'time readback',Array.from(c.v.slice(0x120c,0x120f)))
 for(const key of ['charge','discharge','gridCharge','served','fromGrid']){
  tap(742,251);b.run(105e6)
  assert.equal(c.v[0xb8c6],Math.floor(m.days[0][key]/100),key)
 }
 tap(490,82);until(()=>c.page===9)
 const energy=i=>c.v[i]*65536+c.v[i+1]
 until(()=>energy(0xb955)===Math.floor(m.lifetime.pv/1000))
 assert.equal(energy(0xb957),Math.floor(m.lifetime.served/1000))
 console.log('All six weekly series and cumulative energy passed.',b.requests,'requests,',b.bad,'CRC errors.')
}
check().catch(e=>{console.error(e);process.exitCode=1})
