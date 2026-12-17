'use strict'
const fs=require('node:fs'),assert=require('node:assert/strict')
const {Inverter}=require('../../src/hesp/inverter'),{Bench}=require('../../src/hesp/bus'),{defaults}=require('../../src/hesp/inputs')
const Cpu=require('../../src/hesp/cpu'),Screen=require('../../src/hesp/screen'),guide=require('../../src/hesp/discoveries')
const {files}=require('../../src/hesp/release')
const panel=new Screen(files),b=new Bench(Cpu,files['T5L51.bin'],files['22_Config.bin'],defaults()),c=b.cpu
b.attach(new Inverter())
const ctrl=require('../../src/hesp/controller'),{runProfile}=require('../../src/hesp/profiles')
const out=(name,rows)=>fs.writeFileSync(process.env.ATLAS_REPORTS+'/'+name,rows.join('\n')+'\n')
const hex=n=>n.toString(16).toUpperCase().padStart(4,'0')
let vectors=0
const table=['Profile,Record,Page,Register,Raw,Grid parameter,Controller destination,Word count,Packed value,Instructions']
for(let profile=0;profile<3;profile++){
 const {values}=runProfile(profile)
 for(let j=0;j<8;j++)for(let delay=0;delay<2;delay++){
  const a=0xe404+4*j+delay
  const entry=ctrl.stageInput(a,values[a])
  table.push([profile,j+1,j<4?38:39,hex(a),values[a],hex(entry.parameter),hex(entry.address),entry.width,entry.packed,entry.steps].join(','))
  assert.equal(ctrl.run(entry.parameter,null,{},{lookup:'grid'}),entry.address)
  assert.equal(entry.width,delay||j>=4?2:1)
  for(const mode of [0,1,2]){
   for(const w of [0,1,values[a],99,3276,3277,6553,6554,12345,...(entry.width===2?[32768,65535]:[])]){
    const v=ctrl.stageInput(a,w,mode)
    const expected=delay?w*20:j>=4?w*10:Math.floor(Math.fround(Math.fround(w*10000)/[2300,2080,2400][mode])+.5)
    assert.equal(v.packed,expected)
    vectors++
   }
  }
 }
}
out('Stage-conversions.csv',table)
console.log(vectors,'controller conversions checked across all 16 threshold and timing inputs and three profiles.')
assert.deepEqual([...panel.selectors].filter(([,s])=>s.exact).map(([id])=>id),[18,24,40,54])
assert.deepEqual([...panel.selectors.keys()],[15,18,24,40,52,54])
let writes=0
const trail=[]
c.onPage=p=>trail.push(p)
b.run(435e6)
assert.equal(c.page,63)
b.onCommand=()=>writes++
// E128 appends 18-byte records. E796 walks the populated list in XDATA.
// The list includes aliases and is not a complete list of popup screens.
const count=c.x[0x8ce9]*256+c.x[0x8cea],base=c.x[0x854e]*256+c.x[0x854f]
assert.equal(base,0x8df5);assert.equal(count,113)
const rows=['Entry,Address,Selection bytes,Page,First pointer,Second pointer,Next pointer']
for(let i=0;i<count;i++){
 const addr=base+18*i,rec=Buffer.from(c.x.slice(addr,addr+18))
 assert.equal(rec[8]===255,false)
 if(i===1||i===2)assert.equal(rec[8],37+i)
 rows.push([i,hex(addr),rec.subarray(0,8).toString('hex'),rec[8],...[9,12,15].map(k=>rec.subarray(k,k+3).toString('hex'))].join(','))
}
out('Display-navigation.csv',rows)
console.log('Indexed',count,'live navigation entries. Layout 255 matches four translated list blocks and two variants.')
function key(n){assert.ok(b.pressPanel(n));b.run(52e6)}
assert.ok(b.holdAutoTest());b.run(107e6)
assert.equal(c.v[0xb9d6],1702)
key(2);assert.equal(c.v[0xb9d6],1703)
key(3)
const records=['ID,Screen,Threshold,Delay ms,Sample address,Time address,Measured value,Measured time ms,Icon']
for(let i=0;i<8;i++){
 if(i)key(2)
 const slot=0xfa00+2*i,limit=0xe404+4*i
 assert.equal(c.page,i<4?38:39)
 assert.equal(c.v[0xb9d7]>>8,49+i)
 assert.equal(c.v[0xb92b],b.reg[limit]);assert.equal(c.v[0xb929],b.reg[limit+1]*20)
 assert.equal(c.v[0xb9a4],0);assert.equal(c.v[0xb92a],0)
 records.push([i+1,c.page,c.v[0xb92b],c.v[0xb929],hex(slot),hex(slot+1),c.v[0xb9a4],c.v[0xb92a],c.v[0xb9db]].join(','))
}
out('Display-records.csv',records)
key(2);assert.equal(c.page,38)
key(1);assert.equal(c.page,39)
assert.equal(writes,0)
console.log('Original HMI read all 8 entries, voltage and frequency pages, and wrapped in both directions without settings writes.')
// Test inputs exist only in this probe. No values are populated in the app.
for(let i=0;i<8;i++){
 const slot=0xfa00+2*i
 b.reg[slot]=(i%2?0x8000:0)|(1000+23*i)
 b.reg[slot+1]=20+i
}
b.run(100e6)
for(let i=0;i<8;i++){
 key(2)
 assert.equal(c.v[0xb9a4],1000+23*i)
 assert.equal(c.v[0xb92a],(20+i)*20)
 assert.equal(c.v[0xb9db],i%2?1705:1704)
}
assert.equal(writes,0)
const back=guide.action(panel,c.page,guide.routes[0])
c.v[back.addr]=back.val;b.run(80e6)
assert.equal(c.page,63);assert.ok(trail.includes(39));assert.equal(b.bad,0)
console.log('Readback fixtures confirmed the status bit, 15-bit reading, delay scaling and return to Home.')
