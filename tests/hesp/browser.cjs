// Optional DOM integration. Resolve jsdom from an external test installation.
'use strict'
const {JSDOM}=require('jsdom')
const fs=require('node:fs'),assert=require('node:assert/strict')
const {files,six,version,rating}=require('../../src/hesp/release')
const packaged=fs.readFileSync(process.argv[2] || 'dist/index.html','utf8')
async function check(){
const events=[],errors=[]
let callback
const dom=new JSDOM(packaged,{url:'https://bench.invalid/',runScripts:'dangerously',beforeParse(w){
 Object.defineProperty(w.crypto,'subtle',{value:require('node:crypto').webcrypto.subtle})
 w.addEventListener('error',e=>errors.push(String(e.error)))
 w.requestAnimationFrame=cb=>{callback=cb}
 const gradient=()=>({addColorStop(){}})
 w.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){},fillRect(){},strokeRect(){},fillText(){},
  transform(){},setTransform(){},translate(){},scale(){},restore(){},save(){},beginPath(){},closePath(){},fill(){},stroke(){},
  moveTo(){},lineTo(){},arc(){},createLinearGradient:gradient,createRadialGradient:gradient})
 w.HTMLCanvasElement.prototype.getBoundingClientRect=()=>({left:0,top:0,width:800,height:480})
 w.URL.createObjectURL=()=> 'blob:local'
}})
const w=dom.window,el=id=>w.document.getElementById(id)
let tick=0
function step(){callback(tick+=80);assert.deepEqual(errors,[]);assert.notEqual(el('status').textContent,'Stopped')}
function wait(p){for(let i=0;i<1400&&!p();i++)step();assert.ok(p(),el('page').textContent)}
function page(n){wait(()=>el('page').textContent==='PAGE '+n);console.log('DOM page',n)}
function tap(x,y){el('lcd').dispatchEvent(new w.MouseEvent('click',{clientX:x,clientY:y}))}
assert.deepEqual(errors,[])
const pick=el('pickBundle')
el('package').value=process.env.ATLAS_ID
const local=Object.entries(files).map(([role,b])=>({
 name:(process.env.ATLAS_REBUILT==='1' && ['main','grid','T5L51.bin'].includes(role))
   ?role+'.rebuilt':role.includes('.')?role:role+'.bin',size:b.length,
 arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)
}))
Object.defineProperty(pick,'files',{value:local.slice(1),configurable:true})
await pick.onchange()
assert.match(el('importState').textContent,/mismatched/)
assert.equal(el('workspace').hidden,true)
Object.defineProperty(pick,'files',{value:local})
await pick.onchange()
assert.equal(el('entry').hidden,true,el('importState').textContent)
page('63')
assert.equal(+el('rating').value,rating/1000)
assert.equal(el('releaseCaption').textContent,version)
assert.match(el('mainTrace').textContent,/ADC calibration missing/)
assert.match(el('gridTrace').textContent,/Factory routine missing/)
el('adcManual').click()
el('sample0').value=4095;el('sample0').oninput()
assert.equal(el('signalRows').rows[0].cells[4].textContent,'320')
el('mcuClock').click();assert.match(el('mainTrace').textContent,/Waiting for clock/)
el('mcuClock').click();el('adcManual').click()
el('signalGroup').value='current';el('signalGroup').onchange()
el('adcManual').click()
el('sample1').value=0;el('sample1').oninput()
assert.equal(el('signalRows').rows[1].cells[4].textContent,'-250')
el('signalGroup').value='voltage';el('signalGroup').onchange()
function selectMode(mode){
 el('calMode').value=mode;el('calMode').onchange()
}
el('gridTrim').value='-18'
selectMode('model')
assert.match(el('mainTrace').textContent,/Math task 8 complete/)
assert.match(el('gridTrace').textContent,/Polling loop/)
assert.match(el('pinReadout').textContent,/Grid test 2030/)
assert.match(el('pinReadout').textContent,six?/Firmware result 1500/:/Firmware result 1476/)
assert.equal(el('calModel').hidden,false)
assert.equal(el('calFiles').hidden,true)
selectMode('capture')
assert.equal(el('calModel').hidden,true)
assert.equal(el('calFiles').hidden,false)
assert.match(el('mainTrace').textContent,/ADC calibration missing/)
assert.match(el('gridTrace').textContent,/Factory routine missing/)
el('clearOTP').click()
assert.match(el('otpMessage').textContent,/cleared/)
selectMode('strict')
assert.equal(el('calPin').hidden,true)
console.log('Packaged release, clock loss and analog input checks passed',version)
el('space').click();assert.equal(el('cabinet').hidden,false)
el('panelView').click()
step()
assert.deepEqual(errors,[])
w.close()
}
check().catch(err=>{console.error(err);process.exitCode=1})
