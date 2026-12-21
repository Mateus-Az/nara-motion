import {palette as p} from '../model/surface.js'
import {both,sidePlate,rect} from './shell.js'

function radial(g,s,kind,tint,z,y,profile,n=12){
  g.revolve(kind,tint,s<0?profile.map(([x,r])=>[-x,r]).reverse():profile,n,z,y,'x')
}

export function seat(g,s,z,y,d,r=2.26){
  radial(g,s,'metal',p.rim,z,y,[[d-.63,0],[d-.63,r],[d+.32,r],[d+.54,r*.79],[d+.54,0]],8)
  const key=Array.from({length:6},(_,i)=>[z+r*.457*Math.cos(i*Math.PI/3),y+r*.457*Math.sin(i*Math.PI/3)])
  sidePlate(g,s)('lining',p.black,key,d+.459,d+.631,0,0)
}

// The divided eclipse motif is machined into the ceramic. No texture atlas
// or screen-aligned icon is required when the piece turns with the hand.
export function crest(g,s,z,y,x,r){
  const side=sidePlate(g,s)
  radial(g,s,'metal',p.oxide,z,y,[[x-.36,0],[x-.37,r],[x+.26,r],[x+.53,r*.93],[x+.53,0]],24)
  const point=(radius,t)=>[z+r*radius*Math.cos(t),y+r*radius*Math.sin(t)]
  side('frame',p.teal,Array.from({length:24},(_,i)=>point(.863,i*Math.PI/12)),x+.36,x+.63,0,.083)
  for(const a of [.49,.49+Math.PI]){
    const arc=[]
    for(let j=0;j<=9;j++)arc.push(point(.704,a+j*.264))
    for(let j=9;j>=0;j--)arc.push(point(.542,a+j*.264))
    side('shell',p.chalk,arc,x+.613,x+.759,0,0)
  }
  side('metal',p.brass,[point(.93,.234),point(.93,.403),point(.93,3.376),point(.93,3.546)],x+.606,x+.862,0,0)
  side('shell',p.ivory,Array.from({length:8},(_,i)=>point(i%2?.115:.488,i*Math.PI/4)),x+.602,x+.946,0,0)
}

function flank(g,s){
  const q=sidePlate(g,s)
  crest(g,s,4,80,22.6,9.9)
  q('frame',p.ink,[[16,84],[35,95],[71,95],[78,91],[70,82],[41,81],[35,78],[17,78]],22,23.54,1.89,.51)
  q('metal',p.oxide,[[18,82],[38,91],[71,92],[68,89],[39,87],[26,80]],23,24.16,1.45,.36)
  q('lining',p.black,[[21,76],[35,80],[71,80],[65,75],[43,74],[33,69]],22.3,23.14,1.2,.29)
  for(let i=0;i<4;i++){
    const z=40+i*6.5
    q('metal',i===0?p.brass:p.rim,[[z,75],[z+2,79.3],[z+5,79.3],[z+3,75]],22.78,23.77,.62,.24)
  }
  q('frame',p.ink,[[-28,71],[-31,90],[-23,96],[-11,96],[-8,81],[-15,75]],22,23.62,1.96,.45)
  for(let i=0;i<3;i++){
    const z=-26+i*4.7
    q('metal',i===2?p.brass:p.graphite,[[z,81],[z-.91,91],[z+1.49,91],[z+2.64,80]],23,24.21,.89,.27)
  }
  q('frame',p.graphite,[[-15,54],[19,48],[40,57],[69,62],[65,52],[30,44],[-11,46]],21.8,23.4,2,.52)
  q('metal',p.rim,[[4,49],[31,50],[59,57],[61,53],[32,46],[3,45]],22.7,24.2,1.4,.36)
  q('metal',p.oxide,[[9,47],[32,48],[58,53],[34,46],[11,46]],23.9,24.69,.6,.2)
  // The vent returns into a rib of the projecting fairing.
  q('lining',p.black,[[84,53],[93,80],[99,85],[104,82],[93,55]],23.5,24.47,2,.34)
  q('coil',p.cold,[[88,55],[96,78],[100,81],[100,78],[93,56]],24.2,24.91,.86,.27)
  q('metal',p.rim,[[119,47],[151,52],[168,52],[161,48],[120,44]],22.6,23.95,1.5,.49)
  q('frame',p.teal,[[113,95],[141,98],[164,96],[163,93],[139,94],[114,92]],21.68,22.71,.96,.32)
  for(const [z,y,x,r] of [[-22,77,23.4,1.82],[24,88,23.42,1.71],[71,89,24,1.94],[83,59,24,1.85],[91,41,21,2.1],[121,46,23.65,1.64],
    [167,51,23,1.72],[183,80,25.6,1.93]])seat(g,s,z,y,x,r)
}

function leather(g,s){
  const q=sidePlate(g,s)
  q('metal',p.rim,[[-33,-43],[-22,14],[-19,24],[-16,24],[-27,-42]],18.21,19.13,1,.39)
  for(let j=0;j<8;j++){
    const y=-39+j*7.53,z=-26+j*1.71
    q('lining',p.teal,[[z,y],[z+7,y+2],[z+18.6,y+.29],[z+18,y+3.79],[z+7.9,y+5.26],[z+1.32,y+3.96]],18.78,20.28,1.1,.41)
  }
  q('metal',p.oxide,[[-27,-44],[4,-44],[5,-42],[-26,-41]],18,19.39,1,.38)
  q('lining',p.black,[[23,-12],[42,-12],[54,-8],[63,4],[67,5],[59,-9],[46,-19],[26,-19]],12.7,13.83,2,.43)
  for(let j=0;j<3;j++){
    const z=25+j*7
    q('lining',p.teal,[[z,-18],[z+1.6,-12],[z+5.2,-12],[z+3.6,-18]],13.61,14.51,1.1,.32)
  }
}

function sights(g){
  const {panel}=g
  for(const s of both){
    const q=sidePlate(g,s)
    q('metal',p.rim,[[23,104],[22,122],[32,120],[42,105]],15.1,16.3,1.6,.42)
    q('lining',p.black,[[24,105],[24,118],[32,117],[38,105]],15.91,16.93,1,.36)
    seat(g,s,29,111.5,16.96,3.66)
    panel('metal',p.rim,rect(s*12.62-1.91,107,3.82,11),9.7,11.92,1.1,.51,'z',1)
    panel('coil',p.cold,rect(s*12.39-1.23,113,2.46,3),9.16,10.03,.94,.33,'z',1)
    panel('metal',p.brass,rect(s*10.5-1,82,2,5.4),-43.85,-43,.54,.21,'z',1)
  }
  for(let j=0;j<3;j++){
    panel('metal',p.rim,rect(-7.1+j*4.96,66,4.1,1.3),-43.93,-43,.44,.19,'z',1)
  }
  panel('metal',p.rim,rect(-7.55,83,15.1,1.36),-43.9,-43.4,.46,.16,'z',1)
  panel('coil',p.cold,rect(-3.8,85.65,7.6,1.63),-43.93,-43.49,.52,.18,'z',1)
  panel('frame',p.teal,rect(53,-8,75,16),99,104.3,3,.83,'y')
  panel('metal',p.oxide,rect(56,-4.37,50,8.74),103.8,105.26,1.73,.5,'y',1)
  for(let j=0;j<4;j++)panel('lining',p.ink,rect(62+j*10,-5.3,4.15,10.6),104.65,106.07,1,.37,'y',1)
}

function aperture({revolve,panel}){
  // Cut an unlit gap between two narrow annular phosphor bands.
  revolve('coil',p.cold,[[204,11.45],[205,10.78],[206,10.72],[207,11.07],[207,11.83]],24,0,78)
  revolve('metal',p.brass,[[207,11.34],[208.5,10.13],[210,10.94],[210,12.97],[209,13.81]],24,0,78)
  for(let i=0;i<9;i++){
    const pt=(r,t)=>[r*Math.cos(t),78+r*Math.sin(t)]
    const a=i*2*Math.PI/9
    panel('frame',p.ink,[pt(12.77,a-.102),pt(17.91,a-.162),pt(17.91,a+.165),pt(12.77,a+.092)],210.62,211,.68,.19,'z',1)
  }
}

export function inlays(g){
  for(const s of both){flank(g,s);leather(g,s)}
  sights(g)
  aperture(g)
}
