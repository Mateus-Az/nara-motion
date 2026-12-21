import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {createStage,ready} from '../tools/range-of-motion.mjs'

test('to the side she opens and closes, facing ahead, with the legs never crossed',{skip:!ready&&'needs data/'},async()=>{
  const {matcher,play,rig,routes,actor}=await createStage(),route=routes.find(r=>r.id==='strafe-left')
  for(const [way,speed,least] of [[-1,.6,.3],[1,.96,.45],[-1,1.36,.85]]){
    let apart=9,turned=0,going=0,n=0
    play({...route,dur:4,cmd:()=>({dir:[way,0],speed})},t=>{
      if(t<1)return
      const at=b=>rig.bones[b].getWorldPosition(new Vector3()),hips=at('ThighL').sub(at('ThighR')).setY(0).normalize()
      apart=Math.min(apart,at('FootL').sub(at('FootR')).dot(hips))
      turned=Math.max(turned,hips.angleTo(new Vector3(1,0,0).applyQuaternion(actor.quaternion)));going+=matcher.state.speed;n++
    })
    assert.ok(apart>.05,`${speed} m/s: feet ${apart.toFixed(3)} m apart`)
    assert.ok(turned<.45,`${speed} m/s: pelvis ${turned.toFixed(2)} rad off`)
    assert.ok(going/n>least,`${speed} m/s: goes at ${(going/n).toFixed(2)}`)
  }
})
