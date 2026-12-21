import * as T from 'three'

// One dynamic draw, including the translucent particulate cloud. RGB is
// additive for light, premultiplied for dust. No separate bloom or light pass.
const vertexShader = /* glsl */`
  attribute vec3 pulse;
  uniform bool mainPass;
  varying vec2 st;
  varying vec3 fx;
  void main() {
    st = uv;
    fx = pulse;
    gl_Position = mainPass ? projectionMatrix * modelViewMatrix * vec4(position,1.) : vec4(2.,2.,2.,1.);
  }
`
const fragmentShader = /* glsl */`
  varying vec2 st;
  varying vec3 fx;
  const vec3 aqua = vec3(.018,1.33,1.03);
  const vec3 ice = vec3(2.15,2.8,2.73);
  void main() {
    float t = fx.z;
    vec3 color;
    float alpha = 0.;
    if (fx.x < .5) {
      float u = (st.x + 1.) * .5;
      float r = abs(st.y);
      float core = 1. - smoothstep(.085,.225,r);
      float front = exp(-48.*abs(u - min(1.,.13 + t*24.)));
      float shimmer = .92 + .08*cos(u*48. - t*135.);
      float edge = 1. - smoothstep(.76,1.,r);
      color = edge * (core*ice*(.78+front) + aqua*exp(-5.3*r*r)*shimmer);
    } else if (fx.x < 1.5) {
      float r = length(st);
      float star = exp(-abs(st.x*st.y)*47.) * (1.-smoothstep(.04,.89,r));
      color = ice*exp(-36.*r*r) + aqua*(exp(-5.6*r*r) + .4*star);
    } else if (fx.x < 2.5) {
      float e = (1.-smoothstep(.1,1.,abs(st.y))) * smoothstep(-1.,.45,st.x);
      color = mix(aqua,ice,smoothstep(.22,.9,st.x))*e*(1.-smoothstep(.79,1.,st.x));
    } else {
      float r = length(st) + .061*sin(st.x*8. + t*7.)*cos(st.y*11. + t*3.);
      alpha = (1.-smoothstep(.03,1.,r))*fx.y;
      color = (fx.x < 3.5 ? vec3(.19,.26,.28) : vec3(.43,.236,.114))*alpha;
    }
    gl_FragColor = vec4(fx.x < 2.5 ? color * fx.y : color, alpha);
  }
`

const vec = () => new T.Vector3()
const shots = 7, sparks = 10, dust = 4
const quads = shots * (3 + sparks + dust)
const life = .46
const clamp = T.MathUtils.clamp

function slot() {
  return {
    age:life, start:vec(), end:vec(), direction:vec(), normal:vec(), hit:false, clipped:false,
    flecks:Array.from({length:sparks+dust},() => ({ v:vec(), life:0, size:0 }))
  }
}

export function createPulseEffects(scene, camera) {
  const pool = Array.from({length:shots},slot)
  const geometry = new T.BufferGeometry(), indices = new Uint16Array(quads*6)
  const attr = (name,n) => {
    const data = new T.BufferAttribute(new Float32Array(quads*4*n), n).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(name,data)
    return data
  }
  const positions = attr('position',3), uv = attr('uv',2), params = attr('pulse',3)
  for (let i=0; i<quads; i++) {
    const j=i*4
    uv.setXY(j,-1,-1); uv.setXY(j+1,1,-1); uv.setXY(j+2,1,1); uv.setXY(j+3,-1,1)
    indices.set([j,j+1,j+2,j,j+2,j+3],i*6)
  }
  geometry.setIndex(new T.BufferAttribute(indices,1))
  const mainPass = { value:true }
  const mat = new T.ShaderMaterial({
    uniforms:{mainPass}, vertexShader, fragmentShader,
    transparent:true, depthWrite:false, depthTest:true,
    side:T.DoubleSide, blending:T.CustomBlending, blendSrc:T.OneFactor,
    blendDst:T.OneMinusSrcAlphaFactor, blendEquation:T.AddEquation
  })
  mat.forceSinglePass = true
  mat.allowOverride = false
  const mesh = new T.Mesh(geometry, mat)
  mesh.name = 'Pulse trails'
  mesh.frustumCulled = false
  mesh.renderOrder = 12
  mesh.onBeforeRender = (_renderer,_scene,view) => {
    mainPass.value = view === camera && !scene.overrideMaterial
    mat.uniformsNeedUpdate = true
  }

  const right=vec(), up=vec(), eye=vec(), across=vec(), toEye=vec(), center=vec(), tail=vec(), axis=vec()
  let cursor=0, count=0
  function quad(a,b,side,w1,w2,kind,energy,t) {
    const i=count++*4
    positions.setXYZ(i,   a.x-side.x*w1,a.y-side.y*w1,a.z-side.z*w1)
    positions.setXYZ(i+1, b.x-side.x*w2,b.y-side.y*w2,b.z-side.z*w2)
    positions.setXYZ(i+2, b.x+side.x*w2,b.y+side.y*w2,b.z+side.z*w2)
    positions.setXYZ(i+3, a.x+side.x*w1,a.y+side.y*w1,a.z+side.z*w1)
    for (let j=i; j<i+4; j++) params.setXYZ(j,kind,energy,t)
  }
  const l=vec(), r=vec()
  function sprite(pos,width,height,kind,energy,t) {
    l.copy(pos).addScaledVector(right,-width)
    r.copy(pos).addScaledVector(right,width)
    quad(l,r,up,height,height,kind,energy,t)
  }
  function streak(a,b,v,w,h,kind,energy,t) {
    across.crossVectors(v,toEye.subVectors(eye,a))
    if (across.lengthSq()<1e-10) across.copy(right)
    else across.normalize()
    quad(a,b,across,w,h,kind,energy,t)
  }
  function draw(s) {
    const t=s.age
    if (!s.clipped && t < .131) {
      const k=1-t/.131
      const endWidth=clamp(.022+.002*eye.distanceTo(s.end),.025,.34)
      streak(s.start,s.end,s.direction,.031*k+.008,endWidth*(.68+.32*k),0,1.26*k*k,t)
      if (t<.085) {
        const g=1-t/.085
        sprite(s.start,.077+.055*g,.047+.034*g,1,1.35*g*g,t)
      }
    }
    if (!s.hit) return
    if (t<.145) {
      const g=1-t/.145
      const size=clamp(.138+.002*eye.distanceTo(s.end),.14,.43)
      sprite(center.copy(s.end).addScaledVector(s.normal,.022),size,size*.85,1,1.72*g*g,t)
    }
    for (let i=0; i<s.flecks.length; i++) {
      const f=s.flecks[i]
      if (t>=f.life) continue
      const k=t/f.life, strength=1-k
      center.copy(s.end).addScaledVector(s.normal,.012).addScaledVector(f.v,t*(1-.4*k))
      if (i<sparks) {
        center.y-=3.55*t*t
        axis.copy(f.v).multiplyScalar(1-.8*k)
        axis.y-=7.1*t
        tail.copy(center).addScaledVector(axis,-Math.min(.018,t+.002))
        streak(tail,center,axis,f.size*.27,f.size,2,1.45*strength,t)
      } else {
        const radius=f.size*(.22+.92*Math.sqrt(k))
        center.y+=.16*t
        sprite(center,radius,radius*.84,s.soil?4:3,(s.soil ? .51 : .28)*strength*strength,t)
      }
    }
  }
  function update(dt) {
    if (!mesh.parent) return
    const matrix=camera.matrixWorld
    eye.setFromMatrixPosition(matrix)
    right.setFromMatrixColumn(matrix,0).normalize()
    up.setFromMatrixColumn(matrix,1).normalize()
    count=0
    for (const s of pool) {
      if (s.age>=life) continue
      s.age+=Math.max(0,dt)
      if (s.age<life) draw(s)
    }
    geometry.setDrawRange(0,6*count)
    if (!count) { mesh.removeFromParent(); return }
    for (const attr of [positions,params]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,count*12)
      attr.needsUpdate=true
    }
  }
  const u=vec(), v=vec()
  function fire(origin,direction,impact,clipped) {
    const s=pool[cursor]
    cursor=(cursor+1)%shots
    s.age=0
    s.start.copy(origin)
    s.end.copy(impact.point)
    s.direction.copy(direction)
    s.hit=impact.hit
    s.clipped=clipped
    if (s.hit) {
      const n=s.normal.copy(impact.normal)
      s.soil=impact.soil
      if (Math.abs(n.y)<.92) u.set(0,1,0)
      else u.set(1,0,0)
      u.cross(n).normalize()
      v.crossVectors(n,u)
      for (let i=0; i<s.flecks.length; i++) {
        const f=s.flecks[i], spark=i<sparks
        const theta=i*2.39996+Math.random()*.47
        const speed=spark ? .83+Math.random()*2.53 : .12+Math.random()*.56
        f.v.copy(n).multiplyScalar(spark ? .65+1.82*Math.random() : .14+.48*Math.random())
          .addScaledVector(u,Math.cos(theta)*speed).addScaledVector(v,Math.sin(theta)*speed)
        f.life=spark ? .095+.168*Math.random() : .295+.155*Math.random()
        f.size=spark ? .004+.008*Math.random() : (.087+.112*Math.random())*(s.soil?1.46:1)
      }
    }
    if (!mesh.parent) scene.add(mesh)
    update(0)
  }
  function reset() {
    for (const s of pool) s.age=life
    geometry.setDrawRange(0,0)
    mesh.removeFromParent()
    cursor=0
  }
  function dispose() {
    reset()
    geometry.dispose()
    mat.dispose()
  }
  return {fire,update,reset,dispose}
}
