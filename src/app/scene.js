// Everything that is drawn but the character: renderer, floor, lights, boxes.
import * as T from 'three'
import {lighting} from './lighting.js'

const haze=0x292a29

// One metre tiles, a heavier line every five. They make braking distance and
// any sliding sole readable at a glance.
function createFloor(renderer){
  const n=1024,canvas=document.createElement('canvas'),tile=n/5
  const g=canvas.getContext('2d',{willReadFrequently:true}) // an accelerated canvas uploads blank across GPUs
  canvas.width=canvas.height=n
  g.fillStyle='#343534';g.fillRect(0,0,n,n)
  g.fillStyle='#3a3b3a'
  for(let i=0;i<5;i++)for(let j=0;j<5;j++)if((i+j)%2)g.fillRect(i*tile,j*tile,tile,tile)
  g.fillStyle='#262726'
  for(let i=0;i<5;i++){g.fillRect(i*tile-1,0,2,n);g.fillRect(0,i*tile-1,n,2)}
  g.fillStyle='#7f817d';g.fillRect(0,0,n,5);g.fillRect(0,0,5,n)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.repeat.set(16,16)
  map.anisotropy=renderer.capabilities.getMaxAnisotropy()
  const floor=new T.Mesh(new T.PlaneGeometry(80,80),new T.MeshStandardMaterial({map,roughness:.9}))
  floor.rotation.x=-Math.PI/2
  floor.receiveShadow=true
  return floor
}

function createBox(scene,color){
  const mesh=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color,roughness:.85}))
  mesh.castShadow=mesh.receiveShadow=true
  mesh.visible=false
  scene.add(mesh)
  return mesh
}
function place(mesh,box){
  mesh.visible=!!box
  if(!box)return
  mesh.scale.set(box.width,box.height,box.depth)
  mesh.position.set(box.x,box.base+box.height/2,box.z)
  mesh.updateMatrixWorld(true)
}

export function createScene(canvas){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.05
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(32,1,.05,90)
  scene.background=new T.Color(haze)
  scene.fog=new T.Fog(haze,14,34)
  const key=lighting(scene),floor=createFloor(renderer)
  scene.add(floor)
  const obstacle=createBox(scene,0x8b8a84),wall=createBox(scene,0x5c5d5a)
  wall.material.transparent=true // set once: changing it later needs another shader
  const ray=new T.Raycaster()

  // The first face a ray meets, if it is closer than `far`.
  function hit(origin,direction,far){
    ray.set(origin,direction);ray.far=far
    return ray.intersectObjects([wall,obstacle].filter(box=>box.visible))[0]
  }
  const toEye=new T.Vector3(),chest=new T.Vector3()
  function draw(centre){
    // The floor repeats every 5 m and travels with her, so it never ends.
    floor.position.set(5*Math.round(centre.x/5),0,5*Math.round(centre.z/5))
    key.position.set(centre.x-2.7,5.1,centre.z+4.2)
    key.target.position.set(centre.x,.78,centre.z)
    // A wall between the camera and her turns to glass.
    chest.set(centre.x,1.1,centre.z);toEye.copy(camera.position).sub(chest)
    const far=toEye.length(),between=wall.visible&&hit(chest,toEye.normalize(),far)?.object===wall
    wall.material.opacity=between?.16:1;wall.material.depthWrite=!between
    scene.updateMatrixWorld(true)
    renderer.render(scene,camera)
  }
  function resize(){
    const {clientWidth:w,clientHeight:h}=canvas
    if(!w||!h)return
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.5))
    renderer.setSize(w,h,false)
    camera.aspect=w/h
    camera.updateProjectionMatrix()
  }
  return {scene,camera,draw,resize,hit,setObstacle:box=>place(obstacle,box),setWall:box=>place(wall,box)}
}
