// Turning on the spot and through a bend, by steps placed in the world. The matcher
// still chooses a take and advances its phase, but it cannot move a loaded foot.
// Two ways of working. On the spot or at a walk the steps are planned here (`place`).
// At a run (`running`) the take keeps its own contacts and flight, and only the path
// is steered: that is the `arc` the matcher asks for.
import {Vector3,Quaternion,MathUtils} from 'three'
import {body,width,hz} from './format.js'
import {placeTurn} from './stance.js'
import {named} from './takes.js'
import {grip,pace as speeds} from './pace.js'
import {wrap} from './maths.js'
import {at} from './joints.js'

const {clamp,smoothstep:smooth,smootherstep:glide}=MathUtils
const up=new Vector3(0,1,0),across=new Vector3(1,0,0)
const approach=(x,y,d)=>x+clamp(y-x,-d,d)
const along=y=>new Vector3(Math.sin(y),0,Math.cos(y))
const left=y=>new Vector3(Math.cos(y),0,-Math.sin(y))
const yaw=q=>{const f=new Vector3(0,0,1).applyQuaternion(q);return Math.atan2(f.x,f.z)}
// Heading of a boot from its lateral axis, unaffected by toe-down pitch.
const footYaw=q=>{const x=across.clone().applyQuaternion(q);return Math.atan2(-x.z,x.x)}
// Soft cap: exact up to a, smoothly bounded by a + b.
const softCap=(x,a,b)=>Math.abs(x)<=a?x:Math.sign(x)*(a+b*Math.tanh((Math.abs(x)-a)/b))
const station=.116 // m: height of the ankle over a flat sole
const FASTEST=5.25 // rad/s: how fast she steps round
const PAIR=Math.PI/2 // rad: how far one pair of steps turns
const BEHIND=.5 // rad: once the mouse rests, further behind than this she catches up in quick steps
const CHEST=1.31 // rad: how far the chest goes past the pelvis
// Ankle to metatarsal on the scaled barefoot body (forward, down).
const ball=.133,sole=.070
// How far the ankle comes ahead and up as the boot rolls over the ball by p.
const roll=p=>ball*(1-Math.cos(p))+sole*Math.sin(p)
const rise=p=>p>0?ball*Math.sin(p)-sole*(1-Math.cos(p)):-.045*Math.sin(p)
// Smooth excess above k, zero at u = 0 and strictly increasing.
const excess=(u,k,s)=>s*Math.log((1+Math.exp((u-k)/s))/(1+Math.exp(-k/s)))

// How a foot in the air covers its way in the turning takes, by side, direction
// and time in flight, as fractions from exactly 0 to 1.
function swings(library){
  const list=[]
  const {ranges,data,feature}=library,stride=feature.length/library.n
  for(const [name,a,b] of ranges){
    if(!named.turningStep.test(name))continue
    for(const side of [1,-1]){
      const k=side<0?1:0,contact=i=>data[i*width+body+6+k]
      for(let i=a+1;i<b;i++){
        if(contact(i)||!contact(i-1))continue
        const start=i-1,path=[0]
        let angle=0,total=0
        while(i<b&&!contact(i)){
          const j=i*stride+6+3*k
          total+=Math.hypot(feature[j],feature[j+2])/hz
          path.push(total);angle+=data[i*width+body+5]/hz;i++
        }
        if(i===b||total<.07||Math.abs(angle)<.25)continue
        list.push({side,sign:Math.sign(angle),duration:(i-start)/hz,path:path.map(x=>x/total)})
      }
    }
  }
  return list
}

export function createTurn(B,state,locks,library){
  const profiles=swings(library)
  const feet=locks.map((lock,i)=>({lock,s:lock.s,side:i?-1:1}))
  const metatarsal=new Vector3(0,-sole,ball)
  // The turn: where she faces, where to, how fast it goes and how fast she travels.
  let active,center,heading,goal,rate,speed,time,course,accelTo
  // The command: its last heading, its rate, seconds without change, speed asked, a flick under way.
  let last,mouse,quiet,run,flick,carried=0
  // Steps on the spot: the bearing they start from and turn to, and which half of the pair is due.
  let base,pair,closing,transfer,reseat,next,waiting,load,offset
  // The running arc. forefoot: the feet are held by the metatarsal, also through the
  // straight run that follows, since the take has its own pairs of contacts.
  let running,forefoot,pace,takeSpeed,carry,torso,wide,lead,compression,bank,stepDt=1/60
  const free=[{yaw:0,w:0,set:false},{yaw:0,w:0,set:false}]
  // Before a turn: a run that starts on a bend, and after it: the take may have the body back.
  let launch,straight,resume
  function reset(boot){
    // A cut, crouch or stop can interrupt the arc. Carry the last
    // displacement into the matcher's spring and allow braking at once.
    if(boot&&forefoot){
      const d=along(state.yaw)
      for(const l of locks)l.shift.addScaledVector(d,lead)
      pivotAt(boot)
    }
    running=forefoot=false;pace=takeSpeed=carry=torso=wide=lead=compression=0
    for(const f of free){f.yaw=f.w=0;f.set=false}
    last=undefined;active=state.turning=resume=reseat=false
    time=quiet=mouse=rate=load=run=waiting=straight=bank=0;flick=launch=false
  }
  // Change the reference point, never the world position of a loaded foot.
  function pivotAt(point){
    for(const l of locks)if(l.on){
      l.at.copy(point).applyMatrix4(B['Foot'+l.s].matrixWorld)
      l.fresh=true
    }
  }
  function enter(ask,arms){
    active=state.turning=true
    base=state.yaw;closing=false;transfer=0
    heading=state.yaw;goal=heading+wrap(ask-heading)
    center=new Vector3(state.x,0,state.z)
    speed=state.speed;carry=speed;torso=0;time=quiet=load=rate=0
    for(const f of free){f.yaw=f.w=0;f.set=false}
    if(running){
      if(!forefoot)pivotAt(metatarsal)
      forefoot=true
      return
    }
    offset=at(B.Hips).sub(center)
    arms?.stance?.reset()
    for(const f of feet){
      const a=at(B['Foot'+f.s]),d=at(B['Toe'+f.s]).sub(a)
      const axis=across.clone().transformDirection(B['Foot'+f.s].matrixWorld)
      const y=Math.atan2(-axis.z,axis.x),pitch=clamp(Math.atan2(-d.y,d.dot(along(y)))-Math.atan2(.096,.126),-.35,1.6)
      const p=a.clone().setY(0).addScaledVector(along(y),-roll(Math.max(0,pitch)))
      Object.assign(f,{p,y,pitch,initial:pitch,air:null,h:a.y-station-rise(pitch),since:0})
    }
    next=feet[+(mouse<0)]
    if(speed>.25){
      // Take over the step already in progress, even in flight.
      const weight=f=>at(B['Toe'+f.s]).y-(f.lock.on?.04:0)
      next=weight(feet[0])>weight(feet[1])?feet[0]:feet[1]
      const ahead=next.p.clone().sub(center).dot(along(heading))
      const planted=opposite(next).p.clone().sub(center).dot(along(heading))
      const remaining=(planted+.29)/speed+.085*smooth(speed,3,4.6)
      // A running swing entering the arc has farther to go than a
      // straight step. Give it up to 33 ms more in flight.
      const arcTime=.0333*smooth(speed,3,4.6)
      lift(next,clamp(Math.min(remaining,.11-ahead/Math.max(1.6,speed))+arcTime,.05,.24),true)
    }
  }
  const opposite=f=>feet[+(f===feet[0])]
  function lift(f,duration,join=false){
    f.air={t:0,duration,p:f.p.clone(),y:f.y,pitch:f.pitch,h:f.h,join}
    next=opposite(f)
  }
  // A single abrupt key change still uses the captured cut and brake.
  // Only follow a rotating command, or an explicit look on the spot.
  function read(dt,x,z,face,arms,boot){
    stepDt=dt
    const v=Math.hypot(x,z),ask=face??(v>.1?Math.atan2(x,z):undefined)
    const delta=ask===undefined?0:last===undefined?active?wrap(ask-goal):0:wrap(ask-last)
    last=ask
    course=v>.1?wrap(Math.atan2(x,z)-ask):0
    if(forefoot&&(v<=1.8||face!==undefined||Math.abs(delta)>.4)){
      reset(boot);last=ask
      return false
    }
    if(running&&resume){
      // Only the contact calibration survives. No heading, pose or timing
      // correction remains, and neither foot lock needs to be restarted.
      const ahead=lead,kept=free.map(f=>({...f}))
      reset();last=ask;forefoot=true;lead=ahead
      for(let k=0;k<2;k++)Object.assign(free[k],kept[k])
      return false
    }
    if(active&&(resume||face===undefined&&Math.abs(delta)>.4||run>.1&&v<.1&&speed>1.8)){
      // Hand back the world anchors. A new braking command must reach
      // the normal deceleration and hard-cut path immediately.
      for(const l of locks){
        l.fresh=true;l.step=l.torn=false;l.twist=l.heel=l.bank=l.lift=l.rise.x=l.rise.v=0
        l.sink=l.on?1:0
      }
      reset();last=ask
      return false
    }
    if(!active){
      // A run which starts on a bend needs the acceleration and opposite
      // arm swing of the curved take. Stay in phase until the path
      // straightens or the command outruns the captured steering.
      const w=Math.abs(delta)/dt
      straight=w<.08?straight+dt:0
      if(face!==undefined||v<.1||w>3||straight>.3)launch=false
      else if(w>.45&&state.speed<v*.4)launch=true
      if(launch)return false
      // A steady free curve belongs to the curved takes.
      if(Math.abs(delta)<1e-6||face===undefined&&(Math.abs(delta)>.4||Math.abs(delta)<dt*1.5))return false
      mouse=delta/dt
      running=face===undefined&&v>1.8&&state.speed>1.8
      enter(ask,arms)
    }else if(ask!==undefined)goal+=delta
    if(Math.abs(delta)>7*dt)flick=true
    quiet=Math.abs(delta)>dt*.08?0:quiet+dt
    // Preserve the signed, accumulated command through a full running turn.
    if(!running&&quiet>.05&&quiet-dt<=.05){
      flick=false
      const anchor=speed>.1?heading+rate*.06:heading
      goal=anchor+wrap(goal-anchor)
    }
    mouse+=clamp(dt/.045,0,1)*(delta/dt-mouse)
    // In a broad, sustained bend the pelvis travels inside the footsteps.
    // Fade this extra lean during a sharp cut, when she has to brake.
    const bend=face===undefined?delta/dt:0
    bank+=(bend*(1-smooth(Math.abs(bend),1.1,1.85))-bank)*(1-Math.exp(-dt/.14))
    if(run>.1&&v<=.1)reseat=true
    run=v
    time+=dt
    if(running){
      // Steer the query as well as the body. Otherwise the matcher searches
      // for a reversal behind her and can replace a stride with a shuffle.
      advance(dt,false)
      const load=smooth(Math.abs(rate)*speed,0,4)
      compression+=(.036*load-compression)*(1-Math.exp(-dt/.1))
      wide+=(.04*smooth(Math.abs(rate)+Math.abs(goal-heading)*smooth(time,.025,.11),0,1.5)-wide)*(1-Math.exp(-dt/.065))
      // Reserve room for extension before toe-off, especially in the jog
      // where the same foot has to carry her for longer.
      const jog=smooth(speed,2,2.9)*(1-smooth(run,2.9,4.6))
      lead+=(.06+.02*jog-lead)*(1-Math.exp(-dt/.075))
      // Swing height drops quickly with braking and recovers with the next push-off.
      carry+=(speed-carry)*(1-Math.exp(-dt/(speed<carry?.035:.14)))
      const wantTorso=clamp((goal-heading)*.4,-.28,.28)
      torso+=(wantTorso-torso)*(1-Math.exp(-dt/.055))
    }
    return true
  }

  // The turn has a budget of lateral acceleration. Brake along the
  // tangent first; as speed falls the smaller radius becomes available.
  function advance(dt,sighted){
    // A mouse faster than the support cadence may lap the character.
    // Finish the committed pair, then wait on that bearing for the flick.
    const stopAtBase=!speed&&!carried&&flick&&!closing&&Math.abs(goal-base)>1.87&&time>.15
    const gap=(stopAtBase?base:goal)-heading,asked=Math.max(Math.abs(mouse),Math.abs(gap)*3)
    const cruise=Math.min(run,Math.max(.72,run*.38,Math.min(grip/Math.max(.01,asked),run*(1-.25*smooth(asked,2.3,5)))))
    accelTo=running?Math.max(cruise,1.8):cruise
    speed=approach(speed,accelTo,(speed>accelTo?5:4)*dt)
    if(!run&&speed<.08)speed=0
    const hurry=!speed&&Math.abs(mouse)>6?smooth(Math.abs(gap),.6,1.2):0
    const limit=Math.min(sighted?FASTEST+1.3*hurry:running?2.65:3.25,grip/Math.max(.6,speed))
    const accel=running||speed>1.8?12:38
    // Let eyes and chest lead before the feet redirect, then ease yaw rate into the exit.
    const onset=running?smooth(time,.025,.11):1
    const brake=running?Math.min(Math.sqrt(2*accel*Math.abs(gap)),Math.abs(gap)/.14):Math.sqrt(2*accel*Math.abs(gap))
    const w=Math.min(limit*onset,brake,Math.abs(gap)/dt)
    rate=approach(rate,Math.sign(gap)*w,accel*dt)
    let turn=rate*dt
    if(turn*gap>=0&&Math.abs(turn)>=Math.abs(gap)){turn=gap;rate=turn/dt}
    if(!speed){
      if(!closing&&!feet.some(f=>f.air)&&!transfer&&!quiet)turn*=.32
      // The pelvis cannot get a full stride ahead of the support.
      for(const f of feet)if(!f.air){
        const error=wrap(heading-f.y)
        const most=quiet>.05?1.5:1.12 // once the mouse stops the pelvis may lead the support further
        turn=clamp(turn,Math.min(0,-most-error),Math.max(0,most-error))
      }
    }
    heading+=turn
    // A faster flick than the chest can follow carries the pelvis the same way, never back the short way.
    carried=Math.max(0,carried-dt)
    const ahead=goal-heading
    if(sighted&&Math.abs(ahead)>CHEST){const g=ahead-Math.sign(ahead)*CHEST;heading+=g;turn+=g;carried=.3}
    if(!running)center.addScaledVector(along(heading+course-turn*.5),speed*dt)
  }
  function travel(dt,sim,sighted,lx,lz){
    if(running){
      if(Math.abs(torso)>1e-4){
        B.Spine.quaternion.multiply(new Quaternion().setFromAxisAngle(up,torso*.2))
        B.Chest.quaternion.multiply(new Quaternion().setFromAxisAngle(up,torso*.8))
      }
      // Rotate the take's velocity by the mid-frame bearing. Shorten its
      // travel by the same factor as the stride, keeping the side sway.
      const a=heading-rate*dt*.5,c=Math.cos(a),s=Math.sin(a),k=speed/pace
      const vx=k*(lx*c+lz*s),vz=k*(lz*c-lx*s)
      center.x+=vx*dt;center.z+=vz*dt
      // Lead the gaze immediately, backing off once head.js adds its own rate-based lead.
      const gaze=clamp(clamp((goal-heading)*.5,-.34,.34)-.14*rate,-.34,.34)
      Object.assign(state,{x:center.x,z:center.z,yaw:heading,vx,vz,speed:Math.hypot(vx,vz)})
      Object.assign(sim,{x:center.x,z:center.z,yaw:heading+gaze,w:rate,vx,vz,ax:0,az:0})
      return
    }
    advance(dt,sighted)
    const vel=along(heading+course).multiplyScalar(speed)
    Object.assign(state,{x:center.x,z:center.z,yaw:heading,vx:vel.x,vz:vel.z,speed,want:run})
    sim.x=center.x;sim.z=center.z
    if(run){sim.w=rate;sim.yaw=heading}
  }
  // Keep a running cycle intact. From a launch or a finite take, join
  // the run on the next captured landing, using that same foot.
  function join(i,landed){
    return !(library.long[i]&&library.period[i]&&library.usually[i*3+1]>1.8)&&
      (landed||library.end[i]-i<.2*hz)
  }
  function playback(i,own){
    const v=Math.max(1.8,Math.hypot(library.usually[i*3],library.usually[i*3+1])||own)
    const tempo=clamp(speed/v,.94,1.05)
    takeSpeed=v;pace=v*tempo
    return tempo
  }
  // Compress both reach and air lift to match the real speed through the arc,
  // and relax the backswing toe-down pitch so the ankle stays aligned with the shin.
  function stride(p,side,q){
    const d=along(state.yaw)
    if(running){
      const shorten=Math.max(0,1-speed/pace)*(1-.25*smooth(p.y,.19,.52))
      p.addScaledVector(d,-shorten*p.clone().sub(center).dot(d))
      const floor=speeds.walk*.85
      const ratio=clamp((carry-floor)/Math.max(.5,takeSpeed-floor),0,1)
      const lift=.26+.74*ratio*ratio
      const above=Math.max(0,p.y-station)
      if(above>0&&lift<1){
        p.y=station+above-(1-lift)*excess(above,.05,.02)
        if(q){
          const fwd=new Vector3(0,0,1).applyQuaternion(q)
          const pitch=Math.asin(clamp(-fwd.y,-1,1))
          const ease=(1-lift)*smooth(above,.05,.16)*.5
          if(pitch>0&&ease>1e-4){
            const axis=across.clone().applyQuaternion(q)
            q.premultiply(new Quaternion().setFromAxisAngle(axis,-pitch*ease))
          }
        }
      }
      p.addScaledVector(left(heading),wide*side)
    }
    p.addScaledVector(d,lead)
  }
  function clearance(){
    // Pivot gently on the ball as the heel unloads, then bound free-foot yaw speed and acceleration.
    const bankAxis=along(state.yaw)
    for(const [k,l] of locks.entries()){
      const banked=new Quaternion().setFromAxisAngle(bankAxis,l.bank).multiply(l.flat)
      const poseYaw=footYaw(banked),f=free[k]
      if(l.on||!f.set){
        if(running&&l.on){
          const rollOff=smooth(l.goal.y,station+.014,station+.052)
          if(rollOff>0){
            const points=yaw(l.flat)
            l.yaw=wrap(l.yaw+wrap(points-l.yaw)*(1-Math.exp(-stepDt/.075))*rollOff)
            l.twist=.5*Math.tanh(wrap(l.yaw-points)/.5)
          }
        }
        const curYaw=wrap(poseYaw+l.twist)
        f.w=f.set?clamp(wrap(curYaw-f.yaw)/stepDt,-3,3):0
        f.yaw=curYaw;f.set=true
      }else if(running||Math.abs(wrap(f.yaw-poseYaw))>.005){
        const maxW=running?clamp(Math.abs(rate)+.55,2.2,3.0):2.8
        const gap=wrap(poseYaw-f.yaw),want=clamp(gap/stepDt,-maxW,maxW)
        f.w=approach(f.w,want,55*stepDt)
        const step=f.w*stepDt
        f.yaw=step*gap>0&&Math.abs(step)>=Math.abs(gap)?poseYaw:wrap(f.yaw+step)
        const rel=softCap(wrap(f.yaw-poseYaw),.44,.06)
        f.yaw=wrap(poseYaw+rel)
        l.twist=rel
      }
    }
    const [l,r]=locks
    if(l.on&&r.on)return
    // Check the forefeet as well as the ankles. In flight both legs can
    // share the correction. On support move only the swinging leg.
    const side=left(state.yaw),gap=side.dot(l.goal)-side.dot(r.goal)
    const toes=gap+side.dot(metatarsal.clone().applyQuaternion(l.flat).sub(metatarsal.clone().applyQuaternion(r.flat)))
    const room=.02*Math.log1p(Math.exp((.09-Math.min(gap,toes))/.02))
    const share=l.on?0:r.on?1:.5
    l.goal.addScaledVector(side,room*share)
    r.goal.addScaledVector(side,-room*(1-share))
  }
  function finish(){
    // At take-off both systems see the same stride with no load left
    // to transfer. Keep the cursor, ankle offsets and their velocities.
    resume=quiet>.1&&Math.abs(rate)<.05&&Math.abs(goal-heading)<.01&&
      Math.abs(speed-run)<.02&&wide<.005&&compression<.004&&
      Math.abs(torso)<.008&&!locks.some(l=>l.on||l.down)
  }
  // Retain the pitch, roll and a little of the captured counter-rotation.
  function pelvis(){
    const q=B.Hips.quaternion
    q.premultiply(new Quaternion().setFromAxisAngle(up,-yaw(q)*.78*smooth(time,0,.14)))
  }
  function period(){
    const w=Math.max(Math.abs(rate),Math.min(FASTEST,Math.abs(mouse)),Math.abs(goal-heading)*3)
    if(speed<.25&&quiet>.05&&Math.abs(goal-heading)>BEHIND)return .13
    if(speed<.25)return clamp(.75/Math.max(1,w),.15,.39)
    return Math.min(clamp(.49-.107*speed,.225,.4),clamp(.82/Math.max(1,w),.18,.41))
  }
  // Step-turn: open with the inside leg, then close on the new bearing.
  // Let a slow look accumulate before committing a pair. A held command
  // ends the prediction; a reversal never rewinds the current step.
  function ready(dt,beat){
    if(feet.some(f=>f.air))return false
    const delta=goal-base
    if(!closing&&reseat&&quiet>.05&&Math.abs(delta)<.25){
      reseat=false
      pair=goal;closing=true
    }else if(!closing){
      const need=Math.abs(delta)
      // An impossible flick can change sides before the next lift.
      const lost=flick&&need>1.87&&!carried,back=delta*rate<0&&Math.abs(rate)>1
      if(lost||back||delta*(base-heading)>0&&Math.abs(base-heading)>.35){transfer=0;return false}
      if(need<.035||!quiet&&need+Math.abs(mouse)*.14<.84||quiet&&need<.25){
        transfer=0
        return false
      }
      next=feet[+(delta<0)]
      transfer+=dt
      if(transfer<.05&&Math.abs(rate)<3.4&&!(quiet>.05&&need>BEHIND))return false
      const extent=quiet?need:Math.min(PAIR,need+Math.abs(mouse)*2*beat+.7)
      pair=base+Math.sign(delta)*Math.min(PAIR,extent)
      closing=true
    }else{
      if(quiet&&Math.abs(goal-pair)<.4){pair=goal;reseat=false}
      base=pair;closing=false;transfer=0
    }
    const f=next
    lift(f,beat)
    f.air.bearing=pair;f.air.direction=Math.sign(pair-heading)
    let diff=.14
    for(const p of profiles)if(p.side===f.side&&p.sign===Math.sign(pair-heading)&&Math.abs(p.duration-beat)<diff){
      f.air.path=p.path;diff=Math.abs(p.duration-beat)
    }
    return true
  }
  function standing(f,stance,a){
    if(quiet&&Math.abs(goal-a.bearing)<.82&&a.t<a.duration*.72){
      a.bearing=goal
      if(closing)pair=goal
      else base=goal
    }
    const [x,z,out]=stance?.[f.s]??[.13*f.side,0,.09*f.side]
    const y=a.bearing+(a.direction<0?Math.max(-.32,out):out)
    const p=center.clone().addScaledVector(left(a.bearing),clamp(x,-.149,.149)).addScaledVector(along(a.bearing),clamp(z,-.13,.13))
    return {p,y}
  }
  // Integrate the circular arc through landing and half of support.
  // A closing step must have room for the ball as well as the heel.
  function target(f,t,stance){
    const moving=speed>.1,side=f.side,other=opposite(f)
    const w=clamp(rate+(mouse-rate)*.35,-FASTEST,FASTEST)
    const want=goal-heading+(quiet?0:w*t)
    const cap=Math.min(1.43,grip*t/Math.max(1,speed),Math.max(3.25,Math.abs(rate))*t)
    const turn=clamp(want,-cap,cap)
    const end=!moving&&quiet>.025&&Math.abs(goal-heading)<1.12
    const facing=end?goal:heading+turn
    const [x,z,out]=end&&stance?stance[f.s]:[side*(moving?.116:.14),moving?-.04:-.022,side*.09]
    const y=facing+out
    const p=center.clone().addScaledVector(left(facing),clamp(x,-.149,.149)).addScaledVector(along(facing),z)
    if(moving){
      const arc=turn?Math.sin(turn/2)/(turn/2):1
      const mid=approach(speed,accelTo,(speed>accelTo?5:4)*t*.5)
      p.addScaledVector(along(heading+course+turn*.5),mid*t*arc)
      p.addScaledVector(left(facing),-clamp(speed*turn/t*.024,-.14,.14))
    }
    const axis=left(heading+turn*.65).multiplyScalar(side)
    const gap=p.clone().sub(other.p).dot(axis)
    const toes=ball*along(y).sub(along(other.y)).dot(axis)
    const room=Math.max(0,.155-gap,.14-gap-toes)
    if(!end||room>.05)p.addScaledVector(axis,Math.min(room,.13))
    return {p,y}
  }
  function stepFeet(dt,stance){
    const beat=period(),moving=speed>.1
    const flight=.085*smooth(speed,3,4.6)
    if(!moving){
      const go=ready(dt,beat)
      waiting=!go&&!closing&&!transfer&&!feet.some(f=>f.air)
    }else{
      waiting=false;transfer=0;closing=false;base=heading
      const a=opposite(next).air
      if(!next.air&&(!a||a.duration-a.t<=flight+1e-6))lift(next,beat+flight)
    }
    // Transfer before toe-off; both feet can be off only at a run.
    const swing=opposite(next).air
    // Keep the load on the closing foot between consecutive pairs.
    const hold=!quiet&&Math.abs(mouse)>1?-Math.sign(mouse):0
    const weight=waiting?hold:swing?next.side*Math.cos(Math.PI*smooth(swing.t/swing.duration,.2,moving?.93:.8)):-next.side
    load=approach(load,weight,dt*(moving?21:29))
    for(const f of feet){
      const a=f.air
      if(!a){
        const toeOff=moving&&f===next&&swing?smooth(swing.t/swing.duration,.55,1):0
        f.since+=dt;f.h*=Math.exp(-dt/.022)
        f.pitch=f.initial*(1-smooth(f.since,0,.1))+.43*toeOff*smooth(speed,.45,2.9)
        continue
      }
      a.t+=dt
      const u=Math.min(1,a.t/a.duration)
      // Lift before the fast sweep, then decelerate to zero at contact.
      let ease=smooth(u,.04,.96)
      if(moving)ease+=.4*(glide(u,.04,.96)-ease)
      if(a.path){
        const t=u*(a.path.length-1),i=Math.min(Math.floor(t),a.path.length-2)
        const phase=a.path[i]+(t-i)*(a.path[i+1]-a.path[i])
        ease+=(phase-ease)*.55*Math.sin(Math.PI*u)
      }
      const t=Math.max(0,a.duration-a.t)+.51*(beat-flight)
      const g=a.bearing===undefined?target(f,t,stance):standing(f,stance,a)
      if(!a.goal)a.goal=g
      // Re-aim in the air. Finish on a fixed target, even on reversal.
      const track=clamp(dt/Math.max(.03,a.duration-a.t),0,1)*(1-smooth(u,.6,.93))
      a.goal.p.lerp(g.p,track);a.goal.y+=wrap(g.y-a.goal.y)*track
      f.p.lerpVectors(a.p,a.goal.p,ease)
      f.y=a.y+wrap(a.goal.y-a.y)*ease
      const start=moving?.035:0,top=moving?.24:.31
      const hump=smooth(u,start,top)*smooth(1-u,start,top)*(.88+.12*Math.sin(Math.PI*u))
      const forward=a.goal.p.clone().sub(a.p).dot(along(heading))
      // Heel first going forward, ball first on the backward step.
      const land=forward<0?.09:-.026
      f.pitch=a.pitch*(1-smooth(u,0,.64))+(u<.5?.12:land)*Math.abs(Math.sin(2*Math.PI*u))*hump
      if(a.join)f.pitch=a.pitch*(1-ease)
      f.h=a.h*(1-ease)+.043*hump*(a.join?.25:1)
      // The moving foot travels round the loaded one, never through it.
      const other=opposite(f),axis=left(heading).multiplyScalar(f.side)
      const gap=f.p.clone().sub(other.p).dot(axis)
      const toes=ball*along(f.y).sub(along(other.y)).dot(axis)
      f.p.addScaledVector(axis,Math.max(0,.118-gap,.115-gap-toes))
      if(u>=1){f.air=null;f.h=f.pitch=f.initial=f.since=0}
    }
  }
  function place(dt,stance){
    stepFeet(dt,stance)
    const lean=clamp(speed*rate/9.81,-.55,.55),moving=smooth(speed,.1,1)
    const desired=left(heading).multiplyScalar(.051*load*(1-.65*moving)+lean*.29+.27*bank*speed/9.81)
    desired.addScaledVector(along(heading),-.023)
    const own=at(B.Hips).sub(center)
    desired.addScaledVector(own.clone().setY(0),.1+.12*moving)
    desired.y=clamp(own.y,.84,.917)-.014*Math.abs(load)
    offset.lerp(desired,1-Math.exp(-dt/(moving?.045:.019)))
    for(const f of feet){
      const l=f.lock
      l.on=l.down=!f.air;l.step=!!f.air
      l.goal.copy(f.p).addScaledVector(along(f.y),roll(Math.max(f.pitch,0))).y=station+rise(f.pitch)+f.h
      l.flat.setFromAxisAngle(up,f.y).multiply(new Quaternion().setFromAxisAngle(across,f.pitch))
      l.at.copy(f.p).addScaledVector(along(f.y),ball)
      l.yaw=f.y;l.shift.set(0,0,0);l.rate.set(0,0,0)
      l.bend=Math.max(0,f.pitch)
    }
    state.contact={left:locks[0].on,right:locks[1].on}
    // A straight take may take over once both legs agree on phase and
    // position. Do not cut from one support directly to the other.
    if(quiet>.6&&Math.abs(goal-heading)<.025&&speed>.3&&Math.abs(speed-run)<.1){
      resume=locks.every(l=>{
        const a=at(B['Foot'+l.s]),b=at(B['Toe'+l.s])
        return a.distanceTo(l.goal)<.055&&b.distanceTo(B['Toe'+l.s].position.clone().applyQuaternion(l.flat).add(l.goal))<.045
      })
    }
    placeTurn(B,feet,center.clone().add(offset),heading,lean,smooth(time,0,.17))
  }
  // On a hard running cut the capture can retract the old support before
  // the lead foot has landed. Plant the first exit step through the cut.
  function pushOff(flip){
    if(!flip||flip.v<2.8)return
    const t=flip.t-flip.zero
    if(t<-.065||t>.45)return
    if(!flip.landing){
      const travel=new Vector3(-flip.x,0,-flip.z)
      const forward=l=>l.goal.dot(travel)
      const l=forward(locks[0])>forward(locks[1])?locks[0]:locks[1]
      const y=state.yaw+.45*wrap(Math.atan2(travel.x,travel.z)-state.yaw)
      const p=at(B.Hips).addScaledVector(travel,.14).addScaledVector(left(y),l.s==='L'?.108:-.108)
      flip.landing={l,p:p.setY(station),flat:new Quaternion().setFromAxisAngle(up,y)}
    }
    const {l,p,flat}=flip.landing,k=glide(t,-.04,.23)*(1-glide(t,.24,.45))
    flip.landing.down=k>.98
    l.goal.lerp(p,k);l.flat.slerp(flat,k)
  }
  reset()
  const arc={join,playback,finish,
    get command(){return [speed*Math.sin(heading),speed*Math.cos(heading)]},
    get target(){return run},
    get lean(){return -.026*rate*state.speed},
    get compression(){return compression}
  }
  const support={pivot:metatarsal,stride,clearance,
    // The final anatomical roll has to turn about the same world anchor.
    heldPivot:s=>locks[s==='L'?0:1].on?metatarsal:null
  }
  return {reset,read,travel,pelvis,place,pushOff,
    get arc(){return running?arc:null},
    get support(){return forefoot?support:null}
  }
}
