// Plays the captured gestures: the arms copy them, the trunk takes a part of them,
// and the pelvis carries the weight of the weapon and the shooting stance.
// The legs keep running whatever the arms do.
import {bones,hz,width} from '../motion/format.js'
import {clamp,deg,facing,q,smooth,turn,turnTo,v} from './math.js'

const driven=['UpperArmL','ForearmL','UpperArmR','ForearmR'],column=Object.fromEntries(bones.map(([name],i)=>[name,4*i]))

export function createTakes(data,ranges){
  const takes=Object.fromEntries(ranges.map(([name,from,to])=>[name,{from,count:to-from,end:(to-from-1)/hz}])),after=q(),part=q()
  function sample(name,t,bone,out){
    const take=takes[name];if(!take)throw Error('Missing gesture: '+name)
    const x=clamp(t*hz,0,take.count-1),i=Math.min(Math.floor(x),take.count-2),o=(take.from+i)*width+column[bone]
    return out.fromArray(data,o).slerp(after.fromArray(data,o+width),x-i)
  }
  // The chest from the ground, through hips and spine.
  function trunk(name,t,out){
    sample(name,t,'Hips',out)
    return out.multiply(sample(name,t,'Spine',part)).multiply(sample(name,t,'Chest',part))
  }
  return {sample,trunk,end:name=>takes[name].end}
}

export function createGesture({B,actor,takes,mass,stance,stride,sequence}){
  // What is on screen, and what is left of the pose before a change of gesture.
  const shown=Object.fromEntries(driven.map(n=>[n,{now:q(),gap:q()}])),trunk={now:q(),gap:q()}
  const a=q(),b=q(),none=q(),up=v(0,1,0),{state}=sequence
  let source=''
  function fade(s,goal,fresh,decay){
    if(fresh)s.gap.copy(s.now).multiply(b.copy(goal).invert())
    s.gap.slerp(none,1-decay);s.now.copy(s.gap).multiply(goal)
  }
  // How far the gestures have the body: 0 with the weapon away, 1 with it ready.
  function held(){
    const {phase,t}=state;if(phase==='ready')return 1
    if(phase==='draw')return smooth(t,0,.5)
    const end=phase==='stow'?takes.end(sequence.weapon().takes.stow):0
    return end?1-smooth(t,end-.5,end):0
  }
  // Only a part of the captured trunk when the body is busy running.
  function bendTrunk(name,t,share,fresh,decay,yaw){
    const k=sequence.weapon(),inverse=yaw.clone().invert()
    takes.trunk(name,t,a).multiply(takes.trunk(k.takes.draw,0,b).invert())
    fade(trunk,a.premultiply(b.setFromAxisAngle(up,k.blade)),fresh,decay)
    for(const [bone,part] of [['Spine',.5],['Chest',1]])
      turnTo(B[bone],facing(B[bone]).premultiply(inverse).premultiply(q().slerp(trunk.now,share*part)).premultiply(yaw))
  }
  // Aiming turns the support shoulder ahead and leans into the weapon. Swinging the
  // weapon past her, the weight goes over the support leg, the pelvis turns against
  // the chest and the knees give.
  function brace(yaw){
    const {aimed}=sequence.weapon(),{pelvis}=aimed,raised=clamp(sequence.brace,0,1),load=sequence.heft()
    if(raised<=1e-3&&load<=1e-3)return
    const {clock,pitch}=sequence,{speed}=stride,inverse=yaw.clone().invert(),hips=B.Hips.position
    // The pelvis tips over the legs: left to follow it, the feet would swing away.
    const legs=['ThighL','ThighR'].map(n=>[B[n],facing(B[n])])
    const tip=turn(deg(1.5)*load,deg(5)*load,deg(-2)*load).multiply(q().slerp(turn(pelvis.pitch,pelvis.turn,0),raised))
    turnTo(B.Hips,facing(B.Hips).premultiply(inverse).premultiply(tip).premultiply(yaw))
    for(const [bone,was] of legs)turnTo(bone,was)
    // Held still she breathes, and her weight wanders over the feet.
    const halt=1-smooth(speed,.15,.7),still=raised*halt,wander=(f,o)=>Math.sin(clock*f+o)+.6*Math.sin(clock*f*1.7+o*2)
    // Takes made for aiming bring their own pelvis height.
    const own=stride.own*smooth(speed,.1,.5)
    hips.x+=.006*wander(.55,0)*still+.024*load
    hips.y-=((pelvis.drop+(.019-pelvis.drop)*stride.step)*(1-own))*raised+.012*load
    hips.z+=pelvis.ahead*raised+.005*wander(.4,2)*still
    B.Hips.updateMatrixWorld(true)
    const {breath,lean}=mass.state
    for(const [bone,part,share] of [['Spine',.4,.9],['Chest',.85,.95]]){
      const roll=-.02*lean*still*(part>.5?.4:1)
      // Spine and chest follow the sight up and down.
      const pose=turn(pitch*part+aimed.lean-.007*breath*still,aimed.turn+.007*wander(.7,1)*still,roll)
      turnTo(B[bone],facing(B[bone]).slerp(mass.alive(bone,raised,halt,pose).premultiply(yaw),raised*share))
    }
  }
  function copyArms(name,t,hold,fresh,decay){
    for(const k of driven){
      fade(shown[k],takes.sample(name,t,k,a),fresh,decay)
      const from=k.startsWith('Upper')?B.Chest:B['UpperArm'+k.at(-1)]
      turnTo(B[k],facing(B[k]).slerp(facing(from).multiply(shown[k].now),hold*(k.endsWith('L')?1-state.solo:1)))
    }
  }
  function play(dt){
    const hold=held();B.Hips.getWorldPosition(stance.pelvis)
    // In a step the weight goes over the other foot, also when the last one comes after the weapon is away.
    if(stance.state.lean){B.Hips.position.x+=.03*stance.state.lean;B.Hips.updateMatrixWorld(true)}
    if(state.phase==='away'){source='';return hold}
    const [name,t]=sequence.current(),fresh=source&&source!==name,decay=Math.exp(-dt/.07),yaw=facing(actor)
    bendTrunk(name,t,hold*(1-.82*smooth(stride.speed,.5,4)),fresh,decay,yaw)
    brace(yaw);copyArms(name,t,hold,fresh,decay)
    source=name;B.Chest.updateMatrixWorld(true)
    return hold
  }
  return {play,reset(){source='';for(const s of [trunk,...Object.values(shown)])s.gap.identity()}}
}
