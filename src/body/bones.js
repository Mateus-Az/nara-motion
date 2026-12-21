// Bones the captures do not hold, all worked out from the solved pose: a spine
// and a neck in segments, collarbones, twist along the limbs and flesh around
// the joints. The bones of rig.js keep their names, axes and rest, and stay the
// only ones that motion, weapons and limits write to.
// Every rule below is a smooth function of the pose, with no memory except for
// who owns the shoulder, so nothing here can pop.
import {Bone,Matrix4,Quaternion,Vector3} from 'three'
import {lead} from '../motion/limits.js'
import {update,worldInto} from '../motion/joints.js'
import {createFingers} from './fingers.js'

const D=180/Math.PI,X=new Vector3(1,0,0),Y=new Vector3(0,1,0),Z=new Vector3(0,0,1),v=(...a)=>new Vector3(...a),Q=()=>new Quaternion()
const step=x=>{const t=Math.min(1,Math.max(0,x));return t*t*t*(t*(6*t-15)+10)},rise=(x,a,b)=>step((x-a)/(b-a))
// The part of a turn that goes around the bone itself.
const rollOf=q=>{const s=Math.hypot(q.y,q.w);return s<1e-6?0:2*Math.atan2(q.y*(q.w<0?-1:1),Math.abs(q.w))}

// [name, part of the way up, share of the bend, share of the twist]. The lower
// back folds and hardly turns, the ribs turn and hardly fold.
export const spine={from:'Hips',through:'Spine',to:'Chest',low:.98,high:1.40,middle:true,
  list:[['Lumbar01',.2,.2,.06],['Lumbar02',.4,.42,.19],['Thorax01',.6,.63,.42],['Thorax02',.8,.82,.71]]}
export const neck={from:'Chest',through:'Neck',to:'Head',low:1.43,high:1.555,list:[['Neck01',.33,.33,.24],['Neck02',.67,.67,.58]]}
// Twist bones: [name, bone that carries it, part of the way down, share of the roll].
export const rolls={
  UpperArm:[['ArmRoll01',.18,.15],['ArmRoll02',.5,.6]],
  Forearm:[['ForearmRoll01',.12,0],['ForearmRoll02',.45,.4],['ForearmRoll03',.8,.85]],
  Thigh:[['ThighRoll01',.15,.2],['ThighRoll02',.5,.65]],
  Shin:[['ShinRoll01',.45,.25],['ShinRoll02',.82,.75]],
}
// Flesh around a joint. Each bone sits halfway through the bend and shifts with
// the angle, where blending alone would leave a ball or a dent. Per entry: how
// far its pull reaches, how strong it is at the middle, its place from the joint
// on the left side (axes of the bone above), and the shift in metres, in the
// same axes, for the angles of that joint.
export const flesh={
  Armpit:{joint:'UpperArm',reach:.17,strength:1,at:[-.045,-.08,0],shift:({up})=>[.018*rise(up,50,165),.032*rise(up,50,165),0]},
  Deltoid:{joint:'UpperArm',reach:.08,strength:.6,at:[.035,.03,0],shift:({up})=>[0,.006*rise(up,60,150),0]},
  Elbow:{joint:'Forearm',reach:.042,strength:.8,at:[0,0,-.034],shift:({bend})=>[0,0,-.010*rise(bend,25,110)]},
  ElbowPit:{joint:'Forearm',reach:.05,strength:.6,at:[0,0,.034],shift:({bend})=>[0,0,-.008*rise(bend,30,120)]},
  Wrist:{joint:'Hand',reach:.04,strength:.6,at:[0,0,0],shift:({bend,tilt})=>[-.00008*bend,0,.00008*tilt]},
  Glute:{joint:'Thigh',reach:.13,strength:.8,at:[0,-.06,-.07],
    shift:({bend})=>[0,.028*rise(bend,20,115),.034*rise(bend,20,115)-.010*rise(-bend,0,35)]},
  Groin:{joint:'Thigh',reach:.08,strength:.6,at:[-.01,0,.07],shift:({bend})=>[0,0,-.010*rise(bend,30,110)]},
  Kneecap:{joint:'Shin',reach:.065,strength:.8,at:[0,0,.05],shift:({bend})=>[0,0,-.018*rise(bend,50,145)]},
  KneePit:{joint:'Shin',reach:.065,strength:.6,at:[0,0,-.045],shift:({bend})=>[0,0,.005*rise(bend,40,120)]},
}

// What the collarbone does for an arm that points to `dir` in the chest frame:
// up with a raised arm, ahead with a reach, back with a pull. `k`: 1 left, -1 right.
const still=new Vector3(.165,-.263,-.025).normalize(),lift=y=>Math.acos(Math.min(1,Math.max(-1,-y)))*D,tip=Q()
export function girdle(dir,k,out){
  const up=28*(rise(lift(dir.y),20,165)-rise(lift(still.y),20,165)),ahead=13*(dir.z-still.z)+9*(rise(-dir.x*k,-.2,.8)-rise(-still.x,-.2,.8))
  return out.setFromAxisAngle(Y,-k*ahead/D).multiply(tip.setFromAxisAngle(Z,k*up/D))
}

export function addBones(rig){
  const {bones:B,skeleton,model}=rig,added=[],drives=[],bind={}
  model.updateMatrixWorld(true)
  for(const [n,b] of Object.entries(B))bind[n]={p:b.position.clone(),q:b.quaternion.clone()}
  const add=(name,parent)=>{const b=new Bone();b.name=name;B[parent].add(b);B[name]=b;added.push(b);return b}

  // Trunk and neck: an even curve between two solved bones that meets both.
  function column({from,through,to,low,high,list,middle}){
    const base=v().setFromMatrixPosition(B[from].matrixWorld).y+1.633,M=B[through],T=B[to],end=v(),swing=Q(),twist=Q(),q=Q(),last=Q(),
      mid=Q(),odd=Q(),p=v(),span=high-low
    const top=bind[through].p.y+bind[to].p.y,z=h=>(bind[through].p.z+bind[to].p.z)*(h-base)/top,point=h=>v(0,h-base,z(h))
    const nodes=list.map(([name,u,bend,turn])=>({b:add(name,from),u,bend,turn,step:v(),q:Q(),p:v()}))
    const start=point(low),goal=point(high).sub(point(base+top));let at=start
    for(const n of nodes){n.at=point(low+n.u*span);n.step.copy(n.at).sub(at);at=n.at}
    const rest=point(high).sub(at)
    drives.push(()=>{
      swing.copy(M.quaternion).multiply(T.quaternion)
      end.copy(T.position).applyQuaternion(M.quaternion).add(M.position).add(p.copy(goal).applyQuaternion(swing))
      const roll=rollOf(swing);swing.multiply(twist.setFromAxisAngle(Y,-roll))
      const turn=(bend,turn)=>q.identity().slerp(swing,bend).multiply(twist.setFromAxisAngle(Y,roll*turn))
      // What the captured middle of the back does on top of an even curve.
      if(middle)odd.copy(q.copy(M.quaternion)).multiply(last.copy(turn(.5,.5)).invert())
      p.copy(start);last.identity()
      for(const n of nodes){
        n.q.copy(turn(n.bend,n.turn));if(middle)n.q.premultiply(mid.identity().slerp(odd,4*n.u*(1-n.u)))
        p.add(n.p.copy(n.step).applyQuaternion(mid.copy(last).slerp(n.q,.5)));n.p.copy(p);last.copy(n.q)
      }
      end.sub(p).sub(p.copy(rest).applyQuaternion(mid.copy(last).slerp(turn(1,1),.5)))
      for(const n of nodes){n.b.quaternion.copy(n.q);n.b.position.copy(n.p).addScaledVector(end,n.u)}
    })
  }
  column(spine);column(neck)

  // Where a limb points, without its roll. Read from the middle of its reach:
  // from a hanging arm the answer would turn over as the arm goes up.
  function heading(rest,home){
    const a=Q().setFromUnitVectors(Y.clone().applyQuaternion(rest),home.normalize()).multiply(rest),q=Q()
    return (dir,out)=>out.copy(q.setFromUnitVectors(home,dir)).multiply(a)
  }
  const own={L:1,R:1},caught=Object.fromEntries(['ClavicleL','ClavicleR','HandL','HandR'].map(n=>[n,Q()]));let known=false,wake=false
  const hands=[],settles={}
  for(const [s,k] of [['L',1],['R',-1]]){
    const U=B['UpperArm'+s],F=B['Forearm'+s],H=B['Hand'+s],T=B['Thigh'+s],S=B['Shin'+s],A=B['Foot'+s]
    const dir=v(),q=Q(),r=Q(),h=Q(),p=v(),a=v(),b=v()
    // `turn`: how the skin past the joint is turned, in the frame of the bone above.
    const pads=Object.entries(flesh).map(([name,f])=>({...f,o:add(name+s,f.joint==='UpperArm'?'Chest':B[f.joint+s].parent.name)}))
    const around=(joint,centre,turn,angles,base)=>{
      h.identity().slerp(turn,.5);if(base)h.premultiply(base)
      for(const f of pads)if(f.joint===joint){
        const [x,y,z]=f.shift(angles),m=joint==='UpperArm'||joint==='Thigh'?k:1
        f.o.quaternion.copy(h);f.o.position.set(m*(f.at[0]+x),f.at[1]+y,f.at[2]+z).applyQuaternion(h).add(centre)
      }
    }
    const back=n=>bind[n+s].q.clone().invert(),armBack=back('UpperArm'),thighBack=back('Thigh'),kneeBack=back('Shin')
    const tips=(list,carrier,length)=>list.map(([name,u,share])=>{
      const o=add(name+s,carrier+s);o.position.set(0,u*length,0);return {o,share}
    })

    // Shoulder girdle. The arm hangs from the collarbone, and keeps pointing
    // where it did when the collarbone moves.
    const K=add('Clavicle'+s,'Chest'),pivot=U.position.clone();K.position.copy(pivot.set(k*.03,pivot.y-.02,pivot.z+.03))
    U.position.sub(pivot);K.add(U)
    const upper=Q(),armAt=heading(bind['UpperArm'+s].q,v(k*.55,-.35,.75)),arms=tips(rolls.UpperArm,'UpperArm',F.position.length())
    // The bones around the upper arm, for where it points now.
    const wrap=()=>{
      dir.copy(Y).applyQuaternion(upper.copy(K.quaternion).multiply(U.quaternion))
      const roll=rollOf(armAt(dir,q).invert().multiply(upper))
      for(const {o,share} of arms)o.quaternion.setFromAxisAngle(Y,(share-1)*roll)
      around('UpperArm',p.copy(U.position).applyQuaternion(K.quaternion).add(K.position),
        q.copy(upper).multiply(arms[0].o.quaternion).multiply(armBack),{up:lift(dir.y)})
    }
    drives.push(()=>{
      dir.copy(Y).applyQuaternion(upper.copy(K.quaternion).multiply(U.quaternion))
      K.quaternion.slerp(known?caught['Clavicle'+s]:girdle(dir,k,r),own[s])
      U.quaternion.copy(r.copy(K.quaternion).invert()).multiply(upper)
      wrap()
    })

    // Forearm. At the elbow it is a hinge, at the wrist it goes with the hand.
    const fore=tips(rolls.Forearm,'Forearm',H.position.length()),palm=bind['Hand'+s].q.clone().invert()
    const hinge=()=>{
      dir.copy(Y).applyQuaternion(F.quaternion);a.copy(X).addScaledVector(dir,-dir.x);b.copy(X).applyQuaternion(F.quaternion)
      const near=Math.atan2(p.crossVectors(a,b).dot(dir),a.dot(b)),turn=rollOf(q.copy(H.quaternion).multiply(palm))
      return {near,turn}
    }
    drives.push(()=>{if(known)H.quaternion.slerp(caught['Hand'+s],own[s]*(1-lead[s]))})
    const crook=Q().setFromAxisAngle(Y,hinge().near).multiply(back('Forearm'))
    const along=()=>{
      const {near,turn}=hinge(),bend=Math.atan2(dir.z,dir.y)*D
      for(const {o,share} of fore)o.quaternion.setFromAxisAngle(Y,share*(near+turn)-near)
      r.setFromAxisAngle(Y,turn);q.premultiply(h.copy(r).invert())
      around('Hand',H.position,q,{bend:2*q.z*Math.sign(q.w)*D,tilt:2*q.x*Math.sign(q.w)*D},r)
      around('Forearm',F.position,q.copy(F.quaternion).multiply(r.setFromAxisAngle(Y,-near)).multiply(crook),{bend})
    }
    drives.push(along);settles[s]=()=>{wrap();along()}

    const fingers=createFingers(rig,s,k);hands.push(fingers)
    drives.push(dt=>fingers.drive(dt,dir.copy(Y).applyQuaternion(upper).z,own[s],wake))

    const legAt=heading(bind['Thigh'+s].q,v(k*.1,-.7,.7)),thighs=tips(rolls.Thigh,'Thigh',S.position.length())
    const shins=tips(rolls.Shin,'Shin',A.position.length()),sole=bind['Foot'+s].q.clone().invert()
    drives.push(()=>{
      const roll=rollOf(legAt(dir.copy(Y).applyQuaternion(T.quaternion),q).invert().multiply(T.quaternion))
      for(const {o,share} of thighs)o.quaternion.setFromAxisAngle(Y,(share-1)*roll)
      around('Thigh',T.position,q.copy(T.quaternion).multiply(thighs[0].o.quaternion).multiply(thighBack),{bend:Math.atan2(dir.z,-dir.y)*D})
      dir.copy(Y).applyQuaternion(S.quaternion)
      around('Shin',S.position,q.copy(S.quaternion).multiply(kneeBack),{bend:Math.atan2(-dir.z,dir.y)*D})
      const foot=rollOf(q.copy(A.quaternion).multiply(sole))
      for(const {o,share} of shins)o.quaternion.setFromAxisAngle(Y,share*foot)
    })
  }

  // The pose as captured, before weapons and limits lay their hands on it. The
  // upper arm comes against the chest, so here it is hung from the collarbone.
  const undo=Q(),world=Q(),hand=v(),hips=new Matrix4(),clear={L:.245,R:.30},aside={L:{x:0,v:0},R:{x:0,v:0}};let tick
  rig.catch=()=>{
    known=wake=true;for(const hand of hands)hand.relax()
    for(const s of 'LR')B['UpperArm'+s].quaternion.premultiply(undo.copy(B['Clavicle'+s].quaternion).invert())
    // Performers wore no holster: an arm hanging past the thigh, or past the
    // pistol on her right, opens until the hand goes by.
    update(B.Hips);hips.copy(B.Hips.matrixWorld).invert()
    for(const [s,k] of [['L',1],['R',-1]]){
      const U=B['UpperArm'+s],drop=hand.setFromMatrixPosition(U.matrixWorld).applyMatrix4(hips).y
      hand.setFromMatrixPosition(B['Middle01'+s].matrixWorld).applyMatrix4(hips)
      const push=.015*Math.log1p(Math.exp((clear[s]-k*hand.x)/.015))*rise(-hand.y,-.1,.25)*(1-rise(Math.abs(hand.z),.03,.4))
      worldInto(U.parent,world);worldInto(B.Hips,undo).invert().multiply(world)
      // A running hand goes by in three frames. The arm opens for it in time and
      // stays open until the next swing, or it would jerk out and back at each one.
      const o=aside[s],goal=push/(drop-hand.y),y=2*Math.LN2/(goal>o.x?.03:.25),j=o.v+(o.x-goal)*y,e=Math.exp(-y*(tick??0))
      if(tick){o.x=goal+e*(o.x-goal+j*tick);o.v=e*(o.v-j*y*tick)}else{o.x=goal;o.v=0}
      U.quaternion.premultiply(world.copy(undo).invert().multiply(tip.setFromAxisAngle(Z,k*o.x)).multiply(undo))
    }
    for(const [n,q] of Object.entries(caught))q.copy(B[n].quaternion)
  }
  // Last in the frame. `held`: the weapon already placed that shoulder and its
  // hand, so the socket is left where it is. Changing hands takes a moment.
  rig.drive=(dt,held=false)=>{
    const ease=dt===undefined?1:1-Math.exp(-dt/.07)
    for(const s of ['L','R'])own[s]+=((held?0:1)-own[s])*ease
    tick=dt;for(const f of drives)f(dt)
    B.Hips.updateMatrixWorld(true)
  }
  // For an arm that is moved after `drive`.
  rig.settle=s=>{settles[s]();B['Armpit'+s].updateMatrixWorld(true);B['Deltoid'+s].updateMatrixWorld(true);B['UpperArm'+s].updateMatrixWorld(true)}
  // The rest pose goes through the same rules, so at rest no skin moves.
  rig.drive()
  for(const b of added){skeleton.bones.push(b);skeleton.boneInverses.push(new Matrix4().copy(b.matrixWorld).invert())}
  skeleton.boneMatrices=new Float32Array(skeleton.bones.length*16);skeleton.boneTexture?.dispose();skeleton.boneTexture=null
}
