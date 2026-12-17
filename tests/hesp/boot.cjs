'use strict'
const assert=require('node:assert/strict')
const release=require('../../src/hesp/release')
const mcu=require('../../src/hesp/mcu')
const {six}=release
assert.deepEqual(mcu.identity(),six?{major:833,minor:110,grid:109}:{major:832,minor:121,grid:107})
const main=mcu.boot('main'), grid=mcu.boot('grid')
assert.equal(main.missing,0x703b4)
assert.equal(grid.missing,0x3d7c80)
assert.equal(main.transfers.filter(t=>t.block).length,six?549:460)
assert.equal(grid.transfers.filter(t=>t.block).length,six?34:14)
assert.equal(mcu.boot('main',500000,{oscillator:false}).lockCount,0)
const SamplingUnit=require('../../src/hesp/cla')
const unit=new SamplingUnit(main)
for(let n=0;n<256;n++){
 const inputs=[n,n+200,n+400,n+500]
 const pair=mcu.adc(main,inputs,[0,0])
 assert.deepEqual(pair,[n+100,n+450])
 unit.sample(n,n+1,inputs)
 assert.deepEqual(unit.output,inputs)
}
console.log('Validated strict boot boundaries, versions, startup copies and sampling',release.version)
