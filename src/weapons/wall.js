// Keeps the barrel out of what stands in front of it.
import {at,clamp} from './math.js'

// Where a ray from `from` along the unit `dir` enters an upright box, in metres
// along it, or null if it never does.
function enter(from,dir,box){
  const {x,z,width,depth,height,base=0}=box
  let near=0,far=Infinity
  for(const [c,low,high] of [['x',x-width/2,x+width/2],['y',base,base+height],['z',z-depth/2,z+depth/2]]){
    if(Math.abs(dir[c])<1e-9){if(from[c]<low||from[c]>high)return null;continue}
    const a=(low-from[c])/dir[c],b=(high-from[c])/dir[c]
    near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b))
    if(near>far)return null
  }
  return near
}

export function createWallGuard(B){
  // Boxes {x,z,width,depth,height,base} in world metres, set by the page.
  const walls=[]
  let share=0,near=false
  // From the shoulder along the barrel, how far the muzzle would be inside a wall:
  // metres, negative is the room left. By that depth the weapon comes up to the
  // chest, muzzle up. It starts 50 cm short of the face, is all the way up 15 cm
  // short, and lets go only 60 cm clear of it, so it does not flutter at the edge.
  function step(dt,muzzle){
    const from=at(B.UpperArmR),dir=muzzle.clone().sub(from),reach=dir.length();dir.divideScalar(reach)
    let depth=-1
    for(const box of walls){const t=enter(from,dir,box);if(t!==null)depth=Math.max(depth,reach-t)}
    if(depth>-.5)near=true;else if(depth<-.6)near=false
    share+=((near?clamp((depth+.6)/.45,0,1):0)-share)*(1-Math.exp(-dt/.12))
  }
  return {
    walls,share:()=>share,
    // `muzzle` is given only while both hands have the weapon.
    follow(dt,muzzle){if(walls.length&&muzzle)step(dt,muzzle);else share*=Math.exp(-dt/.1);return share},
    reset(){share=0;near=false},
  }
}
