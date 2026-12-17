'use strict'
const u16=(d,i)=>d[i]*256+d[i+1], u32=(d,i)=>u16(d,i)*65536+u16(d,i+2)
class Screen {
 constructor(files,canvas){
  this.canvas=canvas;this.ctx=canvas?.getContext('2d')
  this.art=[files['23background.icl'],files['42.icl']];this.cache=new Map()
  this.widgets=[];this.touches=[];this.generation=0;this.show=false
  let d=files['14ShowFile.bin']
  for(let page=0;page<256;page++){
   const index=16+page*4,offset=u32(d,index)&0xffffff
   this.widgets.push(Array.from({length:d[index]},(_,j)=>d.slice(offset+j*32,offset+j*32+32)))
   this.touches.push([])
  }
  // Layout 255 is a five-row list without a background. Match embedded
  // copies by descriptor bytes and relative placement, not by page number.
  this.selectors=new Map()
  const source=this.widgets[255],offset=source.findIndex(d=>u16(d,6)===0xba0c)
  const template=offset<0?[]:source.slice(offset,offset+13)
  if(template.length===13)for(const [page,rows] of this.widgets.entries()){
   if(page===255)continue
   const start=rows.findIndex(d=>u16(d,6)===u16(template[0],6))
   if(start<0||start+13>rows.length)continue
   const list=rows.slice(start,start+13)
   const same=template.every((d,j)=>d.every((v,k)=>k>=8&&k<12||v===list[j][k]))
   if(!same)continue
   const dx=u16(list[0],8)-u16(template[0],8),dy=u16(list[0],10)-u16(template[0],10)
   const exact=list.every((d,j)=>u16(d,8)===u16(template[j],8)+dx&&u16(d,10)===u16(template[j],10)+dy)
   this.selectors.set(page,{list,exact,dx,dy})
   // Keep the popup above the backing page, including later slider records.
   this.widgets[page]=[...rows.slice(0,start),...rows.slice(start+13),...list]
  }
  d=files['13TouchFile.bin']
  for(let off=0;off<d.length-2;){
   const page=u16(d,off),kind=u16(d,off+14),len=kind===0xfe00?64:kind===0xfd05||kind===0xfd03?32:16
   const r=d.slice(off,off+len)
   this.touches[page].push({x:u16(r,2),y:u16(r,4),right:u16(r,6),bottom:u16(r,8),kind,addr:u16(r,17),val:u16(r,20),r})
   off+=len
  }
 }
 // The same unused 0..59 pair appears on voltage, power and current
 // fields. Only records with FF at byte 49 enable those range words.
 static numeric(t){
  const d=t.r,wide=d[19]===1,scale=10**d[21]
  const bounded=d[49]===255
  const lo=bounded?u32(d,50)|0:u16(d,34)===152?-32768:0
  const hi=bounded?u32(d,54)|0:u16(d,34)===152?32767:Math.min(wide?0xffffffff:65535,10**(d[20]+d[21])-1)
  return {wide,scale,lo,hi}
 }
 // The display application delegates numeric entry to DGUS. The record
 // supplies the background, source rectangle and destination on the LCD.
 beginEntry(cpu,t){
  const d=t.r,layout=u16(d,34),srcX=u16(d,36),srcY=u16(d,38)
  const {scale,wide,lo,hi}=Screen.numeric(t)
  const secret=t.addr===0xb8e9||cpu.page===50
  const value=wide?cpu.v[t.addr]*65536+cpu.v[t.addr+1]:layout===152?cpu.v[t.addr]<<16>>16:cpu.v[t.addr]
  this.entry={page:cpu.page,layout,srcX,srcY,x:u16(d,44),y:u16(d,46),
   w:u16(d,40)-srcX+1,h:u16(d,42)-srcY+1,scale,wide,lo,hi:secret?65535:hi,secret,
   digits:secret?5:d[20],dec:d[21],addr:t.addr,buffer:secret?'':String(value/scale),fresh:true,error:''}
 }
 entryTap(cpu,x,y){
  const e=this.entry
  const key=this.hit(e.layout,x-e.x+e.srcX,y-e.y+e.srcY)
  if(!key)return
  const id=key.kind&255
  this.entryKey(cpu,id===240?'Escape':id===241?'Enter':id===242?'Backspace':String.fromCharCode(id))
 }
 entryKey(cpu,key){
  const e=this.entry
  if(!e)return
  if(key==='Escape'||cpu.page!==e.page){this.entry=null;return}
  e.error=''
  if(key==='Enter'){
   const raw=Math.round(Number(e.buffer)*e.scale)
   if(!/^-?\d+(\.\d*)?$/.test(e.buffer)||raw<e.lo||raw>e.hi){
    e.error=e.secret?'Use 0 – 65535':'Range '+e.lo/e.scale+' – '+e.hi/e.scale
    return
   }
   if(e.wide)cpu.v[e.addr+1]=raw&65535
   cpu.v[e.addr]=e.wide?raw>>>16:raw&65535
   this.entry=null
   return
  }
  if(key==='Backspace'){e.buffer=e.buffer.slice(0,-1);e.fresh=false;return}
  if(key==='-'&&e.layout===152){e.buffer=e.buffer.startsWith('-')?e.buffer.slice(1):'-'+e.buffer;e.fresh=false;return}
  if(key==='.'&&!e.dec)return
  if(!/^[0-9.]$/.test(key))return
  const prior=e.fresh?'':e.buffer
  const next=(!prior&&key==='.'?'0':prior)+key
  const [whole,fraction='',extra]=next.replace('-','').split('.')
  if(extra!==undefined||whole.length>e.digits||fraction.length>e.dec)return
  e.buffer=next;e.fresh=false
 }
 drawEntry(ctx,e){
  const image=this.load(0,e.layout)
  ctx.fillStyle='#07122088';ctx.fillRect(0,0,800,e.y)
  ctx.fillStyle='#1b2a49';ctx.fillRect(0,e.y-70,800,e.h+70)
  if(image&&(image.naturalWidth||image.width))ctx.drawImage(image,e.srcX,e.srcY,e.w,e.h,e.x,e.y,e.w,e.h)
  ctx.textBaseline='middle';ctx.fillStyle='#aed4ed';ctx.font='18px system-ui'
  ctx.fillText(e.secret?'Password':'Value',36,e.y-35)
  ctx.font='26px monospace';ctx.fillStyle=e.fresh&&!e.secret?'#82d5ff':'#fff'
  ctx.fillText((e.secret?'•'.repeat(e.buffer.length):e.buffer)+'│',165,e.y-35)
  ctx.font='16px system-ui';ctx.fillStyle='#ffce8b';ctx.fillText(e.error,460,e.y-35)
 }
 static slider(t,x,prev){
  const frac=Math.min(1,Math.max(0,(x-u16(t.r,20))/(u16(t.r,24)-u16(t.r,20))))
  const value=Math.round(u16(t.r,28)+frac*(u16(t.r,30)-u16(t.r,28)))
  return t.r[19]===0x10?(value<<8)|(prev&255):value
 }
 selectorKey(cpu,val){
  if(!this.selectors.has(cpu.page))return
  const close=val===0
  if(!close&&!cpu.v[val===1?0xb839:0xb83a])return
  return this.touches[cpu.page].find(t=>t.kind===0xfd05&&t.addr===(close?0xa229:0xb84e)&&t.val===(close?1:val))
 }
 hit(page,x,y){return this.touches[page]?.find(t=>x>=t.x&&x<=t.right&&y>=t.y&&y<=t.bottom)}
 resource(lib,id){
  const d=this.art[lib]
  if(id<0||id>u16(d,13))return
  const p=u32(d,16+4*id)
  if(!p||d[p+10]!==255||d[p+11]!==216)return
  let i=p+10,stop=i+u16(d,p+4)
  while(stop+1<d.length&&(d[stop]!==255||d[stop+1]!==217))stop++
  if(stop>=d.length-1)return
  // DGUS pads the scan header to 626 bytes, three bytes longer than baseline JPEG.
  let start=i+u16(d,p+4),hdr=Uint8Array.from(d.subarray(i,start))
  if(hdr[609]===255&&hdr[610]===218&&hdr[612]===15){hdr[612]=12;hdr=hdr.slice(0,623)}
  return {width:u16(d,p),height:u16(d,p+2),bytes:[hdr,d.subarray(start,stop+2)]}
 }
 load(lib,id){
  let key=lib+':'+id
  if(this.cache.has(key))return this.cache.get(key)
  const res=this.resource(lib,id)
  if(!res)return null
  let img=new Image(),url=URL.createObjectURL(new Blob(res.bytes,{type:'image/jpeg'}))
  img.onload=()=>{URL.revokeObjectURL(url);if(lib)this.cache.set(key,this.keyed(img,document.createElement('canvas')));this.generation++}
  img.onerror=()=>{URL.revokeObjectURL(url);this.cache.delete(key)}
  img.src=url;this.cache.set(key,img);return img
 }
 // DWIN icon sets use black as the transparent key. Remove compression fringe
 // on the decoded display surface only. The file buffers are never changed.
 keyed(img,canvas){
  const w=img.naturalWidth,h=img.naturalHeight
  canvas.width=w;canvas.height=h
  const g=canvas.getContext('2d')
  g.drawImage(img,0,0)
  const pixels=g.getImageData(0,0,w,h),d=pixels.data
  for(let i=0;i<d.length;i+=4){
   const peak=Math.max(d[i],d[i+1],d[i+2])
   if(peak<=32)d[i+3]=0
   else if(peak<50)d[i+3]=Math.round((peak-32)*255/18)
  }
  g.putImageData(pixels,0,0)
  return canvas
 }
 draw(cpu){
  const ctx=this.ctx,v=cpu.v,page=cpu.page
  const icon=(id,x,y,lib=1)=>{
   let im=this.load(lib,id)
   if(im&&(im.naturalWidth||im.width))ctx.drawImage(im,x,y)
  }
  ctx.fillStyle='#0f101a';ctx.fillRect(0,0,800,480);icon(page,0,0,0)
  const popup=this.selectors.get(page)
  for(const d of this.widgets[page]||[]){
   if(popup&&d===popup.list[0]){
    const art=this.art[1],offset=u32(art,16+4*u16(d,16))
    ctx.fillStyle='#101925'
    ctx.fillRect(u16(d,8),u16(d,10),u16(art,offset),u16(art,offset+2))
   }
   const type=d[1],sp=u16(d,2)
   let a=u16(d,6),x=u16(d,8),y=u16(d,10)
   if(sp!==65535&&v[sp]===0xff00)continue
   if(sp!==65535&&v[sp+1]&&v[sp+2]){x=v[sp+1];y=v[sp+2]}
   if(sp!==65535&&v[sp])a=v[sp]
   const w=v[a]
   switch(type){
    case 0:{
     const lo=u16(d,12),hi=u16(d,14),first=u16(d,16),last=u16(d,18)
     if(w>=lo&&w<=hi)icon(hi===lo?first:first+Math.round((w-lo)*(last-first)/(hi-lo)),x,y)
     break
    }
    case 1:{
     const first=u16(d,20),last=u16(d,22)
     if(w===u16(d,16))icon(first+Math.floor(cpu.ticks/150)%Math.max(1,last-first+1),x,y)
     else if(u16(d,18))icon(u16(d,18),x,y)
     break
    }
    case 2:{
     const p=Math.min(1,Math.max(0,((a===0x82?w>>8:w)-x)/(y-x||1))),i=u16(d,12),j=u16(d,14)
     icon(u16(d,18),Math.round(i+(j-i)*p),u16(d,16));break
    }
    case 3:{
     const start=u16(d,12),style=d[18],dec=d[17],align=d[19]&3
     let value=style===0?w<<16>>16:style===1?w<<16|v[a+1]:style===2?w>>8:style===3?w&255:style===6?w*65536+v[a+1]:w
     let txt=(value/(10**dec)).toFixed(dec)
     if(d[19]&128)txt=txt.padStart(d[16]+(dec?dec+1:0),'0')
     const ids=Array.from(txt,s=>start+(s==='.'?11:s==='-'?10:Number(s)))
     const sizes=ids.map(id=>{let t=this.art[1],off=u32(t,16+4*id);return off?u16(t,off):0})
     let left=x-(align===1?1:align===2?.5:0)*sizes.reduce((a,b)=>a+b,0)
     ids.forEach((id,j)=>{icon(id,Math.round(left),y);left+=sizes[j]});break
    }
    case 6:{
     const bit=u16(d,10)
     if(bit)icon(w&bit?u16(d,20):u16(d,16),u16(d,24),u16(d,26));break
    }
    case 16:case 17:{
     let txt=String(w)
     if(type===17){
      txt=''
      for(let k=0;k<Math.min(128,u16(d,22));k++){
       const ch=v[a+(k>>1)]>>(k%2?0:8)&255
       if(ch===0||ch===255)break
       txt+=String.fromCharCode(ch)
      }
     }
     ctx.font=(type===17?Math.min(d[27]||18,28):16)+'px system-ui';ctx.fillStyle='#fff';ctx.textBaseline='top';ctx.fillText(txt,x,y,800-x);break
    }
   }
  }
  if(this.entry?.page!==page)this.entry=null
  if(this.entry)this.drawEntry(ctx,this.entry)
  if(this.show)for(let t of this.touches[this.entry?.layout??page]||[]){
   ctx.fillStyle='#17dccb26';ctx.strokeStyle='#40ffda';ctx.fillRect(t.x,t.y,t.right-t.x,t.bottom-t.y);ctx.strokeRect(t.x+.5,t.y+.5,t.right-t.x,t.bottom-t.y)
  }
 }
}
if(typeof module!=='undefined')module.exports=Screen
