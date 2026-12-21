// The rifle swung over the shoulder, drawn and put away, standing and running: the
// barrel turns slower, standing in one smooth sweep, not a whip, and the weapon
// stays clear of head and neck.
import test from 'node:test'
import assert from 'node:assert/strict'
import {Quaternion,Vector3} from 'three'
import {createStage,ready} from '../tools/range-of-motion.mjs'
import {skin} from '../tools/skinning.mjs'
const skip=!ready&&'needs data/poses.bin and data/weapons.bin',deg=180/Math.PI

// Turn of the barrel in °/s, frame by frame, and the nearest the weapon comes to
// the skin of head and neck, over each draw and stow.
async function sweeps(speed){
  const {actor,matcher,arms,rig}=await createStage(),gun=arms.guns.rifle.root
  let mesh;rig.model.traverse(o=>{if(o.name==='Mannequin')mesh=o})
  const {skinIndex,skinWeight,position}=mesh.geometry.attributes,head=[],{bones}=mesh.skeleton
  for(let i=0;i<position.count;i++){
    let w=0;for(let c=0;c<4;c++)if(/^(Neck|Head)/.test(bones[skinIndex.getComponent(i,c)].name))w+=skinWeight.getComponent(i,c)
    if(w>.5)head.push(i)
  }
  const points=[];gun.updateMatrixWorld(true);const inverse=gun.matrixWorld.clone().invert()
  gun.traverse(o=>{
    if(!o.isMesh)return
    const p=o.geometry.attributes.position
    for(let i=0;i<p.count;i+=2)points.push(new Vector3().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld).applyMatrix4(inverse))
  })
  const out={},p=new Vector3(),q=new Quaternion(),now=new Vector3(),was=new Vector3(),phases={draw:[],stow:[]}
  matcher.reset();let last=null
  for(let i=0;i<420;i++){
    if(i===30)arms.fire('rifle');if(i===240)arms.fire('stow')
    matcher.step(1/60,0,speed,0);actor.updateMatrixWorld(true);gun.updateMatrixWorld(true)
    now.set(0,0,1).applyQuaternion(gun.getWorldQuaternion(q))
    const {phase}=arms.state,turn=last?now.angleTo(was)*60*deg:0;was.copy(now);last=phase
    if(!phases[phase])continue
    const at=skin(mesh,out).pos;let near=Infinity
    for(const k of points){
      p.copy(k).applyMatrix4(gun.matrixWorld)
      for(const v of head)near=Math.min(near,(at[v*3]-p.x)**2+(at[v*3+1]-p.y)**2+(at[v*3+2]-p.z)**2)
    }
    phases[phase].push({turn,near:Math.sqrt(near),u:arms.route()})
  }
  return phases
}
// Hills in a list: a dip deeper than `share` of the highest between two tops.
function hills(list,share){
  const top=Math.max(...list),step=share*top;let count=1,high=list[0],low=Infinity,climbing=true
  for(const x of list){
    if(climbing){high=Math.max(high,x);if(x<high-step){climbing=false;low=x}}
    else{low=Math.min(low,x);if(x>low+step){climbing=true;high=x;count++}}
  }
  return count
}

// Before, standing, the barrel whipped at 595 °/s drawn and 727 °/s put away, a draw
// took 1.17 s and a stow 1.37 s; running, 553 and 713 °/s.
const goals={standing:{speed:0,draw:[387,1.32],stow:[473,1.52]},running:{speed:4,draw:[415,1.32],stow:[730,1.52]}}
for(const [name,{speed,...goal}] of Object.entries(goals))test(`rifle over the shoulder, ${name}: a slower sweep clear of the head`,{skip},async()=>{
  const phases=await sweeps(speed)
  for(const [phase,[most,longest]] of Object.entries(goal)){
    const rows=phases[phase],turns=rows.map(r=>r.turn),peak=Math.max(...turns),tag=`${name} ${phase}`
    assert.ok(peak<most,`${tag}: barrel turns at ${peak.toFixed(0)} °/s`)
    // With the weapon in hand, standing, it turns in one sweep.
    if(!speed)assert.equal(hills(rows.filter(r=>r.u>0).map(r=>r.turn),.15),1,`${tag}: the barrel turns in more than one sweep`)
    assert.ok(rows.length/60<=longest+1e-6,`${tag}: takes ${(rows.length/60).toFixed(2)} s`)
    // On its way: in its holder it rests against the back.
    const near=Math.min(...rows.filter(r=>r.u>.005).map(r=>r.near))
    assert.ok(near>.03,`${tag}: weapon ${(near*100).toFixed(1)} cm from head or neck`)
  }
})
