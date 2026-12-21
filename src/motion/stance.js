// Where the feet stand to shoot. Runs after the feet are placed. A foot only
// moves away from where the matcher put it while it is in the air: in a step of
// its own when standing, or within the steps she takes anyway.
import {Quaternion,Vector3,MathUtils} from 'three'
import {limb} from './ranges.js'
import {reach} from './format.js'
import {wrap,lag,settle} from './maths.js'
import {at,world,turnTo} from './joints.js'
const {clamp,smootherstep:glide}=MathUtils,UP=new Vector3(0,1,0),X=new Vector3(1,0,0)
// Of the length of a leg: standing, the knee keeps about 10 degrees.
const EASY=.996
const FOLD=42*Math.PI/180 // rad: the angle left inside the most folded knee
const spin=new Quaternion()

// Solves one leg to an ankle position and a foot orientation. The knee keeps the direction it
// has, turned by `twist`, or takes the one given as `front`.
export function leg(bones,s,ankle,foot,twist,front){
  const T=bones['Thigh'+s],S=bones['Shin'+s],F=bones['Foot'+s],hip=at(T),l1=hip.distanceTo(at(S)),l2=at(S).distanceTo(at(F))
  const line=ankle.clone().sub(hip),n=reach(line.length(),l1+l2,EASY*(l1+l2));line.normalize()
  const pole=front??new Vector3(0,0,1).applyQuaternion(world(T)).applyQuaternion(spin.setFromAxisAngle(UP,twist))
  pole.addScaledVector(line,-pole.dot(line)).normalize()
  // A well bent leg keeps its knee where it is; the thigh's own front points up when it is level and says nothing.
  if(!front){
    const bent=at(S).sub(hip);bent.addScaledVector(line,-bent.dot(line))
    const w=clamp((bent.length()-.15)/.07,0,1);if(w)pole.multiplyScalar(1-w).addScaledVector(bent.normalize(),w).normalize()
  }
  const c=clamp((l1*l1+n*n-l2*l2)/(2*l1*n),-1,1)
  const knee=line.clone().multiplyScalar(l1*c).addScaledVector(pole,l1*Math.sqrt(1-c*c)),shin=line.clone().multiplyScalar(n).sub(knee)
  turnTo(T,limb(knee,pole,new Quaternion()));turnTo(S,limb(shin,pole,new Quaternion()));turnTo(F,foot)
}

export function createStance(bones,actor){
  // off, yaw, flat: what the stance adds to the matcher's foot, position and heading, and how much
  // of the sole it sets down. t: progress of a step of its own, below 0 with the foot down.
  const feet=['L','R'].map(s=>({
    s,side:s==='L'?'left':'right',level:world(actor).invert().multiply(world(bones['Foot'+s])),ankleY:at(bones['Foot'+s]).y-at(actor).y,
    off:new Vector3(),yaw:0,flat:0,t:-1,from:new Vector3(),goal:new Vector3(),want:new Vector3(),start:0,end:0,low:0,lift:0,pitch:0,
  }))
  // `pelvis`: where it is before she leans into the weapon, set by the caller. The
  // feet go by its average, so breathing and swaying move no foot.
  const mean=new Vector3(),home=new Vector3(),pelvis=new Vector3();let known=false
  // Whether the feet are where the stance asks, and the stance that was asked last.
  let settled=false,asked=null
  // How far the pelvis comes down for the legs to reach, how much it rises in a steady walk, and how steady that is.
  const sink={x:0,v:0};let liftHip=0,walk=0
  // lean: which way the weight goes during a step, 1 to her left. steps: taken so far.
  const state={lean:0,steps:0}
  const heading=q=>{const d=new Vector3(0,0,1).applyQuaternion(q);return Math.atan2(d.x,d.z)}

  // `stance`: each foot from under the pelvis in her heading, to the left,
  // ahead, and toes to the left, in metres and radians, or nothing to stand as
  // the matcher does. `down`: which feet the matcher keeps on the floor.
  // `going`: she walks, so the only steps are the matcher's. `body`: the matcher's
  // state, with `feet` null and lowBlend, lowPlant when crouched.
  function place(dt,stance,down,going,body,aim=0){
    api.target=stance
    if(body?.turning){
      for(const f of feet){if(f.down&&!down[f.side])state.steps++;f.down=down[f.side]}
      return
    }
    const ahead=new Vector3(0,0,1).applyQuaternion(world(actor))
    read(dt,stance,down,going,Math.atan2(ahead.x,ahead.z))
    if(stance!==asked){asked=stance;settled=false}
    // Crouched the matcher's locks step the feet into the base, and the offsets ride along in those steps.
    if((stance||!going)&&!(body&&body.feet===null)&&feet.every(f=>f.down&&f.t<0))startStep()
    if(body?.lowPlant)sink.x=sink.v=liftHip=0 // crouch.js already keeps the height of the hips
    let lean=0
    for(const f of feet)lean=move(f,dt,stance,down,going,body)??lean
    const low=lower(dt,ahead,body,aim)
    if(Math.abs(low)>1e-4){bones.Hips.position.y-=low;bones.Hips.updateMatrixWorld(true)}
    for(const f of feet)if(f.twist||Math.abs(low)>1e-4)leg(bones,f.s,f.ankle,f.foot,f.twist)
    state.lean=Math.abs(lean-state.lean)<1e-3?lean:lean+(state.lean-lean)*Math.exp(-dt/.05)
  }

  // Where each foot is and how far it is from where the stance wants it.
  function read(dt,stance,down,going,facing){
    const under=at(actor)
    home.copy(pelvis).sub(under).applyAxisAngle(UP,-facing)
    if(known&&!going)mean.lerp(home,lag(dt,.6));else mean.copy(home)
    known=true
    under.add(home.copy(mean).applyAxisAngle(UP,facing))
    for(const f of feet){
      f.ankle=at(bones['Foot'+f.s]);f.foot=world(bones['Foot'+f.s]);f.down=down[f.side]
      if(!stance){f.want.set(0,0,0);f.face=0;continue}
      const [x,z,yaw]=stance[f.s]
      f.want=new Vector3(x,0,z).applyAxisAngle(UP,facing).add(under).sub(f.ankle).setY(0)
      f.face=wrap(yaw+facing-heading(f.foot))
    }
  }
  // One foot at a time, the one furthest from its place.
  function startStep(){
    const far=f=>f.want.distanceTo(f.off)+Math.abs(wrap(f.face-f.yaw))*.12,f=far(feet[0])>=far(feet[1])?feet[0]:feet[1]
    if(far(f)<=.05)settled=true
    else if(!settled||far(f)>.09){
      settled=false;f.t=0;f.low=f.flat;f.from.copy(f.off);f.goal.copy(f.want);f.start=f.yaw;f.end=f.face
      f.time=clamp(.23+.5*f.goal.distanceTo(f.from),.28,.45);state.steps++
    }
  }

  // Moves what the stance adds to one foot, and the foot by it. Returns which way the weight goes while it steps.
  function move(f,dt,stance,down,going,body){
    let lean
    const flat=stance?1:0
    // As low supports take the load, hand over the shooting stance once,
    // or centimetres would be lost on the first swing.
    if(body?.lowPlant||body?.lowBlend){
      const keep=body.lowPlant?0:1-body.lowBlend
      f.off.multiplyScalar(keep);f.yaw*=keep;f.flat*=keep
      f.t=-1
    }
    if(!f.down)f.t=-1
    // A step cut short by the matcher's own comes down, it does not drop.
    const ease=Math.exp(-dt/.05);let lift=f.lift*ease,pitch=f.pitch*ease;if(lift<1e-4)lift=pitch=0
    if(f.t>=0){
      // In the air it still goes after a place that moves.
      const k=lag(dt,.06);f.goal.lerp(f.want,k);f.end+=wrap(f.face-f.end)*k
      f.t+=dt/f.time;const u=Math.min(1,f.t),go=glide(u,.12,.94),gone=f.goal.distanceTo(f.from)
      f.off.lerpVectors(f.from,f.goal,go);f.yaw=f.start+wrap(f.end-f.start)*go;f.flat=f.low+(flat-f.low)*go
      // Heel up first, then flat down.
      lift=(.022+.06*gone)*Math.sin(Math.PI*u)**1.5
      pitch=.3*Math.min(1,gone/.2)*Math.sin(Math.PI*Math.min(1,u*1.3))*Math.sin(Math.PI*u)
      lean=(f.s==='L'?-1:1)*Math.sin(Math.PI*u);if(u>=1)f.t=-1
    }else if(!f.down){
      // A running heel can still be 35 cm up when the firing stance is
      // requested. Let it swing through, then guide it onto the floor.
      const settle=stance&&going?1-glide(f.ankle.y-at(actor).y-f.ankleY,.04,.31):1
      // The higher the toes, the faster; crouched steps are low.
      const height=body?.feet===null?1:clamp((at(bones['Toe'+f.s]).y-.03)/.05,.06,1)
      const k=1-Math.exp(-dt/.06*settle*height)
      f.off.lerp(f.want,k);f.yaw+=wrap(f.face-f.yaw)*k;f.flat+=(flat-f.flat)*k
    }else if(!stance&&f.yaw){
      // Walking off, a foot still on the floor turns straight about its ball.
      const ball=bones['Toe'+f.s].position.clone().applyQuaternion(f.foot),was=ball.clone().applyAxisAngle(UP,f.yaw),fade=Math.exp(-dt/.09)
      f.yaw*=fade;f.off.add(was.sub(ball.applyAxisAngle(UP,f.yaw)));f.flat*=fade
    }
    f.lift=lift;f.pitch=pitch;f.twist=0;if(lift>.004)down[f.side]=false
    if(f.off.lengthSq()<1e-8&&Math.abs(f.yaw)<1e-4&&f.flat<1e-3&&!lift)return lean
    if(f.flat){
      // Standing to shoot the whole sole is down, turned about the ball.
      const toe=bones['Toe'+f.s].position,sole=spin.setFromAxisAngle(UP,heading(f.foot)-heading(f.level)).clone().multiply(f.level)
      const to=f.ankle.clone().add(toe.clone().applyQuaternion(f.foot)).sub(toe.clone().applyQuaternion(sole)).setY(at(actor).y+f.ankleY)
      f.ankle.lerp(to,f.flat);f.foot.slerp(sole,f.flat)
    }
    f.foot.premultiply(spin.setFromAxisAngle(UP,f.yaw))
    if(pitch)f.foot.premultiply(spin.setFromAxisAngle(X.clone().applyQuaternion(f.foot),pitch))
    f.ankle.add(f.off).addScaledVector(UP,lift+.11*Math.sin(pitch));f.twist=f.yaw*.7||1e-6
    return lean
  }

  // How far the pelvis has to come down.
  function lower(dt,ahead,body,aim){
    const thigh=f=>at(bones['Thigh'+f.s])
    const lengths=f=>[thigh(f).distanceTo(at(bones['Shin'+f.s])),at(bones['Shin'+f.s]).distanceTo(at(bones['Foot'+f.s]))]
    // Feet apart, it comes down until the longer leg still has its knee bent,
    // where the foot is and already for where its step will land.
    let need=0
    if(feet.some(f=>f.twist))for(const f of feet)for(const on of f.t<0?[null]:[f.off,f.goal]){
      const hip=thigh(f),[l1,l2]=lengths(f),most=EASY*(l1+l2),sole=home.copy(f.ankle)
      if(on)sole.add(on).sub(f.off).y=at(actor).y+f.ankleY
      const flat=Math.hypot(hip.x-sole.x,hip.z-sole.z);need=Math.max(need,hip.y-sole.y-Math.sqrt(Math.max(0,most*most-flat*flat)))
    }
    settle(sink,Math.min(need,.06),.07,dt)
    // Control stance flexion on a forward walk. With the feet fixed, the
    // straighter leg sets how far the pelvis can rise through load transfer.
    const forward=body?body.vz*ahead.z+body.vx*ahead.x:0
    const steady=body&&glide(forward,.55,1)*(1-glide(body.speed,1.55,2))*(1-glide(Math.abs(body.speed-body.want),.2,.6))||0
    walk+=(steady-walk)*lag(dt,.13)
    let lift=0
    if(walk>.001){
      // Leave room for the lag at contact (about 1 degree).
      const flex=(15.5+13.5*glide(aim,0,1))*Math.PI/180
      let room=.04
      for(const f of feet){
        const a=bones['Shin'+f.s].position.length(),b=bones['Foot'+f.s].position.length(),d=thigh(f).sub(f.ankle)
        const rise=Math.sqrt(Math.max(0,a*a+b*b+2*a*b*Math.cos(flex)-d.x*d.x-d.z*d.z))-d.y
        room-=.004*Math.log1p(Math.exp((room-rise)/.004))
      }
      lift=walk*.003*Math.log1p(Math.exp(room/.003))
    }
    liftHip+=(lift-liftHip)*lag(dt,.009)
    let low=Math.max(0,sink.x)-liftHip
    // Deep down, with a foot lifted in a step, a knee can fold no further and the pelvis gives way upwards.
    for(const f of feet){
      const hip=thigh(f),[l1,l2]=lengths(f),least=Math.sqrt(l1*l1+l2*l2-2*l1*l2*Math.cos(FOLD))
      const flat=Math.hypot(hip.x-f.ankle.x,hip.z-f.ankle.z),up=Math.sqrt(Math.max(0,least*least-flat*flat))-(hip.y-low-f.ankle.y)
      if(up>0)low-=up
    }
    return low
  }
  function reset(){
    for(const f of feet){f.off.set(0,0,0);f.yaw=f.lift=f.pitch=f.flat=0;f.t=-1}
    known=settled=false;walk=liftHip=sink.x=sink.v=0;state.lean=state.steps=0
  }
  const api={place,reset,state,feet,pelvis,target:null}
  return api
}

// Solve both legs from the same pelvis height. Reserve a few degrees of
// support flexion before IK, including the next heel about to touch down.
export function placeTurn(bones,feet,hip,heading,lean,mix){
  const H=bones.Hips,prev=at(H)
  const along=new Vector3(Math.sin(heading),0,Math.cos(heading))
  const upright=new Vector3(0,1,0).applyQuaternion(world(H))
  const roll=Math.asin(clamp(upright.dot(new Vector3(-along.z,0,along.x)),-1,1))
  turnTo(H,world(H).premultiply(spin.setFromAxisAngle(along,(-.43*lean-roll)*mix)))
  for(const {s,lock} of feet){
    const root=at(bones['Thigh'+s]).sub(prev)
    const leg=(bones['Shin'+s].position.length()+bones['Foot'+s].position.length())*.99
    const dx=hip.x+root.x-lock.goal.x,dz=hip.z+root.z-lock.goal.z
    const high=lock.goal.y-root.y+Math.sqrt(Math.max(.16,leg*leg-dx*dx-dz*dz))
    hip.y-=.006*Math.log1p(Math.exp((hip.y-high)/.006))
  }
  H.position.add(hip.sub(prev).applyQuaternion(world(H.parent).invert()));H.updateMatrixWorld(true)
  for(const {s,side,y,lock} of feet){
    const angle=heading+clamp(.68*wrap(y-heading)+side*.07,-.7,.7)
    const pole=new Vector3(Math.sin(angle),0,Math.cos(angle))
    leg(bones,s,lock.goal,lock.flat,0,pole)
    const toe=bones['Toe'+s]
    toe.quaternion.setFromAxisAngle(X,-Math.min(.8,lock.bend));toe.updateMatrixWorld(true)
  }
}
