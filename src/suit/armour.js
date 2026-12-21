// Moulded safety equipment. Every inset is a real surface, with
// a soft gasket extending below the parent plate and a thin bevel above it.
import {sin,cos,PI,tau,sm,lerp,bell,abs,clamp,ivory,pearl,blue,petrol,rust,gold,cloth,
  mesh,lining,coal,steel,silver,light,alert,tint,mix,paint} from './form.js'
const bronze=paint(0x7a452d,.43,.6)
const nickel=paint(0x788a8b,.32,.78)
const chalk=paint(0xeee6d3,.36,.16)
const shade=(tone,m=.60)=>(u,v)=>tint(tone,lerp(m,1,sm(0,.063,Math.min(u,v,1-u,1-v))))
const cut=(u,amt)=>amt*sm(.34,.5,abs(.5-u))
const bulge=(u,a)=>a*4*u*(1-u)
const sides=[1,-1]

// Snap fastener or a recessed lens fitted in the tangent plane of a panel.
function snap({patch},map,bind,a,h,base,R,size=5,colour=steel,centre=lining){
  const ring=(ra,rb,da,db,mat,n)=>patch(n,1,(u,v)=>{
    const b=u*tau,r=lerp(ra,rb,v)
    return map(a+sin(b)*r/R,h+cos(b)*r,base+lerp(da,db,v))
  },mat,bind,{loop:true})
  const n=size>8?18:8
  ring(size,size*.74,-1,2,colour,n)
  ring(size*.74,size*.48,2,2,colour,n)
  ring(size*.48,.035,2,1.3,centre,n)
}

export function breastplate(kit,map,bind){
  const {pad,rib,cord}=kit
  for(const s of sides){
    // A separate floating plate on each side. Cut away at the armpit.
    const top=(u,a)=>1411+41*sm(.24,.94,u)-cut(u,12)
    const edge=u=>1221+66*u+cut(u,22)
    const taper=v=>s*(.96+.086*cos(PI*v)-.19*sm(.65,1,v))
    const material=shade(ivory)
    pad(map,top,edge,s*.025,taper,17,shade(coal),bind,{side:16,n:14})
    pad(map,u=>top(u)-5,u=>edge(u)+7,s*.042,v=>taper(v)-s*.037,9,material,
      bind,{side:15,n:14,base:14})
    // Angled gaiter and separate inset band track the zip and the ribs.
    pad(map,u=>1291+57*u-cut(u,9),u=>1235+65*u+cut(u,15),
      s*.067,v=>s*(.874-.182*v),4,shade(pearl),bind,{side:12,n:6,base:21})
    pad(map,u=>1288+49*u-cut(u,11),u=>1271+49*u+cut(u,8),s*.106,s*.74,
      3,shade(petrol),bind,{side:9,n:2,base:24})
    pad(map,u=>1262+54*u,u=>1257+54*u,s*.12,s*.591,2,rust,bind,
      {side:8,n:1,base:25})
    // Reinforced harness continues over the clavicle to the pack.
    pad(map,u=>1463-8*u,u=>1317+29*u+cut(u,17),v=>s*(.48+.055*v),
      v=>s*(1.02-.15*v),23,shade(mesh),bind,{side:7,n:12,base:4})
    const strap=v=>s*(.55+.075*v)
    pad(map,u=>1456-7*u,u=>1328+28*u+cut(u,12),strap,
      v=>s*(.929-.088*v),6,shade(petrol),bind,{side:6,n:11,base:25})
    pad(map,1442,u=>1378+24*u+cut(u,10),s*.59,s*.88,5,shade(rust),
      bind,{base:29,side:6,n:5})
    for(let j=0;j<3;j++)
      pad(map,u=>1418-8*j+4*u,u=>1414-8*j+4*u,s*.66,s*.819,3,steel,bind,
        {side:4,n:1,base:34})
    snap(kit,map,bind,s*.64,1366,31,149,5.8)
    snap(kit,map,bind,s*.113,1381,23,161,4.1,nickel)
    // A short return behind the arm under each shoulder.
    pad(map,u=>1458-21*u,u=>1348-45*u+cut(u,15),s*2.29,s*2.91,14,shade(coal),bind,{n:9})
    pad(map,u=>1449-16*u,u=>1398-66*u+cut(u,12),s*2.33,s*2.74,6,
      ivory,bind,{n:9,base:12})
    cord(t=>map(s*(2.34+.39*t),1366-156*t,14),5.1,mesh,bind,16,7)
    cord(t=>map(s*(2.34+.39*t),1366-156*t,19),2,bronze,bind,16,5)
    // A shallow bridge across each oblique panel. Clearance at the hip.
    pad(map,u=>1248+39*u,u=>1197+23*u+cut(u,7),s*.071,s*.78,13,shade(coal),bind,{n:4,side:11})
    pad(map,u=>1231+40*u,u=>1212+32*u+cut(u,6),s*.095,s*.706,4,steel,
      bind,{n:3,side:9,base:11})
  }
  // Centre latch, redundant latch tabs, a warm warning lamp and status ticks.
  pad(map,u=>1427-cut(u,11),u=>1349+cut(u,13),-.225,.225,29,shade(coal),bind,{side:9,n:8})
  pad(map,1414,u=>1360+cut(u,11),-.179,.179,7,shade(blue),bind,{base:27,side:8,n:5})
  pad(map,1400,1387,-.105,.105,3,light,bind,{base:33,side:6,n:2})
  pad(map,1337,1312,-.444,-.123,5,lining,bind,{base:22,side:8,n:2})
  for(let i=0;i<4;i++)
    pad(map,1332,1319,-.41+i*.067,-.373+i*.067,3,i===0?alert:i===1?light:steel,
      bind,{base:26,side:2,n:1})
  for(let j=0;j<3;j++){
    const h=1340-14*j
    pad(map,u=>h+7*u,u=>h-8+7*u,.162,.41-.045*j,2.7,petrol,bind,{base:23,n:2,side:6})
  }
  // A wide utility belt fixes the harness to the pelvis.
  const h=a=>1028+8*cos(2*a+.4)+10*sm(0,.8,-cos(a))
  rib(map,h,78,14,mesh,bind,0,48)
  rib(map,h,61,16,cloth,bind,0,48)
  for(const d of [-26,26])
    rib(map,a=>h(a)+d,7,3,d>0?steel:lining,bind,15,48)
  for(const s of sides){
    for(let i=0;i<5;i++){
      const a=i*.48+.36
      pad(map,(u,a)=>h(a)+30-cut(u,5),(u,a)=>h(a)-29+cut(u,6),
        s*a,s*(a+.433),6,shade(i===1?bronze:coal),bind,{base:15,n:4,side:6})
      if(i===1||i===3){
        pad(map,(u,a)=>h(a)+34,(u,a)=>h(a)-33,
          s*(a+.13),s*(a+.29),9,shade(i===1?rust:steel),bind,{base:21,n:4,side:4})
        snap(kit,map,bind,s*(a+.211),h(s*(a+.211))+13,30,161,5)
      }
    }
    // Posterior utility folds hug the belt instead of hanging into the leg.
    for(let j=0;j<2;j++){
      const a=2.24+.372*j
      const z=h(s*a)+12*j
      pad(map,u=>z+42-cut(u,7),u=>z-67+cut(u,11),s*a,s*(a+.355),28,
        shade(mesh),bind,{n:8,side:5,base:4})
      pad(map,z+38,u=>z-53+cut(u,8),s*(a+.025),s*(a+.33),9,
        shade(j?petrol:cloth),bind,{n:6,side:5,base:30})
      pad(map,z+43,u=>z+1-bulge(u,13),s*(a+.014),s*(a+.341),6,
        shade(j?steel:petrol),bind,{n:4,side:6,base:38})
      snap(kit,map,bind,s*(a+.18),z+3,44,161,6,nickel)
      pad(map,z-22,z-30,s*(a+.062),s*(a+.291),3,j?pearl:rust,bind,{n:1,side:4,base:39})
    }
    // A small hip guard sits on the waist rather than the swinging thigh.
    pad(map,u=>998+21*u,u=>920-31*u+cut(u,21),
      v=>s*(.51+.30*v),v=>s*(1.41+.47*v),7,shade(mesh),'Hips',{n:8})
    pad(map,u=>992+16*u,u=>943-35*u+cut(u,15),
      v=>s*(.588+.29*v),v=>s*(1.31+.46*v),8,shade(petrol),'Hips',{base:5,n:8})
  }
  for(const a of [0,PI]){
    const z=h(a)
    pad(map,u=>z+36-cut(u,12),u=>z-36+cut(u,10),a-.33,a+.33,15,shade(nickel),bind,{base:16,side:10,n:6})
    pad(map,u=>z+29-cut(u,12),u=>z-29+cut(u,8),a-.28,a+.28,6,shade(coal),bind,{base:30,side:9,n:5})
    pad(map,z+18,z-18,a-.19,a+.19,4,shade(bronze),bind,{base:36,side:6,n:4})
    pad(map,z+5,z-5,a-.114,a+.114,3,a===0?light:rust,bind,{base:40,side:5,n:1})
  }
}

export function vambrace(kit,s,{sleeve:map,bind,arm,fore}){
  const {pad,rib,cord}=kit
  const shoulder=(u)=>51-cut(u,42)+6*sin(u*PI)
  const bottom=(u)=>-118+cut(u,33)-9*sin(u*PI)
  const start=v=>s*(-.13+.37*v)
  const last=v=>s*(PI+.13-.39*v)
  // The support under the two movable ceramic scales wraps over the shoulder.
  pad(map,shoulder,bottom,start,last,10,shade(coal),bind,{n:13,side:20})
  pad(map,u=>shoulder(u)+1,u=>-62-bulge(u,20)+cut(u,35),v=>start(v)+.06*s,
    v=>last(v)-.06*s,9,shade(ivory),bind,{base:8,n:12,side:20})
  pad(map,u=>-66-bulge(u,22)+cut(u,30),u=>bottom(u)+3,
    v=>s*(.22+.15*v),v=>s*(PI-.24-.16*v),7,shade(pearl),bind,{base:9,n:5,side:17})
  // Field marking on port shoulder. The other side carries an EVA beacon.
  const base=s>0?rust:petrol
  pad(map,u=>46-cut(u,19),u=>-62+cut(u,12),s*.856,s*2.29,
    4,shade(base),bind,{base:17,n:10,side:12})
  pad(map,u=>32-cut(u,19),u=>-50+cut(u,12),s*1.01,s*2.14,
    5,shade(coal),bind,{base:20,n:9,side:10})
  if(s>0){
    snap(kit,map,bind,s*PI/2,-17,25.5,90,24,silver,petrol)
    snap(kit,map,bind,s*PI/2,-17,27,90,11.5,coal,light)
  }else{
    for(let j=0;j<4;j++)
      pad(map,u=>11+4*u-j*12,u=>4+4*u-j*12,s*1.26,s*1.92,3,j===0?light:j===1?steel:mesh,
        bind,{base:25,side:5,n:1})
  }
  for(const a of [.46,2.61]){
    snap(kit,map,bind,s*a,-27,17,82,5.6)
    cord(u=>map(s*(a-.082+.133*u),-61-26*u,18),1.8,nickel,bind,6)
  }
  // Cloth stretches between the shell, triceps panel and elbow joint.
  rib(map,a=>-132+7*cos(a),19,5,lining,bind,1)
  rib(map,a=>-133+8*cos(a),10,7,s>0?rust:pearl,bind,1)
  pad(map,u=>-156-cut(u,9),u=>-231+cut(u,13),s*.917,s*2.27,6,shade(mesh),arm,{base:3,n:7})
  pad(map,u=>-161-cut(u,5),u=>-205+cut(u,7),s*1.021,s*2.177,4,shade(petrol),arm,{base:8,n:5})
  for(const h of [-175,-185,-195])
    pad(map,u=>h+6*u,u=>h+6*u-5,1.261*s,1.90*s,1.8,h===-175?gold:pearl,arm,{base:12,n:1,side:5})
  // Floating outer elbow cup has no geometry across the elbow ditch.
  pad(map,u=>-275-cut(u,17),u=>-342+cut(u,22),s*1.61,s*3.911,11,shade(steel),
    bind,{n:6,base:2,side:14})
  pad(map,u=>-283-cut(u,18),u=>-339+cut(u,18),s*1.75,s*3.796,6,shade(mesh),
    bind,{n:6,base:12,side:13})
  snap(kit,map,bind,s*1.917,-311,18,69,8,nickel,rust)
  // The longer plates stay on the ulna. The display stays on the left arm.
  const top=u=>-357-cut(u,26)-14*(1-u)
  const edge=u=>-511+cut(u,22)
  pad(map,top,edge,-s*.36,s*3.31,7,shade(coal),fore,{n:13,side:18})
  pad(map,u=>top(u)-6,u=>edge(u)+4,-s*.291,s*3.27,
    6,shade(ivory),fore,{n:12,side:18,base:6})
  pad(map,u=>-392-cut(u,9),u=>-496+cut(u,13),s*.423,s*2.641,
    4,shade(s>0?petrol:pearl),fore,{n:8,side:12,base:12})
  if(s>0){
    pad(map,u=>-398-cut(u,5),u=>-488+cut(u,10),s*1.12,s*2.21,6,shade(coal),
      fore,{base:16,n:9,side:8})
    pad(map,u=>-409-cut(u,3),u=>-478+cut(u,4),s*1.22,s*2.11,2,lining,
      fore,{base:22,n:7,side:7})
    for(let j=0;j<6;j++){
      const h=-414-j*10
      pad(map,h,h-6,s*1.276,s*(1.971-.22*sin(.64*j)**2),1.4,j===0?alert:j<=3?light:blue,
        fore,{base:24,n:1,side:5})
    }
  }else{
    pad(map,u=>-403-cut(u,5),u=>-482+cut(u,7),s*1.227,s*2.001,4,shade(coal),fore,{n:6,base:16})
    for(let j=0;j<5;j++){
      const h=-422-12*j
      pad(map,u=>h+7*u,u=>h-5+7*u,s*1.352,s*1.883,3,j===4?rust:steel,fore,{n:1,side:4,base:20})
    }
  }
  for(const a of [.32,2.834]){
    snap(kit,map,bind,s*a,-406,12.4,61,4)
    snap(kit,map,bind,s*a,-472,12.4,51,4)
  }
  rib(map,-521,24,9,coal,fore,2)
  rib(map,-519,9,8,rust,fore,6)
}

export function greaves(kit,s,{leg:map,bind,thigh,shin}){
  const {pad,rib,cord}=kit
  // Track the curve of the outside quadriceps from pocket to kneecap.
  const band=a=>675+13*cos(a*s-.3)
  rib(map,band,47,5.6,lining,thigh,1,36)
  rib(map,band,36,9,mesh,thigh,0,36)
  for(const d of [-13,13])rib(map,a=>band(a)+d,4.6,3,wovenEdge,thigh,8,36)
  const c=u=>.28+.68*u
  for(const δ of [0,PI]){
    const angle=δ===0?s*.26:s*(PI-.42)
    const k=band(angle)
    pad(map,u=>k+24-cut(u,6),u=>k-22+cut(u,6),angle-.191,angle+.191,6,
      shade(nickel),thigh,{n:4,side:5,base:8})
    pad(map,k+17,k-15,angle-.114,angle+.114,2,mesh,thigh,{n:3,side:4,base:14})
  }
  // Soft gusset and articulated carrier. Side placement avoids the wrists.
  const a=s>0?1.39:1.78
  const edge=v=>s*(a-.59-.16*v)
  const end=v=>s*(a+.67-.1*v)
  const hem=u=>638+cut(u,20)-bulge(u,7)
  pad(map,u=>789-cut(u,14),hem,edge,end,13,shade(mesh),thigh,{side:12,n:11})
  pad(map,u=>781-cut(u,18),u=>hem(u)+7,v=>edge(v)+s*.061,
    v=>end(v)-s*.072,9,shade(s>0?petrol:cloth),thigh,{side:13,n:9,base:12})
  if(s>0){
    // Ceramic battery housing with an offset dark cavity and a pair of locks.
    pad(map,u=>772-cut(u,12),u=>676+cut(u,18),v=>edge(v)+s*.127,
      v=>end(v)-s*.14,9,shade(pearl),thigh,{side:11,n:8,base:20})
    pad(map,u=>759-cut(u,9),u=>691+cut(u,8),s*(a-.36),s*(a+.359),4,
      shade(coal),thigh,{side:8,n:6,base:29})
    for(let i=0;i<3;i++){
      const angle=a+i*.141-.185
      pad(map,744,u=>702+u*5,s*angle,s*(angle+.078),3,i===0?rust:steel,thigh,
        {side:2,n:4,base:33})
    }
    snap(kit,map,thigh,s*(a-.41),664,22,109,6,nickel)
    snap(kit,map,thigh,s*(a+.31),664,22,109,6,nickel)
  }else{
    pad(map,u=>776-cut(u,8),u=>692+cut(u,11)-bulge(u,14),s*(a-.565),s*(a+.534),7,
      shade(petrol),thigh,{side:12,n:6,base:20})
    pad(map,754,u=>658+cut(u,8),s*(a-.14),s*(a+.125),5,shade(steel),thigh,{n:7,side:4,base:27})
    pad(map,715,688,s*(a-.18),s*(a+.161),5,shade(bronze),thigh,{n:3,side:5,base:32})
    snap(kit,map,thigh,s*a,705,37,115,7,nickel)
  }
  // Close the trouser seam with a slightly diagonal pressure rib.
  for(const angle of [s*.60,s*2.58]){
    cord(t=>map(angle+s*.087*cos(t*PI),784-74*t,2.9),1.7,bronze,thigh,9)
    pad(map,u=>640-12*u,u=>583+cut(u,9),angle-.107,angle+.111,3.2,mesh,thigh,{n:4,side:3,base:1})
  }

  // Overlapping greaves and independent compressible knee cup. The dark
  // joint is weighted; the rigid faces each stay on one side of the bend.
  const slot=(u)=>572-cut(u,24)+bulge(u,13)
  const bottom=u=>434+cut(u,32)-bulge(u,5)
  pad(map,slot,bottom,-s*1.15,s*1.61,12,shade(mesh),bind,{n:13,side:17})
  pad(map,u=>slot(u)-4,u=>452+cut(u,24)-bulge(u,5),-s*1.029,s*1.382,
    7,shade(steel),bind,{base:10,n:10,side:15})
  pad(map,u=>slot(u)-9,u=>464+cut(u,25)-bulge(u,3),-s*.874,s*1.17,
    8,shade(ivory),bind,{base:16,n:9,side:14})
  pad(map,u=>545-cut(u,8),u=>495+cut(u,12),-s*.65,s*.827,4,shade(pearl),
    bind,{base:24,n:6,side:11})
  pad(map,u=>527+6*u,u=>517+6*u,-s*.36,s*.54,2,coal,bind,{base:28,n:2,side:6})
  snap(kit,map,bind,s*1.22,510,21,89,13,nickel,rust)
  // Thin stabiliser straps behind the knee, above and below the fold.
  for(const h of [576,449]){
    pad(map,u=>h+10+8*u,u=>h-10+9*u,-s*1.08,-s*5.15,5,shade(mesh),
      bind,{side:19,n:3,base:1.2})
  }
  pad(map,u=>446+cut(u,7),u=>238+cut(u,24),v=>s*(-.784+.12*v),s*1.56,
    9,shade(coal),shin,{base:3,side:15,n:14})
  pad(map,u=>433+bulge(u,6)-cut(u,10),u=>249+cut(u,26),v=>s*(-.704+.14*v),s*1.44,
    6,shade(pearl),shin,{base:10,side:14,n:13})
  pad(map,u=>417+bulge(u,9)-cut(u,14),u=>267+cut(u,9),
    v=>s*(-.59+.31*v),v=>s*(.878-.265*v),6,shade(ivory),shin,{base:15,n:11,side:10})
  cord(v=>map(s*(.183+.07*v),399-v*115,21),2,pearl,shin,13)
  pad(map,u=>403-27*u,u=>304+cut(u,16),v=>s*(1.021-.213*v),v=>s*(1.37-.06*v),
    5,shade(petrol),shin,{base:16,n:8,side:4})
  for(let j=0;j<4;j++)
    pad(map,u=>376-17*j-7*u,u=>368-17*j-7*u,
      s*(1.016-.027*j),s*1.245,2.4,j<3?steel:rust,shin,{base:21,n:1,side:4})
  // Rear grip with an inset guide to the boot's locking ring.
  pad(map,u=>430-cut(u,13),u=>248+cut(u,12),s*2.011,s*3.64,5.7,
    shade(mesh),shin,{n:10,side:10})
  pad(map,u=>414-cut(u,9),u=>268+cut(u,12),s*2.32,s*3.45,
    6,shade(petrol),shin,{base:4,n:9,side:8})
  pad(map,401,u=>321+cut(u,12),s*2.663,s*3.231,
    4.8,shade(coal),shin,{base:10,n:6,side:6})
  for(let j=0;j<4;j++){
    const h=387-13*j
    pad(map,u=>h+7*u,u=>h-6+7*u,s*2.76,s*3.111,2.9,j===0?rust:nickel,shin,{base:14,n:1,side:4})
  }
  snap(kit,map,shin,s*2.92,288,10,81,6.1,nickel,petrol)
  rib(map,a=>258+8*cos(a),13,4.7,rust,shin,5,30)
}
const wovenEdge=paint(0x495454,.67,.21)
