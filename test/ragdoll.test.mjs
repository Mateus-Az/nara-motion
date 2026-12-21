import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {clinical,createStage} from '../tools/range-of-motion.mjs'

const {matcher:m,arms,rig:{bones:B},read}=await createStage(),{ragdoll}=m,{bodies,joints}=ragdoll
const at=n=>B[n].getWorldPosition(new Vector3())
const bones=['L','R'].flatMap(s=>[['UpperArm','Forearm'],['Forearm','Hand'],['Thigh','Shin'],['Shin','Foot']].map(l=>l.map(n=>n+s)))
  .concat([['Hips','Spine'],['Spine','Chest'],['Neck','Head']]).map(([a,b])=>[a,b,at(a).distanceTo(at(b))])
const wall={x:0,z:-1.1,width:3,depth:.3,height:2.6,base:0}
// [speed before, shove in N s, boxes around]
const falls={
  'pushed back':[0,[3,0,-75]],'pushed ahead':[0,[3,0,75]],'pushed to the side':[0,[75,0,5]],'at a run':[4.6,[0,0,60]],
  'stopped at a jog':[2.9,[20,0,-60]],'legs give way':[0,null],'against a wall':[0,[3,0,-90],[wall]],
}
function start(name,{gun,stay}={stay:true}){
  const [speed,push,boxes=[]]=falls[name];ragdoll.stay=!!stay;m.reset();arms.walls.length=0;arms.walls.push(...boxes)
  if(gun)arms.fire(gun)
  for(let i=0;i<(gun?150:100);i++)m.step(1/60,0,speed)
  if(push)ragdoll.hit({point:at('Chest').add(new Vector3(.05,.08,0)),impulse:new Vector3(...push)});else ragdoll.fall()
}
const mean=read=>{let sum=0,all=0;for(const o of Object.values(bodies)){sum+=o.mass*read(o);all+=o.mass}return sum/all}
// How deep the flesh of a segment is in the floor or in a wall, with her balls as the solver has them.
function depth(boxes){
  let deep=0
  for(const o of Object.values(bodies))for(const {at,r,low} of o.balls){
    const p=at.clone().applyQuaternion(o.q).add(o.p);deep=Math.max(deep,r-p.y+low)
    for(const {x,z,width,depth} of boxes)deep=Math.max(deep,r-Math.hypot(Math.max(0,Math.abs(p.x-x)-width/2),Math.max(0,Math.abs(p.z-z)-depth/2)))
  }
  return deep
}

const inRange=when=>{
  for(const [s,set] of Object.entries(read()))for(const [n,x] of Object.entries(set))
    assert.ok(x>clinical[n][0]-3&&x<clinical[n][1]+3,`${n} ${s} at ${x} degrees, ${when} s`)
}

for(const name of Object.keys(falls))test(`${name}: bones, joints and floor hold, and she comes to rest`,()=>{
  start(name)
  const boxes=falls[name][2]??[],joint=({at,to,a,b})=>at.clone().applyQuaternion(a.q).add(a.p).distanceTo(to.clone().applyQuaternion(b.q).add(b.p))
  let rested=0
  for(let i=1;i<=240&&!rested;i++){
    m.step(1/60,0,0);if(ragdoll.phase==='down')rested=i/60
    assert.ok(depth(boxes)<.01,`${depth(boxes)} m deep at ${i/60} s`)
    for(const [a,b,length] of bones)assert.ok(Math.abs(at(a).distanceTo(at(b))/length-1)<.01,`${a} to ${b} at ${i/60} s`)
    for(const j of Object.values(joints))assert.ok(joint(j)<.01,`${j.name} is ${joint(j)} m out of joint at ${i/60} s`)
    inRange(i/60)
  }
  assert.ok(rested&&rested<4,`still moving after ${rested||4} s`)
  assert.ok(at('Hips').y<.3&&at('Head').y<.4)
  const before=Object.keys(bodies).map(at)
  for(let i=0;i<60;i++)m.step(1/60,0,0)
  for(const [i,n] of Object.keys(bodies).entries())assert.ok(at(n).distanceTo(before[i])<.002,n+' creeps')
})

test('the frame rate does not change the fall',async()=>{
  const ends=[]
  for(const dt of [1/60,1/30]){
    // A body of its own for each: a reset leaves some thousandths of a degree of the run before.
    const {matcher,rig}=await createStage(),point=new Vector3(0,1.3,2)
    matcher.ragdoll.stay=true;matcher.reset();for(let i=0;i<100;i++)matcher.step(1/60,0,4.6)
    matcher.ragdoll.hit({point,impulse:new Vector3(0,0,60)});for(let t=0;t<3-1e-9;t+=dt)matcher.step(dt,0,0)
    ends.push(Object.keys(bodies).flatMap(n=>rig.bones[n].getWorldPosition(new Vector3()).toArray()))
  }
  for(const [i,x] of ends[0].entries())assert.ok(Math.abs(x-ends[1][i])<1e-9)
})

test('a fall at a run goes on with the momentum of the run',()=>{
  m.reset();for(let i=0;i<100;i++)m.step(1/60,0,4.6)
  const {vz}=m.state;ragdoll.fall();const from=mean(o=>o.p.z)
  assert.ok(Math.abs(mean(o=>o.v.z)-vz)<.6,`${mean(o=>o.v.z)} against ${vz} m/s`)
  for(let i=0;i<6;i++)m.step(1/60,0,0)
  assert.ok(Math.abs((mean(o=>o.p.z)-from)/.1-vz)<.6)
})

// How deep the shown body is in the floor. The front of a foot goes with its toes.
function sunk(){
  let deep=0
  for(const o of Object.values(bodies))for(const {at,r,tip} of o.balls){
    const p=at.clone().add(o.mid);if(tip)p.sub(B[tip].position)
    deep=Math.max(deep,r-p.applyMatrix4(B[tip||o.name].matrixWorld).y)
  }
  return deep
}
for(const [name,gun] of [...Object.keys(falls).map(n=>[n]),['pushed back','rifle'],['pushed ahead','pistol']])test(`${name}${gun?' with a '+gun:''}: she gets up and stands as the matcher has her`,()=>{
  start(name,{gun})
  const shown=Object.keys(B).filter(n=>/^(Hips|Chest|Head|(UpperArm|Forearm|Hand|Thigh|Shin|Foot)[LR])$/.test(n)),places=()=>shown.map(at)
  let was=places(),step=null,free=0,down=false
  for(let i=1;i<=600&&free<30;i++){
    const before=ragdoll.phase;m.step(1/60,0,0);down||=before==='down'
    const now=places(),moved=now.map((p,k)=>p.clone().sub(was[k]))
    if(down){
      // A jump is a step unlike the one before it.
      for(const [k,p] of moved.entries())assert.ok(p.distanceTo(step[k])<.03,`${shown[k]} jumps ${p.distanceTo(step[k])} m at ${i/60} s, ${ragdoll.phase}`)
      if(ragdoll.phase!==before&&!ragdoll.phase)for(const [k,p] of moved.entries())assert.ok(p.length()<.02,`${shown[k]} moves ${p.length()} m as she is let go`)
      inRange(i/60);assert.ok(sunk()<.01,`${sunk()} m deep at ${i/60} s, ${ragdoll.phase}`)
    }
    if(down&&!ragdoll.phase)free++
    was=now;step=moved
  }
  assert.ok(free>=30,'she is still '+ragdoll.phase)
  assert.ok(at('Head').y>1.4&&m.state.speed<.05&&arms.state.kind===(gun??arms.state.kind)&&(arms.state.phase!=='away')===!!gun)
  assert.ok(Math.hypot(m.state.x-at('Hips').x,m.state.z-at('Hips').z)<.15)
})
