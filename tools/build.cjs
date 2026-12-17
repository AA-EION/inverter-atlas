'use strict'
const fs = require('node:fs')
const path = require('node:path')
const root=path.resolve(__dirname,'..')
const read=file=>fs.readFileSync(path.join(root,file),'utf8')

// Only parse numeric primitives in the contributed drawing. Never evaluate it.
function geometry(drawing) {
  const part=drawing.slice(drawing.indexOf("box('inv',"),drawing.indexOf("box('bat',"))
  const boxes=Object.fromEntries(Array.from(part.matchAll(/box\('(\w+)',\s*([\d., ]+?)(?=,\s*\{|\))/g),
    ([,key,coords])=>[key,coords.split(',').map(Number)]))
  const front=kind=>{
    const row=part.split('\n').find(x=>x.includes(kind+'(F,')&&x.includes("id:'screen'"))
    return row.split(kind+'(F,')[1].split(',{')[0].split(',').map(Number)
  }
  const lcd=front('dRect'),ring=front('dCircle')
  const valid=(v,n)=>v?.length===n&&v.every(Number.isFinite)
  if(Object.keys(boxes).length!==15||!Object.values(boxes).every(b=>valid(b,6))||
     !boxes.inv||!boxes.pvsw||!boxes.invsw||!valid(lcd,4)||!valid(ring,3))
    throw Error('Review equipment room geometry before building')
  return {boxes,lcd,ring}
}
function build(){
  const drawing=read('models/equipment-room.html')
  const model=geometry(drawing)
  const template=read('src/hesp/index.html')
  const app=Array.from(template.matchAll(/<script src="([\w.-]+\.js)"><\/script>/g),
    ([,file])=>read('src/hesp/'+file)).join('\n;\n')
  const shell=template.slice(0,template.indexOf('<header>'))
  const body=template.slice(template.indexOf('<header>'),template.indexOf('<script src='))
  const code=[
    "'use strict';", 'const atlasProfiles='+read('profiles/hesp.json')+';',
    'const atlasGeometry='+JSON.stringify(model)+';',read('src/catalog.js'),
    'function startAtlas(atlasBundle){',app,'}',read('src/launch.js')
  ].join('\n')
  new (require('node:vm').Script)(code)
  const html=shell+read('src/start.html')+'<div id="workspace" hidden>'+body+'</div>\n<script>\n'+code+'\n</script>\n</html>\n'
  const out=path.join(root,'dist')
  fs.mkdirSync(out,{recursive:true})
  fs.writeFileSync(path.join(out,'index.html'),html)
  fs.writeFileSync(path.join(out,'equipment-room.html'),drawing)
  console.log('Built dist/index.html and the standalone 3D drawing. No firmware included.')
}
if(require.main===module)build()
module.exports={geometry,build}
