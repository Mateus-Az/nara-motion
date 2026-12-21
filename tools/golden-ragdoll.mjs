// Records a fall frame by frame, to check a port of src/ragdoll against it: `node tools/golden-ragdoll.mjs OUT`.
//   OUT/ragdoll.json + ragdoll.bin   per route, from three frames before the blow until she stands again
// Each frame holds the skeleton three times: as the matcher left it ('moved', NaN while it did not run), and at the
// end of the frame, plus what the ragdoll reads of the matcher. `stands` are its calls to put the matcher in a place.
import {cpSync,mkdirSync,mkdtempSync,readFileSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const home=resolve(import.meta.dirname,'..'),out=resolve(process.argv[2]??'golden'),copy=mkdtempSync(join(tmpdir(),'golden-'))
for(const d of ['src','tools','data','package.json'])cpSync(join(home,d),join(copy,d),{recursive:true})
symlinkSync(join(home,'node_modules'),join(copy,'node_modules'))
const file=join(copy,'src/body/character.js'),line='createRagdoll({rig,actor,matcher,move,stand})',code=readFileSync(file,'utf8')
if(code.split(line).length!==2)throw new Error('golden-ragdoll: createRagdoll is not found once in character.js')
writeFileSync(file,code.replace(line,()=>`createRagdoll({rig,actor,matcher,
  move:(...a)=>{move(...a);globalThis.moved?.()},stand:(...a)=>{stand(...a);globalThis.stood?.(a)}})`)
  .replace('else{move(dt,...command);','else{move(dt,...command);globalThis.moved?.();'))

const {matcher,rig,actor,play,routes}=await (await import(pathToFileURL(join(copy,'tools/range-of-motion.mjs')))).createStage()
const bones=Object.keys(rig.bones).filter(n=>!/Thumb|Index|Middle|Ring|Pinky|Finger/i.test(n)),phases=[null,'falling','down','gathering','rising']
const state=['x','z','yaw','speed','vx','vz'],row=2*(7*bones.length+7+state.length)+1,index={hz:60,bones,state,phases,row,
  layout:'moved, end: actor px py pz qx qy qz qw, then the same of each bone, local, then state; last the phase after the frame',routes:[]},all=[]
const read=()=>[actor,...bones.map(n=>rig.bones[n])].flatMap(({position:p,quaternion:q})=>[p.x,p.y,p.z,q.x,q.y,q.z,q.w]).concat(state.map(k=>matcher.state[k]))
for(const route of routes.filter(r=>r.id.startsWith('knockdown'))){
  const rows=[],stands=[];let moved=null,fired=-1,ended=-1
  globalThis.moved=()=>{moved=read()}
  globalThis.stood=a=>stands.push([rows.length,...a])
  const step=matcher.step;matcher.step=(...a)=>{moved=null;step(...a)}
  play(route,()=>{
    const phase=phases.indexOf(matcher.ragdoll.phase);rows.push([...(moved??read().fill(NaN)),...read(),phase])
    if(phase&&fired<0)fired=rows.length-1
    if(fired>=0&&!phase&&ended<0)ended=rows.length-1
  })
  matcher.step=step
  if(fired<3||ended<0)throw new Error(`golden-ragdoll: ${route.id} does not fall and rise`)
  const from=fired-3,to=Math.min(rows.length,ended+4)
  index.routes.push({id:route.id,at:all.length,frames:to-from,blow:3,stands:stands.filter(([i])=>i>=from).map(([i,...a])=>[i-from,...a])})
  for(const r of rows.slice(from,to))all.push(...r)
}
mkdirSync(out,{recursive:true});writeFileSync(join(out,'ragdoll.json'),JSON.stringify(index));writeFileSync(join(out,'ragdoll.bin'),Float32Array.from(all))
rmSync(copy,{recursive:true})
console.log(index.routes.map(r=>`${r.id}: ${r.frames} frames, stands ${JSON.stringify(r.stands)}`).join('\n'))
