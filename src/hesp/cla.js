'use strict'
// CPU-loaded CLA program RAM, executed on separate task memory. Only the
// observed task 1/5/7/8 instruction forms are supported. All branches below
// retire three delay slots. No display variables or plant outputs are written.
class SamplingUnit{
 constructor(main){
  if(main.name!=='main'||main.ram.get(0x9000)===undefined)throw Error('CLA program RAM has not been loaded')
  this.main=main
  this.six=main.read(0x1400)===0xad6e
  this.task=this.six?1:7
  this.mem=new Map([[0x8004,0],[0x7f08,main.read(0x7f08)]])
  this.f32=new Float32Array(1);this.u32=new Uint32Array(this.f32.buffer)
  this.mem.set(0x14b6,0)
  this.inputs=[];this.output=[];this.count=0
 }
 read(a){
  if(!this.mem.has(a))throw Error('Missing CLA data '+a.toString(16))
  return this.mem.get(a)
 }
 sample(a,b,signals,overflow=false){
  if(![a,b].every(v=>Number.isInteger(v)&&v>=0&&v<=65535))throw Error('ADC word outside range')
  if(signals.length!==4||!signals.every(Number.isFinite))throw Error('Expected four shared samples')
  this.mem.set(0xb26,a);this.mem.set(0xb27,b)
  this.mem.set(this.six?0x7485:0x7405,overflow?1:0)
  for(const addr of [0x7484,0x7486,0x7404,0x7406,0x42aa,0x46aa,0x7f0a,0x7f0c])this.mem.set(addr,0)
  // The real table is populated later than the available cold boot. Four
  // separate float inputs form an explicit, local shared-memory fixture.
  signals.forEach((value,j)=>{
   this.f32[0]=value
   this.mem.set((this.six?0x1576:0x1574)+2*j,0x8100+j*2);this.mem.set(0x8100+j*2,this.u32[0])
  })
  this.run(this.task)
  this.count++
  const slot=(this.read(0x7f08)>>>4)&3
  this.inputs[slot]=[a,b]
  this.output=Array.from({length:4},(_,i)=>this.read((this.six?0x14a8:0x14b6)+2*i)|0)
  return slot
 }
 run(task,shared=task===8){
  const main=this.main
  const get16=a=>shared?main.read(a):this.read(a)
  const put16=(a,v)=>shared?main.write(a,v&65535):this.mem.set(a,v&65535)
  const get32=a=>shared?get16(a)|(get16(a+1)<<16):this.read(a)
  const put32=(a,v)=>{if(shared){put16(a,v);put16(a+1,v>>>16)}else this.mem.set(a,v)}
  if(!shared&&task!==5&&task!==this.task)throw Error('Unverified task')
  const code=this.main.ram,r=new Uint32Array(4),stack=[]
  let pc=this.main.read(0x1400+task-1),delay=0,target=0,cmp=0,mar=0
  this.trace=[]
  for(let step=0;step<(shared?4096:256);step++){
   const here=pc,operand=code.get(pc),op=code.get(pc+1)
   this.trace.push(here);pc+=2
   if(op===0x7f80)return
   if(op===0x79c0)this.flags=operand&255
   else if(op===0x7fa0){} // MNOP
   else if((op&0xfffc)===0x7840)r[op&3]=operand<<16
   else if((op&0xfffc)===0x7880)r[op&3]=(r[op&3]&0xffff0000)|operand
   else if(op===0x7580)r[0]=get16(operand)&65535
   else if(op===0x75c0){
    if(shared)put16(operand,r[0])
    else if(operand===0x7f0a)this.mem.set(0x7f08,this.read(0x7f08)|r[0])
    else if(operand===0x7f0c)this.mem.set(0x7f08,this.read(0x7f08)&~r[0])
    else this.mem.set(operand,r[0]&65535)
   }
   else if(op===0x7ac0&&(operand&0xf0)===0xf0)r[operand&3]=r[operand>>2&3]
   else if(op===0x7bc0&&operand===61)r[1]<<=16
   else if(op===0x7b40&&operand===61)r[1]>>=16
   else if(op===0x7fd0)mar=(r[0]+operand)&65535
   else if(op===0x75d1&&operand===0)put16(mar,r[1])
   else if(op===0x7fc0)mar=operand
   else if(op===0x7680)put16(operand,mar)
   else if(op===0x74c0||op===0x74d0)put32(operand,r[op>>4&1])
   else if(op===0x74c5||op===0x74d5)put32((mar+operand)&65535,r[op>>4&1])
   else if(op===0x74c1||op===0x74d1){put32(mar,r[op>>4&1]);mar=(mar+operand)&65535}
   else if(op===0x73c0||op===0x73d0)r[op>>4&1]=get32(operand)
   else if(op===0x77c0){
    this.u32[0]=operand<<16;const add=this.f32[0]
    this.u32[0]=r[0];this.f32[0]+=add;r[0]=this.u32[0]
   }
   else if(op===0x7bc0&&operand===60)r[0]<<=16
   else if(op===0x7b80&&operand===60)r[0]>>>=16
   else if(op===0x7b40&&operand===60)r[0]>>=16
   else if(op===0x7f20)cmp=(r[operand&3]|0)-(r[operand>>2&3]|0)
   else if(op===0x7cc0)r[operand&3]=r[operand>>2&3]+r[operand>>4&3]
   else if(op===0x7c80||op===0x7c60){
    const x=r[operand>>2&3],y=r[operand>>4&3]
    r[operand&3]=op===0x7c80?x|y:x&y
   }
   else if(op===0x7600)mar=get16(operand)
   else if(op===0x73c1&&operand===0)r[0]=get32(mar)
   else if(op===0x7d60&&operand===0){
    this.u32[0]=r[0];r[0]=Math.trunc(this.f32[0])
   }
   else if([0x799f,0x79af,0x7980,0x7982,0x7981,0x7984,0x798e].includes(op)){
    const take=op===0x7980?cmp!==0:op===0x7982?cmp>0:op===0x7981?cmp===0:op===0x7984?cmp<0:true
    if(op===0x799f)stack.push(here+8)
    if(take){
     target=op===0x79af?stack.pop():here+(operand<<16>>16)
     delay=4
    }
   }else throw Error('Unsupported CLA instruction at '+here.toString(16))
   if(delay&&!--delay)pc=target
  }
  throw Error('CLA task did not reach MSTOP')
 }
}
if(typeof module!=='undefined')module.exports=SamplingUnit
