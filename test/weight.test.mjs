import test from 'node:test'
import assert from 'node:assert/strict'
import {createStage,ready} from '../tools/range-of-motion.mjs'

test('weight: the trunk overshoots a stop, settles, and is still when she stands',{skip:!ready},async()=>{
  const {play,routes,rig,actor,matcher}=await createStage(),at=n=>rig.bones[n].matrixWorld.elements.slice(12,15)
  const ahead=(gain,id)=>{matcher.weight.gain=gain;const out=[];play(routes.find(c=>c.id===id),t=>{
    const e=actor.matrixWorld.elements,h=at('Hips'),c=at('Chest');out.push({t,x:((c[0]-h[0])*e[8]+(c[2]-h[2])*e[10])*100})});return out}
  const gap=id=>{const a=ahead(0,id),b=ahead(1,id);return b.map((p,i)=>({t:p.t,d:p.x-a[i].x}))}
  const run=gap('sprint'),stop=run.filter(p=>p.t>3.6)
  assert.ok(Math.max(...stop.map(p=>p.d))>.3,'the stop carries the trunk')
  assert.ok(Math.max(...run.map(p=>Math.abs(p.d)))<4,'the trunk is never thrown')
  assert.ok(Math.max(...gap('idle').slice(60).map(p=>Math.abs(p.d)))<.1,'standing does not sway')
})
