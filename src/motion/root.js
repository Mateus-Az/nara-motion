// Where the body is on the floor and which way it faces. The take owns the travel;
// corrections towards the command are hidden inside existing movement, never a glide at rest.
import {Quaternion,Vector3} from 'three'
import {hz,featureCount} from './format.js'
import {clamp,wrap,lag} from './maths.js'

const WAIST=1.4 // rad: how far the chest may turn from the hips before they are carried along
const LEASH=.22 // m: how far the command's own path may run ahead of the body
const up=new Vector3(0,1,0),turned=new Quaternion()

export function createRoot({library,state,sim,command,choice,locks,weight,crouch}){
  const {end,feature}=library
  // sight: how far the upper body is turned from the hips, towards what she looks at.
  const root={sight:0}
  let swingX=0,swingZ=0,swayX=0,swayZ=0,haulX=0,haulZ=0,sighted=0
  // Drops the corrections: something else has the body.
  const settle=()=>{swingX=swingZ=haulX=haulZ=swayX=swayZ=0}
  const shift=(x,z)=>{state.x+=x;state.z+=z;sim.x+=x;sim.z+=z}

  // She turns about the foot that carries her, not about a point in the air.
  function turn(angle){
    let x=0,z=0,n=0;const held=locks.some(l=>l.on)
    for(const l of locks)if(held?l.on:l.down){const p=l.on?l.at:l.last;x+=p.x;z+=p.z;n++}
    // Crouched she turns about the pelvis and the feet step round it.
    state.yaw+=angle;if(!n||command.low)return
    x/=n;z/=n;const c=Math.cos(angle),s=Math.sin(angle),a=state.x-x,b=state.z-z
    swingX+=x+a*c+b*s-state.x;swingZ+=z+b*c-a*s-state.z
  }
  // The planted foot is the fixed point: when the pose wants it elsewhere, the body goes to it.
  function haul(dt){
    let x=0,z=0,n=0;for(const l of locks)if(l.on&&!l.step){x+=l.shift.x;z+=l.shift.z;n++}
    if(!n||state.speed<.2||command.reversal)n=0,x=0,z=0 // braking and reversing, weight.js has the body
    // The centre of the turn goes from foot to foot with the weight, not in one frame.
    const ease=lag(dt,.05);swayX+=(swingX/dt-swayX)*ease;swayZ+=(swingZ/dt-swayZ)*ease;swingX=swingZ=0
    shift(swayX*dt,swayZ*dt)
    const most=.8,k=n?lag(dt,.12)/n/dt:0,d=Math.hypot(x*k,z*k),c=d>most?most/d:1,e=lag(dt,.04)
    haulX+=(x*k*c-haulX)*e;haulZ+=(z*k*c-haulZ)*e
    shift(haulX*dt,haulZ*dt)
  }

  // Moves the body one step and returns its speed.
  // `travel`: how the take moves (left, ahead, yaw rate). `wall`: one she stands in front of.
  // `frame`: how far into its take an event is.
  function step(dt,i,travel,{acting,wall,frame}){
    const {turning,going,low}=command,{follow}=choice,[left,ahead,yawRate]=travel
    const c=Math.cos(state.yaw),s=Math.sin(state.yaw)
    let vx=left*c+ahead*s,vz=ahead*c-left*s
    if(!acting){
      // The first support is the foot left behind by the incoming take.
      const next=Math.min(end[i]-1,i+Math.round(.36*hz))*featureCount,first=feature[next+2]<feature[next+5]?1:-1
      // Sent back while she keeps facing one way, she steps back: the pivot of a run is for turning round.
      if(!command.faced||!command.reversal)[vx,vz]=weight.brake(dt,command.x,command.z,vx,vz,sim.w,going?turning:command.bend,first)
    }
    // Low travel follows the same spring as the prediction, so a change in playback
    // rate cannot multiply the velocity.
    if(low||crouch.down){const mix=low?1:crouch.blend;vx+=(sim.vx-vx)*mix;vz+=(sim.vz-vz)*mix}
    let speed=Math.hypot(vx,vz)
    if(follow){
      const [,,bend]=choice.usual
      state.x+=vx*dt;state.z+=vz*dt;state.yaw+=yawRate*dt
      turn(clamp(turning-bend+choice.course/.2,-1.6,1.6)*dt)
      Object.assign(sim,{x:state.x,z:state.z,yaw:state.yaw,w:turning})
    }else{
      const ex=sim.x-state.x,ez=sim.z-state.z,pull=lag(dt,.6),d=Math.hypot(ex,ez)*pull,most=(.15*speed+.02)*dt
      const k=d>0?Math.min(1,most/d)*pull:0
      state.x+=vx*dt+ex*k;state.z+=vz*dt+ez*k
    }
    if(acting?.vault){
      vz=acting.vault.move(state,frame,dt)??vz
      speed=Math.hypot(vx,vz)
    }else if(wall&&wall.side*vz>0&&wall.side*(wall.z-state.z)<wall.half+.55){
      sim.z=state.z=wall.z-wall.side*(wall.half+.55)
      sim.az=sim.vz=vz=0
      speed=Math.abs(vx)
    }
    const error=wrap(sim.yaw-state.yaw)
    // The view leads. Limit how far the pelvis can turn during a weight transfer.
    if(low)state.yaw+=clamp(error,-dt*3.2,dt*3.2)
    else if(!follow){
      state.yaw+=yawRate*dt
      const hurry=Math.max(0,Math.abs(root.sight)-.5),most=(.5*Math.abs(yawRate)+.35*speed+.1+9*hurry)*dt
      turn(clamp((hurry?error+Math.sign(root.sight)*hurry:error)*lag(dt,.2),-most,most))
    }
    if(acting)Object.assign(sim,{x:state.x,z:state.z,vx,vz,ax:0,az:0,yaw:state.yaw,w:yawRate}) // the take carries the root
    const gap=Math.hypot(sim.x-state.x,sim.z-state.z)
    if(gap>LEASH){const r=LEASH/gap;sim.x=state.x+(sim.x-state.x)*r;sim.z=state.z+(sim.z-state.z)*r}
    Object.assign(state,{speed,vx,vz})
    return speed
  }

  // The sight is on the target in the same frame: head, chest and weapon turn over the hips,
  // which follow with the feet. `eyes`: the heading asked for, or undefined.
  function look(dt,eyes){
    sighted+=((eyes===undefined?0:1)-sighted)*lag(dt,.05)
    // A flick cannot drag the planted legs round with the camera.
    if(state.turning&&eyes!==undefined){root.sight=wrap(eyes-state.yaw);state.sight=eyes;return}
    const over=eyes===undefined?root.sight:wrap(eyes-state.yaw)
    if(!command.low&&Math.abs(over)>WAIST){const g=over-Math.sign(over)*WAIST;turn(g);sim.yaw=wrap(sim.yaw+g)}
    root.sight=eyes===undefined?root.sight*Math.exp(-dt/.08):clamp(over,-WAIST,WAIST)*sighted
    state.sight=state.yaw+root.sight
  }
  // The model turns with the sight; the pelvis turns back by as much and stays over the feet.
  function face(hips){
    turned.setFromAxisAngle(up,-root.sight)
    hips.position.applyQuaternion(turned);hips.quaternion.premultiply(turned)
  }
  const still=()=>{swingX=swingZ=0}
  const reset=()=>{settle();root.sight=sighted=0}
  return Object.assign(root,{step,haul,settle,still,look,face,reset})
}
