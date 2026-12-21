// The weapon as a mass carried by the whole body. Both hands, the shoulders and
// the trunk share the effort of it: the swing the capture gave to free arms goes
// to the trunk and the weapon, the weapon lags every push of the body, and a shot
// travels back from the weapon to shoulder, chest, pelvis and feet.
// Metres, seconds, kilograms. Solved in closed steps, no search, no allocation
// that grows. All the numbers are in `feel`.
import {MathUtils,Quaternion,Vector3} from 'three'

const {clamp,lerp}=MathUtils,R=Math.PI/180,v=()=>new Vector3(),q=()=>new Quaternion()
const soft=(x,most)=>{const n=x.length();return n<1e-9?x:x.multiplyScalar(most*Math.tanh(n/most)/n)}
export const feel={
  // pace in Hz and damping of the hold, on the move and in the shoulder; most it
  // gives. tight: how much firmer half way up.
  rifle:{hz:[2.5,4.4],damp:[.48,.62],give:[.045,.010],spin:[3,4.6],turn:[9,.9],ahead:.10,tight:2.8,
    // free arm swing: turn of the weapon per metre between the hands, and where it goes.
    swing:.15,shift:[-.145,.035,-.035],roll:.05,flare:[.5,.4],
    shot:{push:7,compression:.019,mass:[5,7,26,42],k:[12600,7900,6800,5200],damp:.5,flip:2.6,side:.7,hz:6}},
  pistol:{hz:[3.1,4.2],damp:[.45,.6],give:[.05,.014],spin:[3.2,4.4],turn:[14,1.1],ahead:.04,tight:1,
    swing:.11,shift:[-.155,.04,-.035],roll:.08,flare:[1.35,1.15],
    shot:{push:3.2,compression:.03,mass:[1.8,7,26,42],k:[1250,7900,6800,5200],damp:.5,flip:5.2,side:1.4,hz:4.6}},
  // What the trunk adds to its own captured swing once the arms are tied: turn, lean, tilt.
  trunk:[1.12,1.2,1.6],
  // How much of the captured step stays in a trunk that is aiming.
  aiming:[.55,.6,.9],
}
export function createLoad(B,actor){
  const world=o=>o.getWorldQuaternion(q()),at=(o,out=v())=>o.getWorldPosition(out)
  const turnTo=(o,w)=>{o.quaternion.copy(world(o.parent).invert()).multiply(w);o.updateMatrixWorld(true)}
  const asVector=(r,out)=>{
    const s=r.w<0?-1:1,l=Math.hypot(r.x,r.y,r.z),g=l<1e-7?2:2*Math.atan2(l,s*r.w)/l;return out.set(r.x*s*g,r.y*s*g,r.z*s*g)
  }
  const asTurn=(x,out)=>{const n=x.length();return n<1e-8?out.identity():out.setFromAxisAngle(axis.copy(x).divideScalar(n),n)}
  const axis=v(),a=q(),b=q(),inv=q(),u=v(),w=v()
  const e=v(),eRate=v(),s=v(),sRate=v(),was=v(),vel=v(),acc=v(),wasQ=q(),spin=v(),spinAcc=v()
  const mean={Spine:q(),Chest:q()},dev={Spine:v(),Chest:v()},hands={L:v(),R:v()},handMean={L:v(),R:v()},late=v(),lateRate=v(),steady=v(),
    still=v(),kick=v()
  const x=[0,0,0,0],xr=[0,0,0,0],flip=v(),flipRate=v()
  // swing: left hand ahead of the right, in metres, as the free arms had it. The
  // side whose arm would have gone back heaves: its shoulder and elbow come up.
  // high: usual height of the pelvis.
  const state={swing:0,high:0,breath:0,lean:0},give={L:v(),R:v()}
  let impulse=0,sideKick=0,fresh=true,held=false,clock=0,shots=0,bob=0,side=1,shift=0,next=3
  function reset(){
    fresh=true;held=false;clock=shots=bob=shift=impulse=sideKick=0;side=1;next=3
    for(const o of [e,eRate,s,sRate,vel,acc,spin,spinAcc,late,lateRate,flip,flipRate,kick,give.L,give.R])o.set(0,0,0);x.fill(0);xr.fill(0)
    Object.assign(state,{swing:0,high:0,breath:0,lean:0})
  }

  // Reads the captured body before the weapon touches it. `yaw`: heading.
  function read(dt,yaw){
    inv.copy(yaw).invert();const slow=fresh?1:1-Math.exp(-dt/.45)
    for(const n of ['Spine','Chest']){
      const now=world(B[n]).premultiply(inv);if(fresh)mean[n].copy(now);mean[n].slerp(now,slow)
      asVector(a.copy(now).multiply(b.copy(mean[n]).invert()),dev[n]);soft(dev[n],16*R)
    }
    const chest=world(B.Chest).invert(),c=at(B.Chest)
    for(const k of ['L','R']){
      u.copy(at(B['Hand'+k])).sub(c).applyQuaternion(chest);handMean[k].lerp(u,slow);hands[k].copy(u).sub(handMean[k])
    }
    const gap=clamp((hands.L.z-hands.R.z)/2,-.24,.24);state.swing+=(gap-state.swing)*(1-Math.exp(-dt/.03))
    const y=B.Hips.position.y;if(fresh)state.high=y;state.high+=(y-state.high)*slow;bob=y-state.high;fresh=false
  }
  // A mass on a soft hold, seen from the hold: it lags what the hold does.
  function pull(o,rate,drive,hz,damp,dt){
    const k=2*Math.PI*hz;rate.addScaledVector(drive,-dt).addScaledVector(o,-k*k*dt).multiplyScalar(1/(1+2*damp*k*dt))
    o.addScaledVector(rate,dt)
  }
  // Trunk and shoulders. carried, raised, still: 0 to 1. `yaw`: heading of the body.
  function trunk(dt,kind,carried,raised,still,yaw){
    const F=feel[kind],run=carried*(1-raised)*(1-still);clock+=dt;chain(dt,F.shot)
    if(run>.001){
      // With the arms tied, what they did for balance falls to the trunk. It
      // answers late, with the load on it.
      pull(late,lateRate,u.copy(dev.Chest).multiplyScalar(-((2*Math.PI*3.2)**2)),3.2,.75,dt)
      const [turn,lean,tilt]=feel.trunk
      u.set((lean-1)*late.x,(turn-1)*late.y,(tilt-1)*late.z).multiplyScalar(run)
      for(const [n,part] of [['Spine',.5],['Chest',1]])
        turnTo(B[n],asTurn(w.copy(u).multiplyScalar(part),a).multiply(world(B[n]).premultiply(inv.copy(yaw).invert())).premultiply(yaw))
    }else{late.multiplyScalar(Math.exp(-dt/.1));lateRate.multiplyScalar(Math.exp(-dt/.1))}
    // Standing, the weight goes from one leg to the other, and she breathes.
    const breath=Math.sin(clock*2*Math.PI*.27);state.breath=(breath+.25*Math.sin(clock*2*Math.PI*.54+.6))*carried
    if((next-=dt)<0){side=-side;next=2.6+1.9*Math.abs(Math.sin(clock*1.7))}
    shift+=(side-shift)*(1-Math.exp(-dt/.5));state.lean+=(shift-state.lean)*(1-Math.exp(-dt/.35))
    const hips=B.Hips.position;hips.x+=(.011*state.lean+.004*Math.sin(clock*1.9))*still*raised
    hips.z+=.005*Math.sin(clock*1.13+1)*still*raised
    // Knees take part of the bounce of a step, so the weapon need not.
    hips.y-=.45*bob*raised*(1-still);hips.z-=x[3];hips.y-=.35*Math.max(0,x[3]);B.Hips.updateMatrixWorld(true)
    const back=(x[2]-x[3])/.42,open=(x[1]-x[2])/.17*.55
    if(Math.abs(back)+Math.abs(open)>1e-5)for(const [n,part] of [['Spine',.45],['Chest',1]])
      turnTo(B[n],world(B[n]).multiply(a.setFromAxisAngle(axis.set(1,0,0),-back*part)).multiply(b.setFromAxisAngle(axis.set(0,1,0),
        -open*part)))
    // Shoulders: they carry, so they give with the load and rise on the side that heaves.
    inv.copy(world(B.Chest)).invert();const load=u.copy(e).applyQuaternion(inv).multiplyScalar(.28)
    for(const [k,s] of [['L',1],['R',-1]]){
      give[k].copy(load);give[k].y+=-s*.026*state.swing*run+.0035*state.breath*still;give[k].z+=s*.04*state.swing*run
      if(k==='R')give[k].z-=.45*(x[1]-x[2])
      soft(give[k],.024)
      const bone=B['Clavicle'+k];if(!bone)continue
      turnTo(bone,
        a.setFromAxisAngle(axis.set(0,0,1),s*give[k].y/.15).premultiply(b.setFromAxisAngle(axis.set(0,1,0),
          -s*give[k].z/.15)).premultiply(world(B.Chest)).multiply(inv).multiply(world(bone)))
    }
  }
  // Aiming, the trunk keeps the step in it: `out` is the pose it would be locked to.
  // A waiting take looks around; that much stays out of a trunk that holds its aim.
  function alive(name,raised,still,out){
    const [turn,lean,tilt]=feel.aiming,d=dev[name];raised*=1-.85*still
    return out.premultiply(asTurn(u.set(d.x*lean,d.y*turn,d.z*tilt).multiplyScalar(raised),a))
  }
  // The weapon: where it would be if it weighed nothing goes in, where it is comes out.
  function hold(dt,kind,P,Q,carried,raised,run,chest){
    const F=feel[kind],mix=p=>lerp(p[0],p[1],raised)
    // Half way up the wrists are near their stops: she holds it tighter there.
    const free=carried*(1-F.tight*raised*(1-raised))
    // Tied to both hands, the swing they had turns the weapon and carries it along.
    if(run>.001){
      const g=state.swing*run;u.set(...F.shift).multiplyScalar(g).applyQuaternion(chest);P.add(u)
      Q.premultiply(asTurn(u.set(0,-F.swing*2*g,-F.roll*2*g).applyQuaternion(chest),a))
    }
    // The shoulder it rests on has moved with the shot: that is no push on the weapon.
    P.add(u.set(0,0,x[1]).applyQuaternion(Q))
    // In the shoulder she steadies it: the arms give back part of what the step does to it.
    at(actor,still).multiplyScalar(-1).add(P);if(!held)steady.copy(still);steady.lerp(still,1-Math.exp(-dt/.45))
    P.add(soft(still.sub(steady),.03).multiplyScalar(-.45*raised))
    if(held){
      u.copy(P).sub(was).divideScalar(dt);w.copy(u).sub(vel).divideScalar(dt).clampLength(0,45);vel.copy(u);acc.lerp(w,1-Math.exp(-dt/.018))
      asVector(a.copy(Q).multiply(b.copy(wasQ).invert()),u).divideScalar(dt);w.copy(u).sub(spin).divideScalar(dt).clampLength(0,160)
      spin.copy(u);spinAcc.lerp(w,1-Math.exp(-dt/.018))
    }else{vel.set(0,0,0);spin.set(0,0,0);acc.set(0,0,0);spinAcc.set(0,0,0)}
    was.copy(P);wasQ.copy(Q);held=true
    pull(e,eRate,acc,mix(F.hz),mix(F.damp),dt)
    // Its weight sits ahead of the firing hand: pushed up, the muzzle stays behind.
    u.set(0,0,F.ahead).applyQuaternion(Q).cross(acc).divideScalar(.07)
    pull(s,sRate,w.copy(spinAcc).multiplyScalar(.8).add(u),mix(F.spin),mix(F.damp),dt)
    // Towards the body there is little room: the chest is in the way.
    soft(u.copy(e),mix(F.give)).applyQuaternion(inv.copy(chest).invert());if(u.z<0)u.z*=.4
    P.add(u.applyQuaternion(chest).multiplyScalar(free));Q.premultiply(asTurn(soft(u.copy(s),mix(F.turn)*R).multiplyScalar(free),a))
    // Breath lifts the muzzle a little, late. Then the muzzle climb of a shot.
    Q.multiply(a.setFromAxisAngle(axis.set(1,0,0),-.0042*state.breath*raised-flip.x)).multiply(a.setFromAxisAngle(axis.set(0,1,0),
      flip.y+.0025*Math.sin(clock*1.31)*raised))
  }
  // After the arms found their reach, or straight ones would swallow the shot.
  const recoil=(P,Q)=>P.add(kick.set(0,0,-x[0]).applyQuaternion(Q))
  // One impulse per shot on a chain of masses: weapon, shoulder, chest, pelvis on the feet.
  function shot(kind,by=1){impulse+=by;sideKick+=by*Math.sin(++shots*2.4)}
  function chain(dt,S){
    const n=Math.max(1,Math.ceil(dt/.0042)),h=dt/n
    for(let i=0;i<n;i++){
      // The stock and hands compress before the full impulse reaches the arms.
      const part=1-Math.exp(-h/S.compression),by=impulse*part
      xr[0]+=by*S.push/S.mass[0];flipRate.x+=by*S.flip;flipRate.y+=sideKick*part*S.side
      impulse-=by;sideKick*=1-part
      let above=0
      for(let j=0;j<4;j++){
        const m=S.mass[j],k=S.k[j],c=2*S.damp*Math.sqrt(k*m),f=k*(x[j]-(x[j+1]??0))+c*(xr[j]-(xr[j+1]??0))
        xr[j]+=h*(above-f)/m;above=f
      }
      for(let j=0;j<4;j++)x[j]+=h*xr[j]
    }
    pull(flip,flipRate,w.set(0,0,0),S.hz,.5,dt)
  }
  return {state,give,read,trunk,alive,hold,recoil,shot,reset,
    drop(){held=false;kick.set(0,0,0);e.multiplyScalar(.8);eRate.multiplyScalar(.8)},chain:x,offset:e}
}
