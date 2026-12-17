'use strict'
// The public suite checks the stated boundaries without loading any images.
// --local adds an instruction-level comparison for one verified release.
const {execFileSync}=require('node:child_process')
const assert=require('node:assert/strict')
const rows=execFileSync('./dist/profile',['--vectors'],{encoding:'utf8'}).trim().split('\n')
assert.equal(rows.length,396)
const local=process.argv.includes('--local')
const settings=local?require('../../src/hesp/controller'):null
const six=local&&require('../../src/hesp/release').six
const profile=0xe403,related=0xe20f
const entry=six?0x9253e:0x9216e
if(local){
  assert.equal(settings.first.get(profile),entry)
  assert.equal(settings.location(profile),six?0xcb6b:0xcb5f)
}
const cases=new Set()
for(const line of rows){
  const fields=line.split(',').map(Number)
  const [prior,request,queued,other]=fields
  const description=fields.slice(0,4).join(',')
  cases.add(description)
  const results=[fields.slice(4,10),fields.slice(10)]
  for(const [i,r] of results.entries()){
    const status=request>=[24,27][i]?3:queued>10?4:0
    const changed=!status&&prior!==request
    const secondary=changed&&request===9&&i===0
    assert.deepEqual(r,[status,secondary?2:changed?1:0,changed?profile:0,changed?request:0,
      secondary?related:0,secondary?1:0],description)
  }
  if(!local)continue
  const [code,count,k1,v1,k2,v2]=results[six?1:0]
  const observed=settings.run(profile,request,{[profile]:prior,[related]:other},
    {variant:2,queued,trace:true})
  assert.ok(observed.seen.includes(entry),description)
  assert.equal(observed.code,code,description)
  assert.equal(observed.after,count?request:prior,description)
  assert.equal(observed.count,queued+count,description)
  assert.deepEqual(observed.queue,[[k1,v1],[k2,v2]].slice(0,count),description)
  assert.equal(observed.ram.get(settings.location(related)),count===2?1:other,description)
}
assert.equal(cases.size,396)
console.log('396 E403 cases passed · '+(local?process.env.ATLAS_ID+' instruction comparison':'public C boundary checks'))
