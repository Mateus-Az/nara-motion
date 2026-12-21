// Nobody stands like a statue: breath in the chest, weight drifting from leg to leg.
import {Quaternion} from 'three'
import {lag} from './maths.js'

export function createBreath({Hips,Spine,Chest,UpperArmL,UpperArmR},library,state){
  const q=new Quaternion()
  const nudge=(bone,x,y,z)=>bone.quaternion.premultiply(q.set(x/2,y/2,z/2,1).normalize())
  let clock,asked,quiet,drift
  function reset(){clock=asked=quiet=0;drift=1}
  // `i`: the row that plays. `goal`: the speed asked for.
  function step(dt,i,goal){
    asked+=((goal>.3?1:0)-asked)*lag(dt,.04)
    clock+=dt;quiet+=((library.rest[i]&&state.speed<.15&&asked<.5?1:0)-quiet)*lag(dt,.5)
    if(quiet<.003)return
    // A waiting take shifts its own weight, so the drift gives way to it, slowly both ways.
    drift+=((library.waiting(i)?0:1)-drift)*lag(dt,.5)
    // Frequencies with no common period: the sway never repeats.
    const wave=f=>Math.sin(clock*2*Math.PI*f),air=wave(.24),side=(wave(.117)+.45*wave(.071))*quiet*drift
    Hips.position.x+=.016*side;Hips.position.z+=.004*wave(.09)*quiet*drift
    nudge(Hips,0,.012*side,-.022*side);nudge(Spine,-.008*air*quiet,0,.016*side);nudge(Chest,-.018*air*quiet,-.02*side,.014*side)
    for(const [bone,k] of [[UpperArmL,1],[UpperArmR,-1]])nudge(bone,.012*wave(.13)*quiet*drift,0,k*.012*air*quiet)
  }
  reset()
  return {step,reset}
}
