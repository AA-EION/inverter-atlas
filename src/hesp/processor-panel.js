'use strict'
// Simulated sensors use the bench's own full-scale ranges, not recovered
// board calibrations. The two instruction streams receive the same samples.
class ProcessorPanel{
 constructor(){
  this.groups={
   voltage:[['Grid',320,'V'],['Battery',80,'V'],['PV 1',600,'V'],['PV 2',600,'V']],
   current:[['Grid L1',100,'A'],['Battery',250,'A',-250],['PV 1',40,'A'],['PV 2',40,'A']]
  }
  this.group=document.getElementById('signalGroup')
  this.source=this.groups.voltage
  this.status=document.getElementById('processorStatus')
  this.tbody=document.getElementById('signalRows')
  this.sliders=this.source.map(([name,max,unit],i)=>{
   const row=this.tbody.insertRow()
   row.insertCell().textContent=name+' · '+max+' '+unit
   const slider=document.createElement('input')
   slider.type='range';slider.min='0';slider.max='4095';slider.step='1';slider.value='0'
   slider.id='sample'+i;slider.setAttribute('aria-label',name+' ADC counts')
   row.insertCell().append(slider)
   for(let j=0;j<3;j++)row.insertCell()
   return slider
  })
  this.manual=document.getElementById('adcManual')
  this.clock=document.getElementById('mcuClock')
  this.runButton=document.getElementById('mcuReset')
  const el=id=>document.getElementById(id)
  this.mode=el('calMode');this.pin=el('bootPin');this.trim=el('gridTrim')
  this.files={};this.loadToken={main:0,grid:0,memory:0}
  this.mode.onchange=()=>{
   for(const [id,value] of [['calStrict','strict'],['calModel','model'],['calFiles','capture']])el(id).hidden=this.mode.value!==value
   el('calPin').hidden=this.mode.value==='strict'
   this.start()
  }
  this.pin.onchange=this.trim.onchange=()=>this.start()
  el('clearOTP').onclick=()=>{
   for(const chip of ['main','grid']){this.loadToken[chip]++;el(chip+'OTP').value=''}
   delete this.files.main;delete this.files.grid;el('otpMessage').textContent='Chip files cleared.';this.start()
  }
  el('clearMemory').onclick=()=>{
   this.loadToken.memory++;el('memoryOTP').value='';delete this.files.memory
   el('memoryMessage').textContent='Memory disconnected.';this.start()
  }
  for(const chip of ['main','grid','memory']){
   const isMemory=chip==='memory'
   const input=el(chip+'OTP')
   input.onchange=async()=>{
    const file=input.files[0],token=++this.loadToken[chip]
    delete this.files[chip]
    const message=el(isMemory?'memoryMessage':'otpMessage')
    message.textContent='Reading '+chip+' chip data…'
    this.start()
    if(!file){message.textContent='';return}
    try{
     if(isMemory?file.size>65536:file.size!==(chip==='main'?4096:2048))throw Error('Wrong file size for the '+chip+' chip.')
     const bytes=await file.arrayBuffer()
     if(token!==this.loadToken[chip])return
     this.files[chip]=isMemory?processors.readMemory(bytes):processors.readOTP(chip,bytes)
     message.textContent='Loaded '+chip+' data for this session.'
    }catch(error){
     if(token!==this.loadToken[chip])return
     input.value='';message.textContent=error.message
    }
    this.start()
   }
  }
  this.runButton.onclick=()=>this.start()
  this.clock.onchange=()=>this.start()
  this.group.onchange=()=>{
   this.manual.checked=false
   this.source=this.groups[this.group.value]
   this.source.forEach(([name,max,unit,min=0],i)=>{
    this.tbody.rows[i].cells[0].textContent=name+' · '+(min<0?'±':'')+max+' '+unit
    this.sliders[i].setAttribute('aria-label',name+' ADC counts')
   })
   this.refresh(this.regs,true)
  }
  this.manual.onchange=()=>this.refresh(this.regs,true)
  for(const slider of this.sliders)slider.oninput=()=>this.refresh(this.regs,true)
  this.start()
 }
 start(){
  const choice=this.mode.value
  for(const field of [this.pin,this.trim]){
   if(choice==='strict'||(field===this.trim&&choice!=='model'))continue
   if(field.value===''||!field.checkValidity())field.value=field.defaultValue
  }
  for(const chip of ['main','grid']){
   const otp=this.files[chip],mode=choice==='capture'&&!otp?'strict':choice
   const limit=mode==='strict'?500000:chip==='main'?3800000:200000
   this[chip]=processors.boot(chip,limit,{mode,otp,memory:this.files.memory,gridOffset:+this.trim.value,
    pin:mode==='strict'?0:+this.pin.value/100,oscillator:chip==='grid'||this.clock.checked})
  }
  const main=this.main,grid=this.grid
  this.unit=main.ram.has(0x9000)?new SamplingUnit(main):null
  this.status.textContent=choice==='strict'?(this.unit?'Paused at calibration':'Sampling inactive'):choice==='model'?'Estimated calibration · Startup only':'Local data · Startup only'
  const a=processors.report(main),b=processors.report(grid)
  document.getElementById('pinReadout').textContent=[
   a.adcReads?'Main '+a.converted+' counts · '+a.adcReads+' reads'+(a.startupReading!==undefined?' · Firmware result '+a.startupReading:''):'Main input unread',
   b.calibrationWords&&b.polls?'Grid test '+b.converted+' counts':'Grid test unavailable'
  ].join('   /   ')
  document.getElementById('mainTrace').textContent=this.summary(main)
  document.getElementById('gridTrace').textContent=this.summary(grid)
  document.getElementById('bootLog').textContent=[main,grid].map(m=>{
   const r=processors.report(m)
   return r.image.toUpperCase()+'   '+r.entry+' → '+r.stop+'   '+r.reason+'\n'+r.distinct+' distinct addresses · '+r.initializationWords+' initialized words · '+r.clockLocks+' clock locks\n'+
    r.mode+' · '+r.calibrationWords+' distinct calibration words'+
    (r.tasks.length?'\n'+r.tasks.map(t=>'Math task 8   '+t.entry+' → '+t.last+' · '+t.steps+' steps · '+(t.completed?'completed':'interrupted')).join('\n'):'')+
    (r.timedTasks?'\nMath task 7 · '+r.timedTasks+' timed runs':'')+
    (r.polls?'\nGrid polling loop · '+r.polls+' visits':'')+
    (r.serial?.starts?'\nTwo-wire bus · GPIO 91 / 92 · '+r.serial.addresses.join(', ')+
     (r.serial.capacity?' · '+r.serial.capacity+' bytes connected · '+r.serial.reads+' bytes read · '+r.serial.writes+' bytes written to copy':' · disconnected')+
     ' · '+r.serial.noReply+' unanswered requests':'')+
    '\nLast addresses   '+r.lastPCs.join(' ')
  }).join('\n\n')
  this.refresh(this.regs,true)
 }
 summary(m){
  const where=m.missing===0x703b4?'ADC calibration missing':m.missing===0x3d7c80?'Factory routine missing':!m.clock.oscillator?'Waiting for clock lock':m.reason
  const r=processors.report(m)
  const progress=r.polls?'Polling loop · ':r.tasks[0]?.completed?'Math task 8 complete · ':''
  const stop=where==='Instruction budget reached'?'Step limit':where
  return m.steps.toLocaleString('en-US')+' steps · '+progress+stop
 }
 refresh(r,run){
  this.regs=r
  const unit=this.unit,manual=this.manual.checked
  const live=!r?[0,0,0,0]:this.group.value==='current'?
   [r[0x214]/10,(r[0x102]<<16>>16)/10,r[0x108]/10,r[0x110]/10]:
   [(r[0x213]+r[0x22a])/10,r[0x101]/10,r[0x107],r[0x10f]]
  for(const slider of this.sliders)slider.disabled=!manual||!unit
  if(!unit){
   for(const row of this.tbody.rows)for(let j=2;j<5;j++)row.cells[j].textContent='—'
   document.getElementById('mcuOutput').textContent='Enable the oscillator and restart the processors to load the sampling code.'
   return
  }
  if(!r||!run)return
  const raw=this.source.map(([,max,,min=0],i)=>{
   if(!manual)this.sliders[i].value=String(Math.round(Math.max(0,Math.min(1,(live[i]-min)/(max-min)))*4095))
   return +this.sliders[i].value
  })
  const signals=raw.map((n,i)=>{
   const [,max,,min=0]=this.source[i]
   return min+n*(max-min)/4095
  })
  this.averages=processors.adc(this.main,raw,[0,0])
  const slot=unit.sample(raw[0],raw[1],signals)
  this.raw=raw
  for(let j=0;j<4;j++){
   const cells=this.tbody.rows[j].cells
   cells[2].textContent=signals[j].toFixed(2)+' '+this.source[j][2]
   cells[3].textContent=String(raw[j])
   cells[4].textContent=String(unit.output[j])
  }
  document.getElementById('mcuOutput').textContent='C28x pair averages   '+this.averages.join(' / ')+' counts   ·   CLA task '+unit.task+'   '+unit.count+' runs'+(unit.six?'   ·   Task counter '+unit.read(0x14b6):'   ·   GPIO 37 / 36   '+(slot>>1)+' / '+(slot&1))
 }
 capture(){
  return {main:processors.report(this.main),grid:processors.report(this.grid),
   group:this.group.value,manual:this.manual.checked,samples:this.unit?.count||0,inputs:this.unit?this.raw:null,averages:this.unit?this.averages:null,outputs:this.unit?.output}
 }
}
