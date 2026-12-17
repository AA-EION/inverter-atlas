// Optional DOM test. Supply jsdom externally. Every result comes from the
// signed executable's non-graphical entry point, using the same Swift/C code.
'use strict'
const {JSDOM}=require('jsdom')
const {execFileSync,spawnSync}=require('node:child_process')
const fs=require('node:fs'),assert=require('node:assert/strict')
const root='dist/Inverter Atlas.app/Contents/'
const executable=root+'MacOS/InverterAtlas'
const html=fs.readFileSync(root+'Resources/study.html','utf8')
function decide(words){
 return JSON.parse(execFileSync(executable,['--decision',...words.map(String)],{encoding:'utf8'}))
}
const dom=new JSDOM(html,{runScripts:'dangerously',beforeParse(w){
 w.webkit={messageHandlers:{decision:{postMessage:decide}}}
}})
const el=id=>dom.window.document.getElementById(id)
const cards=()=>Array.from(el('results').children,item=>item.textContent)
async function settle(){
 for(let i=0;i<50&&!cards().length;i++)await new Promise(r=>setTimeout(r,10))
 assert.equal(cards().length,2,el('notice').textContent)
}
async function check(){
 await settle()
 assert.match(cards()[0],/E20F = 1/)
 assert.doesNotMatch(cards()[1],/E20F/)
 for(const [name,earlier,later] of [
   ['Profile 24','Rejected','Accepted'],['Busy queue','Rejected','Queue busy'],
   ['Export limit','Accepted','Outside coverage'],['Discharge threshold','Rejected','Outside coverage']
 ]){
  Array.from(dom.window.document.querySelectorAll('[data-case]')).find(b=>b.textContent===name).click()
  await settle()
  assert.ok(cards()[0].includes(earlier)&&cards()[1].includes(later),cards().join(' '))
 }
 el('experiment').reset()
 await settle()
 assert.match(cards()[0],/E20F = 1/)
 assert.equal(spawnSync(executable,['--decision','invalid']).status,2)
 console.log('Packaged C study passed · all examples, reset and invalid input')
}
check().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>dom.window.close())
