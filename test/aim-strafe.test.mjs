// Walking while aiming, sent sideways: from the first support after the change the pelvis
// goes the way asked, the sight stays on the target and the planted feet stay put.
import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {createStage,ready} from '../tools/range-of-motion.mjs'
import {createRoutePlayer} from '../src/app/route-player.js'

const W=[0,-1],S=[0,1],A=[-1,0],D=[1,0],stop={dir:W,speed:0}
const steps=(...list)=>t=>(list.find(([end])=>t<end)??[0,stop])[1]
const at=b=>b.getWorldPosition(new Vector3())
// Forward, then one side, then back, then the other side, each held 1.6 s.
const square=(kind,first,second)=>({id:kind+' square',dur:8,at:[[.1,kind],[1,'aim']],
  cmd:steps([1.2,stop],[2.8,{dir:W,speed:1.14}],[4.4,{dir:first,speed:.96}],[6,{dir:S,speed:1.06}],[7.6,{dir:second,speed:.96}])})

// Each stretch of one command: when its first foot lands (at the latest 0.35 s in), how long the
// pelvis then takes to reach 70 % of the speed asked along the way asked, and the least share after.
// skid: the most a flat foot that bears weight slides in a frame while she walks aiming, read
// as in matcher.test.mjs; a heel coming up rolls the ankle over the toe and is no slide.
function stretches(stage,route){
  const {rig,matcher:m,arms,play}=stage,guide=createRoutePlayer(),rows=[]
  guide.start(route)
  let prev,skid=0
  play(route,t=>{
    guide.step(1/60);const {x,z}=guide.command
    rows.push({t,x,z,hips:at(rig.bones.Hips),contact:{...m.state.contact},sight:m.state.sight,aim:arms.state.aim})
    const p=['L','R'].map(s=>at(rig.bones['Foot'+s]))
    const bears=[m.state.contact.left,m.state.contact.right]
    if(prev&&arms.state.aim===1&&Math.hypot(x,z)>.1)p.forEach((q,n)=>{if(bears[n]&&prev[n].bore&&q.y<.125&&prev[n].y<.125&&Math.abs(q.y-prev[n].y)<.002)skid=Math.max(skid,Math.hypot(q.x-prev[n].x,q.z-prev[n].z))})
    prev=p;p.forEach((q,n)=>q.bore=bears[n])
  })
  const out=[]
  for(let a=1;a<rows.length;a++){
    const r=rows[a],goal=Math.hypot(r.x,r.z)
    if(goal<.1||Math.hypot(r.x-rows[a-1].x,r.z-rows[a-1].z)<.05)continue
    let b=a;while(b+1<rows.length&&Math.hypot(rows[b+1].x-r.x,rows[b+1].z-r.z)<.05)b++
    const ux=r.x/goal,uz=r.z/goal,end=b-4
    const v=i=>{const p=rows[i-3],q=rows[i+3];return ((q.hips.x-p.hips.x)*ux+(q.hips.z-p.hips.z)*uz)/(q.t-p.t)/goal}
    let land=a+1
    while(land<a+21&&!['left','right'].some(k=>rows[land].contact[k]&&!rows[land-1].contact[k]))land++
    let reach=land;while(reach<end&&v(reach)<.7)reach++
    let least=Infinity;for(let i=reach;i<end;i++)least=Math.min(least,v(i))
    let sight=0;for(let i=a;i<=b;i++)sight=Math.max(sight,Math.abs(Math.atan2(Math.sin(rows[i].sight-r.sight),Math.cos(rows[i].sight-r.sight))))
    out.push({from:r.t,dir:Math.round(Math.atan2(ux,uz)*57.3),late:(reach-land)/60,least,sight:sight*57.3,aim:Math.min(...rows.slice(a,b+1).map(q=>q.aim))})
    a=b
  }
  return {out,skid}
}

test('aimed walk sent sideways keeps going',{skip:!ready&&'needs data/poses.bin and data/weapons.bin'},async()=>{
  const stage=await createStage()
  const cases=[
    // The change from forward to the right, as the platform route plays it.
    [stage.routes.find(r=>r.id==='rifle-aim-walk'),[-90]],
    // From walking back to either side, with either weapon.
    [square('rifle',D,A),[90]],[square('pistol',A,D),[-90]],
  ]
  for(const [route,checked] of cases){
    const {out,skid}=stretches(stage,route)
    for(const s of out){
      const tag=`${route.id} ${s.from.toFixed(2)} s, ${s.dir}°`
      // The first stretch starts as the weapon comes up.
      if(s.from>2)assert.ok(s.aim===1&&s.sight<1,`${tag}: the sight moved ${s.sight.toFixed(1)}°`)
      if(!checked.includes(s.dir)||s.from<4&&route.id.endsWith('square'))continue
      assert.ok(s.late<=.5,`${tag}: 70 % of the speed asked only ${s.late.toFixed(2)} s after the first support`)
      assert.ok(s.least>=.4,`${tag}: down to ${(s.least*100).toFixed(0)} % of the speed asked`)
    }
    assert.ok(skid<.016,`${route.id}: a planted foot slides ${skid.toFixed(4)} m in a frame`)
  }
})
