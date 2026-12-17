const picker=document.getElementById('pickBundle')
const profileChoice=document.getElementById('package')
const importState=document.getElementById('importState')
for(const [id,p] of Object.entries(catalog.profiles)){
 const option=document.createElement('option')
 option.value=id
 option.textContent=p.version+' · '+p.benchWatts/1000+' kW test'
 profileChoice.append(option)
}
if(location.hash==='#6kw')profileChoice.value='hesp-833'
picker.onchange=async()=>{
 if(!picker.files.length)return
 picker.disabled=profileChoice.disabled=true
 importState.textContent='Checking file fingerprints…'
 let bundle
 try{
  bundle=await catalog.browser(picker.files,profileChoice.value)
 }catch(err){
  importState.textContent=err.message
  picker.disabled=profileChoice.disabled=false
  return
 }finally{picker.value=''}
 const entry=document.getElementById('entry'),workspace=document.getElementById('workspace')
 entry.hidden=true
 workspace.hidden=false
 try{startAtlas(bundle)}
 catch(err){
  workspace.hidden=true
  entry.hidden=false
  importState.textContent='Startup stopped. '+err.message+' Reload to retry.'
 }
}
