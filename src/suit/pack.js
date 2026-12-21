import * as T from 'three'
import {workshop,bolt} from './helmet-parts.js'

// Rigid life support unit. All dimensions here are millimetres measured from
// Chest. The two shoulders of the yoke are clear of the neck opening.
const {PI,sin,cos}=Math,tau=2*PI
const sides=[-1,1]
const cy=29
const shell=Object.assign((x,y,h)=>[x,y,-165+.00184*x*x+.00142*(y-20)**2-h],{dir:-1})
const radial=Object.assign((x,y,d)=>[x,y+cy,-d],{dir:-1})

function finishes(){
  function standard(name,color,metalness,roughness){
    return new T.MeshStandardMaterial({
      name:'pack_'+name,color,metalness,roughness,vertexColors:true,side:T.DoubleSide
    })
  }
  const pulse=standard('pulse',0x52d0b0,.24,.28)
  pulse.emissive.setHex(0x64ffe0)
  pulse.emissiveIntensity=1.28
  return {
    ivory:standard('porcelain',0xe0d6bf,.23,.36),
    petrol:standard('petrol',0x16414a,.35,.47),
    graphite:standard('graphite',0x364044,.69,.38),
    lining:standard('gaskets',0x0a1419,.12,.66),
    copper:standard('copper',0xb76d43,.73,.32),
    alloy:standard('brushed',0x9ca199,.84,.32),
    pulse
  }
}

function yoke({plate,loft}){
  const p=(key,path,...rest)=>plate(key,shell,path,...rest)
  // A contoured pressure tank sits between the diverging shoulder rails.
  const stations=[
    [-122,19,-88,-113],[-116,34,-80,-135],[-96,43,-78,-143],
    [-56,48,-77,-152],[-28,57,-78,-165],[5,64,-77,-169],
    [46,69,-76,-168],[71,66,-75,-162],[88,47,-79,-157],
    [96,34,-83,-148],[99,26,-95,-136],[100,18,-105,-127]
  ]
  loft('petrol',36,stations.length,(u,j)=>{
    const [y,w,front,back]=stations[j],x=sin(u*tau),z=cos(u*tau)
    return [w*x*(1+.26*z*z),y,(front+back)*.5+(front-back)*.5*z*(1+.23*x*x)]
  },1,true,[0,101,-116])
  p('lining',[[-41,-44],[41,-44],[31,-112],[19,-124],[-19,-124],[-31,-112]],-61,-5,8)
  p('graphite',[[-50,-32],[50,-32],[40,-91],[18,-121],[-18,-121],[-40,-91]],-8,7,10,3)
  p('ivory',[[-39,-38],[39,-38],[33,-83],[18,-111],[-18,-111],[-33,-83]],5,14,7)
  p('petrol',[[-29,-43],[29,-43],[19,-82],[11,-91],[-11,-91],[-19,-82]],13,17,4)
  for(let i=0;i<4;i++){
    const w=24-i*2.6,y=-48-9*i
    p('lining',[[-w,y],[w,y],[w-3,y-6],[-w+3,y-6]],16.7,18,1.1,1)
    p(i?'graphite':'copper',[[-w+1,y],[w-1,y],[w-3,y-3],[-w+3,y-3]],17.8,20,1,1)
  }
  p('copper',[[-13,-99],[13,-99],[10,-104],[-10,-104]],13,15,1.5)
  for(const s of sides){
    const wing=(key,path,...rest)=>p(key,path.map(([x,y])=>[x*s,y]),...rest)
    // Taper towards the wearer instead of extruding the shoulder outline
    // through the torso. The outer face remains aligned to the common shell.
    function shoulder(key,path,...rest){
      const slope=Object.assign((x,y,h)=>{
        const inset=Math.min(h,0)
        return shell(s*(x+.14*inset),y+.18*inset,h)
      },{dir:-s})
      plate(key,slope,path,...rest)
    }
    shoulder('lining',[[8,74],[56,138],[91,144],[108,129],[105,79],[81,23],[47,3]],-72,-12,8)
    shoulder('graphite',[[12,73],[57,140],[92,150],[111,135],[108,71],[79,18],[38,-6]],-57,8,8,3)
    wing('ivory',[[21,75],[60,138],[92,144],[105,132],[100,74],[77,37],[48,27]],6,17,6,3)
    wing('petrol',[[38,82],[66,127],[86,132],[97,125],[93,90],[67,56]],16,21,6)
    wing('lining',[[51,87],[73,115],[89,122],[87,97],[69,70]],20,23,4)
    for(let i=0;i<4;i++){
      const x=56+i*5,y=87+i*7.4
      wing('alloy',[[x,y],[x+2,y+3],[x+15,y-8],[x+12,y-11]],22,25,1.2,1)
    }
    wing('copper',[[37,98],[59,133],[63,131],[42,97]],16.2,18.7,1.2)
    wing('copper',[[61,134],[76,136],[69,132],[64,131]],16.2,18.7,.74)
    wing('graphite',[[81,62],[101,88],[105,56],[95,39],[81,41]],-6,14,6)
    bolt(plate,shell,s*92,59,14,3.6)
    bolt(plate,shell,s*87,137,17,2.9)
    // Service clips securing both ends of the return line.
    wing('graphite',[[69,48],[93,51],[96,29],[73,22]],-8,24,5)
    wing('alloy',[[72,36],[95,40],[96,32],[74,28]],23,26,1.5)
    wing('graphite',[[26,-82],[44,-72],[55,-89],[29,-111],[20,-101]],-25,12,4)
    wing('alloy',[[36,-85],[42,-80],[51,-92],[45,-97]],10,15,1.3)
  }
}

function flank({plate}){
  for(const s of sides){
    const top=Object.assign((d,y,h)=>[
      s*(110-.00094*(y-97)**2+(d-142)*.128+h),y,-d
    ],{dir:s})
    const panel=(key,path,...rest)=>plate(key,top,path,...rest)
    panel('petrol',[[88,107],[95,123],[128,127],[139,116],[137,81],[126,70],[96,77]],-8,1.6,6)
    panel('lining',[[95,98],[102,115],[129,113],[131,85],[113,80],[98,86]],1,3,3)
    panel('copper',[[98,119],[118,122],[125,118],[100,116]],1,3,1)
    for(let j=0;j<3;j++){
      const d=102+j*8
      panel('graphite',[[d,105],[d+3,110],[d+8,91],[d+4,87]],2,5,1.4,1)
    }
    const tank=Object.assign((d,y,h)=>[
      s*(61.8+(y+15)*.23-.012*(d-119)**2+h),y,-d
    ],{dir:s})
    const guard=(key,path,...rest)=>plate(key,tank,path,...rest)
    guard('graphite',[[92,-5],[132,-5],[145,-26],[132,-91],[110,-106],[94,-87]],-8,3,6)
    guard('lining',[[107,-16],[131,-21],[135,-34],[124,-79],[112,-88],[105,-65]],2,5,4)
    guard('alloy',[[114,-28],[119,-26],[119,-66],[114,-68]],4.2,7,1.3)
    bolt(plate,tank,124,-14,3,3.5)
    bolt(plate,tank,110,-96,3,3.5)
  }
}

function core({loft,plate}){
  // Turned parts share a radial section in the plane of the rear hatch.
  // Each ring has its own bevel and radial shadow, including the emitters.
  function turn(key,profile,n=64,a=0,b=tau){
    loft(key,n,profile.length,(u,j)=>{
      const theta=a+u*(b-a),[r,d,tone]=profile[j]
      return [r*sin(theta),cy+r*cos(theta),-d,tone]
    },1,a===0 && b===tau)
  }
  turn('lining',[[60,125,.36],[68,151,.65],[69,166],[66,172],[57,175]])
  turn('graphite',[[64,159,.62],[66,171],[65,180],[61,186,1.16],[49,187]])
  turn('copper',[[63,183],[62,185],[58,187],[56,187]])
  turn('petrol',[[56,175,.6],[58,190],[56,197],[49,200],[41,192]])
  // Individually machined ceramic guard segments and bolted metal lugs.
  for(let i=0;i<3;i++){
    const a=tau*i/3
    turn('ivory',[[63,174,.54],[65,180],[64,188],[60,194],[54,194],[52,191],[51,184,.65]],
      17,a+.205,a+tau/3-.205)
    turn('graphite',[[65,174,.47],[67,183],[66,190],[63,197],[54,198],[49,194],[48,186]],
      5,a-.162,a+.162)
    bolt(plate,radial,59*sin(a),59*cos(a),197.7,4)
  }
  turn('alloy',[[50,194],[50.5,198],[49,200],[47,200]])
  turn('lining',[[48,193],[48,201],[44,204],[36,202],[33,200]])
  turn('copper',[[36,201],[35,205],[32.5,206],[31,205]])
  // Split annular indicator, a stopped arc with three separate limit marks.
  turn('pulse',[[45,201],[44,205],[39,205],[38,201]],54,-1.95,2.72)
  for(let i=0;i<3;i++){
    const a=-2.13-.21*i
    turn('pulse',[[44,202],[43,205],[39,205],[38,202]],3,a-.088,a+.035)
  }
  turn('graphite',[[32,200,.6],[32,206],[28,210],[24,208],[19,204]])
  loft('petrol',48,7,(f,j)=>{
    const r=25-3.5*j
    return [r*sin(f*tau),cy+r*cos(f*tau),-214+.0118*r*r]
  },1,true,[0,cy,-214])
  // Star-shaped aperture. The open orbit around it echoes the helmet crest.
  const path=[[0,19],[4,4],[15,0],[4,-4],[0,-19],[-4,-4],[-15,0],[-4,4]]
  plate('alloy',radial,path,209,215,1.8)
  plate('pulse',radial,path.map(([x,y])=>[x*.59,y*.6]),214.6,216.2,.8)
}

function returnLines({loft}){
  for(const s of sides){
    const curve=new T.CatmullRomCurve3([
      [82,39,164],[85,20,165],[82,-9,173],[74,-40,181],
      [62,-64,178],[48,-80,165],[35,-93,142]
    ].map(([x,y,d])=>new T.Vector3(s*x,y,-d)))
    // Keep the cross-section perpendicular even at the lower coupler bend.
    function hose(key,profile){
      const frames=profile.map(([t])=>{
        const axis=curve.getTangentAt(t),x=new T.Vector3(-axis.y,axis.x,0).normalize()
        return [curve.getPointAt(t),x,new T.Vector3().crossVectors(axis,x)]
      })
      loft(key,12,profile.length,(f,j)=>{
        const [p,x,y]=frames[j],[,r,tone]=profile[j]
        const pt=p.clone().addScaledVector(x,r*sin(f*tau)).addScaledVector(y,r*cos(f*tau))
        return [pt.x,pt.y,pt.z,tone]
      },-1)
    }
    hose('copper',Array.from({length:29},(_,i)=>[i/28,5.4]))
    hose('lining',[[0,7.6],[.10,7.8],[.16,7],[.184,5.3]])
    hose('lining',[[.68,5.3],[.71,7],[.78,7.5],[.84,7.7],[.94,7.7],[1,7.6]])
    for(const t of [.09,.37,.72,.78,.84,.90]){
      const r=t===.37?6.8:8.6
      hose(t===.37 || t===.09?'graphite':'alloy',[[t-.018,5.1],[t-.012,r],[t+.012,r],[t+.018,5.1]])
    }
  }
}

export function createPack(){
  const parts=workshop(finishes(),'Suporte de vida orbital',1)
  yoke(parts)
  flank(parts)
  core(parts)
  returnLines(parts)
  const group=parts.finish()
  group.scale.setScalar(.001)
  return group
}
