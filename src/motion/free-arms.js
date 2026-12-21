// Arms that hold nothing, and the head: the pose of the take brought within what a
// person in a suit can do, and in a run folded the way runners carry their arms.
import {Quaternion,Vector3} from 'three'
import {clamp,lag} from './maths.js'
import {rotate} from './joints.js'
import {range,ease,past,asin,acos,limb,shoulderRoll} from './ranges.js'

const R=Math.PI/180
const up=new Vector3(0,1,0),back=new Vector3(0,0,-1),front=new Vector3(0,0,1)
const chest=new Quaternion(),inverse=new Quaternion(),q=new Quaternion(),turn=new Quaternion(),frame=new Quaternion()
const shoulder=new Vector3(),elbow=new Vector3(),hand=new Vector3(),upper=new Vector3(),fore=new Vector3()
const axis=new Vector3(),side=new Vector3(),tip=new Vector3(),dir=new Vector3()
const rollAt={L:shoulderRoll(1),R:shoulderRoll(-1)}
const HINGE=[8,12] // degrees an elbow gives sideways

// Free arms in a run, in degrees, as measured on runners between 2.6 and 4.7 m/s:
// elbow folded 85 to 130, upper arm 5 to 28 out from the trunk, wrist in line.
const runner={out:[12,24],fold:100,elbow:[100,106],wrist:[6,16],palm:[15,38]}
const walker={elbow:[48,58]}
// How much of the wrist is decided here and not by the take.
export const lead={L:0,R:0}

// `run`: 0 to 1, how much of a run it is.
function pump(bones,s,run){
  const U=bones['UpperArm'+s],F=bones['Forearm'+s],H=bones['Hand'+s],middle=bones['Middle01'+s]
  const read=()=>{
    U.getWorldPosition(shoulder);F.getWorldPosition(elbow);H.getWorldPosition(hand)
    upper.copy(elbow).sub(shoulder).normalize();fore.copy(hand).sub(elbow).normalize()
  }
  read();side.set(s==='L'?1:-1,0,0).applyQuaternion(chest)
  const out=asin(upper.dot(side)),less=(out-ease(out,runner.out))*run
  if(less>1e-4){axis.crossVectors(side,upper).normalize();rotate(U,axis,less);read()}
  // Keep more of the performer's change of bend, especially at a jog.
  const bend=acos(upper.dot(fore)),lack=Math.max(0,runner.fold*R-bend),more=.89*lack*lack/(lack+.1)*run
  if(more>1e-4){
    // An almost straight arm has no plane of its own: it folds to the front.
    side.copy(fore).addScaledVector(upper,-fore.dot(upper))
    axis.copy(front).applyQuaternion(chest);axis.addScaledVector(upper,-axis.dot(upper)).normalize();side.addScaledVector(axis,.45)
    axis.crossVectors(upper,side).normalize();rotate(F,axis,more);read()
  }
  if(middle){
    middle.getWorldPosition(axis).sub(hand).normalize()
    const off=acos(axis.dot(fore)),straighten=(off-ease(off,runner.wrist))*run
    if(straighten>1e-4){axis.cross(fore).normalize();rotate(H,axis,straighten)}
  }
  // The thumb rides on top, palms facing each other, not the floor.
  const index=bones['Index01'+s],little=bones['Little01'+s];if(!index||!little)return
  index.getWorldPosition(axis);little.getWorldPosition(tip);axis.sub(tip);axis.addScaledVector(fore,-axis.dot(fore)).normalize()
  side.copy(upper).negate();side.addScaledVector(fore,-side.dot(fore))
  const firm=Math.min(1,side.length()/.5);side.normalize()
  const off=Math.atan2(tip.crossVectors(axis,side).dot(fore),axis.dot(side)),level=past(off,runner.palm)*run*firm
  if(Math.abs(level)>1e-4)rotate(H,fore,level)
}

// The speed of a take jumps at each change, the arms may not: two lags in a row.
const gait=[0,0]
export const resetGait=()=>{gait[0]=gait[1]=lead.L=lead.R=0}
export function limitArms(bones,armed=false,speed=0,dt=0,relax=0){
  bones.Chest.getWorldQuaternion(chest)
  const k=lag(dt,.11)
  gait[0]+=((armed||relax?0:clamp(speed-1.7,0,1))-gait[0])*k;gait[1]+=(gait[0]-gait[1])*k
  const run=gait[1]>.002?gait[1]:0,part=run*run*(3-2*run);lead.L=lead.R=part
  if(run)for(const s of ['L','R'])pump(bones,s,part)
  for(const s of ['L','R'])limitArm(bones['UpperArm'+s],bones['Forearm'+s],bones['Hand'+s],s,armed,part,armed?0:relax)
}
function limitArm(U,F,H,s,armed,run,relax=0){
  const readUpper=()=>{F.getWorldPosition(elbow);H.getWorldPosition(hand);upper.copy(elbow).sub(shoulder).normalize()}
  const readFore=()=>fore.copy(hand).sub(elbow).normalize()
  U.getWorldPosition(shoulder);readUpper()
  dir.copy(back).applyQuaternion(chest)
  const behind=asin(upper.dot(dir)),swing=behind-ease(behind,range.armBack)
  if(swing>1e-4){axis.crossVectors(dir,upper).normalize();rotate(U,axis,swing);readUpper()}
  readFore()
  const bend=acos(upper.dot(fore)),safe=ease(bend,range.elbow)
  const calm=relax?safe+relax*(ease(safe,walker.elbow)-safe):safe
  const open=bend-(calm+run*(ease(calm,runner.elbow)-calm))
  if(open>1e-4){axis.crossVectors(fore,upper).normalize();rotate(F,axis,open)}
  // A blend of forearm rotations can leave the elbow hinge.
  if(!armed){
    U.getWorldQuaternion(q);side.set(1,0,0).applyQuaternion(q)
    F.getWorldPosition(elbow);H.getWorldPosition(hand);readFore()
    const lateral=asin(side.dot(fore)),excess=Math.abs(lateral)-ease(Math.abs(lateral),HINGE)
    if(excess>0)rotate(F,axis.crossVectors(side,fore).normalize(),Math.sign(lateral)*excess)
    H.getWorldPosition(hand);readFore()
  }
  // Roll of the upper arm, read from the side the forearm folds to.
  U.getWorldQuaternion(q);axis.copy(front).applyQuaternion(q)
  const fold=Math.min(1,Math.sin(bend)/.25)
  fore.addScaledVector(upper,-fore.dot(upper)).normalize().multiplyScalar(fold).addScaledVector(axis,1-fold)
  inverse.copy(chest).invert();limb(upper,fore,frame).premultiply(inverse)
  const k=s==='L'?1:-1,roll=rollAt[s](tip.copy(upper).applyQuaternion(inverse),frame)+10
  const over=Math.abs(roll)*R-ease(Math.abs(roll)*R,range.armRoll)
  if(over>1e-4)rotate(U,upper,-k*Math.sign(roll)*over)
  // Pumping a nearly straight elbow can leave its hinge pointing out
  // of the plane of the bend. Turn the hinge, keeping both endpoints.
  side.copy(up).applyQuaternion(F.quaternion)
  const lateral=asin(side.x);if(Math.abs(lateral)<=HINGE[0]*R)return
  const goal=Math.sign(lateral)*ease(Math.abs(lateral),HINGE)
  const angle=Math.atan2(side.x,side.z)-asin(Math.sin(goal)/Math.hypot(side.x,side.z))
  U.quaternion.multiply(turn.setFromAxisAngle(up,angle))
  F.quaternion.premultiply(turn.invert());U.updateMatrixWorld(true)
}

// Head orientation relative to the chest, kept within what a neck can do.
export function limitHead(rel){
  // Rotation about the line of sight does not change the target.
  const roll=Math.atan2(2*(rel.x*rel.y+rel.z*rel.w),1-2*(rel.x*rel.x+rel.z*rel.z))
  if(Math.abs(roll)>28*R)rel.multiply(turn.setFromAxisAngle(front,Math.sign(roll)*ease(Math.abs(roll),[28,38])-roll))
  dir.copy(front).applyQuaternion(rel);const yaw=Math.atan2(dir.x,dir.z),pitch=asin(dir.y)
  const y=Math.sign(yaw)*ease(Math.abs(yaw),range.headTurn),t=pitch>0?ease(pitch,range.headUp):-ease(-pitch,range.headDown)
  // Share the last few degrees of side bend with the chest.
  const tilt=asin(side.set(1,0,0).applyQuaternion(rel).y),over=Math.abs(tilt)-ease(Math.abs(tilt),[34,40])
  if(over>0)rel.premultiply(turn.setFromAxisAngle(axis.crossVectors(side,up).normalize(),-Math.sign(tilt)*over))
  if(Math.abs(y-yaw)<1e-4&&Math.abs(t-pitch)<1e-4)return rel
  tip.set(Math.sin(y)*Math.cos(t),Math.sin(t),Math.cos(y)*Math.cos(t))
  return rel.premultiply(turn.setFromUnitVectors(dir,tip))
}
