// Where the weapon wants to be, before the arms have a say: carried, resting, on
// the run, being reloaded, aimed, or up against a wall.
import {feel} from './carry.js'
import {at,deg,facing,glide,hump,q,turn,v} from './math.js'

// Crouched, the muzzle hangs a little further to the side.
const lowReady=turn(deg(35),deg(34),deg(11)),kneelingPocket=v(.093,.008,.076)

export function createPlacement({B,guns,mass,stride,sequence,sight,wall}){
  const {state}=sequence,a=q(),p=v(),aimedAt=v()
  // Puts the stock (or the pistol) at a point off the shoulder, for a line of sight.
  function pocket(line,look,out,offset){
    const rifle=state.kind==='rifle',from=rifle?at(B.UpperArmR):at(B.UpperArmR).lerp(at(B.UpperArmL),.5)
    out.copy(offset).applyQuaternion(look).add(from)
    if(rifle)out.sub(p.copy(guns.rifle.stock).applyQuaternion(line))
  }
  function carried(P,Q,f,body){
    const {k,chest,look,guard,run,free}=f,from=at(B.Chest)
    const settle=(to,part)=>{P.lerp(p.copy(to.hold).applyQuaternion(chest).add(from),part);Q.slerp(a.copy(chest).multiply(to.ready),part)}
    if(k.guard){
      const line=k.guard.line.clone()
      if(body?.lowBlend)line.slerp(lowReady,body.lowBlend*free)
      Q.copy(look).multiply(line);pocket(Q,look,P,k.guard.at)
    }else{P.copy(k.hold).applyQuaternion(chest).add(from);Q.copy(k.ready).premultiply(chest)}
    if(guard<1)settle(k.rest,1-guard)
    if(run)settle(k.run,run)
  }
  // The stock stays close. The fore-end yields to the landing while both hands
  // still solve against the same rigid weapon.
  function bounce(P,Q,{chest,pump}){
    if(pump<=.001)return
    const {sway,sink}=stride,sweep=sway*(.37+.63*mass.state.breath)
    P.add(p.set(.025*sweep+.013*sink,.016*sink,.032+.012*sway).multiplyScalar(pump).applyQuaternion(chest))
    Q.multiply(turn(deg(-10+3*sink)*pump,deg(3)*sweep*pump,deg(5)*sway*pump))
  }
  // Held still it is never quite still.
  function drift(P,Q,{chest,raised,u}){
    const idle=(1-raised*.75)*glide(u,.8,1),{clock}=sequence,wave=f=>Math.sin(clock*f)+.6*Math.sin(clock*f*1.7+1)
    P.add(p.set(.0016*wave(.9)*idle,.0022*wave(1.55)*idle,0).applyQuaternion(chest))
    Q.multiply(turn(.006*wave(1.1)*idle,.007*wave(.7)*idle,0))
  }
  // Up and tipped towards the hand that loads it.
  function reloading(P,Q,{k,chest,busy}){
    if(!busy)return
    const {reload}=sequence,[,,under,seated]=k.load
    const lone=glide(reload,.12,.6)*(1-glide(reload,under+.04,seated)),push=hump((reload-seated+.06)/.24)
    P.add(p.set(0,k.lift*busy-.026*lone+.024*push,-.012*lone).applyQuaternion(chest))
    Q.multiply(a.identity().slerp(k.cant,busy)).multiply(turn(deg(5*lone-4*push),0,deg(-3*lone)))
  }
  function aimed(P,Q,f,body,weigh){
    const {k,look,raised,knee,over}=f,neck=[B.Neck,B.Head].map(b=>[b,b.quaternion.clone()])
    const meet=(at,part)=>sight.meet(p.copy(guns[state.kind].sight).applyQuaternion(look).add(at),look,part,k.aimed)
    pocket(look,look,aimedAt,knee?k.aimed.at.clone().lerp(kneelingPocket,knee):k.aimed.at)
    // Leave the elbows a little flexion as the low pistol comes on target.
    if(body?.lowBlend&&state.kind==='pistol')aimedAt.add(v(0,0,-.195*body.lowBlend).applyQuaternion(look))
    aimedAt.add(meet(aimedAt,raised).clampLength(0,k.aimed.meet))
    P.lerp(aimedAt,raised);Q.slerp(look,raised)
    if(over){P.y-=.013*over;Q.multiply(turn(deg(.9)*over,0,0))}
    weigh()
    // The eye goes where the weight took the weapon, but does not jump with the muzzle.
    for(const [bone,was] of neck)bone.quaternion.copy(was)
    B.Neck.updateMatrixWorld(true);meet(P,raised*(1-.3*over))
  }
  // f: this frame, see handling.js. Sets P and Q, and moves neck and head.
  function place(dt,P,Q,f,body){
    const {k,chest,u,busy,raised,free}=f
    carried(P,Q,f,body);bounce(P,Q,f);drift(P,Q,f);reloading(P,Q,f)
    // She gathers herself before she swings it back over the shoulder.
    if(state.phase==='stow')P.y-=.028*hump(state.t/.34)
    const weigh=()=>
      mass.hold(dt,state.kind,P,Q,glide(u,.5,1)*(1-.7*busy),raised,Math.max(stride.pace,.38*stride.step)*free,chest)
    if(raised)aimed(P,Q,f,body,weigh);else weigh()
    const share=wall.follow(dt,u===1?p.copy(guns[state.kind].muzzle).applyQuaternion(Q).add(P):null)
    if(share>1e-3){
      P.lerp(p.copy(k.wall.hold).applyQuaternion(chest).add(at(B.Chest)),share)
      Q.slerp(a.copy(chest).multiply(k.wall.ready),share)
    }
  }
  // Where the elbow of a side points, in the chest frame. The one on the side that
  // heaves opens and comes up.
  function elbow(side,f,body){
    const {k,run,pump,knee}=f,s=side==='R'?1:-1,flare=feel[state.kind].flare[side==='R'?1:0]*s*mass.state.swing*run
    const opened=pole=>pole.add(p.set(-s*.9*flare,.6*flare,0))
    if(side==='R')return opened(k.elbows.R.clone())
    const pole=opened(k.rest.elbows.clone().lerp(k.elbows.L,f.guard).lerp(k.run.elbows,run))
    if(k.aimed.elbow)pole.lerp(k.aimed.elbow,glide(state.aim,.4,1))
    // On one knee it tucks inside the thigh as the muzzle points down.
    if(knee)pole.lerp(v(1.15-.95*body.kneelRoom,-1,.09),knee)
    // On the run it opens around the supporting grip.
    pole.x+=pump*(.44-.40*stride.sway+.12*stride.sink)
    return pole
  }
  return {place,elbow}
}
