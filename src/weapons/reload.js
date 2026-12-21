// The support hand and the cells during a reload: the empty one drops, a new one
// comes from the belt and goes up into the well.
import {at,facing,glide,q,smooth,v} from './math.js'
import {palm} from './grips.js'

export function createReload({B,actor,guns,limbs,loader,sequence,holsters}){
  // The cell that falls is a copy; the weapon's own one comes back full.
  const spent=Object.fromEntries(Object.entries(guns).map(([kind,gun])=>{
    const o=gun.cell.root.clone();o.visible=false;actor.add(o);return [kind,o]
  }))
  const {state}=sequence;let fell=null
  function seat({root,base}){root.position.copy(base);root.quaternion.identity()}

  // left: how far the support hand is still on the weapon as the reload starts.
  // back: how far it has returned. Returns how far that hand is closed.
  function step(dt,P,Q,k,chest,left,back){
    const {reload}=sequence,{cell}=guns[state.kind],[drop,taken,under,seated]=k.load
    const way=v(0,-cell.travel,cell.deltaZ).multiplyScalar(1-glide(reload,under,seated)),holding=Q.clone().multiply(k.feed)
    // From the belt it swings out in front of the body, then up into the well.
    const go=glide(reload,taken,under),belt=loader.toward(loader.free,1)
    const from=at(B.HandL).add(v(.04,.06,.04).applyQuaternion(chest))
    const to=cell.grip.clone().add(way).applyQuaternion(Q).add(P).sub(palm.L.clone().applyQuaternion(holding))
    const bow=from.clone().lerp(to,.5).add(v(.14,-.04,.2).applyQuaternion(chest)),path=from.lerp(bow,go).lerp(bow.lerp(to,go),go)
    loader.solve(path,belt.slerp(holding,go),v(.45,-.8,.1),dt)
    loader.toward(loader.free,1-glide(go,0,.3))
    const hand=loader.toward(limbs.L.now,reload<taken?left:back)
    if(reload>taken&&reload<seated){
      // In the hand from the belt to the well, exact where it goes in.
      const rot=hand.clone().multiply(k.feed.clone().invert()),{root}=cell
      const held=cell.grip.clone().sub(cell.base).applyQuaternion(rot)
      const pos=palm.L.clone().applyQuaternion(hand).add(at(B.HandL)).sub(held)
      root.position.copy(root.parent.worldToLocal(pos));root.quaternion.copy(facing(root.parent).invert()).multiply(rot)
    }else seat(cell)
    cell.root.visible=reload<drop||reload>taken
    const onCell=smooth(reload,taken-.08,taken+.04)*(1-smooth(reload,seated,seated+.12))
    return Math.max(reload<taken?left:0,onCell,back)
  }
  // The empty cell drops out, tumbles and lies on the floor for a while.
  function discard(dt,Q,drop){
    const {root,cell}=guns[state.kind],{reload}=sequence
    if(reload>drop&&reload<drop+.2&&!fell){
      const p=root.localToWorld(cell.base.clone().add(v(0,-.03,0)))
      fell={o:spent[state.kind],p,v:v(-.15,-.4,0).applyQuaternion(Q),q:Q.clone(),t:0};fell.o.visible=true
    }
    if(fell&&(fell.t+=dt)>2.5)forget()
    if(!fell)return
    if(fell.p.y>.035||fell.v.y>0){
      fell.v.y-=9.81*dt;fell.p.addScaledVector(fell.v,dt)
      fell.q.premultiply(q().setFromAxisAngle(v(.8,0,.6),dt*5))
    }
    if(fell.p.y<=.035){
      fell.p.y=.035;fell.v.y=fell.v.y<-1.2?-.22*fell.v.y:0;fell.v.x*=.4;fell.v.z*=.4
      // Comes to lie on its flat side.
      const flank=v(1,0,0).applyQuaternion(fell.q),flat=q().setFromUnitVectors(flank,v(0,Math.sign(flank.y)||1,0))
      fell.q.premultiply(flat.slerp(q(),Math.exp(-dt/.05)))
    }
    holsters.place(fell.o,fell.p,fell.q)
  }
  function forget(){if(fell)fell.o.visible=false;fell=null}
  function reset(){forget();for(const {cell} of Object.values(guns)){cell.root.visible=true;seat(cell)}}
  return {step,discard,forget,reset}
}
