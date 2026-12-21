// Small functions shared by the whole movement code.
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
// An angle in radians brought into -pi..pi.
export const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
// How much of the way a first-order lag of time constant t goes in dt seconds.
export const lag=(dt,t)=>1-Math.exp(-dt/t)

// Critically damped spring towards a goal, in closed form, so the frame rate
// does not change it. `s` is {x,v}; `half` is its half-life in seconds.
export function settle(s,goal,half,dt){
  const y=2*Math.LN2/half,j=s.v+(s.x-goal)*y,e=Math.exp(-y*dt)
  s.x=goal+e*(s.x-goal+j*dt);s.v=e*(s.v-j*y*dt)
}

// The same spring on a vector, towards zero: an offset fades from its own value
// and velocity, so neither the pose nor its speed steps when the source changes.
export function fade(x,v,half,dt){
  const y=2*Math.LN2/half,e=Math.exp(-y*dt)
  for(const k of ['x','y','z']){const j=v[k]+x[k]*y;x[k]=e*(x[k]+j*dt);v[k]=e*(v[k]-j*y*dt)}
}
