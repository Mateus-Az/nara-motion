// The head behind the weapon: the eye on the line of the sight, and glances.
import {limitHead} from '../motion/limits.js'
import {at,axes,deg,facing,q,smooth,turn,turnTo,v} from './math.js'

const eye=v(-.032,.085,.085),across=(x,n)=>x.addScaledVector(n,-x.dot(n))

export function createSight({B,mass}){
  // Brings the eye down to the line of the sight: the head tilts over the stock
  // and the neck carries it there. Returns what the weapon still has to move.
  function meet(sight,look,part,{tilt,nod}){
    const line=v(0,0,1).applyQuaternion(look),root=at(B.Neck),most=deg(32)
    // Chest and pelvis give way to a shot one after the other: the head stays level.
    const level=turn(nod-1.6*(mass.chain[2]-mass.chain[3]),0,tilt)
    const head=facing(B.Head).slerp(q().copy(look).multiply(level),part),seen=eye.clone().applyQuaternion(head)
    const up=at(B.Head).sub(root),want=across(sight.clone().sub(seen).sub(root).sub(up),line).add(up).normalize()
    const top=v(0,1,0).applyQuaternion(facing(B.Chest)),far=top.angleTo(want)
    if(far>most)want.copy(top.applyAxisAngle(want.cross(top).normalize(),-most))
    const bend=q().slerp(q().setFromUnitVectors(up.normalize(),want),part)
    turnTo(B.Neck,facing(B.Neck).premultiply(bend));turnTo(B.Head,head)
    return across(at(B.Head).add(seen).sub(sight),line)
  }
  // Turns neck and head to look at a point, as far as a neck goes.
  function glance(point,part){
    if(part<=0)return
    const chest=facing(B.Chest),face=point.clone().sub(at(B.Head)).normalize(),side=v(0,1,0).cross(face).normalize()
    const goal=facing(B.Head).slerp(axes(side,face.clone().cross(side),face),part)
    const rel=limitHead(goal.premultiply(chest.clone().invert())),half=q().slerp(rel,.5)
    turnTo(B.Neck,facing(B.Neck).slerp(chest.clone().multiply(half),smooth(part,0,.3)));turnTo(B.Head,chest.multiply(rel))
  }
  // The head makes room, 0 to 1, while a rifle goes past it.
  function dodge(part,chest){
    if(part<=1e-3)return
    const lean=by=>q().setFromAxisAngle(v(0,0,1).applyQuaternion(chest),deg(by)*part),face=facing(B.Head).premultiply(lean(-4))
    turnTo(B.Neck,facing(B.Neck).premultiply(lean(-7)));turnTo(B.Head,face)
  }
  return {meet,glance,dodge}
}
