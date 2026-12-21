// Both weapons on the whole body: the hands stay on them, nothing jumps, no joint
// leaves its range, and the barrel stays out of the body.
import test from 'node:test'
import assert from 'node:assert/strict'
import {Quaternion,Vector3} from 'three'
import {wall} from '../src/app/control.js'
import {brake,push} from '../src/app/collision.js'
import {clinical,createStage,outside,ready,sweep} from '../tools/range-of-motion.mjs'
import {skin} from '../tools/skinning.mjs'
const at=b=>b.getWorldPosition(new Vector3()),deg=180/Math.PI,skip=!ready&&'needs data/poses.bin and data/weapons.bin'
// Draw, aim, stow with both weapons while standing and running: the hands stay
// on the weapon, nothing jumps, and it ends where it started.
test('weapons: exact contact and no jumps',{skip},async()=>{
  const {actor,matcher,arms}=await createStage()
  for(const kind of ['rifle','pistol'])for(const speed of [0,4]){
    matcher.reset();let prev,ready=false
    for(let i=0;i<360;i++){
      for(const [k,e] of [[90,kind],[180,'aim'],[230,'lower'],[270,'stow']])if(i===k)arms.fire(e)
      matcher.step(1/60,0,speed,0);actor.updateMatrixWorld(true)
      const p=arms.guns[kind].root.position.clone()
      if(prev)assert.ok(p.distanceTo(prev)<.16,`${kind} ${speed}: the weapon jumped at frame ${i}`)
      prev=p;if(arms.state.phase==='ready'){ready=true;assert.ok(arms.state.error<.002,`${kind} ${speed}: hand off the weapon`)}
    }
    assert.ok(ready&&arms.state.phase==='away',`${kind} ${speed}: did not finish`)
  }
})
// The outline of the trunk, head and legs as drawn, and how far a point is from it.
function outline(rig){
  let mesh;rig.model.traverse(o=>{if(o.isSkinnedMesh&&o.visible)mesh??=o})
  const {position,...a}=mesh.geometry.attributes,sets=[[a.skinIndex,a.skinWeight],[a.skinIndexB,a.skinWeightB]].filter(x=>x[0]),ids=[],
    drawn={}
  const solid=mesh.skeleton.bones.map(b=>/^(Hips|Spine|Chest|Neck|Head|Lumbar|Thorax|Thigh|Shin|Glute|Groin)/.test(b.name))
  for(let i=0;i<position.count;i+=2){
    let w=0;for(const [j,q] of sets)for(let k=0;k<4;k++)if(solid[j.getComponent(i,k)])w+=q.getComponent(i,k);if(w>.6)ids.push(i)
  }
  return {update:()=>skin(mesh,drawn),distance(p){
    const {pos:at,nor:out}=drawn;let best=Infinity,b=0
    for(const i of ids){const d=(at[i*3]-p.x)**2+(at[i*3+1]-p.y)**2+(at[i*3+2]-p.z)**2;if(d<best){best=d;b=i*3}}
    const d=Math.sqrt(best),side=(p.x-at[b])*out[b]+(p.y-at[b+1])*out[b+1]+(p.z-at[b+2])*out[b+2]
    // Inside, how deep below the skin. Further than the trunk is thick: an open
    // edge of the outline, not inside.
    return side<0&&d<.085?side:d
  }}
}
// The barrel as a tube: from, to, height, radius, in the frame of the gun. The
// stock by its corners: it may rest on the body, not sink into it.
const tubes={rifle:[[.2,.505,.107,.03]],pistol:[[-.03,.2,.078,.02]]}
const butt=[.065,.108,.15].flatMap(y=>[-.195,-.15].flatMap(z=>[-.02,.02].map(x=>[x,y,z])))
test('weapons on every route: joint ranges, palms, jolts and a clear body',{skip},async()=>{
  const stage=await createStage(),{rig,actor,arms,play,routes}=stage
  const bad=outside(await sweep(/./,stage)).map(([n,w])=>`${n}: ${w.map(x=>x.toFixed?.(1)??x).join(' ')}`)
  assert.deepEqual(bad,[],'joints out of range')
  const body=outline(rig),peak={rifle:163,pistol:60},gap={rifle:.03,pistol:.015}
  for(const route of routes.filter(c=>/^(rifle|pistol)/.test(c.id))){
    const kind=route.id.startsWith('rifle')?'rifle':'pistol',gun=arms.guns[kind].root;let prev,speed
    play(route,t=>{
      const tag=`${route.id} ${t.toFixed(2)}`,u=arms.route(),
        p=actor.worldToLocal(gun.position.clone().setFromMatrixPosition(gun.matrixWorld)),v=prev&&p.clone().sub(prev).multiplyScalar(60)
      if(u===0||u===1)assert.ok(arms.state.error<.002,`${tag}: palm ${(arms.state.error*1000).toFixed(1)} mm off the weapon`)
      if(speed&&!arms.state.kick)assert.ok(v.distanceTo(speed)*60<peak[kind],`${tag}: jolt of ${(v.distanceTo(speed)*60).toFixed(0)} m/s²`)
      prev=p;speed=arms.state.kick?undefined:v
      if(u>.12&&!arms.state.aim){
        body.update()
        for(const [a,b,y,r] of tubes[kind])for(let i=0;i<4;i++){
          const d=body.distance(gun.localToWorld(new Vector3(0,y,a+(b-a)*i/3)))-r
          assert.ok(d>gap[kind],`${tag}: weapon ${(d*1000).toFixed(0)} mm from the body`)
        }
        if(kind==='rifle')for(const c of butt){
          const d=body.distance(gun.localToWorld(new Vector3(...c)))
          assert.ok(d>-.01,`${tag}: stock ${(-d*1000).toFixed(0)} mm inside the body`)
        }
      }
    })
  }
})
// The stance: the feet are there before the weapon is up, by stepping, and then
// they stay. Breathing moves the body, not the base.
test('shooting stance: the feet arrive before the aim, do not slide, and the trunk folds at the hips',{skip},async()=>{
  const {rig:{bones:b},actor,arms,play,routes}=await createStage(),{feet,state}=arms.stance
  for(const id of ['rifle-aim','rifle-rest','pistol','pistol-rest']){
    const was={};let aimed=0,steps
    play(routes.find(c=>c.id===id),t=>{
      const tag=`${id} ${t.toFixed(2)}`
      for(const f of feet){
        const p=at(b['Toe'+f.s]),still=f.down&&f.t<0&&f.lift<1e-3
        if(still&&was[f.s])assert.ok(Math.hypot(p.x-was[f.s].x,p.z-was[f.s].z)<.0025,`${tag}: foot ${f.s} slides`)
        was[f.s]=still?p:null
      }
      aimed=arms.state.aim===1?aimed+1/60:0;if(!aimed){steps=state.steps;return}
      assert.equal(state.steps,steps,`${tag}: a step with the aim ready`)
      if(aimed<.4)return
      const hip=at(b.Hips),up=actor.worldToLocal(at(b.Neck)).sub(actor.worldToLocal(hip.clone())),l=actor.worldToLocal(at(b.FootL)),
        r=actor.worldToLocal(at(b.FootR)),lean=Math.atan2(up.z,up.y)*deg
      assert.ok(lean>13&&lean<24,`${tag}: trunk at ${lean.toFixed(0)}°`)
      assert.ok(l.z-r.z>.18&&l.x-r.x>.2,`${tag}: base of ${((l.z-r.z)*100).toFixed(0)} by ${((l.x-r.x)*100).toFixed(0)} cm`)
    })
  }
})
// By hand at the wall of the page: she runs up to it, stands against it, backs off.
test('against a wall in control: the shoulders keep their range and the barrel stays out',{skip},async()=>{
  const {matcher:m,actor,arms,read}=await createStage()
  for(const kind of ['rifle','pistol'])for(const aim of [true,false]){
    m.reset();arms.walls.length=0;arms.walls.push(wall);arms.fire(kind)
    for(let i=1;i<460;i++){
      const t=i/60,tag=`${kind} ${aim?'aimed':'low'} ${t.toFixed(2)}`;if(aim&&i===60)arms.fire('aim')
      const go=brake({x:t<1.2||t>3.4&&t<6?0:t<6?-2.9:2,z:0},m.state,[wall])
      m.step(1/60,go.x,go.z,-Math.PI/2)
      const {x,z}=push(m.state,[wall]);m.state.x+=x;m.state.z+=z;actor.updateMatrixWorld(true)
      if(arms.wallBlock()<.02)continue
      const face=wall.x+wall.width/2,tip=arms.guns[kind].muzzle.clone().applyMatrix4(arms.guns[kind].root.matrixWorld)
      assert.ok(tip.x>face,`${tag}: muzzle ${((face-tip.x)*1000).toFixed(0)} mm inside the wall`)
      for(const [s,set] of Object.entries(read()))for(const [n,v] of Object.entries(set))if(n.startsWith('shoulder')){
        const [a,b]=clinical[n];assert.ok(v>=a-.5&&v<=b+.5,`${tag}: ${n} ${s} at ${v.toFixed(1)}`)
      }
    }
  }
})
// Running with the pistol the left hand lets go within the first strides, and the
// gun hand swings with the run instead of riding fixed to the chest.
test('pistol on the run: the free hand leaves early and the gun swings',{skip},async()=>{
  const {actor,arms,play,routes,rig}=await createStage(),{Chest}=rig.bones,ahead=[9,-9]
  let was,fast,alone
  play(routes.find(r=>r.id==='pistol-run'),t=>{
    const p=at(actor),speed=was?p.distanceTo(was)*60:0;was=p
    if(fast===undefined&&speed>2.5)fast=t;if(fast!==undefined&&alone===undefined&&arms.state.solo>.9)alone=t
    if(t<2.6||t>3.6)return
    const z=at(arms.guns.pistol.root).sub(at(Chest)).applyQuaternion(Chest.getWorldQuaternion(new Quaternion()).invert()).z
    ahead[0]=Math.min(ahead[0],z);ahead[1]=Math.max(ahead[1],z)
  })
  assert.ok(alone-fast<.3,`the left hand left ${(alone-fast).toFixed(2)} s after 2.5 m/s`)
  assert.ok(ahead[1]-ahead[0]>.08,`the gun swings ${((ahead[1]-ahead[0])*100).toFixed(1)} cm`)
})
