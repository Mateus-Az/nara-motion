// Starts the page: one character, watched on routes or driven by hand.
import {Vector3} from 'three'
import {loadBuilt} from '../body/character.js'
import {createCamera,views} from './camera.js'
import {createControl} from './control.js'
import {createFootfall} from './footfall.js'
import {createInterface} from './interface.js'
import {createLabels} from './labels.js'
import {createContactRings,createSkeletonView} from './overlays.js'
import {createPlayback} from './playback.js'
import {createReading} from './reading.js'
import {all} from './routes.js'
import {createScene} from './scene.js'
import {createShots} from './shots.js'

const query=new URLSearchParams(location.search),canvas=document.getElementById('picture')
const shown={skeleton:false,contacts:false,names:false}
let playing=true,rate=1,after='all',drivenFor=0

const page=createInterface({
  pick(id){setAfter('repeat');watch(byId(id));play(true)}, // picking one movement means studying it
  control:drive,
  push(){control.knock();canvas.focus({preventScroll:true})},
  restart(){control.active?drive(true):watch(playback.route)},
  step(){if(!control.active){play(false);advance(1/60)}},
  play,
  after:setAfter,
  speed(value){rate=value;page.mark('speed',value)},
  look:name=>view.look(name),
  wear,
  show(what,visible){shown[what]=visible},
  translated:()=>labels.translate(),
})

let stage,body
try{stage=createScene(canvas)}catch(error){page.fail('page.graphics.help');throw error}
try{body=await loadBuilt()}catch(error){page.fail('page.failed.help');throw error}

const {actor,matcher,rig}=body,{state}=matcher
actor.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true})
stage.scene.add(actor)
const view=createCamera(stage.camera,canvas,name=>page.mark('camera',name))
const playback=createPlayback(body,stage)
const control=createControl(body,stage,view,canvas,{leave:()=>drive(false)})
const shots=createShots(stage,matcher.arms),reading=createReading(matcher)
const footfall=createFootfall(document.getElementById('footfall'))
const skeleton=createSkeletonView(stage.scene,actor),rings=createContactRings(stage.scene,rig.bones)
const labels=createLabels(document.getElementById('names'),rig.bones,stage.camera)
const subject=new Vector3()

function byId(id){return all.find(route=>route.id===id)}
function play(on){playing=on;page.playing(on)}
function setAfter(value){after=value;page.mark('after',value)}
function wear(name){body.wear(name==='suit');page.mark('body',name)}
function clean(){
  shots.reset();reading.reset();footfall.reset()
  view.jump(subject.copy(actor.position))
}
function watch(route){
  if(control.active){control.stop();page.driving(false)}
  playback.start(route);page.route(route.id);clean()
}
function drive(on){
  if(!on)return watch(playback.route)
  control.start();page.driving(true);page.route(null);clean()
  drivenFor=0;view.look('back');play(true)
  canvas.focus({preventScroll:true})
}

function advance(dt){
  let free=false
  if(control.active){free=control.step(dt);drivenFor+=dt}
  else playback.step(dt)
  reading.step(dt);shots.step(dt);footfall.add(dt,state.contact)
  view.step(dt,subject.copy(actor.position),state,free)
  if(!control.active&&playback.ended)watch(after==='all'?playback.next:playback.route)
}
function draw(){
  view.aim(subject.y)
  stage.scene.updateMatrixWorld(true)
  skeleton(shown.skeleton);rings(shown.contacts,state.contact);labels.draw(shown.names)
  stage.draw(view.centre)
  footfall.draw(control.active?null:playback.route)
  page.read({
    speed:state.speed,state:reading.state,feet:reading.feet,take:state.clip,
    time:control.active?drivenFor:playback.time,length:control.active?0:playback.route.dur,
  })
}

labels.translate()
new ResizeObserver(()=>{stage.resize();draw()}).observe(canvas)
view.look(views[query.get('camera')]?query.get('camera'):'quarter')
wear(query.get('body')==='suit'?'suit':'mannequin')
page.mark('speed',1);setAfter(query.has('route')?'repeat':'all')
watch(byId(query.get('route'))??all[0])
if(query.has('control'))drive(true)
stage.resize();page.ready()

let last=performance.now(),since=last,drawn=0
function frame(now){
  // Real time on a slow display too, up to a tenth of a second per picture.
  const dt=Math.min(.1,(now-last)/1000);last=now
  if(playing)advance(dt*rate)
  draw()
  drawn++
  if(now-since>1000){page.rate(Math.round(drawn*1000/(now-since)));since=now;drawn=0}
  requestAnimationFrame(frame)
}
// With ?debug nothing runs by itself: a script steps and draws. See CONTRIBUTING.md.
if(query.has('debug'))window.nara={advance,draw,drive,watch,byId,view,control,matcher,actor,stage}
else requestAnimationFrame(frame)
