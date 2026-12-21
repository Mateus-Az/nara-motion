// Shots: their rhythm, the push each one gives, and how the aim settles after them.
import {hump} from './math.js'

// No two pushes alike, and the same ones every time.
const chance=n=>{const x=Math.sin(n*12.9898)*43758.5453;return x-Math.floor(x)}

export function createRecoil(state,mass){
  let wait=0,since=9,after=0
  // One push per shot, on top of what is left of the last one.
  function shoot(){
    const push=.82+.36*chance(++state.shots)
    state.kick=.4*state.kick+push;state.flash=1
    mass.shot(state.kind,push)
  }
  return {
    // `beat`: seconds from one shot to the next.
    step(dt,firing,busy,beat){
      wait=Math.max(0,wait-dt);since=firing||!state.shots||busy?0:since+dt
      if(firing&&state.aim>.97&&!wait){shoot();wait=beat}
      state.kick=state.kick<1e-3?0:state.kick*Math.exp(-dt/.08);state.flash*=Math.exp(-dt/.03)
    },
    // After a burst the weapon sinks a little and comes back, 0 to 1.
    settle:dt=>after+=((state.shots?hump((since-.15)/1.15):0)-after)*(1-Math.exp(-dt/.06)),
    reset(){after=0;since=9;state.kick=state.flash=state.shots=0},
  }
}
