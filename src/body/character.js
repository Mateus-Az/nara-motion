// The character: rig, bodies, motion matcher, actions and weapons put together.
import {Bone,Group,Matrix4,Vector3} from 'three'
import {createRig} from './rig.js'
import {createBody} from '../suit/body.js'
import {createHelmet} from '../suit/helmet.js'
import {createPack} from '../suit/pack.js'
import {createLibrary} from '../motion/library.js'
import {createMatcher} from '../motion/matcher.js'
import {createBase} from './mannequin.js'
import {addBones} from './bones.js'
import {createClearance} from './clearance.js'
import {createArms} from '../weapons/handling.js'
import {createActions} from '../motion/actions.js'
import {width} from '../motion/format.js'
import {events} from '../motion/action-bank.js'
import {createPlant} from '../motion/obstacle.js'
import {createRagdoll} from '../ragdoll/ragdoll.js'

// The boot was one rigid block. A toe bone at the ball lets the sole roll.
function addToes(rig){
  const {skeleton,bones,model}=rig
  model.updateMatrixWorld(true)
  for(const s of ['L','R']){
    const foot=bones['Foot'+s],from=skeleton.bones.indexOf(foot),
      at=new Vector3().setFromMatrixPosition(new Matrix4().copy(skeleton.boneInverses[from]).invert())
    const meshes=[];model.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o)})
    const hits=[];let lo=Infinity,hi=-Infinity,floor=Infinity
    for(const o of meshes){
      const {position:p,skinIndex:j,skinWeight:w}=o.geometry.attributes
      for(let i=0;i<p.count;i++)for(let k=0;k<4;k++)if(j.getComponent(i,k)===from&&w.getComponent(i,k)>0){
        hits.push([o,i,k]);lo=Math.min(lo,p.getZ(i));hi=Math.max(hi,p.getZ(i));floor=Math.min(floor,p.getY(i))
      }
    }
    const z=lo+.7*(hi-lo),toe=new Bone();toe.name='Toe'+s
    toe.position.set(0,floor+.02-at.y,z-at.z);foot.add(toe);bones[toe.name]=toe
    const to=skeleton.bones.push(toe)-1
    skeleton.boneInverses.push(new Matrix4().makeTranslation(-at.x,-(floor+.02),-z))
    const own=new Set
    for(const [o,i,k] of hits){
      const {position:p,skinIndex:j,skinWeight:w}=o.geometry.attributes,t=Math.min(1,Math.max(0,(p.getZ(i)-z+.025)/.05)),share=t*t*(3-2*t)
      if(!share)continue
      const free=[0,1,2,3].find(c=>w.getComponent(i,c)===0);if(free===undefined)continue
      const all=w.getComponent(i,k);w.setComponent(i,k,all*(1-share));j.setComponent(i,free,to);w.setComponent(i,free,all*share);own.add(o)
    }
    for(const o of own){o.geometry.attributes.skinIndex.needsUpdate=true;o.geometry.attributes.skinWeight.needsUpdate=true}
  }
  skeleton.boneMatrices=new Float32Array(skeleton.bones.length*16);skeleton.boneTexture?.dispose();skeleton.boneTexture=null
}
// The head used to hinge straight on the chest, so any look ahead while leaning
// folded at one point. A neck between them shares the bend.
function addNeck(rig){
  const {skeleton,bones,model}=rig,{Chest:chest,Head:head}=bones
  const top=new Vector3().setFromMatrixPosition(new Matrix4().copy(skeleton.boneInverses[skeleton.bones.indexOf(head)]).invert())
  const low=new Vector3().setFromMatrixPosition(new Matrix4().copy(skeleton.boneInverses[skeleton.bones.indexOf(chest)]).invert())
  const base=top.clone();base.y-=.075
  const neck=new Bone();neck.name='Neck';neck.position.copy(base).sub(low)
  chest.add(neck);head.position.copy(top).sub(base);neck.add(head);bones.Neck=neck
  const from=skeleton.bones.indexOf(chest),to=skeleton.bones.push(neck)-1
  skeleton.boneInverses.push(new Matrix4().makeTranslation(-base.x,-base.y,-base.z))
  model.traverse(o=>{
    if(!o.isSkinnedMesh)return
    const {position:p,skinIndex:j,skinWeight:w}=o.geometry.attributes
    for(let i=0;i<p.count;i++)for(let k=0;k<4;k++){
      if(j.getComponent(i,k)!==from||!w.getComponent(i,k))continue
      const t=Math.min(1,Math.max(0,(p.getY(i)-base.y+.02)/.06))*Math.min(1,Math.max(0,(.135-Math.hypot(p.getX(i),p.getZ(i)-base.z))/.04))
      const free=[0,1,2,3].find(c=>w.getComponent(i,c)===0);if(!t||free===undefined)continue
      const all=w.getComponent(i,k);w.setComponent(i,k,all*(1-t));j.setComponent(i,free,to);w.setComponent(i,free,all*t);break
    }
  })
}
// The rig with the bare body. The suit is built first: the toe joint is
// measured on its boot, then it stays hidden until asked for.
export function createBareRig(){
  const rig=createRig();createBody(rig)
  const suit=[];rig.model.traverse(o=>{if(o.isSkinnedMesh){o.geometry=o.geometry.clone();suit.push(o)}})
  addNeck(rig);addToes(rig);addBones(rig)
  const helmet=createHelmet(),pack=createPack();rig.bones.Head.add(helmet);rig.bones.Chest.add(pack);suit.push(helmet,pack)
  const mesh=createBase(rig),wear=dressed=>{for(const o of suit)o.visible=dressed;mesh.visible=!dressed}
  wear(false)
  return {rig,mesh,wear}
}
// Arms that hold nothing stay clear of the body. The pistol in one hand goes along with it.
function createFreeHands(rig,actor,mesh){
  const clearance=createClearance(rig,mesh),hand=rig.bones.HandR,moved=new Matrix4()
  return {reset:clearance.reset,step(arms,dt){
    const {phase,kind,solo}=arms?.state??{phase:'away'},loose=phase==='away'?1:solo,free={L:loose,R:loose}
    if(rig.plant)free[rig.plant.side]*=1-rig.plant.weight
    moved.copy(hand.matrixWorld).invert();clearance.step(dt,free)
    if(phase==='away'||!solo)return
    const {root}=arms.guns[kind];root.updateMatrix()
    root.matrix.premultiply(actor.matrixWorld).premultiply(moved.premultiply(hand.matrixWorld)).premultiply(moved.copy(actor.matrixWorld).invert())
    root.matrix.decompose(root.position,root.quaternion,root.scale);root.updateMatrixWorld(true)
  }}
}
// The parts without the weapons, from the banks already in memory. The takes of
// the actions are added unless they are there.
const actionTake=/ action_/
export function createBuilt(data,ranges){
  if(!ranges.some(([name])=>actionTake.test(name)))[data,ranges]=joined([data,ranges],events)
  const {rig,mesh,wear}=createBareRig()
  const actor=new Group();rig.model.position.y=1.633;actor.add(rig.model)
  rig.model.traverse(o=>{if(o.isMesh)o.frustumCulled=false})
  const library=createLibrary(data,ranges,rig)
  const matcher=createMatcher(library,actor,rig),{step,reset}=matcher
  // The added bones read the finished pose, so they come after arms and feet.
  // The hand on an obstacle is solved after the feet and before twist bones and fingers.
  const plant=createPlant(rig),hands=createFreeHands(rig,actor,mesh)
  const move=(dt,...command)=>{
    step(dt,...command);plant(matcher,dt);rig.drive(dt,!!matcher.arms&&matcher.arms.state.phase!=='away');hands.step(matcher.arms,dt)
  }
  const stand=(...place)=>{rig.plant=null;reset(...place);rig.drive();hands.reset();hands.step(matcher.arms,0)}
  // Knocked down, the ragdoll has the skeleton to itself. It gives it back standing.
  const ragdoll=matcher.ragdoll=createRagdoll({rig,actor,matcher,move,stand})
  matcher.step=(dt,...command)=>{if(ragdoll.phase)ragdoll.step(dt);else{move(dt,...command);ragdoll.watch(dt)}}
  matcher.reset=(...place)=>{ragdoll.forget();stand(...place)}
  const actions=matcher.actions=createActions(library,matcher),{fire}=actions
  actions.fire=(what,option)=>!ragdoll.phase&&(what==='knockdown'?ragdoll.knock(option):fire(what,option))
  return {actor,rig,wear,library,matcher}
}
// Two banks of takes as one.
export function joined([a,list],[b,more]){
  const data=new Float32Array(a.length+b.length),n=a.length/width;data.set(a);data.set(b,a.length)
  return [data,[...list,...more.map(([name,from,to,loop])=>[name,from+n,to+n,loop])]]
}
// The whole character, for the page.
export async function loadBuilt(){
  const get=async f=>{const r=await fetch(new URL('../../data/'+f,import.meta.url));if(!r.ok)throw Error(f);return r}
  const load=async n=>{
    const [bin,info]=await Promise.all([get(n+'.bin').then(r=>r.arrayBuffer()),get(n+'.json').then(r=>r.json())])
    return [new Float32Array(bin),info.ranges]
  }
  const [poses,gestures,crouched]=await Promise.all([load('poses'),load('weapons'),load('crouch')]),
    built=createBuilt(...joined(poses,crouched))
  built.matcher.arms=createArms(built.rig,built.actor,...gestures)
  const wear=built.wear;built.wear=dressed=>{wear(dressed);built.matcher.arms.fit(dressed)}
  return built
}
