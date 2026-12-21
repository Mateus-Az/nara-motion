// Where the hands sit on a weapon, and how the fingers close on it.
import {Euler} from 'three'
import {at,clamp,deg,facing,q,turn,v} from './math.js'
import {kinds} from './kinds.js'

// Palm centre from the wrist, in the hand frame. Back of the hand is the other
// way on each side.
export const palm={R:v(-.026,.078,.004),L:v(.030,.074,0)}

// Per weapon, in its frame: `rear`, the point under the palm of the firing hand,
// then turn `q` and wrist `p` of the hand R on the grip, G on the grip while the
// weapon is in its holder, and L in support.
export function createGrips(guns){
  const wrist=(point,s,turned)=>point.clone().sub(palm[s].clone().applyQuaternion(turned))
  const mm=x=>v(...x).multiplyScalar(.001),by=x=>q().setFromEuler(new Euler(...x.map(deg)))
  const grips=Object.fromEntries(Object.entries(guns).map(([kind,gun])=>{
    const {rear,grab,front,shift,seat}=kinds[kind],point=gun.grips.rear.clone().add(mm(seat.R[0])),hold=by(seat.R[1]).multiply(rear)
    const support=wrist(shift.clone().add(gun.grips.front),'L',front).add(mm(seat.L[0]))
    return [kind,{
      rear:point,R:{q:hold,p:wrist(point,'R',hold)},G:{q:grab,p:wrist(point,'R',grab)},L:{q:by(seat.L[1]).multiply(front),p:support},
    }]
  }))
  // On one knee the support hand rolls under the handguard and slips back towards
  // the magazine, about its palm.
  const extended=grips.rifle.L,braced={p:v(),q:q()}
  function kneel(weight){
    grips.rifle.L=weight?braced:extended
    if(!weight)return
    braced.q.copy(extended.q).premultiply(turn(-.865*weight,-.55*weight,.45*weight))
    braced.p.copy(extended.p).add(v(0,-.006*weight,-.106*weight))
      .add(palm.L.clone().applyQuaternion(extended.q)).sub(palm.L.clone().applyQuaternion(braced.q))
  }
  return {grips,kneel}
}

// How late each finger answers, and how it closes on something that has no
// angles of its own: bend of the three joints.
const late={Thumb:.15,Index:0,Middle:.3,Ring:.65,Little:1}
const fist={Index:[.22,.45,.2],Middle:[.78,.9,.38],Ring:[.80,.88,.36],Little:[.78,.8,.34],Thumb:[.10,.3,.3]}

export function createFingers(B){
  const digits=[],a=q()
  for(const s of ['L','R'])for(const name in fist)for(let j=0;j<3;j++){
    const bone=B[name+'0'+(j+1)+s];if(!bone)continue
    const palmTurn=facing(B['Hand'+s]),own=x=>x.applyQuaternion(facing(bone.parent).invert())
    // Spreads about the back of the hand; a thumb bends where its own two bones do.
    const thumb=n=>at(B['Thumb0'+(n+1)+s]).sub(at(B['Thumb0'+n+s]))
    const hinge=own(v(0,0,s==='R'?1:-1).applyQuaternion(palmTurn)),side=own(v(0,0,1).cross(v(0,1,0)).applyQuaternion(palmTurn))
    digits.push({s,name,j,bone,hinge,side,curl:own(thumb(1).cross(thumb(2)).normalize()),rest:bone.quaternion.clone()})
  }
  // On top of the relaxed curl the hands already have. closed: how far each hand
  // is shut. `press`: the index on the trigger. `onCell`: the left one holds a cell.
  return function close(kind,closed,press,onCell){
    const table=kinds[kind].fingers
    for(const {s,name,j,bone,hinge,side,curl,rest} of digits){
      const set=s==='L'&&onCell?undefined:table[s][name],thumb=name==='Thumb'
      // One finger after the other, the index first.
      const how=clamp(closed[s]*1.4-.4*late[name],0,1),off=table.R.Off
      const angle=c=>s==='R'&&name==='Index'?off[c]+(set[c]-off[c])*press:set[c]
      const bend=set?deg(angle(thumb&&j?j+1:j)):fist[name][j]
      bone.quaternion.copy(a.setFromAxisAngle(thumb&&set&&j?curl:hinge,bend*how))
      if(set&&!j)bone.quaternion.multiply(a.setFromAxisAngle(side,deg(angle(thumb?1:3))*how))
      bone.quaternion.multiply(rest)
    }
    B.HandR.updateMatrixWorld(true);B.HandL.updateMatrixWorld(true)
  }
}
