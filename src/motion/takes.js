// What a take is for is written in its name, and the names are keys of the data
// files. Every pattern the runtime looks for is here.
const mirror=' mirrored'
export const mirrored=name=>name.endsWith(mirror)
export const original=name=>name.replace(mirror,'')

export const named={
  // Played on demand, never found by the search.
  event:/ action_/,
  // Somebody waiting: drawn at random and played to the end.
  waiting:/ idle_(?!turn)/,
  // Standing still, the pose everything starts from.
  stand:/_A0?1_Stand/,
  // Walking or running sideways or across.
  sideways:/ (strafe_|diag(45|135)_|switch_)/,
  // Long stretches of one gait on a straight line. Those that run carry their speed in dm/s.
  long:/ long_(?!mb_(curve|aim))/,
  straightRun:/ long_mb_run(\d\d)_/,
  // Takes that are followed whole instead of being searched every few frames.
  whole:/ whole_| long_mb_| mb_(eight|arc)_| strafe_long_/,
  // A reversal at a run with real braking steps.
  pivot:/RunBackwardsTurnRunForward/,
  // Takes with one narrow use (see `reserved` in library.js).
  turnOnTheSpot:/ mb_turn_|CMU 69_/,
  turnAbout:/Back\w*Turn|TurnAround|TurnChange/,
  slowDown:/RunToWalk/,
  zigzag:/ mb_zigzag_/,
  changeSide:/ switch_/,
  // Turning steps, sampled for the rhythm of a foot in the air.
  turningStep:/ mb_turn_/,
  // Crouched and staying where she is.
  crouchedStill:/crouch_(pause|look)_/,
  crouchedWalk:/ 139_\d+ crouch_/,
}

// A search looks only at takes of the context asked for.
export const contextOf=name=>/ long_mb_aim/.test(name)?'aimed'
  :/ mb_aimturn_/.test(name)?'aimedTurn'
  :/crouch/.test(name)?'crouched':'calm'

// The kinds of event, as the takes name them.
export const events={
  jump:'jump_stand',runningJump:'jump_run',sideDodge:'evade_strafe',backDodge:'evade_back',
  slide:'slide_run',vault:'vault_wall',
}
