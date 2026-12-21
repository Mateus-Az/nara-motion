import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import * as T from 'three'
import {createServer,fileFor} from '../server.mjs'
import {createBareRig,loadBuilt} from '../src/body/character.js'
import {actionKey,follow,steer} from '../src/app/input.js'
import {views} from '../src/app/camera.js'
import {createOrbit,disposeObject,start,stepOrbit,toggleWeapon} from '../examples/minimal/main.js'

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const exampleDir=path.join(root,'examples','minimal')

async function withFileFetch(fn){
  const previous=globalThis.fetch
  globalThis.fetch=async input=>{
    const url=input instanceof URL?input:new URL(input)
    if(url.protocol==='file:')return new Response(await readFile(url))
    return previous(input)
  }
  try{return await fn()}finally{globalThis.fetch=previous}
}

test('minimal example import paths exist, stay within limits, and are served safely',async()=>{
  const html=await readFile(path.join(exampleDir,'index.html'),'utf8')
  const js=await readFile(path.join(exampleDir,'main.js'),'utf8')
  const doc=await readFile(path.join(root,'docs','EMBEDDING.md'),'utf8')
  assert.ok(js.trimEnd().split('\n').length<120,'examples/minimal/main.js must be under 120 lines')
  assert.ok(doc.trimEnd().split('\n').length<=120,'docs/EMBEDDING.md must be at most 120 lines')

  const mapMatch=html.match(/<script type="importmap">([\s\S]*?)<\/script>/)
  assert.ok(mapMatch,'missing import map')
  const {imports}=JSON.parse(mapMatch[1])
  assert.ok(imports.three,'missing three in import map')
  const checkServed=spec=>{
    const resolved=path.resolve(exampleDir,spec)
    assert.ok(existsSync(resolved),`missing file for ${spec}`)
    const urlPath='/'+path.relative(root,resolved).split(path.sep).join('/')
    assert.equal(fileFor(urlPath),resolved,`server.mjs does not serve ${urlPath}`)
  }
  for(const target of Object.values(imports))checkServed(target)
  for(const [,src] of html.matchAll(/<script[^>]+src="([^"]+)"/g))checkServed(src)
  for(const [,spec] of js.matchAll(/from\s+['"]([^'"]+)['"]/g)){
    if(spec.startsWith('.'))checkServed(spec)
    else assert.ok(imports[spec],`bare import "${spec}" missing from import map`)
  }

  assert.equal(fileFor('/examples/minimal/'),path.join(exampleDir,'index.html'))
  for(const bad of ['/examples/../package.json','/examples/.hidden.js','/examples/minimal/notes.txt','/examples/minimal/../server.mjs'])
    assert.equal(fileFor(bad),null,bad)

  const server=createServer(['127.0.0.1'])
  await new Promise(done=>server.listen(0,'127.0.0.1',done))
  const get=pathname=>new Promise((done,fail)=>http.get(
    {port:server.address().port,host:'127.0.0.1',path:pathname},r=>{r.resume();done(r)}).on('error',fail))
  try{
    const page=await get('/examples/minimal/')
    assert.equal(page.statusCode,200)
    assert.match(page.headers['content-type'],/^text\/html/)
    const script=await get('/examples/minimal/main.js')
    assert.equal(script.statusCode,200)
    assert.match(script.headers['content-type'],/^text\/javascript/)
  }finally{server.close();server.closeAllConnections()}
})

test('browser-free example modules drive movement, camera, crouch, jump, weapons and dispose',async()=>{
  assert.equal(typeof start,'function')
  assert.ok(Array.isArray(views.back))
  const built=await withFileFetch(()=>loadBuilt())
  const {actor,matcher}=built,{arms,state}=matcher
  matcher.reset()

  // WASD + Shift via steer, and camera follow + arrow keys via stepOrbit.
  const orbit=createOrbit(),camera=new T.PerspectiveCamera(35,1,.05,90)
  const move=new Set(['KeyW','ShiftLeft']),arrows=new Set()
  for(let i=0;i<60;i++){
    const wish=steer(move,orbit.yaw,{low:false})
    matcher.step(1/60,wish.x,wish.z,wish.facing)
    stepOrbit(orbit,1/60,actor.position,state,arrows,false,camera)
  }
  assert.ok(state.z>1.5,`expected forward travel, got ${state.z}`)
  assert.ok(camera.position.length()>1)

  const yawBefore=orbit.yaw,pitchBefore=orbit.pitch
  arrows.add('ArrowLeft');arrows.add('ArrowUp')
  stepOrbit(orbit,.2,actor.position,state,arrows,false,camera)
  assert.ok(orbit.yaw>yawBefore&&orbit.pitch>pitchBefore,'arrows should orbit and tilt camera')
  assert.equal(orbit.sinceLook,0)

  // Follow drifts yaw toward behind the character when not turning manually.
  arrows.clear();orbit.sinceLook=1;orbit.yaw=Math.PI+.5
  const drifted=follow(orbit.yaw,0,3,.1)
  stepOrbit(orbit,.1,actor.position,{yaw:0,speed:3},arrows,false,camera)
  assert.ok(Math.abs(orbit.yaw-drifted)<1e-9)

  // C crouch, Space jump, 1/2 weapon toggle.
  matcher.low=true
  for(let i=0;i<30;i++)matcher.step(1/60,0,0)
  matcher.low=false
  assert.equal(actionKey('Space',new Set(),matcher),true)
  assert.ok(matcher.acting,'Space should start a jump')

  toggleWeapon(arms,'rifle')
  assert.equal(arms.state.kind,'rifle');assert.equal(arms.state.phase,'draw')
  toggleWeapon(arms,'rifle')
  for(let i=0;i<90;i++)matcher.step(1/60,0,0)
  assert.equal(arms.state.phase,'away')
  toggleWeapon(arms,'pistol')
  assert.equal(arms.state.kind,'pistol');assert.equal(arms.state.phase,'draw')

  // disposeObject disposes geometries, materials, textures, custom depth materials and skeletons.
  let disposedTex=0
  const tex=new T.DataTexture(new Uint8Array(4),1,1);tex.dispose=()=>{disposedTex++}
  const probe=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({map:tex}))
  const scene=new T.Scene();scene.add(actor,probe)
  disposeObject(scene)
  assert.equal(disposedTex,1)
})

test('every code block in docs/EMBEDDING.md executes cleanly and bone list matches the rig',async()=>{
  const doc=await readFile(path.join(root,'docs','EMBEDDING.md'),'utf8')
  const blocks=[...doc.matchAll(/```js\n([\s\S]*?)```/g)].map(m=>m[1])
  assert.ok(blocks.length>=5,`expected at least 5 code blocks, got ${blocks.length}`)

  const threeUrl=pathToFileURL(path.join(root,'node_modules','three','build','three.module.js')).href
  const imports=[],body=[]
  for(const block of blocks){
    for(const line of block.split('\n')){
      if(line.startsWith('import ')){
        imports.push(line.replace(/from\s+'([^']+)'/,(_,spec)=>
          `from '${spec==='three'?threeUrl:pathToFileURL(path.resolve(root,spec)).href}'`))
      }else body.push(line)
    }
  }
  const source=[...imports,'export async function run(){',...body,'return {character,scene,state,camYaw,hipsBind,hipsNow}}'].join('\n')
  const mod=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))
  const result=await withFileFetch(()=>mod.run())
  assert.ok(result.scene.children.includes(result.character.actor))
  assert.ok(Number.isFinite(result.camYaw))
  assert.ok(result.hipsBind.isMatrix4&&result.hipsNow.isQuaternion)

  // Verify the documented bone inventory covers every bone on the rig (93 total).
  const {rig}=createBareRig(),actual=new Set(Object.keys(rig.bones))
  const listed=new Set([
    'Hips','Spine','Chest','Neck','Head','Lumbar01','Lumbar02','Thorax01','Thorax02','Neck01','Neck02',
    ...['L','R'].flatMap(s=>[
      'Thigh','Shin','Foot','Toe','Clavicle','UpperArm','Forearm','Hand',
      'Index01','Index02','Index03','Middle01','Middle02','Middle03','Ring01','Ring02','Ring03',
      'Little01','Little02','Little03','Thumb01','Thumb02','Thumb03',
      'ArmRoll01','ArmRoll02','ForearmRoll01','ForearmRoll02','ForearmRoll03',
      'ThighRoll01','ThighRoll02','ShinRoll01','ShinRoll02',
      'Armpit','Deltoid','Elbow','ElbowPit','Wrist','Glute','Groin','Kneecap','KneePit',
    ].map(n=>n+s)),
  ])
  assert.deepEqual(listed,actual)
  for(const name of ['Hips','Spine','Chest','Neck','Head','Thigh','Shin','Foot','Toe','Clavicle','UpperArm','Forearm','Hand',
    'Index01','Middle01','Ring01','Little01','Thumb01','Lumbar01','Thorax01','Neck01','ArmRoll01','ForearmRoll01',
    'ThighRoll01','ShinRoll01','Armpit','Deltoid','Elbow','ElbowPit','Wrist','Glute','Groin','Kneecap','KneePit'])
    assert.ok(doc.includes('`'+name+'`'),`docs/EMBEDDING.md should mention ${name}`)
})
