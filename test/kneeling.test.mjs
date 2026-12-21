// The same inputs that mouse and keyboard send.
import test from 'node:test'
import assert from 'node:assert/strict'
import {Quaternion,Vector3} from 'three'
import {createStage,ready} from '../tools/range-of-motion.mjs'

const at=b=>b.getWorldPosition(new Vector3())
const forward=b=>new Vector3(0,0,1).applyQuaternion(b.getWorldQuaternion(new Quaternion()))
const dt=1/60
test('kneeling to aim, turning on the knee and walking off, with both weapons',{skip:!ready},async()=>{
  const {matcher:m,arms,rig:{bones:B},read}=await createStage()
  for(const kind of ['rifle','pistol']){
    const tick=(count,yaw=0,v=0)=>{for(let i=0;i<count;i++)m.step(dt,0,v,yaw)}
    m.reset()
    arms.tilt(0);arms.fire(kind);tick(112)
    m.low=true;tick(76)
    const free=at(B.Hips).y
    assert.equal(m.state.kneel,0)
    arms.fire(kind==='rifle'?'aim':'fire')
    tick(12)
    assert.ok(at(B.Hips).y<free-.01&&m.state.kneel<1)
    tick(20)
    assert.equal(m.state.kneel,1)
    const knee=at(B.ShinR),front=at(B.FootL)
    assert.ok(knee.y>.07&&knee.y<.09)
    assert.ok(at(B.FootR).z<knee.z-.32)
    assert.ok(Math.abs(forward(B.FootL).y)<.01)
    assert.ok(Math.abs(read().L['knee bend']-90)<6)
    assert.ok(read().R['knee bend']<138)
    if(kind==='rifle')assert.ok(at(B.ForearmL).distanceTo(at(B.ShinL))<.19)
    arms.fire('fire');tick(20)
    assert.ok(arms.state.shots>0)
    arms.fire('hold')
    for(let i=1;i<=60;i++){
      const angle=.12*(1-Math.cos(Math.PI*i/60))
      arms.tilt(-angle*.35);tick(1,angle)
      assert.ok(arms.state.error<.002)
      assert.ok(at(B.ShinR).distanceTo(knee)<.005)
      assert.ok(at(B.FootL).distanceTo(front)<.005)
    }
    const aim=new Vector3(Math.sin(.24),0,Math.cos(.24)).multiplyScalar(Math.cos(.084)).setY(Math.sin(.084))
    assert.ok(forward(arms.guns[kind].root).angleTo(aim)<.03)
    arms.tilt(0);arms.fire('lower');tick(30,.24)
    assert.equal(m.state.kneel,0)
    assert.ok(m.low&&at(B.Hips).y>free-.05)
    arms.fire('aim');tick(48,.24)
    assert.equal(m.state.kneel,1)
    tick(33,1.65)
    assert.equal(m.state.kneel,0)
    tick(108,1.65)
    assert.equal(m.state.kneel,1)
    tick(40,1.65,1.05)
    assert.ok(!m.state.kneel&&m.state.speed>.8)
    tick(95,1.65)
    assert.equal(m.state.kneel,1)
    m.reset()
    assert.equal(m.state.kneel,0)
  }
})
