// Knocked down: she falls as a body with weight, comes to rest and gets up again.
// While `phase` is set the ragdoll owns the skeleton and the matcher does not run.
import {Matrix4,Quaternion,Vector3} from 'three'
import {brace,createSegments,segments} from './body.js'
import {createWorld} from './solver.js'
import {createPose,createPoser} from './pose.js'
import {clamp} from '../motion/maths.js'

const X=new Vector3(1,0,0),v=()=>new Vector3(),Q=()=>new Quaternion(),smooth=(x,a,b)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
const calm=.05,settled=.2 // m/s that count as lying still, and for how many seconds
const shove=.12 // s that a push lasts
const fastest=14 // rad/s: more than that between two frames is a cut, not a swing

export function createRagdoll(rig,actor,matcher){
  const {bones:B}=rig,poser=createPoser(rig),pose=createPose()
  rig.model.updateMatrixWorld(true)
  const world=n=>B[n].getWorldQuaternion(Q())
  const rest=Object.fromEntries(segments.slice(1).map(([n,parent])=>[n,world(parent).invert().multiply(world(n))]))
  const {bodies,joints,pairs}=createSegments(n=>rest[n].clone()),guards=[false,true].map(ahead=>brace(n=>rest[n].clone(),ahead))
  const list=Object.values(bodies),tied=Object.values(joints),sim=createWorld(list,tied,pairs)
  // The last two frames of every segment, for the speed she falls with.
  const seen=list.map(o=>({bone:B[o.name],p:[v(),v()],q:[Q(),Q()]})),q=Q(),p=v()
  let frames=0,gap=0,phase=null,still=0
  const neck={was:Q(),half:Q()},toes={L:Q(),R:Q()}

  function watch(dt){
    gap=dt;frames=Math.min(2,frames+1)
    for(const [i,{bone,p,q}] of seen.entries()){
      p[1].copy(p[0]);q[1].copy(q[0])
      q[0].setFromRotationMatrix(bone.matrixWorld);p[0].copy(list[i].mid).applyMatrix4(bone.matrixWorld)
    }
  }
  // What hangs on her goes along: a weapon in her hands stays in the firing one, the rest in its holder.
  const gear=[]
  function pack(){
    gear.length=0
    for(const [kind,{root,holster}] of Object.entries(matcher.arms?.guns??{}))for(const o of [root,holster])if(o){
      const near=o===root&&matcher.arms.state.phase!=='away'&&matcher.arms.state.kind===kind&&matcher.arms.route()>.3
      const bone=near?B.HandR:kind==='rifle'?B.Chest:B.ThighR
      o.updateMatrix();gear.push({o,bone,on:new Matrix4().copy(bone.matrixWorld).invert().multiply(actor.matrixWorld).multiply(o.matrix)})
    }
  }
  const place=new Matrix4()
  function hang(){
    for(const {o,bone,on} of gear){
      place.copy(actor.matrixWorld).invert().multiply(bone.matrixWorld).multiply(on).decompose(o.position,o.quaternion,o.scale);o.updateMatrixWorld(true)
    }
  }
  function take(){
    actor.updateMatrixWorld(true);poser.read(pose);pack()
    for(const [i,o] of list.entries()){
      const {bone,p:[now,before],q:[turned,was]}=seen[i]
      o.v.set(0,0,0);o.w.set(0,0,0)
      if(frames===2&&gap){
        o.v.subVectors(now,before).divideScalar(gap)
        q.copy(was).conjugate().premultiply(turned);if(q.w<0)q.set(-q.x,-q.y,-q.z,-q.w)
        o.w.set(q.x,q.y,q.z).multiplyScalar(2/gap).clampLength(0,fastest)
      }
      o.q.setFromRotationMatrix(bone.matrixWorld);o.p.copy(o.mid).applyMatrix4(bone.matrixWorld)
    }
    for(const j of tied){
      const at=p.setFromMatrixPosition(B[j.name==='Head'?'Neck':j.name].matrixWorld)
      for(const [o,out] of [[j.a,j.at],[j.b,j.to]])out.copy(at).sub(o.p).applyQuaternion(q.copy(o.q).conjugate())
      j.from.copy(j.a.q).conjugate().multiply(j.b.q);j.aim.copy(j.from);j.strength=1
    }
    neck.was.copy(pose.q.Neck);for(const s of 'LR')toes[s].copy(pose.q['Toe'+s])
    sim.reset()
  }

  // What is left of her muscles: they hold for a moment and give way; the arms and the neck last longest.
  let guard=null
  function muscles(t){
    const body=1-smooth(t,.03,.34),arms=.6*(1-smooth(t,.6,1.3)),turn=smooth(t,.05,.35)
    // By now it shows which way she goes down.
    if(!guard&&t>.06){const {Chest}=bodies;guard=guards[+(p.set(0,0,1).applyQuaternion(Chest.q).dot(Chest.v)>0)]}
    for(const j of tied){
      j.strength=/Arm|arm|Hand|Head/.test(j.name)?arms:body
      if(guard&&turn<1)j.aim.slerpQuaternions(j.from,guard[j.name],turn)
    }
  }
  const touching=s=>bodies['Foot'+s].balls.some(k=>k.c.y<k.r+.01)
  function show(dt){
    // Under a blow the solver leaves a joint a few degrees past its stop: what is shown never is.
    const of=(a,b,out)=>{if(joints[b].limit(q.copy(bodies[a].q).conjugate().multiply(bodies[b].q),out)===false)out.copy(q)}
    pose.q.Hips.copy(bodies.Hips.q)
    pose.hips.copy(bodies.Hips.mid).negate().applyQuaternion(bodies.Hips.q).add(bodies.Hips.p)
    for(const [n,parent] of segments)if(parent&&n!=='Head')of(parent,n,pose.q[n])
    // Neck and head share the bend, from the share they had.
    of('Chest','Head',pose.q.Head);neck.half.identity().slerp(pose.q.Head,.5)
    pose.q.Neck.copy(neck.was).slerp(neck.half,smooth(sim.time,0,.4));pose.q.Head.premultiply(q.copy(pose.q.Neck).invert())
    for(const s of 'LR')pose.q['Toe'+s].slerpQuaternions(toes[s],toe(s,q),smooth(sim.time,0,.25))
    present(dt)
  }
  // Toes bend where the ball of the foot carries weight with the heel up.
  const toe=(s,out)=>{
    const foot=B['Foot'+s].getWorldQuaternion(out),down=Math.asin(clamp(-p.set(0,0,1).applyQuaternion(foot).y,-1,1)),sole=p.set(0,1,0).applyQuaternion(foot).y
    const near=1-smooth(B['Toe'+s].getWorldPosition(p).y,.05,.13)
    return out.setFromAxisAngle(X,-clamp(down,0,.85)*near*smooth(sole,0,.3))
  }
  // The pose on the skeleton, with the body as a whole under it for whoever reads where she is.
  function present(dt){
    const {state}=matcher,{x,z}=pose.hips
    if(dt){state.vx=(x-state.x)/dt;state.vz=(z-state.z)/dt;state.speed=Math.hypot(state.vx,state.vz)}
    state.x=actor.position.x=x;state.z=actor.position.z=z
    state.contact={left:touching('L'),right:touching('R')}
    actor.updateMatrixWorld(true);poser.write(pose,dt)
    const deep=under();if(deep){B.Hips.position.y+=deep;pose.hips.y+=deep;B.Hips.updateMatrixWorld(true)}
    hang()
  }
  // How far the pose on the skeleton is in the floor: a joint put back in its range moves what hangs on it.
  function under(){
    let deep=0
    for(const o of list)for(const k of o.balls){
      const front=k.tip&&B[k.tip];p.copy(k.at).add(o.mid)
      if(front)p.sub(front.position)
      deep=Math.max(deep,k.r-p.applyMatrix4((front||B[o.name]).matrixWorld).y+(phase==='falling'?k.low:0))
    }
    return deep
  }
  function start(){take();phase='falling';still=0;guard=null;return true}
  // A shove: `point` on her in the world, `impulse` in N s. Most of it lands there, the rest of the trunk takes a share.
  function hit({point,impulse}){
    if(!phase)start()
    const nearest=list.reduce((a,b)=>b.p.distanceToSquared(point)<a.p.distanceToSquared(point)?b:a),{Hips,Spine,Chest}=bodies
    for(const [o,share] of [[nearest,.55],[Hips,.15],[Spine,.15],[Chest,.15]])sim.pushes.push({o,until:sim.time+shove,
      at:o===nearest?v().copy(point).sub(o.p).applyQuaternion(q.copy(o.q).conjugate()):v(),force:v().copy(impulse).multiplyScalar(share/shove)})
    return true
  }
  function step(dt){
    sim.boxes=[...matcher.arms?.walls??[],matcher.wall].filter(Boolean)
    if(phase==='falling'){
      sim.advance(dt,(t,part)=>{
        muscles(t);sim.drag=.2+7*smooth(t,1.1,2.6)
        still=sim.speed<calm?still+part:0
        if(still>settled){phase='down';return false}
      })
    }
    show(dt)
  }
  return {hit,fall:()=>!phase&&start(),step,watch,forget(){frames=0;phase=null},sim,joints,bodies,get phase(){return phase}}
}
