'use strict'
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path')
const {run,supported,first,second,location,pieces}=require('../../src/hesp/controller.js')
const file=process.argv[2]
const fd=fs.openSync(file,'w'),block=Buffer.alloc(1048576)
const addresses=Buffer.alloc(65536*12)
for(let k=0;k<65536;k++){
 addresses.writeUInt32LE(location(k),12*k)
 addresses.writeUInt32LE(run(k,null,{},{lookup:'grid'}),12*k+4)
 addresses.writeUInt32LE(run(k,null,{},{lookup:'storage'}),12*k+8)
}
fs.writeFileSync(fd,addresses)
let size=0,total=0
function flush(){fs.writeFileSync(fd,block.subarray(0,size));size=0}
const envKeys=['variant','busy','state','flags','hardware','parallel','frequencyLock','remote','override','secondaryLimit','power','nominal','currentLimit','auxLimit','chargeLimit','queued']
const base={variant:2,busy:0,state:0,flags:0,hardware:1,parallel:0,frequencyLock:0,remote:0,override:0,secondaryLimit:600,power:12000,nominal:2300,currentLimit:800,auxLimit:1000,chargeLimit:1200,queued:0}
const defaults={0xe004:0,0xe007:130,0xe009:145,0xe00b:118,0xe00c:103,0xe00d:107,0xe00e:100,0xe00f:12,0xe01b:118,0xe01e:22,0xe01f:50,0xe020:55,0xe022:132,0xe025:0,0xe037:1,0xe201:0,0xe208:1200,0xe215:1,0xe21b:3,0xe051:25,0xe052:28,0xe053:60,0xe054:65}
const variants=[
 [base,defaults],
 [{...base,variant:4,flags:1,hardware:2,power:6000,nominal:1200,queued:10},{...defaults,0xe004:1,0xe215:2,0xe025:1,0xe037:0}],
 [{...base,busy:2,parallel:1,frequencyLock:1024,remote:8,power:8000,nominal:2400,queued:11},{...defaults,0xe201:1,0xe215:0,0xe020:3}],
 [{...base,state:2,flags:4,override:512,power:10000,queued:1024},{...defaults,0xe215:2,0xe020:75,0xe01f:45,0xe004:3,0xe00f:0,0xe01e:0}]
]
function test(k,v,env,reg){
 const o=run(k,v,reg,{...env,verifyDrain:!env.queued})
 assert.equal(o.entry,first.get(k)??0);assert.ok(o.queue.length<=2)
 const predicted=new Map()
 for(const [i,[id,w]] of o.queue.entries())predicted.set(Math.min(1023,o.initial+i),id)
 for(const [slot,id] of predicted)assert.equal(o.ram.get(0xeac0+slot),id)
 assert.equal(o.count,Math.min(1024,o.initial+o.queue.length))
 const state=Object.entries(reg),a=[k,v,...envKeys.map(x=>env[x]),state.length,...state.flatMap(([id,w])=>[+id,w]),o.code,o.after,o.count,o.queue.length,...(o.queue[0]||[0,0]),...(o.queue[1]||[0,0])]
 for(let j=0;j<2;j++)a.push(o.queue[j]?o.ram.get(location(o.queue[j][0])):0)
 if(size+256>=block.length)flush()
 for(const w of [a.length,...a]){block.writeUInt16LE(w,size);size+=2}
 total++
}
assert.equal(new Set(supported).size,supported.length);assert.equal(first.size,76);assert.equal(second.size,26)
const boundaries=[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,23,24,25,26,27,29,30,31,32,35,36,37,39,40,41,44,45,49,50,51,54,55,56,59,60,61,65,70,75,79,80,81,90,91,95,96,98,99,100,101,102,103,104,105,106,107,108,109,110,111,116,117,118,119,120,121,125,126,127,130,131,132,135,136,137,140,141,145,146,147,148,149,150,151,155,158,159,160,161,200,253,254,255,256,289,290,499,500,501,600,601,799,800,801,904,905,909,910,999,1000,1001,1050,1100,1150,1199,1200,1201,1270,2000,2080,2200,2300,2301,2400,2700,2701,3000,4999,5000,5001,5999,6000,6001,8000,8001,10000,10001,12000,12001,20000,20001,32767,32768,32769,50000,60000,60001,65036,65535,0x173b,0x173c,0x1800]
for(const k of supported){
 for(const [env,regs] of variants){
  const reg={...regs,[k]:regs[k]??1}
  for(const v of boundaries)test(k,v,env,reg)
  for(const v of [0,12,55,150,65535])test(k,v,env,{...reg,[k]:v})
 }
}
// Cross-register variation catches state-dependent conditions and edge cases.
let seed=9951
function rand(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed*n/4294967296)}
for(const id of supported){
 for(let j=0;j<80;j++){
  const e={...base,variant:rand(2)?2:4,busy:rand(3),hardware:rand(4),state:rand(4),flags:rand(8),queued:rand(1025),power:[6000,8000,10000,12000][rand(4)],secondaryLimit:rand(1000)}
  const regs={...defaults,0xe215:rand(3),0xe020:rand(101),0xe01f:rand(100),0xe00b:rand(145),0xe00e:rand(148),0xe00d:rand(140),0xe01e:rand(100),0xe025:rand(3),0xe201:rand(3),0xe004:rand(6),[id]:rand(200)}
  test(id,j%3===0?rand(65536):j%3===1?rand(180):regs[id],e,regs)
 }
}
flush();fs.closeSync(fd)
console.log('Controller writes:',supported.length,'registers,',total,'vectors')
