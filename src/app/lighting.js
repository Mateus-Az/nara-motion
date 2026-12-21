import * as T from 'three'

// Two broad studio windows and a strip light for the visor and metal trims.
// Values are scene-linear, filtered by three's own environment prefilter.
function softboxes(){
  const w=256,h=w/2,rgba=new Uint16Array(w*h*4)
  const box=(x,y,dx,dy)=>Math.exp(-((x/dx)**10+(y/dy)**10))
  for(let row=0;row<h;row++){
    const y=Math.PI*((row+.5)/h-.5)
    for(let column=0;column<w;column++){
      const x=2*Math.PI*((column+.5)/w-.5)
      const key=6*box(x-2.26,y-.58,.46,.21)
      const edge=5*box(x-.45,y-.10,.09,.55)+8*box(x+1.5,y-.48,.5,.18)
      const ambient=.12+.35*Math.max(0,Math.sin(y))
      const at=4*(row*w+column)
      rgba[at]=T.DataUtils.toHalfFloat(ambient+key+.86*edge)
      rgba[at+1]=T.DataUtils.toHalfFloat(1.05*ambient+.98*key+.95*edge)
      rgba[at+2]=T.DataUtils.toHalfFloat(1.1*ambient+.94*key+edge)
      rgba[at+3]=T.DataUtils.toHalfFloat(1)
    }
  }
  const texture=new T.DataTexture(rgba,w,h,T.RGBAFormat,T.HalfFloatType)
  texture.mapping=T.EquirectangularReflectionMapping
  texture.magFilter=texture.minFilter=T.LinearFilter
  texture.needsUpdate=true
  return texture
}

export function lighting(scene){
  scene.environment=softboxes()
  scene.environmentIntensity=.54
  scene.add(new T.HemisphereLight(0xe4e9ec,0x8c8782,.68))
  function lamp(color,power,x,y,z){
    const light=new T.DirectionalLight(color,power)
    light.position.set(x,y,z)
    scene.add(light)
    return light
  }
  const key=lamp(0xfff1e2,2.65,-2.7,5.1,4.2)
  key.castShadow=true
  key.shadow.mapSize.set(2048,2048)
  key.target.position.y=.78
  scene.add(key.target)
  key.shadow.camera=new T.OrthographicCamera(-1.9,1.9,1.9,-1.9,.1,11)
  key.shadow.normalBias=.004
  key.shadow.bias=-.00022
  key.shadow.radius=3
  lamp(0xdde8ee,1.02,3.5,2.5,2.5)
  lamp(0xdfe8ea,2.6,1.6,2.25,-2.4)
  lamp(0xf0d6c0,1.1,-2.4,1,-2.8)
  return key
}
