import {Vector3} from 'three'

// Keep authored drawings in weapon space. Translate their geometry once,
// so the animation only moves a rigid group about its own local datum.
export function mountCell(weapon,parts,position,palm,travel,deltaZ=0){
  const frame=weapon.children.find(m=>m.name.endsWith('_frame'))
  const prefix=frame.name.slice(0,-6)
  const root=parts.finish(),base=new Vector3(...position),grip=new Vector3(...palm)
  root.name=prefix+'_cell'
  for(const mesh of root.children){
    const finish=mesh.name.slice('carbine_'.length)
    const shared=weapon.getObjectByName(prefix+'_'+finish).material
    mesh.material.dispose()
    mesh.material=shared
    mesh.name=root.name+'_'+finish
    mesh.geometry.translate(-base.x,-base.y,-base.z)
    mesh.geometry.computeBoundingBox()
  }
  root.position.copy(base)
  frame.add(root)
  return {root,base,grip,travel,deltaZ}
}
