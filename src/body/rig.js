// Bind coordinates are authored in metres from the floor, facing +Z.
// All long bones point along local +Y. Local +Z faces the front of the suit.
import {Bone,Group,Matrix4,Quaternion,Skeleton,Vector3} from 'three'
import {addExtremities} from '../suit/extremities.js'

const v=(...xyz)=>new Vector3(...xyz)
const q=()=>new Quaternion()
// The model hangs from the actor at this height; the bones are measured from it.
const base=1.633

function frame(axis){
  const y=axis.clone().normalize(),x=y.clone().cross(v(0,0,1)).normalize()
  return q().setFromRotationMatrix(new Matrix4().makeBasis(x,y,x.clone().cross(y)))
}

function makeHand(side,start){
  // Coordinates on the hand: distance to the fingertips, distance toward
  // the index finger, distance toward the back of the hand.
  const orientation=frame(v(.26*side,-.96,.097))
  const down=v(0,1,0).applyQuaternion(orientation)
  const front=v(0,0,1).applyQuaternion(orientation)
  const out=v(-side,0,0).applyQuaternion(orientation)
  const point=(d,f=0,o=0)=>start.clone().addScaledVector(down,d).addScaledVector(front,f).addScaledVector(out,o)
  const digits=[]
  const rows=[
    ['Index', .082,.032,.037,.024,.017],
    ['Middle',.087,.010,.042,.027,.018],
    ['Ring',  .083,-.012,.038,.025,.018],
    ['Little',.074,-.032,.031,.020,.015],
    ['Thumb', .023,.025,.037,.027,.022],
  ]
  for(const [i,[name,d,f,...lengths]] of rows.entries()){
    const thumb=i===4
    const points=[point(d,f,thumb?-.010:.001)]
    for(let j=0;j<3;j++){
      const axis=thumb
        ? down.clone().multiplyScalar([.43,.68,.82][j]).addScaledVector(front,[.71,.56,.32][j]).addScaledVector(out,-.42)
        : down.clone().addScaledVector(front,(1.5-i)*.05).addScaledVector(out,-.06-.10*j)
      points.push(points[j].clone().addScaledVector(axis.normalize(),lengths[j]))
    }
    digits.push({name,points})
  }
  return {side,orientation,down,front,out,point,digits}
}

export function createRig(){
  const model=new Group(),bones={},positions={},rotations={},hands=[]
  model.name='Nara'
  function add(name,parent,position,rotation=q()){
    const bone=new Bone()
    bone.name=name
    bone.position.copy(position)
    bone.quaternion.copy(rotation)
    if(parent){
      const inverse=rotations[parent].clone().invert()
      bone.position.sub(positions[parent]).applyQuaternion(inverse)
      bone.quaternion.premultiply(inverse)
    }else bone.position.y-=base
    const owner=parent?bones[parent]:model
    owner.add(bone)
    bones[name]=bone
    positions[name]=position
    rotations[name]=rotation
  }
  add('Hips',null,v(0,.935,-.019))
  add('Spine','Hips',v(0,1.113,-.014))
  add('Chest','Spine',v(0,1.288,-.021))
  add('Head','Chest',v(0,1.534,-.022))
  for(const side of [1,-1]){
    const suffix=side>0?'L':'R'
    const arm=v(side*.180,1.413,-.023),elbow=v(side*.345,1.150,-.048),wrist=v(side*.451,.916,.010)
    const hip=v(side*.093,.925,-.020),knee=v(side*.111,.509,.016),shoe=v(side*.123,.116,-.037)
    const limb=(name,parent,a,b)=>add(name+suffix,parent,a,b?frame(b.clone().sub(a)):q())
    limb('Thigh','Hips',hip,knee)
    limb('Shin','Thigh'+suffix,knee,shoe)
    limb('Foot','Shin'+suffix,shoe)
    limb('UpperArm','Chest',arm,elbow)
    limb('Forearm','UpperArm'+suffix,elbow,wrist)
    const hand=makeHand(side,wrist)
    hands.push(hand)
    add('Hand'+suffix,'Forearm'+suffix,wrist,hand.orientation)
    for(const {name,points} of hand.digits){
      let parent='Hand'+suffix
      for(let j=0;j<3;j++){
        const joint=name+'0'+(j+1)
        limb(joint,parent,points[j],points[j+1])
        parent=joint+suffix
      }
    }
  }
  model.updateMatrixWorld(true)
  const skeleton=new Skeleton(Object.values(bones))
  addExtremities(model,bones,skeleton,hands)
  return {model,bones,skeleton}
}
