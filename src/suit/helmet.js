import * as T from 'three'
import {workshop,bolt} from './helmet-parts.js'

// Head socket at the base of the skull. Design dimensions are in millimetres,
// with +Z through the glass. The finished meshes are in metres.
const {sin,cos,PI,pow,abs}=Math
const tau=2*PI
const sides=[-1,1]

function finishes(){
  const make=(name,color,metalness,roughness)=>new T.MeshStandardMaterial({
    name,color,metalness,roughness,vertexColors:true,side:T.DoubleSide
  })
  const pulse=make('helmet_pulse',0x52d0b0,.24,.28)
  pulse.emissive.set(0x64ffe0)
  pulse.emissiveIntensity=1.48
  const glass=make('helmet_visor',0x28444c,.73,.145)
  glass.customProgramCacheKey=()=> 'nova-laminate-1'
  glass.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 glassLocal;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nglassLocal=position;')
    shader.fragmentShader='varying vec3 glassLocal;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        vec3 incident=normalize(vViewPosition);
        vec3 ray=transpose(mat3(viewMatrix))*reflect(-incident,normal);
        float oblique=1.-clamp(dot(normal,incident),0.,1.);
        float gradient=smoothstep(.008,.187,glassLocal.y);
        vec3 coat=mix(vec3(.002,.006,.008),vec3(.025,.066,.068),gradient);
        // A second, slightly displaced reflection from the inner laminate.
        float band=ray.y+.11*ray.x-.49;
        float aa=.008+fwidth(band);
        float sky=1.-smoothstep(.026,.081+aa,abs(band));
        float ghost=1.-smoothstep(.004,.014+aa,abs(band+.112));
        float streak=(sky+.31*ghost)*smoothstep(.15,.87,ray.z);
        coat+=mix(vec3(.062,.13,.142),vec3(.21,.109,.040),pow(oblique,2.));
        outgoingLight+=coat*(.058+.79*pow(oblique,2.4))+vec3(.105,.144,.15)*streak;
        #include <opaque_fragment>`)
  }
  return {
    ivory:make('helmet_porcelain',0xe2d6bb,.16,.36),
    graphite:make('helmet_graphite',0x364044,.68,.38),
    lining:make('helmet_lining',0x0a1419,.12,.69),
    petrol:make('helmet_petrol',0x15363d,.39,.47),
    copper:make('helmet_copper',0xa76442,.72,.33),
    alloy:make('helmet_brushed',0x919b91,.83,.35),
    pulse,glass
  }
}

function pressureShell({loft}){
  function wrap(key,profile,n=56,pole=null){
    loft(key,n,profile.length,(f,j)=>{
      const [y,w,front,back,tone=1]=profile[j],x=sin(tau*f),z=cos(tau*f)
      return [w*x*(1+.11*z*z),y,(front+back)*.5+(front-back)*.5*z*(1+.065*x*x),tone]
    },1,true,pole)
  }
  wrap('petrol',[
    [-42,74,78,-77],[-30,81,91,-85],[-18,90,113,-97],[-5,98,129,-111],
    [18,104,137,-123],[45,109,139,-131],[75,113,141,-136],[106,115,142,-138],
    [137,114,139,-138],[160,111,134,-135],[179,105,125,-128],
    [198,94,108,-117],[216,75,86,-100],[229,51,59,-74],[235,25,22,-44]
  ],64,[0,237,-12])
  // A soft neck seal extends into the collar. The metal upper lock floats
  // clear of the collar when the wearer turns their head.
  wrap('lining',[
    [-63,65,66,-66],[-58,75,77,-76],[-48,78,79,-79],[-46,79,80,-80],
    [-43,75,77,-78],[-39,80,82,-82],[-36,81,84,-84],[-33,77,81,-81],
    [-29,83,86,-86],[-26,84,88,-87],[-24,80,85,-86],[-20,81,91,-89]
  ])
  wrap('graphite',[
    [-33,79,90,-85],[-30,86,102,-92],[-25,89,112,-96],[-19,92,121,-100],
    [-13,95,125,-105],[-10,92,124,-101]
  ])
  wrap('copper',[[-30,86.4,102.7,-92.8],[-27,88.7,109,-95.5]],64)
  // Raise the underside towards the nape to clear the spinal mount.
  const lock=[
    [-24,89,112,-100,.5],[-19,96,123,-111,.84],[-11,103,128,-122,1],
    [-5,105,130,-126,.97],[-2,105,130,-126,1.06],[2,103,130,-124,.6]
  ]
  loft('graphite',64,lock.length,(f,j)=>{
    const a=tau*f,x=sin(a),z=cos(a),[y,w,front,back,tone]=lock[j]
    return [w*x*(1+.1*z*z),y+14*Math.min(z,0)**2,(front+back)*.5+(front-back)*.5*z*(1+.067*x*x),tone]
  })
}

// The shield is a superellipse wrapped around a doubly curved optical surface.
// It narrows towards the chin and turns back at the temples.
function windowPoint(angle,r,pad,d,tone=1){
  const x=sin(angle),y=cos(angle)
  const f=r*pow(pow(abs(x),4.8)+pow(abs(y),4.8),-1/4.8)
  const u=x*f,v=y*f
  const a=u*(1.29+pad/144)*(1-.041*(1-v)**2)
  const h=100+(88+pad)*v+u*u*(9-19*v)
  const t=Math.sqrt(1.024-.31*((h-101)/126)**2)
  return [(124*t+d)*sin(a)*(1+.046*cos(a)**2),h,
    -11+(170*t+d)*cos(a)*(1+.054*sin(a)**2),tone]
}
function visor({loft}){
  loft('glass',88,16,(u,j)=>windowPoint(tau*u,1-j/16,0,0),-1,true,windowPoint(0,0,0,0))
  function edge(key,profile,from=0,to=tau,n=88){
    loft(key,n,profile.length,(u,j)=>windowPoint(from+(to-from)*u,1,...profile[j]),1,to-from===tau)
  }
  edge('copper',[[-.22,.12],[.65,.93],[1.15,.91]])
  edge('lining',[[.8,-1],[1.3,1.4],[2.4,2.15],[4.1,2.1],[5.9,.4]])
  edge('graphite',[[5.3,.2],[6,2.8],[7.6,4.3],[11.4,4.4],[13.1,2.9],[14,-3],[15,-27,.53]])
  edge('alloy',[[7.6,4.37],[8.8,4.58]],-1.13,1.13,34)
  for(const s of sides){
    const a=s*1.075
    edge('copper',[[8.2,4.55],[11.4,4.61]],a-.115,a+.115,6)
    edge('alloy',[[7.5,4.5],[9.3,4.7]],s*2.15-.29,s*2.15+.29,10)
  }
}

// Fore-aft stations describe a low brow, broad temples and a cut-back nape.
// Each rail follows the curvature of the crown rather than a straight chord.
function crown({loft,plate}){
  const sections=[
    [161,195,10,191],[157,202,38,186],[146,214,65,179],
    [128,226,86,170],[101,237,105,160],[72,244,119,148],
    [39,248,126,138],[6,249,127,132],[-28,247,126,128],
    [-57,243,120,126],[-82,235,111,126],[-104,222,98,128],
    [-122,207,82,130],[-135,189,66,132],[-144,170,49,134],
    [-149,154,32,136],[-150,144,18,138]
  ]
  function surface(t,i,d,tone=1){
    const [z,y,w,low]=sections[i],a=t*1.55
    return [(w+d)*sin(a),low+(y-low+d)*cos(a),z+d*z/234,tone]
  }
  loft('graphite',44,sections.length,(u,j)=>surface(u*2-1,j,-1.4),1,false)
  function strip(key,profile,start=0,end=sections.length-1){
    loft(key,profile.length-1,end-start+1,(_,j,i)=>{
      const [t,d,tone]=profile[i]
      return surface(t,j+start,d,tone)
    },1,false)
  }
  const middle=[[-.325,-1.5,.68],[-.318,1.4],[-.303,2.5]]
  for(let i=0;i<=10;i++)middle.push([-.28+i*.056,2.85])
  strip('ivory',[...middle,[.303,2.5],[.318,1.4],[.325,-1.5,.68]])
  for(const s of sides){
    const p=[[.337,-1.7,.58],[.346,.4],[.362,1.1]]
    for(let i=0;i<=12;i++)p.push([.38+i*.048,1.35])
    p.push([.973,.77],[.991,-1],[1,-5,.66])
    const wing=rows=>s>0?rows:rows.map(([t,...rest])=>[-t,...rest]).reverse()
    strip('ivory',wing(p))
    strip('copper',wing([[.372,1.48],[.401,1.52]]),8,14)
    strip('petrol',wing([[.77,1.6],[.801,1.6]]),1,5)
    // Undercut beneath the lip, leading into the pressure shell.
    loft('graphite',3,sections.length,(u,j)=>{
      const p=surface(s,j,-3-u*21,.86-u*.42)
      p[1]-=u*10
      return p
    },s,false)
  }
  // Form the inlays directly on the two curved ceramic panels. Both the
  // orbital mark and the stencilled digits survive export without decals.
  function between(z,fn){
    const k=sections.findIndex(section=>section[0]<z)
    const t=(z-sections[k-1][0])/(sections[k][0]-sections[k-1][0])
    const p=fn(k-1),q=fn(k)
    return p.map((value,i)=>value+(q[i]-value)*t)
  }
  const crest=Object.assign((x,y,d)=>between(-122+y*.66,k=>{
    const t=Math.asin(x/(sections[k][2]+d))/1.55
    return surface(t,k,d)
  }),{dir:-1})
  loft('petrol',36,2,(u,j)=>{
    const a=(.29+1.73*u)*PI,r=j===0?14.3:10.9+1.18*cos(a)
    return crest(r*cos(a),r*sin(a),3.48)
  },-1,false)
  plate('copper',crest,[[0,9],[2,2],[8,0],[2,-2],[0,-9],[-2,-2],[-8,0],[-2,2]],2.73,3.47,.8)
  plate('copper',crest,[[9,7],[11,10],[15,6],[12,3]],2.82,3.52,.66)
  for(const s of sides){
    const ink=Object.assign((x,y,d)=>between(-34-s*x,k=>{
      const [,high,,low]=sections[k]
      return surface(s*Math.acos((y+177-low)/(high-low+d))/1.55,k,d)
    }),{dir:1})
    const print=(key,shape)=>plate(key,ink,shape,1.22,1.82,.44,1)
    print('copper',[[-26,9],[-20,9],[-23,-9],[-29,-9]])
    print('graphite',[[-17,9],[-15,9],[-18,-9],[-20,-9]])
    if(s>0){
      // Split zero and seven, hand drawn for the curvature of the temple.
      for(const sign of sides){
        print('petrol',[[-9,sign],[-9,sign*6],[-5,sign*5],[-5,sign]])
        print('petrol',[[-9,sign*6],[-6,sign*9],[2,sign*9],[5,sign*6],[1,sign*5],[-5,sign*5]])
      }
      print('petrol',[[1,-5],[5,-6],[5,6],[1,5]])
      print('petrol',[[9,9],[23,9],[23,5],[9,5]])
      print('petrol',[[18,5],[23,5],[15,-9],[10,-9]])
    }else{
      // Each stroke follows the temple all the way across the curved panel.
      for(const [x,y,w,h] of [[-10,7,31,4],[-11,0,26,3],[-12,-6,19,2]]){
        loft('petrol',10,2,(u,j)=>ink(x+u*(w-j*2)-j,y-j*h,1.84),-1,false)
      }
    }
  }
  const latch=Object.assign((x,y,d)=>[x,196+y,160-.009*x*x-.41*y+d],{dir:1})
  plate('graphite',latch,[[-15,6],[15,6],[10,-5],[-10,-5]],-9,2,2.8)
  plate('copper',latch,[[-9,3],[9,3],[7,.5],[-7,.5]],1.6,2.7,.57)
}

const chin=Object.assign((x,y,d)=>[x,y,142-.0036*x*x+.23*y+d],{dir:1})
const back=Object.assign((x,y,d)=>[x,y,-143+.0031*x*x+.00152*(y-93)**2-d],{dir:-1})
const sideMap=s=>Object.assign((z,y,d)=>[s*(117-.00138*(z+7)**2-.00118*(y-102)**2+d),y,z],{dir:-s})
function ears({plate}){
  for(const s of sides){
    const m=sideMap(s),p=(key,outline,...rest)=>plate(key,m,outline,...rest)
    // A split shock mount nests into the upper shell and wraps the hinge.
    p('lining',[[-96,120],[-53,148],[34,143],[65,95],[47,35],[-3,10],[-67,39]],-11,5,15,4)
    p('graphite',[[-85,118],[-41,143],[31,137],[56,102],[39,39],[0,22],[-65,44]],3,10,14,3)
    p('ivory',[[-77,117],[-41,138],[20,134],[30,113],[18,49],[-3,28],[-64,49]],7,14,11,3)
    p('copper',[[-64,119],[-20,130],[12,126],[29,99],[19,61],[-17,48],[-48,70]],13,16,14,3)
    p('graphite',[[-59,116],[-17,127],[9,123],[25,98],[15,64],[-16,52],[-45,72]],15,19,14,3)
    p('petrol',[[-50,107],[-23,120],[6,115],[17,96],[9,70],[-15,61],[-40,78]],18,21,10,3)
    p('lining',[[-35,103],[-5,100],[3,90],[-4,78],[-31,82]],20,22,5)
    p('pulse',[[-30,96],[-6,94],[-3,88],[-27,89]],21.5,22.8,1.9)
    p('graphite',[[27,133],[37,130],[61,98],[45,44],[27,34],[35,75]],7,13,4)
    for(let k=0;k<3;k++){
      const y=75+k*8
      p('lining',[[-65,y],[-49,y+5],[-48,y+9],[-63,y+4]],13,15,1,1)
    }
    bolt(plate,m,-53,58,14)
    bolt(plate,m,9,40,14)
    // Replaceable cheek guard, swept down toward the front lock.
    p('graphite',[[-42,37],[8,43],[46,58],[99,46],[122,30],[114,-9],[85,-22],[13,-12]],-10,5,9)
    p('ivory',[[-37,33],[10,31],[47,51],[91,39],[110,22],[104,-5],[78,-15],[21,-8]],3,10,8)
    p('petrol',[[19,23],[47,41],[79,33],[87,19],[70,0],[42,1]],9,12,7)
    for(let i=0;i<4;i++){
      const z=38+i*9,y=17-abs(i-1.5)*2
      p('lining',[[z-4,y+9],[z+1,y+11],[z+8,y-7],[z+3,y-9]],11,13,.92,1)
    }
    p('copper',[[-14,20],[6,21],[18,4],[-3,6]],9.5,11,3)
    // Recessed pressure relief valves behind the jaw.
    p('graphite',[[-117,82],[-87,100],[-56,45],[-23,29],[-20,4],[-66,5],[-104,26]],-18,-1,7)
    p('petrol',[[-108,81],[-89,92],[-61,47],[-48,25],[-69,15],[-95,34]],-2,1,6)
    for(let i=0;i<3;i++){
      const z=-93+5*i,y=63-11*i
      p('lining',[[z-3,y],[z+2,y+3],[z+16,y-6],[z+10,y-9]],.1,2.2,1.5,1)
    }
  }
}

function interfaces({plate}){
  const rear=(key,outline,...rest)=>plate(key,back,outline,...rest)
  rear('graphite',[[-98,147],[-44,161],[44,161],[98,147],[92,52],[67,13],[31,-5],[-31,-5],[-67,13],[-92,52]],-13,4,14,3)
  for(const s of sides){
    const wing=points=>points.map(([x,y])=>[s*x,y])
    rear('ivory',wing([[40,153],[88,144],[101,108],[81,48],[52,22],[37,45],[54,92]]),2,10,8,3)
    rear('petrol',wing([[81,136],[94,111],[70,62],[63,69],[71,108]]),9,11,4)
    rear('copper',wing([[74,61],[78,52],[60,34],[52,36]]),10,11.6,2)
    bolt(plate,back,s*65,125,10)
  }
  // Recessed backlight and heat exchanger. Readable from the chase camera.
  rear('petrol',[[-60,141],[-43,167],[43,167],[60,141],[50,53],[26,22],[-26,22],[-50,53]],2,12,13,3)
  rear('graphite',[[-56,143],[-37,161],[37,161],[56,143],[47,110],[32,101],[-32,101],[-47,110]],11,15,7)
  rear('lining',[[-48,137],[-33,151],[33,151],[48,137],[36,119],[-36,119]],14,17,6)
  rear('pulse',[[-20,140],[20,140],[17,132],[-17,132]],16.6,18,1.6)
  for(const s of sides){
    rear('pulse',[[s*41,143],[s*24,140],[s*21,132],[s*35,134]],16.6,18,1.6)
  }
  rear('copper',[[-13,125],[13,125],[10,122],[-10,122]],16,18,1)
  rear('lining',[[-42,100],[42,100],[37,56],[24,42],[-24,42],[-37,56]],11,14,6)
  for(let j=0;j<5;j++){
    const y=94-j*9,w=37-j*2.1
    rear(j===0?'copper':'graphite',[[-w,y],[0,y-4],[w,y],[w-3,y-6],[0,y-10],[-w+3,y-6]],13.5,18,1.8,1)
  }
  rear('alloy',[[-19,35],[19,35],[14,28],[-14,28]],11,13,2)
  const front=(key,outline,...rest)=>plate(key,chin,outline,...rest)
  front('graphite',[[-44,5],[44,5],[34,-26],[-34,-26]],-24,1.7,5)
  for(const s of sides){
    front('graphite',[[s*26,6],[s*82,41],[s*95,25],[s*76,-10],[s*26,-25]],-25,2,7)
    front('ivory',[[s*33,5],[s*63,19],[s*86,33],[s*89,19],[s*69,-5],[s*38,-19]],.6,6,6)
    front('copper',[[s*46,5],[s*68,17],[s*73,14],[s*49,0]],5,7,1.6)
  }
  front('petrol',[[-42,6],[-28,12],[28,12],[42,6],[30,-21],[-30,-21]],1,7,5)
  front('lining',[[-31,4],[31,4],[25,-14],[-25,-14]],6,8,4)
  front('alloy',[[-27,1],[27,1],[24,-4],[-24,-4]],7,9,1.3)
  front('pulse',[[-12,-8],[12,-8],[10,-11],[-10,-11]],8,9,1)
}

export function createHelmet(){
  const parts=workshop(finishes(),'Capacete equipado')
  pressureShell(parts)
  visor(parts)
  crown(parts)
  ears(parts)
  interfaces(parts)
  return parts.finish()
}
