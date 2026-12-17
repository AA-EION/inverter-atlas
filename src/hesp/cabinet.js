'use strict'
class Cabinet{
 constructor(canvas,lcd,touch,operate=()=>{}){
  this.operate=operate;this.leds=[false,false,false];this.keys=[];this.switches=[]
  this.pressed=[];this.enabled=true;this.pv=true
  this.canvas=canvas;this.lcd=lcd;this.touch=touch
  this.geometry=atlasGeometry
  this.reset()
  const local=e=>{
   const b=canvas.getBoundingClientRect()
   return [(e.clientX-b.left)*800/b.width,(e.clientY-b.top)*480/b.height]
  }
  let drag
  canvas.onpointerdown=e=>{
   if(e.button!==0||drag)return
   canvas.setPointerCapture?.(e.pointerId)
   drag={id:e.pointerId,p:local(e),yaw:this.yaw,pitch:this.pitch,moved:false}
  }
  canvas.onpointermove=e=>{
   const p=local(e)
   if(!drag){canvas.style.cursor=this.hit(...p)||this.control(...p)!=null?'pointer':'grab';return}
   if(e.pointerId!==drag.id)return
   const dx=p[0]-drag.p[0],dy=p[1]-drag.p[1]
   if(!drag.moved&&Math.hypot(dx,dy)<4)return
   drag.moved=true;canvas.style.cursor='grabbing'
   this.yaw=Math.max(-1.32,Math.min(1.32,drag.yaw+dx*.005))
   this.pitch=Math.max(-.5,Math.min(.5,drag.pitch-dy*.004))
   this.draw()
  }
  canvas.onpointercancel=canvas.onlostpointercapture=()=>{drag=null}
  canvas.onpointerup=e=>{
   if(!drag||drag.id!==e.pointerId)return
   const p=local(e),hit=this.hit(...p)
   const click=!drag.moved&&Math.hypot(p[0]-drag.p[0],p[1]-drag.p[1])<5
   drag=null;canvas.style.cursor=hit?'pointer':'grab'
   if(!click)return
   if(hit)this.touch(...hit)
   else{
    const id=this.control(...p)
    if(id!=null)this.operate(id)
   }
  }
 }
 reset(){this.yaw=.53;this.pitch=.14;this.zoom=1}
 panel(){this.yaw=.12;this.pitch=.04;this.zoom=7.35}
 focus(){this.yaw=.065;this.pitch=.035;this.zoom=13}
 // All faces use the same orthographic camera. The screen plane is also
 // the inverse transform used to send touches to the original 800x480 panel.
 camera(){
  const {boxes:{inv:b},ring:[u,v],lcd:[l,t,r,h]}=this.geometry
  const c=Math.cos(this.yaw),s=Math.sin(this.yaw),a=Math.cos(this.pitch),d=Math.sin(this.pitch)
  const k=5.32*this.zoom,mix=Math.min(1,(this.zoom-1)/2)
  const cx=(b[0]+b[3])/2*(1-mix)+(b[0]+u)*mix,cy=(b[1]+b[4])/2*(1-mix)+(b[1]+v)*mix,cz=12.5+12.5*mix
  const project=(x,y,z)=>[400+k*((x-cx)*c+(z-cz)*s),240+k*((z-cz)*c*d-(x-cx)*s*d-(y-cy)*a)]
  const face=(x,y)=>project(b[0]+x,b[1]+y,b[5])
  const [x,y]=face(l,h)
  this.transform=[k*c*(r-l)/800,-k*s*d*(r-l)/800,0,k*a*(h-t)/480,x,y]
  return {project,face,k,c,s,a,d}
 }
 hit(x,y){
  if(!this.transform)return
  const [a,b,,d,e,f]=this.transform
  const u=(x-e)/a,v=(y-f-b*u)/d
  if(u>=0&&u<800&&v>=0&&v<480)return [u,v]
 }
 control(x,y){
  for(const [i,[cx,cy,r]] of this.keys.entries())if(Math.hypot(x-cx,y-cy)<=r)return i
  for(const [id,points] of this.switches){
   const side=points.map(([u,v],i)=>{
    const [a,b]=points[(i+1)%points.length]
    return (x-u)*(b-v)-(y-v)*(a-u)
   })
   if(side.every(n=>n>=0)||side.every(n=>n<=0))return id
  }
 }
 draw(){
  const g=this.canvas.getContext('2d'),{project,face,k,c,s,a,d}=this.camera()
  const {boxes,ring:[u,v,r],lcd:[l,bot,right,top]}=this.geometry
  const ratio=this.canvas.width/800
  g.setTransform(ratio,0,0,ratio,0,0)
  const gradient=(x,y,x1,y1,...colors)=>{
   const gr=g.createLinearGradient(x,y,x1,y1)
   colors.forEach((val,i)=>gr.addColorStop(i/(colors.length-1),val));return gr
  }
  const bg=g.createRadialGradient(390,175,12,400,200,500)
  bg.addColorStop(0,'#455968');bg.addColorStop(1,'#101c27')
  g.fillStyle=bg;g.fillRect(0,0,800,480)
  const circle=(x,y,r,color)=>{g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.fill()}
  if(this.zoom<1.8){
   for(let x=10;x<800;x+=20)for(let y=10;y<480;y+=20)circle(x,y,.68,'#c7edff23')
   g.save();g.translate(399,462);g.scale(1,.08)
   const sh=g.createRadialGradient(0,0,0,0,0,190)
   sh.addColorStop(0,'#030b15cc');sh.addColorStop(1,'#030b1500');circle(0,0,190,sh);g.restore()
  }
  function poly(pts,fill){
   const p=pts.map(pt=>project(...pt))
   g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath()
   g.fillStyle=fill;g.fill();g.lineWidth=.55;g.strokeStyle='#051a2836';g.stroke()
  }
  const body=gradient(240,40,510,443,'#fefefe','#e9eef0','#c9d1d7')
  const dark=gradient(220,30,450,450,'#46515d','#18232e')
  function box([x,y,z,X,Y,Z],front,side,upper){
   const sideX=s>0?x:X,upperY=d>0?Y:y
   if(s)poly([[sideX,y,z],[sideX,Y,z],[sideX,Y,Z],[sideX,y,Z]],side)
   if(d)poly([[x,upperY,z],[X,upperY,z],[X,upperY,Z],[x,upperY,Z]],upper)
   poly([[x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z]],front)
  }
  for(const key of ['invch','invhs'])box(boxes[key],dark,'#1c2932','#475661')
  for(let z=.4;z<9;z+=.75)box([55.45,122.5,z,94.55,180,z+.29],'#455463','#627380','#84919b')
  box(boxes.inv,body,gradient(300,35,390,450,'#c3ced5','#748996'),'#f6fafb')
  this.switches=[]
  for(const [id,b] of Object.entries(boxes)){
   if(b[0]<55?s<=0:b[0]>=95?s>=0:true)continue
   if(id==='invsw'||id==='pvsw'){
    const [x,y,z,X,Y,Z]=b
    const color=(id==='invsw'?this.enabled:this.pv)?(id==='invsw'?'#38b9a5':'#f28b3f'):'#5d6e7b'
    box(b,color,color,'#506270')
    for(const quad of [[[x,y,z],[x,Y,z],[x,Y,Z],[x,y,Z]],[[x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z]]])
     this.switches.push([id,quad.map(p=>project(...p))])
   }else box(b,dark,'#27323d','#506270')
  }
  g.save()
  g.transform(k*c,-k*s*d,0,k*a,...face(0,76))
  const y=76-v
  g.fillStyle='#7c8b96';g.fillRect(0,43.5,40,.18);g.fillStyle='#f9fafb';g.fillRect(0,43.68,40,.14)
  for(const [x,t] of [[1.6,2.2],[38.4,3.8],[1.6,40.8],[38.4,40.8]]){
   circle(x,t,.45,'#75848c');circle(x,t,.32,'#bdc7cb')
   g.fillStyle='#495561';g.fillRect(x-.25,t-.06,.5,.12)
  }
  circle(u,y+.13,r+.13,'#95a1aa')
  circle(u,y,r,gradient(u-6,y-6,u+6,y+6,'#ffbb6e','#e77933','#ab4719'))
  circle(u,y,r-.25,gradient(u,y-r,u,y+r,'#343f49','#0a1016'))
  circle(u,y,r-.48,gradient(u-5,y-4,u+5,y+4,'#222a32','#101418','#20262b'))
  g.fillStyle='#030809';g.fillRect(l-.14,76-top-.14,right-l+.28,top-bot+.28)
  this.keys=[]
  for(let i=0;i<4;i++){
   const x=16.9+i*1.8
   this.keys.push([...face(x,47.2),.86*k])
   circle(x,28.8,.65,'#080e13');circle(x,28.76,.57,this.pressed.includes(i)?'#008c82':'#45505b')
   g.lineWidth=.075;g.strokeStyle='#ebfaff'
   if(!i){
    circle(x,28.76,.22,'#ebfaff');circle(x,28.76,.11,'#45505b')
    for(let n=0;n<8;n++)circle(x+.24*Math.cos(n*Math.PI/4),28.76+.24*Math.sin(n*Math.PI/4),.068,'#ebfaff')
   }else{
    g.beginPath()
    if(i===3){g.moveTo(x-.27,28.74);g.lineTo(x-.06,28.94);g.lineTo(x+.29,28.54)}
    else{const h=i===1?.19:-.19;g.moveTo(x-.24,28.76+h);g.lineTo(x,28.76-h);g.lineTo(x+.24,28.76+h);g.closePath()}
    g.stroke()
   }
  }
  for(let i=0;i<3;i++){
   const color=['#ff4949','#45eb94','#ffce41'][i],y=22.4+i*1.1
   if(this.leds[i])circle(25.3,y,.43,color+'42')
   circle(25.3,y,.27,'#080e13')
   circle(25.3,y,.21,this.leds[i]?color:'#4b5660')
   if(this.leds[i])circle(25.24,y-.06,.065,'#fff')
  }
  g.fillStyle='#657480';g.textAlign='center';g.font='600 1.18px sans-serif';g.fillText('INVERTER',20,37.1)
  g.restore()
  g.save();g.transform(...this.transform)
  g.drawImage(this.lcd,0,0,800,480)
  const brightness=parseFloat(this.lcd.style.filter?.match(/[0-9.]+/)?.[0]||100)
  if(brightness<100){g.fillStyle='rgba(0,0,0,'+(1-brightness/100)+')';g.fillRect(0,0,800,480)}
  g.restore()
 }
}
