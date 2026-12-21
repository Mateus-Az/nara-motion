import {MathUtils,Quaternion,Vector3,Euler} from 'three'
import {limb} from './ranges.js'
import {bones,body,width} from './format.js'
import {mirrored} from './takes.js'
import {marksOf} from './actions.js'

// The event takes, reworked once at load: poses the performers did not give enough of
// are blended in, then every take is smoothed. Contacts and lengths stay intact.
export function prepare(data,ranges){
  for(const [name,a,b] of ranges){
    const marks=marksOf(data,a,b)
    for(let i=a;i<b;i++)shape(data,i,name,i-a,marks)
  }
  // Symmetric filter, in the take's own clock. Antipodal quaternion samples are
  // brought into the centre sample's hemisphere before averaging.
  const source=data.slice()
  for(const [name,a,b] of ranges){
    const sigma=/slide|vault/.test(name)?3.6:/fast/.test(name)?2.5:/evade_strafe/.test(name)?3:1.8
    const radius=Math.ceil(3*sigma)
    for(let i=a;i<b;i++){
      const r=i*width
      for(let k=0;k<=body;k+=4){
        const n=k===body?6:4
        let w=0
        data.fill(0,r+k,r+k+n)
        for(let d=-radius;d<=radius;d++){
          const u=Math.min(b-1,Math.max(a,i+d))*width+k
          const x=Math.exp(-.5*(d/sigma)**2)
          let dot=0
          for(let j=0;j<4;j++)dot+=source[r+k+j]*source[u+j]
          const v=n===4&&dot<0?-x:x
          for(let j=0;j<n;j++)data[r+k+j]+=v*source[u+j]
          w+=x
        }
        if(n===4)w=Math.hypot(...data.subarray(r+k,r+k+4))
        for(let j=0;j<n;j++)data[r+k+j]/=w
      }
    }
  }
}

const {smootherstep:ease}=MathUtils,D=Math.PI/180
const index=Object.fromEntries(bones.map(([name],i)=>[name,i*4]))
const rot=(x=0,y=0,z=0)=>new Quaternion().setFromEuler(new Euler(x*D,y*D,z*D,'ZXY'))
const down=rot(0,0,180)
const SEAT=.14 // m: the hips over the floor when the final skin of pelvis and folded thigh lies on it
const pulse=(i,a,b,c,d)=>ease(i,a,b)*(1-ease(i,c,d))
// Angles in degrees, time in frames of the original 60 Hz takes. The
// mirrored side uses the same poses with the lateral angles reversed.
function shape(data,row,name,i,{push,contact}){
  const r=row*width,k=mirrored(name)?-1:1,lead=k===1?'L':'R',other=k===1?'R':'L'
  const joint=(n,q,t)=>new Quaternion().fromArray(data,r+index[n]).slerp(q,t).toArray(data,r+index[n])
  const leg=(s,angle,bend,ankle,side,t,roll=0)=>{
    joint('Thigh'+s,rot(-angle,0,side).multiply(down).multiply(rot(0,roll)),t)
    joint('Shin'+s,rot(-bend),t)
    joint('Foot'+s,down.clone().multiply(rot(ankle)),t)
  }
  const arm=(s,x,y,z,bend,t)=>{
    const dir=new Vector3(s==='L'?x:-x,y,z).normalize()
    joint('UpperArm'+s,limb(dir,new Vector3(0,0,1),new Quaternion()),t)
    joint('Forearm'+s,rot(bend),t)
  }
  if(name.includes('evade_strafe')){
    data[r+body+3]*=.78
    const sign=name.includes('c24')?k:-k
    const foot=sign>0?'R':'L'
    joint('Shin'+foot,rot(-38),pulse(i,23,38,50,63)*.61)
    // Lead with the rib cage, then counterbalance as the other foot arrives.
    const pull=pulse(i,8,24,25,42),settle=pulse(i,31,46,52,71)
    const at=n=>new Quaternion().fromArray(data,r+index[n]),hips=at('Hips')
    joint('Hips',rot(7,0,-sign*3*pull),pulse(i,15,31,57,79)*.9)
    // The legs stay where they were under the pelvis, or the planted foot would drag her off her line.
    const back=at('Hips').invert().multiply(hips)
    for(const n of ['ThighL','ThighR'])back.clone().multiply(at(n)).toArray(data,r+index[n])
    joint('Spine',rot(10,0,-sign*(16*pull-19*settle)),pulse(i,1,17,53,73))
    joint('Chest',rot(4,sign*11*pull,-sign*(7*pull-7*settle)),pulse(i,1,17,53,73))
    const t=pulse(i,11,31,56,78)
    arm(sign>0?'L':'R',.39,-.89,.19,57,t*.88)
    arm(sign>0?'R':'L',.44,-.85,-.19,68,t*.82)
  }
  if(name.includes('evade_back')){
    const t=pulse(i,12,26,32,54)
    joint('Chest',rot(-8),t*.8)
    joint('Spine',rot(-5),t*.65)
  }
  if(name.includes('jump_run')){
    // Preload the stride.
    if(name.includes('jump_run_c19')){
      data[r+body+1]+=.046*pulse(i,32,44,46,59)-.032*pulse(i,15,25,27,36)
    }
    // The arms cross over as in any stride, against the legs, and stay there until she lands.
    const t=pulse(i,push-8,push+8,contact+9,contact+30)
    arm(lead,.3,-.68,.58,84,t*.85)
    arm(other,.36,-.72,-.52,82,t*.85)
    // These performers land on both feet. The leg that pushed off trails instead, so one foot
    // lands and the other already swings through into the next stride.
    if(name.includes('127_2')){
      const trail=pulse(i,push+1,push+16,contact+9,contact+30)
      leg(lead,4+8*ease(i,contact-9,contact),72+30*ease(i,contact-14,contact),-14,2*k,trail)
    }
  }
  if(name.includes('slide')){
    // The performer squats. Here she sits: the folded thigh and the side of the pelvis on the floor,
    // the other heel ahead, a palm behind the hip (see createPlant in obstacle.js).
    const seat=pulse(i,38,59,99,122),load=ease(i,48,102)
    data[r+body+1]+=(SEAT-data[r+body+1])*seat
    joint('Hips',rot(-36,0,-22*k),seat)
    joint('Spine',rot(8,0,10*k),seat)
    joint('Chest',rot(15,0,8*k),seat)
    // The knee goes up first, then out to the side and down.
    const fold=pulse(i,36,58,90,101),rear=pulse(i,19,39,101,122)
    leg(lead,92-14*pulse(i,34,54,82,95),102-6*fold,-19,(12+13*fold)*k,rear,-60*fold*k)
    leg(other,60,24,15,-4*k,pulse(i,36,57,96,117))
    // Pelvis and thighs are tilted: the ankles bring both soles level before they bear.
    joint('Foot'+other,down.clone().multiply(rot(15+17*pulse(i,96,102,109,117),0,20*k)),pulse(i,36,57,109,117))
    joint('Foot'+lead,down.clone().multiply(rot(12,0,20*k)),pulse(i,86,95,101,107))
    // Up again over the folded foot, then over the one in front.
    if(i>=102&&i<113)data[r+body+(lead==='L'?6:7)]=1
    if(i>=104&&i<119)data[r+body+(other==='L'?6:7)]=1
    arm(lead,.85,-1,-.81,20,pulse(i,40,56,99,113))
    arm(lead,.32,-1,-.32,66,pulse(i,95,115,125,145)*.73)
    arm(other,.3,-.86,.32,51,pulse(i,102,115,121,137)*.77)
    arm(other,.38,-.28-.82*load,.77,26+88*load,pulse(i,27,50,101,129))
  }
  if(name.includes('vault')){
    const t=pulse(i,25,43,60,82)
    data[r+body+1]+=.137*pulse(i,24,38,40,51)-.078*pulse(i,41,51,55,69)
    joint('Hips',rot(-20,0,-22*k),t)
    joint('Spine',rot(23+3*pulse(i,29,43,45,54),0,-16*k),t)
    joint('Chest',rot(16,0,-13*k),t)
    const u=ease(i,43,68)
    // Unfold the leading leg first, followed by the trailing knee.
    const tuck=1-ease(i,40,54)
    leg(lead,109-20*u-3*tuck,68-21*u+42*tuck,2*tuck,-k,pulse(i,24,38,60,82))
    leg(other,104-8*u+5*tuck,84-25*u+23*tuck,-4+6*tuck,-7*k,pulse(i,30,41,62,87))
    arm(lead,.65,-.82,-.28,59,pulse(i,26,42,61,88))
    arm(lead,.26,-.83,.21,82,pulse(i,71,87,108,126)*.73)
    arm(other,.38,-.38-.62*u,.81,25+u*76,pulse(i,16,35,76,98))
    const land=pulse(i,66,87,115,129)
    for(const s of ['Spine','Chest'])joint(s,rot(11),.52*land)
  }
}
