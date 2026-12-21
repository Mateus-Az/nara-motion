// Turns motion captures into the banks of poses in data/, offline: whole-body poses on
// the skeleton of the character at 60 Hz, each take also mirrored.
//
//   node tools/extract.mjs <bank> <captures folder> [output folder, data/ by default]
//
// bank      writes                    reads from the captures folder
// poses     poses.bin, poses.json     cmu/ Male1/ Male2/ Female1/ (.bvh), and when it
//                                     exists kimodo/kimodo.json
// crouch    crouch.bin, crouch.json   cmu/, the takes listed in crouch-takes.json
// getup     getup.bin, getup.json     cmu/, the takes listed in `risen` below
// weapons   weapons.bin, weapons.json kimodo/kimodo.json, made by kimodo.py. Not mirrored:
//                                     a weapon has a side
//
// Files in cmu/ are named <subject>_<take>.bvh. The captures are not part of this
// repository. In a .bin every row is one frame, laid out as in src/motion/format.js;
// the .json gives each take as [name, first row, end, rows of one loop or 0].
import {existsSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {Matrix4,Quaternion,Vector3} from 'three'
import {createRig} from '../src/body/rig.js'
import {bones,body,width,hz} from '../src/motion/format.js'
import {arm as wristRange,ease} from '../src/motion/limits.js'
import {createSegments} from '../src/ragdoll/body.js'
import {read,resample} from './bvh.mjs'

const [bank,dir,target]=process.argv.slice(2),here=new URL('.',import.meta.url)
if(!['poses','crouch','getup','weapons'].includes(bank)||!dir){
  console.error('usage: node tools/extract.mjs poses|crouch|getup|weapons <captures folder> [output folder]');process.exit(1)
}
const gestures=bank==='weapons',lying=bank==='getup',low=bank==='crouch'||lying,data=target?pathToFileURL(target+'/'):new URL('../data/',here)
const v=(...a)=>new Vector3(...a),Y=v(0,1,0),rad=Math.PI/180,wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const rig=createRig(),bind={}
for(const [n,b] of Object.entries(rig.bones)){const p=b.getWorldPosition(v());p.y+=1.633;bind[n]=p}
const thigh=bind.ThighL.distanceTo(bind.ShinL),shin=bind.ShinL.distanceTo(bind.FootL),ankleRest=bind.FootL.y
const basis=(x,y,z)=>new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,z))
// Left axis is kept, up is made square to it. +Z comes out forward.
const frame=(left,up)=>{const x=left.clone().normalize(),z=x.clone().cross(up).normalize();return basis(x,z.clone().cross(x),z)}
const limb=(axis,front)=>{const y=axis.clone().normalize(),x=y.clone().cross(front).normalize();return basis(x,y,x.clone().cross(y))}
// A captured leg may come within 4 degrees of straight; `reach` of format.js, made for feet solved live, stops it at 10.
const reach=(d,leg,own)=>{
  const soft=Math.max(.965*leg,Math.min(own,.999*leg)),room=.9995*leg-soft;return d<soft?d:soft+room*(1-Math.exp((soft-d)/room))
}
const yawQ=a=>new Quaternion().setFromAxisAngle(Y,a)

function smooth(list,sigma){
  const r=Math.ceil(sigma*3),n=list.length
  return list.map((_,i)=>{
    let s=0,t=0
    for(let j=-r;j<=r;j++){
      const k=i+j,e=k<0?0:n-1,w=Math.exp(-.5*(j/sigma)**2);s+=w*(k<0||k>=n?2*list[e]-list[Math.min(n-1,Math.max(0,2*e-k))]:list[k]);t+=w
    }return s/t
  })
}
const mean=list=>{
  const r=new Quaternion(0,0,0,0);for(const q of list){const s=q.dot(list[0])<0?-1:1;r.x+=s*q.x;r.y+=s*q.y;r.z+=s*q.z;r.w+=s*q.w}
  return r.normalize()
}

// Points and orientations in one anatomical convention, whatever the file's
// own joint axes are. Head and soles are calibrated per performer.
function headings(poses){
  let last
  return poses.map(p=>{
    const a=p.LeftUpLeg.p.clone().sub(p.RightUpLeg.p),b=p.LeftArm.p.clone().sub(p.RightArm.p)
    const h=Math.atan2(-a.z,a.x),m=h+.5*wrap(Math.atan2(-b.z,b.x)-h)
    return last=last===undefined?m:last+wrap(m-last)
  })
}
function soles(poses){
  const out={}
  for(const side of ['Left','Right']){
    const low=poses.map(p=>p[side+'ToeBase'].p.y).sort((a,b)=>a-b)[Math.floor(poses.length*.05)]
    // Planted from the first still interval to the last one. A centred speed
    // would mix in the swing and report a running contact far too late.
    const speed=i=>i<0||i+1>=poses.length?Infinity:poses[i][side+'ToeBase'].p.distanceTo(poses[i+1][side+'ToeBase'].p)*hz
    // A foot at rest counts a little higher up: walking backwards presses the toe below its standing height.
    const raw=poses.map((p,i)=>{
      const y=p[side+'ToeBase'].p.y-low,a=speed(i-1),b=speed(i);return y<.05&&Math.min(a,b)<.9||y<.12&&Math.min(a,b)<.15?1:0
    })
    out[side]=raw.map((x,i)=>[-2,-1,0,1,2].reduce((n,k)=>n+(raw[i+k]??x),0)>2?1:0)
  }
  return out
}
// Trunk frames from joint positions. Where the markers sit leans them by a
// constant angle, so the quiet standing take of each performer defines upright.
function trunk(p,inv){
  const d=(a,b)=>p[b].p.clone().sub(p[a].p).applyQuaternion(inv)
  const socket=p.LeftUpLeg.p.clone().add(p.RightUpLeg.p).multiplyScalar(.5)
  return {hips:frame(d('RightUpLeg','LeftUpLeg'),p.Spine.p.clone().sub(socket).applyQuaternion(inv)),
    chest:frame(d('RightArm','LeftArm'),d('Spine1','Neck'))}
}
// Orientations every source can give, whatever it calls them: middle of the
// back, ribs, middle of the neck. Then both collarbones and hands, where held.
const spineOf=p=>p.Spine2?[p.Spine1,p.Spine2]:[p.Spine,p.Spine1]
const neckOf=p=>p.NeckLow?p.NeckLow.q.clone().slerp(p.Neck.q,.5):p.Neck1?p.Neck.q.clone().slerp(p.Neck1.q,.5):p.Neck.q
// What a joint between two others does on top of an even bend.
const extra=(a,b,q)=>a.clone().slerp(b,.5).invert().multiply(q),evenly=(a,b,e)=>a.clone().slerp(b,.5).multiply(e)
const tiltX=a=>new Quaternion().setFromAxisAngle(v(1,0,0),-a)
// Hips, ribs and head of one frame, then the two joints between them.
function column(p,inv,cal){
  const of=(q,c)=>q.clone().multiply(c).premultiply(inv),hips=of(p.Hips.q,cal.back.hips),[mid,top]=spineOf(p)
  const chest=of(top.q,cal.back.top),head=of(p.Head.q,cal.head)
  return {hips,chest,head,waist:extra(hips,chest,of(mid.q,cal.back.mid)),nape:extra(chest,head,of(neckOf(p),cal.back.neck))}
}
const handOf=(p,side)=>(p[side+'FingerBase']??p[side+'Hand']).q
const sides=[['Left','L',1],['Right','R',-1]],level=(a,b)=>a.clone().invert().multiply(b)
const handRest=Object.fromEntries(['L','R'].map(s=>[s,rig.bones['Hand'+s].quaternion.clone()]))
// Upper arm and forearm frames. One hinge for both, the plane they bend in.
// `own`: where the front of the captured arm points. A nearly straight elbow has no plane of its own.
function armFrames(arm,fore,chest,own){
  const span=arm.clone().add(fore).normalize(),e=arm.clone().addScaledVector(span,-arm.dot(span)).negate()
  const we=Math.min(1,Math.max(0,(e.length()-.02)/.07)),
    front=e.normalize().multiplyScalar(we).addScaledVector(own??v(0,0,1).applyQuaternion(chest),1-we)
  // A well bent forearm passes the pole itself.
  const hinge=arm.clone().cross(front).normalize();return [limb(arm,front),limb(fore,hinge.cross(fore))]
}
const pitch=q=>{const u=v(0,1,0).applyQuaternion(q);return Math.atan2(u.z,u.y)}
const median=a=>a.sort((x,y)=>x-y)[a.length>>1]
const bend=(p,side)=>Math.acos(Math.min(1,
  p[side+'Leg'].p.clone().sub(p[side+'UpLeg'].p).normalize().dot(p[side+'Foot'].p.clone().sub(p[side+'Leg'].p).normalize())))
// Leg length of the character at the knee angle the person had.
const legOf=(p,side,cal,part=1)=>{
  const a=rad*Math.log1p(Math.exp((bend(p,side)-part*cal.knee[side])/rad));return Math.sqrt(thigh*thigh+shin*shin+2*thigh*shin*Math.cos(a))
}
function calibrate(sets,still){
  const calm=still,generated=!!still[0].Spine2
  const sy=smooth(headings(still),10),tr=still.map((p,i)=>trunk(p,yawQ(-sy[i])))
  const lean={hips:median(tr.map(t=>pitch(t.hips))),chest:median(tr.map(t=>pitch(t.chest)))}
  const zero=still.length===1
  const head=[],foot={Left:[],Right:[]},ankle=[],leg=[]
  for(const poses of sets){
    const yaw=smooth(headings(poses),10),touch=soles(poses)
    poses.forEach((p,i)=>{
      head.push(p.Head.q.clone().invert().multiply(yawQ(yaw[i])))
      for(const side of ['Left','Right']){
        const d=p[side+'ToeBase'].p.clone().sub(p[side+'Foot'].p),q=poses[Math.min(i+1,poses.length-1)]
        leg.push(p[side+'UpLeg'].p.distanceTo(p[side+'Leg'].p)+p[side+'Leg'].p.distanceTo(p[side+'Foot'].p))
        if(!touch[side][i]||q[side+'Foot'].p.distanceTo(p[side+'Foot'].p)*hz>.08)continue
        ankle.push(p[side+'Foot'].p.y)
        foot[side].push(p[side+'Foot'].q.clone().invert().multiply(yawQ(Math.atan2(d.x,d.z))))
      }
    })
  }
  ankle.sort((a,b)=>a-b)
  if(zero){
    const n=still[0];head.splice(0,head.length,n.Head.q.clone().invert())
    for(const s of ['Left','Right']){
      const d=n[s+'ToeBase'].p.clone().sub(n[s+'Foot'].p);foot[s]=[n[s+'Foot'].q.clone().invert().multiply(yawQ(Math.atan2(d.x,d.z)))]
    }
  }
  // At rest the back is straight, whatever axes the file gives its joints.
  const rest=f=>mean(still.map((p,i)=>level(f(p),yawQ(sy[i])))),
    back={hips:mean(still.map((p,i)=>level(p.Hips.q,tr[i].hips.clone().multiply(tiltX(lean.hips)).premultiply(yawQ(sy[i]))))),
      mid:rest(p=>spineOf(p)[0].q),top:rest(p=>spineOf(p)[1].q),neck:rest(neckOf)},clavicle={},hand={},roll={}
  for(const [side,s,k] of sides){
    const along=(p,a,b)=>p[side+b].p.clone().sub(p[side+a].p),chest=p=>spineOf(p)[1].q.clone().multiply(back.top)
    // A hanging arm is the rest of its collarbone. CMU has none to speak of.
    const hanging=sets.flat().filter(p=>along(p,'Arm','ForeArm').normalize().applyQuaternion(chest(p).invert()).y<-.9)
    if(!sets[0][0].NeckLow)clavicle[s]=mean(hanging.map(p=>level(p[side+'Shoulder'].q,chest(p))))
    roll[s]=mean(sets.flat().map(p=>[along(p,'Arm','ForeArm'),along(p,'ForeArm','Hand'),p]).filter(([a,f])=>a.angleTo(f)>50*rad).map(([a,f,
      p])=>level(p[side+'Arm'].q,armFrames(a,f,chest(p))[0])))
    // Hands: the markers of a person sit anywhere, so a hanging hand is at rest.
    // Generated ones bend every wrist some 20 degrees: rest is their average. With
    // a weapon it is the skeleton's own, arms out and palms down.
    hand[s]=generated&&gestures?level(handOf(calm[0],side),
      limb(v(k,0,0),v(0,0,1))):mean((generated?sets.flat().filter((_,i)=>i%7===0):hanging).map(p=>level(handOf(p,side),
        armFrames(along(p,'Arm','ForeArm'),along(p,'ForeArm','Hand'),chest(p))[1].multiply(handRest[s]))))
  }
  const cal={lean,back,head:mean(head)},
    all=sets.flatMap(poses=>{
      const yaw=smooth(headings(poses),10);return poses.filter((_,i)=>i%4===0).map((p,i)=>column(p,yawQ(-yaw[i*4]),cal))
    })
  // Markers put the knee joint off its axis, so a straight leg reads bent, the
  // same amount all through the step. Walking people pass 4 degrees in one
  // frame out of twenty (Winter 1991) and come within a degree of straight in one
  // out of a hundred: what a performer reads there is the zero.
  const knee={}
  for(const side of ['Left','Right']){
    const l=sets.flatMap(poses=>
      poses.filter((p,i)=>{
        const n=poses[Math.min(i+6,poses.length-1)].Hips.p,v=Math.hypot(n.x-p.Hips.p.x,n.z-p.Hips.p.z)*hz/6;return v>.6&&v<2
      }).map(p=>bend(p,side))).sort((a,b)=>a-b)
    // More than 15 degrees is a person who walks crouched, not a marker. A
    // generated skeleton has no markers at all.
    const off=!generated&&l.length>300?l[Math.floor(l.length/100)]-rad:0;knee[side]=off>15*rad?0:Math.max(0,off)
  }
  return {...cal,generated,roll,knee,clavicle,hand,waist:mean(all.map(c=>c.waist)).invert(),nape:mean(all.map(c=>c.nape)).invert(),
    foot:{Left:mean(foot.Left),Right:mean(foot.Right)},ankle:ankle[ankle.length>>1],leg:leg[0]}
}
const degrees=(...list)=>list.map(x=>(x/rad).toFixed(1)).join(' ')
const report=(who,{leg,ankle,lean,knee})=>
  console.log(...who,'leg',leg.toFixed(3),'ankle',ankle.toFixed(3),'lean',degrees(lean.hips,lean.chest),'knee zero',
    degrees(knee.Left,knee.Right))
const out=[],ranges=[],wrists={},lifts=[]
const about=q=>{const s=Math.hypot(q.y,q.w);return s<1e-6?0:2*Math.atan2(q.y*(q.w<0?-1:1),Math.abs(q.w))}
// The hand as a wrist holds it: roll of the forearm, then bend and tilt, each
// eased into its range. Wild readings of a marker end here.
function wrist(q,s){
  const d=handRest[s].clone().invert().multiply(q),roll=about(d);d.multiply(new Quaternion().setFromAxisAngle(Y,-roll))
  if(d.w<0)d.set(-d.x,-d.y,-d.z,-d.w)
  const a=2*Math.acos(Math.min(1,d.w)),k=a<1e-6?2:a/Math.sin(a/2),soft=(x,r)=>Math.sign(x)*ease(Math.abs(x),r)
  const r=soft(roll,wristRange.forearmRoll),x=soft(d.x*k,wristRange.wristSide),z=soft(d.z*k,wristRange.wristFlex),sway=Math.hypot(x,z)
  ;(wrists[performer]??=[]).push([roll/rad*(s==='L'?1:-1),d.z*k/rad*(s==='L'?1:-1),d.x*k/rad])
  return handRest[s].clone().multiply(new Quaternion().setFromAxisAngle(v(x,0,z).divideScalar(sway||1),
    sway)).multiply(new Quaternion().setFromAxisAngle(Y,r))
}
let performer=''
// CMU holds no collarbone. What those of three ACCAD runners do for where the arm
// points (chest frame) and the pull of a landing, in g: mostly up and down.
function shrug(dir,k,g){
  const out=dir.x*k,ahead=3.3*(dir.z+.2)-3.5*(out-.2),up=2*(dir.z+.2)+8*(out-.2)+23*(dir.y+.85)-1.2*g
  return new Quaternion().setFromAxisAngle(Y,-k*ahead*rad).multiply(new Quaternion().setFromAxisAngle(v(0,0,1),k*up*rad))
}
// A collarbone as up and ahead, without the spin about itself that no skin
// shows. Generated runners shrug far past a person, so theirs are eased.
const strut=v(.15,.02,-.03).normalize()
function collar(q,k,eased){
  const u=v(strut.x*k,strut.y,strut.z).applyQuaternion(q),soft=(x,r)=>eased?Math.sign(x)*ease(Math.abs(x),r):x
  const up=soft(Math.asin(u.y)-Math.asin(strut.y),[3,10]),ahead=soft(Math.atan2(u.z,u.x*k)-Math.atan2(strut.z,strut.x),[9,18])
  return new Quaternion().setFromAxisAngle(Y,-k*ahead).multiply(new Quaternion().setFromAxisAngle(v(0,0,1),k*up))
}
// Waiting happens in one pair of footprints, so that going from one take to the
// next, or on to another, never drags a foot. Ankles in metres, toes turned out.
const stance={x:.11,z:-.045,out:13*rad}
// Whoever waits has a straight leg now and then: that is the knee's zero there.
const waiting=(poses,cal)=>({...cal,
  knee:Object.fromEntries(sides.map(([side])=>[side,
    Math.max(0,poses.map(p=>bend(p,side)).sort((a,b)=>a-b)[Math.floor(poses.length/20)]-3*rad)]))})
// A foot does not let go of the floor for a tenth of a second and come back.
function firm(on){
  const l=[...on]
  for(const [v,most] of [[0,8],[1,5]])for(let i=1,a=0;i<=l.length;i++)if(i===l.length||l[i]!==l[a]){
    if(l[a]===v&&i-a<=most&&a>0&&i<l.length)l.fill(1-v,a,i);a=i
  }
  return l
}
// The ball of a foot, from the root, as a row of the bank poses it.
function ballOf(r,s){
  const o=v(),q=new Quaternion().fromArray(r,0)
  for(const k of ['Thigh','Shin','Foot']){
    o.add(rig.bones[k+s].position.clone().applyQuaternion(q));q.multiply(new Quaternion().fromArray(r,ids.indexOf(k+s)*4))
  }
  return o.add(sole.clone().applyQuaternion(q)).add(v(r[body],0,r[body+2]))
}
// `stretch`: longer steps of the same run, travel and feet alike. `tip`: the
// pelvis tips forward as much as the trailing leg needs, a hip opens 20 degrees.
const sole=v(0,-.116,.124)
function add(name,poses,cal,loop,sigma,stretch=1,tip=0){
  performer=gestures?'weapons':name.match(/^(CMU \d+|Male\d|\w+)/)[0]
  const scale=(thigh+shin)/cal.leg,touch=soles(poses),rows=[]
  const yaw=smooth(headings(poses),10),rx=smooth(poses.map(p=>p.Hips.p.x),9),rz=smooth(poses.map(p=>p.Hips.p.z),9)
  if(loop==='part')for(const [side] of sides)touch[side]=firm(touch[side])
  const waits=/ idle_(?!turn)/.test(name);let sway=1,fore=0,aside=0
  // Generated walkers carry their arms like wrestlers. A person's hang some 9 degrees out.
  const open=Object.fromEntries(sides.map(([side,s,k])=>[s,
    loop==='part'&&cal.generated?Math.max(0,
      poses.reduce((a,p,i)=>{
        const u=p[side+'ForeArm'].p.clone().sub(p[side+'Arm'].p).applyQuaternion(yawQ(-yaw[i]));return a+Math.atan2(u.x*k,-u.y)/poses.length
      },0)-9*rad):0]))
  if(waits){
    const n=poses.length,at=v(),facing=median([...yaw]);let apart=0
    for(const p of poses){
      at.add(p.LeftFoot.p).add(p.RightFoot.p);apart+=Math.hypot(p.LeftFoot.p.x-p.RightFoot.p.x,p.LeftFoot.p.z-p.RightFoot.p.z)/n
    }
    at.multiplyScalar(.5/n).sub(v(0,0,stance.z/scale).applyQuaternion(yawQ(facing)))
    yaw.fill(facing);rx.fill(at.x);rz.fill(at.z);touch.Left.fill(1);touch.Right.fill(1);sway=Math.min(1.2,2*stance.x/(apart*scale))
  }
  // Where the pelvis sits, from the hip joints of the person.
  const floor=(i,id)=>poses[i][id].p.clone().sub(v(rx[i],0,rz[i])).applyQuaternion(yawQ(-yaw[i])),
    middle=bind.ThighL.clone().add(bind.ThighR).multiplyScalar(.5).sub(bind.Hips)
  const travel=poses.map((_,i)=>{const j=Math.min(i,poses.length-2);return Math.hypot(rx[j+1]-rx[j],rz[j+1]-rz[j])*scale*hz})
  const pelvis=poses.map((p,i)=>column(p,yawQ(-yaw[i]),cal).hips.multiply(tiltX(-tip*Math.min(1,Math.max(0,(travel[i]-.3)/.9)))))
  // Straight ahead nobody leans to one side for long: that is a marker, or a bend in the path.
  const upright=list=>{
    if(loop!=='part')return new Quaternion()
    const a=list.reduce((s,q)=>{const u=v(0,1,0).applyQuaternion(q);return s+Math.atan2(u.x,u.y)/list.length},0)
    return new Quaternion().setFromAxisAngle(v(0,0,1),a)
  }
  const evenHips=upright(pelvis),evenChest=upright(poses.map((p,i)=>column(p,yawQ(-yaw[i]),cal).chest))
  for(const q of pelvis)q.premultiply(evenHips)
  const seat=i=>{
    const hip=floor(i,'LeftUpLeg').add(floor(i,'RightUpLeg')).multiplyScalar(.5*scale);hip.x=hip.x*sway-aside;hip.z-=fore
    hip.y+=ankleRest-cal.ankle*scale;return hip.sub(middle.clone().applyQuaternion(pelvis[i]))
  }
  // Where the ankle sits in a foot differs by file: over the feet, all stand alike.
  if(waits)fore=poses.reduce((a,_,i)=>a+seat(i).z,0)/poses.length-.015
  // Standing, each performer carries the head at another angle: level it, eyes a little down.
  const chin=waits?median(poses.map((p,i)=>{const f=v(0,0,1).applyQuaternion(column(p,yawQ(-yaw[i]),cal).head);return Math.asin(f.y)}))
    +3*rad:0
  const rootOf=(i,s,hip)=>bind['Thigh'+s].clone().sub(bind.Hips).applyQuaternion(pelvis[i]).add(hip),
    weight=Object.fromEntries(sides.map(([side])=>[side,smooth(touch[side].map(Number),3)]))
  // That zero is a walker's. Runners land on 28 degrees, sink to 46 and leave on 28
  // as captured, as people do: taking it off there only stiffens the leg.
  const pace=smooth(poses.map((_,i)=>{const j=Math.min(i,poses.length-2);return Math.hypot(rx[j+1]-rx[j],rz[j+1]-rz[j])*hz}),6).map(v=>{
    const t=Math.min(1,Math.max(0,(v-1.8)/1.2));return 1-t*t*(3-2*t)
  })
  const turned=(i,side)=>waits?yawQ(side==='Left'?stance.out:-stance.out)
    :poses[i][side+'Foot'].q.clone().multiply(cal.foot[side]).premultiply(yawQ(-yaw[i]))
  // The sole of a foot that carries weight is not under the floor, heel to ball.
  const footOf=(i,side)=>{
    if(waits)return v(side==='Left'?stance.x:-stance.x,ankleRest,stance.z);const f=floor(i,side+'Foot');f.y-=cal.ankle
    f.multiplyScalar(scale);f.z=f.z*stretch+(stretch-1)*.35;f.y+=ankleRest
    const q=turned(i,side),low=Math.min(...[-.043,.124].map(z=>v(0,-.116,z).applyQuaternion(q).y))
    f.y+=Math.max(0,-low-f.y)*weight[side][i];return f
  }
  // A planted foot stays: the ball of it is held where it stood in mid stance, and
  // goes back to the capture through the air.
  const glue={}
  if(loop==='part')for(const [side] of sides){
    const on=touch[side],
      ball=poses.map((_,i)=>
        footOf(i,side).add(sole.clone().applyQuaternion(turned(i,side))).applyQuaternion(yawQ(yaw[i])).add(v(rx[i],0,
          rz[i]).multiplyScalar(scale*stretch)).setY(0)),slip=glue[side]=poses.map(()=>null)
    for(let i=0;i<on.length;i++)if(on[i]&&!on[i-1]){
      let e=i;while(on[e+1])e++
      const q=(e-i)/4,mid=ball.slice(Math.ceil(i+q),Math.floor(e-q)+1),spot=mid.reduce((a,b)=>a.add(b),v()).divideScalar(mid.length)
      for(let j=i;j<=e;j++){const d=spot.clone().sub(ball[j]);if(d.length()<.025)slip[j]=d;else on[j]=0}
      i=e
    }
    for(let i=0,last=null;i<slip.length;i++)if(slip[i])last=i;else{
      let e=i;while(e<slip.length&&!slip[e])e++
      const a=slip[last]??slip[e]??v(),b=slip[e]??a
      for(let j=i;j<e;j++){const x=(j-i+1)/(e-i+1);slip[j]=a.clone().lerp(b,x*x*(3-2*x))}
      i=e-1
    }
    slip.forEach((d,i)=>d.applyQuaternion(yawQ(-yaw[i])))
  }
  const planted=(i,side)=>{const f=footOf(i,side);return glue[side]?f.add(glue[side][i]):f}
  if(loop==='part')aside=poses.reduce((a,_,i)=>a+seat(i).x-(footOf(i,'Left').x+footOf(i,'Right').x)/2,0)/poses.length
  // Her legs are equal and her pelvis is not the performer's, so the same feet
  // would bend other knees. The pelvis rises or sinks a little to keep the
  // knee of the leg that carries the weight.
  const rise=poses.map((p,i)=>{
    let sum=0,n=0
    for(const [side,s] of sides)if(touch[side][i]){
      const root=rootOf(i,s,seat(i)),f=planted(i,side),d=legOf(p,side,cal,pace[i]),
      flat=(f.x-root.x)**2+(f.z-root.z)**2;sum+=Math.min(.03,Math.max(-.03,f.y+Math.sqrt(Math.max(0,d*d-flat))-root.y));n++
    }
    return [sum,n]
  })
  const usual=rise.reduce((a,r)=>a+r[0],0)/Math.max(1,rise.reduce((a,r)=>a+r[1],0))
  const lift=rise.map((_,i)=>{
    let a=.02*usual,w=.02
    for(let j=Math.max(0,i-15);j<=Math.min(rise.length-1,i+15);j++){const g=Math.exp(-.5*((j-i)/5)**2);a+=g*rise[j][0];w+=g*rise[j][1]}
    return a/w
  })
  lifts.push([name,lift.reduce((a,x)=>a+x,0)/lift.length*1000])
  const rib=smooth(poses.map(p=>p.Spine1.p.y*scale),2),push=rib.map((y,i)=>i<5||i+5>=rib.length?0:(rib[i+5]-2*y+rib[i-5])*144/9.81)
  // Hands that the file holds still hang on behind the forearm, 33 ms late.
  const dead=Object.fromEntries(sides.map(([side])=>[side,
    poses.every(p=>level(p[side+'ForeArm'].q,handOf(p,side)).angleTo(level(poses[0][side+'ForeArm'].q,handOf(poses[0],side)))<rad)])),
      late={L:[],R:[]}
  for(let i=0;i+1<poses.length;i++){
    const p=poses[i],inv=yawQ(-yaw[i]),world={}
    const at=id=>p[id].p.clone().sub(v(rx[i],0,rz[i])).applyQuaternion(inv)
    const dir=(a,b)=>at(b).sub(at(a))
    const {hips,chest,head,waist,nape}=column(p,inv,cal)
    // A generated sprint folds further than a steady run should. Ease the excess.
    const lean=pitch(chest),over=cal.generated?Math.max(0,lean-12*rad)*.6:0
    world.Hips=hips.copy(pelvis[i]);world.Chest=chest.premultiply(tiltX(over)).premultiply(evenChest);world.Head=head.multiply(tiltX(-chin))
    world.Spine=evenly(hips,chest,cal.generated?waist.multiply(cal.waist):waist);world.Neck=evenly(chest,head,nape.multiply(cal.nape))
    const hip=seat(i)
    hip.y+=lift[i]
    const ahead=v(0,0,1).applyQuaternion(world.Hips)
    for(const [side,s] of [['Left','L'],['Right','R']]){
      const root=rootOf(i,s,hip)
      const line=planted(i,side).sub(root),own=legOf(p,side,cal,pace[i]),u=line.clone().normalize()
      // On the floor the foot is where it was. In the air the knee matters more.
      const d=reach(own+(line.length()-own)*weight[side][i],thigh+shin,own)
      // The captured knee plane, fading to the toe direction when straight.
      const src=at(side+'Foot').sub(at(side+'UpLeg')).normalize(),k=at(side+'Leg').sub(at(side+'UpLeg'))
      k.addScaledVector(src,-k.dot(src))
      world['Foot'+s]=turned(i,side)
      const toe=v(0,0,1).applyQuaternion(world['Foot'+s]).lerp(ahead,.5)
      const w=Math.min(1,Math.max(0,(k.length()-.02)/.06)),pole=k.normalize().multiplyScalar(w).addScaledVector(toe.normalize(),1-w)
      pole.addScaledVector(u,-pole.dot(u)).normalize()
      const c=(thigh*thigh+d*d-shin*shin)/(2*thigh*d)
      const bend=u.clone().multiplyScalar(thigh*c).addScaledVector(pole,thigh*Math.sqrt(Math.max(0,1-c*c)))
      world['Thigh'+s]=limb(bend,pole);world['Shin'+s]=limb(u.clone().multiplyScalar(d).sub(bend),pole)
      const down=new Quaternion().setFromAxisAngle(v(0,0,1),s==='L'?-open[s]:open[s]),
        arm=dir(side+'Arm',side+'ForeArm').applyQuaternion(down),fore=dir(side+'ForeArm',side+'Hand').applyQuaternion(down)
      const [upper,lower]=armFrames(arm,fore,world.Chest,
        v(0,0,1).applyQuaternion(p[side+'Arm'].q.clone().multiply(cal.roll[s]).premultiply(inv)).applyQuaternion(down))
        world['UpperArm'+s]=upper;world['Forearm'+s]=lower
      const hand=s==='L'?1:-1,ribs=world.Chest.clone().invert(),aim=arm.normalize().applyQuaternion(ribs)
      world['Clavicle'+s]=(cal.clavicle[s]?collar(ribs.multiply(p[side+'Shoulder'].q.clone().multiply(cal.clavicle[s]).premultiply(inv)),
        hand,cal.generated):shrug(aim,hand,push[i])).premultiply(world.Chest)
      late[s].push(yawQ(yaw[i]).multiply(lower));const was=late[s][Math.max(0,i-2)].clone().premultiply(inv)
      world['Hand'+s]=dead[side]?lower.clone().multiply(wrist(level(lower,was.multiply(handRest[s])),s))
        :lower.clone().multiply(wrist(level(lower,handOf(p,side).clone().multiply(cal.hand[s]).premultiply(inv)),s))
    }
    const row=[]
    for(const [bone,parent] of bones){
      const q=world[bone].clone();if(parent)q.premultiply(world[parent].clone().invert())
      if(q.w<0)q.set(-q.x,-q.y,-q.z,-q.w)
      row.push(q.x,q.y,q.z,q.w)
    }
    const c=Math.cos(yaw[i]),s=Math.sin(yaw[i]),dx=(rx[i+1]-rx[i])*scale*stretch*hz,dz=(rz[i+1]-rz[i])*scale*stretch*hz
    row.push(hip.x,hip.y,hip.z,dx*c-dz*s,dx*s+dz*c,(yaw[i+1]-yaw[i])*hz,touch.Left[i],touch.Right[i])
    if(row.length!==width||!row.every(Number.isFinite))throw Error('Bad frame '+name+' '+i)
    rows.push(row)
  }
  // The single takes of ACCAD and CMU 127 and 69 hold marker shake among the landings: only the long, even stretches go whole.
  const bell=loop==='part'?0:sigma;let clean=filter(filter(rows,bell,false),bell?bell*2:2,false,small)
  let period=0
  if(!gestures&&!waits){
    const back=clean.flatMap(r=>['L','R'].map(s=>{
      const g=v(0,1,0).applyQuaternion(new Quaternion().fromArray(r,ids.indexOf('Thigh'+s)*4));return Math.atan2(g.z,-g.y)
    })).sort((a,b)=>a-b)[Math.floor(clean.length/50)]
    if(!tip&&back<-19*rad)return add(name,poses,cal,loop,sigma,stretch,Math.min((cal.generated||stretch>1?9:6)*rad,-19*rad-back))
  }
  if(loop==='part')return clean
  if(loop){const c=cycle(clean,name,loop);if(!c)return;clean=c.rows;period=c.period}
  store(name,clean,period)
}
function store(name,clean,period){
  ranges.push([name,out.length,out.length+clean.length,period]);out.push(...clean)
  // A weapon has a side: rifle to the right shoulder, pistol in the right hand.
  if(gestures||/^Kimodo (weapon|shot)_/.test(name))return
  ranges.push([name+' mirrored',out.length,out.length+clean.length,period]);out.push(...clean.map(mirror))
}
// Reflect on the actor's own plane: left and right swap, x changes sign.
const ids=bones.map(b=>b[0]),twin=ids.map(b=>ids.indexOf(/[LR]$/.test(b)?b.slice(0,-1)+(b.endsWith('L')?'R':'L'):b))
const mirror=r=>{
  const k=[],b=body;for(const j of twin)k.push(r[4*j],-r[4*j+1],-r[4*j+2],r[4*j+3])
  return [...k,-r[b],r[b+1],r[b+2],-r[b+3],r[b+4],-r[b+5],r[b+7],r[b+6]]
}
const unit=r=>{for(let k=0;k<bones.length*4;k+=4){const l=Math.hypot(r[k],r[k+1],r[k+2],r[k+3]);for(let j=0;j<4;j++)r[k+j]/=l}return r}
const aligned=(r,to)=>{
  const c=[...r]
  for(let k=0;k<bones.length*4;k+=4)if(c[k]*to[k]+c[k+1]*to[k+1]+c[k+2]*to[k+2]+c[k+3]*to[k+3]<0)for(let j=0;j<4;j++)c[k+j]*=-1;return c
}
// Marker noise sits above what a limb can do. Contacts are left alone.
// `only`: the columns to smooth, the hands, with the weakest markers.
const small=bones.flatMap(([n],i)=>/^Hand/.test(n)?[0,1,2,3].map(k=>i*4+k):[]),
  known=Array.from({length:width},(_,x)=>x).filter(x=>!small.includes(x))
// `sigma` 0: every movement up to 9 Hz whole, shake from 15 Hz on gone. A bell keeps
// a fifth of the shake or takes a tenth of a landing, whichever width it has.
function filter(rows,sigma,round,only){
  const r=sigma?Math.ceil(sigma*3):10,n=rows.length,
    bell=j=>{if(sigma)return Math.exp(-.5*(j/sigma)**2);const x=Math.PI*j/2.5;return (j?Math.sin(x)/x:1)*Math.cos(Math.PI*j/22)**2}
  return rows.map((row,i)=>{
    const s=new Array(width).fill(0);let t=0
    for(let j=-r;j<=r;j++){
      const k=round?(i+j+n*8)%n:i+j;if(k<0||k>=n)continue;const w=bell(j),c=aligned(rows[k],row);t+=w;for(let x=0;x<width;x++)s[x]+=w*c[x]
    }
    for(let x=0;x<width;x++)s[x]/=t
    if(only)for(const x of known)s[x]=row[x]
    s[width-2]=row[width-2];s[width-1]=row[width-1];return unit(s)
  })
}
// The most repeatable stride of a steady take, closed on itself and repeated,
// so cruising never runs out of capture.
const loops=[]
function cycle(rows,name){
  const begins=c=>{const l=[];for(let i=2;i<rows.length-2;i++)if(rows[i][c]&&!rows[i-1][c])l.push(i);return l}
  const left=begins(width-2),right=begins(width-1)
  let best=null
  // A whole stride, or one step closed with its own reflection. The second
  // works on short running takes and cannot limp.
  const weigh=(from,to,half)=>{
    for(const i of from)for(const j of to){
      const T=j-i;if(T<(half?.24:.5)*hz||T>(half?.7:1.45)*hz)continue
      const g=half?mirror:r=>r,p=g(rows[i]),n=g(rows[i+1])
      for(let d=-3;d<=3;d++){
        const e=j+d;if(e+1>=rows.length)continue
        const a=aligned(rows[e],p),b=aligned(rows[e+1],n);let c=0
        for(const x of known)if(x<body+5)c+=(a[x]-p[x])**2*(x<body?1:.2)+30*((b[x]-a[x])-(n[x]-p[x]))**2
        if(!best||c<best.c)best={c,i,T:e-i,half}
      }
    }
  }
  weigh(left,left,false);weigh(left,right,true);weigh(right,left,true)
  if(!best){console.log('  no loop in',name);return null}
  const {i,T,half}=best,first=half?mirror(rows[i]):rows[i],last=aligned(rows[i+T],first),one=[]
  // Spread the mismatch over the step. Its mirrored share belongs to the start.
  const gap=last.map((x,k)=>x-first[k]),back=half?aligned(mirror(last),rows[i]).map((x,k)=>x-rows[i][k]):gap
  for(let t=0;t<T;t++){
    const r=aligned(rows[i+t],rows[i]),s=t/T
    for(let x=0;x<width-2;x++)r[x]+=back[x]*.5*(1-s)
    const z=aligned(r,last);for(let x=0;x<width-2;x++)z[x]-=gap[x]*.5*s
    one.push(unit(z))
  }
  if(half)one.push(...one.map(mirror))
  for(let k=1;k<one.length;k++)one[k]=aligned(one[k],one[k-1])
  const n=one.length,mean=x=>one.reduce((s,r)=>s+r[x],0)/n,turn=mean(body+5),drift=mean(body+3)
  for(const r of one){r[body+5]-=turn;r[body+3]-=drift}
  const closed=filter(one,1.5,true),speed=mean(body+4);let seam=0
  for(let k=0;k<n;k++){const p=closed[k],q=aligned(closed[(k+1)%n],p);for(let x=0;x<body;x++)seam=Math.max(seam,Math.abs(q[x]-p[x]))}
  loops.push([name,+speed.toFixed(2),+(n/hz).toFixed(2),half?'half':'whole',+best.c.toFixed(3),+seam.toFixed(3)])
  // One period plus the second of future that the search looks at.
  const all=[];while(all.length<n+1.2*hz)all.push(closed[all.length%n]);return {rows:all,period:n}
}
// A long stretch of one gait: the steps of several takes of one person, landing
// to landing, in the order in which each best follows the last, and closed once
// at the very end. No step is averaged, mirrored or repeated, so the differences
// between them are the ones the person made.
// `side`: steps to the left, not ahead.
function chain(name,takes,side){
  const along=side?body+3:body+4,off=side?body+4:body+3
  const pieces=[],
    lands=takes.map(rows=>{
      const land=[]
      for(let i=4;i<rows.length-4;i++)for(const s of [0,1])if(rows[i][width-2+s]&&!rows[i-1][width-2+s]&&land.at(-1)?.s!==s)
        land.push({i,s});return land
    })
  const pace=(rows,a,b)=>{let s=0;for(let i=a;i<b;i++)s+=rows[i][along];return s/(b-a)}
  const usual=median(takes.flatMap((rows,t)=>lands[t].slice(1).map((l,k)=>pace(rows,lands[t][k].i,l.i))));let run=0
  for(const [t,rows] of takes.entries()){
    const land=lands[t],good=(a,b)=>b.i-a.i>.2*hz&&b.i-a.i<(side?1:.75)*hz&&Math.abs(pace(rows,a.i,b.i)/usual-1)<(side?.4:.17)
    for(let k=0;k<land.length-1;run++){
      let e=k;while(e+1<land.length&&good(land[e],land[e+1]))e++
      // Whole, or without its first or last step, so that a left landing meets a left one.
      for(const [a,b] of [[k,e],[k+1,e],[k,e-1],[k+1,e-1]])if(b>a){
        const cut=rows.slice(land[a].i,land[b].i+2).map(r=>[...r]),n=cut.length-1,mean=x=>cut.slice(0,n).reduce((s,r)=>s+r[x],0)/n
        // Straight ahead, seen over whole strides: a single step does swing aside.
        if(b-a>1){const turn=mean(body+5),drift=mean(off);for(const r of cut){r[body+5]-=turn;r[off]-=drift}}
        pieces.push({run,cut,n,from:land[a].s,to:land[b].s,steps:b-a,speed:mean(along)})
      }
      k=Math.max(e,k+1)
    }
  }
  // How far the end of one is from the start of the next, in pose and in speed.
  const apart=(a,b)=>{
    const p=b.cut[0],n=aligned(b.cut[1],p),x=aligned(a.cut[a.n-1],p),y=aligned(a.cut[a.n],p);let c=0
    for(const k of known)if(k<body+5)c+=(y[k]-p[k])**2*(k<body?1:.2)+30*((y[k]-x[k])-(n[k]-p[k]))**2;return c
  }
  const far=pieces.map(a=>pieces.map(b=>a.to===b.from?apart(a,b):Infinity));let best=null
  for(let s=0;s<pieces.length;s++){
    const order=[s];let left=[...pieces.keys()].filter(k=>pieces[k].run!==pieces[s].run),sum=0,steps=pieces[s].steps
    for(;;){
      const a=order.at(-1),shut=far[a][s]
      if(shut<Infinity&&(!best||steps>best.steps||steps===best.steps&&sum+shut<best.sum))best={sum:sum+shut,steps,order:[...order]}
      const b=left.reduce((x,y)=>x<0||far[a][y]<far[a][x]?y:x,-1);if(b<0||far[a][b]===Infinity)break
      sum+=far[a][b];steps+=pieces[b].steps;order.push(b);left=left.filter(k=>pieces[k].run!==pieces[b].run)
    }
  }
  if(!best){console.log('  no stretch in',name);return}
  const line=best.order.map(k=>pieces[k]),one=[]
  for(const [k,{cut,n}] of line.entries()){
    // Two ends that meet give way half each, spread over the steps they close.
    const before=line.at(k-1),after=line[(k+1)%line.length],first=cut[0],last=cut[n]
    const head=aligned(before.cut[before.n],first).map((x,i)=>x-first[i]),tail=aligned(after.cut[0],last).map((x,i)=>x-last[i])
    for(let t=0;t<n;t++){
      const q=t/n,r=aligned(cut[t],first);for(let x=0;x<width-2;x++)r[x]+=head[x]*.5*(1-q)
      const z=aligned(r,last);for(let x=0;x<width-2;x++)z[x]+=tail[x]*.5*q
      one.push(unit(z))
    }
  }
  for(let k=1;k<one.length;k++)one[k]=aligned(one[k],one[k-1])
  const n=one.length
  // Where two takes meet, the other foot may have left the floor a little sooner in one.
  for(const c of [width-2,width-1]){const on=one.map(r=>r[c]),l=firm([...on,...on,...on]);one.forEach((r,i)=>r[c]=l[n+i])}
  for(const x of [off,body+5]){const m=one.reduce((s,r)=>s+r[x],0)/n;for(const r of one)r[x]-=m}
  const closed=filter(one,.9,true),all=[]
  // Closing moved her feet a little under her: she travels as the planted ones ask.
  const ask=closed.map((r,i)=>{
    const next=closed[(i+1)%n],e=v();let k=0
    for(const [c,s] of [[width-2,'L'],[width-1,'R']])
      if(r[c]&&next[c]){e.add(ballOf(r,s)).sub(ballOf(next,s).applyAxisAngle(Y,r[body+5]/hz));k++}
    return k?[e.x/k*hz-r[body+3],e.z/k*hz-r[body+4],1]:[0,0,0]
  })
  const even=closed.map((_,i)=>{
    let x=0,z=0,w=0;for(let j=-24;j<=24;j++){const a=ask[(i+j+n)%n],g=a[2]*Math.exp(-.5*(j/5)**2);x+=a[0]*g;z+=a[1]*g;w+=g}
    return w?[x/w,z/w]:[0,0]
  })
  closed.forEach((r,i)=>{r[body+3]+=even[i][0];r[body+4]+=even[i][1]})
  while(all.length<n+1.2*hz)all.push(closed[all.length%n])
  console.log('  stretch',name,(n/hz).toFixed(1)+'s',best.steps/2,'strides, seams',
    best.order.map((a,k)=>far[a][best.order[(k+1)%best.order.length]].toFixed(2)).join(' '),'m/s',line.map(p=>p.speed.toFixed(2)).join(' '))
  store(name,all,n)
}
// The same steps taken `way` degrees to the left of where the chest looks: the legs turn by it, the pelvis by part of it.
function aside(rows,way,share=.6){
  if(!way)return rows
  const all=yawQ(way*rad),some=yawQ(way*rad*share),half=yawQ(way*rad*share/2),at=(r,n)=>new Quaternion().fromArray(r,ids.indexOf(n)*4)
  return rows.map(row=>{
    const r=[...row],put=(n,q)=>q.toArray(r,ids.indexOf(n)*4),hips=at(row,'Hips'),spine=hips.clone().multiply(at(row,'Spine')),
      chest=spine.clone().multiply(at(row,'Chest'))
    const now=some.clone().multiply(hips),back=now.clone().invert(),mid=half.clone().multiply(spine)
    put('Hips',now);put('Spine',back.clone().multiply(mid));put('Chest',mid.clone().invert().multiply(chest))
    for(const s of ['L','R'])put('Thigh'+s,back.clone().multiply(all).multiply(hips).multiply(at(row,'Thigh'+s)))
    const p=v(r[body],0,r[body+2]).applyQuaternion(all),g=v(r[body+3],0,r[body+4]).applyQuaternion(all);r[body]=p.x;r[body+2]=p.z
    r[body+3]=g.x;r[body+4]=g.z
    return r
  })
}
const list=(s,...n)=>n.flat().map(i=>String(s).padStart(2,'0')+'_'+String(i).padStart(2,'0')),
  to=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i)
// Performer 127 runs crouched, good for bursts and stops but not for cruising.
// Cruising: long stretches of people who swing their arms. The other takes only
// help to measure a performer. Nobody here sprints for long, so for that the
// joggers take longer steps.
const gaits={
  '07 long_walk_0':list(7,[1,2,6,7,8,9]),'39 long_walk_0':list(39,[1,3,5,7,9,12]),'39 long_walk_1':list(39,[2,4,6,8,10,13,14]),
  '08 long_walk_fast_0':list(8,[1,2,3,6,8,9,10]),
  '35 long_jog_0':list(35,to(17,26)),'09 long_jog_0':list(9,to(1,11)),
  '09 long_run_0':list(9,to(1,11)),'35 long_run_0':list(35,to(17,26)),'16 long_run_0':list(16,[45,46,48,49,55,56]),
}
const longer={'09 long_run_0':1.17,'35 long_run_0':1.15},gait=new Set(Object.values(gaits).flat())
// Seconds of a take in which both feet stay where they are and the weight goes
// from one leg to the other, arms hanging.
const waits={'77_02':[.1,7.7],'82_08':[.1,8.7],'82_09':[.1,5.7],'113_21':[1.4,11.2]}
// Long takes kept whole, seconds from and to: nothing cut, closed or repeated.
// What reads as a person is what one does differently from stride to stride.
const whole={'38_03':[.3,5.9]}
const plain=new Set([...list(82,[11,12,13]),'113_25',...list(16,[15,16,21,22,31,47,58]),...list(35,[1,2,5,10,15])])
// One man who sneaks, looks about and ducks, and one who walks crouched, back too. [name, take, from, to] in seconds.
const crouched=JSON.parse(readFileSync(new URL('crouch-takes.json',here)))
for(const subject of low&&!lying?[...new Set(crouched.map(c=>c[1].split('_')[0]))]:[]){
  const files=readdirSync(dir+'/cmu').filter(f=>f.startsWith(subject+'_')).sort(),takes=files.map(f=>read(dir+'/cmu/'+f,true))
  const cal=calibrate(takes.map(t=>t.poses),[takes[0].rest])
  report(['CMU',subject,files.length],cal)
  for(const [name,take,from,to,way=0,longer=1] of crouched)if(take.startsWith(subject+'_')){
    const id=`CMU ${take} crouch_${name}`,{poses}=takes[files.indexOf(take+'.bvh')]
    store(id,aside(add(id,poses.slice(Math.round(from*hz),Math.round(to*hz)),cal,'part',1.2,longer),way),0)
  }
}
// Getting up from the floor. No heading, no speed of a floor frame and no gait to measure here: the
// whole take stays in one frame, that of where she stands at the end. [name, take, from, to] in seconds.
const risen=[['down_0','140_01',1,4.7],['down_1','140_02',1.4,5.1],['up_0','140_08',.9,5.2],['up_1','140_09',.6,4.7],
  ['side_0','140_03',.8,6.1],['side_1','140_04',1.3,7.2]]
const {bodies:segments,joints:hinges}=createSegments(n=>rig.bones[n].quaternion.clone())
function rise(name,poses,cal){
  performer=name.match(/^CMU \d+/)[0]
  const scale=(thigh+shin)/cal.leg,end=poses.at(-1),facing=median(headings(poses).slice(-20)),inv=yawQ(-facing),touch=soles(poses)
  const middle=bind.ThighL.clone().add(bind.ThighR).multiplyScalar(.5).sub(bind.Hips),from=end.LeftFoot.p.clone().add(end.RightFoot.p).multiplyScalar(.5).setY(0)
  const late={L:[],R:[]}
  let rows=poses.map((p,i)=>{
    const at=id=>p[id].p.clone().sub(from).applyQuaternion(inv).multiplyScalar(scale),dir=(a,b)=>at(b).sub(at(a))
    const {hips,chest,head,waist,nape}=column(p,inv,cal),world={Hips:hips,Chest:chest,Head:head,Spine:evenly(hips,chest,waist),Neck:evenly(chest,head,nape)}
    const seat=at('LeftUpLeg').add(at('RightUpLeg')).multiplyScalar(.5).sub(middle.clone().applyQuaternion(hips))
    for(const [side,s,k] of sides){
      const t=dir(side+'UpLeg',side+'Leg'),l=dir(side+'Leg',side+'Foot'),foot=world['Foot'+s]=p[side+'Foot'].q.clone().multiply(cal.foot[side]).premultiply(inv)
      // The axis the knee folds about; a leg that is straight or folded shut has only its foot to tell.
      const axis=t.clone().cross(l).divideScalar(t.length()*l.length()),sure=Math.min(1,Math.max(0,(axis.length()-.12)/.3))
      axis.normalize().multiplyScalar(sure).addScaledVector(v(1,0,0).applyQuaternion(foot),1-sure)
      world['Thigh'+s]=limb(t,t.clone().cross(axis));world['Shin'+s]=limb(l,l.clone().cross(axis))
      const arm=dir(side+'Arm',side+'ForeArm'),[upper,lower]=armFrames(arm,dir(side+'ForeArm',side+'Hand'),chest,
        v(0,0,1).applyQuaternion(p[side+'Arm'].q.clone().multiply(cal.roll[s]).premultiply(inv)))
      world['UpperArm'+s]=upper;world['Forearm'+s]=lower
      world['Clavicle'+s]=shrug(arm.normalize().applyQuaternion(chest.clone().invert()),k,0).premultiply(chest)
      world['Hand'+s]=lower.clone().multiply(wrist(level(lower,handOf(p,side).clone().multiply(cal.hand[s]).premultiply(inv)),s))
    }
    const row=bones.flatMap(([bone,parent])=>{
      const q=world[bone].clone();if(parent)q.premultiply(world[parent].clone().invert());return q.toArray()
    })
    return [...row,...seat.toArray(),0,0,0,touch.Left[i],touch.Right[i]]
  })
  store(name,filter(limited(grounded(limited(filter(rows,2)),poses,scale)),1.5),0)
}
// Every joint of a row within the range it has when she falls.
function limited(rows){
  const to=new Quaternion(),turned=new Quaternion()
  for(const r of rows)for(const [n,{limit}] of Object.entries(hinges)){
    const k=ids.indexOf(n)*4,neck=ids.indexOf('Neck')*4;turned.fromArray(r,k)
    if(n==='Head')turned.premultiply(new Quaternion().fromArray(r,neck))
    if(limit(turned,to))(n==='Head'?to.premultiply(new Quaternion().fromArray(r,neck).invert()):to).toArray(r,k)
  }
  return rows
}
// The neck is added to the skeleton later, see addNeck in character.js.
const joint={...Object.fromEntries(Object.entries(rig.bones).map(([n,b])=>[n,b.position])),Neck:v(0,.171,-.001),Head:v(0,.075,0)}
// Every bone of a row in its floor frame.
function bodyOf(r){
  const q={},p={}
  for(const [k,[n,parent]] of bones.entries()){
    q[n]=new Quaternion().fromArray(r,k*4);p[n]=parent?(joint[n]??v()).clone():v(r[body],r[body+1],r[body+2])
    if(parent){p[n].applyQuaternion(q[parent]).add(p[parent]);q[n].premultiply(q[parent])}
  }
  return {q,p}
}
const squat=.39 // m from hip to ankle: 123 degrees at the knee
const own=v(),limbs=['L','R'].flatMap(s=>[['Thigh','Shin','Foot'],['UpperArm','Forearm','Hand']].map(l=>l.map(n=>n+s)))
// How high the flesh of some segments is over the floor. Toes bend, so their tip does not count.
const height=({q,p},list)=>Math.min(...list.flatMap(n=>segments[n].balls.filter(b=>!b.tip).map(({at,r})=>own.copy(at).add(segments[n].mid).applyQuaternion(q[n]).add(p[n]).y-r)))
// Somebody else's flesh was on the floor. The trunk comes down to it or up from it as a whole,
// and hands and feet follow with their own joints. What carried weight stays where it was.
function grounded(rows,poses,scale){
  const trunk=Object.keys(segments).filter(n=>!/Hand|Foot|Forearm/.test(n)),ends=limbs.map(l=>l[2])
  const shift=smooth(rows.map(r=>{
    const c=bodyOf(r),low=height(c,trunk),t=Math.min(1,Math.max(0,(.13-low)/.08));return -(low*t+(1-t)*Math.min(low,height(c,ends)))
  }),4)
  rows.forEach((r,i)=>r[body+1]+=shift[i])
  // Markers fold the legs of a deep squat further than legs fold: there the pelvis stays higher.
  const room=smooth(rows.map(r=>{
    const {q,p}=bodyOf(r);if(height({q,p},trunk)<.04)return 0
    return Math.max(0,...['L','R'].map(s=>{
      const a=p['Foot'+s],b=p['Thigh'+s],flat=Math.hypot(a.x-b.x,a.z-b.z);return a.y<.2?Math.sqrt(Math.max(0,squat*squat-flat*flat))-(b.y-a.y):0
    }))
  }),6)
  // Hands and feet stay where they were.
  const at=rows.map(bodyOf);rows.forEach((r,i)=>r[body+1]+=room[i])
  for(const [upper,lower,end] of limbs){
    const joints=poses.map(p=>p[(end.endsWith('L')?'Left':'Right')+(end.startsWith('Foot')?'ToeBase':'Hand')].p)
    // Low and slow in the capture: it carries weight.
    const on=firm(joints.map((p,i)=>{const j=Math.min(i+1,joints.length-1);return p.y*scale<.085&&joints[j].distanceTo(joints[Math.max(0,j-1)])*hz<.25?1:0}))
    const spot=c=>own.set(...(end.startsWith('Foot')?[0,-.09,.1]:[0,.08,0])).applyQuaternion(c.q[end]).add(c.p[end]).clone(),move=rows.map(()=>null)
    for(let i=0;i<on.length;i++)if(on[i]){
      // One that creeps has moved on after a few centimetres.
      const first=spot(at[i]);let e=i;while(on[e+1]&&spot(at[e+1]).setY(0).distanceTo(first.setY(0))<.06)e++
      const mid=v();for(let j=i;j<=e;j++)mid.add(spot(at[j]));mid.divideScalar(e-i+1)
      for(let j=i;j<=e;j++)move[j]=mid.clone().sub(spot(at[j])).setY(-height(at[j],[end]))
      i=e
    }
    // In between only what would be under the floor comes up.
    for(let i=0,last=null;i<move.length;i++)if(move[i])last=i;else{
      let e=i;while(e<move.length&&!move[e])e++
      const a=move[last]??v(),b=move[e]??v()
      for(let j=i;j<e;j++){
        const t=Math.min(1,(j-i+1)/12),u=Math.min(1,(e-j)/12),g=x=>x*x*(3-2*x)
        move[j]=a.clone().multiplyScalar(last===null?0:1-g(t)).add(b.clone().multiplyScalar(e===move.length?0:1-g(u)))
        move[j].y=Math.max(move[j].y,-height(at[j],[end]))
      }
      i=e-1
    }
    const [x,y,z]=['x','y','z'].map(k=>smooth(move.map(m=>m[k]),2)),l1=joint[lower].length(),l2=joint[end].length()
    rows.forEach((r,i)=>{
      const {q,p}=at[i],line=p[end].clone().add(v(x[i],y[i]-room[i],z[i])).sub(p[upper]),d=Math.min(line.length(),(l1+l2)*.999);line.normalize()
      const front=v(0,0,end.startsWith('Foot')?1:-1),pole=p[lower].clone().sub(p[upper]);pole.addScaledVector(line,-pole.dot(line))
      const bent=Math.min(1,pole.length()/.05);pole.normalize().multiplyScalar(bent).addScaledVector(front.clone().applyQuaternion(q[upper]),1-bent)
      pole.addScaledVector(line,-pole.dot(line)).normalize()
      const c=(l1*l1+d*d-l2*l2)/(2*l1*d),elbow=line.clone().multiplyScalar(l1*c).addScaledVector(pole,l1*Math.sqrt(Math.max(0,1-c*c))),rest=line.clone().multiplyScalar(d).sub(elbow)
      // Turned by the least that brings them there, so the roll of each stays its own.
      const turn=(n,to)=>new Quaternion().setFromUnitVectors(Y.clone().applyQuaternion(q[n]),to.normalize()).multiply(q[n]),u=turn(upper,elbow),f=turn(lower,rest)
      const put=(n,w,parent)=>parent.clone().invert().multiply(w).toArray(r,ids.indexOf(n)*4)
      put(upper,u,q[bones.find(b=>b[0]===upper)[1]]);put(lower,f,u);put(end,q[end],f)
    })
  }
  return rows
}
if(lying){
  const files=[...new Set(risen.map(r=>r[1]))],takes=files.map(f=>read(dir+'/cmu/'+f+'.bvh',true)),cal=calibrate(takes.map(t=>t.poses),[takes[0].rest])
  report(['CMU',140,files.length],cal)
  for(const [name,take,from,to] of risen)
    rise(`CMU ${take} getup_${name}`,takes[files.indexOf(take)].poses.slice(Math.round(from*hz),Math.round(to*hz)),cal)
}
const cmu=gestures||low?[]:[...Object.keys(waits),...Object.keys(whole),...gait,...plain,...list(127,[3,4,9],to(11,18),[20]),
  ...list(69,[16,18],to(20,33),[34])]
for(const subject of [...new Set(cmu.map(f=>f.slice(0,f.indexOf('_'))))]){
  const files=cmu.filter(f=>f.startsWith(subject+'_')),takes=files.map(f=>read(dir+'/cmu/'+f+'.bvh',true))
  const cal=calibrate(takes.map(t=>t.poses),[takes[0].rest])
  report(['CMU',subject,files.length],cal)
  files.forEach((f,i)=>{
    const {poses}=takes[i],cut=waits[f]??whole[f],id='CMU '+f
    if(waits[f]){const p=poses.slice(...cut.map(t=>t*hz));add(id+' idle_weight_0',p,waiting(p,cal),false,1.5)}
    else if(whole[f])store(id+' whole_0',add(id+' whole_0',poses.slice(...cut.map(t=>Math.round(t*hz))),cal,'part',1.2))
    else if(!plain.has(f)&&!gait.has(f))add(id,poses,cal,false,1.2)
  })
  for(const [name,list] of Object.entries(gaits))if(name.startsWith(subject+' '))
    chain('CMU '+name,list.map(f=>add('CMU '+name,takes[files.indexOf(f)].poses,cal,'part',1.2,longer[name])))
}
// After a look to each side the actors go on to the sky and the floor.
const looks={Male1:5.6,Female1:7.6}
for(const actor of gestures||low?[]:['Male1','Male2','Female1']){
  const files=readdirSync(dir+'/'+actor).filter(f=>
    /_A0?1_Stand|_A0?4_Look|_B0?([1-2]|[4-9]|1[0-6])_|_C0?([12]|[4-9]|1[0-7])_/i.test(f)&&!/Box|Hop|Skip|Leap/.test(f)).sort()
  const sets=files.map(f=>read(dir+'/'+actor+'/'+f).poses),cal=calibrate(sets,sets[files.findIndex(f=>/_A0?1_Stand/i.test(f))])
  report([actor,files.length],cal)
  // The woman only lends her waiting. The rest of her takes measures her.
  files.forEach((f,i)=>{
    const n=f.slice(0,-4).replace(/_A0?4_Look.*/,' idle_look_0'),look=/idle/.test(n)
    if(look?looks[actor]:actor!=='Female1')add(n,look?sets[i].slice(0,looks[actor]*hz):sets[i],cal,/_B[56]_WalkBackwards$/.test(n),2)
  })
}
// Side steps of 100STYLE, walked and run, all of them turned to go left: the leading foot opens, the other closes.
if(existsSync(dir+'/100style')&&!gestures&&!low){
  const get=(name,from,to)=>read(`${dir}/100style/${name}.bvh`).poses.slice(from,to),still=get('Neutral_ID',655,1555)
  const sets=[['walk','Neutral_SW',354,5730],['run','Neutral_SR',340,3066]].map(([n,...cut])=>[n,get(...cut)])
  const cal=calibrate([still,...sets.map(s=>s[1])],still);report(['100STYLE',sets.length+1],cal)
  for(const [name,poses] of sets){
    const rows=add('100STYLE strafe_long',poses,cal,'part',1),x=smooth(rows.map(r=>r[body+3]),30),z=smooth(rows.map(r=>r[body+4]),30)
    const top=median(x.map(Math.abs)),list=[];let a=0
    for(let j=0;j<=rows.length;j++)if(j===rows.length||Math.abs(x[j])<.6*top||Math.abs(z[j])>.4*Math.abs(x[j])||x[j]*x[a]<0){
      if(j-a>=1.6*hz)list.push(x[a]>0?rows.slice(a,j):rows.slice(a,j).map(mirror))
      a=j+1
    }
    chain('100STYLE strafe_long_'+name,list,true)
  }
}
// Generated with Kimodo: one consistent performer, fast running included.
if(existsSync(dir+'/kimodo/kimodo.json')&&!low){
  const {rest,takes}=JSON.parse(readFileSync(dir+'/kimodo/kimodo.json'))
  const pose=p=>Object.fromEntries(Object.entries(p).map(([id,a])=>[id,{p:v(a[0],a[1],a[2]),q:new Quaternion(a[3],a[4],a[5],a[6])}]))
  const names=Object.keys(takes),sets=names.map(n=>resample(takes[n].map(pose),30)),cal=calibrate(sets,[pose(rest)])
  report(['Kimodo',names.length],cal)
  const long={}
  names.forEach((n,i)=>{
    const rows=add(gestures?n:'Kimodo '+n,sets[i],cal,/^long_/.test(n)?'part':/_(loop|cycle)$/.test(n),1)
    if(/^long_/.test(n))(long[n.replace(/\d+$/,'0')]??=[]).push(rows)
  })
  for(const [n,l] of Object.entries(long))chain('Kimodo '+n,l)
}
const source=[
  'CMU Graphics Lab Motion Capture Database, mocap.cs.cmu.edu, funded by NSF EIA-0196217',
  'Open Motion Project, ACCAD, The Ohio State University, CC BY 3.0',
  'Motions generated with NVIDIA Kimodo, OzzyGT/diffusers-examples, Apache 2.0',
]
writeFileSync(new URL(bank+'.bin',data),Buffer.from(Float32Array.from(out.flat()).buffer))
writeFileSync(new URL(bank+'.json',data),JSON.stringify({source,ranges,count:out.length,loops}))

// What to look at after a run.
console.log('pelvis raised, mm:',lifts.map(l=>l[0].replace(/^(CMU \d+).*|^(Male\d).*/,'$1$2')+' '+l[1].toFixed(0)).join(' '))
console.log('loops (m/s, s, cost):',loops.sort((a,b)=>a[1]-b[1]).map(l=>l.join(' ')).join(' | '))
for(const [k,l] of Object.entries(wrists)){
  const spread=c=>{const a=l.map(x=>x[c]).sort((x,y)=>x-y);return [.02,.5,.98].map(q=>a[Math.floor(q*(a.length-1))].toFixed(0)).join('..')}
  console.log(k.padEnd(8),['roll','bend','side'].map((n,c)=>n+' '+spread(c)).join('  '))
}
if(gestures||low)process.exit()
const sp=out.map(r=>Math.hypot(r[width-5],r[width-4]));const h=new Array(11).fill(0);sp.forEach(s=>h[Math.min(10,Math.floor(s*2))]++)
console.log('frames',out.length,'per 0.5 m/s',h.join(' '),'max',sp.reduce((a,b)=>Math.max(a,b)).toFixed(2))
// Trunk and stance check per source, upright must agree between performers.
for(const key of ['CMU 07','CMU 09','CMU 39','CMU 16','CMU 35','CMU 127','CMU 69','Male1','Male2','Kimodo']){
  const l=[],k=[],hh=[]
  for(const [n,a,b] of ranges)if(n.startsWith(key))for(let i=a;i<b;i+=5){
    const q=new Quaternion().fromArray(out[i],0),c=q.clone();l.push(pitch(q)/rad)
    c.multiply(new Quaternion().fromArray(out[i],4)).multiply(new Quaternion().fromArray(out[i],8));k.push(pitch(c)/rad)
    hh.push(out[i][body+1])
  }console.log(key.padEnd(8),'hips',median(l).toFixed(1),'chest',median(k).toFixed(1),'height',median(hh).toFixed(3))
}
