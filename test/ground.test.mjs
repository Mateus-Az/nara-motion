// Nobody floats: how long both boots stay off the floor, from the sole of the mesh and the toe cap.
import test from 'node:test'
import assert from 'node:assert/strict'
import {Quaternion,Vector3} from 'three'
import {createStage,ready} from '../tools/range-of-motion.mjs'

const needs={skip:!ready&&'needs data/poses.bin and data/weapons.bin'}
test('runs, bends and reversals: never more than 0.2 s without a foot down',needs,async()=>{
  const {play,routes,rig:{bones},matcher:{sole}}=await createStage(),at=new Vector3(),turn=new Quaternion(),point=new Vector3()
  const from=sole[0].z-.02,long=(sole[1].z-from)*2,cap=sole[2].clone().setZ(from+long-.015).sub(bones.ToeL.position)
  const height=s=>{bones['Foot'+s].getWorldPosition(at);bones['Foot'+s].getWorldQuaternion(turn)
    return Math.min(bones['Toe'+s].localToWorld(point.copy(cap)).y,...sole.map(v=>point.copy(v).applyQuaternion(turn).add(at).y))}
  for(const id of ['jog','sprint','figure-eight','reversal','start-stop']){
    let air=0,most=0,when=0
    play(routes.find(r=>r.id===id),t=>{if(t<1)return;air=Math.min(height('L'),height('R'))>.02?air+1:0;if(air>most){most=air;when=t}})
    assert.ok(most<=12,`${id}: ${(most/60).toFixed(2)} s in the air until ${when.toFixed(2)} s`)
  }
})
