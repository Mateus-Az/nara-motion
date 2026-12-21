// The new locomotion against the promises that matter: planted feet stay
// planted, knees do not snap, and the body goes where the player asked.
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {Matrix4,Quaternion,Vector3} from 'three'
import {createBuilt} from '../src/body/character.js'
import {range,shoulderRoll} from '../src/motion/limits.js'
const at=b=>b.getWorldPosition(new Vector3()),deg=180/Math.PI
// Nothing a person could not do, at any frame.
function pose(b,tag){
  const back=new Vector3(0,0,-1).transformDirection(b.Chest.matrixWorld)
  for(const s of ['L','R']){
    const u=at(b['Forearm'+s]).sub(at(b['UpperArm'+s])).normalize(),f=at(b['Hand'+s]).sub(at(b['Forearm'+s])).normalize()
    assert.ok(Math.asin(u.dot(back))*deg<range.armBack[1]+.5,`${tag}: arm behind the back`);assert.ok(Math.acos(Math.min(1,u.dot(f)))*deg<range.elbow[1]+.5,`${tag}: elbow`)
    const t=at(b['Shin'+s]).sub(at(b['Thigh'+s])),k=at(b['Foot'+s]).sub(at(b['Shin'+s])),left=new Vector3(1,0,0).transformDirection(b.Hips.matrixWorld)
    assert.ok(t.normalize().cross(k.normalize()).dot(left)>-.02,`${tag}: knee bent backwards`)
  }
}
const bin=new URL('../data/poses.bin',import.meta.url)
test('motion matching: planted feet, smooth knees, and the speed that was asked',{skip:!existsSync(bin)&&'needs data/poses.bin'},()=>{
  const b=readFileSync(bin),data=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))
  const {rig,matcher:m}=createBuilt(data,JSON.parse(readFileSync(new URL('../data/poses.json',import.meta.url))).ranges)
  for(const v of [1.36,2.9,4.6]){
    m.reset();let prev,knee,rate,snap=0,skid=0,peak=0
    for(let i=0;i<420;i++){
      m.step(1/60,0,i<240?v:0)
      if(i===200)assert.ok(Math.abs(m.state.speed-v)<.25*v,`${v}: ${m.state.speed}`)
      peak=Math.max(peak,m.state.speed)
      const p=['L','R'].map(s=>rig.bones['Foot'+s].getWorldPosition(new Vector3())),k=rig.bones.ShinL.quaternion.clone()
      if(prev)p.forEach((q,n)=>{if(q.y<.125&&prev[n].y<.125&&Math.abs(q.y-prev[n].y)<.002)skid=Math.max(skid,Math.hypot(q.x-prev[n].x,q.z-prev[n].z))})
      if(knee){const w=2*Math.acos(Math.min(1,Math.abs(k.dot(knee))))*3437;if(rate!==undefined)snap=Math.max(snap,Math.abs(w-rate));rate=w}
      prev=p;knee=k
      for(const q of p)assert.ok(q.y>.09,'foot above the floor')
      pose(rig.bones,v)
    }
    assert.ok(skid<.016,`${v}: slides ${skid}`);assert.ok(snap<1200,`${v}: knee snaps ${snap}`)
    assert.ok(m.state.speed<.12,`${v}: did not stop, ${m.state.speed}`);assert.ok(Math.abs(m.state.x)<.6,`${v}: left the line ${m.state.x}`)
  }
})
// The reading itself, against poses anybody can check in a mirror. Left arm:
// x out, y up, z ahead. Where the bone points, where the forearm folds to.
test('the shoulder reads as in known poses',()=>{
  const roll=shoulderRoll(1),read=(d,f)=>{const y=new Vector3(...d).normalize(),x=y.clone().cross(new Vector3(...f)).normalize();return roll(y,new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,x.clone().cross(y))))}
  for(const [name,d,f,want] of [
    ['arm down, forearm ahead',[.1,-1,0],[0,0,1],0],['arm down, hand on the belly',[.1,-1,0],[-.94,0,.34],70],['arm down, forearm out',[.1,-1,0],[.87,0,.5],-60],
    ['arm out, forearm ahead',[1,0,0],[0,0,1],0],['arm out, forearm up',[1,0,0],[0,1,0],-90],['arm out, forearm down',[1,0,0],[0,-.94,.34],70],['hand behind the head',[.1,.8,.6],[0,.6,-.8],-60],
  ])assert.ok(Math.abs(read(d,f)-want)<8,`${name}: ${read(d,f).toFixed(0)} instead of ${want}`)
})
