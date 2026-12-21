import {palette} from './surface.js'
const {graphite,oxide,ivory,black,ink,teal,rim,brass,chalk,cold}=palette
const rectangle=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]
const sides=[-1,1]
// How far the optic stands above its rail, in millimetres.
export const riser=35

function screw({revolve,panel},s,z,y,d,r=3){
  const rimProfile=[[d-.5,0],[d-.5,r*1.1],[d+.30,r*1.1],[d+.62,r*.8],[d+.62,0]]
  const notch=Array.from({length:6},(_,i)=>[z+r*.42*Math.cos(i*Math.PI/3),y+r*.42*Math.sin(i*Math.PI/3)])
  const project=p=>s>0?p:p.map(([x,y])=>[-x,y]).reverse()
  revolve('metal',rim,project(rimProfile),10,z,y,'x')
  panel('lining',black,notch,s*(d+.54),s*(d+.81),0,0)
}

// The survey wing on the receiver carries the same eclipse/solar compass
// motif on both sides. The icon is cut entirely from small alloy inlays.
function badge({panel,revolve},s){
  const z=8,y=114
  const face=(part,tint,outline,d)=>panel(part,tint,outline,30*s,d*s,0,0)
  const disk=[[29.6,0],[29.6,12],[30.35,12],[30.6,11],[30.6,0]]
  revolve('frame',teal,s>0?disk:disk.map(([h,r])=>[-h,r]).reverse(),24,z,y,'x')
  const radial=(a,r)=>[z+Math.cos(a)*r,y+Math.sin(a)*r]
  const arc=(a,b,r,t)=>{
    const outer=[],inner=[]
    for(let i=0;i<=12;i++){
      const u=a+(b-a)*i/12
      outer.push(radial(u,r));inner.unshift(radial(u,t))
    }
    return outer.concat(inner)
  }
  face('shell',chalk,arc(.66,3.36,9.3,7.26),31)
  face('shell',chalk,arc(3.78,6.43,9.3,7.26),31)
  face('metal',brass,[[z-10.5,y-4],[z+9.5,y+6],[z+10.5,y+4],[z-9.5,y-6]],31.25)
  face('shell',chalk,[[z,y+6],[z+1.4,y+1.1],[z+5,y],[z+1.2,y-1.2],[z,y-6],[z-1.2,y-1.2],[z-5,y],[z-1.2,y+1.1]],31.55)
}

export function detailing(parts,battery=parts){
  fairing(parts)
  sights(parts)
 const {panel}=parts
 for(const s of sides){
  const skin=(part,tint,points,a,b,r=1.8,bevel=.45,n=1)=>panel(part,tint,points,s*a,s*b,r,bevel,'x',n)
  badge(parts,s)
  // Shoulder lock, latch seam, forward vents, and the field cell ejector.
  skin('lining',black,[[-185,87],[-184,126],[-165,120],[-145,110],[-163,106]],19,22,4,.8)
  skin('metal',rim,[[-183,117],[-178,126],[-160,117],[-163,112]],21.4,22.8)
  skin('frame',ink,[[-170,68],[-95,78],[-105,82],[-153,77]],10,12.6)
  skin('metal',oxide,[[-165,69],[-120,75],[-125,77],[-172,71]],11.9,13)
  skin('frame',ink,[[-111,114],[-101,108],[-49,101],[-32,113]],19,22.2)
  for(let i=0;i<4;i++){
    const z=-142+i*16
    skin('lining',black,[[z,139],[z+6,144],[z+11,144],[z+6,139]],24.2,25,.8,.24)
  }
  for(let i=0;i<8;i++){
    const z=37+i*11
    skin('metal',i===0?brass:graphite,[[z,119],[z+4,124],[z+10,124],[z+6,119]],31,31.75,1,.2)
  }
  skin('metal',rim,[[164,56],[170,74],[187,67],[186,55],[181,52]],28,32,2,.7)
  skin('lining',black,[[47,62],[61,79],[73,79],[67,62]],26,28)
  skin('metal',oxide,[[51,64],[60,75],[66,75],[59,64]],27.4,29)
  for(const [z,y,d,r] of [[-32,114,27,3.3],[26,136,30,3.6],[129,136,30,3.5],[-170,113,22.8,3.6],[175,60,32,3.5],[213,124,31,3],
    [15,70,27,2.5]])screw(parts,s,z,y,d,r)
  // Flexible grip, palm insert and staggered pressure ridges.
  skin('frame',graphite,[[-28,-45],[-33,-39],[-14,28],[12,26],[-5,-43]],16.8,18.9,3,.6)
  skin('lining',black,[[-26,-40],[-27,-36],[-12,23],[8,21],[-8,-38]],18,19.2,3,.4)
  for(let i=0;i<7;i++){
    const z=-23+i*2.35,y=-35+8*i
    skin('lining',teal,[[z,y],[z+16,y+2.7],[z+17,y+5],[z+1,y+2.8]],19,20,1,.3)
  }
  skin('metal',rim,[[-32,-43],[-37,-41],[-19,28],[-16,27]],16.8,18.7,1)
  skin('metal',oxide,[[-37,-54],[-7,-55],[-7,-58],[-39,-57]],18.8,19.5,1,.2)
  const cell=(part,tint,points,a,b,r=1.8,bevel=.45)=>battery.panel(part,tint,points,s*a,s*b,r,bevel,'x',1)
  cell('metal',graphite,[[147,26],[163,27],[157,6],[140,6]],25.4,26.3,1)
  for(let i=0;i<3;i++){
    const z=149-i*1.45,y=20-i*5
    cell('shell',ivory,rectangle(z,y,9,2),26,26.8,.7,.2)
  }
  for(let i=0;i<5;i++){
    const z=126+i*5
    cell('frame',black,[[z-12,-17],[z,23],[z+2.3,23],[z-9.7,-17]],23.8,24.65,.9,.25)
  }
  cell('frame',ink,[[95,-42],[99,-35],[145,-34],[146,-41],[136,-46]],25.8,27,2)
  cell('metal',rim,[[106,-39],[136,-38],[133,-41],[102,-42]],26.6,27.7,.9)
 }
}

function fairing(parts){
 const {panel,revolve}=parts
 for(const s of sides){
   const skin=(part,tint,points,a,b,r=1.8,bevel=.45,n=1)=>panel(part,tint,points,s*a,s*b,r,bevel,'x',n)
   skin('frame',teal,[[243,127],[258,136],[312,136],[320,130],[301,123],[255,120]],27.5,29.4,3,.75)
   for(let i=0;i<4;i++){
     const z=254+12*i
     skin('lining',black,[[z,126],[z+5,132],[z+13,132],[z+8,126]],29,30.2,1)
   }
   skin('frame',ink,[[231,70],[258,68],[290,73],[305,80],[316,80],[310,71],[289,65],[247,62]],27.5,29.2)
   skin('metal',oxide,[[238,69],[258,65],[286,69],[286,66],[255,62],[238,66]],29,29.7,1,.2)
   skin('lining',teal,[[244,48],[261,49],[318,50],[306,31],[269,29],[249,36]],22.4,24.5,3)
   for(let i=0;i<6;i++){
     const z=255+i*9
     skin('lining',black,[[z,36],[z+4,45],[z+9,45],[z+5,36]],24,25.2,1.5,.35)
   }
   skin('frame',teal,[[345,133],[351,138],[373,138],[397,128],[391,125],[371,132]],28.7,30.4,2.2,.5)
   skin('frame',teal,[[358,73],[382,79],[407,82],[410,86],[386,85],[356,79]],28.7,30.4)
   skin('metal',brass,[[399,122],[407,125],[421,125],[419,121],[404,120]],28.4,30)
   skin('metal',oxide,[[463,103],[475,108],[499,108],[488,96],[464,96]],24,31,3,.9)
   skin('lining',black,[[469,102],[477,105],[490,105],[486,101],[470,100]],30.5,31.8,1.5,.35)
   skin('shell',ivory,[[467,94],[477,94],[494,96],[485,88],[465,88]],16,26,1.5,.8)
   for(const [z,y,d,r] of [[250,130,29.6,2.8],[310,131,29.4,2.8],[323,75,28,3.5],[350,129,29,3],[372,86,29,3],[475,119,28,2.6]])
     screw(parts,s,z,y,d,r)
 }
 // Top bridge protects the fin stack, with gaps where the emitter breathes.
 panel('frame',teal,[[210,-15],[238,-21],[324,-20],[332,-16],[332,16],[324,20],[238,21],[210,15]],135,144,4,.75,'y')
 panel('metal',oxide,rectangle(245,-10,61,20),143.5,145.5,3,.55,'y')
 for(let i=0;i<6;i++)panel('frame',black,rectangle(252+i*9,-8,4,16),145,146.1,1.25,.3,'y',1)
 for(let i=0;i<6;i++){
   const a=i*Math.PI/3,dir=t=>[Math.cos(a+t),Math.sin(a+t)]
   const p=(r,t)=>[r*dir(t)[0],105+r*dir(t)[1]]
   panel('shell',ink,[p(17.3,-.09),p(20.4,-.07),p(20.4,.07),p(17.3,.09)],511.3,512,.55,.22,'z',1)
 }
 revolve('metal',brass,[[494,12],[502,12.6],[504,13.2],[506,12],[505,11.2],[494,11.2]],28)
 // End pad and tapered ribs are visible in the over-shoulder camera.
 panel('frame',graphite,[[-13,68],[-17,96],[-17,136],[-11,145],[11,145],[17,136],[17,96],[13,68]],-203,-190,4,1.6,'z')
 for(let i=0;i<7;i++){
   const y=75+i*9.5
   panel('lining',black,[[-12,y],[-4,y+1.6],[4,y+1.6],[12,y],[12,y+3.6],[4,y+5.4],[-4,y+5.4],[-12,y+3.6]],-205,-202,1.2,.6,'z',1)
 }
}

function sights(parts){
 const {panel}=parts
 for(const s of sides){
   const wing=(key,tint,shape,d,h,b=.5)=>panel(key,tint,shape.map(([z,y])=>[z,y+riser]),d*s,h*s,2,b,'x',1)
   wing('metal',rim,[[94,189],[104,195],[119,191],[122,169],[92,167]],20.4,22)
   wing('frame',black,[[99,189],[113,188],[120,171],[94,171]],21.6,23)
   wing('lining',teal,[[97,183],[111,184],[116,174],[99,174]],22.7,23.6)
   screw(parts,s,107,179+riser,23.6,4.9)
   wing('coil',cold,[[108,163],[119,163],[116,166],[107,166]],20.7,22)
   panel('metal',rim,[[12*s,169+riser],[14*s,189+riser],[19*s,189+riser],[20*s,166+riser]],80,85,1.5,.8,'z')
   panel('coil',cold,[[13*s,177+riser],[17*s,177+riser],[17*s,180+riser],[13*s,180+riser]],79.4,80.6,1,.35,'z',2)
   panel('metal',oxide,rectangle(-144,s*10-1.6,72,3.2),151,153.2,1,.55,'y',1)
 }
 panel('frame',graphite,[[-150,-6],[-123,-10],[-81,-10],[-65,-6],[-65,6],[-81,10],[-123,10],[-150,6]],151.5,154,3,.75,'y')
 for(let i=0;i<4;i++){
   const z=-128+i*13
   panel('lining',black,rectangle(z,-7,6,14),153,154.8,1.2,.4,'y',1)
 }
 panel('frame',ink,rectangle(-25,-13,85,26),150,154.8,2.5,.75,'y')
 for(let i=0;i<5;i++)panel('metal',graphite,rectangle(-13+13*i,-13,7,26),154,156.7,1.5,.6,'y',1)
}
