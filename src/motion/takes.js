// What a take is for is written in its name, and the names are keys of the data
// files. Every pattern the runtime looks for is here.
const mirror=' espelhado'
export const mirrored=name=>name.endsWith(mirror)
export const original=name=>name.replace(mirror,'')

export const named={
  // Played on demand, never found by the search.
  event:/ acao_/,
  // Somebody waiting: drawn at random and played to the end.
  waiting:/ idle_(?!turn)/,
  // Standing still, the pose everything starts from.
  stand:/_A0?1_Stand/,
  // Walking or running sideways or across.
  sideways:/ (lado_|diag(45|135)_|troca_)/,
  // Long stretches of one gait on a straight line. Those that run carry their speed in dm/s.
  long:/ longo_(?!mb_(curva|mira))/,
  straightRun:/ longo_mb_corre(\d\d)_/,
  // Takes that are followed whole instead of being searched every few frames.
  whole:/ inteira_| longo_mb_| mb_(oito|arco)_/,
  // A reversal at a run with real braking steps.
  pivot:/RunBackwardsTurnRunForward/,
  // Takes with one narrow use (see `reserved` in library.js).
  turnOnTheSpot:/ mb_vira_|CMU 69_/,
  turnAbout:/Back\w*Turn|TurnAround|TurnChange/,
  slowDown:/RunToWalk/,
  zigzag:/ mb_zigue_/,
  // Turning steps, sampled for the rhythm of a foot in the air.
  turningStep:/ mb_vira_/,
  // Crouched and staying where she is.
  crouchedStill:/agacha_(pausa|olha)_/,
  crouchedWalk:/ 139_\d+ agacha_/,
}

// A search looks only at takes of the context asked for.
export const contextOf=name=>/ longo_mb_mira/.test(name)?'aimed'
  :/ mb_miravira_/.test(name)?'aimedTurn'
  :/agacha/.test(name)?'crouched':'calm'

// The kinds of event, as the takes name them.
export const events={
  jump:'salto_parado',runningJump:'salto_corre',sideDodge:'esquiva_lado',backDodge:'esquiva_tras',
  slide:'deslize_corre',vault:'transpor_muro',
}
