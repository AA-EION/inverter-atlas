'use strict'
;(()=>{
const $=id=>document.getElementById(id),hex=(v,n=4)=>v.toString(16).toUpperCase().padStart(n,'0')
let more=false,files,screenView,bench,playing=false,tab='Solar',reg=defaults(),historyLog=[],lastDraw=0,error=false
const required=['T5L51.bin','22_Config.bin','13TouchFile.bin','14ShowFile.bin','23background.icl','42.icl']
const inputPins=[0xa3,0xa4,0xa5,0xb0],outputPins=[0x80,0xa6,0xa7,0xb1]
const pinName=k=>'P'+((k-128)>>4)+'.'+(k&7)
const level=k=>k?'High':'Low'
const text=(id,value)=>{if($(id).textContent!==String(value))$(id).textContent=value}
// All environment controls terminate at the Modbus peer, never in display RAM.
let linked=true,plant=new Inverter(),category='Grid',lastTime=0,seenTable=''
const six=firmwareSet.six
$('rating').value=six?'6':'12'
text('releaseCaption',firmwareSet.version)
$('rating').onchange=()=>{location.hash=$('rating').value+'kw';location.reload()}
const processorPanel=new ProcessorPanel()
const originalHint=$('hint').textContent
// The app and the HTML page share the same in-memory format. Persist only
// the controller's fault ring, separately from the disposable screen state.
let panelStorage
const faultStore=plant.history,storageKey=six?'firmware-bench.history.53416.v1':'firmware-bench.history.53427.v1'
let faultStorage='Local storage',lastHistoryRevision=-1,goToFaults=false
const nativeStore=window.webkit?.messageHandlers?.[six?'faultMemory6':'faultMemory']
try{
 const saved=nativeStore?(window.savedFaults?atob(window.savedFaults):null):localStorage.getItem(storageKey)
 if(saved&&!faultStore.restore(JSON.parse(saved)))faultStorage='Invalid saved history ignored'
}catch{faultStorage='Session only'}
faultStore.onChange=h=>{
 try{
  const json=JSON.stringify(h.save())
  if(nativeStore)nativeStore.postMessage(json)
  else localStorage.setItem(storageKey,json)
  faultStorage='Stored locally'
 }catch{faultStorage='Session only'}
 log('HISTORY  '+h.last)
 if(bench&&!linked)h.publish(bench.reg)
 showFaults()
}
function showFaults(){
 if(lastHistoryRevision===faultStore.revision)return
 lastHistoryRevision=faultStore.revision
 const h=faultStore
 text('faultCounter',h.count+' / 32 saved')
 text('faultHint',(h.last||'No new faults this session')+' · '+faultStorage)
 $('eraseFaults').disabled=!h.count
 const tbody=$('faultRows');tbody.replaceChildren()
 if(!h.count){
  const cell=tbody.insertRow().insertCell();cell.colSpan=3
  cell.textContent='No saved faults. Try a voltage dip, wait for code 50 and restore the grid.'
 }
 for(const row of h.list()){
  const tr=tbody.insertRow()
  for(const v of [String(row.code).padStart(2,'0'),row.time,'Page '+row.page+' · Row '+row.row])tr.insertCell().textContent=v
 }
}
function openFaults(){
 if(!bench||!playing||error){text('navigateNote','Start or resume the display first.');return}
 const p=bench.cpu.page
 if(p===11){
  text('navigateNote','Historical Fault is open. Use the arrows below the records to change pages.')
  $('glass').scrollIntoView?.({block:'nearest'});return
 }
 // Follow original touch controls only. Never write a page number to the display.
 const buttons=screenView.touches[p]||[]
 const tab=buttons.find(t=>t.addr===0xb857&&t.val===4)
 const history=buttons.find(t=>t.addr===0xb828&&t.val===2)
 if(!tab&&!history){text('navigateNote','Return to Home on the display, then open Historical Fault.');return}
 goToFaults=tab?false:bench.cpu.n+180000000
 touch(tab||history)
 text('navigateNote','Opening History on the touchscreen…')
 $('glass').scrollIntoView?.({block:'nearest'})
}
function checkNavigation(){
 if(!bench)return
 const c=bench.cpu
 if(goToFaults){
  if(c.n>goToFaults){goToFaults=false;text('navigateNote','Return to Home and try again.')}
  else if(screenView.touches[c.page]?.some(t=>t.addr===0xb857&&t.val===4))openFaults()
 }
 if(c.page===11)text('navigateNote','Page '+c.v[0xb9aa]+' on screen. Allow a few polls for all four rows.')
 else if(!goToFaults&&$('navigateNote').textContent.startsWith('Page '))text('navigateNote','')
}
$('openFaults').onclick=openFaults
$('eraseFaults').onclick=()=>$('clearConfirm').showModal()
$('clearConfirm').onclose=()=>{
 if($('clearConfirm').returnValue!=='clear')return
 $('clearConfirm').returnValue=''
 faultStore.clear()
 if(bench)faultStore.publish(bench.reg)
}
showFaults()

const signalGroups={
 Grid:[['grid','Grid present'],['volts','Grid voltage',0,320,.1,'V'],['hz','Frequency',40,70,.01,'Hz'],['sun','Available solar',0,14000,1,'W'],['demand','Load demand',0,15000,50,'W']],
 Energy:[['pv','Solar connected'],['battery','Battery connected'],['bms','Battery link'],['soc','Stored charge',0,100,.1,'%'],['reserve','Hybrid stop',1,95,1,'%'],['restart','Restart discharge',6,100,1,'%'],['outageReserve','Outage cutoff',0,80,1,'%'],['storageW','Battery limit',0,8000,100,'W'],['capacity','Capacity',1000,40000,500,'Wh']],
 Battery:[['batteryPort','Battery interface',['0','Disabled','1','RS485','2','CAN']],['batteryTemp','Battery temperature',-40,100,1,'°C'],['chargeStop','Stop charging',5,100,1,'%'],['lowWarning','Low charge warning',1,95,1,'%'],['chargeA','Max charge',0,100,.1,'A'],['gridChargeA','Max grid charge',0,100,.1,'A'],['dischargeA','Max discharge',0,270,.1,'A']],
 Relays:[['enabled','Inverter enabled'],['relay','Grid relay',['auto','Automatic','open','Failed open','stuck','Stuck closed']],['outputRelay','Load relay',['auto','Automatic','open','Failed open','stuck','Stuck closed']],['batteryRelay','Battery relay',['auto','Automatic','open','Failed open','stuck','Stuck closed']],['reconnect','Reconnect',0,3600,1,'s']],
 Timing:[['openMs','Grid opening',0,5000,10,'ms'],['closeMs','Grid closing',0,5000,10,'ms'],['outputOpen','Load opening',0,5000,10,'ms'],['outputClose','Load closing',0,5000,10,'ms'],['batteryOpen','Battery opening',0,5000,10,'ms'],['batteryClose','Battery closing',0,5000,10,'ms']],
 Load:[['demand','Load demand',0,15000,50,'W'],['limit','Inverter AC rating',500,15000,100,'W'],['acAmps','AC limit per leg (0 = off)',0,150,.1,'A'],['split','L1 share',0,100,1,'%'],['temp','Heatsink',0,110,1,'°C']],
 Solar:[1,2].flatMap(n=>[['pv'+n+'V','PV '+n+' voltage',0,600,.1,'V'],['pv'+n+'A','PV '+n+' available current',0,40,.01,'A'],['pv'+n+'W','PV '+n+' available power',0,14000,1,'W']]),
 Setup:[...Object.keys(modelSettings).map(k=>[k,modelSettings[k][0],modelSettings[k].slice(1).flatMap((txt,i)=>[String(i),txt])]),['sell','Sell limit',0,15000,50,'W'],['buy','Buy limit',0,15000,50,'W']]
}
function measure(k){
 if(/^pv[12][VAW]$/.test(k))return plant.solarValue(k)
 if(k==='capacity')return plant.capacity
 if(k==='sell'||k==='buy')return plant.settings[k==='sell'?0xe400:0xe21d]
 if(k==='soc')return plant.soc
 if(k==='reconnect')return plant.monitor.words[0xe424]||0
 if(k in modelSettings)return plant.settings[k]
 return plant.input[k]
}
function refreshPeer(){
 if(linked&&bench)bench.publish()
 syncRaw();updatePlant();showMeters()
}
function changeSignal(k,v){
 if(k==='sell'||k==='buy')plant.setting(k==='sell'?0xe400:0xe21d,v)
 else if(k==='reconnect')plant.setting(0xe424,v)
 else if(k in modelSettings)plant.setting(+k,+v)
 else plant.set(k,k==='batteryPort'?+v:v)
 $('scenario').value='custom'
 log('ENV    '+k+' = '+v);refreshPeer()
}
function buildFields(){
 $('envTabs').replaceChildren();$('envFields').replaceChildren()
 for(const name of Object.keys(signalGroups)){
  const btn=document.createElement('button');btn.textContent=name
  btn.className=category===name?'chosen':'';btn.onclick=()=>{category=name;buildFields()}
  $('envTabs').append(btn)
 }
 for(const [k,label,lo,hi,step,unit] of signalGroups[category]){
  const div=document.createElement('div'),id='env'+k
  if(hi===undefined){
   div.className='row toggle';const l=document.createElement('label')
   l.htmlFor=id;l.textContent=label
   const el=document.createElement(lo?'select':'input');el.id=id
   if(lo){
    for(let i=0;i<lo.length;i+=2)el.add(new Option(lo[i+1],lo[i]))
    el.value=measure(k)
   }else{el.type='checkbox';el.checked=measure(k)}
   el.onchange=()=>changeSignal(k,lo?el.value:el.checked)
   div.append(l,el)
  }else{
   div.className='field envfield'
   div.innerHTML='<div class="row"><label for="'+id+'">'+label+'</label><div class="group"><input type="number" aria-label="'+label+'" min="'+lo+'" max="'+hi+'" step="'+step+'"><span class="unit">'+unit+'</span></div></div><input type="range" id="'+id+'" min="'+lo+'" max="'+hi+'" step="'+step+'">'
   const [num,slider]=div.querySelectorAll('input')
   const set=(x,send)=>{
    const n=Math.max(lo,Math.min(hi,Math.round(x/step)*step))
    slider.value=num.value=n.toFixed(step===.01?2:step===.1?1:0)
    if(send){
     changeSignal(k,+slider.value)
     if(category==='Solar'||k==='sun'){
      for(const [id,,,,increment] of signalGroups[category]){
       if(!/^pv[12][VAW]$/.test(id)&&id!=='sun')continue
       const field=$('env'+id)
       field.value=field.parentNode.querySelector('input').value=measure(id).toFixed(increment===1?0:increment===.1?1:2)
      }
     }
     if(k==='reserve'||k==='restart'){
      const t=$('envrestart');t.value=t.parentNode.querySelector('input').value=plant.input.restart
     }
    }
   }
   set(measure(k),false)
   num.onchange=()=>set(Number.isFinite(num.valueAsNumber)?num.valueAsNumber:measure(k),true)
   slider.oninput=()=>set(+slider.value,true)
  }
  $('envFields').append(div)
 }
}
function selectMode(auto){
 linked=auto;lastTime=0
 for(const k of ['environment','outputs','scenario','modeled','plantLog','rawHelp'])$(k).hidden=!auto
 for(const k of ['independent','preset','manualHelp','alarm'])$(k).hidden=auto
 $('apply').disabled=$('word').disabled=auto
 $('auto').className=auto?'chosen':'';$('manual').className=auto?'':'chosen'
 text('panelTitle',auto?'Virtual inverter':'Virtual inputs')
 text('hint',auto?'Try 190 V dip, then Restore grid. Watch the relay and fault timer here, then check the display after its next poll. Grid settings can also be saved from Settings → On grid setup.':originalHint)
 if(bench){
  if(!auto){
   reg={};bench.reg.forEach((v,k)=>{if(v)reg[k]=v})
   $('preset').value='custom'
  }
  if(auto)plant.refresh()
  bench.attach(auto?plant:null)
 }
 log('MODE   '+(auto?'Environment':'Manual registers'))
 controls();buildFields();refreshPeer()
}
function resetPlant(name){
 if(name==='reset'){const previous=plant
  plant=new Inverter('normal',faultStore)
  plant.weekOffset=previous.weekOffset;plant.clockBase=previous.clockBase;plant.elapsed=previous.elapsed;plant.days=previous.days;plant.totals=previous.totals;plant.lifetime=previous.lifetime
  if(bench)bench.attach(plant);name='normal'}
 else plant.reset(name)
 if(name==='support'||name==='surge')category='Grid'
 if(name==='reserve50'){
  category='Grid';$('speed').value='0';$('reserveGuide').open=true
 }
 $('trialPower').value=plant.input.limit;showTrial();$('scenario').value=name;lastTime=0;seenTable='';readStage()
 log('SCENE  '+name);buildFields();refreshPeer()
}
function condition(volts){
 plant.set('grid',true);plant.set('hz',50);plant.set('volts',volts)
 $('scenario').value='custom';category='Grid';buildFields();refreshPeer()
 log('GRID   '+volts+' V, 50 Hz')
}
const watts=n=>Math.abs(n).toLocaleString('en-US')+' W'
const stamp=t=>[Math.floor(t/3600),Math.floor(t/60)%60,Math.floor(t)%60].map(x=>String(x).padStart(2,'0')).join(':')
function showMeters(){
 const r=bench?.reg||reg
 $('dispatch').hidden=!linked||!!plant.monitor.reason
 let balance=-signedWord(r[0x240])-signedWord(r[0x241])
 meterChannels.forEach((ch,i)=>{
  const [v,amps,watts]=meterValues(r,ch)
  const actual=linked&&ch.battery?plant.flow.battery:watts
  const vals=[v.toFixed(1),amps.toFixed(1),actual.toLocaleString('en-US')]
  balance+=ch.rate?-watts:watts
  for(let j=0;j<3;j++)text('meter'+i+'-'+j,linked&&plant.monitor.reason?'—':vals[j])
 })
 if(linked){
  const f=plant.flow
  text('dispatch','Inverter AC '+watts(f.acOutput)+' of '+watts(f.acLimit)+' · Grid to load '+watts(f.fromGrid)+' · Export '+watts(f.sold))
  text('balance',plant.monitor.reason?'Model suspended':('Solar available '+watts(plant.input.sun)+' · Unused '+watts(f.unused)+' · Unserved load '+watts(f.missing)))
 }else text('balance',balance===0?'Channels balance':('Manual channels · '+watts(balance)+(balance>0?' surplus':' shortfall')+' across the meters'))
}
function updatePlant(){
 if(!linked)return
 const g=plant.monitor,f=plant.flow,p=g.pending[0],s=plant.input
 const issue=g.reason
 $('profile').value=g.profile&&!issue?String(g.id):'unknown'
 $('activeGrid').dataset.trip=String(!!(issue||f.alarm||p))
 text('clock',stamp(plant.seconds));text('plantState',f.state)
 const rows=g.limits()
 text('limits',issue||('Grid '+s.volts.toFixed(1)+' V · '+s.hz.toFixed(2)+' Hz · '+(g.edited?'Edited':'Profile')+' '+Math.max(rows[0].threshold,rows[1].threshold)+'–'+Math.min(rows[2].threshold,rows[3].threshold)+' V'))
 const timer=issue?'Select a supported 50 Hz profile. Readings held.':
  g.recovering?'Stable grid · '+g.remaining.toFixed(2)+' s until close request':
  p&&!g.trip?p.name+' · '+p.left.toFixed(3)+' s to trip':
  'Grid relay '+f.relay.toLowerCase()+' · Output '+(f.output?'on':'off')
 text('timing',timer+(!issue&&f.lowCharge?' · Low charge warning':''))
 const day=['','Mon','Tue','Wed','Thu','Fri','Sat','Sun'][plant.weekday]
 const active=f.window.charge?'Charge '+f.window.charge.index:f.window.discharge?'Discharge '+f.window.discharge.index:'Outside windows'
 text('schedule',day+' '+stamp(plant.timeSeconds%86400)+(plant.schedule[0xe02c]||plant.schedule[0xe033]?' · Peak shaving · '+active:''))
 for(const [id,desired,actual,delay] of [['Grid',g.command,g.closed,s.relay==='auto'&&g.closed!==g.command?g.travel(s)-g.moving:0],['Load',plant.load.want,plant.load.closed,plant.load.left],['Battery',plant.pack.want,plant.pack.closed,plant.pack.left]]){
  text('contact'+id,issue?'Suspended':(desired?'Close':'Open')+' → '+(actual?'Closed':'Open')+(delay?' · '+Math.ceil(delay*1000)+' ms':desired!==actual?' · Mismatch':''))
 }
 text('pvW',issue?'—':watts(f.pv));text('batW',issue?'—':watts(f.battery));text('netW',issue?'—':watts(f.grid));text('loadW',issue?'—':watts(f.served))
 text('batLabel',f.charge?'Charging':f.discharge?'Discharging':'Battery idle')
 text('netLabel',f.grid<0?'Exporting':f.grid>0?'Importing':'Grid idle')
 const hmi=bench?.cpu.v[0xb80d]
 text('plantLine',issue?'Model suspended · Last display readings may remain visible':
  'Battery '+plant.soc.toFixed(1)+'%'+(plant.gridHold&&f.contact?' · Reserve held':'')+' · Grid relay '+f.relay.toLowerCase()+' · Load relay '+plant.load.label.toLowerCase()+' · Battery relay '+plant.pack.label.toLowerCase()+
  (f.missing?' · Unserved '+watts(f.missing):'')+' · Model '+(f.alarm?'fault '+f.alarm:'clear')+' · Display '+(!bench?.cpu.page?'starting':hmi?'code '+hmi:'clear'))
 text('routine',g.profile?g.profile.name+' · '+g.profile.trace.length+' controller instructions':issue)
 if($('envsoc')&&document.activeElement!==$('envsoc')&&document.activeElement!==$('envsoc').parentNode.querySelector('input')){
   $('envsoc').value=$('envsoc').parentNode.querySelector('input').value=plant.soc.toFixed(1)
 }
 if(!$('plantLog').open)return
 $('editStage').hidden=!!issue
 const voltageMode=bench?.reg[0xe21e]??0
 const key=JSON.stringify([g.words,g.pending.map(t=>t.i),issue,voltageMode])
 if(seenTable!==key){
  seenTable=key
  text('packedGrid',issue?'Unavailable while the model is suspended.':rows.map(t=>{
   const limit=controllerWrites.stageInput(t.addr,g.words[t.addr],voltageMode)
   const delay=controllerWrites.stageInput(t.addr+1,g.words[t.addr+1])
   return t.name+'   '+hex(limit.parameter)+'  '+(t.unit==='V'?(limit.packed/100).toFixed(2)+'%':limit.packed+' mHz').padStart(10)+'   '+hex(delay.parameter)+'  '+delay.packed+' ms'
  }).join('\n'))
  $('rows').innerHTML=!issue?rows.map(t=>'<tr class="'+(g.pending.some(o=>o.i===t.i)?'active':'')+'"><td>'+t.name+'</td><td>'+t.threshold+' '+t.unit+'</td><td>'+Math.round(t.delay*1000)+' ms</td><td>'+t.reset+' '+t.unit+'</td></tr>').join(''):''
 }
 text('events',plant.events.slice(-20).reverse().map(e=>e.at.toFixed(3)+' s   '+e.state+' · Grid '+e.relay+' · Load '+e.load+' · Battery '+e.pack+(e.alarm?' · Code '+e.alarm:'')).join('\n'))
 text('command','Applied settings · '+plant.writes+'   '+plant.lastCommand)
 text('energy','Today · PV '+(plant.totals.pv/1000).toFixed(2)+' kWh · Load '+(plant.totals.served/1000).toFixed(2)+' kWh · Sold '+(plant.totals.sold/1000).toFixed(2)+' kWh')
}
function readStage(){
 const t=plant.monitor.limits()[+$('stage').value]
 text('editResult','')
 if(!plant.monitor.profile)return
 text('scaleUnit','('+t.unit+')')
 for(const k of ['threshold','recover']){
  const el=$(k);el.min=el.step=t.unit==='V'?'0.1':'0.01';el.max=t.unit==='V'?'6553.5':'655.35'
 }
 $('threshold').value=t.threshold;$('delay').value=Math.round(t.delay*1000);$('recover').value=t.reset
}
stages.forEach((name,i)=>$('stage').add(new Option(name,String(i))))
$('stage').onchange=readStage
$('editStage').onsubmit=e=>{
 e.preventDefault()
 const g=plant.monitor,t=g.limits()[+$('stage').value],scale=t.unit==='V'?10:100
 const threshold=$('threshold').valueAsNumber,reset=$('recover').valueAsNumber,delay=$('delay').valueAsNumber
 const other=g.limits().filter(o=>o.unit===t.unit&&o.low!==t.low)
 if((t.low?reset<threshold:reset>threshold)||other.some(o=>t.low?Math.max(reset,threshold)>=o.threshold:Math.min(reset,threshold)<=o.threshold)){
  text('editResult','Keep recovery on the normal side of the limit, inside the opposite limits.');return
 }
 plant.setting(t.addr,Math.round(threshold*scale));plant.setting(t.addr+1,Math.round(delay/20));plant.setting(t.addr+2,Math.round(reset*scale))
 log('STAGE  '+t.name+' '+threshold+t.unit+' '+delay+' ms · recovery '+reset+t.unit)
 refreshPeer();text('editResult','Updated '+t.name+' in the local model.')
}
$('reload').onclick=()=>{if(plant.monitor.profile)$('profile').onchange()}
readStage()
$('auto').onclick=()=>selectMode(true);$('manual').onclick=()=>selectMode(false)
$('runReserve').onclick=()=>{if(!linked)selectMode(true);resetPlant('reserve50')}
$('bright').onclick=()=>{if(!linked)selectMode(true);category='Grid';changeSignal('sun',6000);buildFields()}
$('scenario').onchange=()=>resetPlant($('scenario').value)
$('profile').onchange=()=>{
 const id=+$('profile').value
 plant.monitor.select(id);plant.monitor.words[0xe209]=5000;plant.monitor.update(plant.input);plant.refresh()
 log('PROFILE  '+plant.monitor.profile.name);buildFields();readStage();refreshPeer()
}
$('dip').onclick=()=>condition(190);$('restore').onclick=()=>condition(230)
for(const btn of document.querySelectorAll('[data-step]'))btn.onclick=()=>{
 plant.advance(+btn.dataset.step);lastTime=0;refreshPeer();log('TIME   +'+btn.dataset.step+'s')
}
function advanceEnvironment(now){
 if(linked&&bench?.cpu.page&&playing&&!error&&lastTime){
  plant.advance(Math.max(0,Math.min(.25,(now-lastTime)/1000))*Number($('speed').value))
  bench.publish()
 }
 lastTime=now
}

function initIO(){
 for(const p of [2,3,4,5]){
  const row=$('serial').insertRow()
  row.insertCell().textContent='UART'+p
  for(const id of ['enabled','tx','rx','lastRx'])row.insertCell().id=id+p
 }
 for(const k of [...inputPins,...outputPins]){
  const isInput=inputPins.includes(k),row=$(isInput?'pins':'lines').insertRow()
  row.insertCell().textContent=pinName(k)
  row.insertCell().id='level'+k;row.insertCell().id='events'+k
  if(isInput){
   const sel=document.createElement('select')
   sel.id='pin'+k;sel.setAttribute('aria-label',pinName(k)+' test level')
   for(const [v,title] of [[-1,'Release'],[0,'Low'],[1,'High']])sel.add(new Option(title,String(v)))
   sel.onchange=()=>{if(bench){bench.cpu.drive(k,+sel.value);log('PIN    '+pinName(k)+' '+sel.selectedOptions[0].textContent);updateIO()}}
   row.insertCell().append(sel)
  }
 }
 $('reported').onchange=()=>input(0x204,Number($('reported').value))
 $('extra').onclick=()=>{more=!more;controls()}
 for(const [id,mode] of [['drop','drop'],['corrupt','crc'],['cancelFault','']]){
  $(id).onclick=()=>{if(!bench)return;bench.nextFault=mode;log('LINK   '+(mode||'cancel pending fault'));updateIO()}
 }
 $('send').onclick=()=>{
  const p=Number($('uart').value),raw=$('bytes').value.trim()
  try{
   if(!bench)throw Error('Load the display first.')
   if(!/^(?:[a-fA-F0-9]{2}\s*)+$/.test(raw))throw Error('Enter pairs of hexadecimal digits.')
   const bytes=raw.match(/[0-9a-f]{2}/gi).map(s=>parseInt(s,16))
   bench.cpu.inject(p,bytes)
   $('sent').textContent='Queued '+bytes.length+' bytes on UART'+p
   log('QUEUE  UART'+p+' '+raw)
  }catch(e){$('sent').textContent=e.message}
 }
 updateIO()
}
function updateIO(){
 const c=bench?.cpu,code=bench?bench.reg[0x204]:reg[0x204]||0
 const pick=$('reported')
 pick.value=Array.from(pick.options).some(o=>o.value===String(code))?String(code):'custom'
 const response=c?.v[0xb80d]||0
 text('observed',!c||!bench.polls[0x204]?'Waiting for first poll':bench.lastReply[0x204]!==code?'Awaiting reply':response?'Display code '+response:'Display clear')
 for(const div of $('fields').children){
  const a=+div.dataset.reg
  const status=!bench?.polls[a]?'unread':bench.lastReply[a]===bench.reg[a]?'sent':'waiting'
  if(div.dataset.live!==status){
   div.dataset.live=status;div.querySelector('label').title='Register '+hex(a)+' · '+status
  }
 }
 text('coverage',c?'Display ports · '+bench.answered.size+' registers polled':'Display processor only')
 if(!$('ports').open)return
 for(const p of [2,3,4,5]){
  const port=c?.serial[p],on=c?.portEnabled(p)
  text('enabled'+p,!c?'—':on?'Enabled':'Off')
  $('enabled'+p).dataset.on=String(!!on)
  for(const id of ['tx','rx'])text(id+p,port?.[id]??'—')
  text('lastRx'+p,port?.lastRx==null?'—':hex(port.lastRx,2))
 }
 for(const k of [...inputPins,...outputPins]){
  const isInput=inputPins.includes(k)
  const state=c&&c.pinLevel(k)
  text('level'+k,c?level(state):'—')
  text('events'+k,c?(isInput?c.pinReads[k]:c.edges[k]):'—')
  if(isInput)$('pin'+k).disabled=!c
 }
 const fault=bench?.nextFault
 text('linkTest',!c?'Waiting for a program':fault?(fault==='drop'?'Next reply will be dropped':'Next reply will have a bad checksum'):'Dropped '+bench.dropped+' · Damaged '+bench.corrupt)
 for(const id of ['drop','corrupt'])$(id).disabled=!c||!bench.online||!!fault
 $('cancelFault').disabled=!fault
}

function input(a,w){
 reg[a]=w&65535
 const changed=coupleMeters(reg,a)
 changed.add(a)
 if($('balanceGrid').checked&&[0x109,0x111,0x10e,0x21b,0x232,0x240,0x241].some(k=>changed.has(k))){
  for(const k of balanceGrid(reg))changed.add(k)
 }
 if(bench){
  for(const k of changed)bench.reg[k]=reg[k]
  if(a===0x204)bench.manualFault()
 }
 for(const div of $('fields').children){
  const k=+div.dataset.reg
  if(!changed.has(k))continue
  const [num,bar]=div.querySelectorAll('input'),step=+num.step
  num.value=bar.value=((+num.min<0?signedWord(reg[k]):reg[k])*step).toFixed(step===.01?2:step===.1?1:0)
 }
 showMeters()
 $('preset').value='custom';log('INPUT  '+hex(a)+' = '+reg[a]);syncRaw()
}
function controls(){
 $('tabs').replaceChildren();$('fields').replaceChildren()
 for(const t of Object.keys(groups)){
  let btn=document.createElement('button');btn.textContent=t;btn.className=t===tab?'chosen':'';btn.onclick=()=>{tab=t;more=false;controls()};$('tabs').append(btn)
 }
 $('extra').hidden=!extras[tab]
 $('extra').textContent=more?'Back to primary readings':'More '+tab.toLowerCase()+' readings'
 for(let [label,a,def,lo,hi,step,unit] of (more?extras[tab]:groups[tab])){
  let div=document.createElement('div');div.className='field';div.dataset.reg=a
  const prec=step===.01?2:step===.1?1:0
  let value=((reg[a]||0)<<(lo<0?16:0)>>(lo<0?16:0))*step
  div.innerHTML='<div class="row"><label for="s'+a+'" title="Register '+hex(a)+'">'+label+'</label><div class="group"><input type="number" aria-label="'+label+'" min="'+lo+'" max="'+hi+'" step="'+step+'"><span class="unit">'+unit+'</span></div></div><input type="range" id="s'+a+'" min="'+lo+'" max="'+hi+'" step="'+step+'">'
  let [num,bar]=div.querySelectorAll('input')
  function set(v,send){v=Math.min(hi,Math.max(lo,Math.round(v/step)*step));bar.value=v.toFixed(prec);num.value=v.toFixed(prec);if(send)input(a,Math.round(v/step))}
  set(value,false);num.onchange=()=>set(num.valueAsNumber||0,true);bar.oninput=()=>set(+bar.value,true)
  $('fields').append(div)
 }
}
function preset(t){
 reg=manualPreset(t)
 if(bench){
  bench.reg.fill(0);for(let k in reg)bench.reg[k]=reg[k]
  bench.nextFault='';bench.manualFault()
  for(const k of inputPins){bench.cpu.drive(k,-1);$('pin'+k).value='-1'}
 }
 $('preset').value=t;controls();syncRaw();log('PRESET '+t)
}
function syncRaw(){
 let a=parseInt($('address').value,16)
 if(Number.isInteger(a))$('word').value=bench?bench.reg[a]:reg[a]||0
}
function log(message){
 historyLog.push((bench?bench.cpu.ticks:0).toString().padStart(7)+'   '+message)
 if(historyLog.length>1500)historyLog.splice(0,100)
}
function note(text){$('last').textContent=text}
function status(text,ok=true){$('status').textContent=text;$('status').style.color=ok?'#08776c':'#97551e'}
function fail(e){playing=false;error=true;status('Stopped',false);note(e.message);console.error(e)}
const writeNames={
  0xe427:'Display test request',0xe429:'Test status and stage',
  0xa:'MCU1 minor version',0x14:'MCU1 release',0x15:'MCU2 release (inferred)',0xe118:'Bench AC rating',
  ...scheduleWords,0xe200:'Display link address',0x211:'Controller sign-in status',0xe224:'Weekday',0x20c:'Year / month',0x20d:'Day / hour',0x20e:'Minute / second',
  0xe20a:'Max charge (0.1 A)',0xe205:'Max grid charge (0.1 A)',0xe021:'Max discharge (0.1 A)',
  0xe008:'Max charge voltage',0xe00a:'Recharge voltage',0xe01c:'Stop charge current',
  0xe01b:'Hybrid stop voltage',0xe022:'Restart voltage',0xe00c:'Low voltage warning',
  0xe00b:'Voltage recovery',0xe00d:'Low voltage fault',0xe010:'Low voltage delay',
  0xe025:'Charge limit mode',0x204:'Reported fault',0xe004:'Battery type',
  0xe400:'Sell power max (W)',0xe21d:'Buy power max (W)',
  0xe01f:'Hybrid discharge stop (%)',0xe020:'Discharge restart (%)',0xe00f:'Low charge fault (%)',
  0xe01d:'Charge ceiling (%)',0xe01e:'Low charge warning (%)',
  0xe037:'Hybrid grid mode',0xe039:'Solar priority',0xe20f:'Grid charging',
  0xe42a:'Battery use',0xe204:'Output priority',0xe403:'Grid profile',0xe209:'Grid frequency (0.01 Hz)',
  0xe215:'Battery communication mode',0xe21b:'Battery protocol'
}
const connectionNames={...writeNames}
for(let i=0;i<8;i++){
 connectionNames[0xfa00+2*i]='Record '+(i+1)+' · reading and flag'
 connectionNames[0xfa01+2*i]='Record '+(i+1)+' · delay (20 ms)'
}
for(const [label,a] of [...Object.values(groups),...Object.values(extras)].flat())connectionNames[a]=label
const connections=()=>connectionRows(bench,controllerWrites.supported,connectionNames)
let lastLinks='',nextUpdate=0
function showLinks(force=false){
 if(!bench||(!force&&performance.now()<nextUpdate))return
 nextUpdate=performance.now()+450
 const rows=connections(),activity=rows.filter(r=>r.seen),gaps=activity.filter(r=>r.missing)
 text('linkSummary',activity.length+' addresses seen · '+gaps.length+' incomplete')
 if(!$('connections').open)return
 const coverage=settingCoverage(rows)
 text('linkBreakdown',linked?'Controller settings · '+coverage.modeled.length+' modeled · '+coverage.partial.length+' partial · '+coverage.disconnected.length+' without modeled effects':'Manual inputs are active. Return to Environment to inspect modeled settings.')
 const query=$('linkSearch').value.trim().toLowerCase(),mode=$('linkFilter').value
 const list=(mode==='gaps'?gaps:mode==='settings'?coverage.checked:
  mode==='writes'?activity.filter(r=>r.write!=='—'):coverage[mode]||activity)
  .filter(r=>(r.id+' '+r.label+' '+r.source).toLowerCase().includes(query))
 const signature=JSON.stringify(list)
 if(signature===lastLinks)return
 lastLinks=signature
 text('linkCount',list.length+' shown')
 const body=$('linkTable')
 body.replaceChildren()
 for(const r of list){
  const row=body.insertRow();row.dataset.gap=r.missing
  for(const cell of [r.id,r.label||'—',r.source,r.value,r.write])row.insertCell().textContent=cell
 }
}
$('connections').ontoggle=$('linkFilter').onchange=$('linkSearch').oninput=()=>showLinks(true)
const recent=[]
function describeDecision(d){
 const result=d.code!==0?'Rejected (code '+d.code+')':d.queue.length?'Accepted':'No write'
 const writes=d.queue.map(([k,v])=>hex(k)+' = '+v).join(', ')
 return hex(d.id)+' · '+result+' · '+d.before+' → '+d.after+(writes?' · Requested updates: '+writes:'')
}
function showTrial(){
 if(!bench)return
 const key=+$('trialKey').value,value=$('proposed').valueAsNumber,power=$('trialPower').valueAsNumber,queued=$('depth').valueAsNumber
 if(!$('trial').checkValidity())return
 const d=bench.preview(key,value,{power,queued})
 let details=''
 if(key===0xe400||key===0xe260)details='Test limit '+power+' W. '
 if(key===0xe01f||key===0xe020)details='Hybrid stop '+bench.reg[0xe01f]+'%, restart '+bench.reg[0xe020]+'%, communication setting '+bench.reg[0xe215]+'. '
 if(key===0xe403)details='This path checks queue depth before processing the profile. '
 const route=d.entry?hex(d.entry,6):'table miss'
 text('trialInfo',details+'Entry 092007 → '+route+(d.secondary?' → 0A5EE1':'')+' · '+d.steps+' instructions · queue '+d.initial+' → '+d.count)
 $('trialResult').dataset.rejected=String(d.code!==0)
 text('trialResult','Proposed '+value+' · '+describeDecision(d))
}
for(const k of [...writeCPU.supported].sort((a,b)=>(!!writeNames[b])-(!!writeNames[a])||a-b)){
 $('trialKey').add(new Option(hex(k)+(writeNames[k]?' · '+writeNames[k]:''),String(k)))
}
$('trialKey').value=String(0xe400)
$('trial').onsubmit=e=>{e.preventDefault();showTrial()}
$('trialKey').onchange=()=>{if(bench)$('proposed').value=bench.reg[+$('trialKey').value];showTrial()}
$('trial').oninput=()=>{text('trialInfo','');text('trialResult','Select Check value to run this trial.')}
function monitorDecision(d){
 const line=describeDecision(d)
 recent.unshift(line);if(recent.length>20)recent.pop()
 text('recentWrites',recent.join('\n'))
 text('decisionSummary',hex(d.id)+' · '+(d.code?'rejected':d.queue.length?'accepted':'no change'))
 log('C28x   '+line+' · '+d.steps+' instructions')
 if(d.code)note('Setting '+hex(d.id)+' rejected · code '+d.code)
}

const visitedScreens=new Set()
let nextGuideTick=0
for(const [p,title] of screenGuide.routes)$('destination').add(new Option(title+' · '+p,String(p)))
function selectedRoute(){return screenGuide.routes.find(r=>r[0]===+$('destination').value)}
let pendingRecord=0
function inRecords(c){
 return (c.page===38||c.page===39)&&c.r[0x4a]===1&&c.r[0x43]===2
}
function panelReady(c){
 return !error&&playing&&!screenView.entry&&c.panelPin===-1&&!bench.panelQueue.length&&
  c.ticks>=bench.keyDeadline&&inputPins.every(k=>c.pinValue[k]===-1)
}
function showPageTools(){
 const c=bench?.cpu
 if(!c)return
 const list=screenView.selectors.has(c.page),auto=c.page===38||c.page===39
 const records=inRecords(c),ready=panelReady(c)
 if(pendingRecord){
  // Never confirm the Auto Test item. Wait for the display itself to
  // select Record and render its caption before sending the second key.
  if(!auto||c.ticks>=pendingRecord||c.r[0x4a]!==0)pendingRecord=0
  else if(ready&&c.v[0xb9d6]%2000===1703&&c.r[0x43]===2){
   pendingRecord=0
   bench.pressPanel(3)
   log('PANEL  Open selected records')
  }
 }
 const menu=auto&&c.r[0x4a]===0
 $('pageTools').hidden=!(list||menu||records)
 $('openRecords').hidden=!menu
 $('openRecords').disabled=!ready||!!pendingRecord||![1702,1703].includes(c.v[0xb9d6]%2000)
 $('closeList').hidden=!list
 $('closeList').disabled=!ready||!screenView.selectorKey(c,0)
 for(const [id,key] of [['earlier',1],['later',2]]){
  $(id).hidden=!list&&!records
  $(id).disabled=!ready||(list&&!screenView.selectorKey(c,key))
 }
 if(list)text('pageCaption','Selection list')
 if(menu)text('pageCaption',pendingRecord?'Selecting Record…':'Voltage and frequency records')
 if(!records)return
 const index=(c.v[0xb9d7]>>8)-48
 const stage=plant.monitor.limits()[index-1]
 text('pageCaption',stage?'Record '+index+' of 8 · '+stage.name+' · '+(index<=4?'Voltage':'Frequency'):'Loading record…')
 text('testInfo','Top row · configured limit and delay. Bottom row · reported value and delay. '+(linked?'No equipment results are loaded. Zeros and “Normal” do not verify a pass.':'Manual inputs only. No physical test has run.'))
}
$('openRecords').onclick=()=>{
 const c=bench.cpu
 if(c.page!==38||!panelReady(c)||c.r[0x4a]!==0||pendingRecord)return
 if(c.v[0xb9d6]%2000===1702&&c.r[0x43]===1)bench.pressPanel(2)
 else if(c.v[0xb9d6]%2000!==1703||c.r[0x43]!==2)return
 pendingRecord=c.ticks+5000
 showPageTools()
}
for(const [id,key] of [['earlier',1],['later',2],['closeList',0]])$(id).onclick=()=>{
 const c=bench.cpu
 if(!panelReady(c))return
 if(inRecords(c)&&key){operate(key);return}
 const t=screenView.selectorKey(c,key)
 if(t)touch(t)
}
function showDiscovery(){
 const route=selectedRoute(),[dest,,about,steps]=route,c=bench?.cpu,p=c?.page
 const auto=p===38||p===39,held=c&&c.panelMate!==-1
 const ready=c&&playing&&!error&&!screenView.entry&&!held&&c.ticks>=nextGuideTick
 const available=c&&c.panelPin===-1&&!bench.panelQueue.length&&c.ticks>=bench.keyDeadline&&inputPins.every(k=>c.pinValue[k]===-1)
 const step=steps.find(s=>s[0]===p)
 const test=dest===38&&p===63
 const command=ready&&screenGuide.action(screenView,p,route)
 $('testShortcut').hidden=!auto&&p!==63
 $('testShortcut').disabled=!ready||(!auto&&!available)
 text('testShortcut',auto?'Return to Home':held?'Holding keys…':'Auto Test')
 $('testInfo').hidden=!auto&&!held
 if((auto||held)&&!inRecords(c))text('testInfo',held?'Holding Down and Confirm on the virtual panel…':'Auto Test · Display only. These fields have no physical test results. Use Return to Home to exit.')
 text('discoveryCount',screenGuide.routes.filter(([page])=>visitedScreens.has(page)).length+' of '+screenGuide.routes.length+' visited this run')
 text('directions','Home → '+steps.map(s=>s[3]).join(' → '))
 text('routeAbout',about)
 const label=auto?'Return to Home':step?step[3]:p===dest?'Screen open':'Start from Home'
 text('nextTouch',held?'Holding keys…':label)
 $('nextTouch').disabled=!ready||!(test?available:command)
 text('routeState',!c?'Load the display first.':!playing?'Resume the display first.':held?'Waiting for the firmware to select a page.':
  p===dest?'Reached page '+p+' on the running display.':
  screenView.entry||p===41?'Complete or cancel the prompt on the display.':
  auto?'Return to Home before opening another screen.':
  test&&!available?'Wait for key release or clear any manual pin overrides.':
  step?'Page '+p+' · Each click sends one panel action.':'Return to Home on the display to start this route.')
}
function followGuide(quick){
 pendingRecord=0
 if(!bench||!playing||error||screenView.entry)return
 const c=bench.cpu,route=quick?screenGuide.routes[0]:selectedRoute()
 if(route[0]===38&&c.page===63){
  if(!bench.holdAutoTest())return
  $('destination').value='38'
  log('KEY    Simultaneous Down and Confirm on Home')
  note('Opening Auto Test…')
 }else{
  const command=screenGuide.action(screenView,c.page,route)
  if(!command)return
  touch(command)
  nextGuideTick=c.ticks+450
 }
 refresh()
 if(quick||route[0]===38||c.page===7)$('glass').scrollIntoView?.({block:'nearest'})
}
$('nextTouch').onclick=()=>followGuide(false)
$('testShortcut').onclick=()=>followGuide(true)
$('destination').onchange=showDiscovery
showDiscovery()
function start(){
 visitedScreens.clear();nextGuideTick=0;pendingRecord=0
 screenView.entry=null
 goToFaults=false
 bench=new Bench(DisplayCPU,files['T5L51.bin'],files['22_Config.bin'],reg,faultStore,panelStorage)
 panelStorage=bench.panelStorage
 faultStore.publish(bench.reg)
 historyLog=[];error=false;playing=true;bench.online=$('online').checked
 log('RESET  T5L51.bin at 0000')
 const c=bench.cpu
 if(linked){plant.refresh();bench.attach(plant)}
 lastTime=0
 recent.length=0;bench.onDecision=monitorDecision
 text('recentWrites','Waiting for a translated settings request.')
 text('decisionSummary','76 settings · offline preview')
 $('trialPower').value=linked?plant.input.limit:firmwareSet.rating
 showTrial()
 bench.onCommand=(addr,v,accepted,outcome)=>{
  log('WRITE  '+hex(addr)+' = '+v+' · '+outcome)
  if(accepted){note('Firmware setting · '+plant.lastCommand);buildFields();readStage()}
 }
 for(const k of inputPins)$('pin'+k).value='-1'
 $('sent').textContent=''
 bench.onAccess=(stage,steps)=>{
  const message=stage==='change'?'Password saved for this session':bench.panelStatus?'Controller accepted the password':'Controller rejected the password'
  log('PANEL  '+message+' · '+steps+' instructions')
  note(message)
 }
 c.onSerial=(p,d,v)=>log('UART'+p+'  '+d.toUpperCase()+' '+hex(v,2))
 bench.trace=(f,r,fault)=>{
  if(fault)log('TEST   '+(fault==='dropped'?'Dropped reply':'Damaged checksum'))
  let a=f[2]*256+f[3],n=f[4]*256+f[5]
  // Hide the entire request, including the CRC and any echoed payload.
  if((f[1]===6||f[1]===16)&&(a===0xe202||a===0xe203)){
   log('PANEL  Password frame hidden')
   return
  }
  log('TX  '+f.map(x=>hex(x,2)).join(' ')+'   '+(f[1]===3?'Read '+n+' at '+hex(a):'Write at '+hex(a))+'\n          RX  '+(r?r.map(x=>hex(x,2)).join(' '):'No reply'))
 }
 c.onPage=p=>{visitedScreens.add(p);log('PAGE   '+p+'  via 0084');note('Firmware selected page '+p)}
 $('cover').hidden=true;$('pause').disabled=$('restart').disabled=false;$('pause').textContent='Ⅱ  Pause'
 note('Starting the display program…');status('Starting');syncRaw();refresh()
}
function refresh(){
 processorPanel.refresh(bench.reg,playing&&!error)
 showMeters();updateIO();updatePlant();showFaults();checkNavigation();showLinks()
 let c=bench.cpu
 const brightness=c.v[0x82]>>8
 $('lcd').style.filter=brightness>=10&&brightness<100?'brightness('+brightness+'%)':''
 cabinet.leds=[0xa6,0xa7,0xb1].map((pin,i)=>{
  const on=!!c.pinLevel(pin)
  $('lamp'+i).dataset.on=String(on)
  $('lamp'+i).title=pinName(pin)+(on?' · On':' · Off')
  return on
 })
 cabinet.enabled=linked&&plant.input.enabled;cabinet.pv=linked&&plant.input.pv
 showDiscovery();showPageTools()
 cabinet.pressed=inputPins.map((pin,i)=>c.pinLevel(pin)?-1:i).filter(i=>i!==-1)
 for(const btn of panelButtons)btn.dataset.down=String(cabinet.pressed.includes(+btn.dataset.key))
 for(const pin of inputPins)$('pin'+pin).disabled=c.panelMate!==-1
 screenView.draw(c);if(!$('cabinet').hidden)cabinet.draw()
 $('page').textContent='PAGE '+String(c.page).padStart(2,'0')
 $('count').textContent='PC '+hex(c.pc)+'  ·  '+(c.n/1e6).toFixed(1)+' M instructions'
 $('stats').textContent=bench.requests+' requests  /  '+bench.responses+' replies  /  '+bench.bad+' request CRC errors'
 if($('traffic').open)$('trace').textContent=historyLog.slice(-60).reverse().join('\n')
 if(!error)status(!playing?'Paused':!bench.online?'Link off':linked&&plant.monitor.reason?'Model suspended':c.page?'Running':'Starting · '+bench.responses+' replies',playing&&bench.online&&!(linked&&plant.monitor.reason))
}
function loop(now){
 if(bench&&!error){
  try{
   advanceEnvironment(now)
   if(playing){
    const until=performance.now()+10
    do{bench.run(400000)}while(performance.now()<until)
   }
   if(now-lastDraw>=65){refresh();lastDraw=now}
  }catch(e){fail(e)}
 }
 requestAnimationFrame(loop)
}
function touch(t,x){
 const c=bench.cpu
 function write(v,addr=t.addr){
  c.v[addr]=v;log('TOUCH  '+hex(addr)+' = '+v+' on page '+c.page);note('Touch sent · '+hex(addr)+' = '+v)
 }
 if(t.kind===0xfd05)write(t.val)
 else if(t.kind===0xfe00){
  screenView.beginEntry(c,t)
  note(screenView.entry.secret?'Password · Enter test digits on the display':'Enter a number on the display')
  refresh()
 }else if(t.kind===0xfd03){
  write(Screen.slider(t,x,c.v[t.addr]))
 }else note('This keyboard key requires the numeric editor.')
}
function screenTap(x,y){
 pendingRecord=0
 if(!bench)return
 if(!playing){note('Resume to send touches');return}
 if(bench.cpu.panelMate!==-1)return
 if(screenView.entry){
  screenView.entryTap(bench.cpu,x,y);refresh()
  if(!screenView.entry)note('Keypad closed')
  return
 }
 let t=screenView.hit(bench.cpu.page,x,y)
 if(t)touch(t,x);else note('No control here · try Show touch areas')
}

$('lcd').onclick=e=>{
 const r=e.target.getBoundingClientRect()
 screenTap((e.clientX-r.left)*800/r.width,(e.clientY-r.top)*480/r.height)
}
function operate(id){
 pendingRecord=0
 if(!bench||!playing){note('Start or resume the display to use the panel');return}
 if(bench.cpu.panelMate!==-1)return
 if(screenView.entry){
  if(id===0||id===3){screenView.entryKey(bench.cpu,id===0?'Escape':'Enter');refresh()}
  else note('Finish keypad entry first')
  return
 }
 if(id==='invsw'||id==='pvsw'){
  if(!linked){note('Use Environment mode for side switches');return}
  const key=id==='invsw'?'enabled':'pv'
  changeSignal(key,!plant.input[key]);buildFields();refresh()
  note((key==='pv'?'Solar':'Inverter')+(plant.input[key]?' on':' off'))
  return
 }
 if(!bench.pressPanel(id)){note('Check input overrides or wait for the previous keys');return}
 const label=['Menu','Up','Down','Confirm'][id]
 log('KEY    '+label+' · '+pinName(inputPins[id]))
 note(label+' key pressed');refresh()
}
const panelButtons=[...document.querySelectorAll('#hardware button')]
for(const btn of panelButtons)btn.onclick=()=>operate(+btn.dataset.key)
document.addEventListener('keydown',e=>{
 if(!screenView?.entry||!playing||e.ctrlKey||e.metaKey||e.altKey)return
 if(!/^[0-9.-]$/.test(e.key)&&!['Escape','Backspace','Enter'].includes(e.key))return
 e.preventDefault();screenView.entryKey(bench.cpu,e.key);refresh()
})
const cabinet=new Cabinet($('cabinet'),$('lcd'),screenTap,operate)
function switchView(spatial){
 $('lcd').hidden=spatial;$('cabinet').hidden=$('camera').hidden=$('hardware').hidden=!spatial
 $('flat').setAttribute('aria-pressed',String(!spatial))
 $('space').setAttribute('aria-pressed',String(spatial))
 if(spatial)cabinet.draw()
}
$('space').onclick=()=>switchView(true)
$('flat').onclick=()=>switchView(false)
$('panelView').onclick=()=>{cabinet.panel();$('zoom').value=cabinet.zoom;cabinet.draw()}
$('overview').onclick=()=>{cabinet.reset();$('zoom').value=1;cabinet.draw()}
$('focusLCD').onclick=()=>{cabinet.focus();$('zoom').value=cabinet.zoom;cabinet.draw()}
$('zoom').oninput=()=>{cabinet.zoom=+$('zoom').value;cabinet.draw()}
$('targets').onchange=()=>{if(screenView)screenView.show=$('targets').checked}
$('online').onchange=()=>{if(bench){bench.online=$('online').checked;if(!bench.online)bench.nextFault=''};log('LINK   '+($('online').checked?'connected':'disconnected'))}
$('restart').onclick=start
$('pause').onclick=()=>{playing=!playing;$('pause').textContent=playing?'Ⅱ  Pause':'▷  Resume';refresh()}
$('balanceGrid').onchange=()=>{
 if(!$('balanceGrid').checked)return
 const changed=balanceGrid(reg)
 if(bench)for(const a of changed)bench.reg[a]=reg[a]
 controls();showMeters();syncRaw()
}
$('preset').onchange=()=>preset($('preset').value)
$('reset').onclick=()=>linked?resetPlant('reset'):preset('normal')
$('address').oninput=syncRaw
$('apply').onclick=()=>{
 if(!/^[0-9a-f]{1,4}$/i.test($('address').value)||!$('word').value||!$('word').checkValidity()){$('result').value='Check address and value';return}
 let a=parseInt($('address').value,16)
 if([0x211,0xe202,0xe203].includes(a)){$('result').value='Use the password fields on the display.';return}
 input(a,+$('word').value);controls();$('result').value=hex(a)+' = '+reg[a]+' · '+(bench?.answered.has(a)?'polled':'not polled yet')
}
$('save').onclick=()=>{
 let body=firmwareSet.version+' · '+firmwareSet.rating+' W\n'+historyLog.join('\n')+'\n\nHistorical faults (simulated time)\n'+JSON.stringify(faultStore.list(),null,2)+(linked?'\n\nVirtual inverter\n'+JSON.stringify({environment:plant.input,solar:plant.solar,settings:plant.settings,schedule:plant.schedule,weekday:plant.weekday,clock:plant.clockWords(),profile:plant.monitor.id,limits:plant.monitor.words,events:plant.events,seconds:plant.seconds,energyWh:plant.wh,totals:plant.totals},null,2):'')
 body+='\n\nProcessor trace\n'+JSON.stringify(processorPanel.capture(),null,2)
 if(bench)body+='\n\nFirmware connections\n'+connectionText(connections())
 if(window.webkit?.messageHandlers?.save){window.webkit.messageHandlers.save.postMessage(body);return}
 let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([body],{type:'text/plain'}));a.download='firmware-activity.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function loadData(f){
 try{
  for(let k of required)if(!f[k])throw Error('Missing '+k+'. Choose the supplied DWIN_SET folder.')
  files=f;screenView=new Screen(f,$('lcd'));screenView.show=$('targets').checked;start()
 }catch(e){$('cover').hidden=false;$('message').textContent=e.message;fail(e)}
}
meterChannels.forEach((ch,i)=>{
 const row=$('meterRows').insertRow()
 row.insertCell().textContent=ch.name
 for(let j=0;j<3;j++)row.insertCell().id='meter'+i+'-'+j
})
initIO();selectMode(true);requestAnimationFrame(loop)
loadData(firmwareSet.files)
})();
