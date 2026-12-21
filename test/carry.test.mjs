import test from 'node:test'
import assert from 'node:assert/strict'
import {Bone,Group,Quaternion,Vector3} from 'three'
import {createLoad,feel} from '../src/weapons/carry.js'
import {createStage,ready} from '../tools/range-of-motion.mjs'
function body(){
  const actor=new Group(),B={},add=(n,p,x,y,z)=>{const b=new Bone();b.position.set(x,y,z);(B[p]??actor).add(b);B[n]=b}
  add('Hips',0,0,1,0);add('Spine','Hips',0,.15,0);add('Chest','Spine',0,.25,0)
  for(const [s,k] of [['L',1],['R',-1]]){
    add('Clavicle'+s,'Chest',k*.03,.15,0);add('UpperArm'+s,'Clavicle'+s,k*.14,0,0);add('Hand'+s,'UpperArm'+s,0,-.2,.4)
  }
  actor.updateMatrixWorld(true);return {actor,B,load:createLoad(B,actor)}
}
// The caller writes the captured pose every frame, so each step starts from it.
function play({actor,B,load},seconds,dt,{kind='rifle',raised=1,move=()=>0,at=()=>{}}){
  const out=[],P=new Vector3(),Q=new Quaternion(),none=new Quaternion()
  for(let t=dt;t<=seconds+1e-9;t+=dt){
    at(t,load)
    for(const n of ['Hips','Spine','Chest','ClavicleL','ClavicleR'])B[n].quaternion.identity()
    const y=move(t);B.Hips.position.set(0,1+y,0);actor.updateMatrixWorld(true)
    load.read(dt,none);load.trunk(dt,kind,1,raised,0,none)
    P.set(0,1.45+y,.3);Q.identity();load.hold(dt,kind,P,Q,1,raised,1-raised,none);load.recoil(P,Q)
    out.push({t,y:P.y-1.45,z:P.z-.3,up:-Math.asin(new Vector3(0,0,1).applyQuaternion(Q).y),chain:[...load.chain],give:load.give.R.length()})
  }
  return out
}
test('a shot travels weapon, shoulder, chest, pelvis and dies away',()=>{
  for(const kind of ['rifle','pistol']){
    const b=body();play(b,.5,1/60,{kind});b.load.shot(kind)
    const o=play(b,2,1/240,{kind}),peak=j=>o.reduce((m,x)=>x.chain[j]>m.chain[j]?x:m).t
    assert.ok(peak(0)<peak(1)&&peak(1)<peak(2)&&peak(2)<peak(3),kind)
    assert.ok(o.at(-1).chain.every(x=>Math.abs(x)<.0008),kind)
  }
})
test('running, the weapon lags the bounce; nothing leaves its range',()=>{
  const o=play(body(),4,1/60,{raised:0,move:t=>.012*Math.sin(2*Math.PI*3.3*t)}).slice(120)
  const lag=o.map(x=>x.y-.012*Math.sin(2*Math.PI*3.3*x.t)),most=Math.max(...lag.map(Math.abs))
  assert.ok(most>.004&&most<feel.rifle.give[0],String(most))
  assert.ok(o.every(x=>x.give<=.024))
})
test('a late frame and a violent push leave it finite and in range',()=>{
  const b=body(),o=play(b,3,1/10,{raised:.5,move:t=>t>1&&t<1.2?.4:0,at:(t,l)=>l.shot('rifle')})
  assert.ok(o.every(x=>Number.isFinite(x.y+x.z+x.up)&&Math.abs(x.z)<.2))
})
test('30 and 60 pictures per second give the same shot',()=>{
  const at=dt=>{const b=body();play(b,.5,dt,{});b.load.shot('rifle');return Math.max(...play(b,.5,dt,{}).map(x=>x.chain[2]))}
  assert.ok(Math.abs(at(1/30)-at(1/60))<.0015)
})
test('reset forgets',()=>{
  const b=body();b.load.shot('rifle');play(b,.2,1/60,{});b.load.reset()
  assert.ok(b.load.chain.every(x=>x===0)&&b.load.offset.length()===0)
})

// The rifle runs in both hands; the pistol in the firing hand alone, the other arm swinging.
test('running: the rifle crosses the chest in both hands, the pistol in one while the other arm swings',{skip:!ready},async()=>{
  const {matcher,actor,rig,arms}=await createStage(),b=rig.bones
  for(const kind of ['rifle','pistol'])for(const speed of [2.9,4.6]){
    matcher.reset();arms.fire(kind)
    const gun=arms.guns[kind].root,x=[],swing=[],tag=kind+' '+speed
    for(let i=0;i<225;i++){
      matcher.step(1/60,0,i<72?0:speed,0);actor.updateMatrixWorld(true)
      if(i<150)continue
      assert.equal(arms.state.phase,'ready',tag)
      assert.ok(arms.state.error<.002,tag)
      // A one-handed carry would also report zero error on the firing hand.
      const wrist=gun.worldToLocal(b.HandL.getWorldPosition(new Vector3())),off=wrist.distanceTo(arms.grips[kind].L.p)
      if(kind==='rifle')assert.ok(off<.002,tag);else assert.ok(off>.08,tag+': the support hand is still on the pistol')
      x.push(b.Chest.worldToLocal(gun.getWorldPosition(new Vector3())).x)
      swing.push(b.Chest.worldToLocal(b.HandL.getWorldPosition(new Vector3())).z)
    }
    if(kind==='rifle')assert.ok(Math.max(...x)-Math.min(...x)>.05,tag)
    else assert.ok(Math.max(...swing)-Math.min(...swing)>.15,tag+': the free arm does not swing')
  }
})

test('braking and pivot: the trunk opposes the way in and the pelvis sinks over the support',{skip:!ready},async()=>{
  const {play,routes,rig}=await createStage(),at=n=>rig.bones[n].getWorldPosition(new Vector3())
  for(const [id,times] of [['sprint',[3.6]],['reversal',[1.8,3.6]]]){
    const windows=times.map(()=>[])
    play(routes.find(c=>c.id===id),t=>times.forEach((start,i)=>{
      if(t<start-.1||t>start+.5)return
      const mid=n=>at(n+'L').lerp(at(n+'R'),.5),hip=mid('Thigh'),axis=mid('UpperArm').sub(hip)
      windows[i].push({t:t-start,y:at('Hips').y,lean:Math.atan2(i?-axis.z:axis.z,axis.y)*180/Math.PI})
    }))
    for(const samples of windows){
      const high=Math.max(...samples.filter(s=>s.t<=0).map(s=>s.y))
      assert.ok(samples.some(s=>s.t>.15&&s.y<high-.035&&s.lean<(id==='sprint'?-3:-18)),id)
    }
  }
})

test('walking aim: short steps and a bent knee without crouching',{skip:!ready},async()=>{
  const {play,routes,matcher,rig}=await createStage(),at=n=>rig.bones[n].getWorldPosition(new Vector3())
  const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)]
  function walk(events){
    const feet=[[],[]],lengths=[],peaks=[],height=[]
    let last
    play({...routes.find(r=>r.id==='rifle-aim-walk'),dur:7.2,at:events,cmd:t=>({dir:[0,-1],speed:t>1.6?1.36:0})},t=>{
      if(t<2.8)return
      height.push(at('Hips').y)
      matcher.locks.forEach(({s,on},i)=>{
        const samples=feet[i]
        if(!on){
          if(samples.length>6)peaks.push(Math.max(...samples.slice(0,Math.round(.65*samples.length))))
          samples.length=0;return
        }
        const foot=at('Foot'+s),knee=at('Shin'+s)
        if(!samples.length){
          if(last&&last.s!==s)lengths.push(foot.z-last.z)
          last={s,z:foot.z}
        }
        samples.push(knee.clone().sub(at('Thigh'+s)).angleTo(foot.sub(knee))*180/Math.PI)
      })
    })
    return {height:height.reduce((x,y)=>x+y)/height.length,step:median(lengths),knee:median(peaks)}
  }
  const free=walk([]),aim=walk([[.1,'rifle'],[1,'aim']]),drop=free.height-aim.height
  assert.ok(drop>=.01&&drop<=.025,String(drop))
  assert.ok(aim.step/free.step>.81&&aim.step/free.step<.91,String(aim.step/free.step))
  // Only the difference is checked, in the same measure and at the same speed. People show 15.9
  // degrees free and 29.9 aiming, 14 more; this skeleton reads the free walk some 10 degrees
  // higher, so an absolute band would test the measure, not the walk.
  const more=aim.knee-free.knee
  assert.ok(more>=10&&more<=18,JSON.stringify({more,free,aim}))
})

test('reversal at speed: support ahead and feet apart as the direction flips',{skip:!ready},async()=>{
  const {matcher,actor,rig}=await createStage(),at=n=>rig.bones[n].getWorldPosition(new Vector3())
  for(const x of [-.05,.05]){
    matcher.reset()
    for(let i=0;i<150;i++)matcher.step(1/60,0,4.6)
    const high=at('Hips').y
    let zero
    for(let i=1;i<=45;i++){
      const z=matcher.state.z
      matcher.step(1/60,x,-4.6)
      if((matcher.state.z-z)*60>.15)continue
      zero=i/60
      actor.updateMatrixWorld(true)
      const hip=at('Hips'),L=at('FootL'),R=at('FootR')
      assert.ok(Math.max(L.z,R.z)-hip.z>.35)
      assert.ok(L.distanceTo(R)>.5)
      assert.ok(high-hip.y>.12)
      break
    }
    assert.ok(zero>=.45&&zero<=.6,String(zero))
  }
})

// Near a wall the muzzle never goes into it; the weapon comes up to the chest and back without a jolt.
test('wall: the muzzle never goes in, and the weapon comes up and back without a jolt',{skip:!ready},async()=>{
  const {play,routes,arms,actor}=await createStage()
  for(const id of ['pistol-wall','rifle-wall']){
    const route=routes.find(r=>r.id===id),b=route.wallBox,kind=id.startsWith('rifle')?'rifle':'pistol',gun=arms.guns[kind]
    let top=0,prev,speed,up=0
    arms.walls.length=0;arms.walls.push(b)
    play(route,t=>{
      const tip=gun.muzzle.clone().applyMatrix4(gun.root.matrixWorld)
      const inside=Math.min(tip.x-(b.x-b.width/2),b.x+b.width/2-tip.x,tip.z-(b.z-b.depth/2),b.z+b.depth/2-tip.z,tip.y-b.base,
        b.base+b.height-tip.y)
      assert.ok(inside<0,`${id} ${t.toFixed(2)}: muzzle ${(inside*1000).toFixed(0)} mm inside the wall`)
      const p=actor.worldToLocal(gun.root.getWorldPosition(new Vector3())),v=prev&&p.clone().sub(prev).multiplyScalar(60)
      if(speed&&!arms.state.kick)top=Math.max(top,v.distanceTo(speed)*60);prev=p;speed=arms.state.kick?undefined:v
      up=Math.max(up,arms.wallBlock())
    })
    arms.walls.length=0
    assert.ok(up>.95,id+': never came up');assert.ok(top<60,`${id}: jolt of ${top.toFixed(0)} m/s²`)
  }
})
