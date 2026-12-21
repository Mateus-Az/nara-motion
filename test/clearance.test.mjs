import test from 'node:test'
import assert from 'node:assert/strict'
import {Quaternion,Vector3} from 'three'
import {createBareRig} from '../src/body/character.js'
import {createClearance} from '../src/body/clearance.js'
import {createMeter,follow,limit,verify} from '../tools/hand-clearance.mjs'
import {createPoser} from '../tools/skinning.mjs'

test('the measure: known poses give known depths',()=>{
  const at=verify()
  for(const name of ['at rest','arm against the side','arm across the chest'])assert.equal(at[name].depth,0,name)
  assert.ok(at['hand in the chest'].depth>.05&&at['hand in the chest'].target==='torso')
  assert.ok(at['hand in the thigh'].depth>.05&&at['hand in the thigh'].target==='thighL')
})

const {rig,mesh}=createBareRig(),{HandL,ForearmL}=rig.bones,pose=createPoser(rig),{measure}=createMeter(rig)
const place=()=>[HandL.getWorldPosition(new Vector3()),HandL.getWorldQuaternion(new Quaternion())]
test('a free arm leaves the body, with elbow and wrist as they were',()=>{
  const {step}=createClearance(rig,mesh)
  pose({arm:{up:25,plane:-90,elbow:60}})
  const joints=[ForearmL,HandL].map(b=>b.quaternion.clone()),deep=measure().depth
  step(0,{L:1,R:1});assert.ok(deep>.05,`starts ${deep} inside`);assert.ok(measure().depth<=limit)
  for(const [i,b] of [ForearmL,HandL].entries())assert.ok(b.quaternion.angleTo(joints[i])<1e-6)
})
test('a hand that holds something does not move, only its elbow',()=>{
  const {step}=createClearance(rig,mesh)
  pose({arm:{up:10,plane:140,elbow:95}})
  const deep=measure().depth,[p,q]=place(),elbow=ForearmL.getWorldPosition(new Vector3());step(0,{L:0,R:0});const [to,turned]=place()
  assert.ok(measure().depth<deep-.01,`${deep} to ${measure().depth}`);assert.ok(elbow.distanceTo(ForearmL.getWorldPosition(new Vector3()))>.01)
  assert.ok(to.distanceTo(p)<1e-6);assert.ok(turned.angleTo(q)<1e-6)
})
for(const id of ['sprint','pistol-run'])test(`${id}: arms stay outside the body`,async()=>{
  let worst={depth:0},when;await follow(id,(t,r)=>{if(r.depth>worst.depth){worst=r;when=t}},2)
  assert.ok(worst.depth<=limit,`${worst.probe} ${(worst.depth*1e3).toFixed(1)} mm in ${worst.target} at ${when} s`)
})
