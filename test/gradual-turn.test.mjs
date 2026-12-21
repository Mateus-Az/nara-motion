// Gradual running turns: air lift scales with real speed, eyes and chest lead the
// feet into the turn, and the free foot turns smoothly without snapping at the exit.
import test from 'node:test'
import assert from 'node:assert/strict'
import {Quaternion,Vector3} from 'three'
import {createStage,outside,ready,sweep} from '../tools/range-of-motion.mjs'

const D=180/Math.PI,dt=1/60
const wrap=a=>a-2*Math.PI*Math.round(a/(2*Math.PI))
const fwdYaw=q=>{const v=new Vector3(0,0,1).applyQuaternion(q);return Math.atan2(v.x,v.z)}
const latYaw=q=>{const v=new Vector3(1,0,0).applyQuaternion(q);return Math.atan2(-v.z,v.x)}
const at=o=>o.getWorldPosition(new Vector3())
const wq=o=>o.getWorldQuaternion(new Quaternion())

test('gradual running turns: lower air heel at low speed, head and chest lead, smooth free-foot yaw',{skip:!ready},async()=>{
  const stage=await createStage()
  const {actor,rig:{bones:B},matcher,play,routes}=stage,{sole}=matcher
  const from=sole[0].z-.02,long=(sole[1].z-from)*2,cap=sole[2].clone().setZ(from+long-.015).sub(B.ToeL.position)
  const minY=s=>{
    const a=at(B['Foot'+s]),q=wq(B['Foot'+s])
    return Math.min(B['Toe'+s].localToWorld(cap.clone()).y,...sole.map(v=>v.clone().applyQuaternion(q).add(a).y))
  }
  const heelY=s=>sole[0].clone().applyQuaternion(wq(B['Foot'+s])).add(at(B['Foot'+s])).y
  const record=id=>{
    const frames=[]
    play(routes.find(r=>r.id===id),t=>{
      const qL=wq(B.FootL),qR=wq(B.FootR)
      frames.push({
        t,x:actor.position.x,z:actor.position.z,rootYaw:actor.rotation.y,
        head:fwdYaw(wq(B.Head)),chest:fwdYaw(wq(B.Chest)),
        yL:latYaw(qL),yR:latYaw(qR),
        hL:heelY('L'),hR:heelY('R'),mL:minY('L'),mR:minY('R'),
        onL:matcher.locks[0].on,onR:matcher.locks[1].on,
      })
    })
    return frames
  }

  for(const [id,straightId,maxHeelSlow,minHeelAfter] of [['gradual-turn','sprint',.44,.45],['gradual-turn-jog','jog',.27,.35]]){
    const frames=record(id),straight=record(straightId)

    // Speed, heel height in air, and free-foot yaw speed.
    let preHeel=0,slowHeel=0,postHeel=0,peakArcW=0,peakExitW=0
    for(let i=1;i<frames.length;i++){
      const f=frames[i],p=frames[i-1],v=Math.hypot(f.x-p.x,f.z-p.z)/dt
      for(const s of ['L','R']){
        const inAir=!f['on'+s]&&f['m'+s]>.02
        if(!inAir)continue
        if(f.t>=1&&f.t<=1.75)preHeel=Math.max(preHeel,f['h'+s])
        if(f.t>=1.8&&f.t<=3.5&&v<2.2)slowHeel=Math.max(slowHeel,f['h'+s])
        if(f.t>=3.4&&f.t<=4.6)postHeel=Math.max(postHeel,f['h'+s])
        const w=Math.abs(wrap(f['y'+s]-p['y'+s])/dt)
        if(f.t>=1.8&&f.t<=3.6)peakArcW=Math.max(peakArcW,w)
        if(f.t>=2.4&&f.t<=3.6)peakExitW=Math.max(peakExitW,w)
      }
    }
    assert.ok(slowHeel>0&&slowHeel<=maxHeelSlow&&slowHeel<.68*preHeel,
      `${id}: slow heel ${(slowHeel*100).toFixed(1)} cm vs pre ${(preHeel*100).toFixed(1)} cm`)
    assert.ok(postHeel>=minHeelAfter,`${id}: heel did not recover (${(postHeel*100).toFixed(1)} cm)`)
    assert.ok(peakArcW<3.4&&peakExitW<3.4,
      `${id}: free-foot yaw peak ${peakArcW.toFixed(2)} / exit ${peakExitW.toFixed(2)} rad/s`)

    // Eyes and chest lead the feet by 80 to 200 ms at turn onset (both raw and
    // with the straight-run stride oscillation subtracted).
    const i0=frames.findIndex(f=>f.t>=1.8)
    const dir=Math.sign(wrap(frames[frames.findIndex(f=>f.t>=2.8)].rootYaw-frames[i0].rootYaw))||1
    const unwrap=key=>{
      const out=new Float64Array(frames.length);let acc=0
      for(let i=i0+1;i<frames.length;i++){acc+=wrap(frames[i][key]-frames[i-1][key]);out[i]=acc*dir}
      return out
    }
    const induced=key=>frames.map((f,i)=>i>=i0&&i<straight.length?wrap(f[key]-straight[i][key])*dir:0)
    const cross=(series,deg)=>frames.find((_,i)=>i>=i0&&series[i]>=deg/D)?.t??NaN
    for(const [tag,of] of [['raw',unwrap],['induced',induced]]){
      const head=of('head'),chest=of('chest'),yL=of('yL'),yR=of('yR')
      const foot=yL.map((v,i)=>(v+yR[i])/2)
      const leadHead=(cross(foot,10)-cross(head,10))*1000
      const leadChest=(cross(foot,10)-cross(chest,10))*1000
      assert.ok(leadHead>=80&&leadHead<=200,`${id} (${tag}): head lead ${leadHead.toFixed(0)} ms`)
      assert.ok(leadChest>=80&&leadChest<=200,`${id} (${tag}): chest lead ${leadChest.toFixed(0)} ms`)
    }
  }

  assert.deepEqual(outside(await sweep(/^gradual-turn/,stage)),[],'joints stay within clinical range')
})
