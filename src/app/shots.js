// One flash for each shot of the weapon in her hands, along its own barrel.
import {Vector3} from 'three'
import {createPulseEffects} from '../weapons/effects.js'

const range=60
export function createShots({scene,camera,hit},arms){
  const bolts=createPulseEffects(scene,camera,{})
  let seen=0
  return {
    step(dt){
      const {state,guns}=arms,gun=guns[state.kind]
      bolts.update(dt)
      if(state.shots>seen){
        const from=gun.root.localToWorld(gun.muzzle.clone()),along=new Vector3(0,0,1).transformDirection(gun.root.matrixWorld)
        const met=hit(from,along,range)
        bolts.fire(from,along,{point:met?.point??from.clone().addScaledVector(along,range),hit:!!met,normal:met?.face.normal},false)
      }
      seen=state.shots
    },
    reset(){bolts.reset();seen=0},
  }
}
