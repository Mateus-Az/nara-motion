// Leaning into a curve. The whole body tips about the floor towards the inside,
// as much as the bend asks and the take does not already hold.
import {Quaternion,Vector3} from 'three'
import {rigHeight} from './format.js'
import {clamp,lag,settle} from './maths.js'

const G=9.81,MOST=.42 // rad

export function createLean({library,rig,state,sim,command,choice}){
  const {Hips,Spine,Chest,Neck,Head}=rig.bones
  const parent=new Quaternion(),turn=new Quaternion(),ahead=new Vector3(),axis=new Vector3(),hips=new Vector3(),line=new Vector3()
  const lean={tip:0},tip={x:0,v:0},back={x:0,v:0};let trunk=0
  // Turns a bone about the direction she faces.
  function roll(bone,angle){
    bone.parent.getWorldQuaternion(parent);axis.copy(ahead).applyQuaternion(parent.invert())
    bone.quaternion.premultiply(turn.setFromAxisAngle(axis,angle));bone.updateMatrixWorld(true)
  }
  function wanted(i,arc){
    const {turning,going}=command
    if(arc)return arc.lean
    if(choice.follow)return clamp(-Math.atan((turning-library.usually[i*3+2])*state.speed/G)*.7,-MOST,MOST)
    const v=Math.hypot(sim.vx,sim.vz),pull=(sim.ax*sim.vz-sim.az*sim.vx)/Math.max(.5,v)+(going?0:v*command.curl(sim.vx,sim.vz,1))
    return clamp(-Math.atan(pull/G)*.7+library.roll[i],-MOST,MOST)*Math.min(1,state.speed)
  }
  // `upright`: how much of the correction of the trunk to use, less while an event leans by itself.
  function step(dt,i,arc,sight,upright){
    settle(tip,wanted(i,arc),.12,dt);lean.tip=tip.x
    turn.setFromAxisAngle(axis.set(-Math.sin(sight),0,Math.cos(sight)),tip.x)
    Hips.position.y+=rigHeight;Hips.position.applyQuaternion(turn);Hips.position.y-=rigHeight
    Hips.quaternion.premultiply(turn);Hips.updateMatrixWorld(true)
    // She leans from the ankles and gives some of it back at the waist, and the eyes stay level.
    settle(back,library.roll[i]-tip.x,.1,dt)
    ahead.set(Math.sin(state.yaw),0,Math.cos(state.yaw))
    for(const bone of [Spine,Chest,Neck,Head])roll(bone,back.x*(.35/2))
    // The trunk of a person in a steady curve stays near the vertical; the legs do the leaning.
    Hips.getWorldPosition(hips);Neck.getWorldPosition(line);line.sub(hips)
    trunk+=(Math.atan2(line.z*ahead.x-line.x*ahead.z,line.y)-trunk)*lag(dt,.06)
    const most=clamp(3+1.2*state.speed,4,11)/57.3,more=trunk-clamp(trunk,-most,most)
    if(Math.abs(more)>1e-4&&!command.rebound)for(const bone of [Spine,Chest])roll(bone,-1.2*more*.6*upright)
  }
  return Object.assign(lean,{step})
}
