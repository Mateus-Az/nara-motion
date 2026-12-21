// The surface modeller of the suit. Measurements in millimetres above the deck.
// Each stitch receives local bone weights. All patches end up in one skin.
import * as T from 'three'
export const {sin,cos,abs,pow,exp,PI}=Math
export const tau=PI*2
export const {lerp,smoothstep,clamp}=T.MathUtils
export const sm=(a,b,t)=>a<b?smoothstep(t,a,b):1-smoothstep(t,b,a)
export const bell=(x,w)=>exp(-(x*x)/(w*w))
const signed=(a,n)=>Math.sign(a)*pow(abs(a),n)
export const vec=(...p)=>new T.Vector3(...p)
export const paint=(hex,r=.5,m=.1,e=0)=>[...new T.Color(hex).toArray(),r,m,e]
export const tint=(a,f)=>[a[0]*f,a[1]*f,a[2]*f,...a.slice(3)]
export const mix=(a,b,f)=>a.map((x,i)=>lerp(x,b[i],f))
export const ivory=paint(0xd4d2bf,.34,.31)
export const pearl=paint(0xa8af9f,.48,.29)
export const rust=paint(0xbf6736,.39,.49)
export const gold=paint(0xffb262,.37,.52)
export const blue=paint(0x20515b,.69,.06)
export const petrol=paint(0x143a42,.68,.05)
export const cloth=paint(0x1b2d32,.77,.02)
export const mesh=paint(0x112025,.82,.025)
export const lining=paint(0x080f12,.69,.02)
export const coal=paint(0x16242b,.43,.51)
export const steel=paint(0x546268,.4,.76)
export const silver=paint(0xbcc5c0,.29,.79)
export const light=paint(0x69ffdc,.25,.28,1.45)
export const alert=paint(0xff843d,.32,.23,1.17)
const call=(f,...args)=>typeof f==='function'?f(...args):f

// Cubic radial loft over non-uniform sections. Front and back depths are
// independent so back, abdomen, calves and shins can have distinct profiles.
// Rows: descending height, half-width, anterior depth, posterior depth,
// centre x and z, superellipse exponent. The optional frame orients sleeves.
export function profile(rows,frame=null){
  const keys=rows.map(([h,w,f,b=f,x=0,z=0,n=2])=>[h,w,f,b,x,z,2/n])
  const end=keys.length-1
  function sample(a,h,d=0){
    let i=0
    while(i<end-1&&h<keys[i+1][0])i++
    const q=keys[Math.max(0,i-1)],r=keys[i],s=keys[i+1],p=keys[Math.min(end,i+2)]
    const span=r[0]-s[0],u=clamp((r[0]-h)/span,0,1)
    const fade=u*u*(3-2*u),left=u*(1-u)*(1-u)*span/(q[0]-s[0]),right=u*u*(u-1)*span/(r[0]-p[0])
    const f=k=>lerp(r[k],s[k],fade)+(s[k]-q[k])*left+(p[k]-r[k])*right
    const ca=cos(a),sa=sin(a),n=f(6)
    const x=f(4)+(f(1)+d)*signed(sa,n)
    const z=f(5)+(f(ca>=0?2:3)+d)*signed(ca,n)
    return frame?frame(x,h,z):vec(x,h,z)
  }
  return sample
}

// In this frame y runs from wrist to shoulder, x across, z forward.
export function axis(start,end){
  const origin=vec(...start)
  const y=origin.clone().sub(vec(...end)),length=y.length()
  y.normalize()
  const x=vec().crossVectors(y,vec(0,0,1)).normalize(),z=vec().crossVectors(x,y)
  const frame=(u,v,w)=>origin.clone().addScaledVector(x,u).addScaledVector(y,v).addScaledVector(z,w)
  return Object.assign(frame,{x,y,z,origin,span:length})
}

export function finish(){
  const m=new T.MeshStandardMaterial({vertexColors:true,metalness:.1,roughness:.64})
  m.name='Membrane, canvas and ceramic'
  m.customProgramCacheKey=()=> 'suit-surface'
  m.onBeforeCompile=s=>{
    s.vertexShader='attribute vec3 finish; varying vec3 vFinish; varying vec3 vBind;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vFinish=finish;
      vBind=position*1000.;
    `)
    s.fragmentShader=`
      varying vec3 vFinish;
      varying vec3 vBind;
      float speck(vec3 x){
        x=fract(x*.1031);
        x+=dot(x,x.yxz+31.13);
        return fract((x.x+x.y)*x.z);
      }
    `+s.fragmentShader.replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      float fabric=smoothstep(.53,.71,vFinish.x);
      vec2 fibre=vec2(vBind.x+vBind.z*.75,vBind.y-vBind.z*.32);
      float aa=max(length(dFdx(fibre)),length(dFdy(fibre)));
      float warp=sin(1.68*(fibre.x+fibre.y))*sin(1.68*(fibre.x-fibre.y))*(1.-smoothstep(.48,1.94,aa));
      float threads=abs(fract(.063*fibre.x)-.5)+abs(fract(.063*fibre.y)-.5);
      float dobby=smoothstep(.84,.95,threads)*(1.-smoothstep(2.,5.,aa));
      float worn=(speck(floor(vBind*.43))-.5)*(1.-smoothstep(.6,4.,aa));
      diffuseColor.rgb*=1.+fabric*(.09*warp-.16*dobby)+worn*.09;
      roughnessFactor=vFinish.x-.044*warp*fabric+.068*worn;
      metalnessFactor=vFinish.y;
    `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      totalEmissiveRadiance+=diffuseColor.rgb*vFinish.z;
    `)
  }
  return m
}

// The tailor works on surfaces in bind space. Skin weights are shared between
// clothing, trim and their fasteners, including seams crossing a moving joint.
export function atelier({model,skeleton}) {
  const xyz=[],index=[],color=[],joints=[],weights=[],properties=[]
  const boneIndex=new Map(skeleton.bones.map((b,i)=>[b.name,i]))
  const skin=(p,bind)=>{
    const r=call(bind,p)
    const [a,b=a,f=0]=typeof r==='string'?[r]:r
    if(!boneIndex.has(a)||!boneIndex.has(b))throw Error('Missing joint '+a+' / '+b)
    joints.push(boneIndex.get(a),boneIndex.get(b),0,0)
    weights.push(1-f,f,0,0)
  }
  function vertex(p,material,bind){
    xyz.push(p.x*.001,(p.y-1633)*.001,p.z*.001)
    color.push(material[0],material[1],material[2])
    properties.push(material[3],material[4],material[5])
    skin(p,bind)
  }
  function patch(U,V,map,material,bind,{loop=false,flip=false}={}){
    const first=xyz.length/3,cols=loop?U:U+1
    for(let i=0;i<=V;i++)for(let j=0;j<cols;j++){
      const u=j/U,v=i/V,p=map(u,v)
      vertex(p,call(material,u,v,p),bind)
      if(i===0)continue
      const a=first+(i-1)*cols+j,b=first+(i-1)*cols+(j+1)%cols
      const c=b+cols,d=a+cols
      if(flip)index.push(a,b,d,b,c,d)
      else index.push(a,d,b,b,d,c)
    }
  }
  // A full revolution between two variable section lines.
  function wrap(at,hi,lo,mat,bind,{side=32,n=6,r=0}={}){
    patch(side,n,(u,v)=>{
      const a=u*tau,h=lerp(call(hi,a),call(lo,a),v)
      return at(a,h,call(r,a,v,h))
    },mat,bind,{loop:true})
  }
  function rib(at,center,width,depth,mat,bind,base=0,side=28){
    wrap(at,a=>call(center,a)+width/2,a=>call(center,a)-width/2,mat,bind,
      {side,n:4,r:(a,v,h)=>call(base,a,h)+depth*[0,.94,1,.94,0][Math.round(v*4)]})
  }
  // A moulded patch with a rolled edge. Allow left and right borders to
  // follow arbitrary paths along a sleeve, trouser leg or chest.
  function pad(at,hi,lo,left,right,r,mat,bind,{side=10,n=10,base=0,lip=0}={}){
    patch(side+2,n+2,(x,y)=>{

      const u=clamp((x*(side+2)-.92)/(side+.16),0,1)
      const v=clamp((y*(n+2)-.92)/(n+.16),0,1)
      const a=lerp(call(left,v),call(right,v),u)
      const h=lerp(call(hi,u,a),call(lo,u,a),v)
      const edge=x===0||y===0||x===1||y===1
      const dist=Math.min(u,1-u,v,1-v)
      const bevel=lerp(.83,1,sm(.0,.12,dist))
      return at(a,h,call(base,u,v,a,h)+(edge?lip:call(r,u,v,a,h)*bevel))
    },mat,bind,{flip:call(left,.5)>call(right,.5)})
  }
  function append(g,mat,bind,transform=null){
    const offset=xyz.length/3,attr=g.getAttribute('position')
    for(let i=0;i<attr.count;i++){
      const p=vec().fromBufferAttribute(attr,i)
      if(transform)transform(p)
      vertex(p,call(mat,p),bind)
    }
    if(g.index)for(const i of g.index.array)index.push(i+offset)
    else for(let i=0;i<attr.count;i++)index.push(offset+i)
    g.dispose()
  }
  function cord(path,r,mat,bind,n=12,m=5,loop=false){
    const points=Array.isArray(path)?path:Array.from({length:n+(loop?0:1)},(_,i)=>path(i/n))
    const spline=new T.CatmullRomCurve3(points,loop)
    append(new T.TubeGeometry(spline,n,r,m,loop),mat,bind)
  }
  function assemble(name,material=finish()){
    const g=new T.BufferGeometry()
    for(const [k,values,size] of [['position',xyz,3],['color',color,3],['finish',properties,3],['skinWeight',weights,4]])
      g.setAttribute(k,new T.Float32BufferAttribute(values,size))
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4))
    g.setIndex(index)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    const skin=new T.SkinnedMesh(g,material)
    skin.name=name
    skin.frustumCulled=false
    skin.bind(skeleton)
    model.add(skin)
    return skin
  }
  return {patch,wrap,rib,pad,append,cord,assemble}
}
