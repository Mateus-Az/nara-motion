// The takes as a library: one table per question that is asked of a row at run
// time, all worked out once at load. A row is one frame, see format.js.
import {Quaternion,Vector3} from 'three'
import {bones,body,width,hz,featureCount,horizon} from './format.js'
import {clamp} from './maths.js'
import {named,contextOf,original} from './takes.js'
import {createSearch} from './search.js'

// Tags of the rows no search looks at. Below them, a tag is the number of a context.
const EVENT=253,WAITING=254
// Takes with one narrow use, as bits: a search leaves out those the moment does not call for.
export const reserved={turnOnTheSpot:1,turnAbout:2,slowDown:4,zigzag:8,changeSide:16}

const footSpan=.09 // m: how far apart, front to back, two feet still stand side by side
const index=Object.fromEntries(bones.map(([n],i)=>[n,i]))
const legTo=side=>['Hips','Thigh'+side,'Shin'+side,'Foot'+side]

export function createLibrary(data,ranges,rig){
  const n=data.length/width,flags=()=>new Uint8Array(n),counts=()=>new Int32Array(n)
  const offset=bones.map(([name])=>rig.bones[name].position.clone())
  const q=new Quaternion(),turn=new Quaternion(),p=new Vector3()
  const down=(i,k)=>data[i*width+body+6+k]
  const orientation=(i,chain)=>{turn.identity();for(const name of chain)turn.multiply(q.fromArray(data,i*width+index[name]*4));return turn}

  // Where each take begins and ends, its period if it loops, and the last row a search may enter.
  const begin=counts(),end=counts(),period=counts(),last=counts()
  for(const [name,a,b,loop] of ranges){
    begin.fill(a,a,b);end.fill(b,a,b);period.fill(loop||0,a,b)
    last.fill(named.event.test(name)?a:loop?a+loop:b-Math.round(.3*hz),a,b)
  }

  const feet=new Float32Array(n*6),feature=new Float32Array(n*featureCount)
  function ankle(i,side,out){
    const b=i*width+body
    out.set(data[b],data[b+1],data[b+2]);turn.identity()
    for(const name of legTo(side)){
      if(name!=='Hips')out.add(p.copy(offset[index[name]]).applyQuaternion(turn))
      turn.multiply(q.fromArray(data,i*width+index[name]*4))
    }
    return out
  }
  function measure(i,b){
    const f=i*featureCount,h=i+1>b-1?i-1:i,r=i*width+body
    const vx=data[r+3],vz=data[r+4],w=data[r+5]
    for(let k=0;k<6;k++)feature[f+k]=feet[i*6+k]
    for(let k=0;k<2;k++){
      const x=feet[i*6+k*3],z=feet[i*6+k*3+2]
      for(let c=0;c<3;c++)feature[f+6+k*3+c]=(feet[(h+1)*6+k*3+c]-feet[h*6+k*3+c])*hz
      // Foot velocity over the floor, not inside the moving frame.
      feature[f+6+k*3]+=vx+w*z;feature[f+8+k*3]+=vz-w*x
    }
    feature[f+12]=vx;feature[f+13]=(data[(h+1)*width+body+1]-data[h*width+body+1])*hz;feature[f+14]=vz
    let x=0,z=0,yaw=0,g=0
    for(let t=1;t<=horizon[2];t++){
      const m=Math.min(i+t-1,b-1)*width+body,c=Math.cos(yaw),s=Math.sin(yaw)
      x+=(data[m+3]*c+data[m+4]*s)/hz;z+=(data[m+4]*c-data[m+3]*s)/hz;yaw+=data[m+5]/hz
      if(t!==horizon[g])continue
      feature[f+15+g*2]=x;feature[f+16+g*2]=z;feature[f+21+g*2]=Math.sin(yaw);feature[f+22+g*2]=Math.cos(yaw);g++
    }
  }
  const at=new Vector3()
  for(let i=0;i<n;i++)for(const [k,side] of ['L','R'].entries())ankle(i,side,at).toArray(feet,i*6+k*3)
  for(const [,a,b] of ranges)for(let i=a;i<b;i++)measure(i,b)

  // rest: standing for good. No travel for a second, both soles down, feet side by side.
  // level: both soles down side by side, still or not: a stop has closed its feet.
  const rest=flags(),level=flags(),crouchedStill=flags()
  const throughout=(i,a,b,from,to,holds)=>{
    for(let t=from;t<to;t+=6)if(!holds(clamp(i+t,a,b-1)*width+body))return false
    return true
  }
  const planted=r=>data[r+6]&&data[r+7]
  const standing=r=>!(Math.hypot(data[r+3],data[r+4])>.07||Math.abs(data[r+5])>.2)&&planted(r)
  // Crouched, one foot stays ahead of the other and the trunk looks about.
  const settled=r=>!(Math.hypot(data[r+3],data[r+4])>.3)&&planted(r)
  for(const [name,a,b] of ranges){
    if(named.crouchedStill.test(name))crouchedStill.fill(1,a,b)
    const low=named.crouchedWalk.test(name)
    for(let i=a;i<b;i++){
      const together=Math.abs(feet[i*6+2]-feet[i*6+5])<footSpan
      level[i]=together&&planted(i*width+body)?1:0
      rest[i]=(low?throughout(i,a,b,-6,36,settled):together&&throughout(i,a,b,-12,60,standing))?1:0
    }
  }

  // How far the trunk leans to the side, averaged over a stride.
  const sideways=flags(),lean=new Float32Array(n),roll=new Float32Array(n)
  for(const [name,a,b] of ranges)if(named.sideways.test(name))sideways.fill(1,a,b)
  for(let i=0;i<n;i++){
    p.set(0,1,0).applyQuaternion(orientation(i,['Hips','Spine','Chest']))
    // Sideways the pelvis turns to the travel and carries the forward lean into x: read across the pelvis.
    if(sideways[i]){
      const h=q.fromArray(data,i*width+index.Hips*4)
      const g=Math.atan2(2*(h.x*h.z+h.w*h.y),1-2*(h.x*h.x+h.y*h.y)),c=Math.cos(g),s=Math.sin(g)
      p.set(p.x*c-p.z*s,p.y,p.z*c+p.x*s)
    }
    lean[i]=Math.atan2(p.x,p.y)
  }
  for(const [name,a,b] of ranges)if(!named.event.test(name))for(let i=a;i<b;i++){
    let s=0,k=0
    for(let j=Math.max(a,i-21);j<=Math.min(b-1,i+21);j++){s+=lean[j];k++}
    roll[i]=s/k
  }

  // Each context and how fast its takes go.
  const contexts=['calm'],fastest=[0],tag=flags()
  for(const [name,a,b] of ranges){
    const context=contextOf(name);let k=contexts.indexOf(context)
    if(k<0){k=contexts.push(context)-1;fastest.push(0)}
    tag.fill(k,a,b)
    for(let i=a;i<b;i++)fastest[k]=Math.max(fastest[k],Math.hypot(data[i*width+body+3],data[i*width+body+4]))
  }
  const waits=ranges.filter(([name])=>named.waiting.test(name))
  for(const [,a,b] of waits)tag.fill(WAITING,a,b)
  for(const [name,a,b] of ranges)if(named.event.test(name))tag.fill(EVENT,a,b)
  const contextId=name=>Math.max(0,contexts.indexOf(name))
  // Nothing made for it, or asked to go faster than such takes go: the calm ones do.
  const contextFor=(name,speed)=>{const k=contexts.indexOf(name);return k>0&&speed<Math.min(2.4,fastest[k]+.4)?k:0}

  // Long straight takes: which one a row is in (from 1), and where the left foot lands.
  // land 1: a way in, with strides ahead. 2: just a landing. 3: the last one of a take that
  // does not close on itself; from there she goes on elsewhere.
  const long=new Int16Array(n),land=flags(),stretches=[]
  for(const [name,a,b,loop] of ranges)if(named.long.test(name)){
    // A take and its mirror count as one, so neither follows the other.
    const own=original(name);let k=stretches.indexOf(own)
    if(k<0)k=stretches.push(own)-1
    long.fill(k+1,a,b)
    const landings=[]
    for(let i=a+3;i<(loop?a+loop:b-.5*hz);i++)if(down(i,0)&&!down(i-1,0))landings.push(i)
    for(const [j,i] of landings.entries())land[i]=loop||j<landings.length-2?1:2
    if(!loop&&landings.length){const i=landings.at(-1);land[i]=3;last.fill(i,a,b)}
  }

  // Takes kept whole are followed, not searched. Their usual velocity and turn over a
  // stride (side, ahead, yaw rate) say where they go.
  // `drift`: the same of every take, for the search to compare with a command to the side.
  const whole=flags(),usually=new Float32Array(n*3),drift=new Float32Array(n*3)
  for(const [name,a,b,loop] of ranges)if(!named.event.test(name))for(let i=a;i<b;i++){
    if(named.whole.test(name)){whole[i]=1;if(!loop)last[i]=b-Math.round(2.1*hz)}
    const stop=loop?a+loop:b
    // Two side steps, opening and closing, take twice as long as a stride ahead.
    const wide=sideways[i]?2:1
    for(let c=0;c<3;c++)for(let j=-21*wide;j<=21*wide;j+=3*wide){
      drift[i*3+c]+=data[(loop?a+(i-a+j+9*loop)%loop:clamp(i+j,a,stop-1))*width+body+3+c]/15
    }
    if(whole[i])for(let c=0;c<3;c++)usually[i*3+c]=drift[i*3+c]
  }
  // A penalty for entering just before the take bends another way, slows or ends.
  const brevity=new Float32Array(n).fill(1)
  for(const [,a,b,loop] of ranges)if(whole[a]&&!loop)for(let i=a;i<b;i++){
    let j=i
    const pace=Math.hypot(usually[i*3],usually[i*3+1])
    while(j<b-hz&&Math.abs(usually[j*3+2]-usually[i*3+2])<.6&&Math.hypot(usually[j*3]-usually[i*3],usually[j*3+1]-usually[i*3+1])<.2*pace)j+=6
    brevity[i]=1+8*Math.exp(-(j-i)/hz/3)
  }

  const reserve=flags()
  for(const [name,a,b] of ranges){
    const use=Object.keys(reserved).find(k=>named[k].test(name));if(use)reserve.fill(reserved[use],a,b)
  }

  // Reversals at a run: how much of its turn each row has done, and where each foot points.
  const pivot=flags(),turned=new Float32Array(n),footYaw=new Float32Array(n*2)
  for(const [name,a,b] of ranges)if(named.pivot.test(name)){
    pivot.fill(1,a,b)
    let yaw=0,total=0
    for(let i=a;i<b;i++)total+=data[i*width+body+5]
    for(let i=a;i<b;i++){
      yaw+=data[i*width+body+5];turned[i]=yaw/total
      for(const [k,side] of ['L','R'].entries()){
        p.set(0,0,1).applyQuaternion(orientation(i,legTo(side)));footYaw[i*2+k]=Math.atan2(p.x,p.z)
      }
    }
  }

  const rows={data,ranges,n,begin,end,period,last,feature,tag,contexts,rest,level,crouchedStill,roll,sideways,
    long,land,stretches,whole,usually,drift,brevity,reserve,pivot,turned,footYaw,down}
  return {...rows,...createSearch(rows),contextFor,contextId,
    waits,waiting:i=>tag[i]===WAITING,stand:ranges.find(([name])=>named.stand.test(name))[1]+20,
    firstEvent:ranges.find(([name])=>named.event.test(name))?.[1]??n,
    nameAt:i=>ranges.find(r=>i>=r[1]&&i<r[2])?.[0]}
}
