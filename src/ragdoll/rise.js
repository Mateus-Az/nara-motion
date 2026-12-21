// Getting up. The captured take nearest to how she lies plays whole, from the floor she lies
// on. Near its end the matcher already stands there, unseen, and the take hands over to it:
// the body blends while the feet get there in two small steps.
import {Quaternion,Vector3} from 'three'
import {body,bones,hz,width} from '../motion/format.js'
import {fade} from '../motion/maths.js'
import {leg} from '../motion/stance.js'
import {data,takes} from './getup-bank.js'
import {createPose} from './pose.js'

const Y=new Vector3(0,1,0),v=()=>new Vector3(),Q=()=>new Quaternion(),smooth=(x,a,b)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
const rate=1.3 // of the captured speed: the performer took their time
const entry=40 // frames of a take in which it may begin
const handover=.95 // s
const half=.2 // s: half-life of the difference between how she lies and how the take begins
// What counts for the choice: how she lies most of all, then the big joints.
const heavy={Spine:.4,Chest:.4,ThighL:.5,ThighR:.5,ShinL:.3,ShinR:.3,UpperArmL:.5,UpperArmR:.5,ForearmL:.1,ForearmR:.1}

const a=Q(),b=Q(),c=Q(),p=v(),r=v()
const turn=(i,k,out)=>out.fromArray(data,i*width+k*4)
const column=Object.fromEntries(bones.map(([n],k)=>[n,k]))
// The heading that lays row i nearest to a pelvis turned like `hips`, and what is left between them.
function lay(hips,i){
  a.copy(hips).multiply(turn(i,0,b).conjugate())
  return {yaw:2*Math.atan2(a.y,a.w),tilt:2*Math.acos(Math.min(1,Math.hypot(a.y,a.w)))}
}
const asVector=(q,out)=>{const s=q.w<0?-1:1,l=Math.hypot(q.x,q.y,q.z);return out.set(q.x,q.y,q.z).multiplyScalar(l<1e-7?2*s:2*s*Math.atan2(l,s*q.w)/l)}
const asQuaternion=(u,out)=>{const l=u.length();return l<1e-8?out.identity():out.setFromAxisAngle(p.copy(u).divideScalar(l),l)}

export function createRise(rig){
  const {bones:B}=rig,off=bones.map(v),offSpeed=bones.map(v),offHips=v(),offHipsSpeed=v(),pose=createPose(),before=createPose()
  const feet=['L','R'].map(s=>({s,from:v(),to:v(),turned:Q(),stood:Q()}))
  let take,cursor=0,yaw=0,place=v(),shift=v(),length=1,first=null

  // The take and the frame that begin nearest to a pose.
  function choose(now){
    let best=Infinity
    for(const t of takes)for(let i=t.from+3;i<t.from+entry;i+=4){
      let cost=2*lay(now.q.Hips,i).tilt**2
      for(const [n,w] of Object.entries(heavy))cost+=w*turn(i,column[n],b).angleTo(now.q[n])**2
      if(cost<best){best=cost;take=t;cursor=i}
    }
    return take
  }
  // The turn of a segment against its parent in the first frame; the head's holds the neck.
  const aim=(n,out)=>n==='Head'?turn(cursor,column.Neck,out).multiply(turn(cursor,column.Head,b)):turn(cursor,column[n],out)

  function sample(out){
    const i=Math.min(Math.floor(cursor),take.to-2),f=Math.min(1,cursor-i)
    for(const [k,[n]] of bones.entries())turn(i,k,out.q[n]).slerp(turn(i+1,k,b),f)
    out.hips.fromArray(data,i*width+body).lerp(r.fromArray(data,(i+1)*width+body),f)
    out.hips.applyAxisAngle(Y,yaw).add(place)
    out.q.Hips.premultiply(c.setFromAxisAngle(Y,yaw))
  }
  // From here the take carries her. The difference to how she lies, and to how she moves
  // since the pose `was` a time dt ago, fades away.
  function begin(now,was,dt){
    ({yaw}=lay(now.q.Hips,cursor));place.set(0,0,0);sample(pose);place.set(now.hips.x-pose.hips.x,0,now.hips.z-pose.hips.z);sample(pose)
    const at=cursor,gap=(from,to,n,out)=>asVector(a.copy(from.q[n]).multiply(b.copy(to.q[n]).conjugate()),out)
    cursor-=dt*hz*rate;sample(before);cursor=at
    for(const [k,[n]] of bones.entries()){gap(now,pose,n,off[k]);offSpeed[k].copy(off[k]).sub(gap(was,before,n,r)).divideScalar(dt)}
    offHips.subVectors(now.hips,pose.hips)
    offHipsSpeed.subVectors(was.hips,before.hips).sub(offHips).divideScalar(-dt)
    shift.set(0,0,0);first=null;length=(take.to-1-cursor)/hz/rate
    return {x:place.x,z:place.z,yaw}
  }
  const ankle=(from,s,at,turned)=>{
    at.copy(from.hips);turned.copy(from.q.Hips)
    for(const n of ['Thigh','Shin','Foot']){at.add(p.copy(B[n+s].position).applyQuaternion(turned));turned.multiply(from.q[n+s])}
  }
  // One frame into `out`; `stood` is the pose of the matcher. Returns how far it has taken over, 0 to 1.
  function step(dt,out,stood){
    cursor=Math.min(cursor+dt*hz*rate,take.to-1)
    const left=(take.to-1-cursor)/hz/rate,done=1-left/handover,w=smooth(done,0,1)
    sample(pose)
    pose.hips.addScaledVector(shift,smooth(1-left/length,0,.8))
    for(const [k,[n]] of bones.entries()){fade(off[k],offSpeed[k],half,dt);out.q[n].copy(asQuaternion(off[k],c)).multiply(pose.q[n])}
    fade(offHips,offHipsSpeed,half,dt);out.hips.copy(pose.hips).add(offHips)
    if(w){
      for(const f of feet){ankle(out,f.s,f.from,f.turned);ankle(stood,f.s,f.to,f.stood)}
      if(!first)first=feet.reduce((f,g)=>g.from.distanceToSquared(g.to)>f.from.distanceToSquared(f.to)?g:f)
    }
    for(const n in out.q)out.q[n].slerp(stood.q[n],w)
    out.hips.lerp(stood.hips,w)
    return Math.max(0,done)
  }
  // The legs, once the blended pose is on the skeleton: the foot that has further to go steps first.
  function land(done){
    if(done<=0)return
    for(const f of feet){
      const {s,from,to,turned,stood}=f,i=f===first?0:1,t=smooth(done,.02+.46*i,.5+.46*i),far=Math.hypot(to.x-from.x,to.z-from.z)
      from.lerp(to,t).y+=.2*t*(1-t)*Math.min(1,far/.12)
      leg(B,s,from,turned.slerp(stood,t),0)
    }
  }
  return {choose,aim,begin,step,land,clear:by=>shift.copy(by),get name(){return take?.name}}
}
