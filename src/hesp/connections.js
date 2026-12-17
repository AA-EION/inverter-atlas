'use strict'
// A successful Modbus reply alone says nothing about a downstream effect.
// Keep the last delivered word separate from the outcome of a write.
function connectionRows(bus,settings,names={}){
 const handlers=new Set(settings)
 const ids=new Set([...bus.readSources.keys(),...bus.written.keys(),...handlers])
 return Array.from(ids).sort((a,b)=>a-b).map(a=>{
  const w=bus.written.get(a),read=bus.readSources.has(a)
  const source=bus.source(a)
  const seen=read||!!w
  const missing=!['Model','Fault history','Manual','Controller'].includes(source)
  const value=read?bus.lastReply[a]:'—'
  const label=names[a]||(a>=0xf800&&a<0xfa00?'Fault slot '+(1+((a-0xf800)>>4)):'')
  return {id:a.toString(16).toUpperCase().padStart(4,'0'),label,source,seen,missing,value,
    handler:handlers.has(a),write:w?w.value+' · '+w.outcome+' · p'+w.page:'—'}
 })
}
function settingCoverage(rows){
 const checked=rows.filter(r=>r.handler)
 return {checked,modeled:checked.filter(r=>r.source==='Model'),
  partial:checked.filter(r=>r.source==='Partial model'),
  disconnected:checked.filter(r=>['No source','Readback only','Held value','Fixture default'].includes(r.source))}
}
function connectionText(rows){
 return ['Address   Function   Current source   Last reply   Last write   Controller check',
  ...rows.map(r=>[r.id,r.label||'—',r.source,r.value,r.write,r.handler?'available':'—'].join('   '))].join('\n')
}
if(typeof module!=='undefined')module.exports={connectionRows,connectionText,settingCoverage}
