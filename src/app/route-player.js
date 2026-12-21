// Plays a route's script: turns its screen direction into a world command and
// fires its events on time. It never poses anything.
import {MathUtils} from 'three'

const {lerp,smoothstep}=MathUtils

// Going back, sideways or armed, a person keeps facing ahead and moves slower.
function sidePace(x,y,speed){
  const share=Math.min(1,speed/1.36),run=smoothstep(speed,1.36,2.9)
  const along=y>.08?lerp(1.14,2.28,run)*share:speed
  return lerp(along,lerp(.96,1.92,run)*share,x*x)
}

export function createRoutePlayer(){
  const command={x:0,z:0,low:false,facing:undefined},listeners=[]
  let clip,time=0,armed=false
  function fire(name){
    if(name==='rifle'||name==='pistol')armed=true
    if(name==='stow')armed=false
    for(const listener of listeners)listener(name)
  }
  function start(next){clip=next;time=0;armed=false;step(0)}
  function step(dt){
    const before=time;time+=dt
    for(const [when,name] of clip.at??[])if(dt&&before<=when&&time>when)fire(name)
    const view=Math.PI+(clip.look?.(time)??0),{dir,speed,low=false}=clip.cmd(time)
    const n=Math.hypot(...dir),x=dir[0]/n,y=dir[1]/n
    const facesAhead=!clip.free&&speed&&(y>.08||Math.abs(x)>.985||armed)
    const pace=facesAhead?sidePace(x,y,speed):speed,c=Math.cos(view),s=Math.sin(view)
    Object.assign(command,{
      x:speed?(x*c+y*s)*pace:0,
      z:speed?(y*c-x*s)*pace:0,
      low,
      facing:facesAhead||clip.strafe?view+Math.PI:undefined,
    })
  }
  return {start,step,command,listeners,get time(){return time},get clip(){return clip}}
}
