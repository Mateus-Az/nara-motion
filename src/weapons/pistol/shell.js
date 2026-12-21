import {palette as p} from '../model/surface.js'

export const both=[-1,1]
export const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]
export function sidePlate(g,s){
  return (mat,c,path,a,b,r=1.9,f=.52,steps=1)=>g.panel(mat,c,path,s*a,s*b,r,f,'x',steps)
}

// All dimensions are in the same millimetre authoring frame as the suit.
// +Z is the projection direction, X runs from the dominant to the support hand.
export function shell(g){
  const {panel}=g
  panel('frame',p.graphite,[[-40,55],[-39,85],[-31,99],[95,99],[116,90],[143,86],[148,52],[90,45],[65,28],[17,30],[-9,45]],-19,19,6,2.1)
  panel('lining',p.ink,[[-40,53],[-27,43],[6,38],[34,31],[72,31],[93,43],[113,49],[111,53],[42,47],[11,54],[-29,64]],-20,20,4,1.2)
  panel('shell',p.ivory,[[-37,71],[-31,93],[-15,101],[71,101],[97,90],[85,72],[38,65],[17,55],[2,55]],-22.6,22.6,5.2,2.24)
  panel('frame',p.teal,[[-35,72],[-11,58],[3,56],[26,57],[46,66],[91,72],[108,61],[89,49],[44,43],[17,41],[-28,48]],-22.2,22.2,4.2,1.5)
  panel('frame',p.ink,[[-43,61],[-43,90],[-41,96],[-27,97],[-20,81],[-19,68],[-33,56]],-17.8,17.8,4,1.4)
  // Split crescent guard and palm pad. The lower arc receives the outer
  // fingers of the support hand; the wrist socket stays behind this arc.
  panel('frame',p.graphite,[[-27,56],[5,53],[24,34],[19,1],[8,-49],[-37,-49],[-33,-34],[-19,25],[-37,40]],-15.7,15.7,6,1.9)
  panel('lining',p.black,[[-30,30],[12,36],[20,22],[12,-21],[4,-49],[-40,-49],[-31,-20],[-21,14]],-18,18,5,1.7)
  panel('frame',p.teal,[[-40,-51],[-33,-45],[7,-45],[10,-51]],-18.7,18.7,2.8,.86)
  panel('frame',p.teal,[[8,-9],[23,-13],[47,-13],[58,-8],[68,11],[73,34],[62,36],[58,13],[52,3],[42,-1],[9,0]],-9.7,9.7,3,.97)
  panel('lining',p.ink,[[17,-8],[48,-9],[56,-4],[64,9],[68,22],[77,22],[72,3],[58,-18],[48,-22],[21,-23],[14,-18]],-13.1,13.1,4,.88)
  panel('metal',p.oxide,[[25,30],[31,26],[36,12],[40,9],[38,5],[30,9],[24,18],[21,30]],-4.7,4.7,2,.79)
  // Tapered ceramic forks leave the resonator and its cooling gap visible.
  for(const s of both){
    const part=sidePlate(g,s)
    part('frame',p.graphite,[[84,39],[95,51],[148,55],[159,62],[193,56],[197,49],[174,43],[122,36],[101,30]],8,21,4.3,1.3,2)
    part('shell',p.ivory,[[93,47],[112,51],[167,56],[178,52],[164,45],[111,39]],17,23,3,1,2)
    part('shell',p.ivory,[[63,100],[84,104],[148,101],[170,98],[180,91],[168,87],[139,91],[97,89],[83,92]],8,22,4.2,1.7,2)
    part('frame',p.graphite,[[73,46],[82,70],[92,91],[111,94],[121,88],[109,64],[94,44]],16,24,3.8,1.5,2)
    part('metal',p.oxide,[[89,45],[98,65],[111,93],[115,91],[105,63],[95,46]],22.9,24.7,1.12,.43)
    part('lining',p.teal,[[-31,-46],[-15,24],[4,31],[14,20],[9,-9],[-1,-47]],17.5,19,4,1.1,2)
    part('lining',p.black,[[-28,-42],[-16,16],[1,25],[10,17],[0,-42]],18.6,19.6,3,.42,2)
  }
}

export function oscillator({revolve,panel}){
  const ring=(kind,color,points,n=24)=>revolve(kind,color,points,n,0,78)
  ring('frame',p.ink,[[89,0],[89,17],[105,19],[130,17],[138,15],[184,16],[189,19],[196,16],[196,0]])
  ring('metal',p.rim,[[105,17],[106,21],[114,22],[117,18],[117,14]])
  ring('coil',p.cold,[[115,15],[120,18.2],[164,18.2],[170,14]])
  for(let i=0;i<4;i++){
    const z=120+i*10.45
    ring('metal',i===1?p.brass:p.graphite,[[z,16],[z+.8,19],[z+2,20],[z+6,20],[z+7,19],[z+7.8,16]],20)
  }
  ring('frame',p.teal,[[163,16],[165,21],[169,24],[182,24],[188,20],[189,16]],18)
  ring('metal',p.oxide,[[168,21],[170,25],[177,25],[180,21]],18)
  ring('coil',p.cold,[[184,18],[186,21],[190,21],[192,16]])
  ring('frame',p.graphite,[[189,17],[191,23],[195,24.8],[202,24.8],[207,21],[207,14],[201,12],[189,12]],18)
  ring('metal',p.rim,[[201,17],[202,23],[205,24],[210,21.2],[210.78,19],[210.78,12],[208,11.3],[204,12]],24)
  ring('lining',p.black,[[209,11.7],[209,10.7],[199,9],[196,9],[196,0]])
  ring('port',p.cold,[[196,0],[196,9],[199,9],[201.5,7.3],[201.5,0]])
  for(const s of both){
    panel('shell',p.teal,[[167,67],[175,79],[189,87],[198,84],[196,74],[177,64]],s*16,s*25.6,3.5,1.2)
    panel('metal',p.brass,[[174,68],[182,76],[197,81],[192,75]],s*25,s*26.2,1.4,.56)
  }
}

export function optics({panel}){
  panel('frame',p.graphite,[[2,94],[14,100],[59,100],[62,104],[8,104]],-13.2,13.2,2,.87)
  // Sight axis through the open aperture, above the exposed suspension ring.
  for(const s of both){
    panel('frame',p.ink,[[9,102],[10,121],[16,126],[38,121],[48,102]],s*9.9,s*15.4,2.5,1)
    panel('metal',p.oxide,[[12,105],[13,121],[17,123],[21,106]],s*15,s*16.45,1,.4)
    panel('coil',p.cold,rect(s*11.5-1.43,113.5,2.86,2.81),9.6,14.2,.72,.37,'z')
  }
  panel('frame',p.graphite,[[10,121],[13,126],[24,127],[35,124],[34,121]],-13.97,13.97,1.5,.63)
  panel('metal',p.graphite,[[143,98],[144,111],[149,113],[152,98]],-2.86,2.86,1.6,.63)
  panel('coil',p.cold,[[143,110],[143,113.6],[147,113.6],[150,111]],-1.54,1.54,.6,.31)
  // Rear readout faces the camera, so charge is still legible over the wrist.
  panel('lining',p.black,rect(-14.5,63,29,28),-43.7,-40.9,2.8,.7,'z')
  for(let i=0;i<6;i++){
    const x=-11.8+i*4.04
    panel('meter',p.cold,rect(x,71,2.96,8.4),-44,-43.61,.57,.21,'z',1)
  }
}
