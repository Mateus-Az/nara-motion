// Keeps the arms outside the trunk and thighs. Performers are slimmer than the
// body here, and an arm that pumps past the hip would cut through it. A free arm
// turns out at the shoulder with elbow and wrist as they were, so the hand goes
// by beside the hip. An arm whose hand holds something swings its elbow out.
import {Matrix4,Quaternion,Vector3} from 'three'
import {limb as frame,shoulderReach,shoulderRoll} from '../motion/limits.js'
import {update} from '../motion/joints.js'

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
    const from=min(...rows.keys()),to=max(...rows.keys()),count=to-from+1,flat=new Float64Array(count*4)
    for(let y=from,i=0,last;y<=to;y++,i+=4){
      const [x0,x1,z0,z1]=last=rows.get(y)??last
      flat[i]=(x0+x1)/2;flat[i+1]=(x1-x0)/2;flat[i+2]=(z0+z1)/2;flat[i+3]=(z1-z0)/2
    }
    return {from,last:count-1,rows:flat,yMin:from*step-1e-9,yMax:(from+count-1)*step+1e-9}
  })
}
// Rigid inverse of an orthonormal bone transform: transpose 3x3 and -R^T * t.
function invertRigid(out,src){
  const s=src.elements,d=out.elements
  const r00=s[0],r10=s[1],r20=s[2],r01=s[4],r11=s[5],r21=s[6],r02=s[8],r12=s[9],r22=s[10]
  const tx=s[12],ty=s[13],tz=s[14]
  d[0]=r00;d[1]=r01;d[2]=r02;d[3]=0
  d[4]=r10;d[5]=r11;d[6]=r12;d[7]=0
  d[8]=r20;d[9]=r21;d[10]=r22;d[11]=0
  d[12]=-(r00*tx+r10*ty+r20*tz)
  d[13]=-(r01*tx+r11*ty+r21*tz)
  d[14]=-(r02*tx+r12*ty+r22*tz)
  d[15]=1
}
// How far a ball at (x, y, z) goes along (dx0, dz0) to leave a part, both in its frame.
function exit(part,x,y,z,dx0,dz0,radius){
  const at=y/step-part.from,i=Math.floor(at);if(!(i>=0&&i<part.last))return 0
  const f=at-i,o=i<<2,r=part.rows
  const cx=r[o]+(r[o+4]-r[o])*f,wide=r[o+1]+(r[o+5]-r[o+1])*f+radius
  const cz=r[o+2]+(r[o+6]-r[o+2])*f,deep=r[o+3]+(r[o+7]-r[o+3])*f+radius
  const ex=(x-cx)/wide,ez=(z-cz)/deep,dx=dx0/wide,dz=dz0/deep
  const A=dx*dx+dz*dz,H=ex*dx+ez*dz,room=H*H-A*(ex*ex+ez*ez-1)
  return room>0?max(0,(sqrt(room)-H)/A):0
}

// Points of an arm that stay outside: bone, metres down it, radius of the flesh.
const elbow=['Forearm',.03,.045],forearm=[['Forearm',.09,.042],['Forearm',.18,.034]]
const hand=[['Hand',0,.03],['Index01',0,.017],['Middle01',0,.018],['Little01',0,.017],['Index02',0,.012],['Middle02',0,.012],
  ['Little02',0,.011],['Index03',.016,.009],['Middle03',.016,.009],['Ring03',.016,.009],['Little03',.014,.008],
  ['Thumb02',0,.014],['Thumb03',.018,.01]]

export function createClearance(rig,mesh){
  const B=rig.bones,body=slices(mesh),partBones=parts.map(n=>B[n]),local=parts.map(()=>new Matrix4())
  const out=new Vector3(),S=new Vector3(),r=new Vector3(),u=new Vector3(),d=new Vector3(),at=new Vector3(),p=new Vector3(),axis=new Vector3()
  const reach={},q=new Quaternion(),turn=new Quaternion(),keep=new Quaternion(),was=new Quaternion(),to=new Quaternion()
  // One way of turning an arm about its shoulder, with a memory of its own.
  // `least reach`: a point too close to the axis cannot be helped by it.
  const way=(s,list,shortest)=>({shortest,x:0,v:0,known:false,was:new Float64Array(list.length*parts.length*3),
    points:list.map(([n,y,radius])=>({bone:B[n+s],y,radius}))})
  const limbs=['L','R'].map((s,i)=>({s,side:i?-1:1,U:B['UpperArm'+s],F:B['Forearm'+s],H:B['Hand'+s],M:B['Middle01'+s],free:1,
    rest:B['Hand'+s].quaternion.clone().invert(),roll:shoulderRoll(i?-1:1),
    aside:way(s,[...forearm,...hand],.12),elbow:way(s,[elbow,...forearm],.05)}))

  // The angle about `axis` that takes every point clear, at each of the times ahead.
  function need(w,room,dt,times){
    let angle=0,o=0
    const pts=w.points,prev=w.was,fast=dt&&w.known?1/dt:0,record=times===ahead
    const ax=axis.x,ay=axis.y,az=axis.z,sx=S.x,sy=S.y,sz=S.z,shortest=w.shortest,nTimes=times.length
    for(let pi=0;pi<pts.length;pi++){
      const pt=pts[pi],e=pt.bone.matrixWorld.elements,ty=pt.y
      const atx=e[4]*ty+e[12],aty=e[5]*ty+e[13],atz=e[6]*ty+e[14]
      const rx=atx-sx,ry=aty-sy,rz=atz-sz
      let dx=ay*rz-az*ry,dy=az*rx-ax*rz,dz=ax*ry-ay*rx
      const len=sqrt(dx*dx+dy*dy+dz*dz),invLen=1/len
      dx*=invLen;dy*=invLen;dz*=invLen
      const invReach=1/max(len,shortest),rad=pt.radius+room
      for(let k=0;k<8;k++){
        const part=body[k],m=local[k].elements
        const py=m[1]*atx+m[5]*aty+m[9]*atz+m[13]
        if(record){
          const px=m[0]*atx+m[4]*aty+m[8]*atz+m[12]
          const pz=m[2]*atx+m[6]*aty+m[10]*atz+m[14]
          const vx=(px-prev[o])*fast,vy=(py-prev[o+1])*fast,vz=(pz-prev[o+2])*fast
          prev[o]=px;prev[o+1]=py;prev[o+2]=pz;o+=3
          const pyEnd=py+vy*.1
          if((py<part.yMin&&pyEnd<part.yMin)||(py>=part.yMax&&pyEnd>=part.yMax))continue
          const ux=m[0]*dx+m[4]*dy+m[8]*dz,uz=m[2]*dx+m[6]*dy+m[10]*dz
          for(let ti=0;ti<nTimes;ti++){
            const t=times[ti],ex=exit(part,px+vx*t,py+vy*t,pz+vz*t,ux,uz,rad)*invReach
            if(ex>angle)angle=ex
          }
        }else{
          if(py<part.yMin||py>=part.yMax)continue
          const px=m[0]*atx+m[4]*aty+m[8]*atz+m[12]
          const pz=m[2]*atx+m[6]*aty+m[10]*atz+m[14]
          const ux=m[0]*dx+m[4]*dy+m[8]*dz,uz=m[2]*dx+m[6]*dy+m[10]*dz
          const ex=exit(part,px,py,pz,ux,uz,rad)*invReach
          if(ex>angle)angle=ex
        }
      }
    }
    return angle
  }
  function rotate(U,angle){
    q.setFromRotationMatrix(U.matrixWorld).premultiply(turn.setFromAxisAngle(axis,angle))
    U.quaternion.copy(turn.setFromRotationMatrix(U.parent.matrixWorld).invert()).multiply(q).normalize()
    update(U,true)
  }
  // Whether wrist and shoulder can be as they are.
  function fits({side,U,F,H,rest,roll}){
    q.copy(rest).multiply(H.quaternion);if(q.w<0)q.set(-q.x,-q.y,-q.z,-q.w)
    const own=2*Math.atan2(q.y,q.w);q.multiply(turn.setFromAxisAngle(p.set(0,1,0),-own))
    const a=2*Math.acos(min(1,q.w)),k=(a<1e-6?2:a/Math.sin(a/2))*D
    if(abs(own*D)>wrist.roll||abs(q.z*k)>wrist.bend||abs(q.x*k)>wrist.side)return false
    turn.setFromRotationMatrix(B.Chest.matrixWorld).invert()
    at.set(0,1,0).transformDirection(U.matrixWorld).applyQuaternion(turn);d.set(0,1,0).transformDirection(F.matrixWorld).applyQuaternion(turn)
    d.addScaledVector(at,-d.dot(at));const now=roll(at,frame(at,d,q)),[least,most]=shoulder.roll
    return now>least&&now<most&&shoulderReach(at,side,reach).cross<shoulder.cross
  }
  // The elbow of a hand that stays where it is, as far out as the joints allow.
  function swing(limb,dt,share){
    const {U,F,H,elbow}=limb
    if(share<=0){clear(elbow,U,dt,0);return false}
    was.copy(U.quaternion);keep.setFromRotationMatrix(H.matrixWorld)
    if(!clear(elbow,U,dt,share))return false
    to.copy(U.quaternion)
    const set=part=>{
      U.quaternion.slerpQuaternions(was,to,part);update(U,true)
      H.quaternion.copy(q.setFromRotationMatrix(F.matrixWorld).invert()).multiply(keep);update(H,true)
    }
    set(1);if(fits(limb))return true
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
    for(let k=0;k<8;k++)invertRigid(local[k],partBones[k].matrixWorld)
    const floor=rig.model.matrixWorld.elements[13]-height
    for(let li=0;li<2;li++){
      const limb=limbs[li],{s,U,F,H,M}=limb
      limb.free+=max(-dt/handover,min(dt/handover,free[s]-limb.free));if(!dt)limb.free=free[s]
      out.set(limb.side,0,0).transformDirection(B.Hips.matrixWorld);S.setFromMatrixPosition(U.matrixWorld)
      // Out to the side with the hand. The part about the arm itself weighs more.
      axis.crossVectors(r.setFromMatrixPosition(M.matrixWorld).sub(S),out);u.set(0,1,0).transformDirection(U.matrixWorld)
      const own=axis.dot(u);axis.multiplyScalar(lift).addScaledVector(u,(1-lift)*own).normalize()
      // A hand on the floor stays there.
      const freeShare=smooth(limb.free,0,1)
      const moved=clear(limb.aside,U,dt,freeShare*smooth(at.setFromMatrixPosition(H.matrixWorld).y-floor,.15,.35))
      // About the line to the wrist only the elbow moves.
      axis.setFromMatrixPosition(H.matrixWorld).sub(S).normalize()
      r.setFromMatrixPosition(F.matrixWorld).sub(S);if(d.crossVectors(axis,r).dot(out)<0)axis.negate()
      if(swing(limb,dt,1-freeShare)||moved)rig.settle(s)
    }
  }
  function reset(){for(const l of limbs){l.free=1;for(const w of [l.aside,l.elbow]){w.known=false;w.x=w.v=0}}}
  return {step,reset}
}
