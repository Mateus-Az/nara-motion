// Commands only, never poses. Screen axes: x right, y down
// (W is y=-1). `at` fires once when the clock passes its time in seconds.
import {pace} from '../motion/pace.js'
import {barrier} from '../motion/obstacle.js'
const {walk,jog,sprint,low}=pace
const W=[0,-1],S=[0,1],A=[-1,0],D=[1,0]
const go=(dir,speed,more)=>({dir,speed,...more})
const stop={dir:W,speed:0},crouched={...stop,low:true}
const creep=dir=>go(dir,low,{low:true})
// [until, command] pairs. Past the last one the character stands still.
const steps=(...list)=>t=>(list.find(([end])=>t<end)??[0,stop])[1]
const bend=(speed,rate)=>t=>{const a=rate(t);return go([Math.sin(a),-Math.cos(a)],speed)}

// The weapon against a wall: up to it aimed, along it, away.
const wall={x:0,z:3.8,width:6,depth:.3,height:2.6,base:0}
const alongWall=steps([1.2,stop],[3.95,go(W,1.1)],[6,go(D,1.1)],[7.4,go(S,1)])
// A heading that goes round 180 degrees in 0.4 s, the way a mouse flick asks it.
const flick=speed=>t=>t>5?stop:bend(speed,u=>Math.PI*Math.min(1,Math.max(0,u-1.8)/.4))(t)

export const groups=[
  ['gait',[
    {id:'idle',dur:8,cmd:()=>stop},
    {id:'walk',dur:6,cmd:steps([5,go(W,walk)])},
    {id:'jog',dur:5,cmd:steps([4,go(W,jog)])},
    {id:'sprint',dur:4.6,cmd:steps([3.6,go(W,sprint)])},
    {id:'crouch',dur:10.5,
      cmd:steps([1,stop],[3,crouched],[6,creep(W)],[8.8,crouched])},
  ]],
  ['directions',[
    {id:'backward',dur:5,cmd:steps([4,go(S,1.14)])},
    {id:'strafe-left',dur:5,cmd:steps([4,go(A,.96)])},
    {id:'strafe-right',dur:5,cmd:steps([4,go(D,.96)])},
    {id:'quick-strafe',dur:5.4,cmd:steps([1.5,go(A,1.92)],[3,go(D,1.92)],[4.5,go(A,1.92)])},
  ]],
  ['transitions',[
    {id:'start-stop',dur:6,cmd:steps([.5,stop],[2.3,go(W,sprint)],[3.7,stop],[4.7,go(W,walk)])},
    {id:'pace-changes',dur:7.4,cmd:steps([1.6,go(W,walk)],[3,go(W,jog)],[4.6,go(W,sprint)],[5.6,go(W,jog)],[6.6,go(W,walk)])},
    {id:'gradual-turn',dur:6.5,free:true,cmd:flick(sprint)},
    {id:'gradual-turn-jog',dur:6.5,free:true,cmd:flick(jog)},
    {id:'reversal',dur:6,free:true,cmd:steps([1.8,go(W,sprint)],[3.6,go([.02,1],sprint)],[5.2,go([-.02,-1],sprint)])},
    {id:'figure-eight',dur:7.4,free:true,cmd:t=>t>6.6?stop:bend(jog,u=>2.6*Math.sin(u*.95))(t)},
  ]],
  ['crouch',[
    {id:'crouch-eight-ways',strafe:true,dur:17.5,cmd:steps(
      [1,crouched],
      ...[[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]].map((dir,i)=>[3+2*i,creep(dir)]),
    )},
    {id:'crouch-walking',dur:8,cmd:steps([1.5,go(W,walk)],[4,go(W,walk,{low:true})],[6.5,go(W,walk)])},
    {id:'crouch-running',dur:8,cmd:steps([1.8,go(W,sprint)],[4.2,go(W,1.8,{low:true})],[6.5,go(W,sprint)])},
    {id:'crouch-turn',dur:7,strafe:true,cmd:()=>crouched,look:t=>t<1.2?0:t<3.2?1.35*(t-1.2):t<4?2.7:t<5.8?2.7-1.5*(t-4):0},
    {id:'crouch-rifle',dur:11,cmd:steps([2.8,stop],[5.5,crouched],[7.5,creep(W)],[10,crouched]),
      at:[[.1,'rifle'],[4,'aim'],[4.8,'fire'],[5.2,'hold'],[8.5,'lower']]},
    {id:'crouch-pistol',dur:11,cmd:steps([2.8,stop],[5.5,crouched],[7.5,creep(W)],[10,crouched]),
      at:[[.1,'pistol'],[4,'aim'],[4.8,'fire'],[5.2,'hold'],[8.5,'lower']]},
  ]],
  ['actions',[
    {id:'jump',dur:3,cmd:()=>stop,at:[[.7,'jump']]},
    {id:'running-jump',dur:4.4,cmd:steps([3.2,go(W,sprint)]),at:[[1.6,'jump']]},
    {id:'slide',dur:4.6,cmd:steps([2.3,go(W,sprint)],[3.6,go(W,walk)]),at:[[1.5,'slide']]},
    {id:'evade-left',dur:2.8,cmd:steps([.8,stop],[.95,go(A,.96)]),at:[[.85,'evade']]},
    {id:'evade-right',dur:2.8,cmd:steps([.8,stop],[.95,go(D,.96)]),at:[[.85,'evade']]},
    {id:'evade-double',dur:3.6,cmd:steps([.8,stop],[.95,go(D,.96)],[2,stop],[2.15,go(A,.96)]),at:[[.85,'evade'],[2.05,'evade']]},
    {id:'evade-back',dur:2.8,cmd:()=>stop,at:[[.8,'evade']]},
    {id:'vault',dur:4.4,obstacle:barrier,cmd:steps([3.2,go(W,sprint)]),at:[[1.17,'vault']]},
    {id:'knockdown',dur:8.2,cmd:()=>stop,at:[[1,'knockdown']]},
    {id:'knockdown-running',dur:9.4,cmd:steps([2,go(W,sprint)]),at:[[2,'knockdown']]},
  ]],
  ['weapons',[
    {id:'rifle',dur:5,cmd:()=>stop,at:[[.6,'rifle'],[2.9,'stow']]},
    {id:'rifle-aim',dur:5.4,cmd:()=>stop,at:[[.1,'rifle'],[1.4,'aim'],[2.4,'fire'],[3.4,'hold'],[4.2,'lower']]},
    {id:'rifle-aim-walk',dur:7,cmd:steps([1.2,stop],[2.8,go(W,1.14)],[4.4,go(D,.96)],[6,go(S,1.06)]),at:[[.1,'rifle'],[1,'aim']]},
    {id:'rifle-reload',dur:4,cmd:()=>stop,at:[[.1,'rifle'],[1.2,'reload']]},
    {id:'rifle-run',dur:6.6,cmd:steps([1,stop],[3.8,go(W,sprint)]),at:[[.1,'rifle'],[4.1,'aim'],[5.2,'fire'],[5.8,'hold']]},
    {id:'rifle-rest',dur:11,cmd:()=>stop,at:[[.1,'rifle'],[7,'aim'],[8,'fire'],[8.6,'hold'],[9.2,'lower']]},
    {id:'pistol',dur:5.6,cmd:()=>stop,at:[[.5,'pistol'],[1.6,'aim'],[2.2,'fire'],[2.9,'hold'],[3.5,'lower'],[4.1,'stow']]},
    {id:'pistol-run',dur:7.6,cmd:steps([1.4,stop],[4,go(W,sprint)],[4.6,go(W,walk)]),
      at:[[.2,'pistol'],[4.6,'aim'],[5.8,'fire'],[6.4,'hold'],[6.9,'lower']]},
    {id:'pistol-rest',dur:11,cmd:()=>stop,at:[[.1,'pistol'],[7,'aim'],[8,'fire'],[8.6,'hold'],[9.2,'lower']]},
    {id:'pistol-reload',dur:3.6,cmd:()=>stop,at:[[.1,'pistol'],[1,'reload']]},
    {id:'pistol-wall',dur:8.5,wallBox:wall,cmd:alongWall,at:[[.1,'pistol'],[1,'aim']]},
    {id:'rifle-wall',dur:8.5,wallBox:wall,cmd:alongWall,at:[[.1,'rifle'],[1,'aim']]},
    {id:'kneel',strafe:true,dur:8,
      cmd:t=>t<2?stop:crouched,
      at:[[.1,'rifle'],[3.2,'aim'],[4.1,'fire'],[4.55,'hold'],[6,'lower']],
      look:t=>.13*(1-Math.cos(Math.PI*Math.max(0,Math.min(1,(t-4.9)/.85))))},
  ]],
]
export const all=groups.flatMap(([,list])=>list)
