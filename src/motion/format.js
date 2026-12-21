// One row of the data is one frame at 60 Hz, `width` numbers:
//   the local quaternion (x y z w) of each of these bones, then at `body`:
//   0-2 pelvis position (m) in the floor frame that moves along with the body
//   3-4 velocity over the floor (m/s) to the left and ahead, in that frame
//   5   yaw rate (rad/s)     6-7 whether the left and the right foot bear weight
// The upper arm is kept against the chest: where it points matters more than
// what the collarbone did to get it there (`rig.catch` hangs it back).
export const bones=[['Hips'],['Spine','Hips'],['Chest','Spine'],['Neck','Chest'],['Head','Neck'],
  ...['L','R'].flatMap(s=>[['Thigh'+s,'Hips'],['Shin'+s,'Thigh'+s],['Foot'+s,'Shin'+s],
    ['Clavicle'+s,'Chest'],['UpperArm'+s,'Chest'],['Forearm'+s,'UpperArm'+s],['Hand'+s,'Forearm'+s]])]
export const body=bones.length*4,width=body+8,hz=60

// The rig hangs this far above the floor (m); the pelvis position is given from there.
export const rigHeight=1.633

// What the search compares, worked out from each row, in the heading frame of the body:
//   0-5   where the feet are, left then right      6-11  how they move over the floor
//   12-14 how the pelvis moves                     15-20 the path (x z) at each horizon
//   21-26 the facing (sin cos) at each horizon
export const featureCount=27
// How far ahead path and facing are compared, in frames.
export const horizon=[20,40,60]

// Leg length eased into full extension. A hard stop makes the knee snap,
// because its angle changes infinitely fast there. `own`: how long the leg was
// in the capture. A person does straighten it, so that much is never taken away.
export function reach(d,leg,own=0){
  const soft=Math.max(.965*leg,Math.min(own,.996*leg)),room=.999*leg-soft
  return d<soft?d:soft+room*(1-Math.exp((soft-d)/room))
}
