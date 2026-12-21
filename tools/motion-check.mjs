// Proves that a change did not alter the movement.
//   node tools/motion-check.mjs record  <folder> [route regex]
//   node tools/motion-check.mjs compare <folder> [route regex] [regex of bones that may differ]
// A row is one frame at 60 Hz: root position and heading, shots, aim, then the
// local position and quaternion of every bone.
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {createStage} from './range-of-motion.mjs'
const [mode,dir,only='.',but='^$']=process.argv.slice(2),filter=new RegExp(only)
if(!['record','compare'].includes(mode)||!dir)throw Error('usage: motion-check.mjs record|compare <folder> [routes] [bones that may differ]')
const first=await createStage(),{routes}=first,
  names=mode==='compare'?JSON.parse(readFileSync(dir+'/bones.json')):Object.keys(first.rig.bones)
if(mode==='record'){mkdirSync(dir,{recursive:true});writeFileSync(dir+'/bones.json',JSON.stringify(names))}
let changed=0
for(const route of routes)if(filter.test(route.id)){
  // A body of its own for each route: nothing carries over from the one before.
  const {actor,rig,arms,play}=await createStage(),rows=[]
  play(route,()=>{
    rows.push(...actor.position.toArray(),actor.rotation.y,arms.state.shots,arms.state.aim)
    for(const n of names)rows.push(...rig.bones[n].position.toArray(),...rig.bones[n].quaternion.toArray())
  })
  const now=new Float32Array(rows),file=`${dir}/${route.id}.f32`
  if(mode==='record'){writeFileSync(file,new Uint8Array(now.buffer));continue}
  if(!existsSync(file)){console.log('new      ',route.id);continue}
  const b=readFileSync(file),was=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)),width=6+7*names.length
  const loose=names.map(n=>new RegExp(but).test(n))
  let worst=0,at=-1
  for(let i=0;i<Math.max(now.length,was.length);i++){
    if(loose[Math.floor((i%width-6)/7)])continue
    const d=Math.abs(now[i]-was[i]);if(!(d<=worst)){worst=d;at=i}if(Number.isNaN(d))break
  }
  const same=worst<1e-5;if(!same)changed++
  const k=at%width,where=`${worst.toFixed(4)} at ${(Math.floor(at/width+1)/60).toFixed(2)} s, ${k<6?'root':names[Math.floor((k-6)/7)]}`
  console.log(same?'same     ':'DIFFERENT',route.id.padEnd(18),same?'':where)
}
if(changed){console.log(changed+' routes changed');process.exitCode=1}
