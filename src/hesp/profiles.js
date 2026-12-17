'use strict'
// Run the C28x profile initializer at word A4614 from the supplied release.
// Only instructions reached for selectors 0..2 are implemented. Any additional
// path is an error, never substituted with another profile or a nominal voltage.
const profileRelease=typeof module==='undefined'?firmwareSet:require('./release')
const startPC=profileRelease.six?0xa3d7b:0xa4614
const profileNames=['Italy · CEI 0-21','Germany · VDE-AR-N 4105','Europe · EN 50549-1']
function profileProgram(){
 const {base,words}=profileRelease.image('main')
 const end=profileRelease.six?0xa3f33:0xa4767
 return new Uint8Array(words.buffer,(startPC-base)*2,(end-startPC)*2)
}
const profileBytes=profileProgram()
function runProfile(selector){
 if(!Number.isInteger(selector)||selector<0||selector>=profileNames.length)return null
 const ram=new Uint16Array(65536),written=new Set(),trace=[]
 let pc=startPC,acc=selector,xar2=0,xar1=0,xar4=0,xar5=0,dp=0,cmp=0,sp=0xb000
 const next=()=>{const off=(pc++-startPC)*2
  if(off<0||off+1>=profileBytes.length)throw Error('Profile branch outside captured program')
  return profileBytes[off]|profileBytes[off+1]<<8
 }
 const store=(at,v)=>{ram[at]=v;written.add(at)}
 function target(loc){
  if(loc<64)return (dp<<6)+loc
  if(loc===0xc4)return xar4
  if(loc===0xc5)return xar5
  throw Error('Unexpected C28x addressing mode')
 }
 function branch(n){
  switch(n){case 0:return cmp!==0;case 1:return cmp===0;case 2:return cmp>0;case 3:return cmp>=0;case 15:return true}
  throw Error('Unexpected C28x condition')
 }
 for(let count=0;count<160;count++){
  const start=pc,op=next(),lo=op&255,hi=op>>8
  trace.push(start)
  if(op===0xb2bd){ram[sp++]=xar1;ram[sp++]=xar1>>>16}
  else if(op===0xaabd){ram[sp++]=xar2;ram[sp++]=xar2>>>16}
  else if(op===0x5aa9)xar2=acc&65535
  else if(op===0x86be){xar2=ram[--sp]<<16|ram[--sp]}
  else if(op===0x8bbe){xar1=ram[--sp]<<16|ram[--sp]}
  else if(hi===0x52)cmp=(acc<<16>>16)-lo
  else if(op===0x59a9)xar1=acc&65535
  else if((hi&240)===0x60){if(branch(hi&15))pc=start+(lo<<24>>24)}
  else if((op&0xfff0)===0xffe0){const disp=next()<<16>>16;if(branch(lo&15))pc=start+disp}
  else if(op===0x761f)dp=next()
  else if(op===0x8f00)xar4=next()
  else if(op===0xa8a9)acc=xar4
  else if(op===0xff10)acc=(acc+next())>>>0
  else if(op===0x83a9)xar5=acc
  else if(op===0x8aa9)xar4=acc
  else if(hi===0x28)store(target(lo),next())
  else if(op===0x56bf){const word=next();store(target(word&255),word>>>8)}
  else if(hi===0x18||hi===0x1a){const addr=target(lo),v=next();store(addr,hi===0x18?ram[addr]&v:ram[addr]|v)}
  else if(op===6){
   if(sp!==0xb000||start!==(profileRelease.six?0xa3f32:0xa4766))throw Error('Unexpected C28x return')
   const values={}
   for(let j=0;j<=32;j++){
    if(!written.has((profileRelease.six?0xcb6c:0xcb60)+j))throw Error('Incomplete profile')
    values[0xe404+j]=ram[(profileRelease.six?0xcb6c:0xcb60)+j]
   }
   return {selector,name:profileNames[selector],trace,values}
  }else throw Error('Unrecognized instruction '+op.toString(16)+' at '+start.toString(16))
 }
 throw Error('C28x profile instruction limit')
}
if(typeof module!=='undefined')module.exports={runProfile,profileNames,profileBytes}
