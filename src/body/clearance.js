// Keeps the arms outside the trunk and thighs. Performers are slimmer than the
// body here, and an arm that pumps past the hip would cut through it. A free arm
// turns out at the shoulder with elbow and wrist as they were, so the hand goes
// by beside the hip. An arm whose hand holds something swings its elbow out.
import {Matrix4,Quaternion,Vector3} from 'three'
import {limb as frame,shoulderReach,shoulderRoll} from '../motion/limits.js'

const {abs,max,min,sqrt}=Math,D=180/Math.PI
const smooth=(x,a,b)=>{const t=min(1,max(0,(x-a)/(b-a)));return t*t*(3-2*t)}

// The model hangs from the actor at this height.
const height=1.633
// Metres between skin and skin that the arm aims for, and the least it accepts.
const gap=.012,least=.003
// Seconds ahead that are looked at, at the speed of each point past each part.
const ahead=[0,.033,.067,.1],now=[0]
// Half-lives in seconds. The arm opens in time for the hip and stays open until
// the next swing, or it would jerk out and back at every stride.
const open=.038,close=.22
// Seconds a hand takes to be let go or taken over.
const handover=.15
// Raising the elbow against turning the upper arm about itself, which is preferred.
const lift=.4
// Degrees that a held hand may bend across, sideways and roll before the elbow
// stops swinging out, what the upper arm may roll in and out, and reach across.
const wrist={bend:66,side:23,roll:76},shoulder={roll:[-86,66],cross:48}

const parts=['Hips','Lumbar01','Lumbar02','Thorax01','Thorax02','Chest','ThighL','ThighR'],step=.02
// The part a bone of the skin belongs to.
const owner=name=>parts.indexOf(name.replace(/^ThighRoll\d+/,'Thigh').replace(/^(Glute|Groin)./,'Hips').replace('Spine','Lumbar01'))
// The body as elliptic slices across each part, read once from the skin at rest:
// centre and half width to the side, then front to back.
function slices({skeleton:{bones,boneInverses},geometry:{attributes:a}}){
  const of=bones.map(b=>owner(b.name)),inverse=parts.map(n=>boneInverses[bones.findIndex(b=>b.name===n)])
  const found=parts.map(()=>new Map()),p=new Vector3()
  for(let i=0;i<a.position.count;i++){
    const share=parts.map(()=>0)
    for(const [j,w] of [[a.skinIndex,a.skinWeight],[a.skinIndexB,a.skinWeightB]])for(let c=0;c<4;c++){
      const k=of[j.getComponent(i,c)];if(k>=0)share[k]+=w.getComponent(i,c)
    }
    for(const [k,s] of share.entries())if(s>.25){
      p.fromBufferAttribute(a.position,i).applyMatrix4(inverse[k]);const y=Math.round(p.y/step)
      const [x0,x1,z0,z1]=found[k].get(y)??[p.x,p.x,p.z,p.z]
      found[k].set(y,[min(x0,p.x),max(x1,p.x),min(z0,p.z),max(z1,p.z)])
    }
  }
  return found.map(rows=>{
    const from=min(...rows.keys()),list=[]
    for(let y=from,last;y<=max(...rows.keys());y++){const [x0,x1,z0,z1]=last=rows.get(y)??last;list.push([(x0+x1)/2,(x1-x0)/2,(z0+z1)/2,(z1-z0)/2])}
    return {from,rows:list}
  })
}
// How far a ball at `p` goes along `d` to leave a part, both in its frame.
function exit({from,rows},x,y,z,d,radius){
  const at=y/step-from,i=Math.floor(at);if(!(i>=0&&i<rows.length-1))return 0
  const a=rows[i],b=rows[i+1],mix=c=>a[c]+(b[c]-a[c])*(at-i),wide=mix(1)+radius,deep=mix(3)+radius
  const ex=(x-mix(0))/wide,ez=(z-mix(2))/deep,dx=d.x/wide,dz=d.z/deep
  const A=dx*dx+dz*dz,H=ex*dx+ez*dz,room=H*H-A*(ex*ex+ez*ez-1)
  return room>0?max(0,(sqrt(room)-H)/A):0
}

// Points of an arm that stay outside: bone, metres down it, radius of the flesh.
const elbow=['Forearm',.03,.045],forearm=[['Forearm',.09,.042],['Forearm',.18,.034]]
const hand=[['Hand',0,.03],['Index01',0,.017],['Middle01',0,.018],['Little01',0,.017],['Index02',0,.012],['Middle02',0,.012],
  ['Little02',0,.011],['Index03',.016,.009],['Middle03',.016,.009],['Ring03',.016,.009],['Little03',.014,.008],
  ['Thumb02',0,.014],['Thumb03',.018,.01]]

export function createClearance(rig,mesh){
  const B=rig.bones,body=slices(mesh),local=parts.map(()=>new Matrix4())
  const out=new Vector3(),S=new Vector3(),r=new Vector3(),u=new Vector3(),d=new Vector3(),at=new Vector3(),p=new Vector3(),axis=new Vector3()
  const reach={},q=new Quaternion(),turn=new Quaternion(),keep=new Quaternion()
  // One way of turning an arm about its shoulder, with a memory of its own.
  // `least reach`: a point too close to the axis cannot be helped by it.
  const way=(s,list,shortest)=>({shortest,x:0,v:0,known:false,was:new Float64Array(list.length*parts.length*3),
    points:list.map(([n,y,radius])=>({bone:B[n+s],tip:new Vector3(0,y,0),radius}))})
  const limbs=['L','R'].map((s,i)=>({s,side:i?-1:1,U:B['UpperArm'+s],F:B['Forearm'+s],H:B['Hand'+s],free:1,
    rest:B['Hand'+s].quaternion.clone().invert(),roll:shoulderRoll(i?-1:1),
    aside:way(s,[...forearm,...hand],.12),elbow:way(s,[elbow,...forearm],.05)}))

  // The angle about `axis` that takes every point clear, at each of the times ahead.
  function need(w,room,dt,times){
    let angle=0,o=0
    for(const {bone,tip,radius} of w.points){
      at.copy(tip).applyMatrix4(bone.matrixWorld);d.crossVectors(axis,r.copy(at).sub(S))
      const reach=d.length();d.divideScalar(reach)
      for(const [k,part] of body.entries()){
        p.copy(at).applyMatrix4(local[k]);u.copy(d).transformDirection(local[k])
        const {was}=w,fast=dt&&w.known?1/dt:0,vx=(p.x-was[o])*fast,vy=(p.y-was[o+1])*fast,vz=(p.z-was[o+2])*fast
        if(times===ahead){was[o]=p.x;was[o+1]=p.y;was[o+2]=p.z}
        o+=3
        for(const t of times)angle=max(angle,exit(part,p.x+vx*t,p.y+vy*t,p.z+vz*t,u,radius+room)/max(reach,w.shortest))
      }
    }
    return angle
  }
  function rotate(U,angle){
    U.getWorldQuaternion(q).premultiply(turn.setFromAxisAngle(axis,angle))
    U.quaternion.copy(U.parent.getWorldQuaternion(turn).invert()).multiply(q);U.updateMatrixWorld(true)
  }
  // Whether wrist and shoulder can be as they are.
  function fits({side,U,F,H,rest,roll}){
    q.copy(rest).multiply(H.quaternion);if(q.w<0)q.set(-q.x,-q.y,-q.z,-q.w)
    const own=2*Math.atan2(q.y,q.w);q.multiply(turn.setFromAxisAngle(p.set(0,1,0),-own))
    const a=2*Math.acos(min(1,q.w)),k=(a<1e-6?2:a/Math.sin(a/2))*D
    if(abs(own*D)>wrist.roll||abs(q.z*k)>wrist.bend||abs(q.x*k)>wrist.side)return false
    B.Chest.getWorldQuaternion(turn).invert()
    at.set(0,1,0).transformDirection(U.matrixWorld).applyQuaternion(turn);d.set(0,1,0).transformDirection(F.matrixWorld).applyQuaternion(turn)
    d.addScaledVector(at,-d.dot(at));const now=roll(at,frame(at,d,q)),[least,most]=shoulder.roll
    return now>least&&now<most&&shoulderReach(at,side,reach).cross<shoulder.cross
  }
  // The elbow of a hand that stays where it is, as far out as the joints allow.
  function swing(limb,dt,share){
    const {U,F,H,elbow}=limb,was=U.quaternion.clone(),set=part=>{
      U.quaternion.slerpQuaternions(was,to,part);U.updateMatrixWorld(true)
      H.quaternion.copy(F.getWorldQuaternion(q).invert()).multiply(keep);H.updateMatrixWorld(true)
    }
    H.getWorldQuaternion(keep);if(!clear(elbow,U,dt,share))return false
    const to=U.quaternion.clone();set(1);if(fits(limb))return true
    let a=0,b=1;for(let i=0;i<6;i++){const m=(a+b)/2;set(m);if(fits(limb))a=m;else b=m}
    set(a);return true
  }
  // Eases towards the angle needed, then takes out what is still inside.
  function clear(w,U,dt,share){
    const goal=min(.9,need(w,gap,dt,ahead));w.known=true
    if(dt){
      const y=2*Math.LN2/(goal>w.x?open:close),j=w.v+(w.x-goal)*y,e=Math.exp(-y*dt)
      w.x=goal+e*(w.x-goal+j*dt);w.v=e*(w.v-j*y*dt)
    }else{w.x=goal;w.v=0}
    if(w.x*share<1e-5)return false
    rotate(U,w.x*share)
    for(let i=0;i<3;i++){const more=need(w,least,0,now)*share;if(more<1e-4)break;rotate(U,more);w.x+=more}
    return true
  }

  // After the pose is final. `free`: how much of each hand holds nothing, 0 to 1.
  function step(dt,free){
    for(const [k,n] of parts.entries())local[k].copy(B[n].matrixWorld).invert()
    const floor=rig.model.matrixWorld.elements[13]-height
    for(const limb of limbs){
      const {s,U,F,H}=limb
      limb.free+=max(-dt/handover,min(dt/handover,free[s]-limb.free));if(!dt)limb.free=free[s]
      out.set(limb.side,0,0).transformDirection(B.Hips.matrixWorld);S.setFromMatrixPosition(U.matrixWorld)
      // Out to the side with the hand. The part about the arm itself weighs more.
      axis.crossVectors(r.setFromMatrixPosition(B['Middle01'+s].matrixWorld).sub(S),out);u.set(0,1,0).transformDirection(U.matrixWorld)
      const own=axis.dot(u);axis.multiplyScalar(lift).addScaledVector(u,(1-lift)*own).normalize()
      // A hand on the floor stays there.
      const moved=clear(limb.aside,U,dt,smooth(limb.free,0,1)*smooth(at.setFromMatrixPosition(H.matrixWorld).y-floor,.15,.35))
      // About the line to the wrist only the elbow moves.
      axis.setFromMatrixPosition(H.matrixWorld).sub(S).normalize()
      r.setFromMatrixPosition(F.matrixWorld).sub(S);if(d.crossVectors(axis,r).dot(out)<0)axis.negate()
      if(swing(limb,dt,1-smooth(limb.free,0,1))||moved)rig.settle(s)
    }
  }
  function reset(){for(const l of limbs){l.free=1;for(const w of [l.aside,l.elbow]){w.known=false;w.x=w.v=0}}}
  return {step,reset}
}
