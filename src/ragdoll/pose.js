// A whole pose as numbers of its own: where the pelvis is and how it is turned in the
// world, and the turn of every other bone against the one it hangs from. The upper arm
// is kept against the chest, as in the banks.
import {Quaternion,Vector3} from 'three'
import {bones as banked} from '../motion/format.js'

const fingers=['Thumb','Index','Middle','Ring','Little'].flatMap(n=>['01','02','03'].map(j=>n+j))
export const names=[...banked.map(([n])=>n),...['L','R'].flatMap(s=>['Toe',...fingers].map(n=>n+s))]
const late=names.slice(banked.length+1).filter(n=>!n.startsWith('Toe'))

export const createPose=()=>({hips:new Vector3(),q:Object.fromEntries(names.map(n=>[n,new Quaternion()]))})
export function copyPose(from,to){to.hips.copy(from.hips);for(const n of names)to.q[n].copy(from.q[n]);return to}

export function createPoser(rig){
  const {bones:B}=rig,q=new Quaternion()
  function read(pose){
    pose.hips.setFromMatrixPosition(B.Hips.matrixWorld)
    for(const n of names)pose.q[n].copy(B[n].quaternion)
    B.Hips.getWorldQuaternion(pose.q.Hips)
    for(const s of 'LR')pose.q['UpperArm'+s].premultiply(B['Clavicle'+s].quaternion)
    return pose
  }
  function write(pose){
    const {Hips}=B,parent=Hips.parent
    parent.updateWorldMatrix(true,false)
    for(const n of names)B[n].quaternion.copy(pose.q[n])
    parent.worldToLocal(Hips.position.copy(pose.hips));Hips.quaternion.premultiply(parent.getWorldQuaternion(q).invert())
    for(const s of 'LR')B['UpperArm'+s].quaternion.premultiply(q.copy(B['Clavicle'+s].quaternion).invert())
    Hips.updateMatrixWorld(true)
  }
  // The bones that motion does not own read the pose once it is there; the fingers they would move stay as given.
  function finish(pose){
    rig.drive(undefined,true) // at once: no share of the last pose of the matcher in shoulders and hands
    for(const n of late)B[n].quaternion.copy(pose.q[n])
    for(const s of 'LR')B['Hand'+s].updateMatrixWorld(true)
  }
  return {read,write,finish}
}
