// What she is doing with the weapon: away, draw, ready or stow, and within ready
// the guard, the aim, the reload and the shots. Only times and shares from 0 to 1;
// where the arms go is worked out elsewhere.
import {along,clamp,glide,hump,smooth} from './math.js'
import {kinds} from './kinds.js'
import {createRecoil} from './recoil.js'

export function createSequence({takes,mass,stride}){
  // guard: 0 at rest with the weapon, 1 on guard. solo: the pistol in one hand.
  // error: metres from the palms to their grips.
  const state={kind:'rifle',phase:'away',t:0,aim:0,guard:1,solo:0,kick:0,flash:0,shots:0,error:0},recoil=createRecoil(state,mass)
  // brace: how far the body is in its shooting stance. hung: seconds since the
  // weapon went into its holder. pending: a reload that waits for the other hand.
  // pitch: how far the player looks down, in radians.
  const s={state,reload:0,pending:false,wantAim:false,clock:0,brace:0,hung:9,pitch:0,weapon:()=>kinds[state.kind],settle:recoil.settle}
  let rate=1,way=1,next=null,firing=false,calm=0,braceRate=0,aimRate=0

  function begin(phase){state.phase=phase;state.t=0;rate=way=1}
  // Same gesture backwards when the player changes their mind half way.
  function equip(on){
    const {phase}=state
    if(on&&phase==='away')begin('draw')
    else if(on&&phase==='stow')way=-1
    else if(on&&phase==='draw')way=1
    else if(!on&&phase==='draw')way=-1
    else if(!on&&phase==='ready'){if(state.aim>.02||s.reload)next='stow';else begin('stow')}
    if(!on)s.wantAim=firing=false
  }
  s.fire=name=>{
    if(kinds[name]){
      if(state.kind===name||state.phase==='away'){state.kind=name;equip(true)}
      else{next=name;equip(false)}
    }else if(name==='stow')equip(false)
    else if(name==='reload'){if(state.phase==='ready'&&!s.reload){if(state.solo>.15)s.pending=true;else s.startReload()}}
    else if(name==='aim'||name==='fire'||name==='hold'){s.wantAim=true;firing=name==='fire'}
    else if(name==='lower')s.wantAim=firing=false
  }
  s.startReload=()=>{s.reload=1e-4;s.pending=false}

  // How far the weapon is between its holder, 0, and both hands, 1. Putting it
  // away starts once the other hand lets go, and slows down more towards the end,
  // unless the weapon gives its own start, end and ease.
  s.haul=()=>{
    const {draw,stow}=s.weapon()
    if(state.phase==='draw')return clamp((state.t-draw[0])/(draw[2]-draw[0]),0,1)
    const [put,,,from=.1,to=put,ease=1.3]=stow
    if(state.phase==='stow')return (1-clamp((state.t-from)/(to-from),0,1))**ease
    return state.phase==='ready'?1:0
  }
  // Within the ends, and on them exactly: a spline through them may overshoot.
  s.route=()=>{const x=s.haul();return x<=0||x>=1?x:clamp(along(s.weapon().tempo,x),0,1)}
  // Which gesture, at which moment, the arms are copying.
  s.current=()=>{
    const {takes:own}=s.weapon()
    if(state.phase==='draw'||state.phase==='stow')return [own[state.phase],state.t]
    if(s.reload)return [own.reload,s.reload]
    return [own.aim,state.aim>0?smooth(state.aim,0,1)*takes.end(own.aim):0]
  }
  // The arm that swings a weapon past her loads the support leg, 0 to 1.
  s.heft=()=>{
    const {heft,draw,stow,swung=draw[2]}=s.weapon(),{phase,t}=state
    return heft*(1-stride.pace)*(phase==='draw'?hump((t-.08)/(swung-.08)):phase==='stow'?hump(t/(stow[0]+.25)):0)
  }

  function step(dt,k){
    if(state.phase==='draw'||state.phase==='stow'){
      const draw=state.phase==='draw'
      rate+=(way-rate)*(1-Math.exp(-dt/.06))
      state.t+=dt*rate*(draw?k.draw[state.t<k.draw[0]?1:3]:k.stow[state.t<k.stow[0]?1:2])
      if(state.t>=(draw?k.draw[2]:takes.end(k.takes.stow)))begin(draw?'ready':'away')
      else if(state.t<=0)begin(draw?'away':'ready')
    }
    if(state.phase==='away'&&kinds[next]){state.kind=next;next=null;equip(true)}
    if(state.phase==='ready'&&next==='stow'&&state.aim<.02&&!s.reload){next=null;begin('stow')}
  }
  function raise(dt,k){
    // Nothing to do for a while: the weapon comes down.
    calm=state.phase!=='ready'||s.wantAim||s.reload||stride.speed>2?0:calm+dt
    state.guard+=clamp((calm<2.6?1:0)-state.guard,-dt/1.1,dt/.4)
    // The base comes first: from rest she starts to step before the weapon rises.
    const goal=s.wantAim&&!s.reload&&state.guard>.6&&s.route()>=k.clear?1:0
    const base=state.phase!=='stow'?.5*state.guard*(1-stride.step)*glide(s.route(),.1,.8):0
    const want=base+(1-base)*smooth(state.aim,0,.42),y=2*Math.LN2/.085,j=braceRate+(s.brace-want)*y,f=Math.exp(-y*dt)
    s.brace=want+f*(s.brace-want+j*dt);braceRate=f*(braceRate-j*y*dt)
    aimRate+=(clamp((goal-state.aim)/.05,-k.aim,k.aim)-aimRate)*(1-Math.exp(-dt/.04))
    state.aim=clamp(state.aim+aimRate*dt,0,1)
    if(Math.abs(goal-state.aim)<.004&&Math.abs(aimRate)<.15){state.aim=goal;aimRate=0}
  }
  // A new cell and a weapon dropped into its holder both push the body a little.
  function bumps(dt,k){
    if(s.reload){
      if(s.reload<k.load[3]&&s.reload+dt*1.25>=k.load[3])mass.shot(state.kind,.22)
      s.reload+=dt*1.25;if(s.reload>=takes.end(k.takes.reload))s.reload=0
    }
    const was=s.hung
    s.hung=state.phase==='stow'&&s.haul()<=0?(was>8?0:was+dt):state.phase==='away'?was+dt:9
    if(!s.hung&&was)mass.shot(state.kind,.16)
  }
  s.advance=dt=>{
    // The weapon may change on the way: this step still ends with the numbers it began with.
    const k=s.weapon();s.clock+=dt
    step(dt,k);raise(dt,k);bumps(dt,k);recoil.step(dt,firing,s.reload,k.beat)
    if(state.phase!=='ready')s.pending=false
  }
  s.reset=()=>{
    recoil.reset();Object.assign(state,{kind:'rifle',phase:'away',t:0,aim:0,guard:1,solo:0})
    Object.assign(s,{reload:0,pending:false,wantAim:false,clock:0,brace:0,hung:9})
    way=1;next=null;firing=false;calm=braceRate=aimRate=0
  }
  return s
}
