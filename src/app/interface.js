// The panels around the picture. Knows the page and its words, nothing about motion.
import {groups} from './routes.js'
import {decimal,language,pickLanguage,say,speak,tags} from './language.js'

const $=id=>document.getElementById(id)
const plain=text=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
const press=(button,on)=>button.setAttribute('aria-pressed',String(on))
const remember={
  get:()=>{try{return localStorage.getItem('language')}catch{return null}},
  set:value=>{try{localStorage.setItem('language',value)}catch{}}, // private windows may refuse
}

export function createInterface(on){
  const routes=$('routes'),filter=$('filter'),buttons=[]
  let current=null,driving=false,playing=true

  for(const [group,list] of groups){
    const section=document.createElement('section'),title=document.createElement('h2')
    title.id='group-'+group;title.dataset.say='group.'+group
    section.setAttribute('aria-labelledby',title.id)
    section.append(title)
    for(const {id} of list){
      const button=document.createElement('button')
      button.dataset.say='route.'+id;button.dataset.id=id
      button.onclick=()=>on.pick(id)
      section.append(button);buttons.push(button)
    }
    routes.append(section)
  }
  const shown=()=>buttons.filter(b=>!b.hidden)
  // One stop for the Tab key; the arrows move inside the list.
  function rove(to){for(const b of buttons)b.tabIndex=b===to?0:-1}
  routes.addEventListener('keydown',e=>{
    const step={ArrowDown:1,ArrowUp:-1}[e.key],list=shown()
    if(!step)return
    e.preventDefault()
    const to=list[Math.min(list.length-1,Math.max(0,list.indexOf(document.activeElement)+step))]
    rove(to);to?.focus()
  })
  function sift(){
    const wanted=plain(filter.value.trim())
    for(const section of routes.querySelectorAll('section')){
      const group=plain(section.firstChild.textContent).includes(wanted)
      for(const b of section.querySelectorAll('button'))b.hidden=!group&&!plain(b.textContent).includes(wanted)
      section.hidden=![...section.querySelectorAll('button')].some(b=>!b.hidden)
    }
    const list=shown()
    $('none').hidden=list.length>0
    rove(list.find(b=>b.dataset.id===current)??list[0])
  }
  filter.oninput=sift
  filter.onkeydown=e=>{
    if(e.key==='Enter')shown()[0]?.click()
    if(e.key==='ArrowDown'){e.preventDefault();shown()[0]?.focus()}
    if(e.key==='Escape'){filter.value='';sift()}
  }

  function translate(){
    document.documentElement.lang=tags[language()]
    document.title=say('page.title')
    for(const e of document.querySelectorAll('[data-say]'))e.textContent=say(e.dataset.say)
    for(const e of document.querySelectorAll('[data-name]')){
      e.setAttribute('aria-label',say(e.dataset.name))
      if(e.tagName==='BUTTON')e.title=say(e.dataset.name)
    }
    filter.placeholder=say('routes.filter')
    mark('language',language());sift();refresh()
  }
  function refresh(){
    $('play').setAttribute('aria-label',say(playing?'play.pause':'play.play'))
    $('play').title=say(playing?'play.pause':'play.play')
    $('play').dataset.playing=playing
    $('control').textContent=say(driving?'control.stop':'control.start')
    if(current||driving)$('title').textContent=say(driving?'control.title':'route.'+current)
  }
  // Buttons that exclude each other: one group, one value.
  function mark(group,value){for(const b of $(group).querySelectorAll('button'))press(b,b.dataset.value===String(value))}
  for(const [group,act] of Object.entries({
    camera:on.look,body:on.wear,speed:v=>on.speed(+v),after:v=>on.after(v),
    language:v=>{remember.set(v);speak(v);translate();on.translated()},
  }))for(const b of $(group).querySelectorAll('button'))b.onclick=()=>act(b.dataset.value)
  for(const b of $('show').querySelectorAll('button'))b.onclick=()=>{
    const visible=b.getAttribute('aria-pressed')!=='true'
    press(b,visible);on.show(b.dataset.value,visible)
  }
  $('control').onclick=()=>on.control(!driving)
  $('push').onclick=()=>on.push()
  $('play').onclick=()=>on.play(!playing)
  $('restart').onclick=()=>on.restart()
  $('step').onclick=()=>on.step()

  // Nothing here may be typed into the filter or fired twice by a focused button.
  addEventListener('keydown',e=>{
    if(driving||e.target===filter||e.ctrlKey||e.metaKey||e.altKey)return
    if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();on.play(!playing)}
    if(e.code==='KeyR')on.restart()
    if(e.code==='ArrowRight')on.step()
  })
  speak(pickLanguage(new URLSearchParams(location.search).get('lang')??remember.get(),navigator.language))
  translate()

  return {
    mark,
    ready(){document.body.classList.remove('loading');for(const e of document.querySelectorAll('[inert]'))e.inert=false},
    fail(help){document.body.classList.remove('loading');$('title').textContent=say('page.failed');$('reading').textContent=say(help)},
    route(id){
      current=id
      for(const b of buttons)b.setAttribute('aria-current',String(b.dataset.id===id))
      refresh()
      const button=buttons.find(b=>b.dataset.id===id)
      if(!button)return
      rove(button)
      // Only the list may move, never the page.
      const at=button.getBoundingClientRect(),box=routes.getBoundingClientRect()
      if(at.top<box.top+60)routes.scrollTop-=box.top+60-at.top
      if(at.bottom>box.bottom)routes.scrollTop+=at.bottom-box.bottom
    },
    playing(value){playing=value;refresh()},
    driving(value){
      driving=value
      document.body.classList.toggle('driving',value)
      $('browse').hidden=value;$('keys').hidden=$('push').hidden=!value;$('step').disabled=value
      refresh()
    },
    read({speed,state,feet,take,time,length}){
      $('clock').textContent=length?`${decimal(time)} / ${decimal(length)} s`:`${decimal(time)} s`
      $('pace').textContent=decimal(speed)+' m/s'
      $('state').textContent=say('state.'+state)
      $('feet').textContent=say('read.'+feet)
      $('take').textContent=say('read.take')+' '+take
    },
    // A stiff picture may be the display and not the motion, so the rate is on screen.
    rate(fps){
      $('rate').textContent=`${fps} ${say('rate.fps')}`+(fps<50?', '+say('rate.slow'):'')
      $('rate').classList.toggle('slow',fps<50)
    },
  }
}
