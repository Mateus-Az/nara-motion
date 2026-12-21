// Watching: runs the scripted routes on the character.
import {createRoutePlayer} from './route-player.js'
import {all} from './routes.js'

export function createPlayback({matcher},stage){
  const player=createRoutePlayer(),{arms,actions}=matcher
  player.listeners.push(name=>actions.fire(name)||arms.fire(name))
  function start(route){
    player.start(route)
    matcher.wall=null;matcher.low=false
    matcher.reset()
    arms.tilt(0)
    arms.walls.length=0
    if(route.wallBox)arms.walls.push(route.wallBox)
    stage.setWall(route.wallBox);stage.setObstacle(route.obstacle)
  }
  return {
    start,
    step(dt){
      player.step(dt)
      const {x,z,facing,low}=player.command
      matcher.low=low
      matcher.step(dt,x,z,facing)
    },
    get route(){return player.clip},
    get time(){return player.time},
    get next(){return all[(all.indexOf(player.clip)+1)%all.length]},
    get ended(){return player.time>=player.clip.dur},
  }
}
