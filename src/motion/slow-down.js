// Slowing from a jog or run to a walk: enters a deceleration take on the matching
// support foot, plays it out without low-speed flight, hands off at a walk contact,
// and lets the arms open from that contact over ~0.4 s.
import {body,width,hz,featureCount} from './format.js'
import {clamp,wrap} from './maths.js'

const DECEL=/RunToWalk|stop_jog|mb_stop_(2\.9|4\.6)/
const RUN_TO_WALK=/RunToWalk/
const WALK=/long_mb_walk14/
const FAST_WALK=/long_mb_walk17/
const START_WALK=/mb_start_1\.4/
const OPEN_TIME=.4 // s: time for the elbows to open to the captured walk
const HOLD_OPEN=.65 // s: keep the walk ceiling until the walk take settles
const FADE_OPEN=.25 // s: ease the walk ceiling away once in the captured walk

export function createSlowDown({library,play,state,command,crouch,turnPlan}){
  const {data,ranges,end,feature,tag,down,gain,usually}=library
  const speedAt=i=>Math.hypot(data[i*width+body+3],data[i*width+body+4])
  const yawAt=i=>data[i*width+body+5]
  const contactAt=i=>down(i,0)+2*down(i,1)

  // Build clean deceleration entry points: straight, reaching < 1.9 m/s promptly,
  // and with no flight frames below ~2 m/s before handoff.
  const entries=[]
  for(const [name,a,b] of ranges){
    if(tag[a]!==0||!DECEL.test(name))continue
    let peaked=false,v19=-1
    for(let i=a;i<b;i++){
      const v=speedAt(i)
      if(v>2.1)peaked=true
      else if(peaked&&v<1.9){v19=i;break}
    }
    if(v19<0)continue
    const isRTW=RUN_TO_WALK.test(name)
    let handoff=-1
    if(isRTW){
      for(let i=Math.max(a,v19-3);i<Math.min(b,v19+Math.round(.8*hz));i++){
        if(down(i,0)&&down(i,1)){handoff=i;break}
      }
    }else{
      for(let i=v19;i<Math.min(b,v19+Math.round(.8*hz));i++){
        if(down(i,0)&&down(i,1)||speedAt(i)<=1.65&&(down(i,0)||down(i,1))){handoff=i;break}
      }
    }
    if(handoff<0)continue
    let lastFlt=-1,badFlt=false
    for(let i=a;i<handoff;i++){
      if(!down(i,0)&&!down(i,1)){
        lastFlt=i
        if(speedAt(i)<1.98)badFlt=true
      }
    }
    const brake=lastFlt>=0?lastFlt+1:a
    if(brake>=handoff)continue
    // Entries before lastFlt are only allowed if every flight up to handoff is >= 1.98 m/s.
    const first=badFlt?brake:Math.max(a,v19-Math.round(.75*hz))
    const weight=isRTW?1:/mb_stop_/.test(name)?1.35:1.8
    for(let i=first;i<handoff-4;i++){
      const c=contactAt(i)
      if(c!==1&&c!==2)continue
      if(speedAt(i)<1.75)continue
      let curved=false
      for(let k=i;k<=handoff;k++)if(Math.abs(yawAt(k))>.65){curved=true;break}
      if(curved)continue
      entries.push({i,contact:c,brake,handoff,v19,isRTW,v:speedAt(i),weight})
    }
  }

  // Walking hand-off targets: double-support landings and pre-DBL stance frames in clean walks.
  const walkDbl=[],walkStance=[]
  for(const [name,a,b,loop] of ranges){
    if(tag[a]!==0||!(WALK.test(name)||FAST_WALK.test(name)||START_WALK.test(name)))continue
    const stop=loop?a+loop:b-Math.round(.4*hz)
    const fast=FAST_WALK.test(name),start=START_WALK.test(name),cruise=usually[a*3+1]||speedAt(stop-1)
    for(let i=a+1;i<stop;i++){
      const v=speedAt(i)
      if(v<1.15)continue
      const c=contactAt(i)
      if(c===3&&contactAt(i-1)!==3){
        // Foot that just landed is the one that was up on the previous frame.
        const landed=down(i-1,0)?1:0
        walkDbl.push({i,landed,fast,start,cruise,v})
      }else if(c===1||c===2){
        // Only stance frames that reach double support soon without any flight.
        let toDbl=-1
        for(let k=i+1;k<Math.min(b,i+Math.round(.42*hz));k++){
          const ck=contactAt(k)
          if(ck===0){toDbl=-1;break}
          if(ck===3){toDbl=k-i;break}
        }
        if(toDbl>=4&&toDbl<=Math.round(.36*hz))walkStance.push({i,contact:c,fast,start,cruise,v})
      }
    }
  }

  // Normalized kinematic distance over feet positions, foot velocities and pelvis velocity.
  function poseCost(from,to){
    let s=0
    const a=from*featureCount,b=to*featureCount
    for(let k=0;k<15;k++){
      const d=(feature[a+k]-feature[b+k])*gain[k]
      s+=d*d
    }
    return s
  }

  function pickEntry(at,contact,speed){
    let best=null,score=Infinity
    const maxTime=speed>3.5?.85:.58
    for(const e of entries){
      if(e.contact!==contact)continue
      const toSlow=(e.v19-e.i)/hz
      if(toSlow>maxTime)continue
      // Prefer a take that starts near current speed or slightly slower (already braking).
      const dv=Math.max(0,e.v-speed)*1.5+Math.max(0,speed-e.v-1.2)*2
      const c=(poseCost(at,e.i)+dv*dv+.5*Math.max(0,toSlow))*e.weight
      if(c<score){score=c;best=e}
    }
    return best
  }

  function pickWalk(at,contact,goal){
    const fast=goal>1.55
    let best=-1,score=Infinity
    if(contact===3){
      // Determine which foot is ahead (the landing foot).
      const zL=feature[at*featureCount+2],zR=feature[at*featureCount+5]
      const landed=zL>zR?0:1
      for(const w of walkDbl){
        if(w.landed!==landed||w.fast!==fast)continue
        const c=poseCost(at,w.i)*(w.start?1.6:1)
        if(c<score){score=c;best=w.i}
      }
    }else{
      for(const w of walkStance){
        if(w.contact!==contact||w.fast!==fast)continue
        // Prefer looping whole walk takes so choice.js stays in the walk without a second cut.
        const c=poseCost(at,w.i)*(w.start?2.5:1)
        if(c<score){score=c;best=w.i}
      }
    }
    return best
  }

  // phase: 'idle' | 'wait' | 'decel' | 'settle'
  let phase='idle',wasFast=false,plan=null,relaxing=false,relaxTime=0

  function abort(){
    phase='idle';plan=null;relaxing=false;relaxTime=0
  }
  function reset(){
    abort();wasFast=false
  }

  function eligible({acting,armed,sighted}){
    return !acting&&!armed&&!sighted&&!command.low&&!crouch.down&&!turnPlan.arc&&!command.reversal&&!command.rebound
  }

  // Called once per frame from choice.step. Returns true when slow-down owns take selection.
  function step(dt,at,contact,info){
    const {going,goal,turning,facing}=command
    const ok=eligible(info)
    if(!ok){
      abort();wasFast=false
      return false
    }
    const straight=Math.abs(turning)<.45&&Math.abs(wrap(facing-state.yaw))<.6
    const walking=going&&goal>.3&&goal<1.9&&straight

    // Track whether she was running/jogging in free locomotion.
    if(phase==='idle'){
      if(state.speed>1.95&&(!going||goal>=1.9))wasFast=true
      else if(state.speed<1.5)wasFast=false
    }

    if(!walking){
      if(phase!=='idle')abort()
      return false
    }

    // Trigger when slowing from a jog/run to a walk.
    if(phase==='idle'){
      if(!wasFast||state.speed<=1.9)return false
      wasFast=false
      if(contact===0){phase='wait';return true}
      if(contact===3){
        const to=pickWalk(at,3,goal)
        if(to>=0){play.jump(to);phase='settle';relaxing=true;relaxTime=dt;return true}
        return false
      }
      const e=pickEntry(at,contact,state.speed)
      if(!e)return false
      plan=e;play.jump(e.i);phase='decel'
      if(e.i>=e.brake){relaxing=true;relaxTime=dt}
      return true
    }

    if(phase==='wait'){
      // Wait for the current flight to land on a foot, then enter deceleration on that foot.
      if(contact===0)return true
      if(contact===3){
        const to=pickWalk(at,3,goal)
        if(to>=0){play.jump(to);phase='settle';relaxing=true;relaxTime=dt;return true}
        abort();return false
      }
      const e=pickEntry(at,contact,state.speed)
      if(!e){abort();return false}
      plan=e;play.jump(e.i);phase='decel'
      if(e.i>=e.brake){relaxing=true;relaxTime=dt}
      return true
    }

    if(phase==='decel'){
      // Start opening the elbows as soon as we reach the braking/walk-entry contact.
      if(!relaxing&&at>=plan.brake&&contact>0){relaxing=true;relaxTime=0}
      if(relaxing)relaxTime+=dt
      const v=speedAt(at)
      const ready=plan.isRTW
        ?(at>=plan.handoff||at>=plan.brake&&contact===3&&v<=1.85)
        :(at>=plan.brake&&(contact===3||contact>0&&v<=Math.max(goal,1.42))||at>=plan.handoff)
      if(ready||at>=end[at]-4){
        const to=pickWalk(at,contact===0?1:contact,goal)
        if(to>=0)play.jump(to)
        plan=null;phase='settle'
        if(!relaxing){relaxing=true;relaxTime=dt}
        return true
      }
      return true
    }

    // phase === 'settle': playing the captured walk; finish the elbow-opening ramp, then release.
    relaxTime+=dt
    if(relaxTime>=HOLD_OPEN+FADE_OPEN){abort()}
    return false
  }

  // 0 when inactive; ramps smoothly 0 -> 1 over OPEN_TIME from the braking contact, then eases out.
  function opening(){
    if(!relaxing)return 0
    const rise=clamp(relaxTime/OPEN_TIME,0,1),up=rise*rise*(3-2*rise)
    const fall=1-clamp((relaxTime-HOLD_OPEN)/FADE_OPEN,0,1),downFade=fall*fall*(3-2*fall)
    return Math.max(1e-4,up*downFade)
  }

  return {
    step,reset,
    get active(){return phase==='decel'||phase==='settle'&&play.held===0},
    get relaxing(){return opening()},
  }
}
