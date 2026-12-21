import {palette as p} from '../model/surface.js'
import {both,rect,sidePlate} from './shell.js'

// The compact pulse cartridge remains a single rigid piece. Its two rear
// indicators share the resonator finish even when the cell leaves the grip.
export function cartridge(g){
  const {panel}=g
  panel('frame',p.ink,[[-31,-58],[-16,7],[-12,13],[6,13],[10,7],[1,-58]],-12,12,4.3,1.8)
  panel('metal',p.rim,[[-16,6],[-13,14],[5,14],[10,6]],-12.4,12.4,2.5,.91)
  panel('lining',p.black,[[-38,-53],[-35,-50],[7,-50],[10,-55],[7,-64],[-39,-63]],-18.2,18.2,3,1.3)
  panel('frame',p.teal,[[-42,-56],[-38,-53],[10,-53],[10,-63],[3,-72],[-36,-72],[-43,-66]],-20.1,20.1,4,1.71)
  panel('metal',p.oxide,[[-39,-65],[9,-65],[6,-70],[-35,-71]],-20.7,20.7,2.3,.71)
  panel('lining',p.ink,[[-39,-70],[4,-70],[3,-74],[-34,-76]],-18.7,18.7,2,.98)
  for(const s of both){
    const plate=sidePlate(g,s)
    plate('frame',p.graphite,[[-25,-45],[-14,5],[5,5],[-3,-45]],11.5,13.3,2.5,.65)
    plate('metal',p.oxide,[[-22,-36],[-13,3],[-9,3],[-17,-36]],13,14.2,1,.24)
    for(let j=0;j<4;j++){
      const z=-10+1.54*j,y=-31+j*8
      plate('coil',p.cold,rect(z,y,5,2.1),13,13.7,.63,.19)
    }
    plate('metal',p.rim,[[-36,-60],[-30,-56],[4,-56],[-1,-61],[-32,-64]],19,20.5,1.6,.44)
    plate('frame',p.ink,[[-30,-61],[-27,-58],[-2,-58],[-8,-62]],20.3,21.1,1.1,.26)
  }
  panel('lining',p.black,rect(-12,-67,24,9),-43.36,-40.93,1,.32,'z')
  for(const x of [-6.9,0,6.9]){
    panel('coil',p.cold,rect(x-1.7,-64.3,3.4,3.4),-43.81,-43,.7,.22,'z',1)
  }
}
