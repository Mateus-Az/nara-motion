// The feet of the crouched walk. A matched step can end in mid-flight, so the loaded
// ball is kept in the world until its partner lands, also through a change of take.
import {Vector3,Quaternion,MathUtils} from 'three'
import {wrap} from './maths.js'
const {clamp,smoothstep:smooth,smootherstep:ease,lerp}=MathUtils
// Scaled barefoot ankle to metatarsal. The boot sole and the barefoot
// ball differ in both directions, particularly on the trailing toes.
const barefoot=new Vector3(0,-.0703,.1331)
const Y=new Vector3(0,1,0),X=new Vector3(1,0,0)
const at=(yaw,out,ahead)=>new Vector3(out,0,ahead).applyAxisAngle(Y,yaw)

export function createSupports(state){
  const feet=['L','R'].map((s,i)=>({s,i,side:i?-1:1,on:true,at:new Vector3(),goal:new Vector3(),flat:new Quaternion(),yaw:0}))
  let active=false,first,lead,next,air,wait,yaw,spin,pace,offset,sway
  function reset(){
    active=false;air=null;wait=spin=pace=offset=sway=0
  }
  function start(locks,armed,initial){
    active=true;first=true;yaw=state.yaw
    for(const f of feet){
      const l=(initial?.feet??locks)[f.i],toe=at(0,0,1).applyQuaternion(l.flat)
      f.at.copy(barefoot).applyQuaternion(l.flat).add(l.goal).setY(0)
      f.yaw=Math.atan2(toe.x,toe.z);f.on=true;f.lift=0;f.pitch=0
    }
    const delta=feet[0].at.clone().sub(feet[1].at)
    lead=(armed||delta.dot(at(yaw,0,1))>=0)?0:1
    next=1-lead
    if(state.speed>.24){
      pace=smooth(state.speed,.06,.83)
      // Inherit the actor's unloaded leg on a moving C.
      next=locks[0].on!==locks[1].on?+locks[0].on:+(delta.x*state.vx+delta.z*state.vz>0)
    }
  }
  function update(dt,locks,ball,armed,gx,gz,initial){
    if(!active)start(locks,armed,initial)
    const {x,z,vx,vz,speed}=state,center=new Vector3(x,0,z)
    const smoothBy=t=>1-Math.exp(-dt/t)
    spin+=(wrap(state.yaw-yaw)/dt-spin)*smoothBy(.085);yaw=state.yaw
    const demand=Math.hypot(gx,gz),walking=demand>.1||speed>.34
    // On release the high bank can ask for a sprint immediately. Predict
    // with the actual speed until the legs can lengthen their stride.
    if(demand>1.8&&demand>speed){
      const scale=Math.max(1.8,speed)/demand
      gx*=scale;gz*=scale
    }
    const across=at(yaw,1,0),forward=at(yaw,0,1)
    const lateral=Math.abs(vx*across.x+vz*across.z)
    // A half stride is about 52 cm. Shorten lateral steps so neither
    // swinging ankle needs to pass through the planted shin.
    const side=smooth(lateral,.18,.86)
    const braking=smooth(speed,1.85,3.3)
    const period=clamp(.55/Math.max(.9,Math.min(1.8,demand),speed)-side*.226,.315-.045*side-.045*braking,.54)
    pace+=(smooth(speed,.06,.83)-pace)*smoothBy(.13)
    const base=(f,horizon)=>{
      const a=yaw+clamp(spin*horizon,-.39,.39)
      const still=(f.i===lead ? .33 : -.27)*(1-.35*smooth(Math.abs(spin),.2,1.1))
      const out=(.133+.065*side)*f.side
      const p=at(a,out,lerp(still,.135+.055*side*f.side,pace)).add(center)
      // Integrate the predicted velocity, including the braking step.
      const time=Math.min(horizon,.22-.13*braking)
      p.x+=clamp(vx*time+gx*(horizon-time),-.83,.83)
      p.z+=clamp(vz*time+gz*(horizon-time),-.83,.83)
      const width=p.clone().sub(feet[1-f.i].at).dot(across)*f.side
      if(width<.16)p.addScaledVector(across,(.16-width)*f.side)
      return {p,y:a+f.side*(.135+.085*(1-pace)*(f.i===lead?0:1))}
    }
    wait-=dt
    if(!air&&wait<=0){
      const reach=f=>{
        const {p,y}=base(f,.22)
        return p.distanceTo(f.at)+.12*Math.abs(wrap(y-f.yaw))
      }
      if(!walking){
        const d=feet.map(reach)
        if(d[next]<.065||d[1-next]>d[next]+.1)next=1-next
      }
      const f=feet[next],gap=reach(f)
      if(walking||gap>.068){
        let duration=walking?Math.max(.245,period-.019):clamp(.21+.34*gap,.235,.34)
        // A moving entry usually starts halfway through a step. Remaining
        // stance time comes from how far the loaded ball has already passed.
        if(first&&walking&&speed>.35){
          const loaded=feet[1-next].at.clone().sub(center)
          const left=(loaded.x*vx+loaded.z*vz)/speed+.18
          duration=clamp(left/speed,.075,duration)
        }
        first=false
        air={f,t:0,pitch:f.pitch,duration,period,from:f.at.clone(),yaw:f.yaw,travel:walking}
        next=1-next
      }
    }
    if(air){
      const {f,from,duration,travel}=air
      air.t+=dt
      const t=clamp(air.t/duration,0,1),u=lerp(smooth(t,0,1),ease(t,0,1),.44)
      // Replan from the command early, commit to the landing before contact.
      const h=duration-air.t+(travel ? .5*air.period+.02-.04*braking : .105)
      const {p,y}=base(f,Math.max(0,h))
      const follow=air.to?smoothBy(.064)*(1-smooth(t,.52,.92)):1
      if(!air.to){air.to=p;air.velocity=new Vector3()}
      // The next command can move the predicted landing, never the foot
      // itself. Turn changes into an approach velocity before touching down.
      const delta=p.clone().sub(air.to).multiplyScalar(follow/dt)
      air.velocity.lerp(delta,smoothBy(.045))
      air.to.addScaledVector(air.velocity,dt*(1-smooth(t,.68,.97)))
      air.face??=y;air.face+=wrap(y-air.face)*follow
      f.at.lerpVectors(from,air.to,u);f.yaw=air.yaw+wrap(air.face-air.yaw)*u
      const arc=16*t*t*(1-t)*(1-t)
      f.at.addScaledVector(across,.023*f.side*arc)
      f.lift=arc*(travel ? .042-.018*smooth(speed,1.4,2) : .035)
      f.on=t>=1
      if(f.on){air=null;wait=travel ? .025 : .038}
    }
    // Weight and arms change sides with the actual supports, never with the
    // identity of the source clip.
    const span=feet[0].at.clone().sub(feet[1].at).dot(forward)
    offset+=(clamp(span/.52,-1,1)-offset)*smoothBy(.048)
    sway+=((air?-air.f.side*Math.sin(Math.PI*air.t/air.duration):0)-sway)*smoothBy(.08)
    for(const f of feet){
      const behind=center.clone().sub(f.at).dot(forward)
      // Roll over the ball. Leave enough space under the swinging heel for
      // a fully flexed knee without driving the thigh up into the pelvis.
      const rolling=1.12*smooth(behind,-.22,.18)
      // A foot rolls only while loaded. In the air lower the heel over
      // the whole swing, rather than as the ankle races past the hip.
      const t=air?.f===f?air.t/air.duration:0
      const rem=t?air.duration-air.t:0
      const landing=t?center.clone().sub(air.to).dot(forward)+(vx*forward.x+vz*forward.z)*rem:behind
      const land=1.12*smooth(landing,-.22,.18)
      const pitch=t&&air.travel?lerp(air.pitch,land,ease(t,0,.9)):rolling
      f.pitch+=(pitch-f.pitch)*smoothBy(.034)
      const angle=yaw+f.side*.14
      const head=angle+.122*Math.tanh(wrap(f.yaw-angle)/.122)
      f.flat.setFromAxisAngle(Y,head).multiply(new Quaternion().setFromAxisAngle(X,f.pitch))
      f.goal.copy(barefoot).applyQuaternion(f.flat).negate().add(f.at)
      // During toe-off the ends of the toes bear the load once the
      // metatarsal reaches the toe joint's extension limit.
      f.goal.y+=-ball.y+barefoot.y+.003+f.lift+.019*smooth(f.pitch,.65,1.22)
    }
  }
  return {feet,reset,update,
    get lead(){return lead},get turning(){return smooth(Math.abs(spin),.1,1)},
    get swing(){return offset*pace},get shift(){return sway}}
}
