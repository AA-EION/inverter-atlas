'use strict'
const firmwareSet=(()=>{
 const bundle=typeof module==='undefined'?atlasBundle:
   require('../catalog').local(process.env.ATLAS_DIR,process.env.ATLAS_ID)
 const {profile,files,id}=bundle
 const cache={}
 function image(name){
  if(!['main','grid'].includes(name))throw Error('Unknown controller')
  if(cache[name])return cache[name]
  const bytes=files[name],words=new Uint16Array(bytes.length/2)
  for(let i=0;i<words.length;i++)words[i]=bytes[2*i]|bytes[2*i+1]<<8
  const base=name==='main'?0x84000:0x3f0000
  return cache[name]={name,base,entry:base+2,words,hash:profile.files[name].sha256}
 }
 return {six:id==='hesp-833',rating:profile.benchWatts,image,files,version:profile.version}
})()
if(typeof module!=='undefined')module.exports=firmwareSet
