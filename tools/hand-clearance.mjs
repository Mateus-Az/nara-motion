// How deep fingers, hands and forearms go into the trunk and thighs, on the skin.
// The upper arm and the armpit touch the ribs by nature and are left out.
//   node tools/hand-clearance.mjs [route regex]
//   node tools/hand-clearance.mjs --verify
import {Triangle,Vector3} from 'three'
import {createBareRig} from '../src/body/character.js'
import {steer} from '../src/app/input.js'
import {createStage} from './range-of-motion.mjs'
import {createPoser,skin} from './skinning.mjs'

export const limit=.004
const {floor,max,min,sqrt}=Math
// The part of the body that owns each bone of the skin.
const groups=Object.entries({
  fingers:/^(Index|Middle|Ring|Little|Thumb)/,hand:/^(Hand|Wrist)/,forearm:/^(Forearm|Elbow)/,upper:/^(UpperArm|ArmRoll|Deltoid|Armpit)/,
  head:/^(Neck|Head)/,torso:/^(Chest|Thorax|Spine|Lumbar|Clavicle)/,pelvis:/^(Hips|Glute|Groin)/,shank:/^(Shin|Knee|Foot|Toe)/,
})
const cell=.025

export function createMeter(rig){
  let mesh;rig.model.traverse(o=>{if(o.name==='Mannequin')mesh=o})
  const {position:P,seam,skinIndex,skinWeight,skinIndexB,skinWeightB}=mesh.geometry.attributes,I=mesh.geometry.index.array,n=P.count
  const group=mesh.skeleton.bones.map(b=>groups.find(([,names])=>names.test(b.name))?.[0])
  // Each vertex is a probe on the arm, a target on the body, or neither.
  const probes=[],target=new Array(n)
  for(let i=0;i<n;i++){
    const w=Object.fromEntries(groups.map(([g])=>[g,0])),side=P.getX(i)<0?'R':'L'
    for(const [j,s] of [[skinIndex,skinWeight],[skinIndexB,skinWeightB]])for(let c=0;c<4;c++){
      const g=group[j.getComponent(i,c)];if(g)w[g]+=s.getComponent(i,c)
    }
    const arm=w.fingers+w.hand+w.forearm
    if(arm>.5)probes.push([i,['fingers','hand','forearm'].reduce((a,b)=>w[b]>w[a]?b:a)+side])
    // The seam is negative on the trunk and positive on the limbs.
    if(seam.getX(i)<0){if(w.head<.5)target[i]=w.pelvis>=w.torso?'pelvis':'torso'}
    else if(P.getY(i)<-.583&&w.shank<.5&&arm+w.upper<.5)target[i]='thigh'+side
  }
  // The surface of trunk and thighs, closed at neck, shoulders and knees by a fan
  // around the middle of each opening.
  const skinTris=[],open=new Map()
  for(let t=0;t<I.length;t+=3){
    const abc=[I[t],I[t+1],I[t+2]];if(!abc.every(v=>target[v]))continue
    skinTris.push(abc)
    for(let e=0;e<3;e++){const a=abc[e],b=abc[(e+1)%3];if(!open.delete(b*n+a))open.set(a*n+b,[a,b])}
  }
  const next=new Map(open.values()),caps=[],middles=[]
  while(next.size){
    const loop=[],[start]=next.keys();for(let v=start;next.has(v);){loop.push(v);const to=next.get(v);next.delete(v);v=to}
    for(const [i,v] of loop.entries())caps.push([loop[(i+1)%loop.length],v,n+middles.length])
    middles.push(loop)
  }
  const tris=[...skinTris,...caps],body=[...new Set(skinTris.flat())],at=new Float64Array((n+middles.length)*3)
  const out={},point=new Vector3(),near=new Vector3(),triangle=new Triangle()

  function measure(){
    rig.model.updateMatrixWorld(true);at.set(skin(mesh,out).pos)
    for(const [l,loop] of middles.entries())for(let c=0;c<3;c++)at[(n+l)*3+c]=loop.reduce((s,v)=>s+at[v*3+c],0)/loop.length
    const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity]
    for(const v of body)for(let c=0;c<3;c++){low[c]=min(low[c],at[v*3+c]);high[c]=max(high[c],at[v*3+c])}
    const close=probes.filter(([v])=>[0,1,2].every(c=>at[v*3+c]>low[c]&&at[v*3+c]<high[c]))
    if(!close.length)return {depth:0,probe:'',target:'',count:0}
    // Triangles by column along z, then the turns of the surface above and below each probe.
    const across=floor((high[0]-low[0])/cell)+1,columns=new Map()
    for(const abc of tris){
      const [x,y]=[0,1].map(c=>{const s=abc.map(v=>floor((at[v*3+c]-low[c])/cell));return [min(...s),max(...s)]})
      for(let j=y[0];j<=y[1];j++)for(let i=x[0];i<=x[1];i++){const k=j*across+i;columns.has(k)?columns.get(k).push(abc):columns.set(k,[abc])}
    }
    const inside=close.filter(([v])=>{
      // A hair off the vertex, so that no ray runs along an edge.
      const x=at[v*3]+1.137e-6,y=at[v*3+1]+2.719e-6,z=at[v*3+2];let above=0,below=0
      for(const abc of columns.get(floor((y-low[1])/cell)*across+floor((x-low[0])/cell))??[]){
        const [a,b,c]=abc.map(v=>v*3),abx=at[b]-at[a],aby=at[b+1]-at[a+1],acx=at[c]-at[a],acy=at[c+1]-at[a+1],area=abx*acy-aby*acx
        const u=((x-at[a])*acy-(y-at[a+1])*acx)/area,w=(abx*(y-at[a+1])-aby*(x-at[a]))/area
        if(!(u>=0&&w>=0&&u+w<=1))continue
        if(at[a+2]+u*(at[b+2]-at[a+2])+w*(at[c+2]-at[a+2])>z)above+=Math.sign(area);else below-=Math.sign(area)
      }
      return above>0&&below>0
    })
    // The nearest vertex is never closer than the skin, so the deepest come first and
    // the rest can be skipped.
    const square=(v,p)=>{const x=at[v*3]-at[p*3],y=at[v*3+1]-at[p*3+1],z=at[v*3+2]-at[p*3+2];return x*x+y*y+z*z}
    const ranked=inside.map(([v,probe])=>{let d=Infinity;for(const b of body)d=min(d,square(b,v));return [sqrt(d),v,probe]}).sort((a,b)=>b[0]-a[0])
    const worst={depth:0,probe:'',target:'',count:inside.length}
    for(const [bound,v,probe] of ranked){
      if(bound<=worst.depth)break
      point.fromArray(at,v*3);let depth=Infinity,where
      // No corner of the nearest triangle is further than that vertex and an edge.
      for(const abc of skinTris)if(square(abc[0],v)<(bound+.03)**2){
        triangle.set(...[triangle.a,triangle.b,triangle.c].map((p,i)=>p.fromArray(at,abc[i]*3)))
        const d=triangle.closestPointToPoint(point,near).distanceTo(point);if(d<depth){depth=d;where=target[abc[0]]}
      }
      if(depth>worst.depth)Object.assign(worst,{depth,probe,target:where})
    }
    return worst
  }
  return {mesh,measure}
}

// The keys of a player: [until, keys held] pairs, in seconds.
const keyed=(id,...list)=>({id,dur:list.at(-1)[0]+1,command:t=>steer(new Set(list.find(([end])=>t<end)?.[1]),Math.PI)})
const run='ShiftLeft'
const keyRoutes=[
  keyed('keys-reverse',[2.2,['KeyW',run]],[4.4,['KeyS',run]],[6.2,['KeyW',run]]),
  keyed('keys-turns',[1.6,['KeyW',run]],[2.4,['KeyD',run]],[3.2,['KeyW','KeyA',run]],[4,['KeyS','KeyD',run]],[4.8,['KeyA',run]],
    [5.6,['KeyW','KeyD',run]],[6.8,['KeyW',run]]),
]
// Calls `each` with the time and the depth on a route, measured every so many frames.
export async function follow(id,each,every=1){
  const {rig,actor,matcher,routes,play}=await createStage(),{measure}=createMeter(rig),keys=keyRoutes.find(r=>r.id===id)
  let frame=0;const look=t=>{if(frame++%every===0)each(t,measure())}
  if(!keys)return play(routes.find(r=>r.id===id),look)
  matcher.reset()
  for(let i=1;i<keys.dur*60;i++){
    const {x,z,facing}=keys.command(i/60);matcher.step(1/60,x,z,facing);actor.updateMatrixWorld(true);look(i/60)
  }
}

// The measure on poses with a known answer.
export function verify(){
  const {rig}=createBareRig(),{measure}=createMeter(rig),pose=createPoser(rig),{HandL}=rig.bones
  const posed=p=>{pose(p);return measure()}
  // The hand put at a place given in metres from the floor.
  const put=(x,y,z)=>{pose();HandL.position.copy(HandL.parent.worldToLocal(new Vector3(x,y-1.633,z)));return measure()}
  return {
    'at rest':posed(),'arm against the side':posed({arm:{up:10,plane:10,elbow:75}}),
    'hand in the chest':put(0,1.27,.06),'hand in the thigh':put(.1,.75,.03),
    'arm across the chest':posed({arm:{up:68,plane:138,elbow:118}}),
  }
}

if(process.argv[1]===new URL(import.meta.url).pathname){
  const mm=x=>(x*1e3).toFixed(1).padStart(6)+' mm',hit=r=>r.depth?`${r.probe} in ${r.target}`:'clear'
  if(process.argv[2]==='--verify'){for(const [name,r] of Object.entries(verify()))console.log(name.padEnd(22),mm(r.depth),hit(r))}
  else{
    const wanted=new RegExp(process.argv[2]??'^(walk|jog|sprint|pistol-run|rifle-run|figure-eight|reversal|start-stop|keys-)')
    const {routes}=await createStage()
    for(const {id} of [...routes,...keyRoutes])if(wanted.test(id)){
      let worst={depth:0},when=0,over=0,frames=0
      await follow(id,(t,r)=>{frames++;if(r.depth>limit)over++;if(r.depth>worst.depth){worst=r;when=t}})
      console.log(id.padEnd(18),mm(worst.depth),`at ${when.toFixed(2).padStart(5)} s`,hit(worst).padEnd(20),
        `over ${limit*1e3} mm: ${over} of ${frames}`)
    }
  }
}
