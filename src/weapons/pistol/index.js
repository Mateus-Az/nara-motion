import {MathUtils,Vector3} from 'three'
import {craft} from '../model/surface.js'
import {shell,oscillator,optics} from './shell.js'
import {cradle} from './holster.js'
import {mountCell} from '../model/cell.js'
import {cartridge} from './cell.js'
import {inlays} from './inlays.js'

function assemble(parts,name,prefix){
  const group=parts.finish()
  group.name=name
  for(const mesh of group.children){
    const m=mesh.material
    mesh.name=m.name=m.name.replace('carbine_',prefix+'_')
  }
  return group
}

export function createPistol(){
  const body=craft(),saddle=craft(),battery=craft()
  shell(body)
  oscillator(body)
  optics(body)
  inlays(body)
  cradle(saddle)
  cartridge(battery)
  const root=assemble(body,'Pulse pistol','pistol')
  const holster=assemble(saddle,'Thigh holster','holster')
  const cell=mountCell(root,battery,[0,-.051,-.016],[0,-.066,-.016],.093)
  const {coil,meter,port}=body.bins
  const display=root.getObjectByName('pistol_meter').geometry
  const stride=display.index.count/6
  let previous=-1
  function update(dt,charge=1,heat=0,flash=0){
    const q=MathUtils.clamp(charge,0,1),hot=MathUtils.clamp(heat,0,1),pulse=MathUtils.clamp(flash,0,1)
    const bars=Math.ceil(q*6)
    if(bars!==previous){
      display.setDrawRange(0,stride*bars)
      previous=bars
    }
    meter.mat.emissiveIntensity=.69+.39*q
    coil.mat.emissive.setRGB(.035+.92*hot,.91-.56*hot,.78-.62*hot)
    coil.mat.emissiveIntensity=.14+.57*q+1.94*pulse
    port.mat.emissiveIntensity=.18+.72*q+4.73*pulse
  }
  update(0)
  return {
    root,holster,cell,update,
    grips:{rear:new Vector3(),front:new Vector3(.014,-.018,.047)},
    sight:new Vector3(0,.115,.053),muzzle:new Vector3(0,.078,.211),stock:new Vector3(0,.078,-.044),
  }
}
