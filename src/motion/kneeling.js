// Down on the right knee to aim while crouched. The bearing points are in the world:
// +Z is forward at touchdown, +X is the support (left) side. The matched crouch keeps
// playing underneath.
import {Euler,MathUtils,Quaternion,Vector3} from 'three'
import {leg} from './stance.js'
import {wrap} from './maths.js'
import {at,world,turnTo} from './joints.js'
const {clamp,smootherstep:ease}=MathUtils
const v=(...xyz)=>new Vector3(...xyz),Y=v(0,1,0),X=v(1,0,0)
const turn=(yaw,pitch,roll=0)=>new Quaternion().setFromEuler(new Euler(pitch,yaw,roll,'YXZ'))
const duration=.45 // s: to go down or up
const turnLimit=.46 // rad: looking further round, she stands up to turn

export function createKneel(B,state){
  const thigh=B.ShinR.position.length(),shin=B.FootR.position.length()
  const feet=['L','R'].map(s=>({s,goal:v(),flat:new Quaternion(),at:v(),pole:v()}))
  // Measured on the fitted body: centre of the right knee with the pad
  // touching, ankle with toes tucked, ankle with the whole sole flat.
  const kneeY=.0816,tuckedY=.2125,flatY=.1165
  const side=.199,back=.15,rise=Math.sqrt(thigh*thigh-side*side-back*back)
  let phase,rate,heading,knee,ankle,front,look,spin,catching
  function reset(){
    phase=rate=spin=state.kneelRoom=state.kneel=0
    catching=false
  }
  function start(){
    heading=state.yaw;look=state.sight;spin=0
    // Behind the ball the heel comes up, the toes remain tucked. The joint
    // is a radius above the floor, plus the offset from boots to bare feet.
    const local=(x,y,z)=>v(x,y,z).applyAxisAngle(Y,heading)
    const origin=v(state.x,0,state.z)
    ankle=origin.clone().add(local(-.156,tuckedY,-.23))
    const dy=kneeY-ankle.y,out=-.077
    knee=ankle.clone().add(local(out,dy,Math.sqrt(shin*shin-dy*dy-out*out)))
    front=origin.add(local(.145,flatY,.514))
  }
  // Track the mouse directly within the base. On a flick keep the same
  // angular velocity across the handoff to the crouched turning steps.
  function follow(dt,sight){
    if(!dt||!phase&&!catching)return sight
    // Reserve some twist for the first footfall as the pelvis comes up.
    const max=.20+.175*state.kneel,target=state.yaw+clamp(sight,-max,max)
    const delta=wrap(target-look),brake=Math.sqrt(64*Math.abs(delta))
    const speed=clamp(delta/dt,-brake,brake)
    spin+=clamp(speed-spin,-36*dt,36*dt)
    look+=spin*dt
    catching=Math.abs(sight)>max||Math.abs(wrap(target-look))>1e-5
    if(!catching)return sight
    state.sight=look
    return wrap(look-state.yaw)
  }
  function place(dt,low,goal,eyes,locks,arms){
    const asked=low&&arms?.aiming
    if(!asked&&!phase)return
    const view=eyes??state.sight
    const still=asked&&goal<.1&&state.speed<.1
    const rifle=arms?.state.kind==='rifle'
    if(!phase){
      if(!still||Math.abs(wrap(view-state.yaw))>.12)return
      // The low pistol has to pass the thigh before the forward step.
      if(!rifle&&arms.state.aim<.11)return
      start()
    }
    const stay=still&&Math.abs(wrap(view-heading))<turnLimit
    const want=stay?1:-1
    rate=phase>0&&phase<1?rate+clamp(want-rate,-dt*13,dt*13):want
    phase=clamp(phase+rate*dt/duration,0,1)
    if(phase<1e-9)phase=0
    if(phase>1-1e-9)phase=1
    if(!phase){state.kneel=state.kneelRoom=0;return}
    // The hips lead the ribs. On release retrace the arc, with a finite
    // change of velocity even if the player lets go halfway through.
    const hip=ease(phase,0,.91),body=ease(phase,.11,1),step=ease(phase,.09,.92)
    state.kneel=body
    for(const [i,f] of feet.entries()){
      const s=f.s,root=at(B['Thigh'+s])
      f.goal.copy(at(B['Foot'+s]));f.flat.copy(world(B['Foot'+s]))
      f.pole.copy(at(B['Shin'+s])).sub(root).projectOnPlane(f.goal.clone().sub(root).normalize()).normalize()
      f.on=locks[i].on
    }
    // Swing the pelvis around the loaded knee. The chest follows the
    // sight while the planted foot and rear shin keep their ground marks.
    const yaw=heading+.38*clamp(wrap(state.yaw-heading),-.42,.42)
    const H=B.Hips,pelvis=turn(yaw-.16,.072,-.083)
    const u=v(side,rise,-back).applyAxisAngle(Y,yaw)
    const p=knee.clone().add(u).sub(B.ThighR.position.clone().applyQuaternion(pelvis))
    H.position.lerp(H.parent.worldToLocal(p),hip)
    const chest=yaw+clamp(wrap(state.sight-yaw),-.36,.58)
    const poses=[
      [H,pelvis,hip],
      [B.Spine,rifle?turn(yaw-.29,.31,-.15):turn(yaw-.18,.31,-.035),body],
      [B.Chest,rifle?turn(chest-.49,.47,-.29):turn(chest-.18,.38,0),body]
    ]
    const rotations=poses.map(([b])=>world(b))
    for(const [i,[b,q,w]] of poses.entries()){
      turnTo(b,rotations[i].slerp(q,w))
    }
    // Keeping the sole down, make space beside the knee at steep depression.
    const open=rifle?ease(arms.pitch,.20,.59):0
    state.kneelRoom+=(open-state.kneelRoom)*(1-Math.exp(-dt/.055))
    const across=.16*Math.tanh(5*wrap(state.sight-heading))
    const point=heading+MathUtils.lerp(across,.164+.45*Math.min(0,across),state.kneelRoom)
    for(const f of feet){
      const left=f.s==='L',t=left?step:hip
      f.goal.lerp(left?front:ankle,t)
      f.flat.slerp(left?turn(heading+.085,0):turn(heading,0,-.22).multiply(turn(-.22,1.7)),t)
      // Project in the target pose. In a first stride the ankle can travel
      // through the old knee line, which has no useful pole for that stride.
      const pole=left?v(.025,0,1).applyAxisAngle(Y,point):
        u.clone().negate().projectOnPlane(ankle.clone().sub(knee).sub(u).normalize()).normalize()
      if(left){
        f.goal.y+=.033*4*t*(1-t)
        if(t>0&&t<1)f.on=false
      }
      if(t===1)f.on=true
      f.pole.lerp(pole,t)
      leg(B,f.s,f.goal,f.flat,0,f.pole)
      const toe=B['Toe'+f.s]
      toe.quaternion.slerp(new Quaternion().setFromAxisAngle(X,left?0:-.84),t)
      toe.updateMatrixWorld(true)
      f.at.copy(at(toe))
    }
    state.contact={left:feet[0].on,right:feet[1].on}
  }
  reset()
  return {place,follow,reset,get contacts(){return phase?feet:null}}
}
