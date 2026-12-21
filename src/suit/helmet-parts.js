import * as T from 'three'

const {sin,cos,abs}=Math
const tau=2*Math.PI

// Rings may have arbitrary outlines. A terminal point is shared by the fan
// instead of collapsing a last ring into zero-area triangles.
export function workshop(materials,name,unit=.001){
  const bins={}
  for(const key in materials)bins[key]={p:[],t:[],c:[]}
  function loft(key,n,rows,point,dir=1,loop=true,pole=null){
    const {p,t,c}=bins[key],base=p.length/3,step=loop?n:n+1
    function vertex([x,y,z,tone=1]){
      p.push(x*unit,y*unit,z*unit)
      c.push(tone,tone,tone)
    }
    function triangle(a,b,d){
      if(dir>0)t.push(a,b,d)
      else t.push(a,d,b)
    }
    for(let j=0;j<rows;j++){
      for(let i=0;i<step;i++)vertex(point(i/n,j,i))
      if(j===0)continue
      for(let i=0;i<n;i++){
        const a=base+(j-1)*step+i,b=base+(j-1)*step+(i+1)%step
        triangle(a,b,a+step)
        triangle(a+step,b,b+step)
      }
    }
    if(pole){
      const center=p.length/3
      vertex(pole)
      for(let i=0;i<n;i++)triangle(center-step+i,center-step+(i+1)%step,center)
    }
  }
  // Rounded polygon on a curved surface. Bevels are built in the local
  // tangent plane so narrow shutters and wide armour have the same edge size.
  function plate(key,map,outline,base,top,r=2,steps=2){
    const rim=[]
    let area=0,cx=0,cy=0
    const count=outline.length
    for(let i=0;i<count;i++){
      const [x,y]=outline[i],a=outline[(i+count-1)%count],b=outline[(i+1)%count]
      area+=x*b[1]-y*b[0]
      cx+=x/count;cy+=y/count
      const s=Math.min(.43,r/Math.hypot(a[0]-x,a[1]-y))
      const t=Math.min(.43,r/Math.hypot(b[0]-x,b[1]-y))
      for(let k=0;k<=steps;k++){
        const f=k/steps,u=(1-f)**2*s,v=f*f*t
        rim.push([x+u*(a[0]-x)+v*(b[0]-x),y+u*(a[1]-y)+v*(b[1]-y)])
      }
    }
    const bevel=Math.min(.42*(top-base),r*.55)
    let spanX=.01,spanY=.01
    for(const [x,y] of rim){spanX=Math.max(spanX,abs(x-cx));spanY=Math.max(spanY,abs(y-cy))}
    const rings=[[0,base,.58],[0,top-bevel,.84],[.32,top-.24*bevel,1.06],[1,top,1]]
    if(Math.max(spanX,spanY)>25)rings.push([1.25,top,1,.57])
    loft(key,rim.length,rings.length,(_,j,i)=>{
      const [d,h,tone,f=1]=rings[j],[x,y]=rim[i]
      return [...map(cx+(x-cx)*(1-d*bevel/spanX)*f,cy+(y-cy)*(1-d*bevel/spanY)*f,h),tone]
    },Math.sign(area)*map.dir,true,map(cx,cy,top))
  }
  function finish(){
    const group=new T.Group()
    group.name=name
    for(const [key,{p,t,c}] of Object.entries(bins)){
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(p,3))
      g.setAttribute('color',new T.Float32BufferAttribute(c,3))
      g.setIndex(t)
      g.computeVertexNormals()
      g.computeBoundingSphere()
      const mesh=new T.Mesh(g,materials[key])
      mesh.name=materials[key].name
      group.add(mesh)
    }
    return group
  }
  return {loft,plate,finish}
}

export function bolt(plate,map,x,y,h,r=3.1){
  const ring=scale=>Array.from({length:6},(_,i)=>[x+r*scale*sin(tau*i/6),y+r*scale*cos(tau*i/6)])
  plate('alloy',map,ring(1),h-.35,h+1,.52,1)
  plate('lining',map,ring(.46),h+.94,h+1.15,.22,1)
}
