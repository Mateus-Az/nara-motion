// What the player asks for, from the keys held and the camera. No page in here.
import {pace} from '../motion/pace.js'
import {ahead} from '../motion/obstacle.js'

export const sides={
  KeyW:[0,1],ArrowUp:[0,1],KeyS:[0,-1],ArrowDown:[0,-1],
  KeyA:[-1,0],ArrowLeft:[-1,0],KeyD:[1,0],ArrowRight:[1,0],
}

function speedOf({run,walking,aiming,low}){
  if(aiming)return 1.05
  if(low)return run?1.8:walking?.78:pace.low
  return run?pace.sprint:walking?pace.walk:pace.jog
}

// `yaw` is where the camera stands around her, so she is sent the other way.
export function steer(held,yaw,{walking=false,aiming=false,low=false}={}){
  let right=0,forward=0
  for(const code of held)if(sides[code]){right+=sides[code][0];forward+=sides[code][1]}
  right=Math.sign(right);forward=Math.sign(forward)
  const fx=-Math.sin(yaw),fz=-Math.cos(yaw),n=Math.hypot(right,forward)||1
  const run=held.has('ShiftLeft')||held.has('ShiftRight')
  const speed=right||forward?speedOf({run,walking,aiming,low}):0
  return {
    x:(fx*forward-fz*right)/n*speed,
    z:(fz*forward+fx*right)/n*speed,
    facing:aiming?Math.atan2(fx,fz):undefined,
  }
}

// The camera drifts round behind her while she moves; running at the camera leaves it alone.
export const follow=(yaw,heading,speed,dt)=>yaw+Math.sin(heading+Math.PI-yaw)*Math.min(1,speed/3)*.9*dt

// The action a key asks for. True when the character took it.
export function actionKey(code,held,{state,actions},obstacle){
  switch(code){
    case 'Space':return ahead(state,obstacle)?actions.fire('vault',obstacle):actions.fire('jump')
    case 'KeyQ':
    case 'KeyE':return actions.fire('evade',held.has('KeyS')||held.has('ArrowDown')?'back':code==='KeyQ'?'left':'right')
    case 'KeyV':return actions.fire('slide')
    default:return false
  }
}
