// Head and neck. The take supplies the movement of every step; where the head
// is carried on average comes from pace, effort and where she is going, since
// each performer wore the marker set at a different angle. On top of that the
// head is a weight on a soft neck: it lags, nods at landings and settles.
// Figures: Pozzo et al. 1990 (pitch under 20 degrees, opposing the bounce) and
// Imai et al. 2001 (the head leads a turn by up to 25 degrees and tilts with
// the pull of the curve).
import {Quaternion,Vector3,Euler} from 'three'
import {limitHead} from './free-arms.js'
import {named} from './takes.js'
import {clamp,wrap,lag} from './maths.js'
const R=Math.PI/180,soft=(x,m)=>m*Math.tanh(x/m)
export function createHead(rig,state,sim){
  const {Chest,Neck,Head}=rig.bones
  const chest=new Quaternion(),q=new Quaternion(),rel=new Quaternion(),half=new Quaternion(),fold=new Quaternion()
  const e=new Euler(),f=new Vector3(),u=new Vector3(),X=new Vector3(1,0,0)
  const at=new Vector3(),was=new Vector3(),v=new Vector3(),old=new Vector3(),acc=new Vector3()
  const reach=Head.position.length(),mean=[0,0,0],now=[0,0,0]
  let free,fresh,lean,lead,tilt,high,nod,nodRate,sway,swayRate,push,pushRate,slide
  // Chin down, tilt to her left and turn to her left, in the heading frame.
  function read(o,out){
    q.copy(o);f.set(0,0,1).applyQuaternion(q);u.set(0,1,0).applyQuaternion(q)
    const s=Math.sin(state.yaw),c=Math.cos(state.yaw)
    out[0]=Math.asin(clamp(-f.y,-1,1));out[2]=wrap(Math.atan2(f.x,f.z)-state.yaw)
    out[1]=Math.asin(clamp(u.x*c-u.z*s,-1,1));return out
  }
  let tangent,course,bank,gaze,nodding,curve,hold,hand
  const goal=new Quaternion(),level=new Quaternion()
  function reset(){
    fresh=true;free=lean=lead=tilt=nod=nodRate=sway=swayRate=push=pushRate=slide=0;acc.set(0,0,0);old.set(0,0,0)
    tangent=course=state.yaw;bank=gaze=nodding=curve=hold=hand=0
  }
  // Read the velocity actually played, including the cuts between curved takes.
  // Two low passes on the circle give a tangent and its signed rate. Keep the
  // same reference through the inflection, where angular speed crosses zero.
  // `lean`: the lean of the body; while a curve owns it the head is levelled in the world after it.
  function bend(dt,freeRun,turning,lean){
    const speed=state.speed,travel=lean?.share?lean.heading:speed>.5?Math.atan2(state.vx,state.vz):state.yaw
    if(!curve)tangent=course=travel
    const k=lag(dt,.045),before=course
    tangent+=k*wrap(travel-tangent)
    course+=k*wrap(tangent-course)
    const rate=(course-before)/dt
    hold=freeRun&&Math.abs(turning)>.35?.3:Math.max(0,hold-dt)
    curve=clamp(curve+(freeRun&&hold>0?dt/.19:-dt/.24),0,1)
    const share=lean?.share??0
    hand+=(curve*curve*(3-2*curve)-hand)*lag(dt,.2)
    if(!curve&&(!share||hand<1e-3)){bank=gaze=0;nodding=e.x;if(!share)return}
    // Look ahead by a fraction of a stride, with a small inward roll.
    gaze+=(soft(.2*rate,22*R)-gaze)*lag(dt,.06)
    if(curve||hand>=1e-3){
      bank+=(.17*Math.atan(speed*rate/9.81)-bank)*lag(dt,.09)
      nodding+=(e.x-nodding)*lag(dt,.06)
      goal.setFromEuler(e.set(nodding,course+gaze,-bank*(1-share)+inward(lean),'YXZ'))
      // Out of the curve the head hands back to the carriage of step(), without a jump.
      if(share)goal.slerp(level,1-hand)
    }else goal.copy(level)
    Chest.getWorldQuaternion(chest);goal.premultiply(chest.invert())
    // The ankles and waist have banked since step(). Share the final,
    // limited correction over the neck and head in the new chest frame.
    const mix=Math.max(curve*curve*(3-2*curve),share)
    rel.copy(Neck.quaternion).multiply(Head.quaternion).slerp(goal,mix)
    limitHead(rel)
    half.identity().slerp(rel,.45).multiply(fold)
    Neck.quaternion.slerp(half,mix)
    Head.quaternion.copy(Neck.quaternion).invert().multiply(rel)
    Neck.updateMatrixWorld(true)
  }
  // `busy`: a weapon is in use, so the eyes do not wander.
  // A little of the lean of the body, never the whole of it: the eyes stay near level.
  const inward=lean=>.1*lean.tip*lean.share
  function step(dt,busy=false,tipping){
    Chest.getWorldQuaternion(chest);Head.getWorldQuaternion(rel);Chest.getWorldPosition(at);read(rel,now)
    const trunk=read(chest,[0,0,0])[0],speed=state.speed
    if(fresh){for(let k=0;k<3;k++)mean[k]=now[k];was.copy(at);high=at.y;lean=trunk;fresh=false}
    for(let k=0;k<3;k++)mean[k]+=wrap(now[k]-mean[k])*lag(dt,.55)
    const own=k=>wrap(now[k]-mean[k]),run=clamp((speed-2.2)/2,0,1)
    lean+=(trunk-lean)*lag(dt,.22);high+=(at.y-high)*lag(dt,.5)
    // Pull on the head, from the path of the chest.
    v.copy(at).sub(was).divideScalar(dt);was.copy(at)
    u.copy(v).sub(old).divideScalar(dt).clampLength(0,40);old.copy(v);acc.lerp(u,lag(dt,.035))
    const s=Math.sin(state.yaw),c=Math.cos(state.yaw),ahead=acc.x*s+acc.z*c,side=acc.x*c-acc.z*s
    const w=2*Math.PI*2.6,damp=2*.5*w
    nodRate+=(-w*w*nod-damp*nodRate+w*w*R*(.07*acc.y-.2*ahead))*dt;nod+=nodRate*dt
    swayRate+=(-w*w*sway-damp*swayRate-w*w*R*.1*side)*dt;sway+=swayRate*dt
    pushRate+=(-w*w*push-damp*pushRate-w*w*.0009*ahead)*dt;push+=pushRate*dt
    // She looks where she will be, and tilts with the pull of the curve.
    lead+=(clamp(wrap(sim.yaw-state.yaw)+.17*sim.w,-.5,.5)-lead)*lag(dt,.1)
    tilt+=(clamp(Math.atan(speed*sim.w/9.81),-.45,.45)-tilt)*lag(dt,.16)
    // A waiting take is a person really looking about: her own turns, no invented ones.
    free+=((!busy&&named.waiting.test(state.clip)?1:0)-free)*lag(dt,.25);const take=(k,x)=>x+(now[k]-x)*free
    const down=take(0,soft(own(0)*(1.15-.6*run),9*R)+soft(nod,4*R)+Math.atan((at.y-high)/1.6)
      +(1.5+3.5*clamp(speed/1.4,0,1))*R+.3*Math.max(0,lean))
    const turn=take(2,soft(own(2)*(1.1-.5*run),7*R)+lead)
    const share=tipping?.share??0
    const roll=take(1,soft(own(1),5*R)+soft(sway,2.5*R)-.35*tilt*(1-share))
    e.set(down,state.yaw+turn,share?inward(tipping)-roll:-roll,'YXZ');rel.setFromEuler(e);level.copy(rel)
    limitHead(rel.premultiply(chest.invert()))
    // The neck carries its part, and slides the head forward with effort while
    // the chin stays where it is.
    slide+=(.004+.016*clamp(speed/5,0,1)+.05*clamp(lean,0,.6)-slide)*lag(dt,.2)
    half.identity().slerp(rel,.45).multiply(fold.setFromAxisAngle(X,Math.asin(clamp((slide+soft(push,.02))/reach,-.6,.6))))
    Neck.quaternion.copy(half);Head.quaternion.copy(half.invert()).multiply(rel);Neck.updateMatrixWorld(true)
  }
  reset()
  return {step,reset,bend}
}
