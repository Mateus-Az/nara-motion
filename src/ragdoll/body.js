// What she is made of when she falls: segments with the masses of a person, the
// flesh around them, and how far each joint goes. Places are in metres in the axes
// of the bone, for the left side; the right side is its mirror image.
import {Quaternion,Vector3} from 'three'
import {limb,rollOf,shoulderReach,shoulderRoll} from '../motion/ranges.js'
import {clamp} from '../motion/maths.js'
import {createSegment} from './solver.js'

const R=Math.PI/180,X=new Vector3(1,0,0),Y=new Vector3(0,1,0),v=(...a)=>new Vector3(...a),Q=()=>new Quaternion()

const weight=62 // kg
// share of the weight (de Leva 1996), length and radius for its inertia, centre of mass,
// and balls [x, y, z, radius] measured on the skin.
const parts={
  Hips:[.125,.2,.12,[0,.02,0],[[.06,-.02,-.005,.104],[-.06,-.02,-.005,.104],[0,.05,.012,.092]]],
  Spine:[.146,.18,.11,[0,0,.012],[[.046,0,.015,.09],[-.046,0,.015,.09]]],
  Chest:[.154,.24,.13,[0,.05,.008],[[.046,-.05,.014,.1],[-.046,-.05,.014,.1],[.068,.045,.01,.107],[-.068,.045,.01,.107],[.16,.125,-.005,.068],[-.16,.125,-.005,.068]]],
  Head:[.067,.2,.09,[0,.05,.005],[[0,.03,.05,.068],[0,.09,.004,.1],[0,.15,.002,.078]]],
  UpperArm:[.0255,.31,.045,[0,.15,0],[[0,.08,0,.052],[0,.18,0,.045],[0,.3,-.002,.042]]],
  Forearm:[.0138,.26,.036,[0,.115,0],[[0,.08,0,.04],[0,.16,0,.033],[0,.24,0,.029]]],
  Hand:[.0056,.16,.04,[.012,.06,.002],[[.006,.03,.002,.027],[.016,.09,.022,.02],[.016,.08,-.022,.019],[.05,.1,.02,.018],[.044,.08,-.022,.016]]],
  Thigh:[.1478,.42,.08,[0,.17,0],[[0,.07,-.006,.088],[0,.16,0,.077],[0,.25,0,.068],[0,.34,0,.057]]],
  Shin:[.0481,.4,.05,[0,.17,-.008],[[0,.005,.003,.053],[0,.1,-.011,.054],[0,.19,-.012,.052],[0,.29,-.005,.041],[0,.37,0,.037]]],
  Foot:[.0129,.2,.045,[0,-.06,.05],[[0,-.08,-.026,.036],[.022,-.087,.095,.029],[-.02,-.087,.095,.029],[.012,-.092,.175,.024],[-.012,-.092,.17,.024]]],
}
// [name, parent, most torque in N m, how fast the joint loses its swing]. The neck bends as one with the head.
export const segments=[['Hips'],['Spine','Hips',110,9],['Chest','Spine',110,9],['Head','Chest',22,9],
  ...['L','R'].flatMap(s=>[['UpperArm'+s,'Chest',42,5],['Forearm'+s,'UpperArm'+s,30,5],['Hand'+s,'Forearm'+s,7,9],
    ['Thigh'+s,'Hips',130,6],['Shin'+s,'Thigh'+s,110,6],['Foot'+s,'Shin'+s,55,9]])]
const kind=n=>n.replace(/(Arm|arm|Hand|Thigh|Shin|Foot)[LR]$/,'$1'),sideOf=n=>n.endsWith('R')?-1:1

// Degrees a joint turns, passive: forward and back, to the side, about itself.
const free={Spine:[[-25,58],[-25,25],[-15,15]],Chest:[[-25,38],[-25,25],[-33,33]],Head:[[-33,33],[-25,25],[-50,50]],
  Foot:[[-27,47],[-18,18],[-16,16]]}
const hip={bend:[-19,118],spread:[-28,43],roll:[-43,43]},knee={bend:[1,139],side:[-7,7],roll:[-11,11]}
const elbow={bend:[6,143],side:[-1,1],roll:[-78,78]},wrist={bend:[-68,68],side:[-23,23],roll:[-78,78]}
const shoulder={back:47,cross:47,roll:[-86,65]}
const within=(x,[least,most])=>clamp(x,least*R,most*R)

// One function per joint: from the turn of the bone against its parent to the nearest one
// it can hold, and whether that is another. `rest` is that turn in the rest pose.
const vector=Q(),swing=Q(),dir=v(),front=v(),moved=Q()
const fromVector=(x,z,out)=>{const l=Math.hypot(x,z);return l<1e-9?out.identity():out.setFromAxisAngle(dir.set(x/l,0,z/l),l)}
function ball(rest,[bend,side,roll]){
  const back=rest.clone().invert()
  return (turned,out)=>{
    moved.multiplyQuaternions(back,turned)
    const own=rollOf(moved);swing.copy(moved).multiply(vector.setFromAxisAngle(Y,-own));if(swing.w<0)swing.set(-swing.x,-swing.y,-swing.z,-swing.w)
    const l=Math.hypot(swing.x,swing.z),k=l<1e-9?2:2*Math.atan2(l,swing.w)/l,x=within(swing.x*k,bend),z=within(swing.z*k,side),r=within(own,roll)
    if(x===swing.x*k&&z===swing.z*k&&r===own)return false
    fromVector(x,z,out).multiply(vector.setFromAxisAngle(Y,r)).premultiply(rest);return true
  }
}
function hipJoint(rest,s){
  const back=rest.clone().invert()
  // Bend and spread say little for a thigh far out of its range, so it first comes back the
  // shortest way towards the middle of it: 50 degrees bent, 8 out. `up`, `out`: from there, more of each.
  const [cb,sb,cs,ss]=[Math.cos(50*R),Math.sin(50*R),Math.cos(8*R),Math.sin(8*R)]
  const middle=v(s*ss,-cs*cb,cs*sb),up=v(0,sb,cb),aside=v(s*cs,ss*cb,-ss*sb)
  function near(d){
    const c=d.dot(middle),x=d.dot(up),z=d.dot(aside),sine=Math.hypot(x,z);if(sine<1e-6)return
    const angle=Math.atan2(sine,c),a=clamp(x/sine*angle,-1.21,1.19),b=clamp(z/sine*angle,-.63,.63),far=Math.hypot(a,b)
    if(Math.abs(far-angle)>1e-9)d.copy(middle).multiplyScalar(Math.cos(far)).addScaledVector(up,Math.sin(far)*a/far).addScaledVector(aside,Math.sin(far)*b/far)
  }
  return (turned,out)=>{
    dir.copy(Y).applyQuaternion(turned);near(dir)
    const bend=Math.atan2(dir.z,-dir.y),spread=Math.asin(clamp(dir.x*s,-1,1)),own=rollOf(moved.multiplyQuaternions(back,turned))
    const x=within(bend,hip.bend),z=within(spread,hip.spread),r=s*within(own*s,hip.roll)
    if(x===bend&&z===spread&&r===own&&dir.distanceToSquared(front.copy(Y).applyQuaternion(turned))<1e-12)return false
    dir.set(Math.sin(z)*s,-Math.cos(z)*Math.cos(x),Math.cos(z)*Math.sin(x)).applyQuaternion(back)
    out.setFromUnitVectors(Y,dir).multiply(vector.setFromAxisAngle(Y,r)).premultiply(rest);return true
  }
}
// Knee and elbow. `way`: which side of the bone above folds. `carry.roll` tells the wrist how far the forearm is turned already.
function hinge(range,way,carry={}){
  return (turned,out)=>{
    dir.copy(Y).applyQuaternion(turned)
    const bend=Math.atan2(way*dir.z,dir.y),side=Math.asin(clamp(dir.x,-1,1))
    const own=rollOf(swing.copy(limb(dir,front.crossVectors(X,dir),vector)).conjugate().multiply(turned))
    const x=within(bend,range.bend),z=within(side,range.side),r=carry.roll=within(own,range.roll)
    if(x===bend&&z===side&&r===own)return false
    dir.set(Math.sin(z),Math.cos(z)*Math.cos(x),way*Math.cos(z)*Math.sin(x))
    limb(dir,front.crossVectors(X,dir),out).multiply(vector.setFromAxisAngle(Y,r));return true
  }
}
// Forearm and hand share one range of roll.
function wristJoint(rest,carry){
  const joint=[wrist.side,wrist.bend,[0,0]],inner=ball(rest,joint)
  return (turned,out)=>{joint[2][0]=wrist.roll[0]-carry.roll/R;joint[2][1]=wrist.roll[1]-carry.roll/R;return inner(turned,out)}
}
function shoulderJoint(s){
  const rollOfArm=shoulderRoll(s),reach={}
  return (turned,out)=>{
    dir.copy(Y).applyQuaternion(turned);shoulderReach(dir,s,reach);out.copy(turned)
    let changed=false
    const back=reach.back-shoulder.back,cross=reach.cross-shoulder.cross
    if(back>0||cross>0){
      changed=true;front.copy(dir)
      if(back>0)dir.z+=Math.sin(Math.min(1,back*R)) // near the stop the sine is the angle
      if(cross>0)dir.x+=s*Math.sin(Math.min(1,cross*R))
      out.premultiply(vector.setFromUnitVectors(front,dir.normalize()))
    }
    const own=rollOfArm(dir,out),r=clamp(own,...shoulder.roll)
    if(r!==own){changed=true;out.premultiply(vector.setFromAxisAngle(dir,s*(r-own)*R))}
    return changed
  }
}

// What she tries to do on the way down, against the parent bone: knees and hips give, and
// falling forward the arms come up ahead of her, falling back they reach behind and the chin comes in.
export function brace(rest,ahead){
  const out={},about=a=>Q().setFromAxisAngle(X,a*R),fold=a=>limb(v(0,Math.cos(a*R),Math.sin(a*R)),v(0,-Math.sin(a*R),Math.cos(a*R)),Q())
  for(const n of ['Spine','Chest'])out[n]=rest(n).multiply(about(ahead?4:14))
  out.Head=rest('Head').multiply(about(ahead?-24:28))
  for(const [side,s] of [['L',1],['R',-1]]){
    out['UpperArm'+side]=ahead?limb(v(.38*s,-.1,.9),v(-.25*s,1,.1),Q()):limb(v(.62*s,-.62,-.42),v(0,0,1),Q())
    out['Forearm'+side]=fold(ahead?62:28);out['Hand'+side]=rest('Hand'+side)
    out['Thigh'+side]=about(-32).multiply(rest('Thigh'+side));out['Shin'+side]=fold(-48);out['Foot'+side]=rest('Foot'+side)
  }
  return out
}
// The segments and joints on a skeleton at rest. `rest(bone, parent)` gives its turn against the parent.
export function createSegments(rest){
  const bodies={},joints={},pairs=[]
  for(const [name,parent,torque,damping] of segments){
    const s=sideOf(name),[share,long,thick,centre,balls]=parts[kind(name)],mass=share*weight,mid=v(...centre);mid.x*=s
    const slim=mass*thick*thick/2,wide=mass*(3*thick*thick+long*long)/12
    // Hands and feet weigh so little that a contact would spin them within one step.
    const body=bodies[name]=createSegment({mass,inertia:[wide,slim,wide].map(x=>Math.max(x,.008)),grip:kind(name)==='Foot'?.8:.5,
      balls:balls.map(([x,y,z,r])=>({at:v(x*s,y,z).sub(mid),r}))})
    Object.assign(body,{name,mid,mass})
    // The front of the foot goes with the toes.
    if(kind(name)==='Foot')for(const [i,k] of body.balls.entries())if(balls[i][2]>.14)k.tip='Toe'+name.at(-1)
    if(parent)joints[name]={name,a:bodies[parent],b:body,at:v(),to:v(),aim:Q(),from:Q(),goal:Q(),strength:0,torque,damping}
  }
  for(const n of ['Spine','Chest','Head'])joints[n].limit=ball(rest(n),free[n])
  for(const [side,s] of [['L',1],['R',-1]]){
    const carry={roll:0}
    joints['UpperArm'+side].limit=shoulderJoint(s)
    joints['Forearm'+side].limit=hinge(elbow,1,carry);joints['Hand'+side].limit=wristJoint(rest('Hand'+side),carry)
    joints['Thigh'+side].limit=hipJoint(rest('Thigh'+side),s);joints['Shin'+side].limit=hinge(knee,-1)
    joints['Foot'+side].limit=ball(rest('Foot'+side),free.Foot)
  }
  const meet=(A,B)=>{for(const i of A.balls.keys())for(const j of B.balls.keys())pairs.push([A,i,B,j])}
  const trunk=['Hips','Spine','Chest','Head']
  for(const s of ['L','R']){
    for(const n of ['Forearm','Hand'])for(const m of [...trunk,'ThighL','ThighR'])meet(bodies[n+s],bodies[m])
    for(const n of ['Shin','Foot'])for(const m of ['Hips','Spine','Chest'])meet(bodies[n+s],bodies[m])
  }
  for(const n of ['Thigh','Shin','Foot'])for(const m of ['Thigh','Shin','Foot'])meet(bodies[n+'L'],bodies[m+'R'])
  for(const n of ['Forearm','Hand'])for(const m of ['Forearm','Hand'])meet(bodies[n+'L'],bodies[m+'R'])
  return {bodies,joints,pairs}
}
