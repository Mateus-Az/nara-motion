import test from 'node:test'
import assert from 'node:assert/strict'
import {Quaternion,Vector3} from 'three'
import {createStage,ready} from '../tools/range-of-motion.mjs'

test('braking: a run stops heel first with the lean behind the supports, and a reversal turns the outside foot on its ball',{skip:!ready},async()=>{
  const {play,routes,rig:{bones},actor,matcher:{sole}}=await createStage(),D=180/Math.PI
  const at=(o,v=new Vector3())=>o.getWorldPosition(v)
  const point=(s,k)=>bones['Foot'+s].localToWorld(sole[k].clone()).y
  const lean=()=>{
    const e=actor.matrixWorld.elements,line=at(bones.Neck).sub(at(bones.Hips))
    return Math.atan2(line.x*e[8]+line.z*e[10],line.y)*D
  }
  // Sprint stop: the last braking foot lands at about 4.1 s.
  let heel=0,ball=0,early=0
  play(routes.find(r=>r.id==='sprint'),t=>{
    if(Math.abs(t-3.9)<.005)early=lean()
    if(t<4||t>4.4)return
    if(!heel&&point('L',0)<.01)heel=t
    if(!ball&&point('L',2)<.01)ball=t
  })
  assert.ok(heel&&ball,'the braking foot lands')
  assert.ok(ball-heel>=.05&&ball-heel<=.13,`the ball comes down ${((ball-heel)*1000).toFixed(0)} ms after the heel`)
  assert.ok(early>-8,`the trunk is ${early.toFixed(1)} degrees back before the last support`)
  // Reversal at a sprint: the outside foot leaves the floor at about 2.6 s.
  const last=new Quaternion(),now=new Quaternion()
  let fastest=0,first=true
  play(routes.find(r=>r.id==='reversal'),t=>{
    bones.FootL.getWorldQuaternion(now)
    if(t>2.4&&t<2.86&&!first)fastest=Math.max(fastest,last.angleTo(now)*D*60)
    last.copy(now);first=false
  })
  assert.ok(fastest<600,`the outside foot turns at up to ${fastest.toFixed(0)} degrees/s`)
})
