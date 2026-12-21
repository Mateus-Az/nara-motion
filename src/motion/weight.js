// Weight of the trunk and the hanging arms. The takes hold the movement of each
// step; what they cannot hold is what a change of command does to a heavy body.
// Each part is a mass on a soft joint: it lags when the body is pushed, passes
// the pose and settles. Only changes of speed feed it, with a ceiling, so a hard
// reversal never throws the pose (after the parent-acceleration cap in "Physics
// Animation", GDC 2017). Feet, hands on a weapon and eyes are solved after this
// and stay where they belong.
import {Quaternion,Vector3} from 'three'
import {lag} from './maths.js'
import {rotate} from './joints.js'
import {createBraking} from './braking.js'

const CEILING=9 // m/s2: the most a push counts
const BOUNCE=.22 // share of the vertical push that is felt

export function createWeight(rig,state){
  const B=rig.bones,world=new Quaternion(),from=new Vector3(),to=new Vector3(),axis=new Vector3(),torque=new Vector3()
  // Bones with their share of the swing, the end of the mass, its length (m), pace (Hz), gain, and most degrees.
  const part=(list,end,length,hz,gain,most)=>({list,end,length,w:2*Math.PI*hz,gain,most:most*(Math.PI/180),d:new Vector3(),v:new Vector3()})
  const trunk=part([['Spine',.5],['Chest',.5]],'Neck',.45,2.1,3.6,7)
  const arms=['L','R'].map(s=>part([['UpperArm'+s,1],['Forearm'+s,.45]],'Hand'+s,.34,1.7,1.9,14))
  // The push on the body: as measured, smoothed, and its slow average.
  const was=new Vector3(),drive=new Vector3(),push=new Vector3(),mean=new Vector3()
  let fresh=true,high=0,rise=0
  // How stiff she holds herself while going somewhere, and how much of the push is her own.
  let firm=0,own=0
  const use={aimed:0,free:1},braking=createBraking(rig,state,was,use)

  function reset(){
    braking.reset();fresh=true;firm=own=use.aimed=0;use.free=1
    was.set(0,0,0);push.set(0,0,0);mean.set(0,0,0)
    for(const p of [trunk,...arms]){p.d.set(0,0,0);p.v.set(0,0,0)}
  }
  function swing(p,dt,gain){
    B[p.list[0][0]].getWorldPosition(from);B[p.end].getWorldPosition(to);axis.copy(to).sub(from).normalize()
    // What the push does to a mass at the end of the part, seen from its joint.
    torque.copy(drive).cross(axis).multiplyScalar(gain*p.gain/p.length)
    const z=.34+.3*firm,w=p.w*(1+.25*firm)
    p.v.addScaledVector(torque,dt).addScaledVector(p.d,-w*w*dt).multiplyScalar(1/(1+2*z*w*dt));p.d.addScaledVector(p.v,dt)
    const size=p.d.length();if(size<1e-6)return
    const angle=p.most*Math.tanh(size/p.most);axis.copy(p.d).divideScalar(size)
    for(const [name,share] of p.list){
      // Elbows share the impulse around their own hinge only.
      if(name.startsWith('Forearm')){
        to.set(1,0,0).applyQuaternion(B[name].parent.getWorldQuaternion(world))
        rotate(B[name],to,angle*share*axis.dot(to))
      }else rotate(B[name],axis,angle*share)
    }
  }
  // `moving`: a direction is being asked for. `aim`: 0 to 1. `armed`: the arms belong to the weapon.
  // `spin`: the yaw rate of the command.
  function step(dt,moving,aim=0,armed=false,spin=0){
    const y=B.Hips.getWorldPosition(from).y
    if(fresh){was.set(state.vx,0,state.vz);high=y;rise=0;fresh=false}
    braking.step(dt,y,spin,moving||armed)
    drive.set(state.vx-was.x,0,state.vz-was.z).divideScalar(dt);was.set(state.vx,0,state.vz)
    const climb=(y-high)/dt;drive.y=BOUNCE*(climb-rise)/dt;rise=climb;high=y
    const size=drive.length();if(size>1e-6)drive.multiplyScalar(CEILING*Math.tanh(size/CEILING)/size)
    push.lerp(drive,lag(dt,.04));mean.lerp(push,lag(dt,.4))
    // A steady curve is already in the lean; only what changes swings the body.
    drive.copy(push).sub(mean)
    firm+=((moving?.6:0)-firm)*lag(dt,.12)
    use.aimed+=(aim-use.aimed)*lag(dt,.1);use.free+=((armed?0:1)-use.free)*lag(dt,.15)
    // Speed she makes herself comes from a trunk that drives; only what stops or turns her throws it.
    own+=((moving&&drive.x*state.vx+drive.z*state.vz>0?1:0)-own)*lag(dt,.06)
    swing(trunk,dt,weight.gain*braking.swing*(1-.5*use.aimed)*(1-.8*own))
    for(const p of arms)swing(p,dt,weight.gain*use.free)
    if(!armed)braking.counter(dt)
  }
  // `gain` scales the swing of the masses; 0 leaves the pose of the take.
  const {brake,plant,steer,place}=braking,weight={gain:1,reset,step,brake,plant,steer,place}
  return weight
}
