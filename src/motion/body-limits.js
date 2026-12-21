// Pelvis, back and legs within what a person can do. `trunk` runs before the feet are
// placed and `feet` after, and neither moves a foot that is on the floor.
import {Quaternion,Vector3,MathUtils} from 'three'
import {settle} from './maths.js'
import {at,world,turnTo} from './joints.js'
import {past,limb,rollOf} from './ranges.js'
import {resetGait} from './free-arms.js'
const {clamp}=MathUtils,X=new Vector3(1,0,0),Y=new Vector3(0,1,0)

// Degrees, [where it starts to ease, the most].
export const body={hipBack:[4,15],loinTurn:[9,14],toesUp:[17,27],toesDown:[36,50],toesOut:[20,29]}

export function createBodyLimits(bones){
  const {Hips,Spine,Chest,ThighL,ThighR}=bones,spin=new Quaternion(),flat={}
  Hips.updateWorldMatrix(true,true)
  for(const s of ['L','R'])flat[s]=world(bones['Shin'+s]).invert().multiply(world(bones['Foot'+s])).invert()
  // tilt: how far the pelvis has gone along with a trailing leg. trail: how far each leg trailed, as last placed.
  const tilt={x:0,v:0},trail={L:0,R:0}
  // How far a thigh points behind the pelvis, in radians.
  function behind(s){
    const d=at(bones['Shin'+s]).sub(at(bones['Thigh'+s])).applyQuaternion(world(Hips).invert())
    return Math.atan2(-d.z,-d.y)
  }

  function trunk(dt){
    // The lower back hardly turns. What is too much for it goes to the ribs.
    const excess=past(rollOf(Spine.quaternion),body.loinTurn)
    if(excess){
      const chest=world(Chest)
      Spine.quaternion.multiply(spin.setFromAxisAngle(Y,-excess));Spine.updateMatrixWorld(true);turnTo(Chest,chest)
    }
    // A leg that trails further than a hip opens takes the pelvis along, and the
    // back bends the other way to keep the chest where it was.
    // Read on the last placed legs: the floor pulls a leg back more than the take.
    const need=Math.min(.26,Math.max(0,past(trail.L,body.hipBack))+Math.max(0,past(trail.R,body.hipBack)))
    settle(tilt,need,need>tilt.x?.016:.16,dt)
    if(tilt.x<1e-4)return
    const side=X.clone().applyQuaternion(world(Hips)),keep=[Chest,ThighL,ThighR].map(b=>[b,world(b)])
    const back=world(Spine),from=at(Chest)
    turnTo(Hips,world(Hips).premultiply(spin.setFromAxisAngle(side,tilt.x)))
    turnTo(Spine,back.premultiply(spin.setFromAxisAngle(side,tilt.x/2)))
    // Half of the shift goes to the pelvis, so neither end of the back jerks.
    Hips.position.add(from.sub(at(Chest)).multiplyScalar(.5).applyQuaternion(world(Hips.parent).invert()))
    Hips.updateMatrixWorld(true)
    for(const [b,q] of keep)turnTo(b,q)
  }

  // `support`: a turn that holds a foot by a point of its own, see turning.js.
  function feet(support){for(const s of ['L','R'])foot(s,support?.heldPivot(s))}
  function foot(s,held){
    const T=bones['Thigh'+s],S=bones['Shin'+s],F=bones['Foot'+s],O=bones['Toe'+s]
    const hip=at(T),foot=world(F),pivot=held??O.position
    const ball=held?at(F).add(pivot.clone().applyQuaternion(foot)):at(O)
    const l1=hip.distanceTo(at(S)),l2=at(S).distanceTo(at(F))
    const toward=()=>new Vector3(0,0,1).applyQuaternion(flat[s].clone().multiply(world(S).invert()).multiply(foot))
    // Toes too far out for the ankle: the knee turns towards them.
    const t=toward(),out=past(Math.atan2(t.x,t.z),body.toesOut)
    if(out){turnTo(T,world(T).premultiply(spin.setFromAxisAngle(hip.clone().sub(at(F)).normalize(),out)));turnTo(F,foot)}
    // Too steep, or the leg left far behind: the foot rolls over its ball, which stays where it is,
    // and the knee gives. In the air there is no ball to roll over: the thigh and the foot just turn.
    // In between the two share it, or a sharp handover would jerk the knee at toe-off.
    const contact=held?1:clamp((.14-ball.y)/.11,0,1),low=contact*contact*(3-2*contact)
    let rolled=0
    function roll(angle){
      rolled+=angle;foot.multiply(spin.setFromAxisAngle(X,angle))
      const line=at(F).lerp(ball.clone().sub(pivot.clone().applyQuaternion(foot)),low).sub(hip)
      const n=Math.min(line.length(),(l1+l2)*.9995);line.normalize()
      const pole=new Vector3(0,0,1).applyQuaternion(world(T));pole.addScaledVector(line,-pole.dot(line)).normalize()
      const c=clamp((l1*l1+n*n-l2*l2)/(2*l1*n),-1,1)
      const knee=line.clone().multiplyScalar(l1*c).addScaledVector(pole,l1*Math.sqrt(1-c*c)),shin=line.clone().multiplyScalar(n).sub(knee)
      turnTo(T,limb(knee,pole,new Quaternion()));turnTo(S,limb(shin,pole,new Quaternion()));turnTo(F,foot)
    }
    const late=past(Math.max(0,behind(s)),body.hipBack);if(late*low)roll(late*.9*low)
    if(late&&low<1){
      const shin=world(S)
      turnTo(T,world(T).premultiply(spin.setFromAxisAngle(X.clone().applyQuaternion(world(Hips)),-late*(1-low))))
      turnTo(S,shin);turnTo(F,foot)
    }
    const pitch=()=>Math.asin(clamp(toward().y,-1,1)),p=pitch(),goal=p-past(p,p>0?body.toesUp:body.toesDown)
    // Twice, for a foot that also leans sideways.
    if(goal!==p)for(let i=0;i<2;i++)roll(pitch()-goal)
    trail[s]=Math.max(0,behind(s))+tilt.x
    if(!rolled)return
    const bend=-2*Math.atan2(O.quaternion.x,O.quaternion.w)
    O.quaternion.setFromAxisAngle(X,-clamp(bend+rolled*(rolled>0?low:1),0,.85));O.updateMatrixWorld(true)
  }
  // A new shot can start at rest immediately after a run, so the pace of the arms is forgotten too.
  return {trunk,feet,reset(){tilt.x=tilt.v=trail.L=trail.R=0;resetGait()}}
}
