// Which row to play next. One weighted distance over the features answers every
// question; what differs is where each question may look.
import {body,width,hz,featureCount} from './format.js'
import {wrap} from './maths.js'
import {named} from './takes.js'

// Feature groups as [from, to, weight]: feet, their speed, pelvis speed, path and
// facing ahead. The spread within a group is divided out, so each weighs as one.
const groups=[[0,3,.75],[3,6,.75],[6,9,1],[9,12,1],[12,15,1],[15,21,2.4],[21,27,1.5]]
const CHUNK=32

export function createSearch(rows){
  const {data,ranges,n,begin,end,period,last,feature,tag,contexts,rest,crouchedStill,sideways,
    long,land,stretches,whole,usually,drift,brevity,reserve,pivot,turned,footYaw,down}=rows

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

  // Precomputed per-row speeds used in search filters, and per-chunk bounding boxes
  // over scaled features so search skips whole stretches that cannot beat the best cost.
  const usualSpeed=new Float64Array(n),crouchReach=new Float64Array(n)
  for(let i=0;i<n;i++){
    if(whole[i])usualSpeed[i]=Math.max(.1,Math.hypot(usually[i*3],usually[i*3+1]))
    crouchReach[i]=Math.hypot(feature[i*featureCount+17],feature[i*featureCount+18])
  }
  const byTag=contexts.map(()=>[]),allChunks=[]
  for(let i=0;i<n;){
    const t=tag[i]
    if(t>=contexts.length||i>=last[i]){i=end[i];continue}
    const stop=Math.min(end[i],last[i])
    const a=begin[i],e=end[i],sw=sideways[i],wh=whole[i],per=period[i],lg=long[i],res=reserve[i],piv=pivot[i],cs=crouchedStill[i]
    for(let from=i;from<stop;from+=CHUNK){
      const to=Math.min(stop,from+CHUNK)
      let hasRest=0,allRest=1,minBrevity=Infinity,minSpeed=Infinity,maxSpeed=0,minBend=Infinity,maxBend=-Infinity,maxReach=0
      for(let r=from;r<to;r++){
        if(rest[r])hasRest=1;else allRest=0
        if(wh){
          const br=brevity[r],sp=usualSpeed[r],bd=usually[r*3+2]
          if(br<minBrevity)minBrevity=br
          if(sp<minSpeed)minSpeed=sp
          if(sp>maxSpeed)maxSpeed=sp
          if(bd<minBend)minBend=bd
          if(bd>maxBend)maxBend=bd
        }
        const cr=crouchReach[r];if(cr>maxReach)maxReach=cr
      }
      const chunk={
        from,to,a,end:e,sideways:sw,whole:wh,period:per,long:lg,reserve:res,pivot:piv,crouchedStill:cs,
        hasRest,allRest,minBrevity,minSpeed,maxSpeed,minBend,maxBend,maxReach,box:allChunks.length*featureCount,
      }
      allChunks.push(chunk);byTag[t].push(chunk)
    }
    i=e
  }
  const boxMin=new Float32Array(allChunks.length*featureCount),boxMax=new Float32Array(allChunks.length*featureCount)
  for(let ci=0;ci<allChunks.length;ci++){
    const {from,to,box}=allChunks[ci]
    for(let k=0;k<featureCount;k++){
      let lo=Infinity,hi=-Infinity
      for(let r=from;r<to;r++){const v=scaled[r*featureCount+k];if(v<lo)lo=v;if(v>hi)hi=v}
      boxMin[box+k]=lo;boxMax[box+k]=hi
    }
  }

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
  //   toward         the direction asked for, from her own, to the left
  //   without        reserved takes to leave out, as bits
  function search(query,current,{goal,bend,calm,still,kind,also,steady,fresh,astray,spent,without,toward}){
    const low=contexts[kind]==='crouched'
    // Asked to go to one side, a take that goes ahead, back, slower or stays is no answer, however alike the pose.
    const across=goal>.3&&Math.abs(Math.sin(toward))>.8&&contexts[kind]==='calm'
    // Coming to a stop, and not already stepping sideways: a sideways take is for going sideways.
    const stopping=goal<.5&&!across&&current>=0&&!sideways[current]
    // Running and asked to go back: of all reversals prefer the take with braking steps.
    const reversing=goal>2.3&&(pivot[current]||feature[current*featureCount+14]>2&&query[26]<(-.45-centre[26])*gain[26])
    const maxBend=bends(goal)-.1
    // On a command that stays, a whole take that goes that fast and bends about that much comes
    // before any other, and an endless cycle beats a passage through a take.
    const serves=i=>Math.abs(goal/usualSpeed[i]-1)<(sideways[i]?.25:.12)&&Math.abs(bend-usually[i*3+2])<maxBend
    const fit=i=>whole[i]&&steady?(serves(i)?.1*brevity[i]*(1+((bend-usually[i*3+2])/.07)**2):3):period[i]||long[i]?1-.6*calm:1+.5*calm
    const course=i=>{
      if(!across)return 1
      const s=drift[i*3],a=drift[i*3+1],d=Math.abs(wrap(Math.atan2(s,a)-toward))
      return 1+6*Math.max(0,d-.3)+6*Math.max(0,Math.abs(goal/Math.max(.1,Math.hypot(s,a))-1)-.25)
    }
    const factor=i=>(reversing&&pivot[i]?.32:1)*course(i)*fit(i)*(rest[i]?1:1+still)*(reserve[i]&without?8:1)
    // Crouched, a take must leave room for half a stride, also when she stays in it, and a
    // stationary take that shuffles does not count as a way to go somewhere.
    const suitable=i=>{
      if(tag[i]!==kind||end[i]-i<.85*hz)return false
      if(still>.5)return crouchedStill[i]&&rest[i]
      return goal<=.2||!crouchedStill[i]&&crouchReach[i]>.24*goal
    }
    const allowed=i=>tag[i]===kind||also&&tag[i]===also
    let best=-1,cost=Infinity
    // Staying put is preferred, unless another place is clearly better.
    if(current>=0&&(!low||suitable(current))&&allowed(current)&&(period[current]||end[current]-current>.2*hz)){
      const loyalty=spent?4:whole[current]?astray?2:factor(current)*.8:(fresh?1:.25)*factor(current)
      cost=distance(query,current,Infinity)*loyalty-.02;best=current
      // No row has negative weighted squared distance.
      if(cost<=0)return {best,cost}
    }
    const curBegin=current>=0?begin[current]:-1,minGoal=.24*goal
    const bdLo=bend-maxBend-1e-6,bdHi=bend+maxBend+1e-6
    const calmLong=1-.6*calm,calmOther=1+.5*calm,nonRest=1+still
    const scanTags=also&&also!==kind?[kind,also]:[kind]
    for(let ti=0;ti<scanTags.length;ti++){
      const list=byTag[scanTags[ti]]
      for(let ci=0;ci<list.length;ci++){
        const c=list[ci]
        if(c.sideways&&stopping)continue
        let hi=c.to
        if(low){
          const maxI=c.end-.85*hz
          if(c.from>maxI)continue
          if(hi>maxI+1)hi=Math.floor(maxI)+1
          while(hi>c.from&&c.end-(hi-1)<.85*hz)hi--
          if(hi<=c.from)continue
          if(still>.5){if(!c.crouchedStill||!c.hasRest)continue}
          else if(goal>.2&&(c.crouchedStill||c.maxReach<=minGoal))continue
        }
        const base=(reversing&&c.pivot?.32:1)*(c.reserve&without?8:1)
        const restMin=c.hasRest?1:nonRest
        let minFit,constFit=false
        if(c.whole&&steady){
          const off=(c.sideways?.25:.12)+1e-6
          if(goal>0&&c.maxSpeed>goal/(1+off)&&c.minSpeed<goal/(1-off)&&c.maxBend>bdLo&&c.minBend<bdHi){
            const db=bend<c.minBend?c.minBend-bend:bend>c.maxBend?bend-c.maxBend:0
            minFit=Math.min(3,.1*c.minBrevity*(1+(db/.07)**2))
          }else{minFit=3;constFit=true}
        }else{minFit=c.period||c.long?calmLong:calmOther;constFit=true}
        const gMin=base*minFit*restMin
        if(cost<Infinity){
          // Path and facing sit at the top of the feature vector with the largest weights.
          const lim=cost/gMin+1e-7,b=c.box
          let lb=0
          for(let k=featureCount-1;k>=0;k--){
            const q=query[k],lo=boxMin[b+k]-q
            if(lo>0){lb+=lo*lo;if(lb>=lim)break}
            else{const up=q-boxMax[b+k];if(up>0){lb+=up*up;if(lb>=lim)break}}
          }
          if(lb>=lim)continue
        }
        const sameTake=current>=0&&c.a===curBegin&&(!c.period||c.long)
        const constG=!across&&constFit&&(c.allRest||!c.hasRest)
        let lastFactor=constG?gMin:0,limit=constG?cost/gMin:Infinity
        for(let i=c.from;i<hi;i++){
          if(low){
            if(still>.5){if(!rest[i])continue}
            else if(goal>.2&&crouchReach[i]<=minGoal)continue
          }
          // Never back to a moment just played: that freezes the stride in a glide.
          if(sameTake&&i!==current){
            const l=c.period,d=l?(i-current+1.5*l)%l-.5*l:i-current
            if(d>-40&&d<13)continue
          }
          const g=constG?lastFactor:base*course(i)*(constFit?minFit:fit(i))*(rest[i]?1:nonRest)
          if(g!==lastFactor){lastFactor=g;limit=cost/g}
          const s=distance(query,i,limit)*g
          if(s<cost||(s===cost&&i<best)){cost=s;limit=cost/g;best=i}
        }
      }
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
