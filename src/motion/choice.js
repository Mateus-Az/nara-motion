// When to leave the take that plays, and for what. Most of the rules say when not
// to look: a stop, a turn or a whole take, once chosen, is played out.
import {body,width,hz,featureCount} from './format.js'
import {clamp,wrap,lag} from './maths.js'
import {original} from './takes.js'
import {reserved} from './library.js'
import {createSlowDown} from './slow-down.js'

const HOLD=.5 // s: how long a take is kept on an unchanged command
const LOW_FADE=.21 // s: half-life of a cut when crouched
const LANDING=.15 // s: the same out of a jump, so the knees give under the fall

export function createChoice({library,play,state,sim,command,locks,crouch,turnPlan}){
  const {data,feature,end,period,down}=library
  const query=new Float32Array(featureCount)
  // follow: the whole take that plays goes where the command goes, so she goes where it goes.
  // usual: its velocity (side, ahead) and turn over a stride. course: how far off its path the
  // command points. contact: which feet it has down, as bits. landed: a jump came down into the run.
  const choice={follow:false,usual:[0,0,0],course:0,contact:0,relaxing:0,landed:false}
  const slowDown=createSlowDown({library,play,state,command,crouch,turnPlan})
  let since=0,context=0,switched=false,sighting=false,astray=false,spent=false,misfit=0,standing=0
  let raised=0,strides=0,hopAfter=4,luck=7,lastLanding=-1,waited='',tempo=1,landing
  const chance=()=>luck=luck*16807%2147483647

  // What kind of take the moment calls for. With a weapon up she walks on takes of
  // their own and turns with steps of their own; they are for nothing else.
  function look(low,sighted){
    const before=context,{goal}=command;sighting=sighted
    // To the side she steps as she does without a weapon: no aimed take goes there.
    const aside=Math.abs(Math.sin(Math.atan2(command.x,command.z)-command.facing))>.8
    context=library.contextFor(low?'crouched':sighting&&goal>.1&&!aside?'aimed':'calm',goal)
    return switched=context!==before
  }

  // A query: the pose as it is, the path as it is expected.
  function ask(i){
    const c=Math.cos(state.yaw),s=Math.sin(state.yaw)
    for(let k=0;k<15;k++)query[k]=feature[i*featureCount+k]
    // Where a planted foot really is, not where the take left it.
    for(const [n,l] of locks.entries())if(l.on){query[n*3]+=l.shift.x*c-l.shift.z*s;query[n*3+2]+=l.shift.x*s+l.shift.z*c}
    command.predict(query);library.normalise(query)
  }
  const cut=(from,to,fade=command.low||crouch.down?LOW_FADE:undefined)=>{if(to>=0&&Math.abs(to-from)>2)play.jump(to,fade)}
  function seek(){
    const i=Math.floor(play.cursor),{x,z,facing,going,turning,fresh,reversal}=command,goal=Math.hypot(x,z)
    const calm=goal<.3?0:clamp(1-Math.hypot(x-sim.vx,z-sim.vz)/.5,0,1)*clamp(1-Math.abs(wrap(facing-sim.yaw))/.25,0,1)
    ask(i);since=0
    let {best}=library.search(query,i,{
      goal,bend:turning,calm,still:goal<.1?clamp((.9-state.speed)/.6,0,1):0,
      kind:context,also:!going&&sighting?library.contextId('aimedTurn'):0,
      steady:fresh>.4&&going&&Math.hypot(x-state.vx,z-state.vz)<.2*goal+.1,
      fresh:fresh===0,astray,spent,toward:wrap(Math.atan2(x,z)-state.yaw),
      without:(state.speed>.7?reserved.turnOnTheSpot:0)|(reversal||!going||Math.abs(wrap(facing-state.yaw))>2?0:reserved.turnAbout)
        |(going?0:reserved.slowDown)|(command.sideHeld>.6?reserved.zigzag:0)|(state.vx*x+state.vz*z<-.1*goal?0:reserved.changeSide),
    })
    if(reversal&&best>=0&&library.pivot[best]&&!library.pivot[i])best=library.entry(best,state.yaw,Math.atan2(x,z))
    cut(i,best)
  }
  // Into the straight run nearest that speed, as this foot lands.
  function join(foot,speed,fade){
    const i=Math.floor(play.cursor)
    ask(i);since=0;cut(i,library.landing(query,foot,speed),fade)
  }
  // Long stretches play on for three to five strides, then go over to another one as the left
  // foot lands, so no stride comes round twice alike.
  function hop(){
    const i=Math.floor(play.cursor)
    if(!library.land[i]||i===lastLanding||!command.going||command.fresh<=.9)return
    lastLanding=i
    if(++strides<hopAfter&&library.land[i]!==3)return
    hopAfter=3+chance()%3;ask(i)
    const {best,cost}=library.hop(query,i)
    if(cost>20)return
    strides=0;cut(i,best)
  }

  // The rest of this file is one frame. `arms`: the weapon layer, if any; `armed`: it is in use.
  function step(dt,{acting,arms,armed,sighted}){
    const {going,changed,turning,goal,fresh,reversal,low}=command,{held}=play
    const at=Math.floor(play.cursor),stop=end[at]-1
    const row=(i,k)=>data[i*width+body+k],after=t=>Math.min(at+Math.round(t*hz),stop)
    since+=dt

    const [side,ahead,bend]=choice.usual=[0,1,2].map(k=>library.usually[at*3+k])
    const course=choice.course=wrap(Math.atan2(command.x,command.z)-state.yaw-Math.atan2(side,ahead))
    // A whole take is played as it is. Only a new command, or one it cannot serve, ends it.
    astray=Math.abs(course)>.7||Math.abs(turning-bend)>library.bends(goal)||Math.abs(goal/Math.max(.1,Math.hypot(side,ahead))-1)>(library.sideways[at]?.35:.2)
    misfit=astray?changed||reversal?1:misfit+dt:0
    const follow=choice.follow=!acting&&library.whole[at]&&going&&!changed&&!reversal&&misfit<.3&&!sighted
    const contact=down(at,0)+2*down(at,1),landed=(contact&~choice.contact)>0;choice.contact=contact

    const behind=wrap(command.facing-state.yaw),spin=row(after(.25),5)
    // A turn on the spot, once begun, is finished: step, carry over, set down.
    spent=!going&&held>.25&&Math.abs(behind)>.4&&(Math.abs(spin)<.7||spin*behind<0)
    // The hand is closing on the weapon or letting it go: the body underneath keeps its take.
    const phase=arms?.state.phase;raised=(arms?.state.aim??0)>0?raised+dt:0
    const waiting=library.waiting(at)
    const slowing=slowDown.step(dt,at,contact,{acting,armed,sighted})
    choice.relaxing=slowDown.relaxing
    if(slowing)return

    if(acting)return
    const {arc}=turnPlan,foot=landing;landing=undefined
    choice.landed=foot!==undefined&&going&&!reversal&&!low&&!arc
    if(choice.landed)return join(foot,goal,LANDING)
    if(arc){
      if(arc.join(at,landed))join(contact&1?0:1,arc.target)
      return
    }
    standing=!going&&context===0&&!armed&&state.speed<.05&&Math.abs(sim.w)<.1?standing+dt:0

    // Out of a reversal its take plays on until its own turn slows; then, as a foot lands, she goes
    // into the straight run at the same foot and phase, at the take's own pace, not the command's.
    if(command.rebound&&going&&!changed&&!low&&library.pivot[at]){
      const lands=k=>down(at,k)&&!down(Math.max(0,at-1),k),foot=lands(0)?0:lands(1)?1:-1
      const slow=Math.abs(row(at,5))<1.2,late=end[at]-play.cursor<.15*hz
      if(!reversal&&(slow&&foot>=0||late))join(foot>=0?foot:down(at,0)?0:1,Math.hypot(row(at,3),row(at,4)))
    }
    // Rising at walking pace with nothing asked finishes in a planted stand.
    else if(crouch.down&&!low&&!going&&state.speed<1.25){
      if(switched||!library.rest[at])play.jump(library.stand,.18)
    }
    else if(low){
      // Once the braking step lands, stop cycling the walking shoulders over stationary feet.
      const stopped=!going&&state.speed<.25&&held>.38&&!library.crouchedStill[at]
      if(changed||stopped||end[at]-play.cursor<.24*hz||going&&held>.55&&since>.22)seek()
    }
    // Standing for a while, unarmed: one waiting take after the other, never the last one again nor its mirror.
    else if(standing>1.2&&(!waiting||end[at]-play.cursor<.5*hz)&&library.waits.length){
      const others=library.waits.filter(([name])=>original(name)!==waited),[name,start]=others[chance()%others.length]
      waited=original(name);play.jump(start,.28)
    }
    else if(leaves())seek()
    if(follow){
      library.planExit(at)
      if(library.leave[at]>=0)play.jump(library.leave[at],.2)
    }
    hop()

    function leaves(){
      // The path bends otherwise than the take: as a foot comes down she may go over to one that bends like it.
      if(follow&&held>.4&&landed&&Math.abs(turning-bend)>.15)return true
      if(follow)return false
      // Out of a reversal nobody changes step in the air: the flight would start over.
      if(command.rebound&&going&&!changed&&!contact&&state.speed>1.8)return false
      if(reversal&&!changed&&held>.1)return false
      const turningOnTheSpot=!going&&!changed&&Math.abs(behind)>.15&&
        (held<.35&&state.speed<.4||held<1.6&&Math.abs(spin)>.8&&spin*behind>0)
      if(turningOnTheSpot)return false
      // On the move, while the take bends as asked she stays in it.
      let coming=0;for(let q=0;q<4;q++)coming+=row(after(q*.1),5)/4
      const bendsAsAsked=going&&!changed&&held<1&&end[at]-play.cursor>.35*hz&&Math.abs(turning)>.5&&
        coming*turning>0&&Math.abs(coming-turning)<1.2&&Math.abs(behind)<1.2
      if(bendsAsAsked)return false
      // The last steps of a stop belong together.
      const now=Math.hypot(row(at,3),row(at,4)),soon=after(.5),then=Math.hypot(row(soon,3),row(soon,4))
      const stopping=!going&&!changed&&fresh>.25&&held>.15&&now>.3&&then<.75*now&&Math.abs(now-Math.hypot(sim.vx,sim.vz))<1
      if(stopping)return false
      if(changed||!period[at]&&end[at]-play.cursor<.1*hz)return true
      const raising=phase==='draw'||phase==='stow'||raised>0&&raised<.25
      // On a steady command a take plays on; right after a change the best answer may still be found.
      const cruising=library.long[at]&&going&&fresh>.9&&held>.5&&
        Math.hypot(command.x-sim.vx,command.z-sim.vz)<.25&&Math.abs(wrap(command.facing-sim.yaw))<.12
      return !raising&&!cruising&&!(waiting&&standing>0)&&since>=.1&&(held>=HOLD||goal<.3||fresh<.9)
    }
  }

  // Slightly faster or slower playback covers speeds between the takes. A stop plays as it was.
  // `sight`: how far she looks from where the hips face. `free`: nothing but the takes moves her.
  function rate(dt,i,{acting,free,sight}){
    const {going,goal,turning,low}=command,[side,ahead]=choice.usual,{arc}=turnPlan
    const own=Math.hypot(data[i*width+body+3],data[i*width+body+4]),now=Math.hypot(sim.vx,sim.vz)
    const wanted=arc?arc.playback(i,own)
      :slowDown.active||choice.landed?1
      :sight&&state.speed<.4&&!going?1+clamp(Math.abs(sight)-.4,0,.6)
      :goal>.3&&library.whole[i]&&library.sideways[i]?clamp(goal/Math.hypot(side,ahead),.8,1.35)
      :goal>.1&&choice.follow?clamp(goal/Math.hypot(side,ahead),.95,1.05)
      :goal>.1&&own>.6&&now>.6?clamp(now/own,.88,low?1.45:1.22):1
    // A cut into a curved take can change the rate twice in three frames.
    // Ease the clock of the whole body so the base of the neck stays continuous.
    // A jump out of a run keeps the speed she had: its steps, slower in the take, are played quicker.
    tempo=acting?clamp((acting.keep??0)/own,1,1.4):free&&going&&Math.abs(turning)>.35?tempo+(wanted-tempo)*lag(dt,.035):wanted
    return tempo
  }
  function reset(){
    slowDown.reset();choice.relaxing=0
    since=1;context=strides=standing=raised=0;hopAfter=4;luck=7;lastLanding=-1;waited='';tempo=1;landing=undefined
  }
  // An event ended: look for a take at once. `foot`: it ends in a run, as this foot lands.
  const release=foot=>{since=1;landing=foot}
  return Object.assign(choice,{look,step,rate,reset,release})
}
