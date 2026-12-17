'use strict'
// Stateful, idealized electrical peer for the display. All quantities here
// belong to the software fixture. This file has no access to the display CPU.
const HistoryStore=typeof module==='undefined'?BenchHistory:require('./history')
const GridEngine=typeof module==='undefined'?GridMonitor:require('./grid').GridMonitor
const nameplate=(typeof module==='undefined'?firmwareSet:require('./release')).rating
const versionWords=(typeof module==='undefined'?processors:require('./mcu')).identity()
const modelSettings = {
  0xe037:['Grid mode','Unspecified','On grid','UPS only','Home load','AC coupling'],
  0xe039:['Solar priority','Load','Battery','Grid'],
  0xe20f:['Grid charging','Off','On'],
  0xe42a:['Battery use','Standby','UPS load','Home load','Sell surplus'],
  0xe204:['Output priority','Off grid','Hybrid']
}
// Word units follow Battery Manage pages 19 and 81. Defaults belong to the fixture.
const batteryWords={
 0xe00f:['outageReserve','Outage cutoff',1],0xe01d:['chargeStop','Stop charging',1],
 0xe01e:['lowWarning','Low charge warning',1],0xe01f:['reserve','Hybrid stop',1],
 0xe020:['restart','Restart discharge',1],0xe021:['dischargeA','Max discharge',10],
 0xe20a:['chargeA','Max charge',10],0xe205:['gridChargeA','Max grid charge',10],
 0xe215:['batteryPort','Battery interface',1]
}
const scheduleWords={0xe02c:'Timed charging',0xe033:'Timed discharge',0xe04d:'Charge sources',0xe225:'Weekdays'}
for(let i=0;i<6;i++){
 const start=0xe026+2*i+(i>=3?1:0)
 const name=(i<3?'Charge ':'Discharge ')+(i%3+1)
 scheduleWords[start]=name+' start'
 scheduleWords[start+1]=name+' end'
 scheduleWords[0xe03b+i]=name+' stop SOC'
 scheduleWords[0xe041+i]=name+' stop voltage'
 scheduleWords[(i<3?0xe04a:0xe047)+i%3]=name+' power'
}
const situations = {
 reserve50:{sun:0,demand:2000,soc:55,reserve:50,restart:55,limit:6000},
 freq:{sun:2500,demand:2100,soc:66,hz:46},
 heat:{sun:3400,demand:1700,soc:64,temp:85},
 comms:{sun:1450,demand:3400,soc:82,bms:false},
 dip:{sun:650,demand:3000,soc:66,volts:190},
 high:{sun:4000,demand:2400,soc:66,volts:270},
 normal:{sun:5200,demand:2800,soc:68},
 dark:{sun:0,demand:2100,soc:68},
 low:{sun:0,demand:2200,soc:19},
 out:{sun:650,demand:3250,soc:68,grid:false},
 support:{sun:14000,demand:8000,soc:100,limit:6000},
 surge:{sun:14000,demand:8000,soc:100,limit:6000,grid:false},
 stuck:{sun:3500,demand:2800,soc:65,grid:false,relay:'stuck'},
 full:{sun:8400,demand:1800,soc:100}
}
// Ideal, independent load and battery contactors. A welded contact is
// reported separately from the command. No physical connections are made.
class Contactor{
 constructor(){this.closed=true;this.want=true;this.elapsed=0;this.left=0;this.label='Closed'}
 sync(want,mode,open,close){
  if(this.want!==want){this.elapsed=0;this.want=want}
  const delay=(want?close:open)/1000
  if(mode!=='auto')this.closed=mode==='stuck'
  else if(this.elapsed+1e-8>=delay)this.closed=want
  this.left=0
  if(this.closed===want||mode!=='auto')this.elapsed=0
  else this.left=delay-this.elapsed
  this.label=mode==='stuck'?'Stuck closed':mode==='open'?'Failed open':this.left?(want?'Closing':'Opening'):this.closed?'Closed':'Open'
 }
}
class Inverter {
 constructor(name='normal',history=new HistoryStore()){
  this.history=history
  this.clockBase=Date.UTC(2026,0,1,12);this.elapsed=0;this.days=[];this.lifetime=this.emptyDay();this.totals=this.emptyDay()
  this.settings={0xe200:1,0xe037:1,0xe039:0,0xe20f:0,0xe42a:1,0xe204:1,0xe400:3000,0xe21d:nameplate}
  this.weekOffset=0
  this.schedule=Object.fromEntries(Object.keys(scheduleWords).map(k=>[k,0]))
  this.monitor=new GridEngine()
  this.events=[];this.eventKey=''
  this.reset(name)
 }
 reset(name){
  const cfg={grid:true,volts:230,hz:50,openMs:40,closeMs:120,outputRelay:'auto',batteryRelay:'auto',outputOpen:30,outputClose:100,batteryOpen:20,batteryClose:150,pv:true,bms:true,batteryPort:1,batteryTemp:25,chargeStop:100,lowWarning:25,chargeA:100,gridChargeA:40,dischargeA:200,temp:25,limit:nameplate,acAmps:0,storageW:4000,reserve:20,restart:25,outageReserve:20,battery:true,relay:'auto',enabled:true,split:50,...situations[name]}
  if(name==='reserve50'){
   this.schedule[0xe02c]=this.schedule[0xe033]=0
   Object.assign(this.settings,{0xe037:1,0xe039:0,0xe20f:0,0xe42a:2,0xe204:1,0xe400:3000,0xe21d:6000})
  }
  // The paired scenarios vary grid availability without overriding saved
  // power limits, mode, or schedules.
  this.monitor.hybrid=!!this.settings[0xe204]
  this.input=cfg
  this.solar=[{volts:320,watts:0},{volts:280,watts:0}]
  this.setSolarTotal(cfg.sun)
  this.capacity=10000;this.wh=cfg.soc*this.capacity/100
  this.load=new Contactor();this.pack=new Contactor();this.depleted=false;this.gridHold=false;this.seconds=0
  this.monitor.reset();this.monitor.update(cfg);this.lastCommand='';this.writes=0
  this.events=[];this.eventKey=''
  this.refresh()
 }
 emptyDay(){return {pv:0,charge:0,discharge:0,served:0,fromGrid:0,gridCharge:0,sold:0,missing:0}}
 setClock(words){
  const [a,b,c]=words
  const parts=[2000+(a>>8),(a&255)-1,b>>8,b&255,c>>8,c&255]
  const date=new Date(Date.UTC(...parts))
  if(parts[0]>2099||date.getUTCFullYear()!==parts[0]||date.getUTCMonth()!==parts[1]||
    date.getUTCDate()!==parts[2]||parts[3]>23||parts[4]>59||parts[5]>59)return false
  // Keep elapsed time and accumulated energy independent of calendar edits.
  this.clockBase=date.getTime()-Math.floor(this.elapsed)*1000
  this.refresh()
  this.lastCommand='Clock · '+date.toISOString().slice(0,19).replace('T',' ')
  this.writes++
  return true
 }
 get timeSeconds(){return this.clockBase/1000+this.elapsed}
 get weekday(){return (Math.floor(this.timeSeconds/86400)+3+this.weekOffset)%7+1}
 // Page 16 sends HH:MM byte pairs. Resolve a schedule in simulated time,
 // retaining the start day's enable bit through an overnight interval.
 windows(){
  const w=this.schedule,now=this.timeSeconds%86400,day=this.weekday-1
  const result={next:Infinity}
  const seconds=x=>(x>>8)*3600+(x&255)*60
  for(let i=0;i<6;i++){
   const charge=i<3,kind=charge?'charge':'discharge'
   if(!w[charge?0xe02c:0xe033])continue
   const k=0xe026+2*i+(charge?0:1)
   const start=seconds(w[k]),end=seconds(w[k+1])
   if(start===end)continue
   for(const edge of [start,end])if(edge>now+1e-7)result.next=Math.min(result.next,edge-now)
   const overnight=end<start
   if(overnight?(now<start&&now>=end):(now<start||now>=end))continue
   const startDay=overnight&&now<end?(day+6)%7:day
   if(!(w[0xe225]&(1<<startDay))||result[kind])continue
   const index=i%3
   if(charge&&!(w[0xe04d]&(1<<(2*index))))continue
   result[kind]={index:index+1,soc:w[0xe03b+i],power:w[(charge?0xe04a:0xe047)+index]}
  }
  return result
 }
 clockWords(){
  const d=new Date(this.clockBase+Math.floor(this.elapsed)*1000)
  return [((d.getUTCFullYear()-2000)<<8)+d.getUTCMonth()+1,d.getUTCDate()*256+d.getUTCHours(),d.getUTCMinutes()*256+d.getUTCSeconds()]
 }
 get soc(){return this.wh*100/this.capacity}
 setSolarTotal(value){
  const [a,b]=this.solar
  const maxA=Math.floor(40*a.volts),maxB=Math.floor(40*b.volts)
  const total=Math.max(0,Math.min(14000,maxA+maxB,Math.round(value)))
  a.watts=Math.min(maxA,Math.max(total-maxB,Math.round(.6*total)))
  b.watts=total-a.watts
  this.input.sun=total
 }
 solarValue(key){
  const panel=this.solar[Number(key[2])-1]
  if(key.endsWith('V'))return panel.volts
  if(key.endsWith('A'))return panel.volts?panel.watts/panel.volts:0
  return panel.watts
 }
 setSolar(key,value){
  const index=Number(key[2])-1,panel=this.solar[index]
  const amps=this.solarValue(key.slice(0,3)+'A')
  if(key.endsWith('V'))panel.volts=Math.round(Math.min(600,Math.max(0,value))*10)/10
  const watts=key.endsWith('W')?value:panel.volts*(key.endsWith('A')?value:amps)
  const other=this.solar[1-index].watts
  panel.watts=Math.max(0,Math.min(14000-other,Math.floor(40*panel.volts),Math.round(watts)))
  this.input.sun=other+panel.watts
 }
 set(key,value){
  if(key==='sun')this.setSolarTotal(value)
  else if(/^pv[12][VAW]$/.test(key))this.setSolar(key,value)
  else if(key==='capacity'){const soc=this.soc;this.capacity=value;this.wh=value*soc/100}
  else if(key==='soc')this.wh=Math.max(0,Math.min(100,value))*this.capacity/100
  else if(key==='reserve'){
   this.input.reserve=value
   this.input.restart=Math.max(this.input.restart,value+5)
  }else if(key==='restart')this.input.restart=Math.max(this.input.reserve+5,value)
  else this.input[key]=value
  this.monitor.update(this.input)
  this.refresh()
 }
 refresh(){
  // Hybrid stop and restart are separate from the islanded test cutoff.
  if(this.soc<=this.input.reserve+1e-8)this.gridHold=true
  else if(this.soc>=this.input.restart-1e-8)this.gridHold=false
  // Keep an islanded load disconnected until the store has recharged by
  // five percentage points, avoiding oscillation at the reserve threshold.
  if((this.monitor.closed&&this.monitor.command)||this.soc>=Math.min(100,this.input.outageReserve+5)-1e-8)this.depleted=false
  else if(this.soc<=this.input.outageReserve+1e-8)this.depleted=true
  const s=this.input
  this.pack.sync(s.enabled&&s.battery&&s.bms&&s.temp<80,s.batteryRelay,s.batteryOpen,s.batteryClose)
  const preview=this.solve()
  this.load.sync(preview.wantOutput,s.outputRelay,s.outputOpen,s.outputClose)
  this.flow=this.solve()
  const f=this.flow,g=this.monitor
  if(!g.reason&&f.alarm!==this.history.active)this.history.observe(f.alarm,this.clockWords())
  const key=[f.state,f.alarm,f.relay,f.output,this.load.label,this.pack.label,g.id,g.command].join('/')
  if(key!==this.eventKey){
   this.events.push({at:this.seconds,state:f.state,alarm:f.alarm,relay:f.relay,output:f.output,load:this.load.label,pack:this.pack.label,profile:g.id,command:g.command})
   if(this.events.length>120)this.events.shift()
   this.eventKey=key
  }
 }
 setting(address,value){
  if(!Number.isInteger(value)||value<0||value>65535)return false
  const values=modelSettings[address]
  if(this.monitor.configure(address,value)){
   if([0xe432,0xe433,0xe42d].includes(address)||(address>=0xe404&&address<0xe424&&(address-0xe404)%4===3))return false
   this.lastCommand='Grid '+address.toString(16).toUpperCase()+' = '+value
  }else if(address===0xe200){
   if(value<1||value>254)return false
   this.settings[address]=value
   this.lastCommand='Display link address · '+value
  }else if(address===0xe224){
   if(value<1||value>7)return false
   this.weekOffset=(this.weekOffset+value-this.weekday+7)%7
   this.lastCommand='Weekday · '+value
  }else if(address in scheduleWords){
   this.schedule[address]=value
   if(address>=0xe041&&address<=0xe046)return false
   this.lastCommand=scheduleWords[address]+' · '+value
  }else if(address in batteryWords){
   const [key,label,scale]=batteryWords[address]
   if(address===0xe215&&value>2)return false
   if([0xe00f,0xe01d,0xe01e,0xe01f,0xe020].includes(address)&&(!this.input.batteryPort||value>100))return false
   if(address===0xe01f||address===0xe020){
    const stop=address===0xe01f
    if(value<1||(stop?value>this.input.restart-5:value<this.input.reserve+5))return false
   }
   this.input[key]=value/scale
   this.lastCommand=label+' · '+(address===0xe215?['Disabled','RS485','CAN'][value]:value/scale+(scale===10?' A':'%'))
  }else if(address===0xe400||address===0xe21d){
   this.settings[address]=value;this.lastCommand=(address===0xe400?'Sell':'Buy')+' limit · '+value+' W'
  }else if(values&&value<values.length-1){
   this.settings[address]=value
   if(address===0xe204)this.monitor.hybrid=!!value
   this.lastCommand=values[0]+' · '+values[value+1]
  }else return false
  this.writes++
  this.monitor.update(this.input);this.refresh()
  return true
 }
 solve(){
  const s=this.input,settings=this.settings,g=this.monitor
  const stuck=s.relay==='stuck'&&!g.command
  const contact=g.closed&&g.command&&!stuck&&!g.reason&&s.grid&&s.volts>=.2
  // The inverter supplies AC to the load and to the grid through one
  // conversion stage. Imported bypass power never uses that stage.
  const legV=Math.round(s.volts*5)/10
  const phaseShare=Math.max(s.split,100-s.split)/100
  const perLeg=s.acAmps?Math.floor((contact?legV:115)*s.acAmps):Infinity
  const acLimit=Math.min(s.limit,Math.floor(perLeg/phaseShare))
  const overload=!contact&&s.outputRelay!=='open'&&s.demand>acLimit,hot=s.temp>=80
  const usable=s.enabled&&!stuck&&!overload&&!hot&&!g.reason
  const window=this.windows(),timed=contact&&window.discharge
  const floor=this.capacity*(contact?Math.max(s.reserve,timed?.soc||0):s.outageReserve)/100
  const canDischarge=this.pack.closed&&s.battery&&s.bms&&!(contact?this.gridHold:this.depleted)&&this.wh>floor+1e-6
  const canCharge=this.pack.closed&&s.battery&&s.bms&&this.wh<this.capacity*s.chargeStop/100-1e-6
  // Conservative whole-watt caps from the same terminal-voltage curve used below.
  const volts=46+this.soc*.09
  const chargeWatts=amps=>Math.floor(amps*Math.floor(volts*10)/10)
  const dischargeWatts=Math.floor(s.dischargeA*Math.floor(10*volts/(1+.00024*s.dischargeA))/10)
  const storeLimit=canCharge?Math.min(s.storageW,chargeWatts(s.chargeA)):0
  const chargeTarget=Math.min(s.chargeStop,window.charge?.soc??100)*this.capacity/100
  const gridCharging=contact&&storeLimit>0&&s.gridChargeA>0&&!!settings[0xe20f]&&this.wh<chargeTarget-1e-6&&
    (!this.schedule[0xe02c]||!!window.charge?.power)
  const timedLimit=contact&&this.schedule[0xe033]?timed?.power||0:Infinity
  const dischargeLimit=canDischarge&&(!contact||(!gridCharging&&settings[0xe42a]!==0))?Math.min(s.storageW,dischargeWatts,timedLimit):0
  const exportAllowed=contact&&settings[0xe037]===1&&settings[0xe204]===1
  const available=usable&&s.pv?s.sun:0
  // Even during a deep dip before a timed trip, never wrap a current
  // word. Each phase uses tenths of an amp, with signed 16-bit headroom.
  const lineLimit=Math.floor(Math.floor(3276.7*legV)/phaseShare)
  const importCap=contact?Math.min(settings[0xe21d],lineLimit):0
  const localCapacity=Math.min(acLimit,available+dischargeLimit)
  const starved=usable&&s.outputRelay!=='open'&&((contact&&s.demand>lineLimit)||s.demand>localCapacity+importCap)
  // A disconnected output drops the whole test load. PV can still charge storage.
  const wantOutput=usable&&!starved&&(contact||available>0||canDischarge)
  const output=wantOutput&&this.load.closed
  const served=output?s.demand:0
  const priority=contact?settings[0xe039]:0
  let left=available
  function take(max){const w=Math.min(left,max);left-=w;return w}
  let pvCharge=priority===1?take(Math.min(storeLimit,Math.max(0,available+importCap-served))):0
  // A separate DC charging path can use surplus PV. Reserve the AC
  // capacity needed for the load before allowing any export.
  const localDemand=Math.min(served,acLimit)
  const direct=take(localDemand)
  const sellRoom=starved?0:Math.min(lineLimit,settings[0xe400],acLimit-localDemand)
  let sell=exportAllowed&&priority===2?take(sellRoom):0
  if(priority!==1)pvCharge=take(storeLimit)
  if(exportAllowed&&priority!==2)sell=take(sellRoom)
  const pv=available-left
  const discharge=pvCharge?0:Math.min(localDemand-direct,dischargeLimit)
  const fromGrid=served-direct-discharge
  const gridCharge=usable&&gridCharging&&!starved&&!sell?Math.min(acLimit,window.charge?.power??Infinity,chargeWatts(s.gridChargeA),storeLimit-pvCharge,Math.max(0,importCap-fromGrid)):0
  const charge=pvCharge+gridCharge
  const grid=fromGrid+gridCharge-sell
  const battery=discharge-charge
  const batteryV=s.battery&&this.pack.closed?Math.round((46+this.soc*.09-battery*.00024)*10)/10:0
  const outputV=output?(contact?legV:115):0
  const alarm=g.reason?0:stuck?26:!s.enabled?0:overload?14:hot?20:!s.battery?3:!s.bms?58:g.trip|| (starved?(!canDischarge?4:14):0)
  const state=g.reason?'Test suspended':stuck?'Relay fault':!s.enabled?'Off':overload?'Overload':hot?'Overtemperature':
   s.outputRelay==='open'?'Output open':starved?'Load disconnected':g.recovering?'Reconnecting':
   s.relay==='open'?'Grid relay open':!contact?'Island mode':sell?'Exporting':grid>0?'Grid support':'Solar supply'
  return {acLimit,acOutput:direct+discharge+sell,window,floor,chargeTarget,lowCharge:s.battery&&!!s.batteryPort&&s.bms&&this.soc<=s.lowWarning,wantOutput,pv,unused:s.sun-pv,served,missing:s.demand-served,fromGrid,gridCharge,charge,discharge,sold:sell,
    grid,battery,batteryV,outputV,contact,output,alarm,state,relay:g.reason?'Unknown':s.relay==='stuck'?'Stuck closed':s.relay==='open'?'Failed open':g.command!==g.closed?(g.closed?'Opening':'Closing'):g.closed?'Closed':'Open'}
 }
 advance(dt){
  if(!Number.isFinite(dt)||dt<0||dt>86400)throw Error('Invalid test interval')
  if(this.monitor.reason)return
  while(dt>1e-8){
   const f=this.solve(),floor=f.floor
   const restart=f.contact&&this.gridHold?this.capacity*this.input.restart/100:
    this.depleted?Math.min(this.capacity,(this.input.outageReserve+5)*this.capacity/100):this.capacity
   const top=Math.min(restart,this.capacity*this.input.chargeStop/100,f.gridCharge?f.chargeTarget:Infinity)
   const toLimit=f.charge?(top-this.wh)*3600/f.charge:f.discharge?(this.wh-floor)*3600/f.discharge:Infinity
   const midnight=86400-this.timeSeconds%86400
   const capped=f.discharge&&f.discharge<this.input.storageW&&f.discharge<this.input.demand
   const span=Math.min(dt,f.window.next,capped?10:Infinity,toLimit,this.monitor.next(this.input),this.load.left||Infinity,this.pack.left||Infinity,midnight)
   if(!(span>0))throw Error('No progress in virtual clock')
   this.wh=Math.min(this.capacity,Math.max(0,this.wh-f.battery*span/3600))
   for(const k of Object.keys(this.totals)){
    const energy=f[k]*span/3600
    this.totals[k]+=energy;this.lifetime[k]+=energy
   }
   this.seconds+=span;this.elapsed+=span;dt-=span
   if(span===midnight){
    this.days.unshift(this.totals);if(this.days.length>7)this.days.pop()
    this.totals=this.emptyDay()
   }
   this.pack.elapsed+=span;this.load.elapsed+=span;this.monitor.advance(this.input,span);this.refresh()
  }
  this.refresh()
 }
 // Publish only modeled fields. The original code still has to poll them,
 // parse the response and choose what to render.
 publish(r,sources){
  const f=this.flow,s=this.input
  const put=(a,n)=>{r[a]=Math.round(n)&65535;sources?.add(a)}
  // The MCU2 bridge is inferred from the grid packet and display format.
  put(0xe118,s.limit/100)
  put(0xa,versionWords.minor);put(0x14,versionWords.major);put(0x15,versionWords.grid)
  for(const [k,v] of Object.entries(this.settings))put(+k,v)
  put(0xe224,this.weekday)
  for(const [a,value] of Object.entries(this.schedule))put(+a,value)
  for(const [a,[key,,scale]] of Object.entries(batteryWords))put(+a,s[key]*scale)
  for(let a=0xe404;a<=0xe424;a++)r[a]=0
  for(const [k,v] of Object.entries(this.monitor.words))put(+k,v)
  this.history.publish(r)
  this.clockWords().forEach((w,i)=>put(0x20c+i,w))
  if(this.monitor.reason)return
  const gridV=s.grid?Math.round(s.volts*5)/10:0, hz=gridV?s.hz:0
  put(0x100,s.battery?this.soc:0);put(0x101,f.batteryV*10)
  put(0x102,f.batteryV?f.battery*10/f.batteryV:0)
  put(0x10b,f.charge?1:0);put(0x10e,f.charge)
  const pv1=s.sun?Math.round(f.pv*this.solar[0].watts/s.sun):0
  for(const [j,p,a] of [[0,pv1,0x107],[1,f.pv-pv1,0x10f]]){
   const panel=this.solar[j],v=panel.watts&&s.pv&&s.enabled?panel.volts:0
   put(a,v*10);put(a+1,v?10*p/v:0);put(a+2,p)
  }
  const split=p=>[Math.round(p*s.split/100),p-Math.round(p*s.split/100)]
  const load=split(f.served),mains=split(f.grid)
  for(let i=0;i<2;i++){
   const amps=f.outputV?load[i]/f.outputV:0
   put(i?0x22a:0x213,gridV*10);put(i?0x238:0x214,gridV?Math.abs(mains[i])*10/gridV:0)
   put(0x23a+i,mains[i]);put(0x23d+i,Math.abs(mains[i]))
   put(i?0x22c:0x216,10*f.outputV);put(i?0x22e:0x217,10*amps)
   put(i?0x230:0x219,10*amps);put(i?0x232:0x21b,load[i]);put(i?0x234:0x21c,load[i])
   put(i?0x236:0x21f,load[i]*200/s.limit)
   r[0x240+i]=0 // Separate home-load meter is absent.
  }
  put(0x215,hz*100);put(0x218,f.output?(f.contact?hz:50)*100:0)
  put(0x21e,f.batteryV?f.gridCharge*10/f.batteryV:0);put(0x21a,f.output?100:0)
  put(0x204,f.alarm)
  // Operating state 2 selects steady AC, 4 and 5 pulse the inverter lamp.
  const bypass=f.served>0&&f.fromGrid===f.served
  put(0x210,!s.enabled?9:!f.output?10:bypass?2:f.grid>0?4:5)
  // The HMI checks the top bit of the second DF5C block word for full.
  put(0xdf5d,s.enabled&&s.battery&&this.pack.closed&&this.soc>=100-1e-8?0x8000:0)
  put(0x208,(f.pv?32:0)|(f.charge?1:f.discharge?2:0)|(f.grid>0?4:f.grid<0?8:0)|(f.served?64:0))
  put(0xdf5c,(f.pv?1:0)|(f.contact?8:0))
  put(0x200,s.battery?0:4);put(0x220,s.temp*10);put(0x221,s.temp*10);put(0x222,s.temp*10);put(0x223,s.temp*10)
  put(0x103,s.battery?s.batteryTemp:0)
  // Daily and cumulative energy are in 100 Wh counts. The display firmware
  // reads totals low word first and converts to whole kWh for page 9.
  const count=(wh,max)=>Math.min(max,Math.floor((wh+1e-7)/100))
  const series=['pv','charge','discharge','gridCharge','served','fromGrid']
  for(let j=0;j<series.length;j++){
   for(let i=0;i<7;i++)put(0xf000+7*j+i,count(this.days[i]?.[series[j]]||0,65535))
  }
  for(const [a,k] of [[0xf04d,'charge'],[0xf04e,'discharge'],[0xf02f,'pv'],[0xf030,'served'],[0xf04c,'gridCharge'],[0xf03d,'fromGrid'],[0xf02c,'sold']]){
   put(a,count(this.totals[k],65535))
  }
  for(const [a,k] of [[0xf050,'charge'],[0xf052,'discharge'],[0xf038,'pv'],[0xf03a,'served'],[0xf054,'gridCharge'],[0xf048,'fromGrid'],[0xf032,'sold']]){
   const units=count(this.lifetime[k],0xffffffff)
   put(a,units&65535);put(a+1,units>>>16)
  }
 }
}
if(typeof module!=='undefined')module.exports={Inverter,situations,modelSettings,batteryWords,scheduleWords}
