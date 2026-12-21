// Reads .bvh files into world poses: per frame, position in metres and turn of every joint.
import {readFileSync} from 'node:fs'
import {Euler,Quaternion,Vector3} from 'three'
import {hz} from '../src/motion/format.js'

const v=(...xyz)=>new Vector3(...xyz),rad=Math.PI/180

// What the joints of 100STYLE are called in the other captures. Its back has four joints between hips and neck.
const styled=[['Spine','Chest'],['Spine1','Chest4'],...['Left','Right'].flatMap(s=>
  [['Shoulder','Collar'],['Arm','Shoulder'],['ForeArm','Elbow'],['Hand','Wrist'],['UpLeg','Hip'],['Leg','Knee'],['Foot','Ankle'],['ToeBase','Toe']].map(([a,b])=>[s+a,s+b]))]

// `cmu`: files in inches, with other channels and the rest pose as first frame.
export function read(file,cmu){
  const [header,body]=readFileSync(file,'utf8').split(/\bMOTION\s+/),unit=cmu?.056444:.01
  const stack=[],list=[],style=/JOINT Chest4/.test(header);let cur,ch=0
  for(const line of header.split(/\r?\n/)){
    const [tag,id,...a]=line.trim().split(/\s+/)
    if(tag==='ROOT'||tag==='JOINT'){cur={id,parent:stack.at(-1),at:ch,o:v()};list.push(cur)}
    else if(tag==='End'){cur={id:stack.at(-1).id+'End',parent:stack.at(-1),end:true,o:v()};list.push(cur)}
    else if(tag==='{')stack.push(cur)
    else if(tag==='}')stack.pop()
    else if(tag==='OFFSET'&&cur)cur.o.set(+id,+a[0],+a[1]).multiplyScalar(unit)
    else if(tag==='CHANNELS'){
      if(!a.join(' ').endsWith(style?'Yrotation Xrotation Zrotation':cmu?'Zrotation Yrotation Xrotation':'Zrotation Xrotation Yrotation'))throw Error(file);ch+=+id
    }
  }
  const lines=body.trim().split(/\r?\n/),fps=Math.round(1/+lines[1].split(':')[1]),e=new Euler()
  const solve=row=>{
    const x=row.trim().split(/\s+/).map(Number),pose={}
    for(const b of list){
      const q=new Quaternion(),p=v()
      if(!b.end){
        const k=b.parent?b.at:3;q.setFromEuler(style?e.set(x[k+1]*rad,x[k]*rad,x[k+2]*rad,'YXZ'):cmu?e.set(x[k+2]*rad,x[k+1]*rad,x[k]*rad,'ZYX'):e.set(x[k+1]*rad,x[k+2]*rad,x[k]*rad,'ZXY'))
      }
      if(b.parent){const a=pose[b.parent.id];p.copy(b.o).applyQuaternion(a.q).add(a.p);q.premultiply(a.q)}
      else p.fromArray(x).multiplyScalar(unit)
      pose[b.id]={p,q}
    }
    if(style){const mid=pose.Chest2.q;Object.assign(pose,Object.fromEntries(styled.map(([a,b])=>[a,pose[b]])));pose.Spine={p:pose.Spine.p,q:mid}}
    if(cmu){pose.NeckLow=pose.Neck;pose.Neck=pose.Neck1}
    return pose
  }
  const all=lines.slice(2).filter(l=>l.trim()).map(solve),rest=cmu?all.shift():null
  return {poses:resample(all,fps),rest}
}
// Brings every take to the bank rate. Slow ones follow a curve, not chords.
export function resample(all,fps){
  const poses=[]
  for(let t=0;t<=all.length-1;t+=fps/hz){
    const i=Math.floor(t),f=t-i,at=j=>all[Math.min(all.length-1,Math.max(0,i+j))]
    if(f<1e-6){poses.push(at(0));continue}
    const pose={}
    for(const id of Object.keys(at(0))){
      const [a,b,c,d]=[-1,0,1,2].map(j=>at(j)[id].p),p=v()
      for(const k of ['x','y','z'])p[k]=b[k]+.5*f*(c[k]-a[k]+f*(2*a[k]-5*b[k]+4*c[k]-d[k]+f*(3*(b[k]-c[k])+d[k]-a[k])))
      pose[id]={p,q:at(0)[id].q.clone().slerp(at(1)[id].q,f)}
    }
    poses.push(pose)
  }
  return poses
}
