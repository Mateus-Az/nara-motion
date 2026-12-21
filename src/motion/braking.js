// Changing speed on the feet: the first step of a start, the last steps of a stop,
// and the planted reversal. The takes hold these too briefly for a heavy body, so
// the contacts are planned here in the world and the trunk is braced against them.
import {Quaternion,Vector3,MathUtils} from 'three'
import {lag} from './maths.js'
import {rotate} from './joints.js'
const {smoothstep:riseTo,smootherstep:ease,clamp}=MathUtils,R=Math.PI/180

// Constant deceleration of a stop (m/s2), from the speed she had when it was asked.
export const deceleration=speed=>clamp(speed+.4,4.25,5)
const SHAPED=1.25 // s: how long a stop or a reversal shapes the body

// Rounded limits keep the knees moving through the bottom of a step.
const positive=(x,k)=>k*Math.log1p(Math.exp(x/k))
const bound=(x,k,limit)=>positive(x,k)-positive(x-limit,k)

// `was`: the velocity of the last frame. `use`: how far the weapon is up (`aimed`) and the arms are free (`free`).
export function createBraking(rig,state,was,use){
  const B=rig.bones,up=new Vector3(0,1,0)
  const axis=new Vector3(),from=new Vector3(),to=new Vector3(),other=new Vector3(),left=new Quaternion(),right=new Quaternion()
  const world=new Quaternion(),parent=new Quaternion(),turn=new Quaternion()
  // A start: seconds since it, the side that bears first (1 left), how hard, and which way.
  let launch=2,supportSide=0,thrust=0
  const heading=new Vector3()
  // A stop or a reversal (`pivot`): seconds since it, the speed it began at, the same from 0 to 1,
  // and how long the ramp to zero lasts. The planted leg pushes the body against its incoming
  // momentum along `force`, kept in the world: in mid-pivot the hips face across the path.
  let time=2,pivot=false,entry=0,energy=0,duration=0,outside='L'
  const force=new Vector3()
  // What it asks of the pelvis: how far down, and how far along the force.
  let depth=0,shift=0
  // The reversal in the world: where the swinging foot was and how it moved, the mark of the
  // outside foot, and that of the inside one, with their headings.
  const takeoff=new Vector3(),takeoffTurn=new Quaternion(),incoming=new Vector3(),previous={L:new Vector3(),R:new Vector3()}
  const anchor=new Vector3(),outsideTurn=new Quaternion(),supportFoot=new Vector3(),insideTurn=new Quaternion()
  const approach=new Vector3(),approachTurn=new Quaternion(),driveFoot=new Vector3(),driveTurn=new Quaternion()
  // The last step of a hard stop, and how far apart the feet are along the way, for the arms.
  let recovery=null,stride=0
  // Supports taken since a stop began, as a lagged count to 2, and when each foot last touched down.
  let bite=0,supports=0
  const touched={L:-1,R:-1},planted={L:false,R:false}
  // The toe of the outside foot of a reversal, so the knee can follow it.
  const outerToe=new Vector3()
  // From a jog to a run: 0 to 1.
  const running=()=>ease(energy,.56,.7)

  function reset(){
    recovery=null;pivot=false;launch=time=2
    stride=energy=entry=duration=thrust=depth=shift=bite=supports=0
    touched.L=touched.R=-1;planted.L=planted.R=false;outerToe.set(0,0,0)
  }

  // Carries momentum through the penultimate step, and returns the velocity of the root. The planted
  // foot must reverse the incoming velocity before she can accelerate the other way.
  // x, z: the velocity asked for. vx, vz: the one of the take. firstSupport: 1 when the left foot bears first.
  function brake(dt,x,z,vx,vz,spin,bend,firstSupport){
    const speed=was.length(),request=Math.hypot(x,z)
    if(speed<.25&&request>1&&time>1.25&&launch>1){
      launch=0;supportSide=firstSupport;thrust=clamp(request/4.6,0,1);heading.set(x,0,z).normalize()
    }
    if(launch<.045&&Math.abs(heading.x*z-heading.z*x)>.015*request)launch=2 // a curved start already banks into the turn
    const reverse=request>1&&was.x*x+was.z*z<-.82*speed*request
    if(Math.abs(bend)<.1&&speed>1&&(request<.1||reverse)&&time>1.25){
      launch=2;time=0;pivot=reverse;entry=speed
      energy=clamp((speed-1.3)/3.3,0,1)
      duration=.26+.25*energy
      force.copy(was).normalize().negate()
      supports=bite=0;touched.L=touched.R=-1
    }
    // A stop that turns out to be a reversal.
    if(!pivot&&time<.15&&request>1&&force.x*x+force.z*z>.8*request){pivot=true;time=0;entry=speed}
    // Here the bones still hold the last finished frame: read how the swinging foot was moving.
    for(const s of ['L','R']){
      B['Foot'+s].getWorldPosition(from)
      if(pivot&&time<dt&&s===(spin<0?'R':'L'))incoming.copy(from).sub(previous[s]).divideScalar(dt).clampLength(0,10)
      previous[s].copy(from)
    }
    if(!pivot){
      if(request>.1||entry<2||time>1.8)return [vx,vz]
      const along=Math.min(0,(time+dt*.5)*deceleration(entry)-entry)
      const mix=(1-ease(time,1.35,1.8))*.92
      return [vx+(force.x*along-vx)*mix,vz+(force.z*along-vz)*mix]
    }
    if(time>=duration+.65)return [vx,vz]
    if(time<dt)planPivot(spin)
    const t=time+dt*.5,exit=t-duration
    const along=exit<0?entry*exit/duration:Math.min(request,exit*6)
    const mix=1-ease(exit,.18,.63)
    const wx=force.x*along,wz=force.z*along
    return [vx+(wx-vx)*mix,vz+(wz-vz)*mix]
  }
  // Plans the landing while the foot is still flying. Integrating the braking
  // ramp gives the stopping point, independent of the sway of the hips.
  function planPivot(spin){
    const side=spin<0?1:-1,yaw=Math.atan2(-force.x,-force.z)
    outside=side>0?'L':'R'
    const foot=B[outside==='L'?'FootR':'FootL']
    foot.getWorldPosition(takeoff);foot.getWorldQuaternion(takeoffTurn)
    const across=axis.crossVectors(force,up)
    anchor.set(state.x,.123,state.z).addScaledVector(force,-entry*duration*.5-.17-.214*energy-.16*energy*(1-energy))
      .addScaledVector(across,side*(.08-.055*energy))
    supportFoot.copy(anchor).addScaledVector(force,.175+.47*energy).addScaledVector(across,-side*(.165-.10*energy))
    outsideTurn.setFromAxisAngle(up,yaw-side*(60+26*energy)*R)
    insideTurn.setFromAxisAngle(up,yaw-side*(43+32*energy)*R)
  }

  // Leans the trunk into the push and works out how far the pelvis sinks. y: its height in the take.
  function brace(dt,y,spin){
    const trunk=()=>B.Neck.getWorldPosition(to).sub(B.Hips.getWorldPosition(from))
    launch+=dt
    if(launch<.8){
      const line=trunk()
      // Begin loading at the command, spreading the rise of the head.
      const angle=(1-use.aimed)*ease(launch,.01,.28)*(1-ease(launch,.32,.8))*bound(38*thrust*R-Math.atan2(line.dot(heading),line.y),R,30*R)
      axis.crossVectors(up,heading)
      rotate(B.Spine,axis,.87*angle);rotate(B.Chest,axis,.28*angle)
    }
    time+=dt
    if(time>=SHAPED){depth=shift=0;return}
    const t=pivot?time-duration+.5:time
    // At a cut the incoming pose can hide almost the entire braking step.
    // Supply just the lean still missing, with the captured step underneath.
    const strength=1-use.aimed
    // A stop leans back only as the braking feet take the weight.
    bite+=(Math.min(2,supports)/2-bite)*lag(dt,.07)
    const run=ease(energy,.2,.5)
    const load=strength*(pivot?ease(time,0,duration*.84)*(1-ease(t,.91,1.23))
      :run*bite*(1-ease(time,.7,1.1))+(1-run)*ease(time,.035,.31)*(1-ease(time,.43,.83)))
    const line=trunk(),lean=Math.atan2(line.dot(force),line.y)
    // On a hard stop the loaded legs already supply some of the braking angle.
    // Keep the clearance a jog has between the swinging hand and thigh.
    const brakeAngle=8+(20-10*ease(energy,.55,.9))*energy
    const target=(pivot?6+33*energy**1.47+energy**2*8*ease(t,.5,.78):brakeAngle)*R
    const angle=load*clamp(target-lean,pivot?-18*R:0,(pivot?44:35)*R)
    axis.crossVectors(up,force)
    // Bank from the pelvis in a cut, without taking the feet along.
    if(pivot||energy>0){
      B.ThighL.getWorldQuaternion(left);B.ThighR.getWorldQuaternion(right)
      rotate(B.Hips,axis,(pivot?.54:.32*energy)*angle)
      B.Hips.getWorldQuaternion(parent).invert()
      B.ThighL.quaternion.copy(parent).multiply(left);B.ThighR.quaternion.copy(parent).multiply(right)
    }
    rotate(B.Spine,axis,(pivot?.51:.93-.25*energy)*angle)
    rotate(B.Chest,axis,(pivot?.07:.27)*angle)
    if(pivot){
      // Follow the eyes into the turn before the hips have swung around.
      const lead=strength*energy*ease(time,.025,.18)*(1-ease(t,.31,.56))
      rotate(B.Chest,up,load*clamp(spin*.055,-.24,.24)+lead*clamp(spin*.04,-.17,.17))
      // Open the arms for balance before the thighs and holster sweep
      // underneath them. An arm on a weapon belongs to its grip.
      const spread=use.free*strength*energy*ease(t,.14,.43)*(1-ease(t,.58,.85))
      axis.set(0,0,1).applyQuaternion(B.Chest.getWorldQuaternion(world))
      rotate(B.UpperArmL,axis,spread*.14)
      rotate(B.UpperArmR,axis,-spread*.27)
    }
    // Let a low take through. A high plant is brought down to where a captured hard stop
    // is (~82 cm); load transfers to the next foot as the body comes back up.
    const support=strength*(pivot?ease(time,0,duration*.64)*(1-ease(t,.56+.13*energy,.96+.08*energy))
      :riseTo(time,.02,.24)*(1-riseTo(time,.31,.61)))
    depth=support*bound(y-(pivot?.895-.179*energy-.056*energy*(1-energy):.896-.065*energy),.012,pivot?.24:.14)
    shift=(pivot?.045*ease(t,.21,.43):.05)*support*energy
    if(pivot){
      // At the exit the take can spring up to standing height while still in flight. Let the landing
      // leg come down with the pelvis, before the floor and ankle targets are measured.
      const flight=energy*ease(t,.61,.83)*(1-ease(t,.98,1.16))
      B.Hips.position.y-=flight*bound(y-.855,.01,.045)
      B.Hips.updateMatrixWorld(true)
      // A last, shallow compression as the trailing foot comes home.
      depth+=.012*energy*ease(t,.21,.32)*(1-ease(t,.32,.48))-.01*support*(1-ease(energy,0,.45))
    }else depth+=.007*strength*ease(time,.57,.74)*(1-ease(time,.74,.98))
  }
  // `leave`: a new command, or the weapon, wants the leg back, even in mid-step.
  function step(dt,y,spin,leave){
    brace(dt,y,spin)
    const r=recovery;if(!r)return
    if(leave||r.release)r.release+=dt
    r.mix=ease(time-r.start,0,.36)*(1-ease(r.release,0,.26))
    if(r.release>=.26||pivot||state.turning)recovery=null
  }

  // Free wrists counterbalance the stepping foot. During the cut into
  // the first stride the take can still have both arms hanging behind.
  function counter(dt){
    const start=launch<.55,stop=!pivot&&time<1.1
    if(!start&&!stop){stride=0;return}
    const forward=start?heading:to.copy(force).negate()
    const feet=B.FootR.getWorldPosition(from).sub(B.FootL.getWorldPosition(other)).dot(forward)
    stride+=(Math.tanh(3*feet)-stride)*lag(dt,.055)
    const phase=start?supportSide*(.105+.065*thrust):.255*stride
    const load=start?ease(launch,0,.235)*(1-ease(launch,.245,.51)):energy*ease(time,.24,.48)*(1-ease(time,.82,1.08))
    axis.crossVectors(up,forward)
    for(const [s,dir] of [['L',1],['R',-1]]){
      const upper=B['UpperArm'+s],arm=B['Hand'+s].getWorldPosition(from).sub(upper.getWorldPosition(other))
      const offset=arm.dot(forward)-phase*dir
      const reach=Math.hypot(arm.dot(forward),arm.y)
      const swing=Math.atan2(arm.dot(forward),-arm.y)-Math.asin(clamp(phase*dir/Math.max(.25,reach),-.65,.65))
      rotate(upper,axis,use.free*load*(start?clamp(swing,-1.3,1.3):.88*Math.tanh(offset/.425)))
    }
  }

  // Separates the last two contacts of a hard stop while the rear foot is still in flight. It aims just
  // short of the predicted stop, beside the supporting calf, and keeps that landing until the next toe-off.
  function recover(locks){
    // At the faster phases the penultimate foot is still passing its
    // partner at 460 ms. Wait until the last ~0.4 s of the braking ramp.
    const start=clamp(entry/5-.35,.46,.59)
    if(pivot||time<start||time>start+.23||energy<.55||state.want>.1||use.free<.95)return
    const across=axis.crossVectors(force,up)
    const [a,b]=locks
    const rear=recovery?.rear??(a.goal.dot(force)>b.goal.dot(force)?a:b)
    const lead=rear===a?b:a,side=rear===a?1:-1
    const remaining=Math.max(0,entry-time*deceleration(entry))
    const p=to.set(state.x,.12,state.z).addScaledVector(force,-remaining*remaining/10)
    const gap=from.copy(lead.goal).sub(p)
    p.addScaledVector(across,side*clamp(.23+side*gap.dot(across),.085,.205))
    p.addScaledVector(force,clamp(gap.dot(force)+.115,-.06,.08))
    if(!recovery){
      const yaw=Math.atan2(-force.x,-force.z)+.11*side
      recovery={rear,start,p:p.clone(),q:new Quaternion().setFromAxisAngle(up,yaw),mix:0,release:0}
    }else recovery.p.lerp(p,.25*(1-ease(time-start,.12,.23)))
  }
  // Moves the pelvis once the ankle goals are read and before the legs are solved: the feet
  // don't follow it down, and the two knees keep their own captured directions.
  function plant(locks){
    recover(locks)
    for(const l of locks){
      if(l.on&&!planted[l.s]){touched[l.s]=time;if(!pivot&&time<1.1)supports++}
      planted[l.s]=l.on
    }
    const move=d=>B.Hips.position.add(d.applyQuaternion(B.Hips.parent.getWorldQuaternion(parent).invert()))
    if(launch<.5){
      const load=(1-use.aimed)*ease(launch,0,.145)*(1-ease(launch,.16,.48))
      const d=axis.crossVectors(up,heading).multiplyScalar(supportSide*(.043+.015*thrust)*load)
      d.y=-(.012+.010*thrust)*load
      move(d)
    }
    if(!depth&&!shift)return
    if(!pivot){
      // The trailing shoe must pass the supporting calf as the pelvis drops.
      const lateral=axis.crossVectors(force,up)
      const width=from.copy(locks[0].goal).sub(locks[1].goal).dot(lateral)
      const room=bound(.17-width,.01,.08)*energy*ease(time,.02,.15)*(1-ease(time,.22,.40))
      for(const l of locks)if(!l.on)l.goal.addScaledVector(lateral,(l.s==='L'?1:-1)*room*(1-l.sink)*ease(l.goal.y,.12,.25))
    }
    const d=from.copy(force).multiplyScalar(shift);d.y=-depth
    move(d)
  }

  // The way of the inside foot to its mark, a Hermite curve in the world. A shoe already low and slow finishes
  // its landing. One still swinging keeps its velocity and goes straight to the mark.
  function arrive(l,q,land,mix){
    const length=takeoff.distanceTo(supportFoot),low=1-ease(takeoff.y,.14,.23)
    const delay=.025*low*(1-ease(Math.hypot(incoming.x,incoming.z),1,4))
    const until=Math.min(land,.11+.20*length)
    const t=clamp((time-delay)/(until-delay),0,1),u=riseTo(t,0,1),air=16*t*t*(1-t)*(1-t)
    const carry=time*(1-t)**2,high=ease(takeoff.y,.19,.54)
    approach.lerpVectors(takeoff,supportFoot,u).addScaledVector(incoming,carry)
    approach.addScaledVector(axis.crossVectors(force,up),(l.s==='L'?1:-1)*.02*air)
    // The heel already over the calf needs to unfold, not climb again.
    approach.y+=(.085*ease(length,.36,.8)-.12*high)*air-high*incoming.y*carry*ease(t,0,.35)
    approach.y=Math.max(.121,approach.y)
    approachTurn.slerpQuaternions(takeoffTurn,insideTurn,ease(t,0,1))
    l.goal.lerp(approach,mix)
    q.slerp(approachTurn,mix)
  }
  // One step of the inside foot from its mark to the exit. A blend to the captured foot here would
  // pull it back through the old support, so the take has it back only after it has taken load. A
  // running pivot lands on this foot again at the cut into the straight take: same mark until heel lift.
  function exitStep(l,q){
    const t=time-duration,run=running()
    const mix=run*ease(t,-.15,-.05)*(1-ease(time,1.04,1.245))
    if(!mix)return
    const side=outside==='L'?1:-1
    const u=ease(t,-.045,.265),air=4*u*(1-u)
    driveFoot.copy(supportFoot).addScaledVector(force,(.26+.165*energy)*u)
      .addScaledVector(axis.crossVectors(force,up),side*((.043+.062*run)*u+.02*air))
    driveFoot.y+=.102*air
    driveTurn.copy(insideTurn).multiply(turn.setFromAxisAngle(up,-side*68*R*u))
    l.goal.lerp(driveFoot,mix)
    q.slerp(driveTurn,mix)
  }
  // Turns the knee with the unloaded shoe before it plants. Swivelling round the hip-ankle
  // `line` leaves both the mark and the bend of the knee intact.
  function steer(l,pole,line){
    if(!pivot)return
    if(l.s===outside){
      // The knee goes over the toes of the turned foot.
      if(time<SHAPED)pole.addScaledVector(to.copy(outerToe).addScaledVector(line,-outerToe.dot(line)),.6)
      return
    }
    const t=time-duration
    const swing=running()*ease(t,-.045,.11)*(1-ease(t,.11,.28))
    if(swing)pole.applyAxisAngle(line,(outside==='L'?1:-1)*.4*swing)
  }

  // One ankle goal and boot orientation `q`, after the boot has rolled and before the leg is solved.
  function place(l,q,sole){
    // Don't let a folded swing foot disappear into the thigh on a cut.
    const hip=B['Thigh'+l.s].getWorldPosition(to),line=from.copy(l.goal).sub(hip)
    const length=line.length()
    if(length<.42)l.goal.addScaledVector(line,positive(.285-length,.023)/Math.max(.01,length))
    if(pivot)placePivot(l,q,sole,line,length)
    else placeStop(l,q,sole,line,length)
  }
  function placeStop(l,q,sole,line,length){
    // Let the knee accept the brake just before full extension.
    if(time<.85&&length>.68){
      const cushion=energy*(.44+.56*ease(time,.08,.25))*(1-ease(time,.55,.85))*positive(length-.784,.016)
      l.goal.addScaledVector(line,-cushion/length)
    }
    // Set the whole sole down over the captured ball in the last steps.
    // The heel is free again as soon as the hip passes the foot.
    if(time<1.45&&l.sink>.001){
      const back=line.dot(force),load=(1-use.aimed)*ease(time,.04,.18)*(1-ease(time,1.05,1.45))
        *l.sink**(2-ease(energy,.45,1))*(1-ease(back,-.085,.15))
      if(load){
        turn.setFromAxisAngle(up,l.yaw)
        const flat=from.copy(sole[2]).applyQuaternion(turn).negate().add(l.at).setY(.121)
        // A foot ahead lands on its heel and lets the ball down about it.
        const strike=energy*ease(energy,.2,.5)*(1-ease(back,-.12,0))*(1-ease(time-touched[l.s],0,.11))
        if(strike){
          const heel=other.copy(sole[0]).applyQuaternion(turn).add(flat)
          turn.multiply(world.setFromAxisAngle(axis.set(1,0,0),-17*R*strike))
          flat.copy(sole[0]).applyQuaternion(turn).negate().add(heel)
        }
        q.slerp(turn,load)
        l.goal.lerp(flat,load)
        if(strike)l.goal.y-=Math.max(0,other.copy(sole[0]).applyQuaternion(q).add(l.goal).y-.004)*strike
      }
    }
    const r=recovery;if(l!==r?.rear)return
    l.goal.lerp(r.p,r.mix)
    l.goal.y+=.042*4*r.mix*(1-r.mix)
    q.slerp(r.q,r.mix)
  }
  // A single contact in the world replaces the take's rolling stance. The ball
  // stays still even while the pelvis turns over the outside leg.
  function placePivot(l,q,sole,line,length){
    if(time>.94&&time<1.75&&length>.68){
      const roll=ease(time,.94,1.08)*(1-ease(time,1.5,1.75))*ease(l.goal.y,.13,.22)*(1-ease(l.goal.y,.25,.4))
      l.goal.addScaledVector(line,-roll*.55*positive(length-.78,.016)/length)
    }
    if(time>=SHAPED)return
    const outer=l.s===outside,walk=1-ease(energy,0,.45),run=running()
    // Give the outside leg time to clear the loaded knee without delaying the push.
    // The farther heel on entry needs a longer approach as well.
    const land=outer?.18+.11*energy+.04*run:.165+.08*energy-.03*walk+.03*run*ease(takeoff.y,.26,.46)
    const leave=outer?land+.27+(.202-.04*run)*energy:duration-.045*energy
    const enter=ease(time,0,land),out=ease(time,leave,leave+(outer?.26:.30))
    const load=enter*(1-out)
    // The inside foot comes through for the first push as weight leaves
    // the outside edge. Bring its sole down before the body rises.
    if(!outer&&time>duration+.22){
      let gap=Infinity
      for(const pad of sole)gap=Math.min(gap,l.goal.y+axis.copy(pad).applyQuaternion(q).y)
      const settle=ease(time-duration,.22,.39)*(1-ease(time-duration,.50,.68))
      l.goal.y-=energy*settle*bound(gap-.005,.005,.064)
    }
    if(load){
      // Travel the last part of the arc under deceleration. Reaching
      // straight out for the mark would lock the knee in midair.
      const target=from.copy(outer?anchor:supportFoot),air=4*enter*(1-enter)
      if(outer)target.addScaledVector(force,(.24+1.8*energy)*Math.max(0,1-time/land)**2)
      l.goal.lerp(target,load)
      l.goal.y+=air*(outer?.042+.045*energy-.027*walk:.045-.033*walk)
      // The outside foot turns away over a longer span, on its ball, heel first, as the other foot takes the weight.
      const free=outer?ease(time,leave-.14,leave+.26):out
      q.slerp(outer?outsideTurn:insideTurn,ease(time,land*.26,land)*(1-free))
      if(outer){
        const peel=energy*ease(time,leave-.16,leave+.08)*(1-free)
        if(peel){
          const ball=other.copy(sole[2]).applyQuaternion(q).add(l.goal)
          q.multiply(world.setFromAxisAngle(axis.set(1,0,0),28*R*peel))
          l.goal.copy(sole[2]).applyQuaternion(q).negate().add(ball)
        }
        l.goal.addScaledVector(axis.crossVectors(force,up),(outside==='L'?1:-1)*.07*(energy+run)*air)
        // Unload the toe before the blended ankle travels back across the floor.
        l.goal.y+=run*(.035*air+.048*4*out*(1-out))
      }else if(time<land&&run)arrive(l,q,land,run)
    }
    if(outer)outerToe.set(0,0,1).applyQuaternion(q).multiplyScalar(energy*enter*(1-out))
    if(!outer)exitStep(l,q)
  }

  return {reset,brake,step,counter,plant,steer,place,
    // The braced trunk swings less until the brake has bitten.
    get swing(){return 1-.65*energy*(1-riseTo(time,.22,.55))}}
}
