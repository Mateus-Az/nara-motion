import test from 'node:test'
import assert from 'node:assert/strict'
import {createStage} from '../tools/range-of-motion.mjs'
import {all} from '../src/app/routes.js'
import {steer,follow} from '../src/app/input.js'

test('every route runs its events, and she comes to rest once it lets go',async()=>{
  const {matcher:m,arms,play,routes}=await createStage(),stowed=arms.state.phase
  assert.equal(new Set(all.map(route=>route.id)).size,all.length)
  for(const route of routes){
    const seen=new Set()
    let fastest=0
    play(route,()=>{
      const {x,z,speed}=m.state
      fastest=Math.max(fastest,speed)
      if(m.acting)seen.add('action')
      if(arms.state.phase!==stowed)seen.add(arms.state.kind)
      assert.ok(Number.isFinite(x+z),route.id)
    })
    for(const [,event] of route.at??[]){
      if(event==='rifle'||event==='pistol')assert.ok(seen.has(event),route.id)
      if(event==='fire')assert.ok(arms.state.shots>0,route.id)
      if(['jump','slide','evade','vault'].includes(event))assert.ok(seen.has('action'),route.id)
    }
    if(route.id==='sprint')assert.ok(fastest>4.4,String(fastest))
    // Some routes end within a step of their last command.
    for(let i=0;i<90&&m.state.speed>=.05;i++)m.step(1/60,0,0)
    assert.ok(m.state.speed<.05,`${route.id} still moves at ${m.state.speed} m/s`)
  }
})

test('the keys lead where the camera looks',()=>{
  const near=(go,x,z)=>assert.ok(Math.hypot(go.x-x,go.z-z)<1e-9,JSON.stringify(go)),keys=(...codes)=>new Set(codes)
  near(steer(keys('KeyW'),Math.PI),0,2.9)
  near(steer(keys('KeyD'),Math.PI),-2.9,0)
  near(steer(keys('KeyW','KeyS'),1),0,0)
  const sprint=steer(keys('KeyW','KeyA','ShiftLeft'),.7)
  assert.ok(Math.abs(Math.hypot(sprint.x,sprint.z)-4.6)<1e-9)
  near(steer(keys('KeyS'),Math.PI,{aiming:true}),0,-1.05)
  assert.ok(Math.abs(steer(keys(),Math.PI,{aiming:true}).facing)<1e-9)
  assert.ok(Math.abs(follow(0,Math.PI,3,.1))<1e-9)
  assert.ok(follow(0,Math.PI+.5,3,.1)>0)
})
