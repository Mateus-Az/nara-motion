// How far a person in a suit can bend, in degrees, and how a joint is read. The last
// part of each range is eased, so a limb slows into its stop instead of hitting it.
import {Matrix4,Quaternion,Vector3} from 'three'
import {clamp} from './maths.js'
const R=Math.PI/180,D=180/Math.PI,Y=new Vector3(0,1,0)

export const range={armBack:[38,49],armRoll:[60,77],elbow:[125,145],headTurn:[50,68],headUp:[28,45],headDown:[28,42]}
// An angle in radians within a range [soft, hard]: free up to `soft`, never past `hard`.
export function ease(x,[soft,hard]){
  const s=soft*R,room=(hard-soft)*R
  return x<=s?x:s+room*(1-Math.exp((s-x)/room))
}
// How much of an angle, of either sign, is past its range.
export const past=(x,range)=>Math.sign(x)*(Math.abs(x)-ease(Math.abs(x),range))
export const asin=x=>Math.asin(clamp(x,-1,1))
export const acos=x=>Math.acos(clamp(x,-1,1))

const basis=new Matrix4(),bx=new Vector3(),by=new Vector3(),bz=new Vector3()
// The orientation of a bone that points along `dir` with its front towards `front`.
export function limb(dir,front,out){
  by.copy(dir).normalize();bx.crossVectors(by,front).normalize();bz.crossVectors(bx,by)
  return out.setFromRotationMatrix(basis.makeBasis(bx,by,bz))
}
// How far a rotation turns about the bone itself.
export function rollOf(q){
  const s=Math.hypot(q.y,q.w)
  return s<1e-6?0:2*Math.atan2(q.y*(q.w<0?-1:1),Math.abs(q.w))
}

// Upper arm roll in degrees, inwards positive, zero with the forearm ahead and
// the arm down or out. Read from a hanging arm it would turn over when the arm
// goes up, so it is read from the middle of the reach. `s`: 1 left, -1 right.
export function shoulderRoll(s){
  const rest=limb(new Vector3(s*.165,-.263,-.025),new Vector3(0,0,1),new Quaternion())
  const middle=new Vector3(s*.55,-.35,.75).normalize(),q=new Quaternion()
  const reference=new Quaternion().setFromUnitVectors(Y.clone().applyQuaternion(rest),middle).multiply(rest).invert()
  return (dir,upper)=>{
    const out=Math.max(0,dir.x*s)
    return s*rollOf(q.copy(reference).multiply(upper))*D+12-38*out*out
  }
}
// How far the upper arm is raised, behind the body and across it, in degrees.
// A raised arm has less room both ways: the joint stops it, then the head.
export function shoulderReach(dir,s,out){
  const high=Math.max(0,acos(-dir.y)*D-90)
  out.up=90+asin(dir.y)*D;out.back=asin(-dir.z)*D+.4*high;out.cross=asin(-dir.x*s)*D+.55*high
  return out
}
