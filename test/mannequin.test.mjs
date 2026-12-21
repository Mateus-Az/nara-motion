import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {Quaternion,Vector3} from 'three'
import {createBareRig,createBuilt} from '../src/body/character.js'
import {createPoser,measure,skin} from '../tools/skinning.mjs'
import {flesh,neck,rolls,spine} from '../src/body/bones.js'
import {body as first,bones,width} from '../src/motion/format.js'
const body=createBareRig(),{rig,mesh}=body
test('mannequin: closed mesh, weights add up to 1, soles on the floor',()=>{
  const {position:p,skinWeight:w,skinWeightB:u,normal:n}=mesh.geometry.attributes,index=mesh.geometry.index.array
  const edges=new Set
  for(let i=0;i<index.length;i+=3)for(const [a,b] of [[0,1],[1,2],[2,0]]){
    const k=index[i+a]*1e6+index[i+b];assert.ok(!edges.has(k),'edge used twice');edges.add(k)
  }
  for(const k of edges)assert.ok(edges.has(k%1e6*1e6+Math.floor(k/1e6)),'hole in the mesh')
  let low=Infinity
  for(let i=0;i<p.count;i++){
    assert.ok(Math.abs([w,u].reduce((s,a)=>s+a.getX(i)+a.getY(i)+a.getZ(i)+a.getW(i),0)-1)<1e-5,'weights')
    assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<1e-4,'normal');low=Math.min(low,p.getY(i))
  }
  assert.ok(Math.abs(low+1.633)<.004,`sole ${low+1.633}`);assert.ok(index.length/3>3e4&&index.length/3<7e4,`${index.length/3} triangles`)
})
const added=[spine,neck].flatMap(c=>c.list.map(l=>l[0])).concat(['L',
  'R'].flatMap(s=>['Clavicle',...Object.values(rolls).flat().map(r=>r[0]),...Object.keys(flesh)].map(n=>n+s)))
test('bones: at rest no skin moves',()=>{
  createPoser(rig)();const {pos}=skin(mesh),p=mesh.geometry.attributes.position.array;let off=0
  for(const n of added)assert.ok(rig.skeleton.bones.includes(rig.bones[n]),n)
  // The fingers rest curled, away from the pose they were modelled in.
  for(let i=0;i<p.length;i+=3)if(Math.abs(p[i])<.4)for(const c of [0,1,2])off=Math.max(off,Math.abs(pos[i+c]-p[i+c]))
  assert.ok(off<1e-5,`${off}`)
})
// Each joint goes through its whole range, half a degree at a time. An added
// bone may not outrun the joint, nor change its pace from one step to the next.
test('bones: continuous over the whole range',()=>{
  const pose=createPoser(rig),sweeps={
    'arm to the side':[0,178,a=>({arm:{up:a,elbow:5}})],'arm ahead':[0,178,a=>({arm:{up:a,plane:90,elbow:5}})],
      'arm around':[-70,130,a=>({arm:{up:85,plane:a,elbow:40}})],'arm behind':[0,60,a=>({arm:{up:a,plane:-90}})],
    elbow:[-5,145,a=>({arm:{elbow:a}})],'hand roll':[-90,90,a=>({arm:{elbow:80,roll:a}})],wrist:[-70,70,a=>({arm:{bend:a,roll:40}})],
    hip:[-30,125,a=>({leg:{flex:a,knee:20}})],'hip to the side':[-25,50,a=>({leg:{out:a}})],'hip roll':[-45,45,a=>({leg:{flex:60,turn:a}})],
      knee:[-3,145,a=>({leg:{knee:a}})],ankle:[-30,50,a=>({leg:{ankle:a}})],
    'trunk bend':[-30,75,a=>({trunk:{bend:a}})],'trunk to the side':[-30,30,a=>({trunk:{lean:a}})],
      'trunk twist':[-50,50,a=>({trunk:{twist:a,bend:20}})],'head turn':[-75,75,a=>({head:{turn:a}})],
        'head nod':[-50,50,a=>({head:{nod:a}})],
  }
  for(const [name,[from,to,make]] of Object.entries(sweeps)){
    const was={}
    for(let a=from;a<=to;a+=.5){
      pose(make(a))
      for(const n of added){
        const b=rig.bones[n],p=b.getWorldPosition(new Vector3()),q=b.getWorldQuaternion(new Quaternion()),w=was[n]
        assert.ok(q.toArray().concat(p.toArray()).every(Number.isFinite),n)
        if(w){
          const go=p.clone().sub(w.p),spin=2*Math.acos(Math.min(1,Math.abs(q.dot(w.q))))*180/Math.PI
          assert.ok(spin<1.3&&go.length()<.011,`${name} ${a}: ${n} jumps ${spin.toFixed(2)}° ${(go.length()*1e3).toFixed(1)} mm`)
          if(w.go)assert.ok(go.distanceTo(w.go)<.0006&&Math.abs(spin-w.spin)<.12,
            `${name} ${a}: ${n} changes pace by ${(spin-w.spin).toFixed(2)}° ${(go.distanceTo(w.go)*1e3).toFixed(2)} mm`)
          w.go=go;w.spin=spin
        }
        was[n]={p,q,go:w?.go,spin:w?.spin}
      }
    }
  }
})
test('bones: every joint keeps its flesh',()=>{
  const {rows,roll}=measure(body)
  for(const [name,l] of Object.entries(rows)){
    for(const [i,v] of l.entries())assert.ok(Math.abs(v-1)<.08,`${name} at ${[0,45,90,140][i]}°: ${(v*100).toFixed(1)} %`)
  }
  for(const r of roll){assert.ok(Math.abs(r.volume-1)<.01,`forearm ${r.volume}`);assert.ok(r.pull<1.16,`twisted skin ${r.pull}`)}
})
const file=n=>new URL('../data/'+n,import.meta.url),skip=!existsSync(file('poses.bin'))&&'needs data/poses.bin'
const load=()=>{
  const b=readFileSync(file('poses.bin'))
  return [new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)),JSON.parse(readFileSync(file('poses.json')))]
}
test('bank: the knee straightens in a walk, the arm swings past the body, strides differ, waiting stays in place',{skip},()=>{
  const [data,{ranges,count}]=load();assert.equal(data.length,count*width,'the rows do not match format.js')
  const turn=(i,n)=>new Quaternion().fromArray(data,i*width+bones.findIndex(b=>b[0]===n)*4),
    knee=(i,s)=>2*Math.acos(Math.min(1,Math.abs(turn(i,'Shin'+s).w)))*180/Math.PI,at=(i,k)=>data[i*width+first+k]
  const own=r=>!/espelhado/.test(r[0]),long=ranges.filter(r=>/ longo_| inteira_/.test(r[0])&&own(r)).map(([n,a,b,p])=>[n,a,b,p||b-a,!p])
  assert.ok(long.length>8)
  for(const [name,a,,p,once] of long){
    // Stride by stride: as many as the stretch has, none equal to the one before.
    const land=[];for(let i=a;i<a+p;i++)if(at(i,6)&&!at(i===a?once?i:a+p-1:i-1,6))land.push(i)
    const strides=land.map((s,k)=>{let d=0,n=0;for(let i=s;i!==(land[k+1]??land[0]+p);i++,n++)d+=at(a+(i-a)%p,4)/60;return [d,n]}).slice(0,
      once?-1:undefined),gap=strides.map((s,k)=>Math.abs(s[0]-strides.at(k-1)[0])),mean=strides.reduce((s,x)=>s+x[0],0)/strides.length
    assert.ok(strides.length>=(/lento/.test(name)?2:4),`${name}: ${strides.length} strides`)
    assert.ok(Math.max(...gap)>.01*mean,`${name}: equal strides`)
    for(const [d,n] of strides)assert.ok(Math.abs(d/mean-1)<.4&&n>24&&n<100,`${name}: a stride of ${d} m in ${n} frames`)
    if(!/ longo_mb_anda14_/.test(name))continue
    for(const [n,s] of [['left','L'],['right','R']]){
      const load=[],swing=[]
      for(let i=a;i<a+p;i++){
        if(at(i,s==='L'?6:7))load.push(knee(i,s))
        const q=turn(i,'Hips').multiply(turn(i,'Spine')).multiply(turn(i,'Chest')).multiply(turn(i,'UpperArm'+s)),
          u=new Vector3(0,.3,0).applyQuaternion(q).add(new Vector3(0,.26,0).applyQuaternion(q.multiply(turn(i,'Forearm'+s))))
          swing.push(Math.atan2(u.z,-u.y)*180/Math.PI)
      }
      assert.ok(Math.min(...load)<11,`${name}: ${n} knee ${Math.min(...load)}`)
      assert.ok(Math.min(...swing)<-8&&Math.max(...swing)>20,`${name}: ${n} hand from ${Math.min(...swing)} to ${Math.max(...swing)}`)
    }
  }
  const waits=ranges.filter(r=>/ idle_(?!turn)/.test(r[0]));assert.ok(waits.length>15);let sway=0
  for(const [name,a,b] of waits){
    const x=[];for(let i=a;i<b;i++){assert.ok(Math.hypot(at(i,3),at(i,4),at(i,5))<1e-3,name+' walks');x.push(at(i,0))}
    sway=Math.max(sway,Math.max(...x)-Math.min(...x))
    const k=['L','R'].map(s=>{const l=[];for(let i=a;i<b;i++)l.push(knee(i,s));return l.sort((x,y)=>x-y)[l.length>>1]})
    assert.ok(Math.min(...k)<13&&Math.max(...k)<20,`${name}: knees ${k}`)
  }
  assert.ok(sway>.1,'nobody shifts weight between the legs')
})
test('hands: fingers half closed on both, clear of thigh and holster',{skip},()=>{
  const [data,{ranges}]=load(),{actor,rig,matcher}=createBuilt(data,ranges),B=rig.bones,curl={}
  for(const v of [0,4.6]){
    matcher.reset();let sum=0
    for(let i=0;i<240;i++){matcher.step(1/60,0,v,0);if(i>=120)sum+=B.Middle02L.quaternion.angleTo(new Quaternion())/120}
    curl[v]=sum;if(v)continue
    actor.updateMatrixWorld(true)
    for(const [s,k,room] of [['L',1,.23],['R',-1,.28]]){
      const x=k*B.Hips.worldToLocal(B['Middle01'+s].getWorldPosition(new Vector3())).x
      assert.ok(x>room,`hand ${s} at ${x} from the middle of the body`)
    }
    // Both thumbs lie along the palm: the same angle to the index finger.
    const open=['L','R'].map(s=>{
      const p=n=>B[n+s].getWorldPosition(new Vector3())
      return p('Thumb03').sub(p('Thumb02')).angleTo(p('Index02').sub(p('Index01')))*180/Math.PI
    })
    assert.ok(Math.max(...open)<60&&Math.abs(open[0]-open[1])<12,`thumbs at ${open} from the index`)
  }
  assert.ok(curl[0]>.45&&curl[4.6]>curl[0]&&curl[4.6]<1,`fingers ${curl[0]} standing, ${curl[4.6]} running`)
})
test('bones: the arm opens for the holster without a jolt as a running hand goes by',()=>{
  const {rig}=createBareRig(),U=rig.bones.UpperArmR,
    down=new Quaternion().setFromUnitVectors(new Vector3(0,1,0),new Vector3(-.1,-1,0).normalize()),swing=new Quaternion(),
      X=new Vector3(1,0,0),open=[]
  for(let i=0;i<40;i++){
    for(const n of ['ClavicleR','ClavicleL','ForearmR','HandR'])rig.bones[n].quaternion.identity()
    const own=swing.setFromAxisAngle(X,(60-Math.min(i,10)*12)*Math.PI/180).clone().multiply(down);U.quaternion.copy(own)
    rig.catch();open.push(U.quaternion.angleTo(own)*57.3);rig.drive(1/60)
  }
  const jerk=Math.max(...open.slice(2).map((x,i)=>Math.abs(x-2*open[i+1]+open[i])))
  assert.ok(Math.max(...open)>2,`opened only ${Math.max(...open)} degrees`);assert.ok(jerk<1.5,`a jolt of ${jerk} degrees per frame`)
})
