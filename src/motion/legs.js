// The legs, solved from the pelvis to the ankle goals: how the boot rolls, where
// the knee points and how far it folds.
import {Matrix4,Quaternion,Vector3} from 'three'
import {reach} from './format.js'
import {clamp,lag} from './maths.js'
import {update} from './joints.js'

const FOLD=140*Math.PI/180 // rad: the deepest knee
const ANKLE_SIDE=.38,ANKLE_UP=.47 // rad: how far an ankle folds before the sole tips over the ball

export function createLegs({rig,state,command,weight,crouch}){
  const B=rig.bones,thigh=B.ShinL.position.length(),shin=B.FootL.position.length(),whole=thigh+shin
  // A crossfade can bring the heel closer than the deepest knee allows.
  const folded=Math.sqrt(thigh*thigh+shin*shin+2*thigh*shin*Math.cos(FOLD))
  // A leg may be as long as the capture had it, and never quite straight.
  const longest=own=>Math.max(whole*.975,Math.min(own,whole*.996))
  const up=new Vector3(0,1,0),across=new Vector3(1,0,0)
  const hip=new Vector3(),knee=new Vector3(),ankle=new Vector3(),line=new Vector3(),pole=new Vector3(),lower=new Vector3()
  const hinge=new Vector3(),x=new Vector3(),y=new Vector3(),z=new Vector3(),ball=new Vector3(),at=new Vector3()
  const a=new Quaternion(),qT=new Quaternion(),qS=new Quaternion(),parent=new Quaternion(),boot=new Quaternion(),m=new Matrix4()
  // One hinge for both bones. A well bent shin passes the pole itself.
  function basis(dir,axis,out){
    y.copy(dir).normalize();x.copy(axis);z.crossVectors(x,y)
    return out.setFromRotationMatrix(m.makeBasis(x,y,z))
  }

  // Rolls the boot on the floor and leaves its orientation in `boot`.
  function roll(l,dt,pivot,tip,T,F){
    // In a lean the foot rolls onto its edge, part of the way on the floor and all of it in the air.
    l.bank+=((l.on?.45:1)*tip-l.bank)*lag(dt,.05)
    ball.copy(pivot).applyQuaternion(l.flat).add(l.goal)
    l.flat.premultiply(a.setFromAxisAngle(z.set(Math.sin(state.yaw),0,Math.cos(state.yaw)),l.bank))
      .premultiply(a.setFromAxisAngle(up,l.twist))
    l.goal.copy(pivot).applyQuaternion(l.flat).negate().add(ball);boot.copy(l.flat)
    // Out of reach, the heel comes up over the planted ball. The foot never hangs in the air.
    hip.setFromMatrixPosition(T.matrixWorld);ankle.setFromMatrixPosition(F.matrixWorld)
    const far=longest(ankle.distanceTo(hip))
    ball.copy(pivot).applyQuaternion(boot).add(l.goal);x.set(1,0,0).applyQuaternion(boot)
    const raised=angle=>at.copy(pivot).applyQuaternion(a.setFromAxisAngle(x,angle).multiply(l.flat)).negate().add(ball)
    let heel=0
    if(l.on&&l.goal.distanceTo(hip)>far){
      let lo=0;heel=.6
      for(let n=0;n<14;n++){const angle=(lo+heel)/2;if(raised(angle).distanceTo(hip)>far)lo=angle;else heel=angle}
    }
    // The take may already be rolling onto the toes.
    heel*=clamp((.22-l.goal.y)/.065,0,1)
    l.heel+=(heel-l.heel)*lag(dt,heel>l.heel?.04:.1)
    if(l.heel>1e-5){l.goal.copy(raised(l.heel));boot.copy(a)}
  }

  // Where the knee points: as captured, or straight ahead of a leg too straight to tell.
  function aimKnee(l,T,S){
    knee.setFromMatrixPosition(S.matrixWorld)
    line.copy(ankle).sub(hip).normalize();pole.copy(knee).sub(hip);pole.addScaledVector(line,-pole.dot(line))
    a.setFromRotationMatrix(T.matrixWorld);at.set(0,0,1).applyQuaternion(a)
    const bent=clamp((pole.dot(at)-.02)/.05,0,1)
    pole.normalize().multiplyScalar(bent).addScaledVector(at,1-bent)
    // Guide the knee before the ankle limits and the solve.
    weight.steer(l,pole,y.copy(l.goal).sub(hip).normalize())
    crouch.foot(l,boot,pole)
  }

  // Solves one leg. pivot: the point of the boot that stays put. tip: the lean of the body.
  // loosen: 0 to 1, how far an event may bend a leg the capture had straight.
  function solve(l,dt,{pivot,sole,tip,loosen}){
    const T=B['Thigh'+l.s],S=B['Shin'+l.s],F=B['Foot'+l.s]
    roll(l,dt,pivot,tip,T,F)
    weight.place(l,boot,sole) // after the boot has rolled and before the limits of the ankle
    l.goal.y+=l.arc??0 // the arc of a closing step, once the brake has set the sole down
    aimKnee(l,T,S)
    // At entry the leg was carrying the shooting stance, not the idle take.
    const own=crouch.sourceLength(l.s,ankle.distanceTo(hip))
    parent.setFromRotationMatrix(T.parent.matrixWorld).invert()
    for(let pass=0;pass<2;pass++){
      // Leave some flexion for the sideways load in a fast bend. Ease into
      // extension before the knee snaps straight.
      line.copy(l.goal).sub(hip)
      const spare=.020*clamp((state.speed*Math.abs(command.turning)-1)/2.5,0,1)
      const span=reach(line.length(),whole,own*(1-.07*loosen)-spare)
      // What a planted foot still lacks with the body as it ended up; the pelvis comes down by it next frame.
      if(pass===0)l.short=l.on&&state.speed<.2&&!command.low?Math.max(0,line.length()-span):0
      line.normalize()
      const d=span+.018*Math.log1p(Math.exp((folded-span)/.018))
      pole.addScaledVector(line,-pole.dot(line)).normalize()
      const g=clamp((thigh*thigh+d*d-shin*shin)/(2*thigh*d),-1,1)
      knee.copy(line).multiplyScalar(thigh*g).addScaledVector(pole,thigh*Math.sqrt(1-g*g))
      lower.copy(line).multiplyScalar(d).sub(knee)
      hinge.crossVectors(line,pole).normalize()
      basis(knee,hinge,qT);basis(lower,hinge,qS)
      T.quaternion.copy(parent).multiply(qT)
      S.quaternion.copy(qT).invert().multiply(qS)
      F.quaternion.copy(qS).invert().multiply(boot)
      // An ankle folds only so far, sideways and up: past that the sole tips over the ball, and
      // the leg is solved again. Eased, or a hard onset would jerk the knee as she unloads.
      const side=Math.asin(clamp(z.set(1,0,0).applyQuaternion(boot).dot(lower.normalize()),-1,1))
      const over=side-clamp(side,-ANKLE_SIDE,ANKLE_SIDE)
      const pitch=Math.asin(clamp(-z.set(0,0,1).applyQuaternion(boot).dot(lower),-1,1))
      const high=.08*Math.log1p(Math.exp((pitch-ANKLE_UP)/.08))
      if(pass||Math.abs(over)+high<.0001)break
      ball.copy(pivot).applyQuaternion(boot).add(l.goal)
      boot.multiply(a.setFromAxisAngle(z.set(0,0,1),over)).multiply(a.setFromAxisAngle(z.set(1,0,0),high))
      l.goal.copy(pivot).applyQuaternion(boot).negate().add(ball)
    }
    update(T)
    // Toes stay flat on the floor while the heel comes up, then follow. Their bend
    // is measured from the bottom of the boot.
    const toe=B['Toe'+l.s];if(!toe)return
    at.set(0,0,1).applyQuaternion(boot);const pitch=Math.asin(clamp(-at.y,-1,1))
    ankle.setFromMatrixPosition(F.matrixWorld);at.copy(sole[2]).applyQuaternion(boot).add(ankle)
    const bend=clamp(pitch-Math.max(0,at.y)/.08,0,.8)
    l.bend+=(bend-l.bend)*lag(dt,.025);toe.quaternion.setFromAxisAngle(across,-l.bend)
  }
  return {solve,longest}
}
