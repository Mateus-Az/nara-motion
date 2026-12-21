// What the player asks, turned into what a body can do, and where that leads: a
// velocity and a heading on springs (`sim`) that the played take is kept close to.
import {clamp,wrap,lag} from './maths.js'
import {hz,horizon} from './format.js'
import {grip,fastestLow} from './pace.js'
import {deceleration} from './braking.js'

const FACING=.28 // s: half-life of the heading
const HARD=.04 // s: half-life of the velocity in a reversal, which has a course of its own
const LEAP=.4 // rad: a direction that changes by more in one frame is a key, not a mouse

// Critically damped velocity spring with its closed-form travelled distance.
// A negative half is the time left under constant deceleration.
function spring(v,a,goal,half,t){
  if(half<0){
    const h=Math.min(t,-half),dv=v*h/half
    return {v:v+dv,a:h<t?0:v/half,x:(v+dv*.5)*h}
  }
  const y=2*Math.LN2/half,j0=v-goal,j1=a+j0*y,e=Math.exp(-y*t)
  return {v:e*(j0+j1*t)+goal,a:e*(a-j1*y*t),x:e*(-j1/(y*y)+(-j0-j1*t)/y)+j1/(y*y)+j0/y+goal*t}
}
// The heading and its rate, one step of a critically damped spring towards a goal.
function turnTo(goal,yaw,rate,dt){
  const y=2*Math.LN2/FACING,gap=wrap(goal-yaw),e=Math.exp(-y*dt),j=gap*y-rate
  return [goal-e*(gap+j*dt),e*(rate+j*y*dt)]
}
const rotate=(x,z,angle)=>[x*Math.cos(angle)+z*Math.sin(angle),z*Math.cos(angle)-x*Math.sin(angle)]

export function createCommand(state,sim){
  const command={
    x:0,z:0,goal:0,facing:0,     // velocity asked for, its size, and the heading, as a body can follow them
    going:false,changed:false,   // a direction is held; the command changed in this frame
    fresh:9,                     // seconds since it changed
    turning:0,sideHeld:9,        // rad/s at which it swings, and for how long to that side
    bend:0,from:1,               // turn and speed she had when the direction was let go
    reversal:null,rebound:0,     // a reversal under way, and seconds in which it still shows
    low:false,
  }
  let way=NaN,wayRate=0,owed=0,rested=0,asked=0,askedFace,aslant=0,aim=0,bendSide=0,lastX=0,lastZ=0

  // A heading that turns no faster than feet can, and slower steps while she is behind.
  // A key is a decision and goes through whole; a command that swings is followed.
  function steer(dt,x,z,face){
    const speed=Math.hypot(x,z),ask=face??(speed>.1?Math.atan2(x,z):NaN)
    if(Number.isNaN(ask)){way=NaN;wayRate=0;return [x,z,face]}
    const leap=Number.isNaN(way)||(face===undefined)!==(askedFace===undefined)||Math.abs(wrap(ask-asked))>LEAP
    // A mouse that keeps turning keeps its side: the shorter way round is only taken once it rests.
    const swing=wrap(ask-asked)
    owed=leap?0:owed+swing;rested=Math.abs(swing)>.5*dt?0:rested+dt;if(rested>.12)owed=wrap(owed)
    asked=ask;askedFace=face
    if(leap){way=ask;wayRate=0;return [x,z,face]}
    const most=face!==undefined&&Math.abs(owed)>.78?7:Math.min(4,grip/Math.max(1.5,state.speed)),jerk=25*dt
    wayRate+=clamp(clamp(owed/.12,-most,most)-wayRate,-jerk,jerk)
    way=wrap(way+wayRate*dt);owed-=wayRate*dt
    const slow=face===undefined?clamp(1-(Math.abs(owed)-.35)*.45,.35,1):1
    const c=Math.cos(wrap(way-ask))*slow,s=Math.sin(wrap(way-ask))*slow
    if(face===undefined)return [x*c+z*s,z*c-x*s,undefined]
    // No side-stepping take fits a sight held ahead: walking sideways the pelvis turns half way
    // to the path and the chest stays on the target. Crouched there are takes for it.
    const across=speed>.1?wrap(Math.atan2(x,z)-face):0
    const wide=clamp((32-Math.abs(Math.abs(across)*57.3-90))/15,0,1)*clamp((speed-.3)/.15,0,1)*(command.low?0:1)
    aslant+=(Math.sign(across)*wide*Math.PI/4-aslant)*lag(dt,.18)
    return [x*c+z*s,z*c-x*s,way+aslant]
  }

  // Reads the command of this frame. `arc`: a running turn that steers by itself.
  function read(dt,x,z,face,arc,low){
    command.low=low
    if(arc){[x,z]=arc.command;way=NaN;wayRate=owed=0}
    else [x,z,face]=steer(dt,x,z,face)
    state.want=Math.hypot(x,z)
    let goal=Math.hypot(x,z)
    const facing=face??(goal>.1?Math.atan2(x,z):sim.yaw)
    const cap=k=>{x*=k;z*=k}
    // The arc has already budgeted its sideways acceleration.
    if(!arc&&goal>.1){const k=Math.min(1,grip/(goal*Math.abs(command.turning)+1e-6));cap(k);goal*=k}
    command.sideHeld+=dt
    if(Math.abs(command.turning)>.3){if(command.turning*bendSide<0)command.sideHeld=0;bendSide=Math.sign(command.turning)}
    // A command that swings steadily is expected to go on swinging; a flick is not.
    const swung=wrap(facing-aim)/dt
    command.turning+=((Math.abs(swung)<9&&goal>.3?swung:0)-command.turning)*lag(dt,.06);aim=facing
    if(low&&goal>fastestLow){cap(fastestLow/goal);goal=fastestLow}
    Object.assign(command,{x,z,goal,facing})
  }

  // The bigger the change asked, the longer it takes: near constant push and braking,
  // as bodies do, whatever the speed.
  function half(x,z,vx,vz){
    // A sprint must shed speed before the first fully flexed support.
    if(command.low&&Math.hypot(vx,vz)>1.8&&Math.hypot(x,z)>0)return .125
    // On a stop the body brakes at a constant rate (weight.js); the prediction brakes the same.
    if(!x&&!z&&command.from>2&&Math.abs(command.bend)<.1)return -Math.max(.001,Math.hypot(vx,vz))/deceleration(command.from)
    return Math.max(x||z?.2:.16,.51*Math.hypot(x-vx,z-vz)/(x||z?6:5))
  }
  // Told to stop inside a bend, she does not fall out of it: the turn dies together with the speed.
  const curl=(vx,vz,dt)=>command.bend*Math.min(1,Math.hypot(vx,vz)/command.from)*dt

  // Going back the way she came is one event: the same constant push through zero
  // and out again that weight.js gives the body.
  function startReversal(x,z){
    const v=Math.hypot(sim.vx,sim.vz),goal=Math.hypot(x,z)
    if(goal<.5||v<.8||(x*sim.vx+z*sim.vz)/(goal*v)>-.34)return null
    const zero=.26+.25*clamp((v-1.3)/3.3,0,1)
    return {v,x:sim.vx/v,z:sim.vz/v,t:0,zero,end:zero+.45}
  }
  function reversalVelocity(r,t,x,z){
    const goal=Math.hypot(x,z)||1,s=t<r.zero?r.v*(1-t/r.zero):-Math.min(goal,(t-r.zero)*6)
    return s>0?[r.x*s,r.z*s]:[-x/goal*s,-z/goal*s]
  }

  // Moves `sim` one step. `other`: the moment calls for another kind of take, which
  // counts as a change of command.
  function step(dt,other){
    const {x,z,goal}=command
    command.changed=other||Math.hypot(x-lastX,z-lastZ)>Math.max(.35,.14*goal);lastX=x;lastZ=z
    command.going=goal>.1
    command.rebound=Math.max(0,command.rebound-dt)
    let r=command.reversal
    if(command.changed){r=startReversal(x,z);if(r)command.rebound=1.2}
    else if(r&&(r.t+=dt)>r.end)r=null
    command.reversal=r
    if(command.going){command.bend=command.turning;command.from=Math.max(.5,Math.hypot(sim.vx,sim.vz))}
    else{
      const g=curl(sim.vx,sim.vz,dt)
      ;[sim.vx,sim.vz]=rotate(sim.vx,sim.vz,g);[sim.ax,sim.az]=rotate(sim.ax,sim.az,g)
      command.facing+=g/dt*.4
    }
    const [tx,tz]=r?reversalVelocity(r,r.t+.06,x,z):[x,z],h=r?HARD:half(x,z,sim.vx,sim.vz)
    const sx=spring(sim.vx,sim.ax,tx,h,dt),sz=spring(sim.vz,sim.az,tz,h,dt)
    Object.assign(sim,{vx:sx.v,ax:sx.a,x:sim.x+sx.x,vz:sz.v,az:sz.a,z:sim.z+sz.x})
    ;[sim.yaw,sim.w]=turnTo(command.facing,sim.yaw,sim.w,dt)
    command.fresh=command.changed?0:command.fresh+dt
  }

  // Writes the path ahead into a query, with the command still turning as it has been turning.
  function predict(query){
    const {x,z,facing,going,turning,reversal:r}=command,c=Math.cos(state.yaw),s=Math.sin(state.yaw),h=2/hz
    let {vx,vz,ax,az,yaw,w}=sim,x0=sim.x-state.x,z0=sim.z-state.z,bent=0,g=0
    for(let f=2;f<=horizon[2];f+=2){
      if(going)bent+=turning*Math.exp(-f/hz/2)*h
      else{const g=curl(vx,vz,h);[vx,vz]=rotate(vx,vz,g);[ax,az]=rotate(ax,az,g);bent+=g}
      const back=r&&r.t+f/hz<r.end,cb=Math.cos(bent),sb=Math.sin(bent)
      const [tx,tz]=back?reversalVelocity(r,r.t+f/hz,x,z):[x*cb+z*sb,z*cb-x*sb]
      const q=back?HARD:half(tx,tz,vx,vz),sx=spring(vx,ax,tx,q,h),sz=spring(vz,az,tz,q,h)
      x0+=sx.x;z0+=sz.x;vx=sx.v;ax=sx.a;vz=sz.v;az=sz.a
      ;[yaw,w]=turnTo(facing+bent,yaw,w,h)
      if(f<horizon[g]-1)continue
      query[15+g*2]=x0*c-z0*s;query[16+g*2]=x0*s+z0*c
      query[21+g*2]=Math.sin(yaw-state.yaw);query[22+g*2]=Math.cos(yaw-state.yaw);g++
    }
  }
  function reset(yaw){
    way=NaN;askedFace=undefined;aim=yaw;wayRate=aslant=bendSide=lastX=lastZ=0
    Object.assign(command,{reversal:null,rebound:0,sideHeld:9,turning:0,bend:0})
  }
  return Object.assign(command,{read,step,predict,curl,reset})
}
