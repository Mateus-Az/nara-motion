// What the body is doing, in one word, judged from how it really moves.

function wordFor({speed,gain,turn},backward){
  if(Math.abs(turn)>1.4)return 'turning'
  if(speed<.2)return 'idle'
  if(gain<-1.8)return 'braking'
  if(gain>2)return 'starting'
  if(backward)return 'backward'
  return speed>3.6?'running':speed>2?'jogging':'walking'
}

export function createReading({state,ragdoll}){
  const m={speed:0,gain:0,turn:0}
  let yaw=0,word='idle',next='',held=0
  return {
    step(dt){
      if(!dt)return
      const k=1-Math.exp(-dt/.1),before=m.speed
      const spin=Math.atan2(Math.sin(state.yaw-yaw),Math.cos(state.yaw-yaw))/dt
      yaw=state.yaw
      m.speed+=(state.speed-m.speed)*k
      m.gain+=((m.speed-before)/dt-m.gain)*k
      m.turn+=(spin-m.turn)*k
      const now=ragdoll.phase?'down':wordFor(m,state.vx*Math.sin(state.yaw)+state.vz*Math.cos(state.yaw)<-.2)
      // A word has to last a moment before it replaces the other one.
      held=now===next?held+dt:0;next=now
      if(held>.1)word=now
    },
    reset(){Object.assign(m,{speed:0,gain:0,turn:0});yaw=state.yaw;word='idle';next='';held=0},
    get state(){return word},
    get feet(){const {left,right}=state.contact;return left?right?'both':'left':right?'right':'air'},
  }
}
