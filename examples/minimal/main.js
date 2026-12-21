// Minimal playable three.js scene embedding Nara Motion.
import * as T from 'three'
import {loadBuilt} from '../../src/body/character.js'
import {actionKey,follow,steer} from '../../src/app/input.js'
import {views} from '../../src/app/camera.js'

const moveKeys=new Set(['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight'])
const arrowKeys=new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'])
const controlsText='WASD move · Shift run · Mouse or Arrows camera · C crouch · Space jump · 1/2 weapons'

export function toggleWeapon(arms,kind){
  const {phase,kind:active}=arms.state
  arms.fire(phase!=='away'&&phase!=='stow'&&active===kind?'stow':kind)
}
export function createOrbit(){
  const [yaw,pitch,distance]=views.back
  return {yaw,pitch,distance,sinceLook:1,centre:new T.Vector3()}
}
export function stepOrbit(orbit,dt,subject,state,arrows,dragging,camera){
  const turn=(arrows.has('ArrowLeft')?1:0)-(arrows.has('ArrowRight')?1:0)
  const tilt=(arrows.has('ArrowUp')?1:0)-(arrows.has('ArrowDown')?1:0)
  if(turn||tilt){
    orbit.yaw+=turn*2.2*dt
    orbit.pitch=T.MathUtils.clamp(orbit.pitch+tilt*1.4*dt,.05,1.35)
    orbit.sinceLook=0
  }else orbit.sinceLook+=dt
  if(!dragging&&orbit.sinceLook>.8)orbit.yaw=follow(orbit.yaw,state.yaw,state.speed,dt)
  orbit.centre.lerp(subject,1-Math.exp(-18*dt))
  if(!camera)return
  camera.position.setFromSphericalCoords(orbit.distance,Math.PI/2-orbit.pitch,orbit.yaw).add(orbit.centre)
  camera.position.y+=.85;camera.lookAt(orbit.centre.x,orbit.centre.y+.85,orbit.centre.z)
}
export function disposeObject(root){
  const skeletons=new Set()
  root.traverse(o=>{
    o.geometry?.dispose();o.shadow?.dispose()
    if(o.skeleton)skeletons.add(o.skeleton)
    for(const m of [...(Array.isArray(o.material)?o.material:[o.material]),o.customDepthMaterial]){
      if(!m)continue
      for(const v of Object.values(m))if(v?.isTexture)v.dispose()
      m.dispose()
    }
  })
  for(const s of skeletons)s.dispose()
}

export function start(canvas,hint){
  const renderer=new T.WebGLRenderer({canvas,antialias:true})
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.shadowMap.enabled=true
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(35,1,.05,90)
  scene.background=new T.Color(0x292a29);scene.fog=new T.Fog(0x292a29,14,38)
  const key=new T.DirectionalLight(0xfff1e2,2.4),fill=new T.DirectionalLight(0xdde8ee,.9)
  key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.normalBias=.02
  key.shadow.camera=new T.OrthographicCamera(-4,4,4,-4,.5,20);fill.position.set(4,3,-3)
  const floor=new T.Mesh(new T.PlaneGeometry(80,80),new T.MeshStandardMaterial({color:0x363736,roughness:.92}))
  floor.rotation.x=-Math.PI/2;floor.receiveShadow=true
  const grid=new T.GridHelper(80,80,0x5c5e5a,0x2a2b2a);grid.position.y=.002
  scene.add(new T.HemisphereLight(0xe4e9ec,0x6e6a65,.9),key,key.target,fill,floor,grid)

  const move=new Set(),arrows=new Set(),orbit=createOrbit(),subject=new T.Vector3(),abort=new AbortController()
  const on=(target,type,fn,opts)=>target.addEventListener(type,fn,{signal:abort.signal,...opts})
  let low=false,drag=null,raf=0,disposed=false,character=null
  const resize=()=>{
    const w=canvas.clientWidth||innerWidth||1,h=canvas.clientHeight||innerHeight||1
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(w,h,false)
    camera.aspect=w/h;camera.updateProjectionMatrix()
  }
  const dispose=()=>{if(!disposed){disposed=true;cancelAnimationFrame(raf);abort.abort();disposeObject(scene);renderer.dispose()}}
  on(window,'resize',resize);on(window,'pagehide',dispose)
  on(window,'blur',()=>{move.clear();arrows.clear();drag=null})
  on(window,'keyup',e=>{move.delete(e.code);arrows.delete(e.code)})
  on(window,'keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return
    if(moveKeys.has(e.code))move.add(e.code)
    if(arrowKeys.has(e.code)){e.preventDefault();arrows.add(e.code)}
    if(e.code==='Space')e.preventDefault()
    if(e.repeat||!character||actionKey(e.code,move,character.matcher))return
    if(e.code==='KeyC')low=!low
    if(e.code==='Digit1')toggleWeapon(character.matcher.arms,'rifle')
    if(e.code==='Digit2')toggleWeapon(character.matcher.arms,'pistol')
  })
  on(canvas,'pointerdown',e=>{if(!drag){canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY}}})
  on(canvas,'pointermove',e=>{
    if(drag?.id!==e.pointerId)return
    orbit.yaw-=(e.clientX-drag.x)*.007;orbit.pitch=T.MathUtils.clamp(orbit.pitch+(e.clientY-drag.y)*.005,.05,1.35)
    drag.x=e.clientX;drag.y=e.clientY;orbit.sinceLook=0
  })
  for(const type of ['pointerup','pointercancel'])on(canvas,type,e=>{if(drag?.id===e.pointerId)drag=null})
  on(canvas,'wheel',e=>{e.preventDefault();orbit.distance=T.MathUtils.clamp(orbit.distance*Math.exp(e.deltaY*.001),1.5,12)},{passive:false})

  resize()
  loadBuilt().then(built=>{
    if(disposed)return disposeObject(built.actor)
    character=built
    const {actor,matcher}=built,{state}=matcher
    actor.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true})
    scene.add(actor);matcher.reset();orbit.centre.copy(actor.position)
    if(hint)hint.textContent=controlsText
    let last=0
    const frame=now=>{
      if(disposed)return
      const dt=last?Math.min(.1,Math.max(0,(now-last)/1000)):0;last=now
      if(dt){const wish=steer(move,orbit.yaw,{low});matcher.low=low;matcher.step(dt,wish.x,wish.z,wish.facing)}
      stepOrbit(orbit,dt,subject.copy(actor.position),state,arrows,!!drag,camera)
      floor.position.set(Math.round(subject.x),0,Math.round(subject.z));grid.position.set(floor.position.x,.002,floor.position.z)
      key.position.set(subject.x-3,6,subject.z+4);key.target.position.set(subject.x,.8,subject.z)
      renderer.render(scene,camera);raf=requestAnimationFrame(frame)
    }
    raf=requestAnimationFrame(frame)
  },error=>{if(hint)hint.textContent=`Failed to load: ${error.message}`})
  return {dispose}
}
if(typeof document!=='undefined')start(document.getElementById('view'),document.getElementById('hint'))
