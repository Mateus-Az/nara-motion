// Guards against the main per-frame wastes: redundant ancestor matrix rebuilds,
// full-subtree updates during IK, and divergence in chunk-bounded search.
import test from 'node:test'
import assert from 'node:assert/strict'
import {Object3D} from 'three'
import {createBareRig} from '../src/body/character.js'
import {createClearance} from '../src/body/clearance.js'
import {featureCount,hz} from '../src/motion/format.js'
import {createRoutePlayer} from '../src/app/route-player.js'
import {createStage,ready} from '../tools/range-of-motion.mjs'
import {createPoser} from '../tools/skinning.mjs'

const skip=!ready&&'needs data/poses.bin and data/weapons.bin'

test('clearance avoids ancestor matrix rebuilds during a step',()=>{
  const {rig,mesh}=createBareRig(),{step}=createClearance(rig,mesh),pose=createPoser(rig)
  const orig=Object3D.prototype.updateWorldMatrix
  let ancestorCalls=0
  Object3D.prototype.updateWorldMatrix=function(parents,children,force){
    if(parents)ancestorCalls++
    return orig.call(this,parents,children,force)
  }
  try{
    pose({arm:{up:25,plane:-90,elbow:60}})
    ancestorCalls=0
    step(1/60,{L:1,R:1})
    assert.equal(ancestorCalls,0,`unarmed clearance triggered ${ancestorCalls} ancestor matrix rebuilds`)
    pose({arm:{up:10,plane:140,elbow:95}})
    ancestorCalls=0
    step(1/60,{L:0,R:0})
    assert.equal(ancestorCalls,0,`armed clearance triggered ${ancestorCalls} ancestor matrix rebuilds`)
  }finally{
    Object3D.prototype.updateWorldMatrix=orig
  }
})

test('step keeps matrix world updates bounded on running and weapon routes',{skip},async()=>{
  const {matcher,arms,routes}=await createStage(),guide=createRoutePlayer()
  guide.listeners.push(n=>matcher.actions.fire(n)||arms.fire(n))
  const origUMW=Object3D.prototype.updateMatrixWorld
  let umwNodes=0
  Object3D.prototype.updateMatrixWorld=function(force){umwNodes++;return origUMW.call(this,force)}
  try{
    for(const [id,maxNodes] of [['sprint',1100],['rifle-run',1500]]){
      const route=routes.find(r=>r.id===id)
      guide.start(route);matcher.wall=null;matcher.low=false;matcher.reset()
      arms.tilt(0);arms.walls.length=0
      umwNodes=0
      const frames=180
      for(let i=1;i<=frames;i++){
        guide.step(1/60);const c=guide.command;matcher.low=!!c.low
        matcher.step(1/60,c.x,c.z,c.facing)
      }
      assert.ok(umwNodes/frames<maxNodes,`${id}: ${(umwNodes/frames).toFixed(0)} updateMatrixWorld nodes/frame >= ${maxNodes}`)
    }
  }finally{
    Object3D.prototype.updateMatrixWorld=origUMW
  }
})

test('chunk-bounded search matches brute-force scan across contexts',{skip},async()=>{
  const {library}=await createStage()
  const {n,begin,end,period,last,feature,tag,contexts,rest,crouchedStill,sideways,
    long,whole,usually,brevity,reserve,pivot,centre,gain,bends}=library
  const scaled=feature.map((x,i)=>(x-centre[i%featureCount])*gain[i%featureCount])

  function brute(query,current,opts){
    const {goal,bend,calm,still,kind,also,steady,fresh,astray,spent,without}=opts
    const low=contexts[kind]==='crouched'
    const stopping=goal<.5&&current>=0&&!sideways[current]
    const reversing=goal>2.3&&(pivot[current]||feature[current*featureCount+14]>2&&query[26]<(-.45-centre[26])*gain[26])
    const serves=i=>Math.abs(goal/Math.max(.1,Math.hypot(usually[i*3],usually[i*3+1]))-1)<.12&&Math.abs(bend-usually[i*3+2])<bends(goal)-.1
    const fit=i=>whole[i]&&steady?(serves(i)?.1*brevity[i]*(1+((bend-usually[i*3+2])/.07)**2):3):period[i]||long[i]?1-.6*calm:1+.5*calm
    const factor=i=>(reversing&&pivot[i]?.32:1)*fit(i)*(rest[i]?1:1+still)*(reserve[i]&without?8:1)
    const suitable=i=>{
      const f=i*featureCount
      if(tag[i]!==kind||end[i]-i<.85*hz)return false
      if(still>.5)return crouchedStill[i]&&rest[i]
      return goal<=.2||!crouchedStill[i]&&Math.hypot(feature[f+17],feature[f+18])>.24*goal
    }
    const allowed=i=>tag[i]===kind||also&&tag[i]===also
    const dist=(i,limit)=>{let s=0;const f=i*featureCount;for(let k=0;k<featureCount;k++){const d=scaled[f+k]-query[k];s+=d*d;if(s>=limit)return Infinity};return s}
    let best=-1,cost=Infinity
    if(current>=0&&(!low||suitable(current))&&allowed(current)&&(period[current]||end[current]-current>.2*hz)){
      const loyalty=spent?4:whole[current]?astray?2:factor(current)*.8:(fresh?1:.25)*factor(current)
      cost=dist(current,Infinity)*loyalty-.02;best=current
    }
    for(let i=0;i<n;i++){
      if(i>=last[i]||!allowed(i)||sideways[i]&&stopping||low&&!suitable(i))continue
      if(current>=0&&i!==current&&begin[i]===begin[current]&&(!period[i]||long[i])){
        const l=period[i],d=l?(i-current+1.5*l)%l-.5*l:i-current
        if(d>-40&&d<13)continue
      }
      const g=factor(i),s=dist(i,cost/g)*g
      if(s<cost){cost=s;best=i}
    }
    return {best,cost}
  }

  const crouchKind=library.contextId('crouched'),aimedKind=library.contextId('aimed'),aimTurn=library.contextId('aimedTurn')
  const cases=[
    [library.stand,{goal:0,bend:0,calm:0,still:1,kind:0,also:0,steady:false,fresh:false,astray:false,spent:false,without:0}],
    [library.stand,{goal:2.9,bend:.2,calm:.7,still:0,kind:0,also:0,steady:true,fresh:false,astray:false,spent:false,without:1}],
    [library.stand,{goal:4.5,bend:-.4,calm:0,still:0,kind:0,also:0,steady:false,fresh:true,astray:true,spent:false,without:2}],
    [library.stand,{goal:0,bend:0,calm:0,still:1,kind:crouchKind,also:0,steady:false,fresh:false,astray:false,spent:false,without:0}],
    [library.stand,{goal:1.1,bend:0,calm:.4,still:0,kind:crouchKind,also:0,steady:false,fresh:true,astray:false,spent:false,without:0}],
    [library.stand,{goal:1.1,bend:0,calm:.5,still:0,kind:aimedKind,also:aimTurn,steady:false,fresh:false,astray:false,spent:false,without:0}],
  ]
  const query=new Float32Array(featureCount)
  for(const [idx,[cur,opts]] of cases.entries()){
    for(let k=0;k<featureCount;k++)query[k]=scaled[cur*featureCount+k]+(idx%2?.35:-.2)*((k%5)-2)
    const got=library.search(query,cur,opts),ref=brute(query,cur,opts)
    assert.equal(got.best,ref.best,`case ${idx}: best row mismatch`)
    assert.ok(Math.abs(got.cost-ref.cost)<1e-6,`case ${idx}: cost ${got.cost} vs ${ref.cost}`)
  }
})
