// Playing: keyboard and mouse drive the same matcher the routes use, on a small
// ground with a block to vault and a wall to walk along.
import {MathUtils} from 'three'
import {barrier} from '../motion/obstacle.js'
import {brake,push} from './collision.js'
import {actionKey,sides,steer} from './input.js'

// Ahead of the start: the block to her left, the wall 6 m to her right.
export const block={...barrier,x:3.2,z:5}
export const wall={x:-6,z:4,width:.3,depth:10,height:2.6,base:0}

export function createControl({actor,matcher},stage,view,canvas,{leave}){
  const {arms,ragdoll}=matcher,held=new Set()
  const stowed=arms.state.phase // she starts with both weapons put away
  let active=false,walking=false,crouching=false,aiming=false,firing=false

  function release(){held.clear();walking=crouching=aiming=firing=false}
  function start(){
    active=true;release()
    matcher.wall=block;matcher.low=false
    matcher.reset()
    arms.walls.length=0;arms.walls.push(wall)
    stage.setWall(wall);stage.setObstacle(block)
  }
  function stop(){active=false;release()}

  function trigger(){arms.fire(firing?'fire':aiming?'aim':'lower')}
  function draw(kind){
    if(arms.state.phase===stowed||arms.state.kind!==kind)return arms.fire(kind)
    aiming=firing=false
    arms.fire('stow')
  }

  // Over she goes, away from the camera.
  function knock(){
    if(!active||!matcher.actions.fire('knockdown',view.yaw+Math.PI))return
    crouching=aiming=firing=false
  }

  function step(dt){
    if(ragdoll.phase){matcher.low=false;matcher.step(dt,0,0);return false}
    const {state}=matcher,armed=aiming||firing
    // Beside the block its end counts as a wall. In front of it the matcher
    // itself leaves her room for the vault.
    const beside=Math.abs(state.z-block.z)<block.depth/2+.45,solid=beside&&!matcher.acting?.vault?[wall,block]:[wall]
    const wish=steer(held,view.yaw,{walking,aiming:armed,low:crouching}),go=brake(wish,state,solid)
    arms.tilt(armed?MathUtils.clamp(view.tilt,-.7,.7):0) // the sight follows the camera, positive is down
    matcher.low=crouching
    matcher.step(dt,go.x,go.z,go.facing)
    const {x,z}=push(state,matcher.acting?.vault?[wall]:solid)
    state.x+=x;state.z+=z
    actor.position.x+=x;actor.position.z+=z
    return !wish.x&&!wish.z&&!armed // nothing steers her
  }

  // Right button aims, left fires while aiming; alone, the left one only turns the camera.
  canvas.addEventListener('contextmenu',e=>e.preventDefault())
  for(const type of ['mousedown','mouseup'])canvas.addEventListener(type,e=>{
    if(!active||ragdoll.phase)return
    const was=aiming;aiming=!!(e.buttons&2)
    const shoot=aiming&&!!(e.buttons&1)
    if(aiming&&!was&&arms.state.phase===stowed)arms.fire('rifle')
    if(aiming!==was||shoot!==firing){firing=shoot;trigger()}
  })
  addEventListener('keyup',e=>held.delete(e.code))
  addEventListener('blur',()=>{
    held.clear()
    if(aiming||firing){aiming=firing=false;trigger()}
  })
  addEventListener('keydown',e=>{
    if(!active)return
    if(e.code==='AltLeft'||e.code==='AltRight'){
      e.preventDefault()
      if(!e.repeat)walking=!walking
      return
    }
    if(e.ctrlKey||e.metaKey||e.altKey)return
    if(sides[e.code]||e.code==='Space')e.preventDefault()
    held.add(e.code)
    if(e.code==='Escape')return leave()
    if(ragdoll.phase)return
    if(e.repeat||actionKey(e.code,held,matcher,block))return
    if(e.code==='KeyC')crouching=!crouching
    if(e.code==='Digit1')draw('rifle')
    if(e.code==='Digit2')draw('pistol')
    if(e.code==='KeyR')arms.fire('reload')
    if(e.code==='KeyH')knock()
  })
  return {start,stop,step,knock,held,get active(){return active}}
}
