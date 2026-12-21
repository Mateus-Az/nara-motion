// Running with the pistol she carries it in one hand and the other swings as it
// would empty. It comes back to the gun as she aims, reloads, or slows to a walk.
import {at,clamp,facing,glide,q,smooth,v} from './math.js'

export function createOneHand({B,actor,mass,sequence,stride}){
  const {state}=sequence,u=v(),r=q()
  let share=0,alone=false,waited=0,was=0
  // The hand leaves and comes back over 0.3 s, whatever the speed does. It lets go
  // on the speed itself, so within the first strides, while the left foot goes
  // back: that thigh is on its way down and the arm swings forward clear of it.
  // Leaving with the thigh coming up puts the thumb in it.
  function step(dt){
    const busy=sequence.reload||sequence.pending||sequence.wantAim
    const ask=state.kind==='pistol'&&state.phase!=='away'&&!busy?glide(stride.speed,1.8,2.5)*(1-smooth(state.aim,0,1)):0
    const ahead=at(B.FootL).sub(at(B.FootR)).applyQuaternion(facing(actor).invert()).z,back=ahead<=was
    const leave=ask>.6&&!alone,join=ask<.4&&alone
    waited=leave||join?waited+dt:0
    if(leave&&(back||waited>.35))alone=true
    // It waits, unless she needs it, for the arm to be swinging forward: from
    // behind her the elbow would bend sideways.
    if(join&&(busy||state.phase!=='ready'||back&&ahead<=0||waited>.5))alone=false
    was=ahead;share+=clamp((alone?1:0)-share,-dt/.3,dt/.3);state.solo=share*share*(3-2*share)
    // A reload asked for on the run starts once the other hand is back on the gun.
    if(sequence.pending&&state.solo<.15&&!sequence.reload)sequence.startReload()
  }
  // The gun hand swings too, opposite the free one and less: forward it rises and
  // the muzzle comes up. `swing` is the left hand ahead of the right.
  function carry(P,Q,chest){
    const k=sequence.weapon().alone,by=state.solo
    if(!k||by<.001)return
    const ahead=-mass.state.swing
    P.add(u.copy(k.swing).multiplyScalar(ahead).add(k.hold).multiplyScalar(by).applyQuaternion(chest))
    Q.premultiply(r.setFromAxisAngle(u.set(1,0,0).applyQuaternion(chest),-k.tip*ahead*by))
  }
  return {step,carry,reset(){share=waited=was=0;alone=false}}
}
