// The skin of the mannequin without a browser: the same skinning as the shader, the
// poses a person can take, and how much flesh each joint keeps.
//   node tools/skinning.mjs [another checkout of this project, to compare]
import {resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {Matrix4,Quaternion,Vector3} from 'three'

const R=Math.PI/180,v=(...a)=>new Vector3(...a),FRONT=v(0,0,1)
const limb=(dir,front)=>{
  const y=dir.clone().normalize(),x=y.clone().cross(front).normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,x.clone().cross(y)))
}
const about=(x,y,z,a)=>new Quaternion().setFromAxisAngle(v(x,y,z),a*R)
const world=b=>b.getWorldQuaternion(new Quaternion()),
  put=(b,q)=>{b.quaternion.copy(world(b.parent).invert()).multiply(q);b.updateMatrixWorld(true)}

// Every angle in degrees. Arms and legs take the same pose on both sides.
export function createPoser(rig){
  const B=rig.bones,rest=Object.fromEntries(Object.entries(B).map(([n,b])=>[n,[b.position.clone(),b.quaternion.clone()]]))
  // `up` raises the arm in the plane `plane`: 0 to the side, 90 ahead, above 90 across.
  const arm=({up=32,plane=0,elbow=20,roll=0,bend=0})=>{
    for(const [s,k] of [['L',1],['R',-1]]){
      const a=plane*R,u=up*R,dir=v(k*Math.cos(a)*Math.sin(u),-Math.cos(u),Math.sin(a)*Math.sin(u)),home=v(k*.55,-.35,.75).normalize()
      // The natural roll of a raised arm: the one of a reach straight ahead, carried over.
      const start=limb(v(k*.165,-.263,-.025),FRONT),
        q=new Quaternion().setFromUnitVectors(home,dir).multiply(new Quaternion().setFromUnitVectors(v(0,1,0).applyQuaternion(start),
          home)).multiply(start)
      const chest=world(B.Chest),F=q.clone().multiply(about(1,0,0,elbow))
      put(B['UpperArm'+s],chest.clone().multiply(q))
      put(B['Forearm'+s],chest.clone().multiply(F).multiply(about(0,1,0,k*roll/2)))
      put(B['Hand'+s],chest.clone().multiply(F).multiply(rest['Hand'+s][1]).multiply(about(0,0,1,k*bend)).multiply(about(0,1,0,k*roll)))
    }
  }
  const leg=({flex=0,out=2.5,knee=4,ankle=0,turn=0,side})=>{
    for(const [s,k] of [['L',1],['R',-1]]){
      if(side&&side!==s)continue
      const q=about(0,0,1,k*out).multiply(about(1,0,0,-flex)).multiply(limb(v(0,-1,0),FRONT)).multiply(about(0,1,0,-k*turn)),
        hips=world(B.Hips)
      put(B['Thigh'+s],hips.clone().multiply(q));q.multiply(about(1,0,0,-knee));put(B['Shin'+s],hips.clone().multiply(q))
      put(B['Foot'+s],hips.clone().multiply(q).multiply(limb(v(0,-1,0),FRONT).invert()).multiply(about(1,0,0,-ankle)))
    }
  }
  const trunk=({bend=0,lean=0,twist=0})=>{
    const all=about(0,1,0,twist).multiply(about(0,0,1,lean)).multiply(about(1,0,0,bend)),half=new Quaternion().slerp(all,.5),
      hips=world(B.Hips)
    put(B.Spine,hips.clone().multiply(half));put(B.Chest,hips.clone().multiply(all))
  }
  const head=({turn=0,nod=0})=>{
    const all=about(0,1,0,turn).multiply(about(1,0,0,nod));B.Neck.quaternion.identity().slerp(all,.5)
    B.Head.quaternion.copy(B.Neck.quaternion).invert().multiply(all)
  }
  return (pose={})=>{
    for(const [n,[p,q]] of Object.entries(rest)){B[n].position.copy(p);B[n].quaternion.copy(q)}
    rig.model.updateMatrixWorld(true)
    if(pose.trunk)trunk(pose.trunk);if(pose.head)head(pose.head);if(pose.arm)arm(pose.arm);for(const l of [pose.leg??[]].flat())leg(l)
    rig.model.updateMatrixWorld(true);rig.drive?.()
  }
}

// The vertex shader of the body, word for word, on the processor.
export function skin(mesh,out={}){
  const {skeleton,geometry:{attributes:a}}=mesh,n=a.position.count,bones=skeleton.bones.length,Q=new Float64Array(bones*4),
    D=new Float64Array(bones*4)
  const m=new Matrix4(),p=v(),q=new Quaternion(),s=v()
  skeleton.bones.forEach((b,i)=>{
    m.multiplyMatrices(b.matrixWorld,skeleton.boneInverses[i]);m.decompose(p,q,s);q.toArray(Q,i*4)
    D.set([.5*(q.w*p.x+p.y*q.z-p.z*q.y),.5*(q.w*p.y+p.z*q.x-p.x*q.z),.5*(q.w*p.z+p.x*q.y-p.y*q.x),-.5*(p.x*q.x+p.y*q.y+p.z*q.z)],i*4)
  })
  const sets=[[a.skinIndex,a.skinWeight],[a.skinIndexB,a.skinWeightB]].filter(x=>x[0]).map(x=>x.map(y=>y.array))
  const pos=out.pos??=new Float64Array(n*3),nor=out.nor??=new Float64Array(n*3),P=a.position.array,N=a.normal.array,r=[0,0,0,0],d=[0,0,0,0]
  for(let i=0;i<n;i++){
    r.fill(0);d.fill(0);const f=sets[0][0][i*4]*4
    for(const [J,W] of sets)for(let k=0;k<4;k++){
      let w=W[i*4+k];if(!w)continue;const j=J[i*4+k]*4
      if(Q[j]*Q[f]+Q[j+1]*Q[f+1]+Q[j+2]*Q[f+2]+Q[j+3]*Q[f+3]<0)w=-w
      for(let c=0;c<4;c++){r[c]+=w*Q[j+c];d[c]+=w*D[j+c]}
    }
    const l=1/Math.sqrt(r[0]*r[0]+r[1]*r[1]+r[2]*r[2]+r[3]*r[3]),x=r[0]*l,y=r[1]*l,z=r[2]*l,w=r[3]*l,
      e=d[0]*l,g=d[1]*l,h=d[2]*l,t=d[3]*l
    const tx=2*(w*e-t*x+y*h-z*g),ty=2*(w*g-t*y+z*e-x*h),tz=2*(w*h-t*z+x*g-y*e)
    for(const [src,dst,o] of [[P,pos,1],[N,nor,0]]){
      const X=src[i*3],Y=src[i*3+1],Z=src[i*3+2],ux=2*(y*Z-z*Y),uy=2*(z*X-x*Z),uz=2*(x*Y-y*X)
      dst[i*3]=X+w*ux+y*uz-z*uy+o*tx;dst[i*3+1]=Y+w*uy+z*ux-x*uz+o*ty;dst[i*3+2]=Z+w*uz+x*uy-y*ux+o*tz
    }
  }
  return {pos,nor}
}

// Flesh around a joint: the part of the skin that rests within `reach` of it,
// closed with lids where it is cut. Overlapping skin counts twice.
export function patch(mesh,centre,reach){
  const P=mesh.geometry.attributes.position.array,T=mesh.geometry.index.array,
    near=i=>Math.hypot(P[i*3]-centre.x,P[i*3+1]-centre.y,P[i*3+2]-centre.z)<reach
  const list=[],open=new Map,root=new Map,find=i=>{while(root.get(i)!==i)i=root.get(i);return i}
  for(let t=0;t<T.length;t+=3){
    const f=[T[t],T[t+1],T[t+2]];if(!f.every(near))continue;list.push(...f)
    for(const [a,b] of [[0,1],[1,2],[2,0]])if(!open.delete(f[b]*1e6+f[a]))open.set(f[a]*1e6+f[b],[f[a],f[b]])
  }
  for(const [a,b] of open.values())for(const i of [a,b])if(!root.has(i))root.set(i,i)
  for(const [a,b] of open.values())root.set(find(a),find(b))
  const lids=Map.groupBy([...open.values()],([a])=>find(a)),edges=new Map
  for(let t=0;t<list.length;t+=3)for(const [a,b] of [[0,1],[1,2],[2,0]]){
    const i=list[t+a],j=list[t+b];if(i<j)edges.set(i*1e6+j,[i,j,Math.hypot(...[0,1,2].map(c=>P[i*3+c]-P[j*3+c]))])
  }
  const at=(S,i)=>v(S[i*3],S[i*3+1],S[i*3+2])
  return {
    volume(S){
      let sum=0;const six=(a,b,c)=>a.dot(b.clone().cross(c))
      for(let t=0;t<list.length;t+=3)sum+=six(at(S,list[t]),at(S,list[t+1]),at(S,list[t+2]))
      for(const l of lids.values()){
        const m=v();for(const [a] of l)m.add(at(S,a));m.divideScalar(l.length);for(const [a,b] of l)sum+=six(at(S,b),at(S,a),m)
      }
      return sum/6
    },
    // How much the longest pulled 1 % of the edges grew.
    pull(S){
      const r=[...edges.values()].map(([i,j,l])=>Math.hypot(...[0,1,2].map(c=>S[i*3+c]-S[j*3+c]))/l).sort((a,b)=>a-b)
      return r[Math.floor(r.length*.99)]
    },
  }
}
const ahead=elbow=>({arm:{up:60,plane:60,elbow}})
// [name, joint, reach in metres, pose for an angle]
export const joints=[
  ['elbow','ForearmL',.09,ahead],
  ['knee','ShinL',.13,a=>({leg:{side:'L',flex:a*.6,knee:a}})],
  ['arm to the side','UpperArmL',.13,a=>({arm:{up:a,elbow:5}})],
  ['arm ahead','UpperArmL',.13,a=>({arm:{up:a,plane:90,elbow:5}})],
  ['hip','ThighL',.15,a=>({leg:{side:'L',flex:a*.8,knee:a*.8}})],
]
export function measure({rig,mesh}){
  const pose=createPoser(rig),rows={},out={};pose()
  const where=n=>v().setFromMatrixPosition(rig.bones[n].matrixWorld),patches=joints.map(([,j,r])=>patch(mesh,where(j),r))
  const fore=patch(mesh,where('ForearmL').lerp(where('HandL'),.5),.17),whole=mesh.geometry.attributes.position.array
  for(const [k,[name,,,make]] of joints.entries())
    rows[name]=[0,45,90,140].map(a=>{pose(make(a));return patches[k].volume(skin(mesh,out).pos)/patches[k].volume(whole)})
  const roll=[-78,0,78].map(r=>{
    pose({arm:{elbow:20,roll:r}});const S=skin(mesh,out).pos;return {volume:fore.volume(S)/fore.volume(whole),pull:fore.pull(S)}
  })
  return {rows,roll}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const percent=x=>(100*x).toFixed(1).padStart(6)
  for(const dir of [process.argv[2],fileURLToPath(new URL('..',import.meta.url))].filter(Boolean)){
    const {createBareRig}=await import(pathToFileURL(resolve(dir,'src/body/character.js'))),{rows,roll}=measure(createBareRig())
    console.log('\n'+dir,'· volume in % of the rest pose at 0, 45, 90 and 140 degrees')
    for(const [name,list] of Object.entries(rows))console.log(name.padEnd(16),list.map(percent).join(' '))
    console.log('forearm rolled -78, 0 and 78: volume',roll.map(r=>percent(r.volume)).join(' '),'· stretched skin',
      roll.map(r=>percent(r.pull)).join(' '))
  }
}
