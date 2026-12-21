import {MathUtils,Vector3,Quaternion} from 'three'
import {createArmSolver} from './arm-solver.js'
import {lead} from './free-arms.js'
import {limb} from './ranges.js'
import {hz} from './format.js'
import {events} from './takes.js'

const PALM=.012 // m: the wrist over the floor, the palm flat on it
const up=new Vector3(0,1,0)

// The platform barrier, in metres. Positive X is the character's left.
export const barrier={x:0,z:4.95,width:3.2,depth:.38,height:.856,axis:'z',base:0}
export function ahead({x,z,yaw},wall){
  if(!wall)return false
  const c=Math.cos(yaw),d=(wall.z-z)*Math.sign(c)
  if(Math.abs(c)<.85||d<wall.depth/2||(d-wall.depth/2)/Math.abs(c)>1.2)return false
  const centre=x+Math.tan(yaw)*(wall.z-z)
  return Math.abs(centre-wall.x)<=wall.width/2-.65
}

// The wall she stands in front of, or null: its middle, half its depth and the side it is on.
export function beside(wall,{x,z}){
  if(!wall||Math.abs(wall.x-x)>=wall.width/2+.15)return null
  return {z:wall.z,half:wall.depth/2,side:Math.sign(wall.z-z)}
}

// Cubic Hermite approach with both endpoint velocities. The additional
// gather term has zero velocity at both ends. Its maximum sets the space
// available for the tuck halfway to frame 57 of the vault take.
export function planVault(state,wall,start){
  const {z,vz,x,yaw}=state,sign=Math.sign(wall.z-z)||1,at=57
  const time=(at-start)/hz,finish=sign*2.7,centre=x+(wall.z-z)*Math.tan(yaw)
  // Leave space to fold the knees before the toes reach the front lip.
  const distance=Math.abs(wall.z-z)
  const startSpeed=Math.min(Math.max(0,sign*vz),Math.max(0,12*(distance-.95)))
  const midway=.5*distance-time*(startSpeed-sign*finish)/8
  const load=Math.max(0,1.006-midway)
  let previous=start,prior=z
  return {wall,sign,centre,move(s,i,dt){
    const u=(i-start)/(at-start)
    if(u<=1){
      const t=u*u*(3-2*u)
      const gather=16*u*u*(1-u)*(1-u)*(1-.53*Math.max(0,1-2*u)**3)
      s.z=z+(wall.z-z)*t+time*u*(1-u)*(sign*startSpeed*(1-u)-finish*u)-sign*load*gather
    }else if(previous<at)s.z=wall.z+finish*(i-at)/hz
    const speed=dt>0?(s.z-prior)/dt:0
    previous=i;prior=s.z
    if(u<=1)return speed
  }}
}

// The hand that bears on the wall during a vault, or on the floor behind the hip during a slide.
// It runs after the feet are placed.
export function createPlant(rig){
  const B=rig.bones,solvers={L:createArmSolver(B,'L'),R:createArmSolver(B,'R')}
  const {smootherstep:ease}=MathUtils
  function onWall({sign,centre,wall},frame,k){
    return {
      weight:ease(frame,34,54)*(1-ease(frame,56,76)),
      // Once the wrist unloads, carry the hand forward with the shoulder.
      point:new Vector3(centre+sign*k*.295,wall.height+.035+.112*ease(frame,55,64),wall.z+(.030+.21*ease(frame,56,69))*sign),
      orientation:limb(new Vector3(.24*k*sign,.07,sign),new Vector3(-k*sign,0,0),new Quaternion()),
    }
  }
  // The palm goes along with her, the fingers pointing out.
  function onFloor({x,z,yaw},frame,k){
    const place=(left,y,ahead)=>new Vector3(left,y,ahead).applyAxisAngle(up,yaw)
    return {
      weight:ease(frame,40,53)*(1-ease(frame,97,114)),
      point:place(.4*k,PALM,-.28).add(new Vector3(x,0,z)),
      orientation:limb(place(k,0,-.15),place(.15*k,0,1),new Quaternion()),
    }
  }
  return (m,dt)=>{
    rig.plant=null
    const e=m.acting,v=e?.vault
    if(!v&&e?.kind!==events.slide||m.arms&&m.arms.state.phase!=='away')return
    const frame=m.cursor-e.base,side=e.mirror?'R':'L',k=e.mirror?-1:1
    const {weight,point,orientation}=v?onWall(v,frame,k):onFloor(m.state,frame,k)
    if(!weight)return
    const solver=solvers[side]
    if(!e.planted){solver.rest();e.planted=true}
    solver.loose()
    const target=point.clone(),shoulder=B['UpperArm'+side].getWorldPosition(new Vector3())
    const reach=B['Forearm'+side].position.length()+B['Hand'+side].position.length()
    const dist=target.distanceTo(shoulder),soft=reach*.89
    if(dist>soft)target.lerp(shoulder,1-(soft+.08*reach*(1-Math.exp((soft-dist)/(.08*reach))))/dist)
    solver.solve(target,orientation,new Vector3(-k*.16,-.3,-1),dt)
    if(weight<1)solver.toward(solver.free,1-weight)
    lead[side]=Math.max(lead[side],weight)
    rig.plant={side,weight,point}
  }
}
