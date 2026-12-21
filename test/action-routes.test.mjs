import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {createStage} from '../tools/range-of-motion.mjs'
import {ahead,barrier} from '../src/motion/obstacle.js'
import {actionKey} from '../src/app/input.js'

const {matcher:m,play,rig,routes}=await createStage()
const pos=name=>rig.bones[name].getWorldPosition(new Vector3())
function press(code,speed,held=[],wall=null,z=0){
  m.reset(0,z,0)
  m.state.speed=speed
  return actionKey(code,new Set(held),m,wall)&&m.acting
}

test('actions load, speed selects them and a reset ends them',()=>{
  assert.ok(m.actions.takes.length>0)
  assert.equal(press('Space',2.5).kind,'salto_parado')
  assert.equal(press('Space',2.51).kind,'salto_corre')
  const running=m.acting
  assert.equal(actionKey('KeyQ',new Set(),m),false)
  assert.equal(m.acting,running)
  assert.equal(press('KeyV',2.5),false)
  assert.equal(m.acting,null)
  assert.equal(press('KeyV',2.51).kind,'deslize_corre')
  assert.equal(press('ControlLeft',4),false)
})

test('Q and E dodge to opposite sides without a direction key',()=>{
  for(const code of ['KeyQ','KeyE']){
    assert.equal(press(code,0).kind,'esquiva_lado')
    for(let i=0;i<80;i++)m.step(1/60,0,0)
    assert.ok(m.state.x*(code==='KeyQ'?1:-1)>.6)
    assert.equal(press(code,0,['KeyS']).kind,'esquiva_tras')
  }
})

test('Space knows both faces of the block, the distance and the edge',()=>{
  const front=barrier.z-barrier.depth/2
  assert.equal(press('Space',4,[],barrier,front-1.19).kind,'transpor_muro')
  assert.equal(press('Space',4,[],barrier,front-1.21).kind,'salto_corre')
  assert.equal(press('Space',0,[],null,front-.5).kind,'salto_parado')
  assert.equal(press('Space',0,[],barrier,barrier.z+1).kind,'salto_parado')
  assert.ok(ahead({x:0,z:barrier.z+1,yaw:Math.PI},barrier))
  assert.ok(!ahead({x:barrier.width/2,z:front-1,yaw:0},barrier))
  assert.ok(!ahead({x:0,z:front-.4,yaw:Math.PI/2},barrier))
})

function replay(id,each){
  const route=routes.find(c=>c.id===id)
  assert.ok(route,id)
  const played=new Set()
  play(route,()=>{
    const a=m.acting
    if(a){played.add(a);each?.(a,Math.floor(m.cursor-a.base))}
    assert.ok(Number.isFinite(m.state.x+m.state.z+pos('Hips').y),id)
  })
  assert.equal(m.acting,null,id)
  return [...played].map(a=>a.kind)
}

test('both jumps gather, fly and absorb the landing',()=>{
  for(const [id,kind] of [['jump','salto_parado'],['running-jump','salto_corre']]){
    const before=[],air=[],land=[]
    assert.deepEqual(replay(id,({marks},i)=>{
      const y=pos('Hips').y
      if(i<=marks.push)before.push(y)
      else if(i<marks.contact)air.push(y)
      else if(i<=marks.contact+15)land.push(y)
    }),[kind])
    assert.ok(before.at(-1)-Math.min(...before)>.04,id)
    assert.ok(air.length>8&&Math.max(...air)-Math.min(...before)>.18,id)
    assert.ok(land[0]-Math.min(...land)>.055,id)
  }
})

test('the four dodge routes act once per command',()=>{
  for(const id of ['evade-left','evade-right'])assert.deepEqual(replay(id),['esquiva_lado'])
  assert.deepEqual(replay('evade-double'),['esquiva_lado','esquiva_lado'])
  assert.deepEqual(replay('evade-back'),['esquiva_tras'])
  assert.ok(m.state.z<-.5)
})

test('sliding lowers hip and hand and leans the trunk back',()=>{
  let frames=0
  assert.deepEqual(replay('slide',()=>{
    const hips=pos('Hips')
    if(hips.y<.42&&pos('Chest').z<hips.z-.05&&Math.min(pos('Middle01L').y,pos('Middle01R').y)<.16)frames++
  }),['deslize_corre'])
  assert.ok(frames>=10,String(frames))
})

test('the hand rests on top while the legs pass over the block',()=>{
  const crossed=new Set(),samples=[]
  assert.deepEqual(replay('vault',()=>{
    const p=rig.plant
    if(p?.weight===1)samples.push(pos('Hand'+p.side))
    for(const s of ['L','R'])for(const n of ['Shin','Foot','Toe']){
      const v=pos(n+s)
      if(Math.abs(v.z-barrier.z)>barrier.depth/2)continue
      crossed.add(n+s)
      assert.ok(v.y>barrier.height,n+s+' '+v.y)
    }
  }),['transpor_muro'])
  assert.equal(crossed.size,6)
  assert.ok(samples.filter(p=>Math.abs(p.z-barrier.z)<.14&&Math.abs(p.y-barrier.height)<.065).length>=3,JSON.stringify(samples))
  assert.ok(m.state.z>barrier.z+1)
  assert.equal(rig.plant,null)
})

test('she can stop at the block and vault it with Space',()=>{
  m.reset()
  m.wall=barrier
  try{
    for(let i=0;i<180;i++){
      m.step(1/60,0,4.6)
      assert.ok(m.state.z<barrier.z-barrier.depth/2)
    }
    assert.ok(m.state.speed<.05)
    assert.ok(actionKey('Space',new Set(['KeyW']),m,barrier))
    assert.equal(m.acting.kind,'transpor_muro')
    for(let i=0;i<110;i++)m.step(1/60,0,4.6)
    assert.ok(m.state.z>barrier.z+1)
    assert.equal(m.acting,null)
  }finally{m.wall=null}
})
