// Whole-body motion matching. The capture owns pose and travel: the body moves as
// the performer moved, and light corrections keep it on the player's path.
// Method: Clavet, GDC 2016, and Holden et al. 2020. This file is the order of one
// frame; each step is a module of its own. See docs/ARCHITECTURE.md.
import {clamp,wrap} from './maths.js'
import {events} from './takes.js'
import {createPlayback} from './playback.js'
import {createCommand} from './command.js'
import {createChoice} from './choice.js'
import {createRoot} from './root.js'
import {createFeet,createLocks,measureSole} from './feet.js'
import {createLegs} from './legs.js'
import {createLean} from './lean.js'
import {createBreath} from './breath.js'
import {createTurn} from './turning.js'
import {createWeight} from './weight.js'
import {createTransfer} from './transfer.js'
import {createHead} from './head.js'
import {createLow} from './crouch.js'
import {createKneel} from './kneeling.js'
import {limitArms} from './free-arms.js'
import {beside} from './obstacle.js'

// `rig` is the skeleton, `model` the object that carries it over the floor.
export function createMatcher(library,model,rig){
  const {Hips}=rig.bones,locks=createLocks(),{sole,tip}=measureSole(model,rig)
  // state: where the body is and what it does, for everyone to read. sim: where the command alone would lead.
  const state={x:0,z:0,yaw:0,speed:0,vx:0,vz:0,contact:{left:false,right:false},clip:''}
  const sim={x:0,z:0,vx:0,vz:0,ax:0,az:0,yaw:0,w:0}
  const play=createPlayback(library,rig),command=createCommand(state,sim)
  const head=createHead(rig,state,sim),weight=createWeight(rig,state),crouch=createLow(rig,state)
  const kneel=createKneel(rig.bones,state),breath=createBreath(rig.bones,library,state)
  const transfer=createTransfer(rig.bones,library,state),turnPlan=createTurn(rig.bones,state,locks,library)
  const choice=createChoice({library,play,state,sim,command,locks,crouch,turnPlan})
  const root=createRoot({library,state,sim,command,choice,locks,weight,crouch})
  const legs=createLegs({rig,state,command,weight,crouch}),lean=createLean({library,rig,state,sim,command,choice})
  const feet=createFeet({library,rig,state,command,locks,transfer,legs,sole,tip})
  let spinning=0 // s: the take is still turning her on the spot, so the shooting stance waits

  // 'away': the weapon is stowed and the arms are free.
  const carrying=()=>!!matcher.arms&&matcher.arms.state.phase!=='away'
  const aim=()=>matcher.arms?.state.aim??0

  // dt in seconds; x, z the velocity asked for in the world; face the heading to look at, or undefined.
  function step(dt,x,z,face){
    const {low}=matcher
    let {acting}=matcher,armed=carrying()
    // An event plays to its exit mark; there the search takes over at once.
    if(acting&&play.cursor>=acting.end){choice.release(acting.lands);matcher.acting=acting=null;play.held=9;command.fresh=command.bend=0}
    // In front of a wall leave a step to gather for a vault.
    const wall=acting?.vault?null:beside(matcher.wall,state)
    if(wall&&wall.side*z>0&&Math.abs(wall.z-state.z)<wall.half+1.05)z=0

    settleRoot(dt,x,z,face)
    const {arc}=turnPlan
    command.read(dt,x,z,face,arc,low)
    crouch.step(dt,low,command.goal>.1)
    command.step(dt,choice.look(low,face!==undefined&&armed))
    play.held+=dt
    choice.step(dt,{acting,arms:matcher.arms,armed,sighted:face!==undefined})

    const {going,turning,rebound}=command
    // Free: nothing but the takes moves her.
    const free=face===undefined&&!acting&&!arc&&!rebound&&!turnPlan.support&&!low&&!crouch.down&&!armed
    let i=Math.floor(play.cursor)
    const rate=choice.rate(dt,i,{acting,free,sight:root.sight})
    if(crouch.down&&!low&&play.held===0&&going&&crouch.blend<.5)play.keepVelocity(i,rate,state)
    if(choice.landed)play.keepVelocity(i,rate,state)
    // Shorter, quicker steps in a sighted walk; the speed of the root stays the same.
    const stride=matcher.arms?.stepScale?.()??1
    // Out of a reversal the fall is never slowed down.
    const falling=rebound&&going&&!choice.contact&&state.speed>1
    play.advance(dt,falling?Math.max(rate,1):rate,stride,!!acting?.vault)
    i=Math.floor(play.cursor)
    const f=play.cursor-i,travel=play.travel(i,f,rate)
    const speed=root.step(dt,i,travel,{acting,wall,frame:acting?play.cursor-acting.base:0})
    state.clip=library.nameAt(i)
    lean.free=free&&!state.turning&&speed>.5

    play.pose(i,f)
    breath.step(dt,i,command.goal)
    if(state.turning){
      turnPlan.travel(dt,sim,face!==undefined,travel[0],travel[1])
      if(arc)root.still()
      else turnPlan.pelvis()
    }
    root.look(dt,face)
    root.sight=kneel.follow(dt,root.sight)
    root.face(Hips)
    model.position.set(state.x,0,state.z);model.rotation.y=state.yaw+root.sight
    model.updateMatrixWorld(true)

    // From here on the pose is solved in the world: trunk and arms, then feet, then what looks and holds.
    weight.step(dt,command.goal>.1,aim(),armed,sim.w)
    transfer.step(dt,i,going&&!armed&&!rebound&&face===undefined,turning,wrap(command.facing-state.yaw))
    matcher.arms?.pose(dt,state.speed)
    armed=carrying()
    head.step(dt,armed,lean);crouch.hands(armed);limitArms(rig.bones,armed,acting?0:state.speed,dt,choice.relaxing)
    spinning=!going&&(Math.abs(root.sight)>.3||Math.abs(travel[2])>.6)?.15:Math.max(0,spinning-dt)
    if(state.turning&&!arc)turnPlan.place(dt,matcher.arms?.stance?.target)
    else plant(dt,i,stride,armed)
    if(arc)arc.finish()
    kneel.place(dt,low&&crouch.down>.98&&!acting,command.goal,face,crouch.contacts(locks),matcher.arms)
    head.bend(dt,free&&!state.turning&&state.speed>.5,turning,lean)
    swingArms(dt,i,speed,armed)
    grip(dt,armed)
  }

  // Before the take advances: hands the corrections of the last frame to whoever has the body now.
  function settleRoot(dt,x,z,face){
    const {low,acting}=matcher
    if((low||acting)&&turnPlan.support)turnPlan.reset(sole[2])
    else if(low&&state.turning)turnPlan.reset()
    // The low supports hold through the last frames of the rise as well.
    if(low||crouch.down||!acting&&turnPlan.read(dt,x,z,face,matcher.arms,sole[2]))root.settle()
    else root.haul(dt)
  }

  // Feet on the floor, pelvis over them, then the legs in between.
  function plant(dt,i,stride,armed){
    const {arc,support}=turnPlan,event=matcher.acting,pivot=support?.pivot??sole[2]
    // Events are eased in and out over both cuts.
    const ramp=event?clamp(Math.min(play.cursor-event.base-event.start,event.end-play.cursor)/14,0,1):0
    const loosen=ramp*ramp*(3-2*ramp),slide=event?.kind===events.sideDodge
    // Standing with a weapon in hand, stance.js moves the feet.
    const stance=!spinning&&!command.low&&state.speed<.2&&!command.x&&!command.z&&armed
    feet.place(dt,i,{pivot,stride,support,stance,event,slide})
    lean.step(dt,i,arc,root.sight,event?.vault||slide?1-loosen:1)
    weight.plant(locks)
    transfer.pelvis(root.sight)
    support?.clearance()
    if(arc)Hips.position.y-=arc.compression
    turnPlan.pushOff(command.reversal)
    crouch.plant(aim(),root.sight,locks,pivot,command.x,command.z)
    Hips.updateMatrixWorld(true)
    for(const l of locks)legs.solve(l,dt,{pivot,sole,tip:lean.tip,loosen})
    state.contact={left:!!library.down(i,0),right:!!library.down(i,1)}
    const landing=command.reversal?.landing
    if(landing?.down)state.contact[landing.l.s==='L'?'left':'right']=true
    crouch.check(dt)
    const contact=crouch.contacts(locks)
    if(contact!==locks)state.contact={left:contact[0].on,right:contact[1].on}
  }

  // How freely the arms may swing past the body. The hand still sweeps past the thigh on the
  // last braking step, so it waits for a sustained running take before the swing widens.
  function swingArms(dt,i,speed,armed){
    const {going,rebound}=command,wide=rig.runClearance>0
    const striding=armed?speed>1.8&&(going||wide):going&&speed>2.2&&library.long[i]&&(play.held>.25||wide)
    const open=striding&&!turnPlan.arc&&!turnPlan.support
    rig.runClearance=matcher.acting||command.low||crouch.down?0:clamp(rig.runClearance+(open?dt/.16:-dt/(rebound?.24:.85)),0,1)
  }

  // Last, the hands onto the weapon, over what the body ended up doing.
  function grip(dt,armed){
    const {arms,acting,low}=matcher;if(!arms)return
    // A standing stance cannot use a foot above the hips as ground, nor lift hips that are on it.
    if(acting?.kind===events.slide||acting?.vault&&!armed&&!state.contact.left&&!state.contact.right)arms.grip(dt)
    else if(low||crouch.down)arms.grip(dt,{
      ...state,want:9,feet:null,lowBlend:crouch.blend,lowPlant:crouch.planted,contact:{...state.contact},
    })
    else arms.grip(dt,spinning&&!state.turning?{...state,want:1,speed:Math.max(state.speed,.4)}:state,turnPlan.support)
  }

  function reset(x=0,z=0,yaw=0){
    matcher.acting=null
    limitArms(rig.bones,false,0,1e9) // forgets the pace of the last run
    transfer.reset();turnPlan.reset();kneel.reset();matcher.arms?.reset()
    Object.assign(state,{x,z,yaw,speed:0,vx:0,vz:0});Object.assign(sim,{x,z,vx:0,vz:0,ax:0,az:0,yaw,w:0})
    play.reset();command.reset(yaw);choice.reset();root.reset();feet.reset();breath.reset()
    head.reset();weight.reset();crouch.reset();lean.reset()
    rig.runClearance=0
    // The first pose is taken standing, even after a crouched run.
    const {low}=matcher
    matcher.low=false;step(1/60,0,0);matcher.low=low
  }

  // `arms`, when set, layers weapon gestures over the matched body. `low`: crouch.
  // `wall`: an obstacle in the way. `acting`: the event that plays, see actions.js.
  const matcher={
    step,reset,state,sole,weight,arms:null,low:false,wall:null,acting:null,jump:play.jump,
    get locks(){return kneel.contacts??crouch.contacts(locks)},get cursor(){return play.cursor},
  }
  return matcher
}
