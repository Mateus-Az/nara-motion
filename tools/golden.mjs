// Records what the movement does, frame by frame, so that a port to another language can be
// checked against it: `node tools/golden.mjs OUT [stage routes...]`.
//   OUT/routes.json + routes.bin   every route: what was asked, and where the body ended up
//   OUT/stages.json + stages.bin   a few routes: the whole skeleton after each step of one frame
// stages needs a matcher that calls globalThis.probe(name, parts); this script makes a patched copy.
import {cpSync,mkdirSync,mkdtempSync,readFileSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const home=resolve(import.meta.dirname,'..'),out=resolve(process.argv[2]??'golden')
const detailed=process.argv.length>3?process.argv.slice(3):['quick-strafe','reversal']
const copy=mkdtempSync(join(tmpdir(),'golden-'))
for(const d of ['src','tools','data','package.json'])cpSync(join(home,d),join(copy,d),{recursive:true})
symlinkSync(join(home,'node_modules'),join(copy,'node_modules'))

// Each probe follows one line of the frame. A line that is gone means the frame changed: update this list.
const after=[
  ['settle','    settleRoot(dt,x,z,face)\n'],
  ['command','    command.step(dt,choice.look(low,face!==undefined&&armed))\n'],
  ['choice','    choice.step(dt,{acting,arms:matcher.arms,armed,sighted:face!==undefined})\n'],
  ['advance','    play.advance(dt,falling?Math.max(rate,1):rate,stride,!!acting?.vault)\n'],
  ['root','frame:acting?play.cursor-acting.base:0})\n'],
  ['pose','    breath.step(dt,i,command.goal)\n'],
  ['placed','    model.updateMatrixWorld(true)\n\n'],
  ['weight','turning,wrap(command.facing-state.yaw))\n'],
  ['arms','    matcher.arms?.pose(dt,state.speed)\n'],
  ['limits','dt,choice.relaxing)\n'],
  ['feet','    else plant(dt,i,stride,armed)\n    if(arc)arc.finish()\n'],
  ['kneel','crouch.contacts(locks),matcher.arms)\n'],
  ['bend','turning,lean)\n    swingArms(dt,i,speed,armed)\n'],
  ['grip','    grip(dt,armed)\n'],
]
const file=join(copy,'src/motion/matcher.js');let code=readFileSync(file,'utf8')
const parts='{state,sim,command,choice,turnPlan,crouch,weight,lean,root,play,locks,transfer,kneel,head}'
for(const [name,line] of after){
  if(code.split(line).length!==2)throw new Error(`golden: '${name}' is not found once in matcher.js`)
  code=code.replace(line,()=>`${line}    globalThis.probe?.('${name}',${parts})\n`)
}
writeFileSync(file,code)

const {createStage}=await import(pathToFileURL(join(copy,'tools/range-of-motion.mjs')))
const {matcher,rig,actor,play,routes,arms}=await createStage()
// Fingers follow the grip at the very end and are left out of the stages.
const every=Object.keys(rig.bones),names=every.filter(n=>!/Thumb|Index|Middle|Ring|Pinky|Finger/i.test(n)),FRAMES=150,{Vector3}=await import('three'),p=new Vector3()

// Every number a part shows to the others, one level into arrays and plain objects.
function flat(value,path,into){
  if(typeof value==='number'||typeof value==='boolean'){into[path]=+value;return}
  if(!value||typeof value!=='object')return
  for(const k of Object.keys(value)){
    let v;try{v=value[k]}catch{continue}
    if(typeof v==='number'||typeof v==='boolean')into[`${path}.${k}`]=+v
    else if(v&&typeof v==='object'&&path.split('.').length<3&&!v.isObject3D&&!ArrayBuffer.isView(v))flat(v,`${path}.${k}`,into)
  }
}
mkdirSync(out,{recursive:true})
const whole=[],stages=[],index={hz:60,values:['x','z','yaw','speed','vx','vz','cursor',
  ...['Hips','Head','HandL','HandR','FootL','FootR'].flatMap(n=>['x','y','z'].map(a=>`${n}.${a}`)),'left','right'],routes:[]}
const detail={hz:60,bones:names,pose:'px py pz qx qy qz qw of each bone, local',stages:after.map(([n])=>n).concat('end'),routes:[]}
let asked=[],spy=null
const step=matcher.step
matcher.step=(dt,x,z,facing)=>{asked.push([x,z,facing??null,matcher.low?1:0]);step(dt,x,z,facing);spy?.('end')}
const fire=matcher.actions.fire,shoot=arms.fire,events=[]
matcher.actions.fire=n=>{const hit=fire(n);if(hit)events.push([asked.length,'action',n]);return hit}
arms.fire=n=>{const hit=shoot(n);events.push([asked.length,'arms',n]);return hit}
for(const route of routes){
  asked=[];events.length=0;const from=whole.length,at=stages.length,published=[]
  if(detailed.includes(route.id)){
    spy=(name,parts)=>{
      if(asked.length>FRAMES)return // enough to show a start, a turn and a stop
      for(const n of names){const {position:a,quaternion:q}=rig.bones[n];stages.push(a.x,a.y,a.z,q.x,q.y,q.z,q.w)}
      const seen={};for(const [k,v] of Object.entries(parts??{state:matcher.state}))flat(v,k,seen)
      published.push([name,seen])
    }
    globalThis.probe=spy
  }
  // reset() also steps once, from rest: those probes belong to frame -1.
  const starts=[]
  play(route,()=>{
    const s=matcher.state;starts.push(asked.length)
    whole.push(s.x,s.z,s.yaw,s.speed,s.vx,s.vz,matcher.cursor)
    for(const n of ['Hips','Head','HandL','HandR','FootL','FootR']){rig.bones[n].getWorldPosition(p);whole.push(p.x,p.y,p.z)}
    whole.push(+s.contact.left,+s.contact.right)
  })
  index.routes.push({id:route.id,from,frames:(whole.length-from)/index.values.length,skip:starts[0]-1,asked,events:events.slice(),wall:route.wallBox??null})
  if(spy){
    // One table per stage: a column for each number, a row for each frame. NaN: not there in that frame.
    const tables={}
    for(const name of detail.stages){
      const rows=published.filter(([n])=>n===name).map(([,r])=>r),columns=[...new Set(rows.flatMap(Object.keys))].sort()
      tables[name]={at:stages.length,rows:rows.length,columns}
      for(const r of rows)for(const c of columns)stages.push(r[c]??NaN)
    }
    detail.routes.push({id:route.id,from:at,probes:published.length,tables});spy=globalThis.probe=null}
}
writeFileSync(join(out,'routes.json'),JSON.stringify(index));writeFileSync(join(out,'routes.bin'),Float32Array.from(whole))
writeFileSync(join(out,'stages.json'),JSON.stringify(detail));writeFileSync(join(out,'stages.bin'),Float32Array.from(stages))
const rest={};actor.updateMatrixWorld(true);matcher.reset()
for(const n of every){const b=rig.bones[n],par=Object.keys(rig.bones).find(k=>rig.bones[k]===b.parent)??null;rest[n]={parent:par,position:b.position.toArray(),scale:b.scale.toArray()}}
writeFileSync(join(out,'rig.json'),JSON.stringify({bones:rest,actor:actor.position.toArray()}))
rmSync(copy,{recursive:true})
console.log(`${index.routes.length} routes, ${whole.length/index.values.length} frames; ${detail.routes.length} in stages`)
