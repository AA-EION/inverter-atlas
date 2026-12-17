'use strict'
// Ordinary touch paths observed from Home. Every action is resolved against
// the loaded touch file and the currently displayed page. Screen 41 is
// always left to the user, as are all configuration and confirmation keys.
const screenGuide=(()=>{
 const settings=[63,0xb828,3,'Settings']
 const next=[0xb840,2,'Next page'],right=[0xb866,2,'Right arrow']
 const setup=(n,name)=>[settings,[7,0xb829,n,name]]
 const routes=[
  [38,'Auto Test','The shortcut holds Down and Confirm on the simulated panel. Choose View records for voltage and frequency limits. No physical test results are supplied.',[[63,null,0,'Open Auto Test']]],
  [79,'DC bus voltages','The third inverter page shows positive, negative and total bus voltage. These measurements have no source in the model.',[[63,0xb819,5,'Inverter icon'],[6,...next],[34,...next]]],
  [104,'Generator · L2','The small lower Home icon opens generator readings. The second page shows the other leg. Generator data is unmodeled.',[[63,0xb819,6,'Generator icon'],[103,...next]]],
  [78,'Battery diagnostics','The BMS page includes health, cycle count, capacity and protection fields. A zero can mean the data source is missing.',[...setup(3,'Battery setup'),[17,0xa01e,3,'BMS data']]],
  [51,'Output voltage options','The work mode panel has a second page for phase voltages.',[...setup(2,'Work mode'),[97,...right]]],
  [102,'Peak shaving limits','The second Basic page contains grid and generator peak shaving options.',[...setup(4,'On grid setup'),[23,...right]]],
  [30,'Enter Service','This tab shows grid connection thresholds and timing. Its name refers to grid operation, and does not establish a technician menu.',[...setup(4,'On grid setup'),[23,0xa01e,2,'Enter Service']]],
  [46,'Generator options','A side arrow reveals charging and generator power fields.',[...setup(5,'Advanced setup'),[111,...right]]],
  [80,'Meter and load options','The second Other page lists meter addresses, load types and the smart meter connection point.',[...setup(5,'Advanced setup'),[111,0xa01e,2,'Other'],[47,...right]]]
 ]
 function action(panel,page,route){
  if(page===38||page===39)return panel.touches[page].find(t=>t.kind===0xfd05&&t.addr===0xb83f&&t.val===1)
  const step=route[3].find(s=>s[0]===page)
  if(!step||step[1]===null)return null
  return panel.touches[page].find(t=>t.kind===0xfd05&&t.addr===step[1]&&t.val===step[2])
 }
 return {routes,action}
})()
if(typeof module!=='undefined')module.exports=screenGuide
