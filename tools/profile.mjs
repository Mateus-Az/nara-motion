// Measures frame time of one character step across the platform routes:
// median and 95th percentile milliseconds per frame per route and overall,
// plus the share of each part (matcher search, feet and stance, weapons,
// hand clearance, skin).
//   node tools/profile.mjs [route regex]
import {Session} from 'node:inspector/promises'
import {createRoutePlayer} from '../src/app/route-player.js'
import {createStage} from './range-of-motion.mjs'

const PARTS=['matcher search','feet and stance','weapons','hand clearance','skin','other']
const FEET=/\/src\/motion\/(feet|legs|stance|turning|crouch|low-support|kneeling|lean|braking)\.js$/
const WEAPONS=/\/src\/(weapons\/|motion\/(arm-solver|body-limits)\.js$)/
const HELPER=/\/src\/(motion\/(joints|maths|ranges|format|takes|pace)|weapons\/math)\.js$/

function classify(node,parentOf){
  let cur=node,inStep=false,bucket=null
  while(cur){
    const {url='',functionName:fn=''}=cur.callFrame
    if(!bucket){
      if(url.endsWith('/src/motion/search.js'))bucket='matcher search'
      else if(url.endsWith('/src/body/clearance.js')||url.endsWith('/src/body/character.js')&&fn==='step')bucket='hand clearance'
      else if(url.endsWith('/src/body/bones.js')||url.endsWith('/src/body/fingers.js'))bucket='skin'
      else if(FEET.test(url)||url.endsWith('/src/motion/matcher.js')&&fn==='plant'||url.endsWith('/src/motion/body-limits.js')&&(fn==='feet'||fn==='foot'||fn==='roll'))bucket='feet and stance'
      else if(WEAPONS.test(url))bucket='weapons'
      else if(url.includes('/src/')&&!HELPER.test(url))bucket='other'
    }
    if(url.endsWith('/src/body/character.js')||url.endsWith('/src/motion/matcher.js'))inStep=true
    cur=parentOf.get(cur.id)
  }
  if(node.callFrame.functionName==='(garbage collector)')return 'gc'
  return inStep?(bucket??'other'):null
}

const percentile=(sorted,p)=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))]
const sum=a=>{let s=0;for(let i=0;i<a.length;i++)s+=a[i];return s}

function runRoute(stage,guide,route,onFrame){
  const {matcher,arms}=stage
  guide.start(route)
  matcher.wall=null;matcher.low=false;matcher.reset()
  arms.tilt(0);arms.walls.length=0
  if(route.wallBox)arms.walls.push(route.wallBox)
  const frames=Math.ceil(route.dur*60)-1
  for(let i=1;i<=frames;i++){
    guide.step(1/60)
    const c=guide.command
    matcher.low=!!c.low
    onFrame(c)
  }
}

function warmup(stage,guide){
  const picks=['walk','rifle-run','crouch-pistol','gradual-turn']
  for(const id of picks){
    const route=stage.routes.find(r=>r.id===id);if(!route)continue
    const {matcher,arms}=stage
    guide.start(route)
    matcher.wall=null;matcher.low=false;matcher.reset()
    arms.tilt(0);arms.walls.length=0
    if(route.wallBox)arms.walls.push(route.wallBox)
    for(let i=1;i<=180;i++){
      guide.step(1/60);const c=guide.command;matcher.low=!!c.low
      matcher.step(1/60,c.x,c.z,c.facing)
    }
  }
}

async function sampleParts(stage,guide,selected){
  const session=new Session()
  session.connect()
  await session.post('Profiler.enable')
  await session.post('Profiler.setSamplingInterval',{interval:50})
  const start=performance.now()
  await session.post('Profiler.start')
  let passes=0
  do{
    for(const route of selected){
      runRoute(stage,guide,route,c=>stage.matcher.step(1/60,c.x,c.z,c.facing))
    }
    passes++
  }while(performance.now()-start<600&&passes<8)
  const {profile}=await session.post('Profiler.stop')
  await session.post('Profiler.disable')
  session.disconnect()

  const byId=new Map(profile.nodes.map(n=>[n.id,n]))
  const parentOf=new Map()
  for(const n of profile.nodes)for(const cid of n.children??[])parentOf.set(cid,n)
  const nodeUs=new Map()
  const samples=profile.samples??[],deltas=profile.timeDeltas??[]
  for(let i=0;i<samples.length;i++){
    const id=samples[i]
    nodeUs.set(id,(nodeUs.get(id)??0)+(deltas[i]??0))
  }
  const totals=Object.fromEntries(PARTS.map(p=>[p,0]))
  let gc=0,total=0
  for(const [id,dt] of nodeUs){
    const bucket=classify(byId.get(id),parentOf)
    if(!bucket)continue
    total+=dt
    if(bucket==='gc'){gc+=dt;totals.other+=dt}
    else totals[bucket]+=dt
  }
  const shares={}
  for(const p of PARTS)shares[p]=total?totals[p]/total:0
  return {shares,gc:total?gc/total:0,samples:samples.length}
}

export async function profile(filter=/./,stage){
  stage??=await createStage()
  const guide=createRoutePlayer()
  guide.listeners.push(n=>stage.matcher.actions.fire(n)||stage.arms.fire(n))
  const selected=stage.routes.filter(r=>filter.test(r.id))
  if(!selected.length)throw Error('no routes matched '+filter)

  warmup(stage,guide)

  const perRoute=[],allTimes=[]
  let totalCpuUs=0
  for(const route of selected){
    const times=[],u0=process.cpuUsage()
    runRoute(stage,guide,route,c=>{
      const t0=process.hrtime.bigint()
      stage.matcher.step(1/60,c.x,c.z,c.facing)
      const ms=Number(process.hrtime.bigint()-t0)/1e6
      times.push(ms);allTimes.push(ms)
    })
    const du=process.cpuUsage(u0),cpuUs=du.user+du.system
    totalCpuUs+=cpuUs
    const sorted=[...times].sort((a,b)=>a-b)
    perRoute.push({
      id:route.id,frames:times.length,
      p50:percentile(sorted,.5),p95:percentile(sorted,.95),
      mean:sum(times)/times.length,cpu:cpuUs/1e3/times.length,
    })
  }
  const allSorted=[...allTimes].sort((a,b)=>a-b)
  const overall={
    routes:selected.length,frames:allTimes.length,
    p50:percentile(allSorted,.5),p95:percentile(allSorted,.95),
    mean:sum(allTimes)/allTimes.length,cpu:totalCpuUs/1e3/allTimes.length,
  }
  const breakdown=await sampleParts(stage,guide,selected)
  return {perRoute,overall,breakdown}
}

if(process.argv[1]===new URL(import.meta.url).pathname){
  const filter=new RegExp(process.argv[2]??'.')
  const {perRoute,overall,breakdown}=await profile(filter)
  console.log('route'.padEnd(20)+'frames'.padStart(7)+'median ms'.padStart(11)+'p95 ms'.padStart(10)+'mean ms'.padStart(10)+'cpu ms'.padStart(9))
  for(const r of perRoute){
    console.log(
      r.id.padEnd(20)+String(r.frames).padStart(7)+
      r.p50.toFixed(3).padStart(11)+r.p95.toFixed(3).padStart(10)+r.mean.toFixed(3).padStart(10)+r.cpu.toFixed(3).padStart(9),
    )
  }
  console.log('-'.repeat(67))
  console.log(
    `all (${overall.routes} routes)`.padEnd(20)+String(overall.frames).padStart(7)+
    overall.p50.toFixed(3).padStart(11)+overall.p95.toFixed(3).padStart(10)+overall.mean.toFixed(3).padStart(10)+overall.cpu.toFixed(3).padStart(9),
  )
  console.log('\nshare of frame:')
  for(const p of PARTS){
    const pct=breakdown.shares[p]*100
    const ms=breakdown.shares[p]*overall.mean
    console.log(`  ${p.padEnd(18)} ${pct.toFixed(1).padStart(5)}%  (${ms.toFixed(3)} ms/frame)`)
  }
  console.log(`  ${'(gc in other)'.padEnd(18)} ${(breakdown.gc*100).toFixed(1).padStart(5)}%`)
}
