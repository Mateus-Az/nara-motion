// Slowing from a jog or run to a walk: no low-speed flight, double support in
// every walking step, and elbows opening to the captured walk over ~0.4 s.
import test from 'node:test'
import assert from 'node:assert/strict'
import {Quaternion,Vector3} from 'three'
import {createStage,outside,ready} from '../tools/range-of-motion.mjs'
import {pace} from '../src/motion/pace.js'

const needs={skip:!ready&&'needs data/poses.bin and data/weapons.bin'}
let shared
const stage=()=>shared??=createStage()

function soleMeters(bones,sole){
  const from=sole[0].z-.02,long=(sole[1].z-from)*2
  const cap=sole[2].clone().setZ(from+long-.015).sub(bones.ToeL.position)
  const at=new Vector3(),turn=new Quaternion(),point=new Vector3()
  const height=s=>{
    bones['Foot'+s].getWorldPosition(at);bones['Foot'+s].getWorldQuaternion(turn)
    return Math.min(bones['Toe'+s].localToWorld(point.copy(cap)).y,...sole.map(v=>point.copy(v).applyQuaternion(turn).add(at).y))
  }
  const heel=s=>{
    bones['Foot'+s].getWorldPosition(at);bones['Foot'+s].getWorldQuaternion(turn)
    return point.copy(sole[0]).applyQuaternion(turn).add(at).y
  }
  return {height,heel}
}

test('pace-changes (5.6 to 6.6 s): enters walk without low-speed flight, with double support and open elbows',needs,async()=>{
  const {play,routes,rig:{bones},matcher,read}=await stage()
  const {height,heel}=soleMeters(bones,matcher.sole)
  const frames=[]
  play(routes.find(r=>r.id==='pace-changes'),t=>{
    if(t<5.6||t>6.6)return
    const r=read(),{contact,speed}=matcher.state
    frames.push({
      t,speed,cL:contact.left,cR:contact.right,
      yL:height('L'),yR:height('R'),hL:heel('L'),hR:heel('R'),
      eL:r.L['elbow bend'],eR:r.R['elbow bend'],
    })
  })
  const drop=frames.find(f=>f.speed<1.9)
  assert.ok(drop,'speed should fall below 1.9 m/s in the walk segment')
  const after=frames.filter(f=>f.t>=drop.t)
  const airContacts=after.filter(f=>!f.cL&&!f.cR).length
  const airSoles=after.filter(f=>f.yL>.02&&f.yR>.02).length
  assert.equal(airContacts,0,`flight contact frames after v<1.9: ${airContacts}`)
  assert.equal(airSoles,0,`both soles above 2 cm after v<1.9: ${airSoles}`)
  const dblContacts=after.filter(f=>f.cL&&f.cR).length
  const dblSoles=after.filter(f=>f.yL<.02&&f.yR<.02).length
  assert.ok(dblContacts>=2,`expected double-support contact frames, got ${dblContacts}`)
  assert.ok(dblSoles>=2,`expected physical double-support frames, got ${dblSoles}`)
  const settled=after.filter(f=>f.t>=drop.t+.35)
  assert.ok(settled.length>0,'expected settled walking frames before 6.6 s')
  const maxElbow=Math.max(...settled.map(f=>Math.max(f.eL,f.eR)))
  const maxHeel=Math.max(...settled.map(f=>Math.max(f.hL,f.hR)))
  assert.ok(maxElbow<60,`elbows should open under 60°, got ${maxElbow.toFixed(1)}°`)
  assert.ok(maxHeel<.35,`walk heel height too high: ${maxHeel.toFixed(2)} m`)
})

test('walk after a jog or sprint across stride phases: no flight, double support in every step, elbows under 60°',needs,async()=>{
  const {actor,rig:{bones},matcher,read}=await stage()
  const {height}=soleMeters(bones,matcher.sole)
  // Four jog phases (covering flight, right stance, left stance) plus one sprint-to-walk.
  const cases=[
    ['jog flight',pace.jog,2.00],
    ['jog right',pace.jog,2.15],
    ['jog left',pace.jog,2.45],
    ['jog late left',pace.jog,2.60],
    ['sprint to walk',pace.sprint,2.20],
  ]
  for(const [label,fast,tDrop] of cases){
    matcher.reset()
    const frames=[],worst={}
    for(let i=1;i<=5*60;i++){
      const t=i/60
      matcher.step(1/60,0,t<tDrop?fast:pace.walk)
      actor.updateMatrixWorld(true)
      const r=read()
      for(const [s,set] of Object.entries(r))for(const [n,v] of Object.entries(set)){
        const w=worst[n+(s&&' '+s)]??=[Infinity,'',0,-Infinity,'',0]
        if(v<w[0])w.splice(0,3,v,label,t);if(v>w[3])w.splice(3,3,v,label,t)
      }
      if(t>=tDrop){
        const {contact,speed}=matcher.state
        frames.push({
          t,speed,cL:contact.left,cR:contact.right,
          yL:height('L'),yR:height('R'),eL:r.L['elbow bend'],eR:r.R['elbow bend'],
        })
      }
    }
    const drop=frames.find(f=>f.speed<1.9)
    assert.ok(drop,`${label}: speed never fell below 1.9 m/s`)
    const after=frames.filter(f=>f.t>=drop.t)
    assert.equal(after.filter(f=>!f.cL&&!f.cR).length,0,`${label}: flight contact after v<1.9`)
    assert.equal(after.filter(f=>f.yL>.02&&f.yR>.02).length,0,`${label}: both soles off floor after v<1.9`)
    let lastSide=0,steps=0,sawDbl=false,sawTwoSoles=false
    for(const f of after){
      if(f.cL&&f.cR)sawDbl=true
      if(f.yL<.02&&f.yR<.02)sawTwoSoles=true
      const side=f.cL&&!f.cR?1:!f.cL&&f.cR?2:0
      if(side&&lastSide&&side!==lastSide){
        steps++
        assert.ok(sawDbl&&sawTwoSoles,`${label}: step ${steps} at ${f.t.toFixed(2)} s lacked double support`)
        sawDbl=sawTwoSoles=false
      }
      if(side)lastSide=side
    }
    assert.ok(steps>=3,`${label}: expected at least 3 walk steps, got ${steps}`)
    const opened=after.filter(f=>f.t>=drop.t+.45)
    const maxElbow=Math.max(...opened.map(f=>Math.max(f.eL,f.eR)))
    assert.ok(maxElbow<60,`${label}: elbows stayed at ${maxElbow.toFixed(1)}° after 0.45 s`)
    const bad=outside(worst)
    assert.equal(bad.length,0,`${label}: joints out of range: ${bad.map(([n])=>n).join(', ')}`)
  }
})
