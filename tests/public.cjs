'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const {geometry}=require('../tools/build.cjs')
const catalog=require('../src/catalog')
const Cpu=require('../src/hesp/cpu')
const {meterChannels,meterValues,coupleMeters}=require('../src/hesp/inputs')

const room=fs.readFileSync('models/equipment-room.html','utf8')
assert.equal(room,fs.readFileSync('dist/equipment-room.html','utf8'))
const drawing=geometry(room)
assert.deepEqual(drawing.lcd,[14.7,49.4,24.1,55])
assert.deepEqual(drawing.ring,[19.4,52.2,7.3])
assert.ok(drawing.boxes.invsw&&drawing.boxes.pvsw)
assert.throws(()=>geometry(room.replace("box('invhs',","box('lost',").replace("box('pvsw',","box('absent',")))
new vm.Script(room.split('<script>')[1].split('</script>')[0])
const page=fs.readFileSync('dist/index.html','utf8')
assert.ok(page.includes('const atlasGeometry='+JSON.stringify(drawing)))
assert.ok(!/__[A-Z_]{4,}__/.test(page))
assert.throws(()=>catalog.select([], 'hesp-832'), /mismatched/)
assert.throws(()=>catalog.select([], 'absent'), /supported/)
assert.equal(catalog.candidates('drawing.html',475136).length,0)
assert.equal(catalog.candidates('controller.rebuilt',475136).length,2)
assert.equal(catalog.candidates('controller.rebuilt',475135).length,0)
const hashes=new Set()
for(const [id,p] of Object.entries(catalog.profiles)){
 assert.equal(Object.keys(p.files).length,8)
 const rows=Object.entries(p.files).map(([role,{bytes,sha256}])=>{
  assert.match(sha256,/^[a-f0-9]{64}$/)
  assert.ok(catalog.candidates('x.bin',bytes).some(x=>x.sha256===sha256&&x.id===id))
  hashes.add(sha256)
  return {id,role,data:role}
 })
 assert.equal(catalog.select(rows,id).files.main,'main')
 rows[0].id='unrelated'
 assert.throws(()=>catalog.select(rows,id),/main/)
}
// Handwritten 8051 test program loads 42, adds 1, then stores the result in IRAM.
const cpu=new Cpu(Uint8Array.of(0x74,42,0x24,1,0xf5,0x30))
for(let i=0;i<3;i++)cpu.step()
assert.equal(cpu.r[0x30],43)
assert.throws(()=>cpu.step(),/Unmapped/)
const regs=new Uint16Array(65536)
for(const ch of meterChannels){
 regs[ch.v]=500
 regs[ch.i]=40
 coupleMeters(regs,ch.i)
 assert.equal(meterValues(regs,ch)[2],200)
 regs[ch.p]=100
 coupleMeters(regs,ch.p)
 assert.equal(Math.abs(meterValues(regs,ch)[1]),2)
 regs[ch.v]=0
 coupleMeters(regs,ch.v)
 assert.equal(Math.abs(meterValues(regs,ch)[2]),0)
}
console.log('Public checks passed · release isolation, drawing, CPU and seven analog channels')
