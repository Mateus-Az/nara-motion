// Keeps the character out of boxes while she is steered by hand. Two steps: the
// command loses its part into a face early enough for her to brake on her own,
// then whatever still carries her in (a dodge, a jump) is stopped at the face.
export const clearance=.5
const braking=2.5 // m/s² she sheds on her own when the command is cut, with a step to spare

// From the nearest point of the box to her centre, as a unit normal and a distance.
function away(box,{x,z}){
  const dx=x-box.x,dz=z-box.z,hx=box.width/2,hz=box.depth/2
  const nx=dx-Math.min(hx,Math.max(-hx,dx)),nz=dz-Math.min(hz,Math.max(-hz,dz)),distance=Math.hypot(nx,nz)
  if(distance)return {x:nx/distance,z:nz/distance,distance}
  const deepX=Math.abs(dx)-hx,deepZ=Math.abs(dz)-hz
  return deepX>deepZ?{x:Math.sign(dx)||1,z:0,distance:deepX}:{x:0,z:Math.sign(dz)||1,distance:deepZ}
}

// The command with its speed into the boxes limited; along a face it is untouched.
export function brake(command,at,boxes){
  let {x,z}=command
  for(const box of boxes){
    const n=away(box,at),into=-(x*n.x+z*n.z),room=n.distance-clearance-.05
    const most=Math.sqrt(2*braking*Math.max(0,room)),cut=into-(most<.6?0:most) // slower than a slow walk she would shuffle
    if(into>0&&cut>0){x+=n.x*cut;z+=n.z*cut}
  }
  return {...command,x,z}
}

// How far to move her so her centre keeps its clearance.
export function push(at,boxes){
  const moved={x:0,z:0}
  for(const box of boxes){
    const n=away(box,{x:at.x+moved.x,z:at.z+moved.z}),short=clearance-n.distance
    if(short>0){moved.x+=n.x*short;moved.z+=n.z*short}
  }
  return moved
}
