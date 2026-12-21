import {palette as p} from '../model/surface.js'
import {sidePlate,rect} from './shell.js'
import {crest,seat} from './inlays.js'

// This drawing shares the pistol's local coordinates in the seated pose.
// +X faces the thigh, -X faces out, and the grip remains clear for the hand.
export function cradle(g){
  const {panel}=g
  const inside=sidePlate(g,1),outside=sidePlate(g,-1)
  inside('frame',p.ink,[[11,14],[17,8],[151,9],[199,29],[223,58],[219,97],[192,116],[47,120],[8,95]],30,34.6,9,1.91,2)
  inside('lining',p.black,[[18,16],[43,-7],[115,-7],[162,17],[171,77],[158,97],[57,110],[14,79]],33.4,40.7,12,2.73,2)
  inside('lining',p.teal,[[35,27],[51,21],[108,21],[150,28],[150,47],[136,70],[56,65],[28,39]],39.2,52.5,9,4.1,2)
  // An open-sided saddle with a forward stop. The ceramic wing leaves a
  // window at the rear of the coil assembly and clearance above the pad.
  outside('frame',p.graphite,[[63,30],[107,28],[153,36],[205,45],[221,59],[221,92],[199,104],[163,104],[131,90],[87,88],[68,71]],30,36.9,7,
    2.6,2)
  outside('shell',p.teal,[[69,34],[103,33],[150,40],[187,53],[163,70],[97,70],[78,63]],36,40.34,6,1.54,2)
  outside('shell',p.ivory,[[124,77],[143,68],[175,63],[201,47],[217,63],[217,87],[194,100],[163,98]],36,41,6,1.6,2)
  outside('frame',p.ink,[[135,78],[168,70],[205,54],[213,66],[173,86],[159,90]],40.6,42.45,3,.78)
  outside('metal',p.oxide,[[146,80],[187,69],[198,68],[166,82],[161,83]],42.1,43,1.1,.33)
  // Front cap and heel bridge close around the empty projection volume.
  panel('frame',p.graphite,[[213.8,54],[216,49],[221,48],[226,56],[226,90],[220,97],[214,94]],-34,36,3.4,1.37)
  panel('lining',p.black,[[211.9,61],[216,59],[216,93],[212,94]],-27,27,1.1,.46)
  panel('frame',p.ink,[[83,19],[94,13],[137,13],[153,18],[153,25],[83,25]],-34,36,2.9,1.2)
  outside('frame',p.graphite,[[81,32],[88,18],[126,17],[148,20],[157,42],[112,46]],30,37.4,3,.79)
  outside('metal',p.oxide,[[91,30],[94,24],[119,24],[129,29],[124,33],[96,33]],36.9,38.4,1.7,.48)
  panel('metal',p.oxide,rect(-16,60,32,5),225.1,226.9,.95,.37,'z')
  edge(g,outside)
}

function edge(g,skin){
  const {panel}=g
  // A pressure-fit retaining shoe, a split copper clasp and two witness
  // marks. The camera sees these along the side of the thigh in travel.
  crest(g,-1,96,51,40.34,11.3)
  skin('frame',p.ink,[[108,43],[130,42],[164,52],[152,65],[116,66]],40,41.16,3,.31)
  skin('metal',p.rim,[[113,45],[128,45],[155,53],[149,57],[119,56]],40.78,42.19,2,.38)
  skin('metal',p.brass,[[118,56],[148,57],[145,61],[123,61]],40.95,41.89,1.3,.32)
  for(let j=0;j<4;j++){
    const z=119+j*6.9
    skin('lining',p.black,[[z,47+j*1.29],[z+3.46,48+j*1.28],[z+5.17,55],[z+2,54.4]],41.79,42.76,.79,.24)
  }
  skin('lining',p.black,[[164,91],[201,67],[210,72],[211,85],[193,95],[168,96]],40.53,41.93,3,.57)
  skin('frame',p.graphite,[[174,90],[200,72],[206,75],[206,83],[189,92]],41.31,42.49,2,.53)
  skin('metal',p.oxide,[[182,90],[202,77],[202,81],[188,90]],42.1,43.15,1,.33)
  skin('frame',p.graphite,[[70,66],[89,73],[121,73],[129,86],[94,85],[74,79]],36.31,39.26,2,.83)
  skin('metal',p.rim,[[76,74],[85,75],[104,81],[91,81]],39,39.72,1.24,.25)
  for(const [z,y,d] of [[113,78,39],[72,42,40],[99,25,38.1],[149,28,37.36],[191,86,42.5],[209,65,42]])seat(g,-1,z,y,d,2.57)
  // Underside inserts follow the back of the leg. The bridge starts at
  // local Z=83 so it cannot obstruct the lower half of the hand guard.
  panel('metal',p.graphite,rect(93,-29,47,60),10.5,15.2,3.6,1.1,'y')
  panel('lining',p.black,rect(98,-24,36,48),9.1,11.9,2,.88,'y')
  for(let j=0;j<3;j++){
    const z=101+10*j
    panel('metal',j===0?p.oxide:p.rim,[[z,-14],[z+1.72,-19],[z+6.2,-19],[z+4.19,-14],[z+4.19,14],[z+6.2,19],[z+1.72,19],[z,14]],8.3,9.61,1,
      .42,'y',1)
  }
  // Paired ribs stiffen the flexible section where it meets the thigh.
  for(let i=0;i<4;i++){
    const z=55+i*13.5
    panel('lining',p.ink,[[z,-6],[z+5,-6],[z+9,12],[z+5,20],[z,18]],37.4,41.72,1.44,.58,'x',1)
  }
}
