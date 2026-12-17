'use strict'
const groups={
 Solar:[
  ['PV 1 voltage',0x107,322.4,0,600,.1,'V'],['PV 1 current',0x108,9.7,0,40,.1,'A'],['PV 1 power',0x109,3127,0,15000,1,'W'],
  ['PV 2 voltage',0x10f,274.2,0,600,.1,'V'],['PV 2 current',0x110,5.2,0,40,.1,'A'],['PV 2 power',0x111,1426,0,15000,1,'W']],
 Battery:[
  ['State of charge',0x100,68,0,100,1,'%'],['Battery voltage',0x101,52.4,0,80,.1,'V'],['Battery current',0x102,-12.5,-250,250,.1,'A'],['Charge power',0x10e,655,0,15000,1,'W'],['Charging state',0x10b,1,0,6,1,''],['Battery temperature',0x103,25,-40,100,1,'°C']],
 Grid:[
  ['L1 voltage',0x213,120.1,0,300,.1,'V'],['L1 current',0x214,3.0,0,100,.1,'A'],['L2 voltage',0x22a,120,0,300,.1,'V'],['L2 current',0x238,3,0,100,.1,'A'],['Grid frequency',0x215,60,0,75,.01,'Hz'],['Operating state',0x210,3,0,12,1,'']],
 Load:[
  ['Output voltage',0x216,120,0,300,.1,'V'],['Output frequency',0x218,60,0,75,.01,'Hz'],['L1 load current',0x219,11.3,0,100,.1,'A'],['L1 load power',0x21b,1350,0,15000,1,'W'],['L2 load current',0x230,7.5,0,100,.1,'A'],['L2 load power',0x232,900,0,15000,1,'W']]
}
// Further channels mapped from pages 59/60 and 73/74.
const extras={
 Grid:[
  ['L1 active power',0x23a,360,-15000,15000,1,'W'],['L2 active power',0x23b,360,-15000,15000,1,'W'],
  ['L1 apparent power',0x23d,360,0,20000,1,'VA'],['L2 apparent power',0x23e,360,0,20000,1,'VA'],
  ['Grid charging current',0x21e,0,0,250,.1,'A']],
 Load:[
  ['L2 output voltage',0x22c,120,0,300,.1,'V'],['L1 apparent power',0x21c,1350,0,20000,1,'VA'],['L2 apparent power',0x234,900,0,20000,1,'VA'],
  ['L1 load rate',0x21f,23,0,250,1,'%'],['L2 load rate',0x236,15,0,250,1,'%'],
  ['L1 home load',0x240,0,-15000,15000,1,'W'],['L2 home load',0x241,0,-15000,15000,1,'W']]
}
function defaults(){
 const release=typeof module==='undefined'?firmwareSet:require('./release')
 const version=(typeof module==='undefined'?processors:require('./mcu')).identity()
 const regs={0xa:version.minor,0x14:version.major,0x15:version.grid,0xe118:release.rating/100,0xe200:1,0xe116:45,0x22c:1200,0x217:113,0x22e:75,0x21c:1350,0x234:900,0x21a:100,0x20c:0x1906,0x20d:0x0c0c,0x20e:0x1e00}
 for(const a of [...Object.values(groups),...Object.values(extras)].flat())regs[a[1]]=Math.round(a[2]/a[5])
 coupleMeters(regs)
 balanceGrid(regs)
 return regs
}
if(typeof module!=='undefined')module.exports={groups,extras,defaults}

// Voltage and current words use tenths. Power is whole watts. Grid current
// is a magnitude, grid watts carry direction. Battery discharge is positive.
const meterChannels=[
 {name:'PV 1',v:0x107,i:0x108,p:0x109,maxV:6000,maxI:400},
 {name:'PV 2',v:0x10f,i:0x110,p:0x111,maxV:6000,maxI:400},
 {name:'Battery',v:0x101,i:0x102,p:0x10e,maxV:800,maxI:2500,battery:true},
 {name:'Grid L1',v:0x213,i:0x214,p:0x23a,va:0x23d,maxV:3000,maxI:1000,grid:true},
 {name:'Grid L2',v:0x22a,i:0x238,p:0x23b,va:0x23e,maxV:3000,maxI:1000,grid:true},
 {name:'Load L1',v:0x216,i:0x219,p:0x21b,va:0x21c,mirror:0x217,rate:0x21f,maxV:3000,maxI:1000},
 {name:'Load L2',v:0x22c,i:0x230,p:0x232,va:0x234,mirror:0x22e,rate:0x236,maxV:3000,maxI:1000}
]
const signedWord=n=>(n||0)<<16>>16
function meterValues(r,ch){
 const v=(r[ch.v]||0)/10,i=(ch.battery?signedWord(r[ch.i]):r[ch.i]||0)/10
 const watts=ch.battery?(r[ch.p]?-r[ch.p]:Math.round(v*i)):signedWord(r[ch.p])
 return [v,i,watts]
}
// Use this for controls and raw edits. Keep the edited power exact when
// representable and round the resulting current only at the register boundary.
function coupleMeters(r,address,rating=(r[0xe118]||120)*100){
 const changed=new Set(),put=(a,x)=>{r[a]=Math.round(x)&65535;changed.add(a)}
 for(const ch of meterChannels){
  const {v,i,p,va,rate,mirror,battery,grid}=ch
  const edit=address??i
  if(![v,i,p,va,rate,mirror].includes(edit)&&!(battery&&[0x10b,0x21e].includes(edit)))continue
  const V=Math.min(ch.maxV,r[v]||0)
  let I=battery?signedWord(r[i]):r[i]||0
  let sign=grid&&signedWord(r[p])<0?-1:1
  let W
  if(edit===mirror)I=r[mirror]
  if(battery&&edit===0x10b){
   if(r[edit])I=-Math.max(1,Math.abs(I))
   else if(I<0)I=0
  }
  if(battery&&edit===0x21e&&r[edit]&&(r[0x213]||r[0x22a]))I=-r[edit]
  if(edit===p||edit===va||edit===rate){
   if(edit===p){
    W=grid?signedWord(r[p]):r[p]
    if(battery)W=-W
   }else W=edit===rate?r[rate]*rating/200:sign*r[va]
  }else{
   I=Math.max(battery?-ch.maxI:0,Math.min(ch.maxI,I))
   W=V*I*sign/100
  }
  const max=Math.min(15000,Math.floor(V*ch.maxI/100))
  const limited=Math.abs(W)>max
  W=Math.sign(W)*Math.min(max,Math.round(Math.abs(W)))
  if(!V||!W)I=0
  else if(limited||edit===p||edit===va||edit===rate)I=Math.round(Math.abs(W)*100/V)*(battery?Math.sign(W):1)
  put(v,V);put(i,I);put(p,battery?Math.max(0,-W):W)
  if(va)put(va,Math.abs(W))
  if(mirror){put(mirror,I);put(rate,W*200/rating)}
  if(battery){
   put(0x10b,I<0?1:0)
   put(0x21e,Math.min(r[0x21e]||0,Math.max(0,-I)))
  }
 }
 if(!r[0x213]&&!r[0x22a]){put(0x21e,0);put(0x215,0)}
 if(!r[0x216]&&!r[0x22c]){put(0x218,0);put(0x21a,0)}
 else put(0x21a,100)
 return changed
}
// Balance manual sources against the two line meters. A disconnected or
// saturated grid leaves the remaining shortfall or surplus visible.
function balanceGrid(r){
 const power=meterChannels.map(ch=>meterValues(r,ch)[2])
 const net=power[5]+power[6]+(r[0x240]?signedWord(r[0x240]):0)+(r[0x241]?signedWord(r[0x241]):0)-power[0]-power[1]-power[2]
 const total=Math.abs(net),cap=a=>Math.min(15000,(r[a]||0)*10)
 const first=Math.min(cap(0x213),Math.max(total-cap(0x22a),Math.round(total/2)))
 const changed=new Set()
 for(const [p,w] of [[0x23a,first],[0x23b,Math.min(cap(0x22a),total-first)]]){
  r[p]=(Math.sign(net)*w)&65535
  for(const a of coupleMeters(r,p))changed.add(a)
 }
 return changed
}
function manualPreset(t){
 const r=defaults()
 if(t==='dark')for(const a of [258,263,264,265,271,272,273,270,267])r[a]=0
 if(t==='low')Object.assign(r,{256:9,257:457,258:65386})
 if(t==='out'){
  for(const a of [...groups.Grid,...extras.Grid])r[a[1]]=a[1]===0x210?2:0
  // With the grid gone, charge storage
  // with the difference between available solar and demand.
  r[0x10e]=r[0x109]+r[0x111]-r[0x21b]-r[0x232]
  coupleMeters(r,0x10e)
 }else coupleMeters(r)
 balanceGrid(r)
 return r
}
if(typeof module!=='undefined')Object.assign(module.exports,{coupleMeters,meterChannels,meterValues,signedWord,balanceGrid,manualPreset})
