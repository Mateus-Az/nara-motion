// The weapons in their holders: rifle on the back, pistol on the right thigh.
import {at,deg,facing,turn} from './math.js'
import {kinds} from './kinds.js'

export function createHolsters({B,actor,guns,sequence}){
  const thigh=facing(B.ThighR).premultiply(facing(actor).invert()).invert()
  const racks=Object.fromEntries(Object.entries(kinds).map(([kind,{rack:[point,turned]}])=>[kind,{point:point.clone(),turned}]))
  // Place and turn of a holder in the world. A rifle just hung swings a little.
  function socket(kind,pos,rot){
    const {point,turned}=racks[kind],rifle=kind==='rifle',from=rifle?B.Chest:B.ThighR,{hung}=sequence
    const frame=facing(from);if(!rifle)frame.multiply(thigh)
    pos.copy(point).applyQuaternion(frame).add(at(from));rot.copy(frame).multiply(turned)
    if(rifle&&hung<1){
      const swing=Math.exp(-hung/.15)
      rot.multiply(turn(deg(4)*swing*Math.sin(17*hung),deg(2.5)*swing*Math.sin(14*hung),0))
    }
  }
  // Puts an object of the body at a place in the world.
  function place(o,pos,rot){
    o.position.copy(pos);actor.worldToLocal(o.position)
    o.quaternion.copy(facing(actor).invert()).multiply(rot)
  }
  function hang(pos,rot){
    for(const kind in guns){socket(kind,pos,rot);place(guns[kind].root,pos,rot);if(guns[kind].holster)place(guns[kind].holster,pos,rot)}
  }
  // The suit adds padding between the body and what hangs on it.
  function fit(dressed){
    racks.rifle.point.z=dressed?-.15:kinds.rifle.rack[0].z
    if(dressed)racks.pistol.point.set(-.15,-.105,.008);else racks.pistol.point.copy(kinds.pistol.rack[0])
  }
  return {socket,place,hang,fit}
}
