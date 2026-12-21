// The take being played and the cut from one take to the next. A cut keeps the
// difference to the old pose and to its speed, and lets both fade to zero, so
// the body never jumps (inertialisation; Bollo, GDC 2018).
import {Quaternion,Vector3} from 'three'
import {bones,body,width,hz,rigHeight} from './format.js'
import {clamp,fade} from './maths.js'

const FADE=.12 // s: half-life of the difference left by a normal cut
const VELOCITY_FADE=.11 // s: time constant of the difference in travel
const legs=/^(Thigh|Shin|Foot)/

export function createPlayback(library,rig){
  const {data,begin,end,period}=library
  const joint=bones.map(([name])=>rig.bones[name]),elbow=bones.map(([name])=>name.startsWith('Forearm'))
  const a=new Quaternion(),b=new Quaternion(),c=new Quaternion(),u=new Vector3(),w=new Vector3(),t=new Vector3()
  // What is left of the cuts so far: per joint a rotation vector and its speed, the pelvis
  // position and its speed, and the travel (x side, y yaw rate, z ahead).
  const off=bones.map(()=>new Vector3()),offSpeed=bones.map(()=>new Vector3())
  const offHip=new Vector3(),offHipSpeed=new Vector3(),offTravel=new Vector3()
  // cursor: the row that plays, with a fraction. held: seconds since the last cut.
  const play={cursor:0,held:9}
  let half=FADE

  const asVector=(q,out)=>{
    const s=q.w<0?-1:1,l=Math.hypot(q.x,q.y,q.z),g=l<1e-7?2:2*Math.atan2(l,s*q.w)/l
    return out.set(q.x*s*g,q.y*s*g,q.z*s*g)
  }
  const asQuaternion=(v,out)=>{const l=v.length();return l<1e-8?out.identity():out.setFromAxisAngle(t.copy(v).divideScalar(l),l)}
  // Row i, a fraction f of the way to the next: the rotation of joint k, or the number in column k.
  const rotation=(i,f,k,out)=>{
    out.fromArray(data,i*width+k*4);b.fromArray(data,Math.min(i+1,end[i]-1)*width+k*4);return out.slerp(b,f)
  }
  const value=(i,f,k)=>{const r=i*width+k,n=Math.min(i+1,end[i]-1)*width+k;return data[r]+(data[n]-data[r])*f}
  // The pelvis path as a curve through the samples. Straight segments would
  // change speed in steps, felt as a knock at every landing.
  const curve=(i,f,k)=>{
    const g=j=>data[clamp(j,begin[i],end[i]-1)*width+k],p0=g(i-1),p1=g(i),p2=g(i+1),p3=g(i+2)
    return p1+.5*f*(p2-p0+f*(2*p0-5*p1+4*p2-p3+f*(3*(p1-p2)+p3-p0)))
  }
  const rotationSpeed=(i,k,out)=>{
    const j=i+1<end[i]?i:i-1
    a.fromArray(data,j*width+k*4).invert();b.fromArray(data,(j+1)*width+k*4).multiply(a)
    return asVector(b,out).multiplyScalar(hz)
  }
  const speed=(i,k)=>{const j=i+1<end[i]?i:i-1;return (data[(j+1)*width+k]-data[j*width+k])*hz}

  // The axis each elbow and knee folds about, read from the takes of locomotion, which come first.
  const locomotion=library.firstEvent
  const hinge=bones.map(([name],k)=>{
    if(!/^(Forearm|Shin)/.test(name))return null
    const sum=new Vector3()
    for(let i=0;i<locomotion;i+=31){asVector(a.fromArray(data,i*width+k*4),u);if(u.length()>.6)sum.add(u)}
    return sum.normalize()
  })

  function jump(to,fadeHalf=FADE){
    half=fadeHalf
    const i=Math.floor(play.cursor),f=play.cursor-i,r=to*width+body
    for(let k=0;k<bones.length;k++){
      offSpeed[k].add(rotationSpeed(i,k,u)).sub(rotationSpeed(to,k,w))
      // offset * new = offset * old, so the pose is continuous at the cut.
      asQuaternion(off[k],c).multiply(rotation(i,f,k,a))
      asVector(c.multiply(b.fromArray(data,to*width+k*4).invert()),off[k])
    }
    offHip.x+=value(i,f,body)-data[r];offHip.y+=value(i,f,body+1)-data[r+1];offHip.z+=value(i,f,body+2)-data[r+2]
    offHipSpeed.x+=speed(i,body)-speed(to,body);offHipSpeed.y+=speed(i,body+1)-speed(to,body+1)
    offHipSpeed.z+=speed(i,body+2)-speed(to,body+2)
    offTravel.x+=value(i,f,body+3)-data[r+3];offTravel.y+=value(i,f,body+5)-data[r+5];offTravel.z+=value(i,f,body+4)-data[r+4]
    play.cursor=to;play.held=0
  }
  // A cut keeps the travel in the time of the take. When the new take also plays at another
  // rate, keep the velocity the body really had.
  function keepVelocity(i,rate,state){
    const c=Math.cos(state.yaw),s=Math.sin(state.yaw)
    offTravel.x=(state.vx*c-state.vz*s)/rate-value(i,0,body+3)
    offTravel.z=(state.vx*s+state.vz*c)/rate-value(i,0,body+4)
  }
  // `stride` below 1 shortens the steps, so the take runs faster for the same travel.
  // `tuck`: the legs finish folding before they reach the edge of an obstacle.
  function advance(dt,rate,stride,tuck){
    const i=Math.floor(play.cursor),loop=period[i]
    play.cursor=Math.min(play.cursor+dt*hz*rate/stride,end[i]-1.001)
    if(loop&&play.cursor>=begin[i]+loop+1)play.cursor-=loop
    for(const [k,v] of off.entries())fade(v,offSpeed[k],tuck&&legs.test(bones[k][0])?.115:half,dt)
    fade(offHip,offHipSpeed,half,dt);offTravel.multiplyScalar(Math.exp(-dt/VELOCITY_FADE))
  }
  // How the take travels: to the left, ahead, and the yaw rate.
  const travel=(i,f,rate)=>[
    (value(i,f,body+3)+offTravel.x)*rate,(value(i,f,body+4)+offTravel.z)*rate,(value(i,f,body+5)+offTravel.y)*rate,
  ]
  function pose(i,f){
    for(let k=0;k<bones.length;k++){rotation(i,f,k,a);joint[k].quaternion.copy(asQuaternion(off[k],c)).multiply(a)}
    // The fade of a cut may ask an almost straight elbow or knee to fold backwards: there it stops.
    // Some performers' markers read a hanging elbow past straight: that one always stops.
    for(let k=0;k<bones.length;k++)if(hinge[k]&&(elbow[k]||off[k].lengthSq()>1e-6)){
      const q=joint[k].quaternion,least=elbow[k]?.05:Math.min(asVector(rotation(i,f,k,a),u).dot(hinge[k]),.05)
      const gap=least-asVector(q,u).dot(hinge[k])
      if(gap<=-.2)continue
      const more=.03*Math.log1p(Math.exp(gap/.03))*(elbow[k]?1:Math.min(1,off[k].length()/.1))
      q.multiply(asQuaternion(u.copy(hinge[k]).multiplyScalar(more),c))
    }
    rig.catch?.()
    joint[0].position.set(curve(i,f,body)+offHip.x,curve(i,f,body+1)+offHip.y-rigHeight,curve(i,f,body+2)+offHip.z)
  }
  function reset(){
    for(const v of [...off,...offSpeed,offHip,offHipSpeed,offTravel])v.set(0,0,0)
    play.cursor=library.stand
  }
  return Object.assign(play,{jump,keepVelocity,advance,travel,pose,reset})
}
