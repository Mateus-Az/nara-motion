import {breastplate,vambrace,greaves} from './armour.js'
// The expedition suit. The garment is built around the original rig.
// Front is +Z. Left is the wearer's left, +X, in world millimetres.
import {atelier,profile,axis,vec,sin,cos,PI,tau,abs,sm,lerp,bell,clamp,
  ivory,pearl,blue,petrol,rust,gold,cloth,mesh,lining,coal,steel,silver,light,alert,
  paint,tint,mix} from './form.js'

const sides=[-1,1]
const woven=paint(0x345860,.75,.04)
const bronze=paint(0x7f4430,.44,.50)
const chalk=paint(0xe2e1cf,.35,.17)
const bindSpine=p=>p.y>1192
  ?['Spine','Chest',sm(1192,1368,p.y)]
  :['Hips','Spine',sm(1004,1182,p.y)]

const torsoBase=profile([
  [1499, 58, 54, 58, 0,-22], [1482, 86, 66, 71,0,-22],
  [1461,133, 77, 79, 0,-22], [1448,164, 79, 82,0,-22],
  [1420,183, 93, 91, 0,-22,2.24], [1388,179,102,100,0,-21,2.26],
  [1341,164,120,105,0,-20,2.26], [1294,161,134,105,0,-20,2.17],
  [1250,157,125,103,0,-19,2.12], [1210,149,110,99,0,-18],
  [1167,141,107, 94,0,-17], [1125,134,108,94,0,-18],
  [1095,133,108, 95,0,-20], [1067,139,109,98,0,-21],
  [1037,149,112,107,0,-20], [1000,165,113,118,0,-19],
  [ 964,179,114,129,0,-18,2.12], [926,184,113,135,0,-17,2.16],
])

// Folds around the belt, clavicles and pressure closures built into the loft.
// Their silhouettes survive in other renderers and in the directional shadow.
function torso(a,h,d=0){
  const x=sin(a),z=cos(a)
  const s=Math.sign(x),waist=bell(h-1120,74)
  const pleat=(2.5*sin(.093*h+x*3+z)+1.1*sin(4*z-.182*h+3*x))*waist
  const hem=2.6*bell(h-970-24*abs(x)+13*z,10)-1.9*bell(h-957-26*abs(x)+14*z,11)
  const p=torsoBase(a,h,d+pleat+hem)
  p.z-=8.8*bell(p.x,32)*bell(h-1329,78)*sm(.11,.94,z)
  p.z+=5*bell(p.x-77*s,45)*bell(h-1302,45)*sm(.11,.94,z)
  p.z+=9*bell(p.x,31)*bell(h-1190,190)*sm(.31,.97,-z)
  return p
}

function trunk({wrap,pad,cord,rib}){
  wrap(torso,1498,926,(u,v,p)=>{
    const a=u*tau,x=abs(sin(a)),z=cos(a)
    const c=mix(petrol,cloth,sm(.62,.88,x))
    const shade=1-.32*bell(p.y-1028,38)-.24*bell(p.y-1466,46)-.20*bell(p.y-1350,68)*x
    return tint(c,shade*(.86+.11*cos(4*a)+.15*z))
  },bindSpine,{side:56,n:48})
  // Flexible coupling between suit and neck. The top radius fits the head
  // rather than leaving a hole under the chin with the helmet off.
  const neck=profile([
    [1506,45,47,46,0,-21], [1501,61,59,59,0,-21], [1496,69,68,68,0,-21],
    [1488,82,76,77,0,-21], [1479,85,80,79,0,-21], [1464,79,72,72,0,-21],
    [1444,82,85,80,0,-21]
  ])
  wrap(neck,1506,1444,lining,'Chest',{side:40,n:12})
  for(const [y,w,d,m] of [[1498,6,3,steel],[1492,6,5,coal],[1484,10,5,bronze],[1474,13,6,pearl],[1464,6,7,coal]])
    rib(neck,y,w,d,m,'Chest',0,44)
  for(const s of sides){
    // Scapular yoke, oblique jersey and underarm air intakes.
    pad(torso,(u,a)=>1461-14*u, (u,a)=>1334-23*cos(a)+18*u,
      s*.11,s*2.81,6,blue,bindSpine,{side:24,n:10})
    pad(torso,u=>1305+20*sin(PI*u),u=>1048+12*cos(PI*u),
      v=>s*(.78-.22*v),v=>s*(2.37+.18*v),4.5,cloth,bindSpine,{side:16,n:16})
    for(let j=0;j<6;j++)
      pad(torso,u=>1237-j*25+24*sin(u*PI),u=>1223-j*25+23*sin(u*PI),
        s*(.9-.028*j),s*(2.21+.019*j),3.6,j===0?steel:mesh,bindSpine,{side:10,n:2,base:4})
    for(const offset of [0,1]){
      const edge=v=>s*(.79-.23*v+offset*.058)
      cord(v=>torso(edge(v),1304-263*v,5.5),offset?1.4:2.4,offset?rust:mesh,bindSpine,24)
      cord(v=>torso(s*PI-edge(v),1304-263*v,6),offset?1.2:2.5,offset?steel:lining,bindSpine,24)
    }
    // Three overlapping sections give the abdomen room to compress.
    for(let j=0;j<3;j++){
      const h=1217-57*j
      pad(torso,u=>h+17*u,u=>h-52+23*u,s*.024,s*(.69-.041*j),6.8,
        j===0?petrol:mesh,bindSpine,{base:1,n:4})
      cord(u=>torso(s*(.065+(.59-.041*j)*u),h-45+19*u,8.3),1.8,woven,bindSpine,10)
    }
    // Lateral kidney guards meet the hip belt under the back frame.
    for(let j=0;j<4;j++){
      const h=1264-j*50
      pad(torso,u=>h+26*u,u=>h-45+22*u,
        s*(PI-.05),s*(PI-.67),7,mesh,bindSpine,{n:4,side:8})
    }
  }
  pad(torso,1456,1000,-.045,.045,7,lining,bindSpine,{n:28,side:3})
  cord(v=>torso(0,1450-v*425,8),1.9,steel,bindSpine,30)
}

function lowerFrame(s){
  const suffix=s>0?'L':'R',thigh='Thigh'+suffix,shin='Shin'+suffix
  const bind=p=>{
    if(p.y>701){
      // Keep the inside of the gusset on the pelvis longer than the outside.
      const lift=sm(4,87,s*p.x)
      return ['Hips',thigh,sm(926,764+lift*81,p.y)*Math.max(sm(2,49,s*p.x),sm(819,741,p.y))]
    }
    return [thigh,shin,sm(599,423,p.y)]
  }
  const base=profile([
    [875,93,117,126,94*s,-13], [820,92,118,111,95*s,-7],
    [786,90,113,109,97*s,-2], [725,87,106, 99,98*s,4],
    [668,78, 98,90,103*s,9], [603,69, 84,73,108*s,13],
    [562,65, 72,65,111*s,15], [519,65, 74,64,111*s,16],
    [482,62, 70,64,113*s,14], [439,62, 63,73,115*s,7],
    [391,65, 63,83,116*s,0], [354,65,62,86,117*s,-6],
    [297,57, 57,75,119*s,-13], [241,49,55,63,121*s,-21],
    [195,49,54,56,122*s,-29], [139,46,49,52,123*s,-33],
  ])
  const leg=(a,h,d=0)=>{
    const x=sin(a)*s,z=cos(a)
    const fold=2*sin(.098*h+4*x+z)+1.5*sin(.17*h-1.92*x+z)
    const bias=bell(h-565,74)+.8*bell(h-735,72)+.75*bell(h-251,60)
    const foldBack=sm(.29,.96,-z)*bell(h-520,51)*(3.7*sin(h*.221+2*x)-2)
    const quad=3.3*sm(.26,1,z)*bell(h-701,131)*cos(6*x+s*.007*h)
    return base(a,h,d+bias*fold+foldBack+quad)
  }
  return {leg,bind,suffix,thigh,shin}
}

// A seam-continuous fork between the torso ring and two thigh rings. The
// second arc of each half is the shared crotch seam, not a capped sphere.
function trousers({patch,wrap,pad,rib,cord},s,{leg,bind,thigh,shin}){
  const fabric=(a,h)=>tint(mix(petrol,cloth,sm(.05,.83,abs(cos(a)))),
    .97-.24*bell(h-549,40)-.18*bell(h-430,38)-.24*bell(h-205,35))
  patch(40,13,(u,v)=>{
    let top
    if(u<=.7)top=torso(s*PI*u/.7,926)
    else{
      const t=(u-.7)/.3
      top=torso(PI,926).lerp(torso(0,926),t)
      top.x=0
      top.y-=104*powArc(t)
    }
    const a=s*(u*tau-.2*PI)
    const end=leg(a,788)
    const p=top.lerp(end,v)
    p.z+=sin(PI*v)*(cos(a)>0?6.5:-13.5)*cos(a)**2
    p.x+=s*sin(PI*v)*sin(a*s)*5.6
    return p
  },(u,v,p)=>mix(petrol,fabric(s*(u*tau-.2*PI),p.y),sm(0,1,v)),bind,{loop:true,flip:s<0})
  wrap(leg,788,139,(u,v,p)=>fabric(u*tau,p.y),bind,{side:40,n:60})
  for(const a of [.78,2.38]){
    const along=t=>s*(a-.19*sin(t*PI)+.11*t)
    cord(t=>leg(along(t),784-221*t,2.1),2.6,lining,bind,26)
    cord(t=>leg(along(t)+s*.056,785-221*t,2.1),1.1,woven,bind,26)
  }
  // Flexible waffle knit behind the knee.
  for(let j=0;j<6;j++)
    pad(leg,u=>573-19*j+6*sin(u*PI),u=>562-19*j+6*sin(u*PI),
      PI-.95,PI+.95,3.8,mesh,bind,{side:12,n:2})
  // The front and outside panels stop before the boot cuff.
  pad(leg,u=>459+17*u,u=>213+17*sin(u*PI),-s*.74,s*1.91,5,blue,bind,{side:14,n:16})
  for(const a of [-.7,1.89])
    cord(v=>leg(s*a,451-228*v,5.4),1.9,lining,bind,22)
  for(const h of [221,238])rib(leg,h,14,4.2,mesh,bind,4,34)
  return {leg,bind,thigh,shin}
}
function powArc(t){return Math.max(0,sin(PI*t))**.74}

function armFrame(s){
  const suffix=s>0?'L':'R',arm='UpperArm'+suffix,fore='Forearm'+suffix
  const shoulder=[s*180,1413,-23],elbow=[s*345,1150,-48],wrist=[s*451,916,10]
  const upper=axis(shoulder,elbow),lower=axis(elbow,wrist)
  const length=upper.span+lower.span
  const frame=(x,h,z)=>{
    const a=upper(x,h,z),b=lower(x,upper.span+h,z)
    return a.lerp(b,sm(222,389,-h))
  }
  const bind=p=>{
    const v=p.clone().sub(upper.origin)
    const h=v.dot(upper.y)
    if(h> -153){
      const x=v.dot(upper.x)*s
      return ['Chest',arm,sm(-87,58,-h*.67+x*.87+27)]
    }
    const v2=p.clone().sub(lower.origin)
    const below=-.5*(v2.dot(upper.y)+v2.dot(lower.y))
    return [arm,fore,sm(-69,63,below)]
  }
  const shell=profile([
    [ 65, 2, 3, 3], [ 61,25,29,30], [ 50,44,45,48], [ 30,60,60,63], [  5,65,67,68],
    [-31,67,72,73], [-72,64,69,71], [-127,58,65,67],
    [-182,54,59,61], [-223,50,56,58], [-259,47,50,53], [-289,46,49,52],
    [-315,44,45,54], [-343,47,49,53], [-386,51,54,55], [-420,49,53,52],
    [-467,43,46,47], [-522,35,40,40], [-length,32,39,39],[-length-21,31,38,38],
  ],frame)
  const sleeve=(a,h,d=0)=>{
    const x=sin(a*s),z=cos(a)
    const p=bell(h+307,63)*(.3+sm(-.2,.9,z))+.67*bell(h+195,64)+.6*bell(h+466,34)
    return shell(a,h,d+p*(2.1*sin(h*.183+2.33*x)+1.87*sin(h*.088-3.81*z))+.84*bell(h+230,220)*sin(5*a+h*.01))
  }
  return {sleeve,arm,fore,bind,length}
}

function sleeves({wrap,pad,cord,rib},s,{sleeve,arm,fore,bind,length}){
  wrap(sleeve,65,-length-20,(u,v,p)=>{
    const a=u*tau
    const c=mix(cloth,blue,sm(-.56,.71,s*sin(a)))
    return tint(c,1-.31*bell(p.y-1153,43)-.2*bell(p.y-964,32))
  },bind,{side:32,n:54})
  for(const θ of [.58,2.57]){
    cord(u=>sleeve(s*(θ-.27*u),-104-150*u,2.1),2.4,lining,bind,18)
    cord(u=>sleeve(s*(θ-.27*u+.08),-104-150*u,2),1.05,woven,bind,18)
  }
  pad(sleeve,-111,-234,s*.62,s*2.46,3.5,petrol,bind,{n:8})
  for(let k=0;k<4;k++){
    pad(sleeve,u=>-274-18*k+6*sin(PI*u),u=>-287-18*k+5*sin(PI*u),
      -1.18,1.18,3,mesh,bind,{side:10,n:2})
  }
  for(const h of [-258,-366])rib(sleeve,h,17,4,cloth,bind)
  pad(sleeve,-272,-349,s*1.89,s*4.20,9,coal,bind,{n:7})
  for(const h of [-501,-517,-536,-552])rib(sleeve,h,15,5,mesh,bind,0,24)
  for(const [h,w,d,mat] of [[-length+23,20,7,coal],[-length+14,10,10,steel],[-length+7,6,9,rust],[-length-5,15,10,mesh]]){
    rib(sleeve,h,w,d,mat,fore,1,32)
  }
}

export function createBody(rig){
  const a=atelier(rig)
  trunk(a)
  breastplate(a,torso,bindSpine)
  for(const side of sides){
    const leg=lowerFrame(side)
    trousers(a,side,leg)
    greaves(a,side,leg)
    const arm=armFrame(side)
    sleeves(a,side,arm)
    vambrace(a,side,arm)
  }
  return a.assemble('Expedition suit')
}
