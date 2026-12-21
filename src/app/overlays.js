// What can be drawn over the character: her skeleton and the feet that carry her.
import * as T from 'three'

// Left and right keep one colour each everywhere: skeleton, rings, labels, footfall strip.
export const tones={left:0x8fb0c2,right:0xcfa283,middle:0xe6e2d6}
const sideOf=name=>name.endsWith('L')?'left':name.endsWith('R')?'right':'middle'

// Instanced rods keep the finger chains readable on high-density screens.
export function createSkeletonView(scene,source){
  const rod=new T.CylinderGeometry(1,1,1,8),bead=new T.SphereGeometry(1,10,7)
  const layer=(geometry,order)=>{
    const material=new T.MeshBasicMaterial({transparent:true,opacity:.94,depthWrite:false,depthTest:false,toneMapped:false})
    const instances=new T.InstancedMesh(geometry,material,160)
    instances.renderOrder=order
    instances.frustumCulled=false
    scene.add(instances)
    return instances
  }
  const lines=layer(rod,4),joints=layer(bead,5)
  const m=new T.Matrix4(),s=new T.Vector3(),up=new T.Vector3(0,1,0),color=new T.Color()
  const p=new T.Vector3(),d=new T.Vector3(),q=new T.Quaternion()
  return visible=>{
    lines.visible=joints.visible=visible
    if(!visible)return
    lines.count=joints.count=0
    source.traverse(bone=>{
      if(!bone.isBone)return
      const digit=/0[123][LR]$/.test(bone.name)
      color.set(tones[sideOf(bone.name)])
      p.setFromMatrixPosition(bone.matrixWorld)
      s.setScalar(digit?.005:.012)
      joints.setColorAt(joints.count,color)
      joints.setMatrixAt(joints.count++,m.compose(p,q.identity(),s))
      if(!bone.parent.isBone)return
      d.setFromMatrixPosition(bone.parent.matrixWorld).sub(p)
      p.addScaledVector(d,.5)
      const r=digit?.0024:.0046
      s.set(r,d.length(),r)
      q.setFromUnitVectors(up,d.normalize())
      lines.setColorAt(lines.count,color)
      lines.setMatrixAt(lines.count++,m.compose(p,q,s))
    })
    for(const layer of [lines,joints])layer.instanceMatrix.needsUpdate=layer.instanceColor.needsUpdate=true
  }
}

// A ring on the floor under each foot that is down.
export function createContactRings(scene,bones){
  const rings=[['left','L'],['right','R']].map(([side,letter])=>{
    const ring=new T.Mesh(new T.RingGeometry(.15,.165,48),new T.MeshBasicMaterial({color:tones[side],toneMapped:false}))
    ring.rotation.x=-Math.PI/2;ring.visible=false;scene.add(ring)
    return {side,ring,foot:bones['Foot'+letter],toe:bones['Toe'+letter]}
  })
  const a=new T.Vector3(),b=new T.Vector3()
  return (visible,contact)=>{
    for(const {side,ring,foot,toe} of rings){
      ring.visible=visible&&!!contact[side]
      if(!ring.visible)continue
      a.setFromMatrixPosition(foot.matrixWorld).lerp(b.setFromMatrixPosition(toe.matrixWorld),.5)
      ring.position.set(a.x,.004,a.z)
    }
  }
}
