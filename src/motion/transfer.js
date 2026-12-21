// Weight going from leg to leg in free strides, which the narrow, straight takes hold
// too little of: the pelvis shifts and sinks over the support, the ribs counter the legs
// and the arms swing wider. Reads the supports a little ahead, so the mass starts
// moving before toe-off.
import {MathUtils,Quaternion,Vector3} from 'three'
import {bones,body,width,hz} from './format.js'

const {smoothstep:rise}=MathUtils
const X=new Vector3(1,0,0),Y=new Vector3(0,1,0)
// How far this arm reaches beyond its neighbours at the same point of
// their stride. The long takes include both contacts and the arm against
// the chest, so no gait period, random input or template is needed.
function variations({data,ranges,whole,n},name){
  const k=4*bones.findIndex(([bone])=>bone===name),delta=new Float32Array(n)
  const forward=i=>{
    const r=i*width+k
    return 2*(data[r+1]*data[r+2]+data[r]*data[r+3]) // local +Y along the arm
  }
  const sample=t=>MathUtils.lerp(forward(Math.floor(t)),forward(Math.ceil(t)),t%1)
  for(const [,a,b] of ranges)if(whole[a]){
    const hit=[]
    for(let i=a+1;i<b-1;i++){
      const j=i*width+body+6
      if(data[j]&&!data[j-width]&&data[j+width])hit.push(i)
    }
    for(let h=1;h+2<hit.length;h++){
      const [prev,start,end,next]=hit.slice(h-1,h+3)
      if(Math.min(start-prev,end-start,next-end)<.4*hz)continue
      for(let i=start;i<end;i++){
        const u=(i-start)/(end-start)
        delta[i]=forward(i)-.5*(sample(prev+u*(start-prev))+sample(end+u*(next-end)))
      }
    }
  }
  return delta
}
// The small differences in reach between steps of the same take. Read the extremes between consecutive passes of the ankles.
// A cut does not restart a clock and a mirrored take gets the same effort.
function strides({feature,n,ranges,whole}){
  const size=feature.length/n,out=new Float32Array(n)
  for(const [,a,b] of ranges)if(whole[a]){
    const steps=[]
    let start=a,peak=0,last=0
    for(let i=a;i<b;i++){
      const z=feature[i*size+2]-feature[i*size+5]
      if(z*last<0){
        if(i-start>hz*.17)steps.push({start,end:i,peak})
        start=i;peak=0
      }
      last=z;peak=Math.max(peak,Math.abs(z))
    }
    for(let j=1;j<steps.length-1;j++){
      const {start,end,peak}=steps[j]
      const neighbours=(steps[j-1].peak+steps[j+1].peak)*.5
      out.fill(Math.tanh((peak-neighbours)/.045),start,end)
    }
  }
  return out
}
export function createTransfer(B,library,state){
  const {data,end}=library,q=new Quaternion(),a=new Vector3(),b=new Vector3()
  // Two low-pass stages keep a change of take out of the velocity.
  const channels=[]
  function filter(lag){
    let u=0,v=0
    channels.push(()=>{u=v=0})
    return (x,dt)=>{
      const k=1-Math.exp(-dt/lag)
      u+=(x-u)*k;v+=(u-v)*k
      return v
    }
  }
  const shift=filter(.043),sink=filter(.04),pitch=filter(.044),turn=filter(.035),spread=filter(.095)
  const effort=filter(.16),inertia=filter(.055)
  const arms=['UpperArmL','UpperArmR'].map(name=>({bone:B[name],delta:variations(library,name),swing:filter(.05),last:new Quaternion()}))
  const steps=strides(library),accent=filter(.054),outside=filter(.09),room=filter(.098)
  let reach=0
  let side=0,down=0,wide=0
  function step(dt,i,free,turning,error){
    const straight=free?(1-rise(Math.abs(turning),.08,.45))*(1-rise(Math.abs(error),.1,.45)):0
    const speed=state.speed,jog=rise(speed,1.7,2.75),run=rise(speed,3.1,4.45)
    const moving=straight*rise(speed,.45,1.24)
    let weight=0,load=0,first=0
    for(let j=0;j<=Math.round(.32*hz);j++){
      const k=Math.min(end[i]-1,i+j)*width+body
      const l=data[k+6],r=data[k+7]
      if(!first&&l!==r)first=l-r
      if(j<8){weight+=(l-r)/8;load+=(l+r)/8}
    }
    // Before the first release the two contacts are still identical.
    // Commit towards the leg that will stay. At speed follow each support.
    const start=straight*(1-rise(speed,.5,1.6))*first
    side=shift(.032*start+(.017-.003*jog)*weight*moving,dt)
    down=sink(.035*effort(run*moving,dt)*load,dt)
    wide=spread((.024*jog+.011*run)*moving,dt)
    // Counter the legs with the ribs. The separation and timing of the
    // feet come from the blended stride, not a repeating phase.
    B.FootL.getWorldPosition(a);B.FootR.getWorldPosition(b);a.sub(b)
    const split=a.x*Math.sin(state.yaw)+a.z*Math.cos(state.yaw)
    B.HandR.getWorldPosition(a);B.HandL.getWorldPosition(b);a.sub(b)
    const swing=a.x*Math.sin(state.yaw)+a.z*Math.cos(state.yaw)
    // Space for the inside leg on a bend, and a longer counter-swing of the
    // outside arm. The bank itself belongs to lean.js.
    const cruise=free&&!state.turning?jog*(1-rise(Math.abs(error),.55,1.2)):0
    const curve=Math.tanh(turning*1.6)
    // A sharp turn already comes with a large reach in the curved take.
    const roomToSwing=cruise*(1-rise(Math.abs(turning),.48,1.35))
    const bank=outside(roomToSwing*curve,dt)
    wide+=room(cruise*(.031+.068*Math.abs(curve))*(1-straight)*(1-rise(Math.abs(turning),.95,1.65)),dt)
    reach=accent(straight*cruise*steps[i],dt)
    const yaw=turn(.035*start+moving*(.012*split+(.044+.030*jog)*swing)+.085*reach*split,dt)
    const bend=pitch(moving*(.09*(1-jog)*(load-1)+.068*jog*(load-.5)),dt)
    B.Spine.quaternion.multiply(q.setFromAxisAngle(X,bend))
    B.Chest.quaternion.multiply(q.setFromAxisAngle(Y,yaw))
    // The jog was captured with open elbows. Folding them for the pump
    // brings both wrists forward, so carry the elbows a little farther back.
    // Use the take's cruise speed, so a sprint launch is never a jog.
    const pace=library.usually[3*i+1]
    const back=.11*rise(pace,1.7,2.75)*(1-rise(pace,3.1,4.45))
    const lag=inertia(moving*jog,dt)*Math.exp(-dt/.03)
    for(const arm of arms){
      // Shorter on the inside of a curve.
      const sign=arm===arms[0]?1:-1
      const extra=(.31*reach-.08*sign*bank)*sign*split
      const angle=arm.swing(moving*(back-.09*Math.tanh(arm.delta[i]/.072))+extra,dt)
      arm.bone.quaternion.premultiply(q.setFromAxisAngle(X,angle))
      // A little inertia before the pump changes the plane of the elbow.
      arm.bone.quaternion.slerp(arm.last,lag)
      arm.last.copy(arm.bone.quaternion)
    }
    B.Spine.updateMatrixWorld(true)
  }
  return {step,reset(){for(const clear of channels)clear()},
    // Before locking the ball, so a planted foot never follows the shift.
    // Lengthen the swing in flight, tapering to zero before the lock. A planted foot never has to absorb the extra reach.
    foot(p,k){
      const c=Math.cos(state.yaw),s=Math.sin(state.yaw)
      const air=rise(p.y,.14,.52)*reach
      const along=.112*air*Math.tanh(((p.x-state.x)*s+(p.z-state.z)*c)*2.4)
      p.x+=k*wide*c+along*s;p.z-=k*wide*s-along*c
      p.y+=.017*air
    },
    // Once the ankles have targets, before the two leg solves.
    pelvis(sight){
      B.Hips.position.x+=side*Math.cos(sight)
      B.Hips.position.z+=side*Math.sin(sight)
      B.Hips.position.y-=down
    }}
}
