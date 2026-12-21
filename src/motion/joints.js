// Joints in the world: where a bone is, how it is turned, and turning it in place.
// Walks local transforms instead of triggering three.js ancestor matrix rebuilds,
// and skips visual attachments and skin bones during IK updates (rig.drive updates
// the full skeleton at the end of the frame).
import {Quaternion,Vector3} from 'three'

const SKIN=/^(ArmRoll|ForearmRoll|ThighRoll|ShinRoll|Lumbar|Thorax|Neck0|Armpit|Deltoid|Elbow|Wrist|Glute|Groin|Kneecap|KneePit)/
const DISTAL=/(0[23]|^(Ring|Thumb)01)/
const skipIK=new WeakMap(),skipSkin=new WeakMap()
const isSkipped=(o,allFingers)=>{
  const cache=allFingers?skipSkin:skipIK
  let v=cache.get(o)
  if(v===undefined){v=!o.isBone||SKIN.test(o.name)||(!allFingers&&DISTAL.test(o.name));cache.set(o,v)}
  return v
}

function composeRigid(o){
  const e=o.matrix.elements,q=o.quaternion,p=o.position
  const x=q.x,y=q.y,z=q.z,w=q.w
  const x2=x+x,y2=y+y,z2=z+z
  const xx=x*x2,xy=x*y2,xz=x*z2,yy=y*y2,yz=y*z2,zz=z*z2
  const wx=w*x2,wy=w*y2,wz=w*z2
  e[0]=1-(yy+zz);e[1]=xy+wz;e[2]=xz-wy;e[3]=0
  e[4]=xy-wz;e[5]=1-(xx+zz);e[6]=yz+wx;e[7]=0
  e[8]=xz+wy;e[9]=yz-wx;e[10]=1-(xx+yy);e[11]=0
  e[12]=p.x;e[13]=p.y;e[14]=p.z;e[15]=1
}
function mulRigid(out,a,b){
  const ae=a.elements,be=b.elements,te=out.elements
  const a11=ae[0],a12=ae[4],a13=ae[8],a14=ae[12]
  const a21=ae[1],a22=ae[5],a23=ae[9],a24=ae[13]
  const a31=ae[2],a32=ae[6],a33=ae[10],a34=ae[14]
  const b11=be[0],b12=be[4],b13=be[8],b14=be[12]
  const b21=be[1],b22=be[5],b23=be[9],b24=be[13]
  const b31=be[2],b32=be[6],b33=be[10],b34=be[14]
  te[0]=a11*b11+a12*b21+a13*b31
  te[4]=a11*b12+a12*b22+a13*b32
  te[8]=a11*b13+a12*b23+a13*b33
  te[12]=a11*b14+a12*b24+a13*b34+a14
  te[1]=a21*b11+a22*b21+a23*b31
  te[5]=a21*b12+a22*b22+a23*b32
  te[9]=a21*b13+a22*b23+a23*b33
  te[13]=a21*b14+a22*b24+a23*b34+a24
  te[2]=a31*b11+a32*b21+a33*b31
  te[6]=a31*b12+a32*b22+a33*b32
  te[10]=a31*b13+a32*b23+a33*b33
  te[14]=a31*b14+a32*b24+a33*b34+a34
  te[3]=0;te[7]=0;te[11]=0;te[15]=1
}

// Updates world matrices of a bone and its active IK descendants.
export function update(o,allFingers=false){
  const s=o.scale
  if(s.x===1&&s.y===1&&s.z===1){
    composeRigid(o)
    if(o.parent)mulRigid(o.matrixWorld,o.parent.matrixWorld,o.matrix)
    else o.matrixWorld.copy(o.matrix)
  }else{
    o.updateMatrix()
    if(o.parent)o.matrixWorld.multiplyMatrices(o.parent.matrixWorld,o.matrix)
    else o.matrixWorld.copy(o.matrix)
  }
  o.matrixWorldNeedsUpdate=false
  const children=o.children
  for(let i=0;i<children.length;i++){
    const c=children[i]
    if(!isSkipped(c,allFingers))update(c,allFingers)
  }
}

export const worldInto=(o,out)=>o?out.setFromRotationMatrix(o.matrixWorld):out.identity()
export function atInto(o,out){
  out.copy(o.position)
  for(let p=o.parent;p;p=p.parent){
    if(p.scale.x!==1||p.scale.y!==1||p.scale.z!==1)out.multiply(p.scale)
    out.applyQuaternion(p.quaternion).add(p.position)
  }
  return out
}

export const at=o=>atInto(o,new Vector3())
export const world=o=>worldInto(o,new Quaternion())

const own=new Quaternion(),parent=new Quaternion(),turn=new Quaternion()
export function turnTo(o,q){
  o.quaternion.copy(worldInto(o.parent,parent).invert()).multiply(q).normalize()
  update(o)
}
export function rotate(o,axis,angle){
  worldInto(o,own).premultiply(turn.setFromAxisAngle(axis,angle))
  o.quaternion.copy(worldInto(o.parent,parent).invert()).multiply(own).normalize()
  update(o)
}
