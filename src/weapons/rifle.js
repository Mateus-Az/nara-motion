import * as T from 'three'
import {detailing,riser} from './model/finish.js'
import {craft,palette} from './model/surface.js'
import {mountCell} from './model/cell.js'

const sides=[-1,1]
const {graphite,oxide,ivory,black,ink,teal,rim,brass,cold}=palette
const rect=(a,b,c,d)=>[[a,b],[c,b],[c,d],[a,d]]
function body({panel},battery){
  // Two branches leave daylight between the shoulder yoke and the heel.
  panel('lining',black,[[-203.5,75],[-203.5,140],[-198,148],[-183,143],[-178,78],[-187,61],[-200,62]],-18,18,7,2)
  panel('frame',graphite,[[-191,66],[-190,147],[-143,153],[-62,150],[-30,133],[42,131],[20,83],[-105,103],[-158,99],[-179,67]],-21,21,8,3)
  panel('frame',ink,[[-181,68],[-168,82],[-157,76],[-61,87],[-31,97],[-12,80],[-70,72],[-152,60],[-176,59]],-11,11,6,2)
  panel('shell',ivory,[[-181,132],[-160,152],[-55,152],[-24,131],[-35,117],[-111,119],[-134,128]],-23,23,6,2.5)
  panel('frame',ink,[[-55,88],[-36,137],[34,147],[156,144],[193,130],[224,130],[266,106],[239,59],[187,57],[158,34],[101,34],[84,55],
    [14,51],[-17,67]],-27,27,8,3)
  panel('frame',graphite,[[-38,128],[-27,145],[23,154],[153,154],[191,139],[286,136],[288,121],[-25,118]],-21,21,5,1.5)
  panel('shell',ivory,[[-21,126],[8,146],[140,146],[180,124],[165,109],[82,107],[53,83],[10,82],[-22,103]],-30,30,7,3)
  panel('shell',teal,[[55,78],[87,103],[164,105],[182,90],[160,65],[79,60]],-29.5,29.5,6,2)
  panel('frame',graphite,[[164,49],[181,144],[222,142],[266,127],[249,71],[214,58],[200,44]],-31,31,7,2)
  // Suspended battery with a palm-sized latch and recessed base.
  battery.panel('lining',black,[[115,54],[183,54],[153,-44],[94,-43]],-21,21,8,2)
  battery.panel('frame',teal,[[118,36],[176,37],[154,-39],[96,-43]],-24,24,5,2)
  battery.panel('frame',graphite,[[95,-30],[158,-28],[154,-48],[133,-52],[88,-47]],-26,26,4,2)
  battery.panel('metal',oxide,[[103,-24],[157,-21],[156,-27],[102,-30]],-24.4,24.4,1.6,.6)
  // The lower grip is centred on the palm socket. Both knuckles stay outside.
  panel('frame',graphite,[[-49,96],[-13,110],[33,64],[26,32],[-1,-57],[-39,-58],[-22,31],[-41,49]],-15,15,8,2)
  panel('lining',ink,[[-26,40],[21,33],[9,-18],[0,-52],[-41,-51],[-32,-40],[-20,14]],-18,18,7,2)
  panel('frame',graphite,[[-42,-47],[3,-49],[-1,-62],[-45,-60]],-19,19,3,1.1)
  panel('metal',oxide,[[24,26],[34,50],[43,53],[39,34],[31,26]],-5,5,3,1)
  panel('frame',graphite,[[10,3],[67,3],[85,18],[93,49],[83,49],[76,22],[63,12],[11,12]],-9,9,3,1)
  panel('frame',ink,[[203,119],[362,117],[371,73],[331,28],[261,24],[239,41],[197,55]],-24,24,9,3)
  panel('lining',black,[[235,59],[335,60],[332,26],[302,16],[249,19],[233,33]],-22,22,7,2)
  panel('shell',ivory,[[220,130],[249,143],[321,143],[335,128],[311,109],[253,109],[224,104]],-28,28,7,2)
  panel('shell',ivory,[[212,78],[273,75],[305,85],[344,84],[322,57],[253,52],[215,62]],-28,28,5,2)
  for(const s of sides){
    function side(key,tint,outline,lo,hi,r,b){panel(key,tint,outline,s*lo,s*hi,r,b)}
    side('frame',graphite,[[-171,137],[-152,147],[-71,147],[-59,139],[-95,135]],21,24.4,3,1)
    side('metal',oxide,[[-135,128],[-59,125],[-51,129],[-128,133]],22,24.6,1,.5)
    battery.panel('frame',ink,[[116,27],[135,25],[119,-20],[103,-20]],s*23,s*25.4,3,.65)
    battery.panel('metal',rim,[[150,26],[162,26],[148,-17],[137,-17]],s*23,s*25.7,3,1)
    side('metal',oxide,[[170,70],[186,133],[192,136],[177,69]],30,32,1.8,.6)
    side('frame',ink,[[190,61],[200,127],[220,124],[210,69]],30,33,4,1)
    side('coil',cold,[[194,73],[201,116],[205,116],[198,74]],32,33.7,1,.42)
    side('frame',ink,[[16,105],[37,129],[143,128],[154,120],[145,115],[66,115],[50,98],[25,98]],29,31.2,4,.95)
    side('metal',oxide,[[48,93],[73,112],[113,112],[110,109],[75,108],[53,90]],29.3,31.1,1.5,.5)
    side('frame',black,[[80,77],[94,96],[150,97],[159,87],[148,75]],28.8,31,4,.8)
  }
  // Two aligned banks. A single draw range exposes the active pairs.
  for(let i=0;i<6;i++)for(const s of sides){
    const z=94+i*9
    panel('meter',cold,[[z,81],[z+4,92],[z+9.5,92],[z+5.5,81]],s*30.9,s*31.8,1,.25)
  }
}
function emitter({revolve,panel}){
  // Suspended resonator with a visible core between the two leaf fairings.
  revolve('frame',graphite,[[211,0],[211,20],[221,26],[365,26],[386,20],[477,20],[487,16],[487,0]])
  revolve('coil',cold,[[235,25],[238,26.6],[344,26.6],[347,25]],28)
  for(let i=0;i<8;i++){
    const z=238+i*13
    revolve('metal',i%3===0?brass:oxide,[[z,25],[z+1,29],[z+2,30],[z+7,30],[z+9,28],[z+9,25]],20)
  }
  revolve('frame',graphite,[[336,21],[339,31],[346,37],[371,37],[380,30],[382,19]],24)
  revolve('metal',rim,[[362,35],[364,38],[368,38],[370,36]],24)
  revolve('metal',oxide,[[379,19],[379,25],[383,27],[397,27],[402,24],[403,19]],20)
  revolve('frame',ink,[[401,18],[403,24],[410,27],[434,27],[441,20],[442,18]],20)
  for(const z of [414,423,432])revolve('metal',graphite,[[z,25],[z+1,28],[z+4,28],[z+5,25]],20)
  revolve('coil',cold,[[440,18],[445,23],[457,23],[459,18]],24)
  revolve('frame',graphite,[[454,17],[456,26],[471,30],[494,30],[508,23],[508,17],[499,13],[486,13],[486,17]],24)
  revolve('metal',oxide,[[472,29],[474,31],[486,31],[489,29]],24)
  revolve('metal',rim,[[505,20],[506,24],[509,24],[511.55,21],[511.55,16],[509,15],[506,16]],24)
  revolve('lining',black,[[509,15],[509,13],[485,13],[485,0]],24)
  revolve('port',cold,[[491,0],[491,8],[493,10],[494,10],[495,8],[495,0]],24)
  for(const s of sides){
    panel('shell',ivory,[[338,124],[343,142],[378,141],[406,129],[432,129],[425,115],[367,113]],s*15,s*29,5,2)
    panel('shell',ivory,[[340,84],[358,98],[402,96],[436,82],[427,75],[382,72],[363,65],[342,68]],s*12,s*29,5,2)
    panel('frame',teal,[[458,118],[470,129],[493,125],[501,118],[491,109],[465,108]],s*12,s*28,4,1.4)
  }
}
function optic({panel}){
  panel('metal',graphite,rect(52,151,155,160),-18,18,2,.9)
  // A riser: with a cheek on the stock, the eye is this far above its comb.
  panel('frame',graphite,[[76,157],[84,192],[126,192],[138,157]],-13,13,3,1)
  panel('lining',black,[[92,165],[96,183],[115,183],[121,165]],-14.2,14.2,2,.5)
  const up=shape=>shape.map(([z,y])=>[z,y+riser])
  panel('frame',ink,up([[68,155],[79,166],[131,166],[137,156]]),-22,22,3,1)
  // The centre is clear to the muzzle. A physical sight post and two side
  // references remain legible in silhouette when the instrument is unpowered.
  for(const s of sides){
    panel('frame',graphite,up([[78,159],[84,191],[95,199],[122,195],[130,159]]),s*14,s*21,4,1.8)
    panel('metal',oxide,up([[81,164],[88,192],[92,193],[88,165]]),s*20,s*22,1.1,.6)
    panel('coil',cold,up(rect(79,172,86,175)),s*12.7,s*18,1,.5)
  }
  panel('frame',graphite,up([[83,190],[90,200],[120,197],[126,189]]),-19,19,3,1)
  panel('metal',ink,up([[127,161],[134,176],[138,176],[140,157],[131,156]]),-1.4,1.4,1,.4)
  panel('coil',cold,up(rect(133,175,139,177.75)),-1.5,1.5,1,.4)
}
export function createCarbine(){
  const parts=craft(),battery=craft()
  body(parts,battery);emitter(parts);optic(parts);detailing(parts,battery)
  const root=parts.finish()
  const cell=mountCell(root,battery,[0,-.039,.123],[0,-.039,.123],.135,-.035)
  const {coil,port,meter}=parts.bins
  const bars=root.children.find(o=>o.material===meter.mat).geometry
  const count=bars.index.count/6
  let last=-1
  const update=(dt,charge=1,heat=0,flash=0)=>{
    const q=T.MathUtils.clamp(charge,0,1)
    const hot=T.MathUtils.clamp(heat,0,1)
    const pulse=T.MathUtils.clamp(flash,0,1)
    const level=Math.ceil(q*6)
    if(last!==level){
      last=level
      bars.setDrawRange(0,count*level)
    }
    meter.mat.emissiveIntensity=.64+.32*q
    coil.mat.emissiveIntensity=.11+q*.66+pulse*2.6
    port.mat.emissiveIntensity=.14+q*.6+pulse*5
    coil.mat.emissive.setRGB(.025+.95*hot,.91-.57*hot,.75-.67*hot)
  }
  update(0)
  return {root,cell,grips:{rear:new T.Vector3(),front:new T.Vector3(0,.040,.285)},
    stock:new T.Vector3(0,.108,-.205),muzzle:new T.Vector3(0,.105,.512),
    sight:new T.Vector3(0,.178+riser/1000,.101),update}
}
