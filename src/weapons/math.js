// Vector helpers shared by the modules that carry a weapon.
import {Euler,MathUtils,Matrix4,Quaternion,Vector3} from 'three'

export const v=(...xyz)=>new Vector3(...xyz),q=()=>new Quaternion()
export const {clamp,smoothstep:smooth,smootherstep:glide,degToRad:deg}=MathUtils
export const axes=(x,y,z)=>q().setFromRotationMatrix(new Matrix4().makeBasis(x.normalize(),y.normalize(),z.normalize()))
export const turn=(x,y,z)=>q().setFromEuler(new Euler(x,y,z,'YXZ'))
// A smooth line through even samples, x from 0 to 1.
export function along(list,x){
  x*=list.length-1
  const i=Math.min(Math.floor(x),list.length-2),f=x-i,b=list[i],c=list[i+1],a=list[i-1]??2*b-c,d=list[i+2]??2*c-b
  return b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)))
}
// 0 at both ends, 1 in the middle.
export const hump=x=>Math.sin(Math.PI*clamp(x,0,1))**2

export const at=bone=>bone.getWorldPosition(v()),facing=bone=>bone.getWorldQuaternion(q())
const inverse=q()
export function turnTo(bone,world){
  bone.parent.getWorldQuaternion(inverse).invert()
  bone.quaternion.copy(inverse).multiply(world)
  bone.updateMatrixWorld(true)
}
