import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {createStage,ready} from '../tools/range-of-motion.mjs'

test('free run: the weight goes to the support first, changes sides, and the wrists stay alive',{skip:!ready}, async()=>{
  const {play,routes,matcher,rig}=await createStage()
  const position=n=>rig.bones[n].getWorldPosition(new Vector3())
  const span=a=>Math.max(...a)-Math.min(...a)
  const side=[],height=[],wrist={L:[],R:[]}
  let last=0,prepared
  play(routes.find(r=>r.id==='sprint'),t=>{
    const {x,z,yaw,contact}=matcher.state,hip=position('Hips')
    const dx=(hip.x-x)*Math.cos(yaw)-(hip.z-z)*Math.sin(yaw)
    if(prepared===undefined&&contact.left!==contact.right)prepared=contact.left?last:-last
    last=dx
    if(t<1.2||t>=3.5)return
    side.push(dx);height.push(hip.y)
    for(const s of ['L','R']){
      const hand=position('Hand'+s),palm=position('Middle01'+s).sub(hand)
      wrist[s].push(palm.angleTo(hand.sub(position('Forearm'+s))))
    }
  })
  assert.ok(prepared>.01,'the pelvis goes to the support before the other foot leaves')
  assert.ok(span(side)>.035&&span(height)>.065,'sideways transfer and compression in the run')
  for(const s of ['L','R'])assert.ok(span(wrist[s])>5*Math.PI/180,'range of wrist '+s)
})
