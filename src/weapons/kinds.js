// The two weapons as numbers: how each is held, carried, aimed, drawn, stowed
// and reloaded. Metres, seconds, degrees where `deg` is written.
import {axes,deg,q,turn,v} from './math.js'

// A hand in the frame of the gun it holds: its axes are palm side, fingers, index side.
const palmAt=(finger,across)=>{const z=across.clone().cross(finger);return axes(across.clone(),finger.clone(),z)}
// Knuckles a little above the wrist, as a raked grip puts them. `around`: the
// hand turned about the grip, as when it is taken from behind the shoulder.
const rear=(up,around=0)=>turn(0,deg(around),0).multiply(palmAt(v(0,Math.sin(deg(up)),Math.cos(deg(up))),v(-1,0,0)))
// The support hand lies under the handguard, or wraps the other hand.
function under(side,across){
  const c=Math.cos(deg(side)),s=Math.sin(deg(side)),y=deg(across)
  return palmAt(v(-c*Math.sin(y),-s*Math.sin(y),Math.cos(y)),v(-s,c,0))
}
function wrap(up){
  const finger=v(-.35,0,.94).normalize().multiplyScalar(Math.cos(deg(up))).add(v(0,Math.sin(deg(up)),0))
  return palmAt(finger,v(-.94,0,-.35))
}
// On a cell, in degrees: how far the fingers point up and to the right, and the
// palm turned about them, flat up at 0.
function scoop(up,right,roll){
  const finger=v(-Math.cos(deg(up))*Math.sin(deg(right)),Math.sin(deg(up)),Math.cos(deg(up))*Math.cos(deg(right)))
  return palmAt(finger,v(0,1,0).addScaledVector(finger,-finger.y).normalize().applyAxisAngle(finger,deg(roll)))
}
// An arm as its joints, in degrees: how high the upper arm points, how far out to
// the right from straight ahead, its roll, then elbow, forearm roll and the two
// ways of the wrist.
function rightArm(up,out,roll,elbow,fore,bend=0,tilt=0){
  const y=v(-Math.sin(deg(up))*Math.sin(deg(out)),-Math.cos(deg(up)),Math.sin(deg(up))*Math.cos(deg(out)))
  const x=y.clone().cross(v(0,1,0).addScaledVector(y,-y.y))
  const upper=axes(x,y,x.clone().cross(y)).multiply(turn(0,deg(roll),0))
  return {upper,elbow:deg(elbow),roll:deg(fore),bend:deg(bend),tilt:deg(tilt)}
}
// The other arm, from its reading: upper arm against the chest, then in degrees.
const armPose=(upper,elbow,fore,bend,tilt)=>
  ({upper:q().fromArray(upper).normalize(),elbow:deg(elbow),roll:deg(fore),bend:deg(bend),tilt:deg(tilt)})
// Resting with the weapon low, both have their feet side by side.
const atEase={L:[.12,.05,deg(8)],R:[-.12,-.05,deg(-14)]}

// takes: the captured gestures, by their names in data/weapons.json.
// grips: `rear`, `grab` and `front` turn the hands to the weapon: firing hand,
//   firing hand while the weapon is in its holder, support hand. `shift` moves the
//   support palm. blade: how far the trunk turns its support side ahead.
// draw: seconds into the gesture when the hand closes, its speed until then, when
//   both hands hold the weapon ready, and the speed with the weapon in hand.
//   swung: when its weight is off the support leg, if before it is ready.
// stow: when it is seated, the speed until then and after; when given, the seconds
//   into it when the weapon sets off and is in, and how it eases in.
// tempo: how far along the route it is at even moments, so the weapon swings up
//   and slows down as a weight does. The rifle barrel turns at one even pace in
//   the middle, as slow as the time allows.
// To the grip the arm goes over `raise`: reached at `raised`, left from `over` on.
// The route between the two, as parts of it: the weapon first slides by `slide`, in
//   the frame of its holder, until `slid`, the arm passes through `pass`, between
//   `leave` and `passed`, and from `join` on turns to the ready pose. `clear` is
//   where the muzzle is free of the body.
// both: the part of the route over which the support hand takes hold, from `meet`,
//   where the weapon comes over the shoulder. off: its way to and from the weapon.
//   close: how far its palm is from the grip, in metres, as it starts to close and once shut.
// load: seconds into the reload: cell let go, new one in hand at the belt, under
//   the well, seated.
// hold, ready, elbows: place of the weapon from the chest, its turn, and where the
//   elbows point. The same three for `run`, `rest` and `wall`.
//   Against a wall it stands almost upright beside the head, with the elbows down.
export const kinds={
  rifle:{
    takes:{draw:'rifle_draw',stow:'rifle_holster',aim:'rifle_aim',reload:'rifle_reload'},
    rear:rear(32),grab:rear(0,-75),front:under(45,8),shift:v(.004,.001,.10),blade:deg(-8),
    // Aiming: trunk lean and turn, head tilt and nod, pocket of the stock from the
    // shoulder, how far the weapon may shift to meet the eye.
    aimed:{
      elbow:v(1.2,-.3,0),lean:deg(19.5),turn:deg(-9.8),tilt:deg(21),nod:deg(9.2),at:v(.108,.06,.08),meet:.03,mag:v(0,-.03,.123),
      // Support foot ahead, the other one back and turned out, weight over the balls.
      pelvis:{pitch:deg(14),turn:deg(-6),ahead:-.035,drop:.034},feet:{L:[.13,.17,deg(4)],R:[-.14,-.17,deg(-32)]},
    },
    // Where the palms sit, off the marks of the weapon, and the fingers in degrees,
    // each closed until it touches: bend of the three joints and spread. Thumb:
    // in, across and its two joints. Off: the index along the frame, not firing.
    seat:{R:[[.8,-22.5,9.6],[8,-4,5]],L:[[-16,-9,-14],[7,-9,-18]]},
    fingers:{
      R:{
        Index:[-2,28,23,3],Off:[-2,5,3,11],Middle:[42,47,28,5],Ring:[47,41,14,-6],Little:[45,33,29,-12],Thumb:[1,-5,31,26],
      },
      L:{Index:[56,49,34,14],Middle:[61,57,29,8],Ring:[66,50,28,-3],Little:[84,17,10,-12],Thumb:[-12,-8,22,-8]},
    },
    beat:.143,
    run:{hold:v(.01,-.075,.235),ready:turn(deg(30),deg(48),deg(5)),elbows:v(-.16,-.9,-.2)},
    load:[.16,.74,1.28,1.46],cant:turn(-.276,.257,.31),lift:.05,feed:scoop(3,102,76),
    // At rest the weapon hangs low across the body. On guard the stock is already
    // in the shoulder and the muzzle down.
    rest:{hold:v(.035,-.19,.165),ready:turn(deg(38),deg(66),deg(27)),elbows:v(.7,-.7,-.1),feet:atEase},
    guard:{at:v(.043,-.022,.148),line:turn(deg(30),deg(17),deg(4.4))},
    draw:[.46,1.9,1.13,.62],swung:.98,stow:[.77,.74,1.8,0,.67,1],off:v(.05,-.09,0),
    tempo:[0,.004,.05,.151,.19,.219,.246,.274,.31,.344,.377,.41,.445,.486,.541,.652,.798,.915,.982,.998,1],heft:1,aim:2.7,
    hold:v(-.06,-.11,.275),elbows:{L:v(.4,-.8,.35),R:v(-.4,-.9,-.1)},ready:turn(.30,.63,0),
    slide:v(0,.047,-.07),slid:.284,pass:rightArm(14,116,-122,137,-10,-41,-16),leave:0,passed:.689,join:.249,clear:.6,
    raise:rightArm(68,82,-99,119,-57),raised:.691,over:.305,
    wall:{hold:v(-.115,.193,.228),ready:turn(deg(-102),deg(55.6),deg(6))},
    both:[.3,.56],close:[.012,.09],meet:armPose([-.075,.42,.885,.176],53,-58,38,-12),
    // On the back, from the chest.
    rack:[
      v(-.18,.34,-.11),
      axes(v(0,0,1),v(-.86,-.5,0),v(.5,-.86,0)).premultiply(turn(deg(9),0,0)).premultiply(turn(0,0,deg(15))),
    ],
  },
  pistol:{
    takes:{draw:'pistol_draw',stow:'pistol_holster',aim:'pistol_aim',reload:'pistol_reload'},
    rear:rear(11),grab:rear(18),front:wrap(18),shift:v(),blade:0,
    aimed:{
      lean:deg(23.8),turn:deg(-9.2),tilt:deg(-4),nod:deg(9.9),at:v(-.019,.071,.647),meet:.2,mag:v(0,-.06,-.016),
      pelvis:{pitch:deg(13),turn:deg(-6),ahead:-.03,drop:.03},feet:{L:[.17,.11,deg(8)],R:[-.17,-.11,deg(-16)]},
    },
    // The support hand closes over the firing one, both thumbs ahead along the frame.
    seat:{R:[[-1.4,-35.6,10.6],[5,-5,1]],L:[[-13,-32,-14],[0,9,-3]]},
    fingers:{
      R:{
        Index:[3,30,29,-14],Off:[1,23,7,-14],Middle:[60,31,19,9],Ring:[49,23,14,1],Little:[37,9,3,-5],Thumb:[-2,-38,33,27],
      },
      L:{Index:[52,46,6,14],Middle:[31,63,7,7],Ring:[51,24,16,-4],Little:[61,14,16,-12],Thumb:[-10,-14,31,26]},
    },
    beat:.237,
    run:{hold:v(-.10,-.15,.22),ready:turn(.3,-.1,0),elbows:v(.6,-.8,.1)},
    // In one hand on the run: lower and closer, and the share of the free swing
    // it follows, per metre of it: where it goes, and how far the muzzle tips up.
    alone:{hold:v(.015,-.035,-.03),swing:v(0,.12,.25),tip:.8},
    load:[.14,.64,1.1,1.24],cant:turn(-.078,.286,.372),lift:.04,feed:scoop(20,50,51),
    rest:{hold:v(-.062,-.187,.274),ready:turn(deg(32),deg(2),deg(12)),elbows:v(.7,-.7,-.1),feet:atEase},
    draw:[.40,1.6,1,1.18],stow:[.70,.95,1.6],off:v(.13,-.04,.02),
    tempo:[0,.057,.13,.208,.278,.343,.416,.509,.618,.731,.833,.922,1],heft:.45,aim:2.3,
    hold:v(-.014,-.05,.34),elbows:{L:v(-.13,-1.23,-.38),R:v(-.18,-.64,-.21)},ready:turn(deg(5.2),deg(13.3),0),
    slide:v(-.02,0,-.12),slid:.39,pass:rightArm(40,198,-148,119,41,27,10),leave:.20,passed:.62,join:.23,clear:.7,
    wall:{hold:v(-.103,.157,.194),ready:turn(deg(-78.4),deg(12.4),deg(1.6))},
    both:[.55,.9],meet:armPose([-.214,.106,.97,.049],104,6,36,11),
    // On the right thigh.
    rack:[v(-.126,-.105,-.045),turn(Math.PI/2,0,0)],
  },
}
