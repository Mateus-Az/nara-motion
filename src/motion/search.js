// Which row to play next. One weighted distance over the features answers every
// question; what differs is where each question may look.
import {body,width,hz,featureCount} from './format.js'
import {wrap} from './maths.js'
import {named} from './takes.js'

// Feature groups as [from, to, weight]: feet, their speed, pelvis speed, path and
// facing ahead. The spread within a group is divided out, so each weighs as one.
const groups=[[0,3,.75],[3,6,.75],[6,9,1],[9,12,1],[12,15,1],[15,21,2.4],[21,27,1.5]]

export function createSearch(rows){
  const {data,ranges,n,begin,end,period,last,feature,tag,contexts,rest,crouchedStill,sideways,
    long,land,stretches,whole,usually,brevity,reserve,pivot,turned,footYaw,down}=rows

  // The scale comes from the calm forward takes alone: adding waiting, crouched or
  // sideways ones must not change how she walks.
  const centre=new Float32Array(featureCount),gain=new Float32Array(featureCount),usual=[]
  for(let i=0;i<n;i++)if(!tag[i]&&!sideways[i])usual.push(i*featureCount)
  for(let k=0;k<featureCount;k++){let s=0;for(const f of usual)s+=feature[f+k];centre[k]=s/usual.length}
  for(const [a,b,weight] of groups){
    let s=0;for(let k=a;k<b;k++)for(const f of usual)s+=(feature[f+k]-centre[k])**2
    for(let k=a;k<b;k++)gain[k]=weight/Math.sqrt(s/(usual.length*(b-a)))
  }
  const scaled=feature.map((x,i)=>(x-centre[i%featureCount])*gain[i%featureCount])
  const normalise=query=>{for(let k=0;k<featureCount;k++)query[k]=(query[k]-centre[k])*gain[k]}
  // Squared distance from a query to a row, given up once it reaches the limit.
  function distance(query,i,limit){
    let s=0;const f=i*featureCount
    for(let k=0;k<featureCount;k++){const d=scaled[f+k]-query[k];s+=d*d;if(s>=limit)return Infinity}
    return s
  }
  // How far a root may be turned away from its take (rad/s): as much as 2 m/s2 asks for.
  const bends=goal=>Math.min(1.2,2/Math.max(goal,.5))

  // The best row for a moment. `current`: the row that plays now. The rest describes the moment:
  //   goal, bend     the speed asked for and how fast the command turns
  //   calm, still    0 to 1: nothing is changing; she is coming to rest
  //   kind, also     the context to look in, and a second one that is allowed
  //   steady         the command has not changed and she already does what it asks
  //   fresh          the command changed in this very frame
  //   astray, spent  the current take goes elsewhere, or has no turn left to give
  //   without        reserved takes to leave out, as bits
  function search(query,current,{goal,bend,calm,still,kind,also,steady,fresh,astray,spent,without}){
    const low=contexts[kind]==='crouched'
    // Coming to a stop, and not already stepping sideways: a sideways take is for going sideways.
    const stopping=goal<.5&&current>=0&&!sideways[current]
    // Running and asked to go back: of all reversals prefer the take with braking steps.
    const reversing=goal>2.3&&(pivot[current]||feature[current*featureCount+14]>2&&query[26]<(-.45-centre[26])*gain[26])
    // On a command that stays, a whole take that goes that fast and bends about that much comes
    // before any other, and an endless cycle beats a passage through a take.
    const serves=i=>Math.abs(goal/Math.max(.1,Math.hypot(usually[i*3],usually[i*3+1]))-1)<.12&&Math.abs(bend-usually[i*3+2])<bends(goal)-.1
    const fit=i=>whole[i]&&steady?(serves(i)?.1*brevity[i]*(1+((bend-usually[i*3+2])/.07)**2):3):period[i]||long[i]?1-.6*calm:1+.5*calm
    const factor=i=>(reversing&&pivot[i]?.32:1)*fit(i)*(rest[i]?1:1+still)*(reserve[i]&without?8:1)
    // Crouched, a take must leave room for half a stride, also when she stays in it, and a
    // stationary take that shuffles does not count as a way to go somewhere.
    const suitable=i=>{
      const f=i*featureCount
      if(tag[i]!==kind||end[i]-i<.85*hz)return false
      if(still>.5)return crouchedStill[i]&&rest[i]
      return goal<=.2||!crouchedStill[i]&&Math.hypot(feature[f+17],feature[f+18])>.24*goal
    }
    const allowed=i=>tag[i]===kind||also&&tag[i]===also
    let best=-1,cost=Infinity
    // Staying put is preferred, unless another place is clearly better.
    if(current>=0&&(!low||suitable(current))&&allowed(current)&&(period[current]||end[current]-current>.2*hz)){
      const loyalty=spent?4:whole[current]?astray?2:factor(current)*.8:(fresh?1:.25)*factor(current)
      cost=distance(query,current,Infinity)*loyalty-.02;best=current
    }
    let limit=Infinity,lastFactor=0
    for(let i=0;i<n;i++){
      if(i>=last[i]||!allowed(i)||sideways[i]&&stopping||low&&!suitable(i))continue
      // Never back to a moment just played: that freezes the stride in a glide.
      if(current>=0&&i!==current&&begin[i]===begin[current]&&(!period[i]||long[i])){
        const l=period[i],d=l?(i-current+1.5*l)%l-.5*l:i-current
        if(d>-40&&d<13)continue
      }
      const g=factor(i);if(g!==lastFactor){lastFactor=g;limit=cost/g}
      const s=distance(query,i,limit)*g
      if(s<cost){cost=s;limit=cost/g;best=i}
    }
    return {best,cost}
  }

  // From one long take to another, both with the left foot landing. Never the one just
  // played nor its mirror, and those played lately only when they fit much better.
  const played=new Float32Array(stretches.length).fill(-1e3);let round=0
  function hop(query,current){
    let best=-1,cost=Infinity;played[long[current]-1]=++round
    for(let i=0;i<n;i++){
      if(land[i]!==1||long[i]===long[current])continue
      const g=1+3*.6**(round-played[long[i]-1]),f=i*featureCount
      let s=0;for(let k=0;k<featureCount&&s*g<cost;k++){const d=scaled[f+k]-query[k];s+=d*d}
      if(s*g<cost){cost=s*g;best=i}
    }
    return {best,cost}
  }

  // Where each foot lands in the straight runs, by their speed. Out of a reversal she goes into
  // one of these as the same foot lands: a rule, not whatever the search finds that frame.
  const runs=[]
  for(const [name,a,b,loop] of ranges){
    const run=named.straightRun.exec(name);if(!run)continue
    const landings=[[],[]]
    for(let i=a+1;i<(loop?a+loop:b-hz);i++)for(const k of [0,1])if(down(i,k)&&!down(i-1,k))landings[k].push(i)
    runs.push({speed:+run[1]/10,landings})
  }
  function landing(query,foot,goal){
    const speed=runs.reduce((b,x)=>Math.abs(x.speed-goal)<Math.abs(b-goal)?x.speed:b,runs[0].speed)
    let best=-1,cost=Infinity
    for(const run of runs)if(run.speed===speed)for(const i of run.landings[foot]){
      let s=0;const f=i*featureCount;for(let k=0;k<featureCount;k++)s+=(scaled[f+k]-query[k])**2
      if(s<cost){cost=s;best=i}
    }
    return best
  }

  // A reversal is entered between 43 and 46 % of its own turn (sooner, the hip turns past 45
  // degrees), at the frame where a planted foot already points most nearly the new way.
  // The search decides only which take, and so the side.
  function entry(at,yaw,course){
    let best=at,score=Infinity
    for(let i=begin[at];i<end[at];i++){
      if(turned[i]<.43||turned[i]>.46)continue
      for(const k of [0,1])if(down(i,k)){const e=Math.abs(wrap(yaw+footYaw[i*2+k]-course));if(e<score){score=e;best=i}}
    }
    return best
  }

  // Near its end a whole take has one place where it best goes on, in itself or in another.
  // Looked for the first time she plays the take: a few milliseconds each, seconds for all of them.
  const leave=new Int32Array(n).fill(-1),asked=new Set(),doors=[]
  for(let j=0;j<n;j+=3)if(whole[j]&&end[j]-j>=(period[j]?0:Math.min(3*hz,.55*(end[j]-begin[j]))))doors.push(j)
  function planExit(at){
    const a=begin[at],b=end[at];if(asked.has(a)||period[at])return
    asked.add(a)
    const matches=(i,j)=>down(i,0)===down(j,0)&&down(i,1)===down(j,1)&&tag[j]===tag[i]&&
      !(Math.abs(usually[i*3+1]/usually[j*3+1]-1)>.12||Math.abs(usually[i*3+2]-usually[j*3+2])>.5||begin[j]===a&&Math.abs(i-j)<hz)
    let least=Infinity,from=-1,to=-1
    for(let i=Math.max(a,b-Math.round(1.1*hz));i<b-.15*hz;i+=2)for(const j of doors){
      if(!matches(i,j))continue
      let c=0
      for(let k=0;k<15&&c<least;k++){const d=scaled[i*featureCount+k]-scaled[j*featureCount+k];c+=d*d}
      for(let k=0;k<3;k++)c+=((usually[i*3+k]-usually[j*3+k])*.8)**2
      for(let k=0;k<body&&c<least;k+=4){
        const x=i*width+k,y=j*width+k
        c+=4*(1-Math.abs(data[x]*data[y]+data[x+1]*data[y+1]+data[x+2]*data[y+2]+data[x+3]*data[y+3]))
      }
      c=(c+3)*brevity[j];if(c<least){least=c;from=i;to=j}
    }
    if(from>0)leave[from]=to
  }

  return {centre,gain,normalise,bends,search,hop,landing,entry,planExit,leave}
}
