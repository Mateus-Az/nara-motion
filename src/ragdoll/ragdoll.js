// Knocked down: she falls as a body with weight, comes to rest and gets up again.
// While `phase` is set the ragdoll owns the skeleton and the matcher does not run.
//   falling    the body of solver.js, muscles giving way
//   down       lying still
//   gathering  the same body, its muscles drawing it to the first frame of a take
//   rising     the take of rise.js, handing over to the matcher at its end
import {Matrix4,Quaternion,Vector3} from 'three'
import {push} from '../app/collision.js'
import {at,rotate,turnTo,world} from '../motion/joints.js'
import {createBodyLimits} from '../motion/limits.js'
import {clamp} from '../motion/maths.js'
import {brace,createSegments,segments} from './body.js'
import {copyPose,createPose,createPoser} from './pose.js'
import {createRise} from './rise.js'
import {createWorld} from './solver.js'

const X=new Vector3(1,0,0),v=()=>new Vector3(),Q=()=>new Quaternion(),smooth=(x,a,b)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}
const calm=.05,settled=.2 // m/s that count as lying still, and for how many seconds
const breath=.45,gather=.6 // s: lying before she stirs, and drawing herself together
const shove=.12 // s that a push lasts
const fastest=14 // rad/s: more than that between two frames is a cut, not a swing
const folded=.7 // rad left inside the most folded knee

// `move` runs the matcher and all that follows it for one frame, `stand` puts it in a place.
export function createRagdoll({rig,actor,matcher,move,stand}){
  const {bones:B}=rig,{state}=matcher,poser=createPoser(rig),pose=createPose(),was=createPose(),stood=createPose(),limits=createBodyLimits(B),rise=createRise(rig)
  rig.model.updateMatrixWorld(true)
  const rest=Object.fromEntries(segments.slice(1).map(([n,parent])=>[n,world(B[parent]).invert().multiply(world(B[n]))]))
  const {bodies,joints,pairs}=createSegments(n=>rest[n].clone()),guards=[false,true].map(ahead=>brace(n=>rest[n].clone(),ahead))
  const list=Object.values(bodies),tied=Object.values(joints),sim=createWorld(list,tied,pairs)
  const ends=['L','R'].flatMap(s=>[['UpperArm','Forearm','Hand'],['Thigh','Shin','Foot']].map(([root,...parts])=>({root:root+s,parts:parts.map(n=>bodies[n+s])})))
  // The last two frames of every segment, for the speed she falls with.
  const seen=list.map(o=>({bone:B[o.name],p:[v(),v()],q:[Q(),Q()]}))
  const q=Q(),turned=Q(),p=v(),neck={was:Q(),half:Q()},toes={L:Q(),R:Q()},gear=[],place=new Matrix4(),scale=v()
  let phase=null,frames=0,gap=0,still=0,clock=0,guard=null,standing=null

  function watch(dt){
    gap=dt;frames=Math.min(2,frames+1)
    for(const [i,{bone,p,q}] of seen.entries()){
      p[1].copy(p[0]);q[1].copy(q[0])
      q[0].setFromRotationMatrix(bone.matrixWorld);p[0].copy(list[i].mid).applyMatrix4(bone.matrixWorld)
    }
  }
  // What hangs on her goes along: a weapon in her hands stays in the firing one, the rest in its holder.
  function pack(){
    const {guns={},state:held}=matcher.arms??{}
    gear.length=0
    for(const [kind,{root,holster}] of Object.entries(guns))for(const o of [root,holster])if(o){
      const inHand=o===root&&held.kind===kind&&held.phase!=='away'&&matcher.arms.route()>.3
      gear.push({o,bone:inHand?B.HandR:kind==='rifle'?B.Chest:B.ThighR,p:v(),q:Q(),to:v(),turned:Q()})
    }
    for(const g of gear)against(g,g.p,g.q)
  }
  const against=({o,bone},at,turned)=>{
    o.updateMatrix();place.copy(bone.matrixWorld).invert().multiply(actor.matrixWorld).multiply(o.matrix).decompose(at,turned,scale)
  }
  function hang(share=0){
    for(const {o,bone,p:at,q:turned,to,turned:goal} of gear){
      place.compose(p.copy(at).lerp(to,share),q.copy(turned).slerp(goal,share),scale.set(1,1,1)).premultiply(bone.matrixWorld)
      place.premultiply(new Matrix4().copy(actor.matrixWorld).invert()).decompose(o.position,o.quaternion,o.scale);o.updateMatrixWorld(true)
    }
  }

  // From the skeleton, as it is and as it moves, to the segments.
  function start(){
    actor.updateMatrixWorld(true);poser.read(pose);if(!phase){pack();matcher.arms?.fire('lower')}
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
    sim.reset();phase='falling';still=0;guard=null
    return true
  }
  // A shove: `point` on her in the world, `impulse` in N s. Most of it lands there, the rest of the trunk takes a share.
  function hit({point,impulse}){
    if(phase!=='falling')start()
    const nearest=list.reduce((a,b)=>b.p.distanceToSquared(point)<a.p.distanceToSquared(point)?b:a),{Hips,Spine,Chest}=bodies
    for(const [o,share] of [[nearest,.55],[Hips,.15],[Spine,.15],[Chest,.15]])sim.pushes.push({o,until:sim.time+shove,
      at:o===nearest?v().copy(point).sub(o.p).applyQuaternion(q.copy(o.q).conjugate()):v(),force:v().copy(impulse).multiplyScalar(share/shove)})
    return true
  }
  // The shove of a route or a key, high on the chest and a little off its middle. Towards `yaw`, or
  // without one from the front when she stands and from behind when she goes.
  function knock(yaw){
    const {vx,vz,speed}=state,going=speed>1.5,to=yaw??(going?Math.atan2(vx,vz):state.yaw+Math.PI)
    B.Chest.getWorldPosition(p)
    return hit({point:v().set(p.x+.05*Math.cos(state.yaw),p.y+.08,p.z-.05*Math.sin(state.yaw)),impulse:v().set(Math.sin(to),0,Math.cos(to)).multiplyScalar(going?60:75)})
  }

  // What is left of her muscles: they hold for a moment and give way; the arms and the neck last longest.
  function giveWay(t){
    const body=1-smooth(t,.03,.34),arms=.6*(1-smooth(t,.6,1.3)),turn=smooth(t,.05,.35)
    // By now it shows which way she goes down.
    if(!guard&&t>.06){const {Chest}=bodies;guard=guards[+(p.set(0,0,1).applyQuaternion(Chest.q).dot(Chest.v)>0)]}
    for(const j of tied){
      j.strength=/Arm|arm|Hand|Head/.test(j.name)?arms:body
      if(guard&&turn<1)j.aim.slerpQuaternions(j.from,guard[j.name],turn)
    }
    sim.drag=.2+7*smooth(t,1.1,2.6)+30*smooth(t,2.4,3.2)
  }
  function fall(t,part){
    giveWay(t)
    // A limb may creep off another for long: after three seconds she lies as she is.
    still=sim.speed<calm+smooth(t,2.8,3.5)?still+part:0
    if(still>settled){phase='down';clock=0;return false}
  }
  function stir(){
    phase='gathering';clock=0;rise.choose(pose)
    for(const j of tied){j.from.copy(j.a.q).conjugate().multiply(j.b.q);rise.aim(j.name,j.goal)}
    sim.drag=9
  }
  // A joint more than a right angle off waits for the take: drawn there against its limits it would snap over.
  function draw(t,part){
    clock+=part
    for(const j of tied){j.aim.slerpQuaternions(j.from,j.goal,smooth(clock,0,.8*gather));j.strength=.5*smooth(clock,0,.15)*(1-smooth(j.from.angleTo(j.goal),1.7,2.3))}
    if(clock>=gather){phase='rising';return false}
  }
  // The matcher waits where the take ends, with the weapon as it was and clear of the walls.
  function begin(dt){
    const at=rise.begin(pose,was,dt),aside=push(at,sim.boxes),{arms}=matcher
    rise.clear(p.set(aside.x,0,aside.z))
    matcher.arms=null;stand(at.x+aside.x,at.z+aside.z,at.yaw);matcher.arms=arms
    standing={...state}
  }
  function getUp(dt){
    // It keeps its own idea of where she is: what she shows on the way is not a movement of the matcher.
    Object.assign(state,standing);move(dt,0,0);standing={...state}
    poser.read(stood);for(const g of gear)against(g,g.to,g.turned)
    const done=rise.step(dt,pose,stood)
    if(done>=1){phase=null;frames=0;return}
    // Fading from one pose to another may leave the range both are in. Far out, a shoulder may
    // have two ways back; to jump from one to the other looks worse than some degrees too many.
    if(!done)for(const [n,{limit}] of Object.entries(joints)){
      if(n==='Head')continue
      if(limit(q.copy(pose.q[n]),turned))pose.q[n].slerp(turned,1-smooth(turned.angleTo(q),.3,.7))
    }
    present(dt,done)
  }

  // From the segments to the pose, every joint within its range: under a blow the solver leaves one a few degrees past it.
  function gauge(){
    copyPose(pose,was)
    const of=(a,b,out)=>{if(!joints[b].limit(q.copy(bodies[a].q).conjugate().multiply(bodies[b].q),out))out.copy(q)}
    pose.q.Hips.copy(bodies.Hips.q)
    pose.hips.copy(bodies.Hips.mid).negate().applyQuaternion(bodies.Hips.q).add(bodies.Hips.p)
    for(const [n,parent] of segments)if(parent&&n!=='Head')of(parent,n,pose.q[n])
    // Neck and head share the bend, from the share they had.
    of('Chest','Head',pose.q.Head);neck.half.identity().slerp(pose.q.Head,.5)
    pose.q.Neck.copy(neck.was).slerp(neck.half,smooth(sim.time,0,.4));pose.q.Head.premultiply(q.copy(pose.q.Neck).invert())
  }
  // Toes bend where the ball of the foot carries weight with the heel up.
  function toe(s,out){
    const foot=B['Foot'+s].getWorldQuaternion(out),down=Math.asin(clamp(-p.set(0,0,1).applyQuaternion(foot).y,-1,1)),sole=p.set(0,1,0).applyQuaternion(foot).y
    const near=1-smooth(B['Toe'+s].getWorldPosition(p).y,.05,.13)
    return out.setFromAxisAngle(X,-clamp(down,0,.85)*near*smooth(sole,0,.3))
  }
  // How far some segments are in the floor.
  function under(parts){
    let deep=-1
    for(const o of parts)for(const k of o.balls){
      const front=k.tip&&B[k.tip];p.copy(k.at).add(o.mid);if(front)p.sub(front.position)
      deep=Math.max(deep,k.r-p.applyMatrix4((front||B[o.name]).matrixWorld).y+(phase==='falling'?k.low:0))
    }
    return deep
  }
  function raise(){
    const deep=under(list);if(deep>0){B.Hips.position.y+=deep;B.Hips.updateMatrixWorld(true)}
  }
  // Folds the knee and swings the leg until the ankle is `by` higher; the smallest turns that do it.
  function fold(s,by){
    const [T,S,F]=['Thigh','Shin','Foot'].map(n=>B[n+s]),sole=world(F),hip=at(T),knee=at(S),ankle=at(F),to=ankle.clone();to.y+=by
    const up=hip.clone().sub(knee),down=ankle.clone().sub(knee),a=up.length(),b=down.length(),far=hip.distanceTo(to)
    rotate(S,up.clone().cross(down).normalize(),Math.max(folded,Math.acos(clamp((a*a+b*b-far*far)/(2*a*b),-1,1)))-up.angleTo(down))
    const now=at(F).sub(hip).normalize(),goal=to.sub(hip).normalize()
    rotate(T,now.clone().cross(goal).normalize(),now.angleTo(goal));turnTo(F,sole)
  }
  // On the way up a limb gives before the body does: it turns at its root, and a bent leg folds.
  function give({root,parts}){
    let by=under(parts);if(by<=0)return
    const s=root.at(-1),arm=root[0]==='U',lever=at(B[parts.at(-1).name]).sub(at(B[root])),out=Math.hypot(lever.x,lever.z)
    const bent=arm?0:smooth(Math.acos(clamp(B['Shin'+s].quaternion.w,-1,1))*2,.35,1)*smooth(by-under([parts[0]]),0,.03)
    rotate(B[root],p.set(-lever.z,0,lever.x).normalize(),(1-bent)*by/Math.max(.3,out))
    by=under(parts.slice(1));if(!arm&&by>0)fold(s,by)
  }
  function clearFloor(){
    if(phase==='rising'){
      ends.forEach(give)
      for(const n of ['ThighL','ThighR','FootL','FootR'])if(joints[n].limit(q.copy(B[n].quaternion),turned)){B[n].quaternion.copy(turned);B[n].updateMatrixWorld(true)}
    }
    raise()
    state.contact={left:under([bodies.FootL])>-.02,right:under([bodies.FootR])>-.02}
  }
  // The pose on the skeleton, and the body as a whole under it for whoever reads where she is.
  function present(dt,done=0){
    const {x,z}=pose.hips
    if(dt){state.vx=(x-state.x)/dt;state.vz=(z-state.z)/dt;state.speed=Math.hypot(state.vx,state.vz)}
    state.x=actor.position.x=x;state.z=actor.position.z=z
    actor.updateMatrixWorld(true);poser.write(pose)
    if(done){rise.land(done);limits.feet()}
    for(const s of 'LR'){
      const bone=B['Toe'+s];bone.quaternion.slerpQuaternions(toes[s],toe(s,q),phase==='falling'?smooth(sim.time,0,.25):1)
      if(done>0)bone.quaternion.slerp(stood.q['Toe'+s],smooth(done,.5,1))
      bone.updateMatrixWorld(true)
    }
    clearFloor()
    state.clip=phase==='rising'?rise.name:'ragdoll'
    poser.finish(pose);hang(smooth(done,0,1));watch(dt)
  }
  function step(dt){
    sim.boxes=[...matcher.arms?.walls??[],matcher.wall].filter(Boolean)
    if(phase==='rising')return getUp(dt)
    if(phase==='falling')sim.advance(dt,fall)
    else if(phase==='gathering')sim.advance(dt,draw)
    else{clock+=dt;if(clock>=breath&&!ragdoll.stay)stir()}
    gauge()
    if(phase==='rising')begin(dt)
    present(dt)
  }
  // `stay`: she does not get up until it is cleared.
  const ragdoll={hit,knock,fall:()=>!phase&&start(),step,watch,forget(){frames=0;phase=null},stay:false,bodies,joints,get phase(){return phase}}
  return ragdoll
}
