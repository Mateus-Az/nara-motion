import * as T from 'three'

// Sketches use millimetres. Merge by finish, retaining colour on each vertex.
const axes={
  x:(z,y,x)=>[x,y,z],
  y:(z,x,y)=>[x,y,z],
  z:(x,y,z)=>[x,y,z],
}
const graphite=0x303b43,oxide=0xb97048,ivory=0xe5dbc6
const finishes={
  shell:[.19,.34], lining:[.08,.68], frame:[.52,.40], metal:[.81,.30],
  coil:[.32,.24,0x45fbe7], port:[.47,.20,0x2fe4d3], meter:[.17,.26,0x46ffe8]
}
export const palette={
  graphite,oxide,ivory,black:0x10191e,ink:0x1a242b,teal:0x20444a,
  rim:0x819499,brass:0xd59a65,chalk:0xf3e7d1,cold:0x8effeb
}
export function craft(){
  const bins={},colors=new Map()
  for(const [name,[metalness,roughness,emissive]] of Object.entries(finishes)){
    const mat=new T.MeshStandardMaterial({
      name:'carbine_'+name,vertexColors:true,metalness,roughness,
      emissive:emissive??0,emissiveIntensity:emissive?1:0
    })
    bins[name]={mat,pos:[],indices:[],col:[]}
  }
  function paint(part,tint){
    const bin=bins[part]
    if(!colors.has(tint))colors.set(tint,new T.Color(tint))
    const {r,g,b}=colors.get(tint)
    function point(p,light=1){
      const id=bin.pos.length/3
      bin.pos.push(p[0]*.001,p[1]*.001,p[2]*.001)
      bin.col.push(light*r,light*g,light*b)
      return id
    }
    const tri=(a,b,c,flip=false)=>bin.indices.push(a,flip?c:b,flip?b:c)
    function join(ids,next,flip=false,loop=true){
      for(let i=0;i<ids.length-(loop?0:1);i++){
        const j=(i+1)%ids.length
        tri(ids[i],ids[j],next[i],flip)
        tri(next[i],ids[j],next[j],flip)
      }
    }
    return {point,tri,join}
  }
  // A closed armoured panel, including the reverse face. Quadratic fillets
  // soften the silhouette. The bevels meet a separate flat cap at both ends.
  function panel(part,tint,outline,start,end,r=3,b=1.15,axis='x',steps=2){
    const {point,tri,join}=paint(part,tint)
    const map=axes[axis],flip=axis==='x'
    const lo=Math.min(start,end),hi=Math.max(start,end)
    const shape=outline.map(v=>new T.Vector2(...v))
    if(T.ShapeUtils.isClockWise(shape))shape.reverse()
    const rim=[],n=shape.length
    for(let i=0;i<n;i++){
      const p=shape[i],a=shape[(i+n-1)%n],z=shape[(i+1)%n]
      if(!r){rim.push(p);continue}
      const d=Math.min(r,p.distanceTo(a)*.43,p.distanceTo(z)*.43)
      const u=a.clone().sub(p).setLength(d),v=z.clone().sub(p).setLength(d)
      for(let j=0;j<=steps;j++){
        const t=j/steps
        rim.push(p.clone().addScaledVector(u,(1-t)**2).addScaledVector(v,t*t))
      }
    }
    const bevel=Math.min(b,(hi-lo)*.36)
    const inset=rim.map((p,i)=>{
      const prev=rim[(i+rim.length-1)%rim.length],next=rim[(i+1)%rim.length]
      const a=p.clone().sub(prev).normalize(),v=next.clone().sub(p).normalize()
      const m=a.clone().add(v).normalize()
      const amount=Math.min(bevel,r?r*.30:bevel)/Math.max(.45,a.dot(m))
      return new T.Vector2(-m.y,m.x).multiplyScalar(amount)
    })
    // An acute corner can be narrower than the nominal bevel. Limit the
    // contraction before it reverses an edge on either of the flat caps.
    let scale=1
    for(let i=0;i<rim.length;i++){
      const j=(i+1)%rim.length,edge=rim[j].clone().sub(rim[i])
      const loss=inset[i].clone().sub(inset[j]).dot(edge)
      if(loss>0)scale=Math.min(scale,.82*edge.lengthSq()/loss)
    }
    if(scale<1)for(const offset of inset)offset.multiplyScalar(scale)
    const ring=(h,f,tone)=>rim.map(({x,y},i)=>point(map(x+inset[i].x*f,y+inset[i].y*f,h),tone))
    const cap=rim.map((p,i)=>p.clone().addScaledVector(inset[i],bevel?1:0))
    const faces=T.ShapeUtils.triangulateShape(cap,[])
    for(const top of [false,true]){
      const v=ring(top?hi:lo,bevel?1:0,1)
      for(const [a,b,c] of faces)tri(v[a],v[b],v[c],flip!==!top)
    }
    const rows=bevel?[[lo,1,1],[lo+bevel,0,.84],[hi-bevel,0,.84],[hi,1,1]]:[[lo,0,.84],[hi,0,.84]]
    let prev
    for(const row of rows){
      const ids=ring(...row)
      if(prev)join(prev,ids,flip)
      prev=ids
    }
  }
  // Profile in axial distance / radius, swept around an arbitrary socket.
  // A return along the bore leaves the muzzle and the optic genuinely open.
  function revolve(part,tint,profile,n=28,cx=0,cy=105,axis='z',offset=0){
    const {point,join,tri}=paint(part,tint),map=axes[axis],flip=axis==='x'
    const ring=(d,r,l=1)=>Array.from({length:n},(_,i)=>{
      const a=Math.PI*2*i/n+offset
      return point(map(cx+r*Math.cos(a),cy+r*Math.sin(a),d),l)
    })
    let prev,center
    for(const [d,r,l] of profile){
      if(r===0){
        center=point(map(cx,cy,d),l)
        if(prev)for(let i=0;i<n;i++)tri(prev[i],prev[(i+1)%n],center,flip)
        prev=null
      }else{
        const ids=ring(d,r,l)
        if(prev)join(prev,ids,flip)
        else if(center!==undefined)for(let i=0;i<n;i++)tri(ids[i],center,ids[(i+1)%n],flip)
        prev=ids
      }
    }
  }
  function finish(){
    const root=new T.Group()
    root.name='Pulse carbine'
    for(const {mat,pos,indices,col} of Object.values(bins)){
      if(!indices.length){mat.dispose();continue}
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
      g.setAttribute('color',new T.Float32BufferAttribute(col,3))
      g.setIndex(indices)
      g.computeVertexNormals()
      g.computeBoundingSphere()
      const mesh=new T.Mesh(g,mat)
      mesh.name=mat.name
      root.add(mesh)
    }
    return root
  }
  return {panel,revolve,finish,bins}
}
