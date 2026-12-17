'use strict'
// Original local program images. All instruction fetches are word addressed.
// Application startup and isolated version routines have distinct memory.
const processors=(()=>{
 const core=typeof module==='undefined'?controllerWrites:require('./controller')
 const {six,image}=typeof module==='undefined'?firmwareSet:require('./release')
 const hex=x=>x.toString(16).toUpperCase().padStart(6,'0')
 // GPIO91 data, GPIO92 clock. A released line is pulled high. Decode
 // transitions even with no device present. Writes affect a private copy.
 class SerialMemory{
  constructor(bytes){
   if(bytes&&(!(bytes instanceof Uint8Array)||bytes.length<256||bytes.length>65536||
    (bytes.length&(bytes.length-1))))throw Error('Expected a power of two from 256 to 65,536 bytes.')
   this.bytes=bytes?.slice()
   this.lines=3;this.driveLow=false;this.active=false;this.ptr=0
   this.starts=0;this.misses=0;this.reads=0;this.writes=0;this.addresses=new Set()
  }
  edge(io){
   const pins=((io.get(0x7f11)|~io.get(0x7c8b))>>>11)&3
   const before=this.lines
   if(pins===before)return
   this.lines=pins
   if((before&pins&2)&&(pins^before)&1){
    this.active=!(pins&1);this.driveLow=false
    if(this.active){this.starts++;this.phase='address';this.bits=0;this.value=0}
    return
   }
   if(!this.active)return
   if(!(before&2)&&(pins&2)){
    if(this.bits<8)this.value=(this.value<<1)|(pins&1)
    else this.masterAck=!(pins&1)
    this.bits++
   }else if((before&2)&&!(pins&2)){
    if(this.bits===8){
     this.driveLow=false
     if(this.phase==='read'){this.reads++;this.advance()}
     if(this.phase==='address'){
      this.addresses.add(this.value>>>1)
      this.selected=!!this.bytes&&(this.value>>>1)===0x50
      if(!this.selected)this.misses++
     }
     if(this.phase!=='read')this.driveLow=this.selected
    }else if(this.bits===9){
     this.driveLow=false;this.bits=0
     if(!this.selected){this.active=false;return}
     switch(this.phase){
      case 'address':this.phase=this.value&1?'read':'high';break
      case 'high':this.high=this.value;this.phase='low';break
      case 'low':this.ptr=((this.high<<8)|this.value)%this.bytes.length;this.phase='write';break
      case 'write':this.bytes[this.ptr]=this.value;this.writes++;this.advance();break
      case 'read':if(!this.masterAck)this.active=false;break
     }
     this.value=0
    }
    if(this.active&&this.phase==='read'&&this.bits<8)this.driveLow=!(this.bytes[this.ptr]&(128>>this.bits))
   }
  }
  advance(){this.ptr=(this.ptr+1)%this.bytes.length}
  report(){
   return {capacity:this.bytes?.length||0,starts:this.starts,noReply:this.misses,
    addresses:[...this.addresses].map(v=>'0x'+v.toString(16)),reads:this.reads,writes:this.writes}
  }
 }
 class Processor{
  constructor(name,entry,end,budget=500000,inputs={}){
   this.name=name;this.image=inputs.program??image(name);this.entry=entry??this.image.entry;this.end=end;this.budget=budget
   this.clock={oscillator:inputs.oscillator??true,lockTicks:inputs.lockTicks??128}
   this.pin=inputs.pin??0
   if(!Number.isFinite(this.pin)||this.pin<0||this.pin>1)throw Error('Pin level must be between 0 and 1')
   this.mode=inputs.mode??'strict'
   this.adcRuns=0;this.nextADC=Infinity;this.serial=name==='main'?new SerialMemory(this.mode==='strict'?undefined:inputs.memory):null
   this.serialReads=0;this.pinReads=0;this.ecapStart=new Map()
   this.calReads=new Set();this.calibration=new Map()
   if(this.mode==='model'){
    // Only those OTP slots checked by the main firmware are erased.
    // The grid chip makes an unconditional call. A separate clean-room
    // C28x program writes nominal trims then returns via the ordinary RPC.
    if(name==='main'){
     for(const ptr of [0x703ac,0x703ae,0x703b0,0x703b2,0x703b4])this.calibration.set(ptr,0xffff)
    }else{
     const offset=inputs.gridOffset??0
     if(!Number.isInteger(offset)||offset< -256||offset>255)throw Error('Grid trim out of range')
     const routine=[0x761f,0x1c5,0x2800,0,0x2801,offset&511,0x761f,0x1c0,0x2814,0,0x2816,0,6]
     routine.forEach((w,i)=>this.calibration.set(0x3d7c80+i,w))
    }
   }else if(this.mode==='capture'){
    const words=inputs.otp,base=name==='main'?0x70000:0x3d7c00
    if(!(words instanceof Uint16Array)||words.length!==(name==='main'?2048:1024))throw Error('Incorrect calibration image size')
    words.forEach((w,i)=>this.calibration.set(base+i,w))
   }else if(this.mode!=='strict')throw Error('Unknown processor mode')
   this.tasks=[];this.timers=new Map();this.lockAt=Infinity;this.lockCount=0
   this.x=new Uint32Array(8);this.ram=new Map();this.modes=new Set()
   this.eallow=false;this.st0=0;this.st1=0;this.ier=0;this.ifr=0;this.steps=0;this.reason='';this.visits=new Map()
   this.tail=[];this.transfers=[];this.io=new Map();this.initialized=new Map()
   // Isolated reset-state fixtures. Unknown registers fail on first read.
   const resets=name==='main'?[0x5d22e,0x5d208,0x5d20e,0x5d214,0x5d216,0x5d222,0x5f820,0x5f824,0x5f81e,0x7022,0x7029,0x50b4,0x7988,0x798a,0x798c,0x798e,0x7072,0x7074,0x7076,0x7078,0x5d22c,0x5d37c,0x5d12c,0x5d008,0x5d1b6,0x5fb00,0x0ce0]:[0x701c]
   const ranges=name==='main'?[[0x48000,0x48200],[0x4a000,0x4a200],[0x5000,0x50c0],[0x5c00,0x5c30],[0x5c80,0x5d80],[0x6100,0x6130],[0x7200,0x7240],[0x7300,0x7380],[0x7900,0x79a0],[0x7a00,0x7b80]]:
    [[0xa80,0xae0],[0x6400,0x6440],[0x6800,0x6900],[0x6a00,0x6a20],[0x6f80,0x7000],[0x7010,0x7030],[0x7040,0x7080],[0x7100,0x7180],[0x7900,0x7940]]
   ranges.push([0xce0,0xd00])
   for(const [start,end] of ranges)for(let a=start;a<end;a++)this.io.set(a,0)
   for(const base of [0xc00,0xc08,0xc10]){
    for(let i=0;i<8;i++)this.io.set(base+i,i<4?0xffff:i===4?0x10:0)
   }
   if(name==='main'){
    for(let a=0x1400;a<0x1580;a++)this.io.set(a,0)
    for(let a=0x7400;a<0x7600;a++)this.io.set(a,0)
    for(let a=0x4000;a<0x4c00;a++)this.io.set(a,0)
    for(let a=0x7c00;a<0x7d80;a++)this.io.set(a,0)
    for(let a=0x7f00;a<0x7f30;a++)this.io.set(a,0)
    for(let a=0x5f400;a<0x5f480;a++)this.io.set(a,0)
   }
   if(name==='main')for(let i=0;i<=16;i++)resets.push(0x5d322+2*i)
   for(const addr of resets){this.io.set(addr,0);this.io.set(addr+1,0)}
  }
  iack(mask){
   if(this.name!=='main'||mask!==128)throw Error('Unsupported CLA trigger '+hex(mask))
   const Unit=typeof module==='undefined'?SamplingUnit:require('./cla')
   const unit=new Unit(this)
   const event={mask,pc:hex(this.pc),entry:hex(this.read(0x1407)),completed:false}
   this.tasks.push(event)
   try{
    unit.run(8);event.completed=true
    // Observed ADCA interrupt 3 -> CLA task 7. Only schedule the registered
    // trigger when ePWM3 SOCA and its up/down time base are enabled.
    this.sampler=unit
    this.armADC()
   }
   finally{event.steps=unit.trace.length;event.last=hex(unit.trace.at(-1))}
  }
  armADC(){
   const io=this.io,period=io.get(0x4263)
   const enabled=period&&(io.get(0x5d323)&4)&&(io.get(0x4200)&3)===2&&
    (io.get(0x42a4)&0x800)&&(io.get(0x42a6)&0x300)===0x100&&
    (io.get(0x741f)>>4&31)===9&&(io.get(0x7408)&63)===0x27&&
    (io.get(0x7989)&255)===3&&(io.get(0x1425)&64)
   // Approximate event timing, two SYSCLK ticks per ePWM clock.
   this.nextADC=enabled?this.steps+4*period:Infinity
  }
  visit(pc,sp,dp,acc,rpc){
   if(this.steps>=this.lockAt){
    const lock=this.name==='main'?0x5d216:0x7011
    this.io.set(lock,this.io.get(lock)|1);this.lockAt=Infinity;this.lockCount++
   }
   if(pc===0x3d7c80&&this.calibration.has(pc)&&(!this.eallow||!(this.io.get(0x701c)&8)))throw Error('Grid calibration requires ADC clock and protected writes')
   this.pc=pc;this.sp=sp;this.dp=dp;this.acc=acc;this.rpc=rpc
   if(this.steps>=this.nextADC){
    this.armADC()
    if(this.nextADC!==Infinity){this.sampler.run(7,true);this.adcRuns++}
   }
   this.steps++;this.tail.push(pc);if(this.tail.length>20)this.tail.shift()
   this.visits.set(pc,(this.visits.get(pc)||0)+1)
  }
  // C28x CPU timers. Time is in instruction ticks, not wall seconds.
  // Timer 2 may use an oscillator independent of the CPU clock.
  timer(base){
   const io=this.io,ctrl=io.get(base+4),last=this.timers.get(base)
   if(last==null||ctrl&16)return
   const mult=io.get(0x5d214),div=io.get(0x5d222)&63
   const pll=io.get(0x5d20e)&2?(mult&127)+((mult>>8)&3)/4:1
   const rate=base===0xc10&&(io.get(0x5d37c)&7)?Math.max(1,pll/Math.max(1,2*div)):1
   const prescale=1+(io.get(base+6)&255)+256*(io.get(base+7)&255)
   const period=io.get(base+2)+65536*io.get(base+3)+1
   const elapsed=Math.floor((this.steps-last)/(rate*prescale))
   if(elapsed<1)return
   const count=io.get(base)+65536*io.get(base+1)-elapsed
   if(count<0)io.set(base+4,ctrl|0x8000)
   const updated=((count%period)+period)%period
   io.set(base,updated&65535);io.set(base+1,updated>>>16)
   this.timers.set(base,last+elapsed*rate*prescale)
  }
  convert(fraction){
   if(!Number.isFinite(fraction))throw Error('Invalid pin level')
   const grid=this.name==='grid',raw=this.io.get(grid?0x7141:0x74bb)||0
   const offset=grid?raw<<23>>23:raw<<24>>24
   return Math.max(0,Math.min(4095,Math.round(fraction*4096+offset)))
  }
  read(a){
   if(this.mode!=='strict'&&this.name==='main'&&(a===0xb26||a===0xb27)){
    if(a===0xb27)return this.convert(0)
    this.pinReads++
    return this.convert(this.pin)
   }
   if(this.name==='main'&&a>=0x5000&&a<0x50c0&&(a&31)<2){
    const base=a&~31,start=this.ecapStart.get(base)
    if(start!=null){
     const value=(this.io.get(base)+65536*this.io.get(base+1)+this.steps-start)>>>0
     return a===base?value&65535:value>>>16
    }
   }
   if(a>=0xc00&&a<0xc18)this.timer(a&~7)
   // GPIO91 becomes a pulled-up input when the program releases the data line.
   if(this.name==='main'&&a===0x7f11&&!(this.io.get(0x7c8b)&0x800)){
    this.serialReads++
    return this.serial.driveLow?this.io.get(a)&~0x800:this.io.get(a)|0x800
   }
   if(this.calibration.has(a)){this.calReads.add(a);return this.calibration.get(a)}
   const offset=a-this.image.base
   if(offset>=0&&offset<this.image.words.length)return this.image.words[offset]
   if(this.ram.has(a))return this.ram.get(a)
   if(this.io.has(a))return this.io.get(a)
   if(this.name==='main'&&a>=0xb000&&a<0xc000)return 0 // cold stack SRAM
   if(this.mode!=='strict'&&a!==this.pc&&(a<0x800||a>=0x8000&&a<(this.name==='main'?0x1c000:0x9000)))return 0 // zeroed SRAM fixture
   this.missing=a
   throw Error((a===this.pc?'Missing code at ':'Unmapped read at ')+hex(a))
  }
  write(a,n){
   if(this.calibration.has(a))throw Error('Write to read-only calibration memory')
   if(!Number.isInteger(a)||a<0||a>=this.image.base)throw Error('Write outside writable memory at '+hex(a))
   if(a>=0xc00&&a<0xc18){
    const base=a&~7
    this.timer(base)
    if(a===base+4){
     if(n&32){this.io.set(base,this.io.get(base+2));this.io.set(base+1,this.io.get(base+3))}
     n=(n&0x7fdf)|(this.io.get(a)&~n&0x8000)
     this.timers.set(base,this.steps)
    }
   }
   if(this.name==='main'&&a>=0x5000&&a<0x50c0&&[0,1,21].includes(a&31)){
    const base=a&~31
    if(this.ecapStart.has(base)){
     const lo=this.read(base),hi=this.read(base+1)
     this.io.set(base,lo);this.io.set(base+1,hi)
    }
    if((a===base+21?n:this.io.get(base+21))&16)this.ecapStart.set(base,this.steps)
    else this.ecapStart.delete(base)
   }
   if((a===0x48040||a===0x4a040)&&n===0x1a){
    const base=a-0x40
    for(let i=0;i<0x200;i++)this.io.set(base+0x1000+i,0)
    this.io.set(a,0x25)
    return
   }
   if(a===0x7021&&this.name==='grid'){
    this.io.set(0x7011,this.io.get(0x7011)&~1)
    this.lockAt=this.clock.oscillator?this.steps+this.clock.lockTicks:Infinity
   }
   if(a===0x5d214){
    this.io.set(0x5d216,0)
    this.lockAt=this.clock.oscillator&&(n&127)?this.steps+this.clock.lockTicks:Infinity
   }
   if(a===0x7c8b&&this.serial){
    this.io.set(a,n&65535);this.serial.edge(this.io);return
   }
   if((a>=0x7f00&&a<0x7f30)||(this.name==='grid'&&a>=0x6fc0&&a<0x6fd0)){
    const data=(a&~7)+(a&1),old=this.io.get(data)
    const op=(a>>1)&3
    this.io.set(data,(op===1?old|n:op===2?old&~n:op===3?old^n:n)&65535)
    if(data===0x7f11&&this.serial)this.serial.edge(this.io)
    return
   }
   if([0x5f412,0x5f432,0x5f452,0x5f472].includes(a)){
    this.io.set(a+2,this.io.get(a+2)|n)
   }
   if(this.sampler&&[0x5d323,0x4200,0x4263,0x42a4,0x42a6,0x741f,0x7408,0x7989,0x1425].includes(a)){
    this.io.set(a,n&65535);this.armADC();return
   }
   if(this.io.has(a)||a>=0x20000||a>=0x7000&&a<=0x7fff){this.io.set(a,n&65535);return}
   if(this.transfers.at(-1)?.pc===this.pc&&this.transfers.at(-1).block)this.initialized.set(a,n&65535)
   this.ram.set(a,n&65535)
  }
 }
 function boot(name,budget,inputs){return core.executeImage(new Processor(name,undefined,undefined,budget,inputs))}
 function identity(){
  const main=new Processor('main',six?0xa06ab:0x9c48c,six?0xa06bc:0x9c49d)
  main.ram.set(0xc048,0xc900);main.ram.set(0xc049,0)
  core.executeImage(main)
  const grid=core.executeImage(new Processor('grid',six?0x3f0e8e:0x3f099a,six?0x3f0e93:0x3f099f))
  if(main.reason||grid.reason)throw Error(main.reason||grid.reason)
  return {major:main.read(core.location(0x14)),minor:main.read(core.location(0xa)),grid:grid.read(six?0x4db:0x49b)}
 }
 // Execute the original 1807B..1808E sampling instructions copied from
 // flash during startup. Keep the halted boot state immutable.
 function adc(main,values,zero){
  if(values.length!==4||zero.length!==2||![...values,...zero].every(n=>Number.isInteger(n)&&n>=0&&n<=4095))
   throw Error('Expected 12-bit converter inputs')
  const probe=new Processor('main',six?0x180cf:0x1807b,six?0x180e3:0x1808f)
  for(let a=probe.entry;a<probe.end;a++)probe.ram.set(a,main.read(a))
  ;[0xb20,0xb24,0xb22,0xb25].forEach((a,i)=>probe.io.set(a,values[i]))
  probe.ram.set(six?0xfca0:0xf2df,zero[0]);probe.ram.set(six?0xfca9:0xf2e8,zero[1])
  core.executeImage(probe)
  if(probe.reason)throw Error(probe.reason)
  return [probe.read(six?0xfc9c:0xf2db),probe.read(six?0xfca5:0xf2e4)].map(n=>n<<16>>16)
 }
 function readMemory(buffer){
  const bytes=new Uint8Array(buffer)
  new SerialMemory(bytes) // Validate before changing the active fixture.
  return bytes
 }
 function readOTP(name,buffer){
  const bytes=name==='main'?4096:2048
  if(buffer.byteLength!==bytes)throw Error('Expected '+bytes+' bytes for the '+name+' chip.')
  const view=new DataView(buffer)
  return Uint16Array.from({length:bytes/2},(_,i)=>view.getUint16(2*i,true))
 }
 function report(m){
  const grid=m.name==='grid',polls=grid?m.visits.get(six?0x3f1dc1:0x3f1ae8)||0:0
  const measured=grid?undefined:m.ram.get(six?0x1041f:0xf9d5)
  return {image:m.name,mode:m.mode,calibrationWords:m.calReads.size,tasks:m.tasks,
   timedTasks:m.adcRuns,adcReads:m.pinReads,pinFraction:m.pin,converted:m.convert(m.pin),
   startupReading:measured,polls,serial:m.serial?.report(),serialInputReads:m.serialReads,entry:hex(m.entry),steps:m.steps,distinct:m.visits.size,
   initializationWords:m.initialized.size,clockLocks:m.lockCount,stop:hex(m.pc),
   reason:m.reason,lastPCs:m.tail.map(hex),stack:hex(m.sp),rpc:hex(m.rpc)}
 }
 return {boot,identity,hex,adc,report,readOTP,readMemory}
})()
if(typeof module!=='undefined')module.exports=processors
