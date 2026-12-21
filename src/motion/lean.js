// Leaning into a curve. The whole body tips about the floor towards the inside,
// as much as the bend asks and the take does not already hold.
// In a free running curve the lean comes from one source, the sideways pull of
// the path really travelled, and ankles, hips, spine and head all read it.
import {Quaternion,Vector3} from 'three'
import {rigHeight} from './format.js'
import {clamp,lag,settle,wrap} from './maths.js'
import {update,worldInto} from './joints.js'

const HELD=.2 // share of the pull she leans into while she keeps facing one way
const G=9.81,MOST=.42 // rad
const HALF=.15,GIVE=.3 // s: smoothing of the velocity; how much of the lean the waist gives back in a curve

export function createLean({library,rig,state,sim,command,choice}){
  const {Hips,Spine,Chest,Neck,Head}=rig.bones
  const parent=new Quaternion(),turn=new Quaternion(),ahead=new Vector3(),axis=new Vector3(),hips=new Vector3(),line=new Vector3()
  // free: set by the matcher while nothing but the takes moves her. share: how much the curve owns the lean.
  const lean={tip:0,free:false,faced:false,share:0,heading:0},tip={x:0,v:0},vx={x:0,v:0},vz={x:0,v:0},back={x:0,v:0};let trunk=0,release=1,course=null,owned=0,hold=0
  // Turns a bone about the direction she faces.
  function roll(bone,angle){
    worldInto(bone.parent,parent);axis.copy(ahead).applyQuaternion(parent.invert())
    bone.quaternion.premultiply(turn.setFromAxisAngle(axis,angle));update(bone)
  }
  function wanted(i,arc){
    const {turning,going}=command
    if(arc)return arc.lean
    if(choice.follow)return clamp(-Math.atan((turning-library.usually[i*3+2])*state.speed/G)*.7,-MOST,MOST)
    const v=Math.hypot(sim.vx,sim.vz),pull=(sim.ax*sim.vz-sim.az*sim.vx)/Math.max(.5,v)+(going?0:v*command.curl(sim.vx,sim.vz,1))
    // Facing one way while she goes another there is no curve to lean into: tipping over would only push the pelvis back.
    return clamp(-Math.atan(pull/G)*(lean.faced?HELD:.7)+library.roll[i],-MOST,MOST)*Math.min(1,state.speed)
  }
  // The sideways pull of the path played: speed times the rate at which its heading turns.
  // The velocity is smoothed over a step first, or the sway of each stride would rock her.
  // After the release the take's own lean is still cancelled, so she ends upright.
  function felt(dt,i,release){
    if(course===null)Object.assign(vx,{x:state.vx,v:0}),Object.assign(vz,{x:state.vz,v:0})
    settle(vx,state.vx,HALF,dt);settle(vz,state.vz,HALF,dt)
    const speed=Math.hypot(vx.x,vz.x),heading=Math.atan2(vx.x,vz.x)
    const rate=course===null?0:wrap(heading-course)/dt;course=lean.heading=heading
    return clamp(-Math.atan(clamp(speed,0,1)*speed*rate/G)*.7*release+library.roll[i],-MOST,MOST)
  }
  // The curve takes the lean over while the command bends, and gives it back once she stands upright.
  function own(dt){
    hold=lean.free&&Math.abs(command.turning)>.35?.3:Math.max(0,hold-dt)
    if(hold>0)owned=Math.min(1,owned+dt/.2)
    else if(!release&&Math.abs(tip.x)<.03)owned=Math.max(0,owned-dt/.3)
    lean.share=owned*owned*(3-2*owned)
  }
  // `upright`: how much of the correction of the trunk to use, less while an event leans by itself.
  function step(dt,i,arc,sight,upright){
    // Once the command stops bending, the lean of the curve goes in about half a second.
    release=command.going?1:Math.max(0,release-dt/.4)
    const real=felt(dt,i,release)
    own(dt)
    const s=arc?0:lean.share,goal=s?wanted(i,arc)*(1-s)+real*s:wanted(i,arc)
    settle(tip,goal,.12,dt);lean.tip=tip.x
    turn.setFromAxisAngle(axis.set(-Math.sin(sight),0,Math.cos(sight)),tip.x)
    Hips.position.y+=rigHeight;Hips.position.applyQuaternion(turn);Hips.position.y-=rigHeight
    Hips.quaternion.premultiply(turn);update(Hips)
    // She leans from the ankles and gives some of it back at the waist, and the eyes stay level.
    settle(back,library.roll[i]-tip.x,.1,dt)
    ahead.set(Math.sin(state.yaw),0,Math.cos(state.yaw))
    // In a curve the waist gives back a fixed part of the same lean; the head levels itself.
    if(s){
      for(const bone of [Spine,Chest])roll(bone,back.x*((.35/2)*(1-s)+GIVE*s))
      for(const bone of [Neck,Head])roll(bone,back.x*(.35/2)*(1-s))
    }else for(const bone of [Spine,Chest,Neck,Head])roll(bone,back.x*(.35/2))
    // The trunk of a person in a steady curve stays near the vertical; the legs do the leaning.
    Hips.getWorldPosition(hips);Neck.getWorldPosition(line);line.sub(hips)
    trunk+=(Math.atan2(line.z*ahead.x-line.x*ahead.z,line.y)-trunk)*lag(dt,.06)
    const most=clamp(3+1.2*state.speed,4,11)/57.3,more=trunk-clamp(trunk,-most,most)
    if(Math.abs(more)>1e-4&&!command.rebound)for(const bone of [Spine,Chest])roll(bone,-1.2*more*.6*upright)
  }
  const reset=()=>{course=null;release=1;owned=hold=lean.share=0}
  return Object.assign(lean,{step,reset})
}
