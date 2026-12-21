// The figure of eight: one lean for the whole body, a level head that still
// looks into the turn, and no flick of the head as the curve changes side.
import test from 'node:test'
import assert from 'node:assert/strict'
import {Quaternion,Vector3} from 'three'
import {createStage,ready} from '../tools/range-of-motion.mjs'

const needs={skip:!ready&&'needs data/poses.bin and data/weapons.bin'},D=180/Math.PI
test('figure of eight: the head stays level, turns smoothly and the body is upright after the release',needs,async()=>{
  const {play,routes,actor,rig:{bones}}=await createStage(),q=new Quaternion(),was=new Quaternion(),x=new Vector3(),f=new Vector3()
  const hips=new Vector3(),neck=new Vector3()
  let roll=0,when=0,first=true,ahead=0,late=0
  const speeds=[]
  play(routes.find(r=>r.id==='figure-eight'),t=>{
    bones.Head.getWorldQuaternion(q)
    if(!first)speeds.push(2*Math.acos(Math.min(1,Math.abs(q.dot(was))))*60*D)
    was.copy(q);first=false
    if(t<1||t>6.6){
      // Upright again within 0.7 s of the release: the trunk stands within 3 degrees.
      if(t>7.3){
        const yaw=actor.rotation.y;bones.Hips.getWorldPosition(hips);bones.Neck.getWorldPosition(neck);neck.sub(hips)
        late=Math.max(late,Math.abs(Math.atan2(neck.x*Math.cos(yaw)-neck.z*Math.sin(yaw),neck.y)*D))
      }
      return
    }
    x.set(1,0,0).applyQuaternion(q);const r=Math.abs(Math.asin(x.y)*D);if(r>roll){roll=r;when=t}
    // The face leads the body into the turn.
    f.set(0,0,1).applyQuaternion(q);const yaw=actor.rotation.y,turn=Math.atan2(f.x,f.z)-yaw
    ahead=Math.max(ahead,Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn))*D))
  })
  speeds.sort((a,b)=>a-b)
  const p99=speeds[Math.floor(.99*(speeds.length-1))]
  assert.ok(roll<=4,`head rolls ${roll.toFixed(1)} degrees in the world at ${when.toFixed(2)} s`)
  assert.ok(ahead>=8,`the head looks only ${ahead.toFixed(1)} degrees into the turn`)
  assert.ok(p99<=175,`head turns at ${p99.toFixed(0)} degrees per second at the 99th percentile`)
  assert.ok(late<=3,`trunk still leans ${late.toFixed(1)} degrees at the end`)
})
