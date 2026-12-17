'use strict'
// The trip logic below is a fixture, distinct from the binary initializer.
// Limits and duration words are read from the initializer's memory writes.
const getProfile=typeof module==='undefined'?runProfile:require('./profiles').runProfile
const gridCPU=typeof module==='undefined'?controllerWrites:require('./controller')
// The C28x packs the stage word before its separate grid validation call.
// Cache by register and raw input. The timing loop samples these repeatedly.
const stageCache=new Map()
function converted(id,word){
 const last=stageCache.get(id)
 if(last&&last.word===word)return last.value
 const value=gridCPU.stageInput(id,word).packed
 stageCache.set(id,{word,value})
 return value
}
const stages=['LV1','LV2','HV1','HV2','LF1','LF2','HF1','HF2']
const alarms=[50,50,49,49,52,52,51,51]
class GridMonitor{
 constructor(id=2){
  this.hybrid=true;this.words={};this.select(id)
 }
 select(id){
  this.id=id;this.profile=getProfile(id)
  const prior=this.words
  this.words={...this.profile?.values}
  this.words[0xe403]=id;this.words[0xe209]=prior[0xe209]??5000
  this.words[0xe432]=0;this.words[0xe433]=0
  this.words[0xe434]=this.words[0xe406]||0;this.words[0xe435]=this.words[0xe40e]||0
  this.words[0xe436]=this.words[0xe416]||0;this.words[0xe437]=this.words[0xe41e]||0
  this.words[0xe42d]=0;this.words[0x9d57]=0
  this.edited=false;this.reset()
 }
 reset(){
  this.trip=0;this.tripIndex=-1;this.stable=0;this.elapsed=Array(8).fill(0)
  this.closed=true;this.command=true;this.moving=0;this.pending=[];this.remaining=0;this.recovering=false
 }
 configure(a,v){
  if(a===0xe403){
   if(this.id!==v)this.select(v)
   return true
  }
  if(!(a in this.words))return false
  if(this.words[a]!==v){
   this.words[a]=v
   if(a!==0xe209)this.edited=true
   this.elapsed.fill(0);this.stable=0
  }
  return true
 }
 limits(){
  return stages.map((name,i)=>{
   const a=0xe404+4*i,scale=i>=4?100:10
   // The simulator consumes milliseconds and millihertz. The displayed
   // voltage is already in tenths of a volt, not the packed ratio.
   const valid=this.profile&&this.words[a]!=null&&this.words[a+1]!=null
   const threshold=valid&&i>=4?converted(a,this.words[a])/1000:this.words[a]/scale
   const delay=valid?converted(a+1,this.words[a+1])/1000:0
   return {i,name,addr:a,alarm:alarms[i],low:(i&2)===0,threshold,reset:this.words[a+2]/scale,delay,unit:i>=4?'Hz':'V'}
  })
 }
 get reason(){
  if(!this.profile)return 'No recovered limits for profile '+this.id
  const w=this.words
  if(w[0xe209]!==5000)return 'Only the 50 Hz paths are verified'
  for(const base of [0xe404,0xe414]){
   if(!w[base]||!w[base+4]||Math.max(w[base],w[base+4])>=Math.min(w[base+8],w[base+12]))return 'Invalid threshold pair'
  }
  return ''
 }
 // Reconcile immediate edges and calculate the next timer boundary.
 update(s){
  this.pending=[];this.recovering=false;this.remaining=0
  if(this.reason){this.command=false;this.closed=false;this.moving=0;return}
  const rows=this.limits()
  const value=i=>i<4?s.volts:s.hz
  for(const t of rows){
   const active=s.grid&&(t.low?value(t.i)<t.threshold:value(t.i)>t.threshold)
   if(!active)this.elapsed[t.i]=0
   else this.pending.push({...t,left:Math.max(0,t.delay-this.elapsed[t.i])})
  }
  this.pending.sort((a,b)=>a.left-b.left)
  if(!s.grid){this.trip=53;this.tripIndex=-1;this.stable=0}
  else if(this.pending.length){
   this.stable=0
   if(!this.trip||this.trip===53){
    const hit=this.pending[0]
    if(hit.left<1e-8){this.trip=hit.alarm;this.tripIndex=hit.i}
   }
  }else if(this.trip){
   const w=this.words
   const t=rows[this.tripIndex]
   const inRange=!t||(t.low?value(t.i)>=t.reset:value(t.i)<=t.reset)
   const service=!w[0x9d57]||(Math.round(s.volts*10)>=w[0xe434]&&Math.round(s.volts*10)<=w[0xe435]&&Math.round(s.hz*100)>=w[0xe436]&&Math.round(s.hz*100)<=w[0xe437])
   if(inRange&&service){
    this.recovering=true
    this.remaining=Math.max(0,w[0xe424]-this.stable)
    if(this.remaining<1e-8){this.trip=0;this.tripIndex=-1;this.stable=0;this.recovering=false}
   }else this.stable=0
  }
  const want=this.hybrid&&!this.trip&&s.enabled&&s.grid
  if(want!==this.command){this.command=want;this.moving=0}
  if(s.relay==='stuck')this.closed=true
  else if(s.relay==='open')this.closed=false
  else if(this.closed!==want&&this.moving+1e-8>=this.travel(s))this.closed=want
  if(this.closed===want||s.relay!=='auto')this.moving=0
 }
 travel(s){return (this.command?s.closeMs:s.openMs)/1000}
 next(s){
  let dt=Infinity
  if(!this.trip||this.trip===53)for(const t of this.pending)if(t.left>1e-8)dt=Math.min(dt,t.left)
  if(this.recovering)dt=Math.min(dt,this.remaining)
  if(s.relay==='auto'&&this.closed!==this.command)dt=Math.min(dt,this.travel(s)-this.moving)
  return dt
 }
 advance(s,dt){
  for(const t of this.pending)this.elapsed[t.i]+=dt
  if(this.recovering)this.stable+=dt
  if(this.closed!==this.command&&s.relay==='auto')this.moving+=dt
  this.update(s)
 }
}
if(typeof module!=='undefined')module.exports={GridMonitor,stages}
