import test from 'node:test'
import assert from 'node:assert/strict'
import {createStage} from '../tools/range-of-motion.mjs'
import {brake,clearance,push} from '../src/app/collision.js'
import {createControl,block,wall} from '../src/app/control.js'

const face=wall.x+wall.width/2

test('the command loses only its part into a face, and a push restores the clearance',()=>{
  const near={x:face+clearance,z:4}
  assert.deepEqual(brake({x:-2,z:1.5,facing:1},near,[wall]),{x:0,z:1.5,facing:1})
  assert.deepEqual(brake({x:2,z:1.5},near,[wall]),{x:2,z:1.5})
  assert.deepEqual(brake({x:-2,z:0},{x:face+4,z:4},[wall]),{x:-2,z:0})
  for(const at of [{x:face+.1,z:4},{x:wall.x+.01,z:4},{x:face+.1,z:wall.z+wall.depth/2+.1}]){
    const {x,z}=push(at,[wall]),beyond=(d,half)=>Math.max(0,Math.abs(d)-half)
    const gap=Math.hypot(beyond(at.x+x-wall.x,wall.width/2),beyond(at.z+z-wall.z,wall.depth/2))
    assert.ok(Math.abs(gap-clearance)<1e-9,String(gap))
  }
  assert.deepEqual(push({x:0,z:0},[wall]),{x:0,z:0})
})

// The real control on the real matcher; only the page is missing.
const body=await createStage(),{matcher:m,actor}=body
const listeners={},nowhere={addEventListener(){}},view={yaw:Math.PI,tilt:0}
globalThis.addEventListener=(type,f)=>(listeners[type]??=[]).push(f)
const control=createControl(body,{setWall(){},setObstacle(){}},view,nowhere,{leave(){}})
const send=(type,code)=>listeners[type].forEach(f=>f({code,preventDefault(){}}))
function hold(codes,seconds,each=()=>{}){
  for(const code of codes)send('keydown',code)
  for(let i=0;i<seconds*60;i++){control.step(1/60);each()}
  for(const code of codes)send('keyup',code)
}
const together=()=>assert.ok(Math.hypot(actor.position.x-m.state.x,actor.position.z-m.state.z)<1e-9)

test('she stops at the wall, slides along it and leaves it',()=>{
  control.start()
  let least=Infinity,resting=0
  hold(['KeyD','ShiftLeft'],4,()=>{least=Math.min(least,m.state.x-face);together()})
  assert.ok(least>=clearance-1e-9,String(least))
  assert.ok(m.state.x-face<clearance+.35,'stays '+(m.state.x-face)+' m away')
  assert.ok(m.state.speed<.2,String(m.state.speed))
  const from=m.state.z
  hold(['KeyD','KeyW'],2,()=>{least=Math.min(least,m.state.x-face);together()})
  assert.ok(least>=clearance-1e-9,String(least))
  assert.ok(m.state.z-from>2,String(m.state.z-from))
  send('keydown','KeyE');hold([],2,()=>{least=Math.min(least,m.state.x-face)})
  assert.ok(least>=clearance-1e-9,'dodge '+least)
  hold(['KeyA'],1.5)
  assert.ok(m.state.x-face>2,String(m.state.x-face))
})

test('Space vaults the block from the front and its ends are solid',()=>{
  control.start()
  hold(['KeyA'],.9);hold([],1)
  assert.ok(Math.abs(m.state.x-block.x)<block.width/2-.65,String(m.state.x))
  hold(['KeyW'],2.5)
  assert.ok(m.state.z<block.z-block.depth/2,String(m.state.z))
  send('keydown','Space')
  assert.equal(m.acting?.kind,'transpor_muro')
  hold(['KeyW'],2)
  assert.ok(m.state.z>block.z+1,String(m.state.z))

  m.reset(block.x-3,block.z,Math.PI/2)
  let least=Infinity
  hold(['KeyA'],2.5,()=>{least=Math.min(least,block.x-block.width/2-m.state.x);together()})
  assert.ok(least>=clearance-1e-9,String(least))
})
