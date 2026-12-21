// What the legs are doing, as the arms feel it.
import {at,deg,facing,q,smooth,turn,turnTo,v} from './math.js'

export function createStride({B,actor,mass}){
  const lean=q()
  // step: 1 once she walks. pace: 0 walking, 1 at a run. sway: which foot is ahead,
  // -1 to 1. sink: how far the landing presses the pelvis down. effort: how much of
  // a rifle run this is. own: 1 while the take playing was made for aiming.
  const s={speed:0,step:0,pace:0,sway:0,sink:0,effort:0,own:0,reset(){s.step=s.pace=s.sway=s.sink=s.effort=s.own=0},follow,read,leanOut}
  // Follows the step, not the small changes of speed within it.
  function follow(dt,speed){
    s.speed=speed
    s.step+=(smooth(speed,.2,.85)-s.step)*(1-Math.exp(-dt/.15))
    s.pace+=(smooth(speed,1,3.4)-s.pace)*(1-Math.exp(-dt/.16))
  }
  // Reads the free stride before either grip is solved. The pelvis sinks twice
  // per stride, the shoulders change sides once. `drive`: a rifle in both hands.
  function read(dt,drive){
    const k=1-Math.exp(-dt/.054)
    if(!drive&&s.effort===0)return
    const feet=at(B.FootL).sub(at(B.FootR)).applyQuaternion(facing(actor).invert())
    s.sway+=(Math.tanh(feet.z*1.85)-s.sway)*k
    s.sink+=(Math.tanh((mass.state.high-B.Hips.position.y)*24)-s.sink)*k
    s.effort+=((drive?smooth(s.speed,1.55,2.85):0)-s.effort)*(1-Math.exp(-dt/.15))
    if(!drive&&s.effort<.0001)s.effort=0
  }
  // Running with a weapon held low she leans into it; the trot of the takes is
  // upright. On top of that the trunk flexes with each landing. `held`: 0 to 1.
  // The sighted pose belongs to the aim.
  function leanOut(held,aim){
    const low=1-smooth(aim,0,1),by=deg(14)*s.pace*held*low
    if(by>1e-3){
      const side=v(1,0,0).applyQuaternion(facing(actor))
      for(const [n,part] of [['Spine',.55],['Chest',.45]])turnTo(B[n],lean.setFromAxisAngle(side,by*part).multiply(facing(B[n])))
    }
    const running=s.effort*held*low
    if(running>.001){
      const pitch=deg(9+7*s.sink)*running,yaw=deg(4+3*mass.state.breath)*s.sway*running
      const side=v(1,0,0).applyQuaternion(facing(actor))
      for(const [n,part] of [['Spine',.65],['Chest',.35]])
        turnTo(B[n],lean.setFromAxisAngle(side,pitch*part).premultiply(turn(0,yaw*part,0)).multiply(facing(B[n])))
    }
  }
  return s
}
