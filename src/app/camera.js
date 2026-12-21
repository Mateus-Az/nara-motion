// The camera stands around the character: presets, dragging, wheel, and a slow
// drift behind her while the player only steers.
import {MathUtils,Vector3} from 'three'
import {follow} from './input.js'

const {clamp}=MathUtils
// [angle round her, height angle, distance]
export const views={
  quarter:[.7,.16,4.3],
  side:[Math.PI/2,.08,4.3],
  back:[Math.PI,.16,4.3],
  front:[0,.12,4.3],
  feet:[Math.PI/2-.3,.07,2],
}

export function createCamera(camera,canvas,changed){
  const centre=new Vector3()
  let yaw,pitch,distance,view,sinceDrag=0,from=null

  function look(name){view=name;[yaw,pitch,distance]=views[name];changed(name)}
  // Never lock the pointer: on some desktops a lock lost on a change of focus
  // takes the whole session down. Capture is enough to drag past the edge.
  canvas.addEventListener('pointerdown',e=>{
    if(from&&from.id!==e.pointerId)return // a second finger
    canvas.setPointerCapture(e.pointerId);from={id:e.pointerId,x:e.clientX,y:e.clientY}
  })
  canvas.addEventListener('pointermove',e=>{
    if(from?.id!==e.pointerId)return
    yaw-=(e.clientX-from.x)*.007
    pitch=clamp(pitch+(e.clientY-from.y)*.005,.01,1.4)
    from.x=e.clientX;from.y=e.clientY
    sinceDrag=0;changed(null)
  })
  for(const type of ['pointerup','pointercancel'])canvas.addEventListener(type,e=>{if(from?.id===e.pointerId&&!e.buttons)from=null})
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();distance=clamp(distance*Math.exp(e.deltaY*.001),1.1,12)
  },{passive:false})

  return {
    centre,look,
    jump(to){centre.copy(to)},
    // `drift` only when nothing steers, or the command would chase the body's own drift.
    step(dt,subject,state,drift){
      sinceDrag+=dt
      if(drift&&sinceDrag>.8)yaw=follow(yaw,state.yaw,state.speed,dt)
      centre.lerp(subject,1-Math.exp(-18*dt))
    },
    aim(height){
      const low=view==='feet'?.22:.74+.8*height
      camera.position.setFromSphericalCoords(distance,Math.PI/2-pitch,yaw).add(centre)
      camera.position.y+=low-centre.y
      camera.lookAt(centre.x,low,centre.z)
      camera.updateMatrixWorld()
    },
    get yaw(){return yaw},
    get tilt(){return pitch-views.back[1]},
  }
}
