// The playback bar, drawn as a footfall diagram: one lane per foot, filled while
// that foot is on the ground, over the length of the route. Under the player's
// control it becomes a strip of the last seconds.
import {tones} from './overlays.js'
import {say} from './language.js'

const span=10,lanes=['left','right'],height=7
const css=color=>'#'+color.toString(16).padStart(6,'0')
export function createFootfall(canvas){
  const g=canvas.getContext('2d')
  let samples=[],now=0
  const fit=new ResizeObserver(()=>{
    canvas.width=canvas.clientWidth*devicePixelRatio;canvas.height=canvas.clientHeight*devicePixelRatio
  })
  fit.observe(canvas)

  function events(route,w){
    g.font='11px system-ui, sans-serif';g.textBaseline='top'
    let free=0
    for(const [when,name] of route.at??[]){
      const x=when/route.dur*w,word=say('event.'+name)
      g.fillStyle='#6d6e69';g.fillRect(x,14,1,24)
      if(x<free||x+g.measureText(word).width>w)continue
      g.fillStyle='#a9a9a1';g.fillText(word,x,0)
      free=x+g.measureText(word).width+8
    }
  }
  return {
    reset(){samples=[];now=0},
    add(dt,{left,right}){
      now+=dt
      const last=samples.at(-1)
      if(last?.left===left&&last.right===right)last.to=now
      else samples.push({from:now-dt,to:now,left,right})
    },
    draw(route){
      const w=canvas.width/devicePixelRatio,h=canvas.height/devicePixelRatio
      const length=route?.dur??span,start=route?0:Math.max(0,now-span),x=t=>(t-start)/length*w
      while(samples.length&&samples[0].to<start)samples.shift()
      g.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0)
      g.clearRect(0,0,w,h)
      for(const [i,foot] of lanes.entries()){
        const y=16+i*(height+4)
        g.fillStyle='#343532';g.fillRect(0,y,w,height)
        g.fillStyle=css(tones[foot])
        for(const s of samples)if(s[foot]){
          const from=Math.max(0,x(s.from))
          g.fillRect(from,y,x(s.to)-from+.5,height) // half a pixel over the seam with the next one
        }
      }
      if(route)events(route,w)
      g.fillStyle='#f1eee4';g.fillRect(Math.min(w-2,x(now)),12,2,2*height+12)
    },
  }
}
