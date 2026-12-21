// Modelled directly in the rig's bind space. The rubber, ceramic, copper
// and lamp finishes share a single draw call with per-vertex properties.
import {
  BufferGeometry, Color, Float32BufferAttribute, MathUtils,
  SkinnedMesh, Uint16BufferAttribute, Vector3,
} from 'three'
import {finish as suitMaterial} from './form.js'

const {lerp,clamp,smoothstep}=MathUtils
const tau=2*Math.PI
const signed=(x,n)=>Math.sign(x)*Math.pow(Math.abs(x),n)
const milk='#d2d0bc',rim='#a7ab9f',deep='#163941',petrol='#23515a'
const seam='#101c21',graphite='#243034',pad='#364449',copper='#bd6539',bronze='#824831'
const families={
  weave:[.74,.06,0],
  shell:[.38,.21,0],
  alloy:[.43,.66,0],
  lamp:[.27,.16,1.38],
}

// A section has a cyclic parameter u around the part, or an open span on
// a plate. Cross sections share normals. Flat end faces have their own rim.
function sections(model,skeleton){
  const xyz=[],rgb=[],index=[],joints=[],skin=[],finish=[]
  const palette=new Map()
  function build(side,material,hex,n,rows,point,weights,open=false){
    if(!palette.has(hex))palette.set(hex,new Color(hex))
    const color=palette.get(hex)
    const first=xyz.length/3
    const count=open?n+1:n
    function vertex(p,row){
      const [a,b=a,w=0]=weights(row,p)
      xyz.push(p.x,p.y-1.633,p.z)
      rgb.push(color.r,color.g,color.b)
      finish.push(...families[material])
      joints.push(a,b,0,0)
      skin.push(1-w,w,0,0)
    }
    const tri=(a,b,c)=>side>0?index.push(a,b,c):index.push(a,c,b)
    for(const row of rows)for(let j=0;j<count;j++)vertex(point(row,open?j/n:j*tau/n),row)
    for(let i=1;i<rows.length;i++)for(let j=0;j<n;j++){
      const a=first+(i-1)*count+j,b=first+(i-1)*count+(j+1)%count
      tri(a,b,a+count)
      tri(b,b+count,a+count)
    }
    if(open)return
    for(const end of [0,rows.length-1]){
      const row=rows[end],centre=new Vector3(),offset=xyz.length/3
      for(let j=0;j<count;j++){
        const p=point(row,j*tau/n)
        vertex(p,row)
        centre.add(p)
      }
      vertex(centre.multiplyScalar(1/count),row)
      for(let j=0;j<count;j++){
        const a=offset+j,b=offset+(j+1)%count
        if(end)tri(offset+count,a,b)
        else tri(offset+count,b,a)
      }
    }
  }
  function assemble(){
    const geo=new BufferGeometry()
    geo.setAttribute('position',new Float32BufferAttribute(xyz,3))
    geo.setAttribute('color',new Float32BufferAttribute(rgb,3))
    geo.setAttribute('finish',new Float32BufferAttribute(finish,3))
    geo.setAttribute('skinIndex',new Uint16BufferAttribute(joints,4))
    geo.setAttribute('skinWeight',new Float32BufferAttribute(skin,4))
    geo.setIndex(index)
    geo.computeVertexNormals()
    const mesh=new SkinnedMesh(geo,suitMaterial())
    mesh.name='Boots and gloves'
    mesh.castShadow=mesh.receiveShadow=true
    mesh.bind(skeleton)
    model.add(mesh)
  }
  return {build,assemble}
}

// A bevel is measured in the local parameters of a curved panel. Its
// outer edge returns into the underlying suit, leaving no floating rims.
function panel(draw,material,color,n,rows,point,weights,width=.08){
  draw(material,color,n,rows,([v,h],u)=>{
    const edge=smoothstep(Math.min(u,1-u),0,width)
    return point(u,v,lerp(-.0014,h,edge))
  },weights,true)
}

function profile(rows,y){
  let i=1
  while(i<rows.length-1&&rows[i][0]<y)i++
  const a=rows[i-1],b=rows[i]
  const t=clamp((y-a[0])/(b[0]-a[0]),0,1)
  return a.slice(1).map((v,k)=>lerp(v,b[k+1],t))
}

function boot(draw,side,foot,shin){
  // Heel and toe lengths are independent. Keep the outer heel narrower
  // than the ball and extend the toe box over the inside of the foot.
  const place=(x,y,z)=>new Vector3(side*(.123+x),y,z-.037)
  const weights=(_,p)=>[foot,shin,smoothstep(p.y,.111,.192)]
  const fixed=()=>[foot]
  const spring=z=>.015*smoothstep(z,.141,.218)+.007*(1-smoothstep(z,-.084,-.052))+
    .009*(1-smoothstep(Math.abs(z-.036),.002,.040))
  function ring(t,y,heel,toe,r,power,offset=0){
    const sin=signed(Math.sin(t),power),cos=signed(Math.cos(t),power)
    const z=lerp(-heel,toe,(1+cos)/2)+offset*cos
    const front=smoothstep(z,-.011,.129)
    const width=r*(.885+.115*front)
    const x=sin*(width+offset)-.005*front
    return place(x,y+spring(z)*(1-smoothstep(y,.042,.117)),z)
  }

  // Dual-density sole with a recessed arch, split tread and toe spring.
  const rubber=(row,t)=>ring(t,row[0],.083,.216,.070,.67,row[1])
  draw('weave',seam,32,[[.006,-.007],[.009,-.001],[.014,.001],[.024,.001],[.029,-.001]],rubber,fixed)
  draw('weave',pad,32,[[.026,-.002],[.028,.001],[.035,.001],[.037,-.002]],rubber,fixed)
  draw('alloy',bronze,32,[[.035,-.001],[.036,.0005],[.039,.0005],[.040,-.001]],rubber,fixed)
  const lugs=[[-.061,.045],[-.031,.058],[-.001,.058],[.027,.051],[.058,.059],
    [.088,.066],[.118,.068],[.148,.065],[.177,.058],[.200,.041]]
  for(const [i,[z0,w]] of lugs.entries())for(const flank of [-1,1]){
    const rows=[[0,-.003],[.002,0],[.012,0],[.015,-.002]]
    draw('weave',i%3===1?graphite:seam,10,rows,([y,b],t)=>{
      const dx=(w*.48+b)*signed(Math.sin(t),.44)
      const x=flank*w*.54+dx-.005*smoothstep(z0,0,.13)
      const z=z0+(.011+b*.6)*signed(Math.cos(t),.44)+flank*dx*(i<4?-.13:.13)
      // A slight crown lets the ball of the foot carry the weight on a
      // turn. Without it every tread would be an equally low pivot.
      const crown=.0022*((x+.009)/.07)**2+.00085*((z-.091)/.18)**2
      return place(x,y+spring(z)+crown,z)
    },fixed)
  }

  // Shell over an articulated pressure boot. The soft collar follows
  // the shin, allowing toe-off without tilting the cuff into the calf.
  const form=[
    [.036,.082,.212,.069,.68],[.045,.082,.215,.070,.68],
    [.063,.080,.211,.069,.70],[.076,.079,.202,.067,.72],
    [.089,.078,.173,.065,.75],[.098,.077,.137,.064,.79],
    [.109,.075,.106,.063,.82],[.124,.071,.087,.062,.86],
    [.145,.067,.081,.061,.88],[.162,.065,.079,.060,.91],
    [.179,.064,.080,.058,.95],[.195,.062,.079,.058,.95],[.210,.061,.077,.057,.98],
  ]
  const surface=(t,y,b=0)=>ring(t,y,...profile(form,y),b)
  draw('weave',deep,28,form,([y],t)=>surface(t,y),weights)
  const ridge=[[0,-.001],[.055,.002],[.14,.004],[.8,.004],[.95,.002],[1,-.001]]
  const toe=[[0,-.001],[.06,.004],[.15,.005],[.36,.005],[.55,.005],[.7,.005],[.83,.005],[.94,.003],[1,-.001]]
  panel(draw,'shell',milk,20,toe,(u,v,b)=>{
    const a=(u-.5)*2
    const y=lerp(.041,.093-.019*a*a+.003*a,v)
    return surface(a*(1.32-.22*v),y,b)
  },weights)
  // Dark instep bellows remain visible between shell and heel.
  for(const y of [.099,.111,.125,.139]){
    panel(draw,'weave',graphite,12,[[0,-.001],[.25,.003],[.68,.004],[1,-.001]],
      (u,v,b)=>surface((u-.5)*1.67,y+.007*v+.006*Math.abs(2*u-1),b),weights)
  }
  for(const flank of [-1,1]){
    panel(draw,'shell',rim,10,ridge,(u,v,b)=>{
      const a=flank>0?u:1-u
      return surface(flank*lerp(.97+.22*v,2.34+.19*v,a),.042+v*(.031+.035*a),b)
    },weights,.13)
  }
  // Rear counter with an exposed centre stay and lower graphite turnout.
  panel(draw,'shell',milk,18,ridge,(u,v,b)=>{
    const a=2*u-1
    return surface(Math.PI+a*(.97+.25*v),.043+v*(.11-.056*a*a),b)
  },weights)
  panel(draw,'weave',graphite,10,ridge,(u,v,b)=>surface(Math.PI+(u-.5)*.54,.043+.110*v,b+.004),weights,.15)
  panel(draw,'alloy',copper,8,ridge,(u,v,b)=>surface(Math.PI+(u-.5)*.205,.068+.072*v,b+.008),weights,.19)
  // A diagonal keeper rises toward the outer buckle. Layering it above
  // the bellows preserves the silhouette as the boot flexes.
  for(const [color,start,height,offset] of [[seam,.131,.027,.006],[petrol,.136,.016,.008]]){
    panel(draw,'weave',color,18,ridge,(u,v,b)=>surface(lerp(-1.52,1.65,u),start+.019*u+height*v,b+offset),weights)
  }
  const collar=(row,t)=>surface(t,row[0],row[1])
  draw('weave',seam,24,[[.163,-.001],[.168,.004],[.184,.005],[.190,.003]],collar,weights)
  draw('alloy',copper,24,[[.182,.004],[.184,.006],[.189,.006],[.191,.003]],collar,weights)
  draw('shell',milk,24,[[.189,.002],[.192,.006],[.204,.006],[.208,.003]],collar,weights)
  draw('weave',graphite,24,[[.206,.001],[.208,.003],[.213,.002],[.215,-.002]],collar,weights)
  // Recessed lateral pivot and inset lamp.
  const disc=([out,r],t)=>place(out,.132+r*Math.cos(t),.002+r*Math.sin(t))
  draw('weave',seam,18,[[.047,.029],[.060,.030],[.066,.026]],disc,weights)
  draw('alloy',copper,18,[[.064,.022],[.067,.024],[.069,.021]],disc,weights)
  draw('shell',deep,16,[[.068,.017],[.071,.017],[.072,.014]],disc,weights)
  draw('lamp','#71f8d4',12,[[.071,.006],[.073,.005]],disc,weights)
}

function finger(draw,hand,digit,bones,base){
  const {side,out}=hand
  const {points,name}=digit
  const lengths=points.slice(1).map((p,i)=>p.distanceTo(points[i]))
  const joins=[0,lengths[0],lengths[0]+lengths[1]]
  const end=joins[2]+lengths[2]
  const width={Thumb:.013,Index:.011,Middle:.0113,Ring:.0104,Little:.0092}[name]
  const weights=d=>{
    // Only the millimetres surrounding each joint blend with the
    // neighbouring bone. Keep the knuckle plates rigid at full grip.
    for(let j=0;j<3;j++){
      const h=d-joins[j]
      if(h<.006)return [j?bones[j-1]:base,bones[j],smoothstep(h,-.006,.006)]
    }
    return [bones[2]]
  }
  const axes=points.slice(1).map((p,i)=>p.clone().sub(points[i]).normalize())
  const dorsals=axes.map(a=>out.clone().addScaledVector(a,-out.dot(a)).normalize())
  const lateral=axes.map((a,i)=>a.clone().cross(dorsals[i]).multiplyScalar(side))
  const at=(d,t,r)=>{
    const j=d<joins[1]?0:d<joins[2]?1:2
    return points[j].clone().addScaledVector(axes[j],d-joins[j])
      .addScaledVector(dorsals[j],Math.cos(t)*r)
      .addScaledVector(lateral[j],Math.sin(t)*r*.91)
  }
  const a=joins[1],b=joins[2]
  const tube=[
    [-.006,.74],[0,1.02],[.005,1.03],[a-.006,.9],[a-.003,.94],[a,1],
    [a+.005,.92],[b-.004,.83],[b,.89],[b+.004,.82],
    [end-.007,.79],[end-.003,.68],[end,.42],[end+.001,.17],
  ]
  draw('weave',graphite,10,tube,([d,r],t)=>at(d,t,width*r),([d])=>weights(d))
  // Dorsal armour stops short of each flexible hinge. Narrow raised
  // fingertip pads wrap all the way around to the contact side.
  for(const [i,start,stop,r] of [[0,.001,a-.004,1.08],[1,a+.004,b-.003,.96]]){
    const rows=[[0,-.001],[.17,.0007],[.36,.001],[.8,.0007],[1,-.001]]
    const distance=v=>lerp(start,stop,v)
    panel(draw,i?'weave':'shell',i?petrol:milk,6,rows,(u,v,bias)=>
      at(distance(v),(u-.5)*2.35,width*r+bias),([v])=>weights(distance(v)),.18)
  }
  draw('weave',seam,10,[[end-.012,.83],[end-.009,.91],[end-.005,.87],[end-.001,.68],[end+.001,.42],[end+.002,.20]],
    ([d,r],t)=>at(d,t,width*r),()=>[bones[2]])
}

function glove(draw,hand,index){
  const {point,side}=hand
  const wrist=index('Hand'),arm=index('Forearm')
  // The cuff overlaps the sleeve and the back of the hand. Back and
  // palm occupy different depths to leave space for the folded thumb.
  const cross=[
    [-.027,0,.040,.031],[-.012,0,.042,.033],[.004,0,.040,.030],
    [.024,.002,.042,.026],[.042,.003,.045,.023],[.063,0,.046,.022],
    [.074,.001,.045,.019],[.082,.003,.041,.015],[.088,.008,.032,.010],
  ]
  const surface=(t,d,bias=0)=>{
    const [mid,w,r]=profile(cross,d)
    const o=signed(Math.cos(t),.81),f=signed(Math.sin(t),.81)
    const thumbPad=.005*smoothstep(f,0,.66)*(1-smoothstep(Math.abs(d-.034),.010,.03))
    return point(d,mid+f*(w+bias),o*(r+bias+(o<0?thumbPad:0)))
  }
  const seal=d=>[arm,wrist,smoothstep(d,-.022,.019)]
  const weights=([d])=>seal(d)
  const onHand=()=>[wrist]
  const band=([d,b],t)=>surface(t,d,b)
  draw('weave',deep,20,cross,([d],t)=>surface(t,d),weights)
  draw('weave',seam,20,[[-.028,0],[-.025,.004],[-.014,.005],[.010,.005],[.015,.002]],band,weights)
  draw('alloy',copper,20,[[-.025,.003],[-.023,.005],[-.019,.005],[-.017,.004]],band,weights)
  draw('shell',rim,20,[[-.015,.004],[-.012,.007],[.001,.007],[.004,.004]],band,weights)
  const tile=[[0,-.001],[.08,.001],[.23,.003],[.72,.003],[.94,.001],[1,-.001]]
  panel(draw,'shell',deep,12,tile,(u,v,b)=>surface((u-.5)*1.2,-.015+.019*v,b+.007),
    ([v])=>seal(-.015+.019*v),.16)
  panel(draw,'lamp','#71f8d4',8,tile,(u,v,b)=>surface((u-.5)*.61,-.008+.005*v,b+.010),
    ([v])=>seal(-.008+.005*v),.15)
  // Flexible centre of the palm and raised impact pad on the outer edge.
  panel(draw,'weave',graphite,14,tile,(u,v,b)=>surface(Math.PI+(u-.5)*2.02,.019+.050*v,b),onHand)
  panel(draw,'weave',pad,8,tile,(u,v,b)=>surface(-1.84+.95*u,.023+.039*v,b+.001),onHand,.15)
  panel(draw,'shell',milk,14,tile,(u,v,b)=>{
    const a=u*2-1
    return surface(a*(.92+.19*v),.017+.050*v+.006*a*(1-v)-.006*a*a*v,b)
  },onHand)
  panel(draw,'alloy',copper,8,tile,(u,v,b)=>surface(-.55+.27*u+.04*v,.023+.032*v,b+.003),onHand,.18)
  for(const digit of hand.digits){
    const joints=[1,2,3].map(i=>index(digit.name+'0'+i))
    finger(draw,hand,digit,joints,wrist)
  }
}

export function addExtremities(model,bones,skeleton,hands){
  const {build,assemble}=sections(model,skeleton)
  const indices=new Map(skeleton.bones.map((bone,i)=>[bone,i]))
  for(const hand of hands){
    const side=hand.side
    const index=name=>indices.get(bones[name+(side>0?'L':'R')])
    const draw=build.bind(null,side)
    boot(draw,side,index('Foot'),index('Shin'))
    glove(draw,hand,index)
  }
  assemble()
}
