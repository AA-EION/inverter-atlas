'use strict';
// 8051 core. Code, internal RAM, SFRs, XDATA and DGUS variable RAM are separate buses.
class DisplayCPU {
 constructor(code){
  this.code=code;this.pc=0;this.n=0;this.ticks=0
  this.r=new Uint8Array(256);this.s=new Uint8Array(256);this.s[129]=7
  this.x=new Uint8Array(65536);this.v=new Uint16Array(65536)
  this.isr=false;this.timer=0;this.q3=[];this.rx3=0;this.tx3=0;this.port3=[];this.q=[];this.sent=[];this.txwait=0;this.rxwait=0;this.page=0
  // The virtual serial link uses the T5L UART4 registers at 96/97/9E/9F.
  this.serial=Array.from({length:6},()=>({rx:0,tx:0,lastRx:null,lastTx:null,queue:[],busy:0,wait:0}))
  this.panelPin=-1;this.panelMate=-1
  this.pinValue=new Int8Array(256).fill(-1)
  this.pinReads=new Uint32Array(256);this.edges=new Uint32Array(256)
  this.onSerial=()=>{}
  this.onvp=()=>{};this.onread=()=>{};this.onTx=()=>{};this.onPage=()=>{}
 }
 portEnabled(p){
  const s=this.s
  switch(p){
   case 2:return !!((s[168]&16)&&(s[152]&16))
   case 3:return !!((s[154]&1)&&(s[155]&16))
   case 4:return !!((s[184]&8)&&(s[151]&128))
   case 5:return !!((s[184]&32)&&(s[171]&128))
   default:return false
  }
 }
 inject(p,bytes){
  if(![2,3,5].includes(p)||!this.portEnabled(p))throw Error('The display has not enabled this receiver.')
  const queue=p===2?this.q:this.serial[p].queue
  if(!bytes.length||bytes.length>64||queue.length+bytes.length>128||bytes.some(x=>!Number.isInteger(x)||x<0||x>255))throw Error('Enter 1 to 64 bytes.')
  queue.push(...bytes)
 }
 record(p,d,v){
  const port=this.serial[p]
  port[d]++;port[d==='rx'?'lastRx':'lastTx']=v&255
  if(p!==4)this.onSerial(p,d,v&255)
 }
 drive(bit,level){
  if(![0xa3,0xa4,0xa5,0xb0].includes(bit)||![-1,0,1].includes(level))throw Error('Invalid input')
  this.pinValue[bit]=level
 }
 get a(){return this.s[224]} set a(v){this.s[224]=v}
 get dp(){return (this.s[131]<<8)|this.s[130]} set dp(v){this.s[131]=v>>8;this.s[130]=v}
 get cy(){return this.s[208]>>7} set cy(v){this.s[208]=(this.s[208]&127)|(v?128:0)}
 get bank(){return this.s[208]&24}
 get(i){return i<128?this.r[i]:this.s[i]}
 put(i,b){
  if(i<128){this.r[i]=b;return}
  const s=this.s
  if(i===128||i===144||i===160||i===176){
   let diff=(s[i]^b)&255
   for(let j=0;diff;j++,diff>>=1)if(diff&1)this.edges[i+j]++
  }
  s[i]=b
  if(i===248 && (b&128)){
   s[248]|=16
   if(b&64){
    let idx=(s[241]<<16)|(s[242]<<8)|s[243],addr=idx*2
    if(b&32){
     for(let j=0;j<2;j++){
      let w=this.v[addr+j]||0
      s[250+j*2]=w>>8;s[251+j*2]=w
      this.onread(addr+j,w)
     }
    }else{
     if(b&12)this.writeVP(addr,s[250]<<8|s[251])
     if(b&3)this.writeVP(addr+1,s[252]<<8|s[253])
    }
    idx+=s[244];s[241]=idx>>16;s[242]=idx>>8;s[243]=idx;s[248]&=191
   }
  }
  if(i===156||i===172){
   const p=i===156?3:5
   this.serial[p].busy=240;this.record(p,'tx',b)
  }
  if(i===158){this.record(4,'tx',b);this.port3.push(b&255);this.tx3=240}
  if(i===153){this.record(2,"tx",b);if(this.sent.length<512)this.sent.push(b&255);this.txwait=70;this.onTx(b&255)}
 }
 writeVP(a,v){
  this.v[a]=v;this.onvp(a,v)
  if(a===0x85&&this.v[0x84]===0x5a01){this.page=v;this.v[0x14]=v;this.v[0x84]=0;this.onPage(v)}
 }
 pinLevel(k){
  if(this.pinValue[k]>=0)return this.pinValue[k]
  if(k===0xa3||k===0xa4||k===0xa5||k===0xb0)return k===this.panelPin||k===this.panelMate?0:1
  return (this.s[k&248]>>(k&7))&1
 }
 bit(k,v){
  let i=k<128?32+(k>>3):k&248,m=1<<(k&7)
  if(v===undefined){
   if(i===160||i===176){this.pinReads[k]++;return this.pinLevel(k)}
   return (this.get(i)&m)?1:0
  }
  this.put(i,v?this.get(i)|m:this.get(i)&~m)
 }
 byte(){let b=this.code[this.pc];if(b===undefined)throw Error('Unmapped code '+this.pc.toString(16));this.pc=(this.pc+1)&65535;return b}
 word(){return this.byte()<<8|this.byte()}
 push(b){this.r[++this.s[129]&255]=b}
 pop(){return this.r[this.s[129]--]}
 call(addr){this.push(this.pc);this.push(this.pc>>8);this.pc=addr}
 rel(t){let d=this.byte();if(t)this.pc=(this.pc+(d<<24>>24))&65535}
 arg(j){return j===4?this.byte():j===5?this.get(this.byte()):j<8?this.r[this.r[this.bank+(j&1)]]:this.r[this.bank+(j&7)]}
 dst(j,v){if(j===5)this.put(this.byte(),v);else this.r[j<8?this.r[this.bank+(j&1)]:this.bank+(j&7)]=v}
 alu(v,c,sub){
  let a=this.a,t=sub?a-v-c:a+v+c
  this.s[208]=(this.s[208]&0x3b)|((a^v^t)&16?64:0)|(((a^t)&(sub?a^v:v^t)&128)?4:0)|(t<0||t>255?128:0)
  this.a=t
 }
 aux(p,rx,ctl,tx,txbit){
  const port=this.serial[p],s=this.s
  if(port.busy&&!--port.busy)s[tx]|=txbit
  if(port.wait)port.wait--
  if(port.queue.length&&!port.wait&&!this.isr&&(s[168]&128)&&this.portEnabled(p)&&!(s[ctl]&1)){
   s[rx]=port.queue.shift();s[ctl]|=1;port.wait=240;this.record(p,'rx',s[rx])
  }
 }
 step(){
  let s=this.s,r=this.r
  if(this.serial[3].busy||this.serial[3].queue.length||this.serial[3].wait)this.aux(3,156,155,155,2)
  if(this.serial[5].busy||this.serial[5].queue.length||this.serial[5].wait)this.aux(5,173,171,167,1)
  if(this.tx3&&!--this.tx3)s[150]|=1
  if(this.rx3)this.rx3--
  if(!this.isr&&(s[168]&128)&&this.q3.length&&!this.rx3&&!(s[151]&1)){s[159]=this.q3.shift();this.record(4,"rx",s[159]);s[151]|=1;this.rx3=1500}
  if(this.txwait&&!--this.txwait)s[152]|=2
  if(this.rxwait)this.rxwait--
  if(this.q.length&&!this.isr&&this.portEnabled(2)&&(s[168]&128)&&!this.rxwait&&!(s[152]&1)){s[153]=this.q.shift();this.record(2,"rx",s[153]);s[152]|=1;this.rxwait=180}
  if((s[136]&16)&&++this.timer>=17000){this.timer=0;s[136]|=32}
  if(!this.isr&&(s[168]&128)){
   if((s[168]&2)&&(s[136]&32)){this.isr=true;s[136]&=223;this.ticks++;this.call(11)}
   else if((s[184]&4)&&(s[150]&129)===129){this.isr=true;this.call(83)}
   else if((s[184]&8)&&(s[151]&129)===129){this.isr=true;this.call(91)}
   else if((s[168]&16)&&(s[152]&3)){this.isr=true;this.call(35)}
   else if((s[154]&1)&&(s[155]&3)){this.isr=true;this.call(131)}
   else if((s[184]&16)&&(s[167]&129)===129){this.isr=true;this.call(99)}
   else if((s[184]&32)&&(s[171]&129)===129){this.isr=true;this.call(107)}
  }
  let o=this.byte(),g=o>>4,j=o&15,k,b,v,t,a=this.a,h=this.bank
  this.n++
  if((o&31)===1||(o&31)===17){
   b=this.byte();t=(this.pc&0xf800)|((o&224)<<3)|b
   if(o&16)this.call(t);else this.pc=t;return
  }
  if(j>=4){
   switch(g){
    case 0: case 1:
     v=g?-1:1
     if(j===4)this.a+=v
     else if(j===5){k=this.byte();this.put(k,this.get(k)+v)}
     else r[j<8?r[h+(j&1)]:h+(j&7)]+=v
     return
    case 2:case 3:case 9:this.alu(this.arg(j),g===2?0:this.cy,g===9);return
    case 4:this.a|=this.arg(j);return
    case 5:this.a&=this.arg(j);return
    case 6:this.a^=this.arg(j);return
    case 7:if(j===4)this.a=this.byte();else if(j===5){k=this.byte();this.put(k,this.byte())}else this.dst(j,this.byte());return
    case 8:
     if(j===4){v=s[240];s[208]&=123;if(v){s[240]=a%v;this.a=Math.floor(a/v)}else s[208]|=4}
     else {v=this.arg(j);this.put(this.byte(),v)}return
    case 10:
     if(j===4){t=a*s[240];this.a=t;s[240]=t>>8;s[208]=(s[208]&123)|(t>255?4:0)}
     else if(j===5)throw Error('Reserved opcode A5 at '+(this.pc-1).toString(16))
     else this.dst(j,this.get(this.byte()))
     return
    case 11:
     v=j<6?a:this.arg(j);b=j===5?this.get(this.byte()):this.byte();this.cy=v<b;this.rel(v!==b);return
    case 12:
     if(j===4)this.a=(a<<4)|(a>>4)
     else if(j===5){k=this.byte();this.a=this.get(k);this.put(k,a)}
     else {v=this.arg(j);this.dst(j,a);this.a=v}
     return
    case 13:
     if(j===4){v=a;if((v&15)>9||s[208]&64)v+=6;if(v>159||this.cy)v+=96;this.cy=this.cy||v>255;this.a=v}
     else if(j===5){k=this.byte();b=(this.get(k)-1)&255;this.put(k,b);this.rel(b)}
     else if(j<8){v=this.arg(j);this.dst(j,(v&240)|(a&15));this.a=(a&240)|(v&15)}
     else {k=h+(j&7);r[k]--;this.rel(r[k])}
     return
    case 14:this.a=j===4?0:this.arg(j);return
    case 15:if(j===4)this.a=~a;else this.dst(j,a);return
   }
  }
  switch(o){
   case 0:break
   case 2:this.pc=this.word();break
   case 3:this.a=(a>>1)|(a<<7);break
   case 16:k=this.byte();b=this.bit(k);if(b)this.bit(k,0);this.rel(b);break
   case 18:this.call(this.word());break
   case 19:this.a=(a>>1)|(this.cy<<7);this.cy=a&1;break
   case 32:case 48:this.rel(this.bit(this.byte())===(o===32?1:0));break
   case 34:case 50:this.pc=this.pop()<<8|this.pop();if(o===50)this.isr=false;break
   case 35:this.a=(a<<1)|(a>>7);break
   case 51:this.a=(a<<1)|this.cy;this.cy=a&128;break
   case 64:case 80:this.rel(this.cy===(o===64?1:0));break
   case 66:case 67:case 82:case 83:case 98:case 99:
    k=this.byte();v=o&1?this.byte():a;b=this.get(k);this.put(k,g===4?b|v:g===5?b&v:b^v);break
   case 96:case 112:this.rel(o===96?!a:a);break
   case 114:case 130:case 160:case 176:
    b=this.bit(this.byte())^(o>=160?1:0);this.cy=o===114||o===160?this.cy|b:this.cy&b;break
   case 115:this.pc=(this.dp+a)&65535;break
   case 128:this.rel(true);break
   case 131:case 147:this.a=this.code[((o===131?this.pc:this.dp)+a)&65535]??255;break
   case 144:this.dp=this.word();break
   case 146:this.bit(this.byte(),this.cy);break
   case 162:this.cy=this.bit(this.byte());break
   case 163:this.dp++;break
   case 178:case 194:case 210:k=this.byte();this.bit(k,o===178?!this.bit(k):o===210);break
   case 179:this.cy=!this.cy;break
   case 192:this.push(this.get(this.byte()));break
   case 195:this.cy=0;break
   case 208:k=this.byte();this.put(k,this.pop());break
   case 211:this.cy=1;break
   case 224:case 240:case 226:case 227:case 242:case 243:
    k=j===0?this.dp:(s[160]<<8)|r[h+(o&1)]
    if(g===14)this.a=this.x[k];else this.x[k]=a
    break
   default:throw Error('Unknown opcode '+o.toString(16))
  }
 }
 run(n){
  // Fold complete iterations of INC R5 / MOV A,R5 / CLR C / SUBB A,#50 / JC.
  // Never cross a pending timer tick, serial event or budget boundary.
  while(n>0){
   if(this.pc===116&&this.code[116]===13&&this.code[117]===237&&this.code[118]===195&&this.code[119]===148&&this.code[120]===50&&this.code[121]===64&&this.code[122]===249&&
     !this.serial[3].busy&&!this.serial[3].queue.length&&!this.serial[3].wait&&
     !this.serial[5].busy&&!this.serial[5].queue.length&&!this.serial[5].wait&&
     !(this.s[155]&3)&&!(this.s[167]&1)&&!(this.s[171]&1)&&!this.txwait&&!this.tx3&&!this.rx3&&!this.rxwait&&!this.q.length&&!this.q3.length&&!(this.s[136]&32)&&!(this.s[152]&3)&&!(this.s[150]&1)&&!(this.s[151]&1)){
    let i=this.bank+5,k=50-this.r[i],cost=5*k
    if(k>0&&cost<=n&&this.timer+cost<17000){
     this.r[i]=50;this.a=50;this.alu(50,0,true)
     this.pc=123;this.n+=cost;if(this.s[136]&16)this.timer+=cost;n-=cost;continue
    }
   }
   this.step();n--
  }
 }
}
if(typeof module!='undefined')module.exports=DisplayCPU
