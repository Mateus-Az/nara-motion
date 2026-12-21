// Each foot against the floor: when it locks, how it lets go, and where the ankle
// has to be. A locked ball of the foot stays put in the world while the take moves
// on over it; a foot in the air drops what is left of the lock and clears the floor.
import {Matrix4,Quaternion,Vector3} from 'three'
import {body,width,featureCount} from './format.js'
import {clamp,wrap,lag,fade,settle} from './maths.js'

const PLANT=[.08,.11] // m: how low the sole must be to lock, and to stay locked
const TEAR=.22 // m: a lock further than this from the pose lets go
const TWIST=.5 // rad: how far a planted foot may be turned from its shin

// One per foot. at: the ball on the floor, yaw: its heading there. shift, twist: what the lock
// adds to the pose. goal, flat: ankle position and orientation asked of the leg.
export const createLocks=()=>['L','R'].map(s=>({
  s,on:false,at:new Vector3(),yaw:0,shift:new Vector3(),rate:new Vector3(),twist:0,
  last:new Vector3(),ankle:new Vector3(),goal:new Vector3(),flat:new Quaternion(),
  step:false,lift:0,sink:0,rise:{x:0,v:0},long:0,
  bend:0,heel:0,bank:0, // toe bend, heel roll and roll onto the edge, set in legs.js
}))

// Heel, ball and toe of the boot under the ankle, from the actual mesh, and
// the tip of the outsole in the frame of the toe bone.
export function measureSole(model,rig){
  let sole=[];const tip=new Vector3()
  model.traverse(o=>{
    if(!o.isSkinnedMesh)return
    const p=o.geometry.attributes.position,foot=rig.skeleton.bones.indexOf(rig.bones.FootL)
    const at=new Vector3().setFromMatrixPosition(new Matrix4().copy(rig.skeleton.boneInverses[foot]).invert())
    let lo=Infinity,hi=-Infinity,y=Infinity
    for(let i=0;i<p.count;i++){
      if(p.getX(i)<=0||p.getY(i)>at.y-.06)continue
      y=Math.min(y,p.getY(i))
      if(p.getY(i)<at.y-.095){lo=Math.min(lo,p.getZ(i));hi=Math.max(hi,p.getZ(i))}
    }
    if(!Number.isFinite(lo))return
    sole=[lo+.02,(lo+hi)/2,lo+.7*(hi-lo)].map(z=>new Vector3(0,y-at.y,z-at.z))
    if(rig.bones.ToeL)tip.set(0,y-at.y,hi-.015-at.z).sub(rig.bones.ToeL.position)
  })
  if(!sole.length)throw Error('No boot sole found in the mesh')
  return {sole,tip}
}

export function createFeet({library,rig,state,command,locks,transfer,legs,sole,tip}){
  const {data,feature,rest,level}=library
  const foot=new Vector3(),ball=new Vector3(),probe=new Vector3(),turn=new Quaternion()
  // drop: how far the pelvis is lowered so both feet reach. hung: how far both soles are off the floor.
  const drop={x:0,v:0};let hung=0,waited=0

  // A foot left behind once she stands is brought in, one at a time, the further one first.
  // Crouched, a foot also steps round when the body has turned away from it.
  function mayStep(l,points,closed,stance,dt){
    const {low}=command,off=l.shift.length()
    if(!(closed||low)||state.speed>=.2||stance||!l.on)return false
    if(!low&&!locks.every(o=>o.shift.length()<=off))return false
    if(!(off>(low?.03:.045)||low&&Math.abs(wrap(l.yaw-points))>.2))return false
    if(!locks.every(o=>o.on||low&&o.step&&o.shift.length()<.03))return false
    return (waited+=dt)>(low?.02:.06)
  }
  function startStep(l){
    l.on=false;l.step=true;l.span=l.shift.length();l.u=0
    ;(l.from??=new Vector3()).copy(l.shift);l.rate.set(0,0,0);waited=0
  }

  // Locks and frees one foot. `on`: the take has it planted and it has come to rest.
  // `points`: its heading in the pose. vx, vz: its speed there.
  function lock(l,dt,{on,points,closed,stance,slide,vx,vz}){
    const {low}=command
    // Once torn loose it waits for the next step, or it would stutter.
    if(!on||l.torn&&l.shift.length()<.04)l.torn=false
    if(mayStep(l,points,closed,stance,dt))startStep(l)
    if(l.step){
      const done=low||l.u===undefined?l.shift.length()<.012:l.u>=1
      if(done||!((closed||low)&&state.speed<.2))l.step=false
    }else if(on&&!l.on&&!l.torn){l.on=true;l.at.copy(ball).add(l.shift);l.yaw=points+l.twist}
    else if(l.on){
      const far=!stance&&(Math.hypot(l.at.x-ball.x,l.at.z-ball.z)>TEAR||l.long>.045&&foot.y>.16)
      // It leaves with the speed it had against the pose; a sideways push-off keeps more of it.
      if(!on||far){l.torn=on;l.on=false;l.rate.set(-vx,0,-vz).clampLength(0,slide?2.5:1)}
    }
    // The heading stays too: the hip turns over it, up to what a hip can. Crouched it pivots on its ball.
    if(l.on&&low)l.yaw+=wrap(points-l.yaw)*lag(dt,.2)
    if(l.on)l.twist=TWIST*Math.tanh(wrap(l.yaw-points)/TWIST);else l.twist*=Math.exp(-dt/.08)
    if(l.on)l.shift.set(l.at.x-ball.x,0,l.at.z-ball.z)
    // A closing step takes a set time, 0.3-0.5 s by its length, eased at both ends.
    else if(l.step&&!low){
      l.u=Math.min(1,l.u+dt/clamp(.3+1.2*l.span,.3,.5))
      const e=l.u*l.u*(3-2*l.u);l.shift.copy(l.from).multiplyScalar(1-e);l.rate.set(0,0,0)
    }
    else fade(l.shift,l.rate,l.step?low?.14:.25:.1,dt)
  }

  // Height of one ankle. `under`: the lowest point of the boot in the pose; `low`: the same from the ankle.
  function raise(l,n,i,dt,{under,low,vx,vz}){
    const crouched=command.low,own=i*featureCount+6+n*3,c=Math.cos(state.yaw),s=Math.sin(state.yaw)
    // A travelling foot clears the floor instead of skimming it. What the
    // correction adds to the captured step needs the most clearance.
    const gx=vx+l.rate.x,gz=vz+l.rate.z,over=Math.hypot(gx,gz)
    const drag=Math.hypot(gx-feature[own]*c-feature[own+2]*s,gz-feature[own+2]*c+feature[own]*s)
    const clear=l.on?0
      :l.torn?clamp(.02+.3*l.shift.length(),0,.07)
      :l.step?crouched?.035*clamp(l.shift.length()/.08-.2,0,1):0
      :.015*clamp(Math.max((over-.7)/1.5,(Math.min(drag,over)-.2)/.5),0,1)
    l.lift+=(clear-l.lift)*lag(dt,l.step?.08:l.torn?.02:.03)
    l.goal.copy(l.ankle).add(l.shift)
    // A closing step rises and comes down over its whole length, 5-8 cm half way, less for a short
    // one. Added on top of the placed foot, in matcher.js; cut short, it comes down over 60 ms.
    const closing=l.step&&!crouched&&!command.x&&!command.z
    l.arc=closing?.065*clamp(l.span/.12,.3,1)*Math.sin(Math.PI*l.u)**2:(l.arc??0)*Math.exp(-dt/.06)
    // A low push-off lowers the feet with the pelvis, or the flight would not be any shorter.
    if(command.rebound&&!l.on)l.goal.y-=Math.min(drop.x,hung)*clamp(command.rebound/.2,0,1)
    // No part of the outsole below the floor, and onto the floor over a few frames, not in one.
    l.goal.y+=Math.max(0,l.lift-(l.goal.y+low))
    l.sink+=((l.on?1:0)-l.sink)*lag(dt,.035)
    l.goal.y-=.12*(1-Math.exp(-Math.max(0,l.goal.y+low-l.lift)/.12))*l.sink
    // Heel, ball and toes take turns as the lowest point: the correction follows them without
    // a corner, slowly through toe-off and quickly close to the floor.
    settle(l.rise,l.goal.y-l.ankle.y,.02+.045*clamp((under+.011)/.02,0,1),dt)
    l.goal.y=l.ankle.y+l.rise.x
  }

  // Places both ankles and lowers the pelvis to them.
  // pivot: the point of the boot that stays put. stride: steps shortened to this. support: the
  // turn's own say in where a foot lands. stance: the weapon layer steps the feet instead.
  // event, slide: an event plays; it pushes off sideways.
  function place(dt,i,{pivot,stride,support,stance,event,slide}){
    let need=-1,hover=1
    for(const [n,l] of locks.entries()){
      const bone=rig.bones['Foot'+l.s],toe=rig.bones['Toe'+l.s],bears=!!data[i*width+body+6+n]
      // The ball of the foot is what stays put. The heel is free to roll up.
      bone.getWorldPosition(foot);bone.getWorldQuaternion(turn)
      transfer.foot(foot,n?-1:1)
      support?.stride(foot,n?-1:1,turn)
      // Shorten along the travel before measuring the foot for the lock.
      if(stride<1&&state.speed>.1){
        const d=(1-stride)*((foot.x-state.x)*state.vx+(foot.z-state.z)*state.vz)/(state.speed*state.speed)
        foot.x-=state.vx*d;foot.z-=state.vz*d
      }
      ball.copy(pivot).applyQuaternion(turn).add(foot);l.ankle.copy(foot);l.flat.copy(turn)
      probe.set(0,0,1).applyQuaternion(turn);const points=Math.atan2(probe.x,probe.z)
      let lowest=Infinity;for(const s of sole){probe.copy(s).applyQuaternion(turn);lowest=Math.min(lowest,probe.y)}
      // Rolling off, the toes still bear: the ball is not to be pulled back down.
      const under=toe?Math.min(foot.y+lowest,toe.localToWorld(probe.copy(tip)).y):foot.y+lowest,low=under-foot.y
      hover=Math.min(hover,under)
      // Speed of the captured foot over the floor, before any correction.
      const vx=l.fresh?0:(ball.x-l.last.x)/dt,vz=l.fresh?0:(ball.z-l.last.z)/dt
      l.last.copy(ball);l.fresh=false
      // The take may have it planted while the blend still holds it in the air, or moving.
      const on=bears&&under<(l.on?PLANT[1]:PLANT[0])&&Math.hypot(vx,vz)<3
      l.down=bears&&under<PLANT[0]
      const closed=rest[i]||level[i]&&!command.x&&!command.z // only once she has been told to stand
      lock(l,dt,{on,points,closed,stance,slide,vx,vz})
      raise(l,n,i,dt,{under,low,vx,vz})
      rig.bones['Thigh'+l.s].getWorldPosition(probe)
      const leg=legs.longest(probe.distanceTo(l.ankle)),flat=Math.hypot(l.goal.x-probe.x,l.goal.z-probe.z)
      // Heel up and the leg longer than the performer's: she has pushed off, the toes let go.
      l.long=probe.distanceTo(l.goal)-probe.distanceTo(l.ankle)
      if(on)need=Math.max(need,probe.y-l.goal.y-Math.sqrt(Math.max(0,leg*leg-flat*flat)))
      if(on&&l.short)need=Math.max(need,drop.x+l.short) // standing, lower her until that foot is down
    }
    // Lowering the body is for standing and slow steps. In a run the heel leaves the floor instead,
    // as it does on a person. Slower than a jog nobody leaves the floor, out of a reversal she
    // pushes off low, and a jump keeps its flight.
    hung=Math.max(0,hover-.006)
    const float=event?0:clamp(hover-.006,0,.05)*clamp(((command.rebound?3.2:2.4)-state.speed)/.4,0,1)
    const most=.04+.05*clamp((2.4-state.speed)/1.2,0,1)
    settle(drop,float>Math.max(need,0)?float:need<0?0:Math.min(most,need),.12,dt)
    rig.bones.Hips.position.y-=drop.x
  }
  function reset(){
    for(const l of locks){
      l.on=l.torn=false;l.fresh=true
      l.lift=l.sink=l.heel=l.bank=l.twist=l.yaw=0;l.shift.set(0,0,0);l.rate.set(0,0,0)
    }
    drop.x=drop.v=hung=0
  }
  return {place,reset}
}
