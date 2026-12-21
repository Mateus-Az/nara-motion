// What every joint reaches, on every route of the platform, in clinical terms.
//   node tools/range-of-motion.mjs [route regex]
import {existsSync,readFileSync} from 'node:fs'
import {Matrix4,Quaternion,Vector3} from 'three'
import {createBuilt,joined} from '../src/body/character.js'
import {createArms} from '../src/weapons/handling.js'
import {shoulderReach,shoulderRoll} from '../src/motion/limits.js'

// Degrees, [least, most]. Clinical ranges; the elbow keeps its natural carrying
// angle, and the ankle is the one of a loaded foot, which folds more than a free one.
export const clinical={
  'shoulder raise':[0,180],'shoulder back':[-180,50],'shoulder cross':[-120,50],'shoulder roll':[-90,70],
  'elbow bend':[0,145],'elbow side':[-12,12],'forearm roll':[-80,80],'wrist bend':[-70,70],'wrist side':[-25,25],
  'hip bend':[-20,120],'hip spread':[-30,45],'hip roll':[-45,45],
  'knee bend':[0,140],'knee side':[-8,8],'knee roll':[-12,12],
  'ankle bend':[-50,30],'ankle side':[-30,30],'ankle roll':[-30,30],
  'waist bend':[-25,60],'waist side':[-25,25],'waist roll':[-15,15],
  'chest bend':[-25,40],'chest side':[-25,25],'chest roll':[-35,35],
  'head turn':[-70,70],'head nod':[-50,50],'head side':[-40,40],
}
const D=180/Math.PI,Y=new Vector3(0,1,0),X=new Vector3(1,0,0)
const at=o=>o.getWorldPosition(new Vector3()),world=o=>o.getWorldQuaternion(new Quaternion()),
  asin=x=>Math.asin(Math.max(-1,Math.min(1,x)))*D
const frame=(dir,front)=>{
  const y=dir.clone().normalize(),x=y.clone().cross(front).normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,x.clone().cross(y)))
}
const wrap=a=>a-360*Math.round(a/360)
// Roll about the bone, then what is left as a rotation vector.
const roll=q=>wrap(2*Math.atan2(q.y,q.w)*D)
const split=q=>{
  const r=roll(q),s=q.clone().multiply(new Quaternion().setFromAxisAngle(Y,-r/D));if(s.w<0)s.set(-s.x,-s.y,-s.z,-s.w)
  const l=Math.hypot(s.x,s.y,s.z),k=l<1e-9?2:2*Math.atan2(l,s.w)/l;return {roll:r,x:s.x*k*D,z:s.z*k*D}
}
export function createReader(bones){
  const rel=(a,b)=>world(bones[a]).invert().multiply(world(bones[b])),bind={},turn={L:shoulderRoll(1),R:shoulderRoll(-1)}
  bones.Hips.updateWorldMatrix(true,true)
  const pairs=[['Hips','Spine'],['Spine','Chest'],['Chest','Head'],
    ...['L','R'].flatMap(s=>[['Forearm'+s,'Hand'+s],['Hips','Thigh'+s],['Shin'+s,'Foot'+s]])]
  for(const [a,b] of pairs)bind[b]=rel(a,b).invert()
  const moved=(a,b)=>bind[b].clone().multiply(rel(a,b))
  return ()=>{
    const out={'':{},L:{},R:{}},chest=world(bones.Chest).invert()
    for(const [bone,name] of [['Spine','waist'],['Chest','chest']]){
      const r=split(moved(bone==='Spine'?'Hips':'Spine',bone))
      Object.assign(out[''],{[name+' bend']:r.x,[name+' side']:r.z,[name+' roll']:r.roll})
    }
    const neck=moved('Chest','Head'),face=new Vector3(0,0,1).applyQuaternion(neck)
    Object.assign(out[''],{'head turn':Math.atan2(face.x,face.z)*D,'head nod':asin(face.y),
      'head side':asin(X.clone().applyQuaternion(neck).y)})
    for(const s of ['L','R']){
      const k=s==='L'?1:-1,U=bones['UpperArm'+s],F=bones['Forearm'+s],H=bones['Hand'+s],a=at(U),e=at(F),w=at(H)
      const u=e.clone().sub(a).normalize(),f=w.clone().sub(e).normalize(),uq=world(U),hinge=X.clone().applyQuaternion(uq),
        front=new Vector3(0,0,1).applyQuaternion(uq)
      const d=u.clone().applyQuaternion(chest)
      // Which way the forearm really folds; a straight arm has only its bone to tell.
      const fold=f.clone().addScaledVector(u,-f.dot(u)),bent=Math.min(1,fold.length()/.25)
      fold.normalize().multiplyScalar(bent).addScaledVector(front,1-bent)
      const reach=shoulderReach(d,k,{})
      const elbow=frame(f,hinge.clone().cross(f)),hand=split(world(F).multiply(bind['Hand'+s].clone().invert()).invert().multiply(world(H)))
      const fore=roll(elbow.invert().multiply(world(F)))
      Object.assign(out[s],{
        'shoulder raise':reach.up,'shoulder back':reach.back,'shoulder cross':reach.cross,
          'shoulder roll':turn[s](d,frame(d,fold.applyQuaternion(chest))),
        'elbow bend':Math.atan2(f.dot(front),f.dot(u))*D,'elbow side':asin(f.dot(hinge)),
        'forearm roll':wrap(fore+hand.roll),'wrist bend':hand.z,'wrist side':hand.x,
      })
      const T=bones['Thigh'+s],S=bones['Shin'+s],O=bones['Foot'+s],hip=world(bones.Hips).invert(),t=at(S).sub(at(T)).normalize(),
        l=at(O).sub(at(S)).normalize(),tq=world(T)
      const side=X.clone().applyQuaternion(tq),ahead=new Vector3(0,0,1).applyQuaternion(tq),g=t.clone().applyQuaternion(hip),
        foot=moved('Shin'+s,'Foot'+s)
      // The foot is authored flat, so its own axes are side, up and ahead.
      const toe=new Vector3(0,0,1).applyQuaternion(foot),sole=X.clone().applyQuaternion(foot)
      Object.assign(out[s],{
        'hip bend':Math.atan2(g.z,-g.y)*D,'hip spread':asin(g.x*k),'hip roll':k*split(moved('Hips','Thigh'+s)).roll,
        'knee bend':Math.atan2(-l.dot(ahead),l.dot(t))*D,'knee side':asin(l.dot(side)),
        'knee roll':roll(frame(l,side.clone().cross(l)).invert().multiply(world(S))),
        'ankle bend':asin(toe.y),'ankle side':asin(sole.y),'ankle roll':Math.atan2(toe.x,toe.z)*D,
      })
    }
    return out
  }
}
const load=n=>{
  const b=readFileSync(new URL('../data/'+n+'.bin',import.meta.url))
  return [new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)),
    JSON.parse(readFileSync(new URL('../data/'+n+'.json',import.meta.url))).ranges]
}
export const ready=existsSync(new URL('../data/poses.bin',import.meta.url))&&existsSync(new URL('../data/weapons.bin',import.meta.url))
// The character on the routes of the platform, as the page plays them.
export async function createStage(){
  const {createRoutePlayer}=await import('../src/app/route-player.js'),{all}=await import('../src/app/routes.js')
  const crouched=existsSync(new URL('../data/crouch.bin',import.meta.url))
  const built=createBuilt(...(crouched?joined(load('poses'),load('crouch')):load('poses'))),{actor,rig,matcher}=built
  const read=createReader(rig.bones),arms=matcher.arms=createArms(rig,actor,...load('weapons'))
  // Dodges, jumps and shots of a route go through the same path as on the page.
  const guide=createRoutePlayer()
  guide.listeners.push(n=>matcher.actions.fire(n)||arms.fire(n))
  function play(route,each){
    guide.start(route);matcher.reset()
    for(let i=1;i<route.dur*60;i++){
      guide.step(1/60);const c=guide.command;matcher.low=!!c.low
      arms.walls.length=0;if(route.wallBox)arms.walls.push(route.wallBox)
      matcher.step(1/60,c.x,c.z,c.facing);actor.updateMatrixWorld(true);each(i/60)
    }
  }
  return {...built,arms,read,play,routes:all}
}
// Worst reading on each side of every range: name -> [least, where, when, most, where, when].
export async function sweep(filter=/./,stage){
  const {read,play,routes}=stage??await createStage(),worst={}
  for(const route of routes)if(filter.test(route.id))play(route,t=>{
    for(const [s,set] of Object.entries(read()))for(const [n,v] of Object.entries(set)){
      const w=worst[n+(s&&' '+s)]??=[Infinity,'',0,-Infinity,'',0]
      if(v<w[0])w.splice(0,3,v,route.id,t);if(v>w[3])w.splice(3,3,v,route.id,t)
    }
  })
  return worst
}
export const outside=worst=>Object.entries(worst).filter(([n,w])=>{
  const [a,b]=clinical[n.replace(/ [LR]$/,'')];return !(w[0]>=a-.5&&w[3]<=b+.5)
})
if(process.argv[1]===new URL(import.meta.url).pathname){
  const worst=await sweep(new RegExp(process.argv[2]??'.')),bad=new Set(outside(worst).map(e=>e[0]))
  for(const [n,w] of Object.entries(worst).sort()){
    const ends=[0,3].map(i=>`${w[i].toFixed(0).padStart(5)}° ${(w[i+1]+' '+w[i+2].toFixed(2)+' s').padEnd(20)}`)
    console.log((bad.has(n)?'OUT  ':'     ')+n.padEnd(21),...ends,'range',clinical[n.replace(/ [LR]$/,'')].join(' to '))
  }
}
