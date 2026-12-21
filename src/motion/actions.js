// Events over the matcher: a dodge, a jump, a slide is played whole from its own take,
// then the search takes over at the exit mark. The cut in and the cut out are the
// matcher's own, so the pose stays continuous; while it plays nothing is searched, the
// take carries the root (height included) and the feet lock as in any take.
import {body,width,hz} from './format.js'
import {barrier,planVault} from './obstacle.js'
import {named,events,mirrored} from './takes.js'

// First and last frame played, for the kinds where the marks below are not close enough:
// the window includes the step in which she recovers.
const windows={[events.vault]:[23,99],[events.slide]:[14,128],[events.sideDodge]:[13,62]}
const LAST_STEP=6 // frames: a running jump is entered no later than this before its push
const KEEP=.92 // of her speed that a running jump keeps

// Marks of an event take, frames from its first row:
//   start          first movement
//   push           the push, or the last foot leaving the floor
//   contact        the first foot back
//   low            the pelvis at its lowest after that
//   exit           the earliest exit: pelvis settled and a foot down
export function marksOf(data,a,e){
  const n=e-a,row=(i,k)=>data[(a+i)*width+body+k]
  const speed=i=>Math.hypot(row(i,3),row(i,4)),down=i=>row(i,6)||row(i,7)
  const height=Array.from({length:n},(_,i)=>row(i,1)),stand=Math.max(...height.slice(0,6))
  let start=0;while(start<n-1&&Math.abs(speed(start)-speed(0))<.25&&stand-height[start]<.02)start++
  start=Math.max(0,start-6)

  // A slide goes down, sits along the floor and comes up again.
  const deepest=Math.min(...height)
  if(deepest<stand-.3){
    const push=height.findIndex((y,i)=>i>start&&y<stand-.1),contact=height.findIndex((y,i)=>i>push&&y<deepest+.03)
    let low=contact;while(low<n-1&&height[low+1]<deepest+.05)low++
    let exit=low;while(exit<n-1&&!(height[exit]>stand-.08&&down(exit)))exit++
    return {start,push,contact,low,exit}
  }

  // Flights: no foot down. A jump is the one with the highest pelvis, if it rises 10 cm over standing.
  const flights=[]
  for(let i=start+1;i<n;i++)if(!down(i)){if(flights.at(-1)?.[1]===i-1)flights.at(-1)[1]=i;else flights.push([i,i])}
  const top=([from,to])=>Math.max(...height.slice(from,to+1))
  const jump=flights.filter(r=>r[1]-r[0]>=3&&top(r)>stand+.1).sort((p,q)=>top(q)-top(p))[0]
  let push,contact
  if(jump){
    push=jump[0]-1;contact=jump[1]+1
    if(speed(0)>1.2)start=Math.max(0,push-Math.round(.45*hz))
  }else{
    // No flight: the push is the greatest change of velocity in the first 0.8 s, the contact the next foot down.
    let most=0;push=start+2
    for(let i=start+2;i<Math.max(start+3,Math.min(n-3,start+Math.round(.8*hz)));i++){
      const d=Math.hypot(row(i+2,3)-row(i-2,3),row(i+2,4)-row(i-2,4));if(d>most){most=d;push=i}
    }
    const lands=(i,k)=>row(i,k)&&!row(i-1,k)
    contact=push+1;while(contact<n-1&&!(lands(contact,6)||lands(contact,7)))contact++
  }
  let low=contact;for(let i=contact;i<Math.min(n,contact+Math.round(.45*hz));i++)if(height[i]<height[low])low=i
  const settled=i=>Math.abs(height[i+3]-height[i])*hz/3<.2&&down(i)&&Math.abs(speed(i+3)-speed(i))*hz/3<3
  let exit=low;while(exit<n-4&&!settled(exit))exit++
  return {start,push,contact,low,exit}
}

export function createActions(library,matcher){
  const {data,ranges,feature,gain}=library,count=feature.length/library.n
  const takes=ranges.filter(([name])=>named.event.test(name))
    .map(([name,a,b])=>({name,a,b,kind:/action_([a-z]+_[a-z]+)/.exec(name)[1],marks:marksOf(data,a,b)}))
  // The last command, for a dodge that follows the direction held.
  let side=[0,0]
  const {step}=matcher
  matcher.step=(dt,x,z,face)=>{side=[x,z];step(dt,x,z,face)}

  // How far a row of a take is from her now: feet, their speed and the pace.
  function apart(i){
    const at=Math.floor(matcher.cursor);let c=0
    for(let k=0;k<15;k++)c+=((feature[at*count+k]-feature[i*count+k])*gain[k])**2
    return c+4*(matcher.state.speed-Math.hypot(data[i*width+body+3],data[i*width+body+4]))**2
  }
  // Where a take is entered and how well it fits there. A running jump can start anywhere in the
  // stride before its push, so she takes off from the foot she would have used.
  function entry({kind,a,marks}){
    let start=marks.start,cost=apart(a+start)
    if(kind===events.runningJump)for(let i=0;i<=marks.push-LAST_STEP;i++){
      const c=apart(a+i);if(c<cost){cost=c;start=i}
    }
    return {cost,start}
  }
  // Which way a take travels: sideways speed summed from the push to the exit, against its facing.
  function goesLeft({a,marks}){
    let x=0;for(let i=a+marks.push;i<a+marks.exit;i++)x+=data[i*width+body+3]
    return x>0
  }
  // The nearest take of a kind, on one side if asked, and first of all one whose name has `preferred`.
  function pick(kind,left,preferred){
    const choices=takes.filter(t=>t.kind===kind&&(left===undefined||goesLeft(t)===left)).sort((p,q)=>entry(p).cost-entry(q).cost)
    return choices.find(t=>preferred&&t.name.includes(preferred))??choices[0]
  }
  function play(take,blend=.14,wall){
    if(!take||matcher.acting)return false
    const {name,kind,a,marks}=take,running=kind===events.runningJump
    // The landing of a running jump is the next step of the run.
    const [start,end]=running?[entry(take).start,marks.contact]:windows[kind]??[marks.start,marks.exit]
    matcher.jump(a+start,blend)
    matcher.acting={name,kind,mirror:mirrored(name),base:a,start,end:a+end,marks}
    if(running)Object.assign(matcher.acting,{keep:KEEP*matcher.state.speed,lands:data[(a+end)*width+body+6]?0:1})
    if(kind===events.vault)matcher.acting.vault=planVault(matcher.state,wall??barrier,start)
    return true
  }
  // what: jump, evade, slide or vault. option: 'left', 'right' or 'back' for a dodge, the wall for a vault.
  function fire(what,option){
    if(matcher.acting)return false
    const {speed,yaw}=matcher.state
    if(what==='jump')return speed<=2.5?play(pick(events.jump)):play(pick(events.runningJump))
    if(what==='evade'){
      const left=side[0]*Math.cos(yaw)-side[1]*Math.sin(yaw)
      if(option==='back'||!option&&Math.abs(left)<.3)return play(pick(events.backDodge))
      return play(pick(events.sideDodge,option?option==='left':left>0,'c25'),.15)
    }
    if(what==='slide')return speed>2.5&&play(pick(events.slide),.16)
    if(what==='vault')return play(pick(events.vault),.13,option)
    return false
  }
  return {fire,play,takes,get acting(){return matcher.acting}}
}
