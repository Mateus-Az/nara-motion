// Fingers. No take has them, so they follow the arm: loose when it hangs, half
// closed when it pumps, each a little later and further than the last, tightening
// on the forward stroke and opening on the return.
import {Quaternion,Vector3} from 'three'

const D=180/Math.PI,Y=new Vector3(0,1,0),clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const rise=(x,a,b)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*t*(t*(6*t-15)+10)}
// Curl of a hanging hand in degrees, what a pumping arm adds, how late they answer in
// seconds, and how far they close sideways towards the middle finger.
const loose={Thumb:[-9,20,.10,-38],Index:[19,21,.08,-5],Middle:[23,23,.10,-1],Ring:[27,23,.12,3],Little:[30,23,.15,7]}
const knuckle=[.8,1.25,.6]

export function createFingers(rig,s,k){
  const B=rig.bones,upper=B['UpperArm'+s],fore=B['Forearm'+s],hand=B['Hand'+s],world=o=>o.getWorldQuaternion(new Quaternion())
  const digits=Object.entries(loose).flatMap(([name,[slack,pump,late,close]])=>[1,2,3].map(j=>{
    const bone=B[name+'0'+j+s],own=world(bone.parent).invert().multiply(world(hand))
    const hinge=new Vector3(0,0,-k).applyQuaternion(own),side=new Vector3(1,0,0).applyQuaternion(own)
    return {bone,j,slack,pump,late,close,hinge,side,rest:bone.quaternion.clone(),curl:0}
  }))
  const was=[new Quaternion(),new Quaternion()],q=new Quaternion();let pace=0
  // Straightens at the knuckle as the palm flattens against the wall.
  function flatten(bone,weight){
    const up=Y.clone().applyQuaternion(world(bone.parent).invert()),finger=Y.clone().applyQuaternion(bone.quaternion)
    const angle=clamp(.32-Math.asin(clamp(finger.dot(up),-1,1)),0,.67)
    bone.quaternion.premultiply(q.setFromAxisAngle(finger.cross(up).normalize(),weight*angle))
  }
  // forward: how far the upper arm points ahead. share: how much of the hand is ours.
  // Until `awake` the fingers keep the rest pose.
  function drive(dt,forward,share,awake){
    const rate=dt?(was[0].angleTo(upper.quaternion)+was[1].angleTo(fore.quaternion))/dt:0
    was[0].copy(upper.quaternion);was[1].copy(fore.quaternion)
    pace=dt?pace+(rate-pace)*(1-Math.exp(-dt/.3)):0
    const squeeze=rise(pace,.45,1.8)*(.12+.42*rise(pace,1.8,7)+.42*Math.tanh(2.6*(forward+.15)))
    // The fingers spread as the palm takes weight.
    const open=rig.plant?.side===s?rig.plant.weight:0
    for(const d of digits){
      const {bone,j}=d,goal=d.slack+d.pump*squeeze
      d.curl=dt?d.curl+(goal-d.curl)*(1-Math.exp(-dt/d.late)):goal
      if(!awake)continue
      bone.quaternion.premultiply(q.setFromAxisAngle(d.hinge,share*(1-open)*d.curl*knuckle[j-1]/D))
      if(j>1)continue
      bone.quaternion.premultiply(q.setFromAxisAngle(d.side,share*(1-open)*d.close/D))
      if(open)flatten(bone,open)
    }
  }
  return {drive,relax(){for(const {bone,rest} of digits)bone.quaternion.copy(rest)}}
}
