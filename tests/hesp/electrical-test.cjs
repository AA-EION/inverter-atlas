'use strict'
const assert=require('node:assert/strict')
const {Inverter,situations}=require('../../src/hesp/inverter')
const {meterChannels,meterValues,defaults,coupleMeters,signedWord}=require('../../src/hesp/inputs')
const {manualPreset}=require('../../src/hesp/inputs')
for(const preset of ['normal','dark','low','out']){
 const reg=manualPreset(preset)
 for(const ch of meterChannels)consistent(reg,ch)
 const net=meterChannels.reduce((n,ch)=>n+(ch.rate?-1:1)*meterValues(reg,ch)[2],0)
 assert.equal(net,0,preset)
}
const r=defaults()
function edit(a,w){r[a]=w&65535;coupleMeters(r,a)}
function consistent(reg,ch){
 const [v,i,p]=meterValues(reg,ch)
 const error=ch.grid?Math.abs(Math.abs(p)-v*i):Math.abs(p-v*i)
 assert.ok(error<=v*.05+.501,ch.name+' '+[v,i,p,error])
 if(!v){assert.equal(i,0);assert.equal(p,0)}
 if(ch.va)assert.equal(reg[ch.va],Math.abs(p))
 if(ch.mirror)assert.equal(reg[ch.mirror],reg[ch.i])
}
for(const ch of meterChannels){
 consistent(r,ch)
 edit(ch.v,500);edit(ch.i,ch.battery?-123:123)
 assert.equal(signedWord(r[ch.p]),ch.grid?-615:615)
 edit(ch.p,1000)
 assert.equal(signedWord(r[ch.i]),ch.battery?-200:200)
 edit(ch.v,0);edit(ch.p,4000);consistent(r,ch)
 edit(ch.v,500)
 if(ch.grid){
  edit(ch.p,-750);assert.equal(r[ch.i],150)
  edit(ch.i,120);assert.equal(signedWord(r[ch.p]),-600)
  edit(ch.va,450);assert.equal(signedWord(r[ch.p]),-450)
 }
 if(ch.rate){
  edit(ch.rate,25);assert.equal(r[ch.p],1500)
  edit(ch.mirror,100);assert.equal(r[ch.p],500)
 }
 for(let n=0;n<350;n++){
  const a=[ch.v,ch.i,ch.p][n%3]
  edit(a,(n*113)%65536);consistent(r,ch)
 }
}
edit(0x101,500);edit(0x102,100);assert.equal(r[0x10e],0);assert.equal(r[0x10b],0)
edit(0x10e,800);assert.equal(signedWord(r[0x102]),-160);assert.equal(r[0x10b],1)
const m=new Inverter()
m.set('pv1V',300);m.set('pv1A',10);assert.equal(m.solarValue('pv1W'),3000)
m.set('pv1W',4500);assert.equal(m.solarValue('pv1A'),15)
m.set('pv1V',0);assert.equal(m.solarValue('pv1W'),0)
m.set('volts',0);assert.equal(m.flow.grid,0)
const registers=new Uint16Array(65536)
for(const V of [0,.1,.2,.3,1,3,5,25,115,230]){
 const dip=new Inverter('dark');dip.set('split',100);dip.set('volts',V)
 dip.publish(registers)
 for(const ch of meterChannels)consistent(registers,ch)
}
let n=0
for(const id of Object.keys(situations)){
 const q=new Inverter(id)
 for(let t=0;t<80;t++){
  q.set('split',t*13%101);q.set('volts',(t*711%3201)/10)
  q.set('pv1V',t*17%601);q.set('pv2V',t*37%601);q.set('sun',t*499%14001)
  q.set('soc',t*7%101);q.set('demand',t*601%15001);q.advance(t%3)
  q.publish(registers)
  for(const ch of meterChannels)consistent(registers,ch)
  const f=q.flow
  assert.equal(f.grid+f.battery+f.pv,f.served)
  assert.equal(registers[0x109]+registers[0x111],f.pv)
  assert.equal(signedWord(registers[0x23a])+signedWord(registers[0x23b]),f.grid)
  assert.equal(registers[0x21b]+registers[0x232],f.served)
  assert.equal(q.input.sun,f.pv+f.unused)
  assert.ok(f.batteryV||!f.battery)
  n++
 }
}
console.log('Passed 2,450 manual edits and',n,'environment cases for seven channels, sign, zero voltage, phase totals and energy balance.')
