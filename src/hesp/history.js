'use strict'
// Backing store for the controller's 32 physical slots. The display still
// polls them over the UART and formats the codes, labels, dates and pages.
const historyCPU=typeof module==='undefined'?controllerWrites:require('./controller')
class BenchHistory {
 constructor(){
  this.words=new Uint16Array(32*16)
  this.next=0;this.count=0;this.active=0;this.revision=0;this.last=''
  this.onChange=()=>{}
 }
 clear(){
  this.words.fill(0);this.next=0;this.count=0;this.last='Cleared saved fault records'
  // Keep the active level. A held fault is not a fresh rising edge.
  this.revision++;this.onChange(this)
 }
 restore(data){
  if(!data||data.version!==1||!Array.isArray(data.words)||data.words.length!==512||
    !data.words.every(n=>Number.isInteger(n)&&n>=0&&n<=65535)||
    !Number.isInteger(data.next)||data.next<0||data.next>=32||
    !Number.isInteger(data.count)||data.count<0||data.count>32)return false
  if(data.count<32&&data.next!==data.count)return false
  for(let j=0;j<32;j++){
   let code=data.words[16*j]
   if(j<data.count?(code<1||code>63):code!==0)return false
  }
  this.words.set(data.words);this.next=data.next;this.count=data.count;this.revision++
  return true
 }
 save(){return {version:1,next:this.next,count:this.count,words:Array.from(this.words)}}
 observe(code,time,manual=false){
  if(code===this.active)return
  const previous=this.active
  this.active=code
  if(!code)return
  if(!Number.isInteger(code)||code<1||code>63){
   this.last='Unmapped fault '+code+' was not recorded';this.revision++;return
  }
  // The twelve extra diagnostic words depend on internal controller samples
  // which the virtual peer cannot establish. Never present zeros as measurements.
  const slot=this.next
  const result=historyCPU.recordFault(code,{slot,time,previous,manual,snapshot:new Array(15).fill(0)})
  if(!result.record){
   this.last='Code '+code+' was filtered by the controller. No new row.'
   this.revision++;this.onChange(this);return
  }
  this.words.set(result.record,slot*16)
  this.next=result.next;this.count=Math.min(32,this.count+1)
  this.last='Code '+code+' saved on page '+(1+(slot>>2))+', row '+(1+slot%4)
  this.revision++;this.onChange(this)
 }
 publish(regs){regs.set(this.words,0xf800)}
 list(){
  return Array.from({length:this.count},(_,j)=>{
   const slot=(this.next-j+31)%32,i=16*slot
   const numbers=[]
   for(let k=1;k<=3;k++)numbers.push(this.words[i+k]>>8,this.words[i+k]&255)
   const [yy,mo,dd,h,m,s]=numbers.map(n=>String(n).padStart(2,'0'))
   return {code:this.words[i],time:yy+'-'+mo+'-'+dd+' '+h+':'+m+':'+s,page:1+(slot>>2),row:1+slot%4}
  })
 }
}
if(typeof module!=='undefined')module.exports=BenchHistory
