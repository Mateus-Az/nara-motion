// Rigid segments on joints, by extended position based dynamics in small steps.
// Method: Müller et al. 2020, "Detailed Rigid Body Simulation with Extended Position
// Based Dynamics", and Macklin et al. 2019, "Small Steps in Physics Simulation".
// Nothing here knows about a skeleton. Metres, kilograms, seconds, radians.
import {Quaternion,Vector3} from 'three'

const v=()=>new Vector3(),step=1/600,gravity=9.81
const leave=3,part=.1 // m/s: the fastest way out of a contact, and how fast what overlaps in the first pose comes apart
const swiftest=30 // rad/s: how fast a joint out of its range comes back
const a=v(),b=v(),c=v(),d=v(),n=v(),arm=v(),pull=v(),spot=v(),rel=new Quaternion(),goal=new Quaternion(),turn=new Quaternion()

// `inertia` about the axes of the segment, `balls` are {at,r}: its flesh, from its centre of mass.
export function createSegment({mass,inertia,balls,grip=.55}){
  return {p:v(),q:new Quaternion(),v:v(),w:v(),was:{p:v(),q:new Quaternion()},grip,
    light:1/mass,ease:v().set(1/inertia[0],1/inertia[1],1/inertia[2]),
    balls:balls.map(({at,r})=>({at:v().copy(at),r,c:v(),low:0}))}
}

function spin(o,by){
  const {q}=o,{x,y,z,w}=q,{x:i,y:j,z:k}=by
  q.set(x+.5*(i*w+j*z-k*y),y+.5*(j*w+k*x-i*z),z+.5*(k*w+i*y-j*x),w-.5*(i*x+j*y+k*z)).normalize()
}
// The world inverse inertia of a segment times a vector, in place.
function eased(o,u){
  const {q,ease}=o
  turn.copy(q).conjugate();return u.applyQuaternion(turn).multiply(ease).applyQuaternion(q)
}
// Moves the point `ra` of one body by `by` against the point `rb` of another, each by its share.
function shove(A,ra,B,rb,by){
  const far=by.length();if(far<1e-12)return
  n.copy(by).divideScalar(far)
  a.crossVectors(ra,n);const wa=A.light+a.dot(eased(A,b.copy(a)))
  let wb=0;if(B){c.crossVectors(rb,n);wb=B.light+c.dot(eased(B,d.copy(c)))}
  const l=far/(wa+wb)
  A.p.addScaledVector(n,l*A.light);spin(A,b.multiplyScalar(l))
  if(B){B.p.addScaledVector(n,-l*B.light);spin(B,d.multiplyScalar(-l))}
}
// Turns `B` against `A` by up to `by`, with at most `torque`, as a spring of `stiffness`.
function twist(A,B,by,most,torque=Infinity,stiffness=Infinity){
  const angle=by.length();if(angle<1e-9)return
  n.copy(by).divideScalar(angle)
  const wa=n.dot(eased(A,b.copy(n))),wb=n.dot(eased(B,d.copy(n)))
  const l=Math.min(Math.min(angle,most)/(wa+wb+1/(stiffness*step*step)),torque*step*step)
  spin(A,b.multiplyScalar(-l));spin(B,d.multiplyScalar(l))
}
// What turns `from` into `to`, as a rotation vector.
function between(from,to,out){
  turn.copy(from).conjugate().premultiply(to);const s=turn.w<0?-1:1,l=Math.hypot(turn.x,turn.y,turn.z)
  return out.set(turn.x,turn.y,turn.z).multiplyScalar(l<1e-7?2*s:2*s*Math.atan2(l,s*turn.w)/l)
}

// From the nearest point of a box to `at`: the normal into `out`, the distance returned, below zero inside.
function outOf(box,at,out){
  const base=box.base??0,dx=at.x-box.x,dy=at.y-base,dz=at.z-box.z,hx=box.width/2,hz=box.depth/2
  out.set(dx-Math.min(hx,Math.max(-hx,dx)),dy-Math.min(box.height,Math.max(0,dy)),dz-Math.min(hz,Math.max(-hz,dz)))
  const far=out.length();if(far){out.divideScalar(far);return far}
  const ways=[[Math.abs(dx)-hx,Math.sign(dx)||1,0,0],[Math.abs(dz)-hz,0,0,Math.sign(dz)||1],[dy-box.height,0,1,0]].sort((p,q)=>q[0]-p[0])[0]
  out.set(ways[1],ways[2],ways[3]);return ways[0]
}

// joints: {a,b,at: the joint from the centre of `a`, to: from the centre of `b`,
//   limit(turned, out): the nearest turn of b against a that a person can hold,
//   aim: the turn its muscles ask, strength 0 to 1 of `torque`, damping: how fast its flesh stops a swing, 1/s}
// pairs: [segment, ball, segment, ball] that may touch.
export function createWorld(bodies,joints,pairs){
  const world={boxes:[],bodies,time:0,drag:.2,speed:0,pushes:[]}
  const met=pairs.map(([A,i,B,j])=>({A,i:A.balls[i],B,j:B.balls[j],gap:0,least:0}))
  let left=0,near=met,ticks=0

  const place=(o,k)=>k.c.copy(k.at).applyQuaternion(o.q).add(o.p)
  function reset(){
    left=world.time=ticks=0;world.pushes.length=0;world.drag=.2
    // What touches or overlaps in the pose she falls from, bent toes too, may stay as close as it is.
    for(const o of bodies)for(const k of o.balls){place(o,k);k.low=Math.min(0,k.c.y-k.r)}
    for(const m of met){m.gap=m.i.r+m.j.r;m.least=Math.min(m.gap,m.i.c.distanceTo(m.j.c))}
  }

  // A touching point: out along `along` by `deep`, and held by friction.
  function touch(A,ra,B,rb,along,deep){
    // The way the point has come since the step began.
    pull.copy(ra).applyQuaternion(turn.copy(A.q).conjugate()).applyQuaternion(A.was.q).add(A.was.p)
    pull.subVectors(spot.copy(A.p).add(ra),pull)
    if(B)pull.sub(spot.copy(B.p).add(rb)).add(spot.copy(rb).applyQuaternion(turn.copy(B.q).conjugate()).applyQuaternion(B.was.q).add(B.was.p))
    const into=pull.dot(along),out=Math.min(deep,Math.max(0,-into)+leave*step)
    pull.addScaledVector(along,-into)
    const slip=pull.length(),hold=Math.min(slip,out*(B?Math.min(A.grip,B.grip):A.grip))
    if(slip>1e-12)pull.multiplyScalar(-hold/slip)
    shove(A,ra,B,rb,pull.addScaledVector(along,out))
  }
  const along=v(),ra=v(),rb=v()
  function contacts(){
    for(const o of bodies)for(const k of o.balls){
      place(o,k)
      const under=k.c.y-k.r;k.low=Math.min(0,Math.max(k.low+part*step,under))
      if(under<k.low){touch(o,ra.copy(k.c).sub(o.p).setY(k.c.y-o.p.y-k.r),null,null,along.set(0,1,0),k.low-under);place(o,k)}
      for(const box of world.boxes){
        const far=outOf(box,k.c,along)
        if(far<k.r)touch(o,ra.copy(k.c).sub(o.p).addScaledVector(along,-k.r),null,null,along,k.r-far)
      }
    }
    for(const m of near){
      const {A,B,i,j}=m,far=along.subVectors(i.c,j.c).length()
      if(far>=m.gap||far<1e-6)continue
      m.least=Math.min(m.gap,Math.max(m.least+part*step,far));if(far>=m.least)continue
      along.divideScalar(far)
      touch(A,ra.copy(i.c).sub(A.p).addScaledVector(along,-i.r),B,rb.copy(j.c).sub(B.p).addScaledVector(along,j.r),along,m.least-far)
    }
  }
  function hold({a:A,b:B,at,to,limit}){
    rel.copy(A.q).conjugate().multiply(B.q)
    if(limit(rel,goal)){goal.premultiply(A.q);between(B.q,goal,pull);twist(A,B,pull,swiftest*step)}
    ra.copy(at).applyQuaternion(A.q);rb.copy(to).applyQuaternion(B.q)
    shove(A,ra,B,rb,pull.copy(B.p).add(rb).sub(A.p).sub(ra))
  }
  function small(){
    for(const {o,at,force,until} of world.pushes)if(world.time<until){
      o.v.addScaledVector(force,step*o.light);o.w.add(eased(o,a.copy(at).applyQuaternion(o.q).cross(force)).multiplyScalar(step))
    }
    for(const o of bodies){
      // The last slow roll of a hand would go on for seconds: at a crawl flesh stops it.
      const slow=Math.max(0,1-Math.max(o.v.length(),.1*o.w.length())/.15),keep=Math.exp(-world.drag*(1+6*slow)*step)
      o.was.p.copy(o.p);o.was.q.copy(o.q)
      o.v.y-=gravity*step;o.v.multiplyScalar(keep);o.w.multiplyScalar(keep)
      o.p.addScaledVector(o.v,step);spin(o,a.copy(o.w).multiplyScalar(step))
    }
    for(const j of joints)if(j.strength){
      rel.multiplyQuaternions(j.a.q,j.aim);between(j.b.q,rel,pull)
      twist(j.a,j.b,pull,Infinity,j.torque*j.strength,j.torque*j.strength/.3)
    }
    // Only what is close can meet before the next look, a sixtieth of a second later.
    if(ticks++%10===0){for(const o of bodies)for(const k of o.balls)place(o,k);near=met.filter(m=>m.i.c.distanceTo(m.j.c)<m.gap+.12)}
    // Three times: a floor under one end and a joint at the other ask for different things.
    for(let i=0;i<3;i++){for(const j of joints)hold(j);contacts()}
    world.speed=0
    for(const o of bodies){
      o.v.subVectors(o.p,o.was.p).divideScalar(step);between(o.was.q,o.q,o.w).divideScalar(step)
      world.speed=Math.max(world.speed,o.v.length(),.1*o.w.length())
    }
    // Flesh and tendons: a joint loses its swing.
    for(const {a:A,b:B,damping} of joints){
      const fast=pull.subVectors(B.w,A.w).length();if(fast<1e-9)continue
      n.copy(pull).divideScalar(fast)
      const wa=n.dot(eased(A,b.copy(n))),wb=n.dot(eased(B,d.copy(n))),l=fast*(1-Math.exp(-damping*step))/(wa+wb)
      A.w.addScaledVector(b,l);B.w.addScaledVector(d,-l)
    }
    world.time+=step
  }
  // Whole small steps only, so the same time gives the same fall at any frame rate.
  // `each` runs after every one and ends it all with false.
  function advance(dt,each){
    left+=dt
    while(left>step-1e-9){left-=step;small();if(each(world.time,step)===false){left=0;return}}
  }
  return Object.assign(world,{reset,advance})
}
