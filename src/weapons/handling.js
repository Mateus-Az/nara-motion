// Weapons on the motion matched body. The captured gesture brings the hand to the
// weapon and moves the trunk. From there the weapon follows a route a person can
// carry it through, clear of the body, and both arms hold on to it.
import {createArmSolver,createBodyLimits} from '../motion/limits.js'
import {createStance} from '../motion/stance.js'
import {createLoad} from './carry.js'
import {createGesture,createTakes} from './gesture.js'
import {createFingers,createGrips,palm} from './grips.js'
import {createHolsters} from './holster.js'
import {at,clamp,facing,glide,hump,q,smooth,turn,v} from './math.js'
import {createOneHand} from './one-hand.js'
import {createPistol} from './pistol/index.js'
import {createPlacement} from './placement.js'
import {createReload} from './reload.js'
import {createCarbine} from './rifle.js'
import {createSequence} from './sequence.js'
import {createSight} from './sight.js'
import {createStride} from './stride.js'
import {createWallGuard} from './wall.js'

// Takes made for aiming carry this in their name.
const aimingTake=/_aim/

function createGuns(actor){
  const guns={rifle:createCarbine(),pistol:createPistol()}
  for(const o of [guns.rifle.root,guns.pistol.root,guns.pistol.holster]){
    actor.add(o)
    o.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;o.frustumCulled=false}})
  }
  return guns
}

export function createArms(rig,actor,data,ranges){
  const B=rig.bones;rig.model.updateMatrixWorld(true)
  const guns=createGuns(actor),{grips,kneel}=createGrips(guns),fingers=createFingers(B)
  const takes=createTakes(data,ranges),limits=createBodyLimits(B),stance=createStance(B,actor),mass=createLoad(B,actor)
  // The firing arm is solved twice while the weapon is on its way: on the grip in
  // the ready pose, and on the grip in the holder. `loader` is the support arm with a cell.
  const limbs={L:createArmSolver(B,'L'),R:createArmSolver(B,'R')},holder=createArmSolver(B,'R'),loader=createArmSolver(B,'L')
  for(const arm of [limbs.R,holder])arm.give=mass.give.R
  for(const arm of [limbs.L,loader])arm.give=mass.give.L
  const kit={B,actor,guns,takes,mass,stance,limbs,loader}
  kit.stride=createStride(kit);kit.sequence=createSequence(kit)
  kit.holsters=createHolsters(kit);kit.sight=createSight(kit);kit.wall=createWallGuard(B)
  const {stride,sequence,holsters,sight,wall}=kit,{state}=sequence
  const gesture=createGesture(kit),oneHand=createOneHand(kit),placement=createPlacement(kit),cells=createReload(kit)

  const neutral={R:B.HandR.quaternion.clone(),L:B.HandL.quaternion.clone()}
  // The firing arm as it hangs with empty hands: where it goes when it lets go of the rifle.
  const hang={upper:q(),elbow:0,roll:0,bend:0,tilt:0}
  // The weapon in the world.
  const P=v(),Q=q();let held=0,trail=0

  // Wrist and hand on a grip of the weapon where it is now.
  const spot=s=>grips[state.kind][s].p.clone().applyQuaternion(Q).add(P),hold=s=>Q.clone().multiply(grips[state.kind][s].q)
  const palmOf=s=>palm[s].clone().applyQuaternion(facing(B['Hand'+s])).add(at(B['Hand'+s]))
  // Moves the weapon to a hand that stopped short of the grip.
  const follow=hand=>P.copy(palm.R).applyQuaternion(hand).add(at(B.HandR)).sub(grips[state.kind].rear.clone().applyQuaternion(Q))
  const showGun=()=>{const {root}=guns[state.kind];holsters.place(root,P,Q);root.updateMatrixWorld(true)}

  // Before the feet are placed: arms and a share of the trunk.
  function pose(dt,speed){
    stride.follow(dt,speed);sequence.advance(dt);oneHand.step(dt)
    // The swing she would have with free hands moves what she carries.
    mass.read(dt,facing(actor))
    stride.read(dt,state.kind==='rifle'&&state.phase==='ready'&&!sequence.reload)
    held=gesture.play(dt)
    stride.leanOut(held,state.aim)
    mass.trunk(dt,state.kind,held*glide(sequence.route(),.3,1),clamp(sequence.brace,0,1),1-stride.step,facing(actor))
    limits.trunk(dt)
  }

  // Standing or coming to a halt she steps into the stance; on the move the feet
  // are the matcher's. `body.feet`, when given, is the stance asked instead.
  function stand(dt,body,armed){
    const own=!!body&&aimingTake.test(body.clip);stride.own+=((own?1:0)-stride.own)*(1-Math.exp(-dt/.1))
    if(!body)return
    const {speed,want,contact}=body,k=sequence.weapon();trail+=(speed-trail)*(1-Math.exp(-dt/.25))
    const halting=!(want>.1)&&(speed<.35||speed<1.8&&trail-speed>.3)
    const ready=armed&&halting&&sequence.route()>.3?(state.guard>.35?k.aimed:k.rest).feet:null
    stance.place(dt,body.feet!==undefined?body.feet:ready,contact,speed>.35,own?null:body,state.aim)
  }

  // How far each hand is on its way to the weapon, and how far it is closed.
  function reach(k,u){
    const {phase,t,solo}=state
    let right=1,left=1,shut=1
    if(phase==='draw'){
      const [grab]=k.draw;right=clamp(t/(grab-.01),0,1);left=smooth(u,...k.both)
      shut=Math.max(.3*glide(right,0,.35),smooth(t,grab-.10,grab))
    }else if(phase==='stow'){
      const [put]=k.stow,[early,span]=k.raise?[.15,.7]:[-.04,takes.end(k.takes.stow)-put-.06]
      right=1-clamp((t-put+early)/span,0,1);left=k.raise?smooth(u,...k.both):1-glide(t,0,.36)
      shut=Math.max(.3*glide(right,0,.7),1-smooth(t,put-.02,put+.14))
    }
    if(sequence.reload)left=1-glide(sequence.reload,.04,.4)
    else if(solo>0)left=Math.min(left,1-solo)
    return {right,left,shut}
  }

  // This frame as shares from 0 to 1: u along the route, raised in aim, guard,
  // busy reloading, free of both, run and pump at a run, knee on one knee.
  function read(dt,body){
    const k=sequence.weapon(),u=sequence.route(),{reload}=sequence,end=takes.end(k.takes.reload)
    const chest=facing(B.Chest),look=facing(actor).multiply(turn(sequence.pitch,0,0)),raised=smooth(state.aim,0,1),
      guard=smooth(state.guard,0,1)
    const busy=reload?smooth(reload,0,.3)-smooth(reload,end-.45,end):0
    // Carried on the move it rides closer.
    const free=(1-raised)*(1-busy)*glide(u,.6,1),run=stride.pace*free,knee=state.kind==='rifle'?(body?.kneel??0):0
    return {k,u,chest,look,raised,guard,busy,free,run,pump:run*stride.effort,knee,over:raised*sequence.settle(dt)}
  }

  function moveHead({k,u,chest,look,guard,busy}){
    const {clock,reload}=sequence
    if(state.kind==='rifle'&&u<1)sight.dodge(hump((u-.02)/.75),chest)
    // At rest she looks around.
    const scan=(1-guard)*(1-busy)*glide(u,.8,1)*(1-stride.pace)
    if(scan>.01)sight.glance(at(B.Head).add(v(Math.sin(.5*Math.tanh(2.2*Math.sin(clock*.62))),-.06,1).applyQuaternion(look)),.8*scan)
    if(!busy)return
    const end=takes.end(k.takes.reload)
    sight.glance(k.aimed.mag.clone().applyQuaternion(Q).add(P),.4*(smooth(reload,.02,.4)-smooth(reload,end-.5,end-.1)))
  }

  // Too far or too near for an arm: the weapon gives way, the contact does not.
  // Aimed, it gives way along the line of sight.
  function giveWay({look,raised,busy}){
    const line=v(0,0,1).applyQuaternion(look),gap=v()
    for(let i=0;i<8;i++)for(const s of busy?['R']:['L','R']){
      limbs[s].pull(spot(s),gap)
      P.add(gap.lerp(line.clone().multiplyScalar(1.15*gap.dot(line)),raised))
    }
    mass.recoil(P,Q)
  }

  // The weapon between its holder and the ready pose, in the hand that leads it.
  function underway(dt,{k,u},right){
    holsters.socket(state.kind,P,Q);P.add(k.slide.clone().multiplyScalar(glide(u,0,k.slid)).applyQuaternion(Q))
    const end=takes.end(k.takes.stow),letGo=state.phase==='stow'&&k.raise&&state.t<end
    if(right<=0&&!letGo){holder.rest();limbs.R.loose();return}
    holder.solve(spot('G'),hold('G'),v(0,1,0).applyQuaternion((k.raise??k.pass).upper),dt)
    // The arm goes from joint pose to joint pose, so every frame is one a person
    // can hold: free, raised, on the grip, past the body, ready.
    if(right<1){
      if(k.raise)holder.toward(k.raise,1-glide(right,k.over,1))
      if(letGo){holder.toward(hang,1-glide(right,0,k.raised));holder.toward(limbs.R.free,glide(state.t,end-.3,end))}
      else holder.toward(limbs.R.free,1-glide(right,0,k.raise?k.raised:1))
    }else if(u>0){
      const racked={p:P.clone(),q:Q.clone()},{G,R}=grips[state.kind]
      holder.toward(k.pass,glide(u,k.leave,k.passed))
      // From here the weapon is fixed in the hand that leads it, and the hand
      // settles around the grip on the way.
      const hand=holder.toward(limbs.R.now,glide(u,k.join,1))
      Q.copy(hand).multiply(q().slerpQuaternions(G.q,R.q,u).invert());follow(hand)
      // Until it is clear of its holder, the holder guides it.
      const guided=1-smooth(u,.4*k.slid,k.slid);P.lerp(racked.p,guided);Q.slerp(racked.q,guided)
    }
  }
  function firingArm(dt,f,right,body){
    // Where the wrist stops short of the grip, the weapon gives those millimetres.
    if(f.u>0){const hand=limbs.R.solve(spot('R'),hold('R'),placement.elbow('R',f,body),dt);if(f.u===1)follow(hand)}
    else limbs.R.rest()
    if(f.u<1)underway(dt,f,right);else holder.rest()
    showGun()
  }

  // Where the support wrist stops short, the weapon turns that fraction of a degree
  // about the firing hand. Only with the hand on the grip: one on its way holds nothing.
  function settleOn(left){
    const pivot=grips[state.kind].rear.clone().applyQuaternion(Q).add(P)
    const want=palm.L.clone().applyQuaternion(hold('L')).add(spot('L')).sub(pivot),got=palmOf('L').sub(pivot)
    const by=q().slerp(q().setFromUnitVectors(want.normalize(),got.normalize()),(left-.9)/.1)
    Q.premultiply(by);P.sub(pivot).applyQuaternion(by).add(pivot);showGun()
  }
  // Returns how far the hand is closed. It lets go for a reload, and comes back to
  // meet the weapon wherever it is.
  function supportArm(dt,f,left,pole){
    const {k,u,chest}=f,{reload}=sequence,{phase,t,solo}=state,arm=limbs.L
    const back=reload?glide(reload,k.load[3]+.05,takes.end(k.takes.reload)-.03):0
    if(left>0||reload){
      const aside=k.off.clone().multiplyScalar(glide(1-Math.max(left,back),0,.5)).applyQuaternion(Q)
      arm.solve(spot('L').add(aside),hold('L'),pole,dt)
    }else arm.rest()
    if(phase==='ready'&&left>.9&&!reload&&u===1)settleOn(left)
    if(reload)return cells.step(dt,P,Q,k,chest,left,back)
    loader.rest()
    // With the weapon behind her the hand waits where it will come over, or goes home from there.
    const haul=sequence.haul(),home=phase==='ready'?1:k.raise||phase==='stow'?glide(haul,.06,.70):glide(t,.04,.5)
    const near=Math.min(1-.9*solo,home)
    if(left<=0){arm.rest();arm.loose()}
    if(left<1)arm.toward(k.meet,1-left)
    if(near<1)arm.toward(arm.free,1-near)
    // Half curled already on its way to the weapon, shut as the palm comes to it.
    if(!k.close||phase==='ready')return phase==='draw'?Math.max(left,.5*smooth(haul,0,.25)):left
    const gap=palmOf('L').distanceTo(palm.L.clone().applyQuaternion(hold('L')).add(spot('L')))
    return Math.max(phase==='draw'?.5*smooth(haul,0,.25):0,1-smooth(gap,...k.close))
  }
  // Read at the palm, so a hand that sits turned on the grip counts too.
  function measure(u,right,left){
    const miss=(s,grip)=>palmOf(s).distanceTo(palm[s].clone().applyQuaternion(hold(grip)).add(spot(grip)))
    state.error=0
    if(right===1&&(u===1||!u))state.error=miss('R',u?'R':'G')
    if(left===1&&!sequence.reload)state.error=Math.max(state.error,miss('L','L'))
  }

  // After the feet: the body is final, so contact can be exact. `support` is the
  // contact of the feet, if there is one.
  function grip(dt,body,support){
    const armed=state.phase!=='away',closed={R:0,L:0}
    stand(dt,body,armed);limits.feet(support)
    // The solvers start from the neutral palm. A free wrist has already been
    // fitted to the running forearm.
    if(armed)for(const s of ['R','L']){B['Hand'+s].quaternion.copy(neutral[s]);B['Hand'+s].updateMatrixWorld(true)}
    holsters.hang(P,Q)
    for(const arm of [limbs.L,limbs.R,holder,loader])arm.loose()
    if(armed){
      const f=read(dt,body),{k,u}=f,{right,left,shut}=reach(k,u),gun=guns[state.kind]
      kneel(f.knee);placement.place(dt,P,Q,f,body);oneHand.carry(P,Q,f.chest);moveHead(f)
      const pole=placement.elbow('L',f,body)
      giveWay(f);firingArm(dt,f,right,body)
      closed.R=shut;closed.L=supportArm(dt,f,left,pole)
      measure(u,right,left)
      gun.update(dt,1,.3*state.kick,state.flash);cells.discard(dt,Q,k.load[0])
    }else{
      const {upper,elbow,roll,bend,tilt}=limbs.R.free;hang.upper.copy(upper);Object.assign(hang,{elbow,roll,bend,tilt})
      mass.drop();cells.forget()
      for(const arm of [limbs.L,limbs.R,holder,loader])arm.rest()
    }
    const {reload}=sequence,[,taken,,seated]=sequence.weapon().load
    // On the trigger only once she aims.
    fingers(state.kind,closed,smooth(state.aim,.45,.8),reload>taken-.1&&reload<seated+.1)
  }
  function reset(){
    for(const part of [sequence,stride,gesture,oneHand,wall,cells,limits,stance,mass])part.reset()
    for(const arm of [limbs.L,limbs.R,holder,loader])arm.rest()
    kneel(0);trail=0
  }
  // The steps of a sighted walk are shorter at the same ground speed. Takes made
  // for aiming are short already.
  const stepScale=()=>1-.14*stride.step*smooth(state.aim,0,1)*(1-smooth(stride.speed,1.5,2.2))*(1-stride.own)
  return {
    state,guns,grips,stance,walls:wall.walls,wallBlock:wall.share,fire:sequence.fire,route:sequence.route,fit:holsters.fit,
    pose,grip,reset,stepScale,tilt:x=>sequence.pitch=x,
    get aiming(){return sequence.wantAim&&!sequence.reload&&state.phase==='ready'},get pitch(){return sequence.pitch},
  }
}
