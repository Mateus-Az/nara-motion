// An arm that holds something: the elbow goes where shoulder, forearm and wrist are
// all most at ease. Every joint is split into where the bone points and how much it
// rolls about itself, each with its own range (clinical values, degrees).
import {Quaternion,Vector3} from 'three'
import {clamp,settle} from './maths.js'
import {at,atInto,world,worldInto,turnTo,update} from './joints.js'
import {ease,asin,acos,limb,rollOf,shoulderRoll,shoulderReach} from './ranges.js'

const D=180/Math.PI,X=new Vector3(1,0,0),Y=new Vector3(0,1,0),Z=new Vector3(0,0,1),ZERO=new Vector3()
export const arm={
  elbow:144.5,wristFlex:[50,68],wristSide:[12,25],forearmRoll:[60,78],
  shoulderRoll:[50,78],behind:[22,44],cross:[25,48],up:[95,150],
}
const TRY=6/D,TRIES=20 // rad and count: elbow positions tried to each side

// Discomfort of an angle: 1 at the end of the range, and steep past it.
const strain=(x,[soft,hard])=>{const e=Math.max(0,Math.abs(x)-soft)/(hard-soft);return e*e*(1+e*e)/2}
// The hand sits exactly on the weapon until the last part of a range.
const stop=(x,[,hard])=>Math.sign(x)*ease(Math.abs(x),[.94*hard,hard])
// From 0 at a to 1 at b, smooth at both ends.
const rise=(x,a,b)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*t*(t*(6*t-15)+10)}

export function createArmSolver(bones,side){
  const s=side==='L'?1:-1,U=bones['UpperArm'+side],F=bones['Forearm'+side],H=bones['Hand'+side],C=bones.Chest
  const l1=at(U).distanceTo(at(F)),l2=at(F).distanceTo(at(H)),full=l1+l2,handRest=H.quaternion.clone(),rollAt=shoulderRoll(s)
  const nearest=Math.sqrt(l1*l1+l2*l2-2*l1*l2*Math.cos((180-arm.elbow)/D))
  // The shoulder joint in the chest frame, and the point its collarbone turns about.
  const joint=at(U).sub(at(C)).applyQuaternion(world(C).invert()),root=new Vector3(s*.03,joint.y-.02,joint.z+.03)
  // swivel: the elbow about the line from shoulder to hand. turned: the last roll of the wrist, to keep counting.
  const swivel={x:0,v:0};let turned=0,idle=true
  const upper=new Quaternion(),fore=new Quaternion(),q2=new Quaternion(),q3=new Quaternion(),toChest=new Quaternion()
  const line=new Vector3(),pole=new Vector3(),elbow=new Vector3()
  const d1=new Vector3(),d2=new Vector3(),hinge=new Vector3(),tmp=new Vector3(),tmp2=new Vector3()
  const forearmDir=()=>at(F).sub(at(U)).normalize().applyQuaternion(world(C).invert())

  // The shoulder goes up with a raised arm, ahead with a reach and back with a pull.
  // The only place that moves it; the collarbone is laid under it afterwards.
  const swing=d=>[28*rise(acos(-d.y)*D,20,165),13*d.z+9*rise(-d.x*s,-.2,.8)],still=swing(forearmDir())
  function girdle(dir){
    const [up,ahead]=swing(dir)
    worldInto(U,q2)
    tmp.copy(joint).sub(root).applyQuaternion(q3.setFromAxisAngle(Z,s*(up-still[0])/D))
      .applyQuaternion(q3.setFromAxisAngle(Y,-s*(ahead-still[1])/D))
    U.position.copy(U.parent.worldToLocal(tmp.add(root).add(self.give??ZERO).applyQuaternion(worldInto(C,q3)).add(atInto(C,tmp2))))
    U.quaternion.copy(worldInto(U.parent,q3).invert()).multiply(q2).normalize()
    update(U)
  }

  // An arm as its joints: upper arm against the chest, the rest in radians. `loose`: 1 as captured,
  // 0 held. In a take the bones sit a little turned from a clean hinge, `own`, which a loose arm keeps.
  const free={upper:new Quaternion(),elbow:0,roll:0,bend:0,tilt:0,loose:1},own=[new Quaternion(),new Quaternion()]
  const now={upper:new Quaternion(),elbow:0,roll:0,bend:0,tilt:0,loose:0}
  // Reads the arm as captured, once a frame before anything is placed.
  function loose(){
    girdle(forearmDir())
    d2.copy(at(H)).sub(at(F)).normalize();d1.copy(at(F)).sub(at(U)).normalize()
    fold(tmp.set(0,0,1).applyQuaternion(world(U)));wrist(world(H))
    own[0].copy(upper).invert().multiply(world(U));own[1].copy(fore).invert().multiply(world(F))
    Object.assign(free,{elbow:acos(d1.dot(d2)),roll:reading.roll/D,bend:reading.bend/D,tilt:reading.tilt/D})
    free.upper.copy(world(C).invert()).multiply(upper)
  }
  // Orients both bones along d1 and d2; a straight arm bends to the given side.
  function fold(side){
    const c=d2.dot(d1),b=clamp(Math.sqrt(1-Math.min(1,c*c))/.25,0,1)
    hinge.copy(d2).addScaledVector(d1,-c).normalize().multiplyScalar(b).addScaledVector(side,1-b)
    limb(d1,hinge,upper);tmp2.set(1,0,0).applyQuaternion(upper);limb(d2,hinge.copy(tmp2).cross(d2),fore)
  }
  // The arm with the hand n from the shoulder and the elbow swivelled by phi.
  function place(n,phi){
    const c=clamp((l1*l1+n*n-l2*l2)/(2*l1*n),-1,1)
    tmp.copy(pole).applyAxisAngle(line,phi)
    elbow.copy(line).multiplyScalar(l1*c).addScaledVector(tmp,l1*Math.sqrt(1-c*c))
    d1.copy(elbow).normalize();d2.copy(line).multiplyScalar(n).sub(elbow).normalize()
    fold(tmp.negate())
  }
  // How the hand sits on that forearm, in degrees: roll, then bend across and to the side.
  const reading={}
  function wrist(hand){
    q2.copy(fore).multiply(handRest).invert().multiply(hand)
    const roll=rollOf(q2);q2.multiply(q3.setFromAxisAngle(Y,-roll));if(q2.w<0)q2.set(-q2.x,-q2.y,-q2.z,-q2.w)
    const a=2*acos(q2.w),k=a<1e-6?2:a/Math.sin(a/2)
    // A little past half a turn it keeps counting, or the limited hand would flip.
    const counted=roll*D+360*Math.round((turned-roll*D)/360)
    reading.roll=Math.abs(counted)<220?counted:roll*D;reading.bend=q2.z*k*D;reading.tilt=q2.x*k*D
  }

  // How far the arm goes into the trunk, an oval column in the chest frame, forearm thickness included.
  const base=new Vector3(),spot=new Vector3(),reach={}
  function crowded(){
    let c=0
    for(const k of [.3,.65,1,1.2]){
      spot.copy(d1).multiplyScalar(l1).addScaledVector(d2,l2*k).applyQuaternion(toChest).add(base)
      const e=Math.hypot(spot.x/.175,(spot.z-.015)/.145);if(e<1&&spot.y<.1&&spot.y>-.45)c+=10*(1-e)**2
    }
    return c
  }
  function discomfort(hand){
    wrist(hand);tmp.copy(d1).applyQuaternion(toChest)
    const {up,back,cross}=shoulderReach(tmp,s,reach),roll=rollAt(tmp,q3.copy(toChest).multiply(upper))+10
    return strain(reading.bend,arm.wristFlex)+strain(reading.tilt,arm.wristSide)+strain(reading.roll,arm.forearmRoll)
      +strain(roll,arm.shoulderRoll)+strain(Math.max(0,back),arm.behind)+strain(Math.max(0,cross),arm.cross)+strain(up,arm.up)+crowded()
  }

  // How far a target must move for this arm to hold it, eased at both ends.
  function pull(target,out){
    girdle(tmp.copy(target).sub(at(U)).normalize().applyQuaternion(world(C).invert()).clone())
    const room=.03*full,slack=.02*full,n=out.copy(target).sub(at(U)).length(),a=.97*full,b=nearest+room
    return out.multiplyScalar((n>a?a+slack*(1-Math.exp((a-n)/slack)):n<b?nearest+room*Math.exp((n-b)/room):n)/n-1)
  }
  // Puts the hand on the target. `side`: where the elbow sits at ease, from the
  // shoulder in the chest frame. Returns the orientation the wrist allows.
  function solve(target,hand,side,dt){
    toChest.copy(world(C)).invert();let n
    const reachFor=()=>{
      const S=at(U);base.copy(S).sub(at(C)).applyQuaternion(toChest)
      line.copy(target).sub(S);n=clamp(line.length(),nearest,full*.995);line.normalize()
      pole.copy(side).applyQuaternion(world(C));pole.addScaledVector(line,-pole.dot(line)).normalize()
    }
    reachFor()
    if(!idle){place(n,swivel.x);girdle(d1.applyQuaternion(toChest));reachFor()}
    const costs=[];let best=-TRIES
    for(let k=-TRIES;k<=TRIES;k++){
      const phi=k*TRY;place(n,phi)
      costs.push(discomfort(hand)+(phi/1.6)**2*.4+(idle?0:((phi-swivel.x)/.5)**2*.15))
      if(costs[k+TRIES]<costs[best+TRIES])best=k
    }
    // Between two tries the best one is read from a parabola, not a step.
    const [a,b,c]=[costs[best+TRIES-1],costs[best+TRIES],costs[best+TRIES+1]];let goal=best*TRY
    if(a!==undefined&&c!==undefined&&a+c-2*b>1e-9)goal+=TRY*.5*(a-c)/(a+c-2*b)
    if(idle||!dt){swivel.x=goal;swivel.v=0}
    else settle(swivel,goal,.05,dt)
    place(n,swivel.x);wrist(hand);idle=false;turned=reading.roll
    now.upper.copy(toChest).multiply(upper);now.elbow=acos(d1.dot(d2));now.loose=0
    now.roll=stop(reading.roll/D,arm.forearmRoll);now.bend=stop(reading.bend/D,arm.wristFlex);now.tilt=stop(reading.tilt/D,arm.wristSide)
    return write()
  }
  // Puts `now` on the bones. The Forearm bone stays a hinge, so the hand carries all
  // of the roll and the bones along the forearm share it out.
  function write(){
    upper.copy(world(C)).multiply(now.upper);fore.copy(upper).multiply(q3.setFromAxisAngle(X,now.elbow))
    const sway=Math.hypot(now.tilt,now.bend),hand=fore.clone().multiply(handRest)
      .multiply(q2.setFromAxisAngle(tmp.set(now.tilt,0,now.bend).divideScalar(sway||1),sway)).multiply(q3.setFromAxisAngle(Y,now.roll))
    if(now.loose){upper.multiply(q2.identity().slerp(own[0],now.loose));fore.multiply(q2.identity().slerp(own[1],now.loose))}
    // Halfway between a free arm and a held one the elbow could end up bent sideways: a hinge gives 11 degrees at most.
    if(now.loose>0&&now.loose<1){
      const f=new Vector3(0,1,0).applyQuaternion(fore),across=new Vector3(1,0,0).applyQuaternion(upper)
      const side=asin(f.dot(across)),over=Math.abs(side)-11/D
      if(over>0)fore.premultiply(q3.setFromAxisAngle(across.cross(f).normalize(),Math.sign(side)*over))
    }
    turnTo(U,upper);turnTo(F,fore);turnTo(H,hand);return hand
  }
  // Part of the way from this arm to another one. Between two poses a person
  // can hold, every pose in between is one too.
  function toward(to,part){
    now.upper.slerp(to.upper,part);for(const k of ['elbow','roll','bend','tilt'])now[k]+=(to[k]-now[k])*part
    now.loose+=((to.loose??0)-now.loose)*part
    girdle(d1.copy(Y).applyQuaternion(now.upper));return write()
  }
  // `give`: how far the shoulder yields to a load, in the chest frame.
  const self={give:null,solve,toward,pull,loose,free,reading,now,rest(){idle=true;swivel.x=swivel.v=turned=now.roll=0}}
  return self
}
