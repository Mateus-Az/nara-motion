// Crouching. The crouched takes carry the spine, shoulders and weight shifts, but
// not low enough. Deepening their stance changes how far a foot can swing and the
// pitch of the rear foot, so both supports are planned again in low-support.js.
import {MathUtils,Quaternion,Vector3} from 'three'
import {limitHead} from './free-arms.js'
import {limb} from './ranges.js'
import {createSupports} from './low-support.js'
import {at,world,turnTo,rotate} from './joints.js'
const {clamp,smoothstep:smooth,smootherstep:ease,lerp}=MathUtils
const X=new Vector3(1,0,0),Y=new Vector3(0,1,0),D=Math.PI/180
// Height of the pelvis (m) moving, still, in the takes and with a weapon; lean of the trunk in degrees.
const heights={move:.537,still:.499,take:.82,armed:.548}
const lean={move:44,still:45,armed:32}

export function createLow(rig,state){
  const B=rig.bones,supports=createSupports(state)
  const position=new Vector3(),velocity=new Vector3()
  const upper=[B.Spine,B.Chest,B.Neck,B.Head].map(b=>({b,q:new Quaternion()}))
  let initial,exit,sideways,handoff
  let k,back,phase,rest,hold,going,dt,on,armed,mix,raise,tuck
  function reset(){
    initial=exit=handoff=null;sideways=0
    velocity.set(0,0,0)
    k=back=phase=rest=hold=mix=raise=tuck=0
    low.down=low.still=0;on=going=armed=false;supports.reset()
  }
  function step(delta,pressed,moving){
    if(!phase&&pressed&&state.speed<.18&&!moving){
      // Capture the real feet, including shooting stance, before advancing.
      const pose=['L','R'].map(s=>{
        const goal=at(B['Foot'+s]),hip=at(B['Thigh'+s])
        const pole=at(B['Shin'+s]).sub(hip).projectOnPlane(goal.clone().sub(hip).normalize())
        return {goal,flat:world(B['Foot'+s]),pole:pole.normalize(),length:goal.distanceTo(hip)}
      })
      initial={y:at(B.Hips).y,feet:pose}
    }
    if(!pressed&&on&&state.speed<.18&&!moving&&phase>.97){
      exit=supports.feet.map(f=>({p:f.goal.clone(),q:f.flat.clone(),lead:f.i===supports.lead}))
    }
    if(!pressed&&on&&!exit&&phase>.97)handoff=supports.feet.map(f=>f.on)
    if(pressed)handoff=null
    if(pressed||moving)exit=null
    if(exit||phase===1)initial=null
    dt=delta;on=pressed;going=moving
    const lateral=Math.abs(state.vx*Math.cos(state.yaw)-state.vz*Math.sin(state.yaw))
    sideways+=(smooth(lateral,.05,.63)-sideways)*(1-Math.exp(-dt/.108))
    // Running the same arc backwards keeps a rapid second keypress continuous.
    // Sit back before dropping, unfold the trunk last on the way up.
    phase=clamp(phase+(on?1:-1)*dt/.52,0,1)
    k=low.down=ease(phase,.055,1);back=ease(phase,0,.68)
    mix=ease(phase,0,.82)
    if(!phase){supports.reset();raise=tuck=0;initial=exit=handoff=null}
    rest+=((going||state.speed>.35?0:1)-rest)*(1-Math.exp(-dt/.16))
    low.still=rest*k
    hold+=((armed?1:0)-hold)*(1-Math.exp(-dt/.16))
  }
  function hands(carrying){
    armed=carrying
    if(!phase||armed)return
    // Swing against the feet. Never flip elbows when the leading leg changes.
    const axis=new Vector3(1,0,0).applyAxisAngle(Y,state.yaw)
    const extra=clamp(42*D-Math.asin(clamp(-new Vector3(0,0,1).applyQuaternion(world(B.Chest)).y,-1,1)),-.38,.7)
    const a=ease(phase,.04,.71)
    for(const s of ['L','R']){
      const U=B['UpperArm'+s],F=B['Forearm'+s],side=s==='L'?1:-1
      const swing=side*supports.swing
      // As the knees move apart, one hand clears the outside of the knee
      // while the opposite elbow folds in front for balance.
      const reach=sideways*(side>0 ? -.22 : 1.13)
      const u=new Vector3((.36+sideways*(.26*side+.06)+.15*supports.turning)*side,-1,-.22-.28*swing+.085*side+.72*reach)
        .normalize().applyAxisAngle(Y,state.yaw).applyAxisAngle(axis,-extra*.7)
      const front=new Vector3(-.16*side,0,1).applyAxisAngle(Y,state.yaw)
      const target=limb(u,front,new Quaternion())
      turnTo(U,world(U).slerp(target,a))
      F.quaternion.slerp(new Quaternion().setFromAxisAngle(X,(33-6*swing+6*side+13*reach)*D),a)
      F.updateMatrixWorld(true)
    }
  }
  function plant(aim,sight,locks,ball,gx,gz){
    if(!phase){
      position.copy(B.Hips.position)
      for(const {b,q} of upper)q.copy(b.quaternion)
      return
    }
    if(!exit)supports.update(dt,locks,ball,armed,gx,gz,initial)
    const r=smooth(rest,0,1),fast=smooth(state.speed,1.15,1.8)
    const y=at(B.Hips).y
    const want=lerp(lerp(heights.move+.025*fast,heights.still,r),heights.armed,hold)+.17*(y-heights.take)
    const p=B.Hips.position
    if(initial&&armed)p.y+=(initial.y-y)*(1-ease(phase,0,.38))
    p.y+=k*(want-y+raise+.022*smooth(state.speed,1.79,2.75))
    const shift=new Vector3(.036*supports.shift*k,0,-(.074+.031*r)*back*(1-.52*hold)-.04*(back-k))
    p.add(shift.applyAxisAngle(Y,-sight))
    // Filter the local offset of the take only. World travel and planted contacts do
    // not lag behind the keys. Reset to the source as the blend leaves it.
    const w=34,e=Math.exp(-w*dt)
    for(const c of ['x','y','z']){
      const d=position[c]-p[c],j=velocity[c]+w*d
      position[c]=p[c]+e*(d+j*dt)
      velocity[c]=e*(velocity[c]-w*j*dt)
    }
    const carry=going&&on?smooth(phase,0,.14):k
    p.lerp(position,carry)
    B.Hips.updateMatrixWorld(true)
    // Smooth lower bound on hip height at 138 degrees. Reserve space for
    // heel roll before the ankle solver, rather than lifting on collision.
    let lift=0
    for(const f of supports.feet){
      const hip=at(B['Thigh'+f.s]),l1=B['Shin'+f.s].position.length(),l2=B['Foot'+f.s].position.length()
      const least2=l1*l1+l2*l2-2*l1*l2*Math.cos(42*D)
      const ankle=locks[f.i].goal.clone().lerp(f.goal,mix)
      const h2=least2-(hip.x-ankle.x)**2-(hip.z-ankle.z)**2
      const up=Math.sqrt(Math.max(0,h2))-(hip.y-ankle.y)
      lift+=.018*Math.log1p(Math.exp((up-lift)/.018))
    }
    p.y+=lift*k;B.Hips.updateMatrixWorld(true)
    const ahead=new Vector3(Math.sin(state.yaw+sight),0,Math.cos(state.yaw+sight))
    const axis=new Vector3().crossVectors(Y,ahead),line=at(B.Neck).sub(at(B.Hips))
    const now=Math.atan2(line.dot(ahead),line.y)
    const goal=lerp(lerp(lean.move,lean.still,r),lean.armed-9*aim,hold)*D
    const more=clamp((goal-now)*1.24,-.45,.85)*ease(phase,0,.76)
    const head=world(B.Head),legs=[B.ThighL,B.ThighR].map(b=>[b,world(b)])
    const hipPart=.34+.32*hold
    rotate(B.Hips,axis,hipPart*more-tuck*k)
    for(const [b,q] of legs)turnTo(b,q)
    rotate(B.Spine,axis,(1-hipPart)*.64*more+.7*tuck*k)
    rotate(B.Chest,axis,(1-hipPart)*.36*more+.3*tuck*k)
    // Divide extension between the two joints. Keep the captured glance.
    const face=new Vector3(0,0,1).applyQuaternion(world(B.Chest))
    const high=Math.asin(clamp(-face.y,-1,1))
    const open=clamp(high-42*D,0,.35)*k*(1-hold)
    rotate(B.Chest,axis,-open)
    rotate(B.Neck,axis,-.52*(more-open))
    const down=Math.asin(clamp(-new Vector3(0,0,1).applyQuaternion(head).y,-1,1))
    head.premultiply(new Quaternion().setFromAxisAngle(axis,(2*D-down)*k*(1-aim)))
    const chest=world(B.Chest)
    turnTo(B.Head,chest.clone().multiply(limitHead(chest.invert().multiply(head))))
    // Retain the glance through brief cuts. Sighting has its own filter.
    for(const {b,q} of upper){
      q.slerp(b.quaternion,1-Math.exp(-dt/.04))
      b.quaternion.slerp(q,ease(phase,.025,.54)*(1-hold))
    }
    B.Spine.updateMatrixWorld(true)
  }
  function foot(l,q,pole){
    if(!phase)return
    const f=supports.feet[l.s==='L'?0:1]
    if(exit){
      // One support at a time, each foot unloaded through the arc. The
      // arriving take owns both contacts before the transition ends.
      const saved=exit[f.i],t=saved.lead?smooth(1-phase,.035,.47):smooth(1-phase,.47,.98)
      const h=t*t*(3-2*t)
      l.goal.lerp(saved.p,1-h)
      l.goal.y+=.046*4*h*(1-h)
      q.slerp(saved.q,1-h)
      f.on=t===0||t===1
      f.goal.copy(l.goal);f.flat.copy(q)
    }else{
      if(initial){
        l.goal.copy(initial.feet[f.i].goal)
        q.copy(initial.feet[f.i].flat)
        pole.copy(initial.feet[f.i].pole)
      }
      // A moving release transfers the swing first. The support stays
      // put until the arriving heel can bear weight.
      let to=initial?ease(phase,0,.4):mix
      if(handoff)to=handoff[f.i]?ease(phase,0,.65):ease(phase,.035,.88)
      l.goal.lerp(f.goal,to);q.slerp(f.flat,to)
    }
    // The thigh's forward axis approaches vertical in a deep fold. Use
    // the support azimuth in the horizontal plane before projecting onto IK.
    const direction=new Vector3(.15*f.side,0,1).normalize().applyAxisAngle(Y,state.yaw)
    pole.normalize().lerp(direction,mix).normalize()
  }
  function check(dt){
    if(!phase)return
    let over=0,fold=0
    const local=world(B.Hips).invert()
    for(const s of ['L','R']){
      const hip=at(B['Thigh'+s]),knee=at(B['Shin'+s]),foot=at(B['Foot'+s])
      const a=knee.clone().sub(hip).normalize(),b=foot.sub(knee).normalize()
      over=Math.max(over,Math.acos(clamp(a.dot(b),-1,1))-136*D)
      a.applyQuaternion(local);fold=Math.max(fold,Math.atan2(a.z,-a.y)-110*D)
    }
    raise=Math.max(0,raise+dt*(over>0?6*over:-.08))
    tuck=Math.max(0,tuck+dt*(fold>0?25*fold:-.3))
  }
  function sourceLength(s,current){
    if(!initial)return current
    return lerp(initial.feet[s==='L'?0:1].length,current,mix)
  }
  const low={sourceLength,step,plant,hands,foot,check,reset,down:0,still:0,
    get blend(){return mix},get planted(){return !!initial},
    contacts:locks=>initial||exit||mix>.5?supports.feet:locks}
  reset()
  return low
}
