// Joints in the world: where a bone is, how it is turned, and turning it in place.
import {Quaternion,Vector3} from 'three'
export const at=o=>o.getWorldPosition(new Vector3())
export const world=o=>o.getWorldQuaternion(new Quaternion())
export const turnTo=(o,q)=>{o.quaternion.copy(world(o.parent).invert()).multiply(q);o.updateMatrixWorld(true)}

const own=new Quaternion(),parent=new Quaternion(),turn=new Quaternion()
export function rotate(o,axis,angle){
  o.getWorldQuaternion(own).premultiply(turn.setFromAxisAngle(axis,angle))
  o.quaternion.copy(o.parent.getWorldQuaternion(parent).invert()).multiply(own)
  o.updateMatrixWorld(true)
}
