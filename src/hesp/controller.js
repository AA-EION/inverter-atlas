'use strict'
// C28x word-addressed instruction runner for settings and fault recording.
// The memory map contains unmodified slices of release 8.32.121. Fail closed
// on unknown opcodes, uninitialized reads and untraced calls.
const controllerWrites=(()=>{
 const release=typeof module==='undefined'?firmwareSet:require('./release')
 const six=release.six
 const pieces=[[0x87c1b,0x87f1b],[0x9b79c,0x9b7ff],[0xab284,0xab2d9],[0x890ca,0x891e2],[0x89534,0x89582],[0x92007,0x92c57],
   [0xa4767,0xa48b7],[0xa4c8d,0xa4dbd],[0xa5ee1,0xa5ff2],[0xa7ec3,0xa7f7c],
   [0xaa0e4,0xaa15c],[0xacdfa,0xace04],[0xad2a6,0xad2bd],[0xad5dc,0xad5ed],[0xad773,0xad781],
   [0xadc59,0xadc5d],[0xaddc4,0xade5e],
   [0xaa06b,0xaa0e4],[0xac1ad,0xac1e4],
   [0x9dc5e,0x9dc8f],[0xacc2a,0xacc4b],[0xabca1,0xabcdf]]
 const rom=new Map()
 if(six){
  const main=release.image('main')
  for(let i=0;i<main.words.length;i++)rom.set(main.base+i,main.words[i])
  // The 8.33 release relocates these helper functions from flash at boot.
  for(const [src,dst,n] of [[0xafb8a,0x1a030,0x2d],[0xafbcc,0x1a072,0x13]]){
   for(let i=0;i<n;i++)rom.set(dst+i,rom.get(src+i))
  }
 }else{
  const main=release.image('main')
  for(const [base,end] of pieces)for(let a=base;a<end;a++)rom.set(a,main.words[a-main.base])
 }
 const dispatch=six?0x89034:0x890cc,targets=six?0x89d16:0xaddc4,descriptors=six?0x8949c:0x89534
 const queueBase=six?0x116f2:0x10774,slots=six?0xf880:0xeac0
 const first=new Map(),second=new Map()
 for(let i=0;i<77;i++){
  const id=rom.get(dispatch+2*i),addr=rom.get(targets+2*i)+65536*rom.get(targets+1+2*i)
  if(!first.has(id))first.set(id,addr)
 }
 for(let i=0;i<26;i++)second.set(rom.get(descriptors+3*i),rom.get(descriptors+1+3*i))
 const resolved=new Map()
 function location(id){
  if(!resolved.has(id))resolved.set(id,run(id,null,{}, {lookup:true}))
  return resolved.get(id)
 }
 const supported=[
  0xe200,0xe00d,0xe00e,0xe215,0xe21b,0xe205,0xe220,0xe021,0xe208,0xe21e,0xe20a,
  0xe204,0xe209,0xe20b,0xe01b,0xe022,0xe20f,0xe012,0xe009,0xe010,0xe00c,
  0xe206,0xe007,0xe011,0xe023,0xe013,0xdf0d,0xe20c,0xe20d,0xe20e,0xe210,
  0xe211,0xe212,0xe214,0xe037,0xe00b,0xe00a,0xe038,0xe01c,0xe01e,0xe00f,
  0xe01d,0xe01f,0xe020,0xe207,0xe403,0xe400,0xe039,0xe42a,0xe03a,0xe42b,
  0xe42c,0xe21d,0xe260,0xe221,0xe224,0xe225,0xe051,0xe052,0xe053,0xe054,
  ...Array.from({length:15},(_,i)=>0xe025+i)
 ]
 const hex=n=>n.toString(16).toUpperCase()
 const i16=n=>n<<16>>16
 const floatBuffer=new Float32Array(1),bits=new Uint32Array(floatBuffer.buffer)
 function run(id,value,regs={},env={}){
  if(!Number.isInteger(id)||id<0||id>65535)throw Error('Expected a 16-bit register')
  const machine=env.machine
  if(!machine&&!env.gridInput&&!env.fault&&!env.lookup&&!(env.panelRequest&&(id===0xe203||id===0xe202))&&!supported.includes(id))return null
  if(!env.lookup&&(!Number.isInteger(value)||value<0||value>65535))throw Error('Expected a 16-bit value')
  const r=machine?.ram??new Map(),x=machine?.x??new Uint32Array(8),seen=[],queue=[],frames=[]
  let pc=0,sp=0xb000,dp=0,acc=0,t=0,prod=0,tc=false,cmp=0,sgn=0,steps=0,entry=0,secondary=false
  let rpc=0,repeat=0,tl=0
  const al=()=>acc&65535,ah=()=>acc>>>16
  function flags(a,b=0,wide=false){
   cmp=a-b;sgn=wide?(a|0)-(b|0):i16(a)-i16(b)
  }
  function setAL(v){acc=((acc&0xffff0000)|(v&65535))>>>0;flags(al())}
  function setAH(v){acc=((acc&65535)|(v<<16))>>>0;flags(ah())}
  const read=a=>{
   if(machine)return machine.read(a)
   let n=rom.has(a)?rom.get(a):r.get(a)
   if(n===undefined)throw Error('Unmapped word '+hex(a)+' at '+hex(pc-1))
   return n
  }
  const long=a=>read(a)+65536*read(a+1)
  const store=(a,n)=>{
   if(machine){machine.write(a,n);return}
   if(a<0||a>=0x20000||!Number.isInteger(a))throw Error('Unexpected memory address '+hex(a))
   r.set(a,n&65535)
  }
  const pair=(a,n)=>{store(a,n);store(a+1,n>>>16)}
  const next=()=>read(pc++)
  function loc(v){
   if(v<64)return dp*64+v
   if(v<128)return sp-(v&63)
   if(machine&&v>=0x80&&v<=0x87)return x[v&7]++
   if(v>=0x90&&v<0xa0)return x[v&7]+(x[v>>3&1]&65535)
   if(v>=192)return x[v&7]+((v>>3)&7)
   throw Error('Unsupported operand '+hex(v)+' at '+hex(pc-1))
  }
  function get(v,wide=false){
   if(v>=0xa0&&v<=0xa7)return wide?x[v&7]:x[v&7]&65535
   if(v===0xa9)return wide?acc:al()
   if(v===0xa8)return ah()
   if(v===0xab)return wide?prod:prod&65535
   if(v===0xaa)return prod>>>16
   if(v===0xac)return wide?((t<<16)|tl)>>>0:t
   if(v===0xad)return sp
   return wide?long(loc(v)):read(loc(v))
  }
  function put(v,n,wide=false){
   if(v>=0xa0&&v<=0xa7){x[v&7]=wide?n:(x[v&7]&0xffff0000)|(n&65535);return}
   if(v===0xa9){if(wide)acc=n>>>0;else setAL(n);return}
   if(v===0xa8){setAH(n);return}
   if(v===0xab){prod=wide?n>>>0:((prod&0xffff0000)|(n&65535))>>>0;return}
   if(v===0xaa){prod=((prod&65535)|(n<<16))>>>0;return}
   if(v===0xac){if(wide){tl=n&65535;t=n>>>16}else t=n&65535;return}
   if(machine&&v===0xad){sp=n&65535;return}
   if(wide)pair(loc(v),n);else store(loc(v),n)
  }
  function branch(k){
   switch(k){
    case 0:return cmp!==0;case 1:return cmp===0;case 2:return sgn>0;case 3:return sgn>=0
    case 4:return sgn<0;case 5:return sgn<=0;case 6:return cmp>0;case 7:return cmp>=0
    case 8:return cmp<0;case 9:return cmp<=0;case 12:return !tc;case 13:return tc;case 15:return true
    default:throw Error('Unhandled condition '+k)
   }
  }
  const fl=new Float32Array(8),raw=new Uint32Array(fl.buffer)
  function execute(start,stop){
   pc=start
   while(++steps<=(machine?.budget??4500)){
    if(pc===stop&&(!frames.length||env.gridInput))return
    if(machine)machine.visit(pc,sp,dp,acc,rpc)
    const here=pc,op=next(),lo=op&255,h=op>>>8
    if(env.trace)seen.push(here)
    if(machine){
     if((op&0xffc0)===0x40){pc=((lo&63)<<16)|next();continue}
     if((op&0xffc0)===0x7640||op===0x3e67){
      const dest=op===0x3e67?x[7]:((op&63)<<16)|next()
      pair(sp,rpc);sp+=2;rpc=pc;pc=dest;continue
     }
     if(op===6){pc=rpc;sp-=2;rpc=long(sp);continue}
     if(h===0xa9){put(lo,prod,true);continue}
     if(op===0xff55){acc=(~acc)>>>0;flags(acc,0,true);continue}
     if(op===0xff5a){prod=acc;continue}
     if(h===0xcf){setAH(ah()&get(lo));continue}
     if(h===0xa8&&lo===0xa9){acc=x[4];flags(acc,0,true);continue}
     if(h===0xa0&&lo===0xa9){acc=x[5];flags(acc,0,true);continue}
     if(h===0x1e&&lo===0xa9){flags(acc,0,true);continue}
     if(h===0x2f){put(0xaa,get(lo));continue}
     if(h===0x3a){put(lo,x[0],true);continue}
     if((op&0xfff0)===0x56b0){const spec=next();if(branch(lo&15))put(spec&255,spec>>>8);continue}
     if(h===0x16){t=get(lo);acc=prod;flags(acc,0,true);continue}
     if(op===0x563b){acc=(acc<<(t&31))>>>0;flags(acc,0,true);continue}
     if(op===0xff66){setAL(al()<<(t&15));continue}
     if(h===0x89){acc=(acc&get(lo))>>>0;flags(acc,0,true);continue}
     if(h===0xcb){setAH(ah()|get(lo));continue}
     if(h===0xa3){prod=get(lo,true);continue}
     if(h===0x03){acc=(acc-get(lo,true))>>>0;flags(acc,0,true);continue}
     if(op>=0xff40&&op<=0xff4f){acc>>>=lo-63;flags(acc,0,true);continue}
     if(h===0x91){setAH(ah()&lo);continue}
     if(h===0x8b&&lo!==0xbe){x[1]=get(lo,true);continue}
     if(h===0x78||h===0x79){put(lo,x[h-0x78]);continue}
     if(h===0xc0||h===0xc1){put(lo,get(lo)&(h===0xc0?al():ah()));continue}
     if(h===0x9e){setAL(al()-get(lo));continue}
     if(h===0x2b&&repeat){for(let i=0;i<=repeat;i++)put(lo,0);repeat=0;continue}
     if(op>=0xff30&&op<=0xff3f){acc=(acc<<(lo-47))>>>0;flags(acc,0,true);continue}
     if(op===0x7626||op===0x762f){const mask=next();if(op===0x7626)machine.ier&=mask;else machine.ifr&=mask;continue}
     if(op===0x7608){store(sp++,machine.st1);continue}
     if(op===0x7600){machine.st1=read(--sp);continue}
     if(op===0x80be){x[7]=read(--sp);continue}
     if(h===0x20){put(lo,machine.ier);continue}
     if(op===0x7fbd){store(sp++,x[7]);continue}
     if(op===0x96bd){store(sp++,al());continue}
     if(op>=0xffc0&&op<=0xffcf){setAL(al()>>>(lo-191));continue}
     if(op===0x92be){setAL(read(--sp));continue}
     if(op>=0xff80&&op<=0xff8f){setAL(al()<<(lo-127));continue}
     if(op>=0xff10&&op<=0xff1f){acc=(acc+(next()<<(lo&15)))>>>0;flags(acc,0,true);continue}
     if(h===0xf0){setAL(al()^lo);continue}
     if(h===0x9d){setAH(ah()+(lo<<24>>24));continue}
     if(h===0x3c){put(lo,(get(lo)&0xff00)|(al()&255));continue}
     if(h===0x8e){x[0]=get(lo,true);continue}
     if(h===0xc3){put(lo,x[7],true);continue}
     if(h===0xf6){repeat=lo;continue}
     if(op===0x7700&&repeat){machine.repeated=(machine.repeated||0)+repeat;repeat=0;continue}
     if(op>=0xff20&&op<=0xff2f){acc=(next()<<(lo&15))>>>0;flags(acc,0,true);continue}
     if(op===0xe203){
      const spec=next(),v=raw[spec>>8&7]
      if((spec&255)===0xbd){pair(sp,v);sp+=2}else put(spec&255,v,true)
      continue
     }
     if(op===0xe2af){
      const spec=next(),src=spec&255
      if(src===0xbe)sp-=2
      raw[spec>>8&7]=src===0xbe?long(sp):get(src,true);continue
     }
     if(op===0xe2c4||op===0xe284){const s=next();fl[s>>8&7]=get(s&255,op===0xe284);continue}
     if(op===0xe693){
      const s=next(),dest=s&7
      fl[dest]=1/fl[s>>3&7]
      raw[dest]&=0xffff8000 // approximate initial reciprocal before firmware refinement
      continue
     }
     if(op>=0xe5a0&&op<=0xe5a7){cmp=sgn=fl[lo&7];continue}
     if(op===0xe6a1){const s=next();if(cmp===0)fl[s&7]=-fl[s>>3&7];continue}
     if(op===0xe700||op===0xe710||op===0xe720){
      const s=next(),a=fl[(s>>3)&7],b=fl[(s>>6)&7]
      fl[s&7]=op===0xe700?a*b:op===0xe710?a+b:a-b;continue
     }
     if(op===0xe8d0){const s=next();bits[0]=((s>>>6)|0x4000)<<16;fl[s&7]=floatBuffer[0]-fl[(s>>3)&7];continue}
     if(op===0xe6cf){const s=next();raw[s&7]=raw[(s>>3)&7];continue}
     if((op&0xfff0)===0x56c0){const disp=i16(next());if(branch(lo&15))pc=here+disp;continue}
     if(op===0xe688){const s=next();raw[s&7]=Math.trunc(fl[(s>>3)&7]);continue}
     if(op===0x5617){
      const divisor=get(next()&255,true)
      for(let i=0;i<=repeat;i++){
       const partial=2*acc+(prod>>>31),carry=partial>=divisor
       acc=(carry?partial-divisor:partial)>>>0
       prod=(2*prod+Number(carry))>>>0
      }
      repeat=0;flags(acc,0,true);continue
     }
     if(op===0x5665){prod=Math.imul(get(0xac,true),get(next()&255,true))>>>0;continue}
     if(op===0x7623){machine.ier|=next();continue}
     if(h===0x9f){setAH(ah()-get(lo));continue}
     if(h===0x25){acc=(get(lo)<<16)>>>0;flags(acc,0,true);continue}
     if(h===0x1f){
      const divisor=get(lo)*65536
      for(let i=0;i<=repeat;i++){
       const partial=2*acc,carry=partial>=divisor
       acc=(carry?partial-divisor+1:partial)>>>0
      }
      repeat=0;flags(acc,0,true);continue
     }
     if(op===0x763f){machine.iack(next());continue}
     if(h===0xaa&&lo!==0xbd){put(lo,x[2],true);continue}
     if(op===0x5621){tl=get(next()&255);t=tl&32768?65535:0;continue}
     if(op===0x565d){prod=(prod-get(next()&255,true))>>>0;flags(prod,0,true);continue}
     if((op&0xfff0)===0xffa0){setAL(i16(al())>>((lo&15)+1));continue}
     if((op&0xfff0)===0xffd0){setAH(ah()>>>((lo&15)+1));continue}
     if(h===0x87){put(0xac,get(lo,true),true);continue}
     if(op===0x761b){machine.spa=sp&1;sp+=machine.spa;continue}
     if(op===0x7622||op===0x761a){machine.eallow=op===0x7622;continue}
     if(op===0xff69){machine.pm=0;continue}
     if(op===0x561f||op===0x5616||op===0x561a){machine.modes.add(op);continue}
     if(op===0xe610){machine.fpuFlags=next();continue}
     if(h===0x3b||h===0x29){
      const mode=(lo>>4)&3
      machine.st1=h===0x3b?machine.st1|mode:machine.st1&~mode
      machine.st0=h===0x3b?machine.st0|lo:machine.st0&~lo
      if(lo&4)tc=h===0x3b
      continue
     }
     if(h===0x23){machine.ier=get(lo);continue}
     if((op&0xfff8)===8){
      const delta=i16(next()),k=lo&7,n=x[k]&65535
      x[k]=(x[k]&0xffff0000)|((n-1)&65535)
      if(n)pc=here+delta
      continue
     }
     if(h===0xf7){repeat=get(lo);continue}
     if(h===0x24){
      const count=repeat+1;repeat=0
      machine.transfers.push({src:x[7],dest:x[6],count,pc:here,block:lo===0x86})
      for(let i=0;i<count;i++)put(lo,read(x[7]+i))
      continue
     }
     if(op===0xff5c){setAL(-al());continue}
     if(op===0xff5e){setAL(~al());continue}
     if(op===0xff58){flags(acc,0,true);continue}
     if(op===0x5641){const d=next();put(d,get(d,true)-acc,true);continue}
     if(h===0xb8||h===0xb9||h===0xba||h===0xbb){dp=op&1023;continue}
     if(h===0xf4){const a=next();store(a,get(lo));continue}
     if(h===0xf5){const a=next();put(lo,read(a));continue}
     if(h===0x09||h===0x19||h===0x81){
      acc=(acc+(h===0x81?get(lo):h===0x09?lo:-lo))>>>0;flags(acc,0,true);continue
     }
     if(h===0x18){put(lo,get(lo)&next());continue}
     if(h===0x98||h===0x99){put(lo,get(lo)|(h===0x98?al():ah()));continue}
     if(h===0x50){setAL(al()|lo);continue}
     if(h===0xaf){acc=(acc|get(lo))>>>0;continue}
     if(h===0x7c||h===0x7d){put(lo,x[h-0x78]);continue}
     if(h===0x06){acc=get(lo,true);flags(acc,0,true);continue}
     if(h===0x07){acc=(acc+get(lo,true))>>>0;flags(acc,0,true);continue}
    }
    if(op===0x0006){
     if(!frames.length)return
     const [dest,old]=frames.pop()
     if(old!==sp)throw Error('Unbalanced call')
     pc=dest;continue
    }
    if((op&0xffc0)===0x7640){
     const target=((op&63)<<16)|next()
     if(target===(six?0xaf403:0xad5dc))queue.push([al(),ah()])
     if(target===(six?0xa5520:0xa5ee1))secondary=true
     frames.push([pc,sp]);pc=target;continue
    }
    if(op===0x7620){pc=x[7];entry=pc;continue}
    if((h&0xf0)===0x60){if(branch(h&15))pc=here+(lo<<24>>24);continue}
    if((op&0xfff0)===0xffe0){const disp=i16(next());if(branch(lo&15))pc=here+disp;continue}
    if(op===0x761f){dp=next();continue}
    if(op===0x2901||op===0x3b01||op===0x7700)continue // no signed-extension-sensitive consumers here
    if(op===0xb2bd||op===0xaabd||op===0xa2bd){
     pair(sp,x[op===0xb2bd?1:op===0xaabd?2:3]);sp+=2;continue
    }
    if(op===0x8bbe||op===0x86be||op===0x82be){
     sp-=2;x[op===0x8bbe?1:op===0x86be?2:3]=long(sp);continue
    }
    if(h===0xfe){sp+=lo&128?-(lo&127):lo;continue}
    if(h>=0xd0&&h<=0xd7){x[h&7]=lo;continue}
    if(h>=0xd8&&h<=0xdf){x[h&7]+=lo&128?-(lo&127):lo;continue}
    if(h===0x8d||h===0x8f){x[(h===0x8f?4:0)+(lo>>6)]=((lo&63)<<16)|next();continue}
    if((op&0xffc0)===0x7680){x[6]=((lo&63)<<16)|next();continue}
    if(op>=0xff10&&op<=0xff1f){acc=(acc+(next()<<(lo&15)))>>>0;continue}
    if(op===0xff80){setAL(al()<<1);continue}
    if(op===0xff00){acc=(acc-next())>>>0;continue}
    if((op&0xffc0)===0x76c0){x[7]=((op&63)<<16)|next();continue}
    if(op===0x5603){let spec=next();acc=(get(spec&255)<<(spec>>8))>>>0;continue}
    if(op===0x5601){const d=next();put(d,get(d,true)+acc,true);continue}
    if(op===0x56bf){const v=next();put(v&255,v>>8);continue}
    if(op===0xf601){if(next()!==0x2b84)throw Error('Unexpected repeat');store(x[4]++,0);store(x[4]++,0);continue}
    if(op===0x2b84){store(x[4]++,0);continue}
    if(op===0xff56){acc=Math.abs(acc|0);continue}
    if(op===0xffc0){setAL(al()>>>1);continue}
    if(op===0xbfa9){if(next()!==0xf12)throw Error('Unhandled float source');acc=raw[0];continue}
    if(op===0xe68e){if(next()!==0)throw Error('Unhandled conversion');raw[0]=Math.min(65535,Math.max(0,Math.trunc(fl[0])));continue}
    if((op&0xffe0)===0xe800){
     const spec=next(),imm=((op&7)<<13)|(spec>>>3),i=spec&7
     if(lo<8)raw[i]=imm<<16
     else if(lo<16)raw[i]=(raw[i]&0xffff0000)|imm
     else if(lo<24){bits[0]=imm<<16;cmp=sgn=fl[i]-floatBuffer[0]}
     else throw Error('Unhandled floating instruction')
     continue
    }
    if(op===0xbda9){
     const spec=next()
     if(spec!==0xf12&&spec!==0xf16&&spec!==0xf1a)throw Error('Unexpected FPU conversion')
     raw[(spec-0xf12)/4]=acc;continue
    }
    if(op===0xe700){const s=next();fl[s&7]=fl[(s>>3)&7]*fl[(s>>6)&7];continue}
    if(op===0xe2c4){const s=next();fl[s>>8&7]=get(s&255);continue}
    if(op===0xe274){const s=next();fl[s&7]=fl[(s>>3)&7]/fl[(s>>6)&7];continue}
    if(op===0xe88f){if(next()!==0xc000)throw Error('Unexpected ADDF32');fl[0]=fl[0]+.5;continue}
    if(op===0xe68b){const operand=next();fl[operand&7]=raw[operand>>3&7];continue}
    if(op===0xe2af){const spec=next();raw[spec>>8&7]=get(spec&255,true);continue}
    if(op===0xe694){const spec=next();cmp=sgn=fl[spec&7]-fl[spec>>3&7];continue}
    if(op===0xad14)continue
    if(h>=0x40&&h<=0x4f){tc=!!(get(lo)&(1<<(h&15)));continue}
    if(h>=0x58&&h<=0x5d){x[h-0x58]=get(lo);continue}
    switch(h){
     case 0x02:acc=lo;break
     case 0x06:acc=get(lo,true);break
     case 0x07:acc=(acc+get(lo,true))>>>0;break
     case 0x08:put(lo,get(lo)+next());break
     case 0x0b:put(lo,get(lo)-1);break
     case 0x72:put(lo,get(lo)+al());break
     case 0x0a:put(lo,get(lo)+1);break
     case 0x0d:acc=(acc+get(lo))>>>0;break
     case 0x0e:acc=get(lo);break
     case 0x0f:flags(acc,get(lo,true),true);break
     case 0x12:acc=Math.imul(i16(t),i16(get(lo)))>>>0;break
     case 0x1a:put(lo,get(lo)|next());break
     case 0x1b:flags(get(lo),next());break
     case 0x1e:put(lo,acc,true);break
     case 0x21:put(lo,t);break
     case 0x27:put(0xab,get(lo));break
     case 0x28:put(lo,next());break
     case 0x2b:put(lo,0);break
     case 0x2d:t=get(lo);break
     case 0x30:acc=(t*get(lo))>>>0;break
     case 0x31:prod=(t*lo)>>>0;break
     case 0x35:acc=Math.imul(i16(t),lo)>>>0;break
     case 0x36:acc=t*get(lo);break
     case 0x3f:put(lo,prod);break
     case 0x52:flags(al(),lo);break
     case 0x53:flags(ah(),lo);break
     case 0x54:flags(al(),get(lo));break
     case 0x55:flags(ah(),get(lo));break
     case 0x74:put(lo,get(lo)-al());break
     case 0x7a:put(lo,x[2]);break
     case 0x7b:put(lo,x[3]);break
     case 0x7f:put(lo,x[7]);break
     case 0x9d:setAH(ah()+(lo<<24>>24));break
     case 0x7e:put(lo,x[6]);break
     case 0xb6:x[7]=lo;break
     case 0xbe:x[6]=lo;break
     case 0x80:x[7]=get(lo);break
     case 0x82:x[3]=get(lo,true);break
     case 0x83:x[5]=get(lo,true);break
     case 0x85:acc=i16(get(lo))>>>0;break
     case 0x86:x[2]=get(lo,true);break
     case 0x88:x[6]=get(lo);break
     case 0x8a:x[4]=get(lo,true);break
     case 0x90:setAL(al()&lo);break
     case 0x92:setAL(get(lo));break
     case 0x93:setAH(get(lo));break
     case 0x94:setAL(al()+get(lo));break
     case 0x95:setAH(ah()+get(lo));break
     case 0x96:put(lo,al());break
     case 0x97:put(lo,ah());break
     case 0x9a:setAL(lo);break
     case 0x9b:setAH(lo);break
     case 0x9c:setAL(al()+(lo<<24>>24));break
     case 0xa0:put(lo,x[5],true);break
     case 0xa8:put(lo,x[4],true);break
     case 0xc2:put(lo,x[6],true);break
     case 0xc4:x[6]=get(lo,true);break
     case 0xc5:x[7]=get(lo,true);break
     case 0xca:setAL(al()|get(lo));break
     case 0xce:setAL(al()&get(lo));break
     case 0xcc:setAL(get(lo)&next());break
     case 0xcd:setAH(get(lo)&next());break
     default:throw Error('Unknown '+hex(op)+' at '+hex(here))
    }
   }
   throw Error(machine?'Instruction budget reached':'Controller call did not return')
  }
  if(machine){
   try{execute(machine.entry,machine.end)}
   catch(error){machine.reason=error.message}
   machine.pc=machine.reason?machine.pc:pc
   return machine
  }
  // Stop at entry to the grid validator. Capture the actual arguments,
  // never substitute an acceptance decision for the unexecuted validator.
  if(env.gridInput){
   if(id<0xe404||id>0xe421||((id-0xe404)&3)>1)throw Error('Not a stage input')
   pair(0xc048,0xc900);pair((six?0x12390:0x11700),0)
   store(location(0xe21e),regs[0xe21e]??0)
   if(six)store(location(0xe208),[2300,2080,2400][regs[0xe21e]??0])
   x[4]=location(id);acc=((value<<16)|id)>>>0
   execute((six?0xa615f:0xa4767),(six?0xa9ced:0xa867f))
   if(pc!==(six?0xa9ced:0xa867f)||ah()!==second.get(id)||x[5]!==sp-2)throw Error('Grid handoff mismatch')
   const width=rom.get(long(sp-8)+2)
   const packed=width===1?read(x[5]):65536*read(x[5])+read(x[5]+1)
   return {id,parameter:ah(),group:al(),address:x[4],width,packed,steps}
  }
  // Model the decoded serial request buffer at the controller's settings
  // interface. Run the original frame reader, comparison and status stores.
  // Keep the request and temporary memory out of traces and previews.
  if(env.panelRequest&&id===0xe203){
   const frame=env.panelRequest
   if(frame.length!==8||frame[1]!==6||frame[2]!==0xe2||frame[3]!==3)throw Error('Unexpected panel request')
   const base=0xc900,port=0xd000
   pair(0xc048,base)
   store(location(0xe202),regs[0xe202])
   store(location(0xe113),regs[0xe113]??0)
   x[2]=port
   pair(port+0x2a8,location(id))
   store(port+0x2b6,frame[1])
   frame.forEach((byte,i)=>store(port+12+i,byte))
   execute((six?0x9da6f:0x9dc5e),(six?0x9dc6b:0x9de3a))
   const status=read(location(0x211))
   if(sp!==0xb000||read(location(id))!==0||read(port+0x2a4)!==status)
    throw Error('Incomplete display request')
   return {status,steps,code:r.get(port+0x2a6)??0}
  }
  if(env.fault){
   const {slot,time,snapshot,previous,manual,inhibited}=env.fault
   if(!Number.isInteger(slot)||slot<0||slot>=32||time.length!==3||snapshot.length!==15)throw Error('Invalid fault state')
   pair(0xc048,0xc900);pair(0xc04a,0xc100);store(0xc100,inhibited?16:0)
   store((six?0x1005a:0xf294),slot);store((six?0x10059:0xf293),0)
   time.forEach((v,i)=>store((six?0xc98e:0xc97c)+i,v))
   snapshot.forEach((v,i)=>store((six?0x12200:0x11580)+i,v))
   execute((six?0xaec75:0xacdfa))
   if(manual){acc=id;execute((six?0xace03:0xab284))}
   else{
    // Original four-word rising-edge scan. The simulated environment has one active code.
    for(let j=0;j<4;j++){
     const mask=k=>k>0&&((k-1)>>4)===j?1<<((k-1)&15):0
     store((six?0x1048d:0xfa44)+j,mask(previous));store((six?0x105c8:0xfb88)+j,mask(id))
    }
    execute((six?0xa8370:0x9b79c),(six?0xa83d4:0x9b7ff))
   }
   if(frames.length||sp!==0xb000)throw Error('Bad fault stack')
   const count=read(queueBase+8)
   if(!count)return {next:slot,record:null,steps}
   const first=0xf800+slot*16
   if(count!==16||queue.length!==16||queue.some(([a],j)=>a!==first+j||read(slots+j)!==a))throw Error('Unexpected fault notifications')
   const record=Array.from({length:16},(_,i)=>read((six?0xcc14:0xcc24)+slot*16+i))
   return {next:read((six?0x1005a:0xf294)),record,steps}
  }
  if(env.lookup){
   acc=id
   if(env.lookup==='storage'){if(six)throw Error('No verified persistent storage index for this release');execute(0xaa0e4);return al()}
   execute(env.lookup==='grid'?(six?0xaf59a:0xad773):(six?0xa9a15:0xa7ec3))
   return x[4]
  }
  // Isolated, explicit RAM fixture. No I/O, no patching the program.
  if(![2,4].includes(env.variant??2))throw Error('Unknown table variant')
  const dst=location(id)
  const keys=[id,0xe201,0xe21b,0xe025,0xe00d,0xe00e,0xe208,0xe004,0xe00b,0xe00c,0xe00f,0xe009,0xe01b,0xe01e,0xe01f,0xe020,0xe022,0xe037,0xe20f,0xe215,0xe051,0xe052,0xe053,0xe054]
  for(const k of keys)store(location(k),regs[k]??0)
  pair(0xc048,0xc900)
  store((six?0x10d87:0x104c7),env.variant??2);store(six?0x10d41:0x10481,env.flags??0)
  store((six?0x10607:0xfbc7),env.busy??0);store((six?0x10606:0xfbc6),env.state??0)
  store((six?0x12390:0x11700),0);store(0xc080,0)
  store((six?0x11a00:0x10bc0),env.parallel??0);store(0xe103,env.hardware??0)
  store(six?0x105cb:0xfb8b,env.override??0);store(six?0x10d8b:0x104cb,env.secondaryLimit??0)
  pair(six?0x1171c:0x108d4,0x11000);store(0x11000,env.remote??0)
  function fixtureFloat(a,n){floatBuffer[0]=n;pair(a,bits[0])}
  fixtureFloat((six?0x10d7a:0x104ba),env.chargeLimit??1000)
  fixtureFloat((six?0xf772:0xf1b2),env.currentLimit??1000)
  fixtureFloat((six?0xf774:0xf1b4),env.auxLimit??1000)
  fixtureFloat(six?0x105d4:0xfb94,env.nominal??2300)
  store(six?0xf700:0xf140,env.frequencyLock??0)
  if(six)fixtureFloat(0x10d6e,env.dischargeLimit??1400)
  floatBuffer[0]=env.power??release.rating;pair((six?0xf85c:0xf570),bits[0])
  execute((six?0xaec75:0xacdfa))
  if(sp!==0xb000||long(queueBase)!==slots||read(queueBase+9)!==1024||read(queueBase+10)!==1)throw Error('Queue initialization failed')
  // ADC59 reads the same count at 0x1077C. Queue payload is one word per ID.
  if(env.queued){
   if(!Number.isInteger(env.queued)||env.queued<0||env.queued>1024)throw Error('Invalid queue depth')
   store(queueBase+8,env.queued);pair(queueBase,slots+env.queued%1024)
  }
  const initial=read(queueBase+8)
  acc=id
  execute((six?0xa9a15:0xa7ec3))
  if(!x[4]||x[4]!==dst)throw Error('Invalid settings destination')
  acc=((value<<16)|id)>>>0
  execute((six?0x923f0:0x92007))
  if(sp!==0xb000)throw Error('Dispatcher stack imbalance')
  const count=read(queueBase+8)
  const before=regs[id]??0
  if(env.verifyDrain&&!initial){
   const status=al()
   for(let i=0;i<=count;i++){
    x[4]=queueBase;x[5]=0xb100
    execute((six?0xa6778:0xa4d84))
    if(i<count?(al()!==0||read(0xb100)!==queue[i][0]):al()!==2)throw Error('Queue readback mismatch')
   }
   if(read(queueBase+8)!==0)throw Error('Queue failed to empty')
   setAL(status)
  }
  return {id,value,before,entry,secondary,steps,code:al(),after:read(dst),queue,count,initial,seen,ram:r}
 }
 function recordFault(code,options){
  // Only 64 selector rows were found. Row 64 is already unrelated table data.
  if(!Number.isInteger(code)||code<1||code>63)throw Error('Fault outside recovered range')
  return run(code,0,{}, {fault:options})
 }
 function stageInput(id,value,voltageMode=0){
  return run(id,value,{0xe21e:voltageMode},{gridInput:true})
 }
 return {executeImage:machine=>run(0,0,{}, {machine}),run,stageInput,recordFault,location,first,second,supported,pieces}
})()
if(typeof module!=='undefined')module.exports=controllerWrites
