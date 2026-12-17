'use strict';
const FaultStore=typeof module==='undefined'?BenchHistory:require('./history')
const writeCPU=typeof module==='undefined'?controllerWrites:require('./controller')
function crc(bytes){
 let c=65535
 for(let x of bytes){c^=x;for(let j=0;j<8;j++)c=(c>>1)^((c&1)?0xa001:0)}
 return c
}
function frame(arr){let c=crc(arr);return [...arr,c&255,c>>8]}
class Bench{
 constructor(C,code,cfg,registers,history=new FaultStore(),panelStorage={password:2718}){
  // This belongs to the isolated controller, separate from editable meters.
  // Rebooting only the display keeps the controller's settings in memory.
  this.panelStorage=panelStorage
  this.panelStatus=0
  this.onAccess=()=>{}
  this.history=history
  this.cpu=new C(code);this.reg=new Uint16Array(65536);this.online=true
  this.model=null;this.onDecision=()=>{};this.onCommand=()=>{};this.trace=()=>{};this.requests=0;this.responses=0;this.bad=0;this.answered=new Set()
  this.panelQueue=[];this.keyDeadline=0
  this.flash=new Map()
  this.defaults=new Set(Object.keys(registers).map(Number))
  this.sources=new Set()
  this.written=new Map()
  this.readSources=new Map()
  this.lastReply=new Uint16Array(65536);this.polls=new Uint32Array(65536)
  this.nextFault='';this.dropped=0;this.corrupt=0
  for(let k in registers)this.reg[Number(k)]=registers[k]
  this.reg[0x211]=0
  let c=this.cpu,v=c.v
  for(let i=0;i<65536;i++)v[i]=cfg[i*2]<<8|cfg[i*2+1]
  c.onvp=(a,w)=>{
   if(a===11 && (v[8]>>8===90||v[8]>>8===165)){
    let addr=(v[8]&255)*65536+v[9],dest=v[10]
    for(let i=0;i<v[11];i++){
     if(v[8]>>8===165)this.flash.set((addr&0x7fffff)+i,v[dest+i])
     else v[dest+i]=this.flash.get(addr+i)??0
    }
    v[8]=0
   }
   if(a===129)v[128]=0
  }
 }
 attach(model){
  if(model!==this.model){
   this.written.clear()
   this.readSources.clear()
  }
  this.model=model
  if(model){
   this.history=model.history
   this.publish()
  }
 }
 publish(){
  this.sources.clear()
  this.model?.publish(this.reg,this.sources)
  this.reg[0x211]=this.panelStatus
 }
 source(a){
  if(a===0x211)return 'Controller'
  if(a>=0xf800&&a<0xfa00)return (a%16)<4?'Fault history':'Diagnostic placeholder'
  if(!this.model)return 'Manual'
  if(this.sources.has(a)){
   if(a>=0xe041&&a<=0xe046)return 'Readback only'
   if(a===0xe04d||a===0xe215||a===0xe01e||a===0xe037||a===0xe42a)return 'Partial model'
   if([0xe432,0xe433,0xe42d].includes(a)||(a>=0xe404&&a<0xe424&&(a-0xe404)%4===3))return 'Readback only'
   return 'Model'
  }
  if(a===0x240||a===0x241)return 'No home meter'
  if(this.model.monitor.reason)return 'Model suspended'
  if(this.written.get(a)?.held)return 'Readback only'
  if(this.defaults.has(a))return 'Fixture default'
  return this.reg[a]?'Held value':'No source'
 }
 record(a,w,applied,outcome){
  const prior=this.written.get(a)
  const held=applied||outcome==='register only'||!!prior?.held
  this.written.set(a,{value:w,outcome,held,count:(prior?.count||0)+1,page:this.cpu.page})
  this.onCommand(a,w,applied,outcome)
 }
 writeClock(f){
  const words=[7,9,11].map(i=>f[i]*256+f[i+1])
  const valid=this.model.setClock(words)
  if(valid)this.reg.set(words,0x20c)
  words.forEach((w,i)=>this.record(0x20c+i,w,valid,valid?'modeled':'invalid date'))
  return valid?0:3
 }
 manualFault(){
  if(this.model)return
  this.history.observe(this.reg[0x204],this.reg.slice(0x20c,0x20f),true)
  this.history.publish(this.reg)
 }
 preview(addr,value,options={}){
  const power=this.model?.input.limit??12000
  return writeCPU.run(addr,value,this.reg,{power,...options})
 }
 panelWrite(f,addr,value){
  const regs={0xe202:this.panelStorage.password,0xe113:this.reg[0xe113]}
  if(addr===0xe203){
   this.reg[0x211]=this.panelStatus=0
   const result=writeCPU.run(addr,value,regs,{panelRequest:f})
   this.reg[0x211]=this.panelStatus=result.status
   this.onAccess('check',result.steps)
   return result.code
  }
  if(!this.panelStatus||this.cpu.page!==50)return 3
  const result=writeCPU.run(addr,value,regs,{panelRequest:f})
  if(result.code!==0)return result.code
  const saved=result.queue.find(([k])=>k===addr)
  if(!saved)return 3
  this.panelStorage.password=saved[1]
  this.onAccess('change',result.steps)
  return 0
 }
 writeRegister(addr,value){
  if(addr===0xe202||addr===0xe203)return 3
  const decision=this.model?this.preview(addr,value):null
  if(decision){
   this.onDecision(decision)
   if(decision.code!==0){
    this.record(addr,value,false,'rejected · '+decision.code)
    return decision.code
   }
   // No notification means the path finished without a store.
   if(!decision.queue.length){
    this.record(addr,value,false,'unchanged')
    return 0
   }
   for(const [k,w] of decision.queue){
    this.reg[k]=w
    const applied=this.model.setting(k,w)
    this.record(k,w,applied,applied?'applied':'register only')
   }
   return 0
  }
  // Untranslated settings and manual mode stay on the original fixture.
  this.reg[addr]=value
  const applied=this.model?.setting(addr,value)??false
  this.record(addr,value,applied,applied?'modeled':'register only')
  return 0
 }
 transact(f){
  let [id,fn,a,b,hi,lo]=f,addr=a*256+b,n=hi*256+lo
  this.requests++
  if(crc(f)!==0){this.bad++;this.trace(f,null);return}
  let reply
  if(this.online){
   if(this.model)this.publish()
   else this.reg[0x211]=this.panelStatus
   if(id&&(fn===3||fn===4)&&n>0&&n<=125&&addr+n<=65536){
    let r=[id,fn,n*2]
    for(let i=0;i<n;i++){let k=(addr+i)&65535,w=this.reg[k];r.push(w>>8,w&255);}
    reply=frame(r)
   }else if(fn===6&&f.length===8){
    const result=addr===0xe202||addr===0xe203?this.panelWrite(f,addr,n):this.writeRegister(addr,n)
    if(id)reply=result?frame([id,fn|128,result]):f
   }
   else if(fn===16&&n>0&&n<=123&&addr+n<=65536&&f[6]===n*2&&f.length===9+2*n){
    const clock=this.model&&addr===0x20c&&n===3
    let result=clock?this.writeClock(f):0
    for(let i=0;!clock&&i<n&&!result;i++)result=this.writeRegister(addr+i,f[i*2+7]*256+f[i*2+8])
    if(id)reply=result?frame([id,fn|128,result]):frame(f.slice(0,6))
   }
  }
  if(reply){
   if(this.nextFault==='drop'){
    this.nextFault='';this.dropped++;this.trace(f,null,'dropped');return
   }
   const fault=this.nextFault
   this.nextFault=''
   if(fault==='crc'){
    reply=reply.slice();reply[reply.length-1]^=1;this.corrupt++
   }else if(fn===3||fn===4){
    for(let i=0;i<n;i++){
     const k=(addr+i)&65535
     this.readSources.set(k,this.source(k))
     this.answered.add(k);this.lastReply[k]=this.reg[k];this.polls[k]++
    }
   }
   this.cpu.q3.push(...reply);this.cpu.rx3=500;this.responses++
   this.trace(f,reply,fault);return
  }
  this.trace(f,reply)
 }
 // Release through the same switch input the display scans. Use processor
 // timer ticks so a short click cannot disappear between emulation slices.
 // Page 38 is selected by the display itself. Hold both physical
 // contacts only on Home, and release on a page change or timeout.
 holdAutoTest(){
  const c=this.cpu
  if(c.page!==63||c.panelPin!==-1||this.panelQueue.length||c.ticks<this.keyDeadline)return false
  if([0xa3,0xa4,0xa5,0xb0].some(pin=>c.pinValue[pin]!==-1))return false
  c.panelPin=0xa5;c.panelMate=0xb0
  this.keyDeadline=c.ticks+4800
  return true
 }
 pressPanel(index){
  if(this.cpu.panelMate!==-1)return false
  const pin=[0xa3,0xa4,0xa5,0xb0][index]
  if(pin===undefined||this.cpu.pinValue[pin]!==-1||this.panelQueue.length>=6)return false
  this.panelQueue.push(pin);this.scanPanel()
  return true
 }
 scanPanel(){
  const c=this.cpu
  if(c.panelMate!==-1){
   if(c.page===63&&c.ticks<this.keyDeadline)return
   c.panelMate=-1
  }else if(c.ticks<this.keyDeadline)return
  if(c.panelPin!==-1){
   c.panelPin=-1;this.keyDeadline=c.ticks+700
  }else if(this.panelQueue.length){
   c.panelPin=this.panelQueue.shift();this.keyDeadline=c.ticks+900
  }
 }
 run(count){
  const c=this.cpu
  if(!this.model&&this.reg[0x204]!==this.history.active)this.manualFault()
  while(count>0){
   if(c.panelPin!==-1||this.panelQueue.length)this.scanPanel()
   let n=Math.min(1000,count);c.run(n);count-=n
   while(c.port3.length>=8){
    let size=c.port3[1]===16?9+c.port3[6]:8
    if(c.port3.length<size)break
    this.transact(c.port3.splice(0,size))
   }
  }
 }
}
if(typeof module!='undefined')module.exports={Bench,frame,crc}
