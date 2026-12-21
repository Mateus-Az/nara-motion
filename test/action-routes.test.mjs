import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {createStage} from '../tools/range-of-motion.mjs'
import {skin} from '../tools/skinning.mjs'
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
  assert.equal(press('Space',2.5).kind,'jump_stand')
  assert.equal(press('Space',2.51).kind,'jump_run')
  const running=m.acting
  assert.equal(actionKey('KeyQ',new Set(),m),false)
  assert.equal(m.acting,running)
  assert.equal(press('KeyV',2.5),false)
  assert.equal(m.acting,null)
  assert.equal(press('KeyV',2.51).kind,'slide_run')
  assert.equal(press('ControlLeft',4),false)
})

test('Q and E dodge to opposite sides without a direction key',()=>{
  for(const code of ['KeyQ','KeyE']){
    assert.equal(press(code,0).kind,'evade_strafe')
    for(let i=0;i<80;i++)m.step(1/60,0,0)
    assert.ok(m.state.x*(code==='KeyQ'?1:-1)>.6)
    assert.equal(press(code,0,['KeyS']).kind,'evade_back')
  }
})

test('Space knows both faces of the block, the distance and the edge',()=>{
  const front=barrier.z-barrier.depth/2
  assert.equal(press('Space',4,[],barrier,front-1.19).kind,'vault_wall')
  assert.equal(press('Space',4,[],barrier,front-1.21).kind,'jump_run')
  assert.equal(press('Space',0,[],null,front-.5).kind,'jump_stand')
  assert.equal(press('Space',0,[],barrier,barrier.z+1).kind,'jump_stand')
  assert.ok(ahead({x:0,z:barrier.z+1,yaw:Math.PI},barrier))
  assert.ok(!ahead({x:barrier.width/2,z:front-1,yaw:0},barrier))
  assert.ok(!ahead({x:0,z:front-.4,yaw:Math.PI/2},barrier))
})

// `each` sees the frames of an event, `after` those that follow it.
function replay(id,each,after){
  const route=routes.find(c=>c.id===id)
  assert.ok(route,id)
  const played=new Set()
  play(route,()=>{
    const a=m.acting
    if(a){played.add(a);each?.(a,Math.floor(m.cursor-a.base))}
    else if(played.size)after?.()
    assert.ok(Number.isFinite(m.state.x+m.state.z+pos('Hips').y),id)
  })
  assert.equal(m.acting,null,id)
  return [...played].map(a=>a.kind)
}

test('both jumps gather, fly and absorb the landing',()=>{
  for(const [id,kind] of [['jump','jump_stand'],['running-jump','jump_run']]){
    const before=[],air=[],land=[]
    assert.deepEqual(replay(id,({marks},i)=>{
      const y=pos('Hips').y
      if(i<=marks.push)before.push(y)
      else if(i<marks.contact)air.push(y)
      else if(i<=marks.contact+15)land.push(y)
    },()=>{if(land.length<16)land.push(pos('Hips').y)}),[kind])
    assert.ok(before.at(-1)-Math.min(...before)>.04,id)
    assert.ok(air.length>8&&Math.max(...air)-Math.min(...before)>.18,id)
    assert.ok(land[0]-Math.min(...land)>.055,id)
  }
})

test('a running jump keeps her speed and lands in the next stride, whatever the foot',()=>{
  for(const speed of [2.9,3.6,4.6])for(const phase of [0,9,18,27]){
    m.reset()
    const run=()=>m.step(1/60,0,speed)
    for(let i=0;i<110+phase;i++)run()
    const before=m.state.speed,why=speed+' m/s, frame '+phase
    m.actions.fire('jump')
    const {acting}=m,{push,contact}=acting.marks
    const reach=s=>pos('Hand'+s).z-pos('UpperArm'+s).z
    let least=Infinity,apart,took
    for(;;){
      run()
      least=Math.min(least,m.state.speed)
      if(!m.acting)break
      const frame=m.cursor-acting.base
      if(frame<=push)took=m.state.contact.left?'left':'right'
      if(frame<(push+contact)/2)apart=reach('L')-reach('R')
    }
    // The arm goes with the opposite leg.
    assert.ok((took==='left'?1:-1)*apart>.15,why+': arms '+apart)
    for(let i=0;i<8;i++){run();assert.ok(!m.state.contact[took],why+': lands on both feet')}
    for(let i=0;i<40;i++){run();least=Math.min(least,m.state.speed)}
    assert.ok(least>.8*before,`${why}: ${least.toFixed(2)} of ${before.toFixed(2)} m/s`)
  }
})

test('the four dodge routes act once per command',()=>{
  for(const id of ['evade-left','evade-right'])assert.deepEqual(replay(id),['evade_strafe'])
  assert.deepEqual(replay('evade-double'),['evade_strafe','evade_strafe'])
  assert.deepEqual(replay('evade-back'),['evade_back'])
  assert.ok(m.state.z<-.5)
})

test('a dodge and the one back run along the line of the first, facing as before',()=>{
  const {cmd,...route}=routes.find(c=>c.id==='evade-double')
  for(const side of [1,-1]){
    let off=0,far=0
    play({...route,cmd:t=>{const {dir:[x,y],...more}=cmd(t);return {...more,dir:[side*x,y]}}},()=>{
      off=Math.max(off,Math.abs(m.state.z));far=Math.max(far,Math.abs(m.state.x))
    })
    const why=JSON.stringify({side,off,far,x:m.state.x,yaw:m.state.yaw})
    assert.ok(far>.8&&off<.1&&Math.abs(m.state.x)<.12&&Math.abs(m.state.yaw)<.1,why)
  }
})

test('sliding lowers hip and hand and leans the trunk back',()=>{
  let frames=0
  assert.deepEqual(replay('slide',()=>{
    const hips=pos('Hips')
    if(hips.y<.42&&pos('Chest').z<hips.z-.05&&Math.min(pos('Middle01L').y,pos('Middle01R').y)<.16)frames++
  }),['slide_run'])
  assert.ok(frames>=10,String(frames))
})

test('she sits on the floor through a slide and rises over a planted foot, on both sides',()=>{
  let mesh;rig.model.traverse(o=>{if(o.isSkinnedMesh&&o.visible)mesh=o})
  const {skinIndex:J,skinWeight:W}=mesh.geometry.attributes,drawn={}
  // The strongest bone of each point of the skin.
  const owner=Array.from({length:J.count},(_,i)=>{
    let k=0;for(let c=1;c<4;c++)if(W.getComponent(i,c)>W.getComponent(i,k))k=c
    return mesh.skeleton.bones[J.getComponent(i,k)].name
  })
  const hand=s=>RegExp('^(Hand|Wrist|(Index|Middle|Ring|Little|Thumb)\\d+)'+s),parts={seat:/^(Hips|Glute|Groin)/,L:hand('L'),R:hand('R')}
  const groups=Object.entries(parts).map(([name,own])=>[name,owner.flatMap((n,i)=>own.test(n)?[i]:[])])
  const sides=new Set()
  for(const [speed,phase] of [[4.6,0],[4.6,20],[2.9,0],[2.9,20]]){
    m.reset()
    const run=()=>{m.step(1/60,0,speed);rig.model.parent.updateMatrixWorld(true)}
    for(let i=0;i<90+phase;i++)run()
    assert.ok(m.actions.fire('slide'))
    const {mirror}=m.acting,folded=mirror?'R':'L';sides.add(mirror)
    let seated=0,rising=false
    for(let i=0;m.acting;i++){
      run()
      const {y}=pos('Hips'),why=`${speed} m/s, ${folded} folded, frame ${i}`
      if(y<.15){
        seated++;if(i%3)continue
        const {pos:p}=skin(mesh,drawn),low={all:Infinity}
        for(let k=1;k<p.length;k+=3)low.all=Math.min(low.all,p[k])
        for(const [name,own] of groups)low[name]=own.reduce((least,k)=>Math.min(least,p[k*3+1]),Infinity)
        assert.ok(low.all>-.01&&low.all<.01&&low.seat<.02&&low[folded]<.015,why+' '+JSON.stringify(low))
      }else if(seated&&!rising&&y>.165){
        rising=true
        assert.ok(m.locks.find(l=>l.s===folded).on,why+': no foot to rise on')
      }
    }
    assert.ok(seated>=40&&rising,`${speed} m/s: seated for ${seated} frames`)
  }
  assert.equal(sides.size,2)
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
  }),['vault_wall'])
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
    assert.equal(m.acting.kind,'vault_wall')
    for(let i=0;i<110;i++)m.step(1/60,0,4.6)
    assert.ok(m.state.z>barrier.z+1)
    assert.equal(m.acting,null)
  }finally{m.wall=null}
})
