// The bare body: one smooth closed surface grown around the joints of the rig
// and skinned straight to them. Distances in metres, y up from the floor, the
// left side (+x) is authored and the right one mirrors it.
import {BufferAttribute,BufferGeometry,Color,Matrix4,MeshDepthMaterial,MeshStandardMaterial,RGBADepthPacking,SkinnedMesh,
  Vector3} from 'three'
import {flesh,neck as neckLine,rolls,spine} from './bones.js'

const floor=1.633,{abs,min,max,hypot,floor:down}=Math
const smin=(a,b,k)=>{const h=max(k-abs(a-b),0)/k;return min(a,b)-h*h*k*.25}
const step=x=>{const t=min(1,max(0,x));return t*t*(3-2*t)},ramp=(x,w)=>step((x+w)/(2*w))
const dot=(a,x,y,z)=>a[0]*x+a[1]*y+a[2]*z
const unit=(x,y,z)=>{const l=hypot(x,y,z);return [x/l,y/l,z/l]}
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]

function ellipsoid(cx,cy,cz,a,b,c){
  return (x,y,z)=>{
  x-=cx;y-=cy;z-=cz;const k=hypot(x/a,y/b,z/c),g=hypot(x/(a*a),y/(b*b),z/(c*c));return g<1e-9?-min(a,b,c):k*(k-1)/g
}
}
// A capsule with a different radius at each end.
function cone(A,B,r,s){
  const d=sub(B,A),l=dot(d,...d),rr=r-s,a2=l-rr*rr,i=1/l
  return (x,y,z)=>{
    x-=A[0];y-=A[1];z-=A[2]
    const t=dot(d,x,y,z),w=t-l,vx=x*l-d[0]*t,vy=y*l-d[1]*t,vz=z*l-d[2]*t,q=vx*vx+vy*vy+vz*vz,y2=t*t*l,z2=w*w*l,k=Math.sign(rr)*rr*rr*q
    if(Math.sign(w)*a2*z2>k)return Math.sqrt(q+z2)*i-s
    if(Math.sign(t)*a2*y2<k)return Math.sqrt(q+y2)*i-r
    return (Math.sqrt(q*a2*i)+t*rr)*i-r
  }
}
// Cross sections along an axis: [t, half width, front, back, centre u, centre w].
// `e` squares the section a little. u, w are the section axes.
function loft(rows,e=2,[O,T,U,W]=[[0,0,0],[0,1,0],[1,0,0],[0,0,1]]){
  // Without powers: m=1 is an ellipse, less is squarer, matched to |x|^e+|y|^e.
  const m=2**(4/e-1)-1,n=96,t0=rows[0][0],t1=rows.at(-1)[0],lut=new Float64Array((n+1)*5)
  const slope=(i,c)=>{const a=rows[max(0,i-1)],b=rows[min(rows.length-1,i+1)];return ((b[c]??0)-(a[c]??0))/(b[0]-a[0])}
  for(let i=0,k=0;i<=n;i++){
    const t=t0+(t1-t0)*i/n;while(k<rows.length-2&&t>rows[k+1][0])k++
    const h=rows[k+1][0]-rows[k][0],s=(t-rows[k][0])/h
    for(let c=1;c<6;c++){
      const p=rows[k][c]??0,q=rows[k+1][c]??0;lut[i*5+c-1]=p+s*s*(3-2*s)*(q-p)+h*s*(1-s)*((1-s)*slope(k,c)-s*slope(k+1,c))
    }
  }
  return (x,y,z)=>{
    x-=O[0];y-=O[1];z-=O[2]
    const t=dot(T,x,y,z),g=min(n-1e-6,max(0,(t-t0)/(t1-t0)*n)),i=down(g)*5,f=g-i/5,v=c=>lut[i+c]+(lut[i+5+c]-lut[i+c])*f
    const w=dot(W,x,y,z)-v(4),a=v(0),b=w>0?v(1):v(2),p=abs(dot(U,x,y,z)-v(3))/a,q=abs(w)/b
    const P=p*p,Q=q*q,k2=Math.sqrt(P*P+Q*Q+2*m*P*Q),k=Math.sqrt(k2),gp=p*(P+m*Q)/a,gq=q*(Q+m*P)/b
    const d=k<1e-3?-min(a,b):(k-1)*k*k2/Math.sqrt(gp*gp+gq*gq),over=max(t0-t,t-t1)
    return over>0?hypot(max(d,0),over):max(d,over)
  }
}

// Every joint of the left side and the trunk, from the bind pose itself.
function joints(rig){
  const at={},axis={},m=new Matrix4(),v=new Vector3()
  for(const [name,bone] of Object.entries(rig.bones)){
    const i=rig.skeleton.bones.indexOf(bone);if(i<0)continue
    m.copy(rig.skeleton.boneInverses[i]).invert();v.setFromMatrixPosition(m);at[name]=[v.x,v.y+floor,v.z]
    axis[name]=[0,1,2].map(c=>v.setFromMatrixColumn(m,c).normalize().toArray())
  }
  return {at,axis}
}

const digits=[['Index',.017,[.0092,.0086,.0079,.0068]],['Middle',.018,[.0094,.0088,.008,.0069]],['Ring',.018,[.009,.0084,.0077,.0066]],
  ['Little',.015,[.0081,.0074,.0068,.006]],['Thumb',.022,[.0145,.0118,.0105,.0085]]]
function shape(rig){
  const {at,axis}=joints(rig),S=at.UpperArmL,E=at.ForearmL,W=at.HandL,H=at.ThighL,K=at.ShinL,A=at.FootL
  const frame=(O,T)=>{const z=T[2],F=unit(-T[0]*z,-T[1]*z,1-z*z);return [O,T,cross(F,T),F]}
  const upper=unit(...sub(E,S)),fore=unit(...sub(W,E)),[,palmY,palmZ]=axis.HandL,out=axis.HandL[0].map(x=>-x)
  const inHand=(d,f,o)=>W.map((w,i)=>w+palmY[i]*d+palmZ[i]*f+out[i]*o)
  const all=(k,...f)=>(x,y,z)=>{let d=f[0](x,y,z);for(let i=1;i<f.length;i++)d=smin(d,f[i](x,y,z),k);return d}

  const torso=all(.035,loft([
    [.822,.045,.05,.055,0,-.012],[.85,.105,.072,.088,0,-.012],[.89,.148,.087,.105,0,-.012],[.935,.165,.094,.108,0,-.012],
      [.985,.160,.098,.097,0,-.01],
    [1.04,.144,.097,.084,0,-.006],[1.10,.133,.094,.079,0,-.004],[1.15,.134,.096,.083,0,-.006],[1.21,.143,.103,.093,0,-.009],
      [1.27,.153,.109,.102,0,-.012],
    [1.33,.160,.112,.107,0,-.014],[1.38,.162,.101,.105,0,-.017],[1.415,.148,.083,.094,0,-.02],[1.445,.107,.062,.077,0,-.022],
      [1.475,.066,.048,.058,0,-.022],[1.50,.04,.035,.04,0,-.02]],2.35),
    ellipsoid(.060,1.352,.048,.082,.062,.046),ellipsoid(.078,.893,-.075,.078,.078,.056),
    cone([.025,1.515,-.04],[.15,1.437,-.032],.026,.03))
  const neck=loft([[1.41,.064,.05,.055,0,-.024],[1.46,.057,.051,.055,0,-.02],[1.50,.053,.05,.053,0,-.014],[1.545,.053,.05,.054,0,-.008],
    [1.60,.05,.045,.05,0,-.006]])
  const skull=loft([[1.507,.014,.016,.02,0,.058],[1.514,.027,.03,.04,0,.045],[1.53,.042,.054,.05,0,.026],[1.553,.053,.072,.066,0,.008],
    [1.58,.061,.086,.088,0,-.006],[1.61,.067,.092,.1,0,-.01],[1.645,.073,.094,.107,0,-.012],
    [1.67,.070,.088,.1,0,-.014],[1.695,.05,.065,.075,0,-.016]],2.15)
  const face=all(.012,skull,ellipsoid(0,1.656,-.019,.0755,.094,.1),cone([0,1.638,.077],[0,1.598,.0895],.006,.0085),
    ellipsoid(.007,1.594,.081,.0095,.008,.010),ellipsoid(0,1.560,.067,.026,.0125,.0145),
      cone([.004,1.654,.074],[.044,1.650,.056],.0085,.0075),ellipsoid(0,1.526,.068,.019,.013,.014))
  const socket=ellipsoid(.033,1.630,.092,.024,.012,.018),ear=ellipsoid(.075,1.619,-.014,.0115,.029,.017)
  const head=(x,y,z)=>smin(-smin(-face(x,y,z),socket(x,y,z),.014),ear(x,y,z),.01)

  // One sleeve from shoulder to wrist along the bent line through the elbow.
  // Rows: metres past the shoulder, then past the elbow.
  const whole=unit(...sub(W,S)),F=frame(S,whole),
    bone=(J,d,rows)=>rows.map(([s,...r])=>{const c=J.map((x,i)=>x+d[i]*s-S[i]);return [dot(F[1],...c),...r,dot(F[2],...c),dot(F[3],...c)]})
  const arm=all(.024,
    loft([...bone(S,upper,[[-.02,.05,.05,.05],[.03,.054,.054,.054],[.08,.052,.054,.052],[.14,.047,.051,.048],[.2,.042,.047,.044],
      [.26,.040,.041,.042]]),
    ...bone(E,fore,[[0,.0405,.037,.040],[.05,.0435,.041,.041],[.11,.039,.039,.038],[.17,.030,.033,.032],[.22,.0225,.029,.028],
      [.25,.020,.0275,.027],[.27,.015,.022,.021]])],2,F),
    ellipsoid(S[0]+.010,S[1]-.016,S[2]+.002,.060,.066,.061),
      cone(E.map((x,i)=>x-[.003,-.004,.023][i]),E.map((x,i)=>x+fore[i]*.04-[0,0,.018][i]),.017,.015))
  const palm=all(.014,loft([[-.02,.018,.028,.027],[.004,.0185,.029,.028],[.03,.0155,.036,.034],[.06,.0145,.041,.0405],
    [.08,.0125,.0405,.041],[.094,.0085,.036,.0365]],2.5,[W,palmY,out,palmZ]),cone(inHand(.018,.012,-.009),at.Thumb02L,.0165,.0125))
  const finger=digits.map(([n,l,r])=>{
    const J=[1,2,3].map(i=>at[n+'0'+i+'L']),Y=[1,2,3].map(i=>axis[n+'0'+i+'L'][1]),tip=J[2].map((p,i)=>p+Y[2][i]*(l-.003)),
      root=n==='Thumb'?J[0]:J[0].map((p,i)=>p-Y[0][i]*.016),P=[root,J[1],J[2],tip]
    return {n,J,Y,d:all(.005,...[0,1,2].map(i=>cone(P[i],P[i+1],r[i],r[i+1])))}
  })
  const hand=(x,y,z)=>{const p=palm(x,y,z);let d=p;for(const f of finger)d=min(d,smin(p,f.d(x,y,z),f.n==='Thumb'?.012:.006));return d}

  // The leg follows hip, knee and ankle. Rows: height, side, front, back, then a shift.
  const line=(y,c)=>y>K[1]?K[c]+(H[c]-K[c])*(y-K[1])/(H[1]-K[1]):K[c]+(A[c]-K[c])*(K[1]-y)/(K[1]-A[1])
  const leg=all(.02,
    loft([[.08,.026,.028,.03,0,-.004],[.115,.033,.036,.038],[.16,.032,.034,.038],[.21,.037,.036,.045],[.27,.047,.040,.057],
      [.33,.0545,.043,.067],[.385,.055,.044,.067],[.43,.052,.044,.058],[.47,.0505,.047,.051],
    [.51,.0515,.050,.048],[.55,.0535,.053,.052],[.60,.060,.059,.058],[.67,.069,.069,.066],[.75,.078,.077,.075],[.82,.084,.082,.082],
      [.88,.084,.083,.085],[.94,.07,.07,.07]].map(([y,a,f,b,u=0,w=0])=>[y,a,f,b,line(y,0)+u,line(y,2)+w])),
    ellipsoid(K[0],K[1]+.006,K[2]+.034,.026,.033,.021),ellipsoid(A[0]+.029,A[1]-.006,A[2]-.004,.009,.013,.012),
      ellipsoid(A[0]-.028,A[1]+.004,A[2]+.003,.009,.013,.012))
  // Rows along z: half width, height above and depth below a centre line.
  const pad=loft([[-.100,.013,.013,.013,0,.032],[-.094,.023,.028,.026,0,.033],[-.078,.031,.049,.040,0,.036],[-.050,.0345,.066,.044,0,.038],
    [-.02,.0355,.066,.044,.001,.038],[.015,.0375,.052,.044,.003,.036],[.05,.0425,.036,.04,.004,.032],[.085,.0475,.024,.036,.003,.027],
    [.115,.0475,.017,.03,0,.023],[.140,.0435,.014,.026,-.003,.019],[.157,.034,.011,.022,-.006,.017],[.167,.018,.007,.015,-.008,.015]],2.4,
      [[A[0],0,0],[0,0,1],[1,0,0],[0,1,0]])
  const foot=(x,y,z)=>-smin(-pad(x,y,z),y,.006)
  const lower=(x,y,z)=>smin(leg(x,y,z),foot(x,y,z),.03)

  // Far groups are skipped by their boxes, which cannot change the result.
  const groups=[[torso,[0,.22,.80,1.56,-.15,.13],.03],[neck,[0,.07,1.40,1.61,-.09,.05],.03],[head,[0,.09,1.48,1.76,-.13,.12],.014],
    [arm,[.1,.5,.88,1.49,-.12,.07],.03],[hand,[.38,.54,.70,.96,-.06,.12],.016],[lower,[0,.21,-.01,.95,-.14,.18],.04]]
  const distance=(x,y,z)=>{
    x=abs(x);let d=1
    for(const [f,b,k] of groups){
      const q=hypot(max(b[0]-x,0,x-b[1]),max(b[2]-y,0,y-b[3]),max(b[4]-z,0,z-b[5]));if(q<d+k)d=smin(d,f(x,y,z),k)
    }
    return d
  }
  const thighSeam=unit(.5,-1,.2),elbow=unit(...upper.map((x,i)=>x+fore[i])),ankle=unit(0,-1,.35)
  // Signed metres across a seam, positive on the far side of the joint.
  const past=(n,J,x,y,z)=>dot(n,x-J[0],y-J[1],z-J[2])
  // Shares along a chain of bones: each one rules at its own place, and the
  // skin between two of them goes over evenly from one to the next.
  const chain=(first,{low,high,list},last)=>{
    const n=[[first,0],...list,[last,1]].map(([name,u])=>[name,low+u*(high-low)]);return y=>between(n,y)
  }
  const between=(n,u)=>{
    let i=0;while(i<n.length-2&&u>n[i+1][1])i++;const f=min(1,max(0,(u-n[i][1])/(n[i+1][1]-n[i][1])));return [[n[i][0],1-f],[n[i+1][0],f]]
  }
  const trunkAt=chain('Hips',spine,'Chest'),neckAt=chain('Chest',neckLine,'Head')
  const down=(A,B)=>{const d=sub(B,A),l=dot(d,...d);return (x,y,z)=>dot(d,x-A[0],y-A[1],z-A[2])/l}
  const limbs={UpperArm:[down(S,E),[...rolls.UpperArm,['UpperArm',.85]]],Forearm:[down(E,W),rolls.Forearm],
    Thigh:[down(H,K),[...rolls.Thigh,['Thigh',.85]]],Shin:[down(K,A),[['Shin',.15],...rolls.Shin]]}
  function weigh(x,y,z){
    const s=x<0?'R':'L',other=s==='L'?'R':'L',w={},ax=abs(x),add=(n,v)=>{if(v>1e-4)w[n]=(w[n]??0)+v}
    const spread=(limb,side,share)=>{
      if(share>1e-4){const [u,list]=limbs[limb];for(const [n,f] of between(list,u(ax,y,z)))add(n+side,share*f)}
    }
    const trunk=min(torso(ax,y,z),neck(ax,y,z),head(ax,y,z),lower(ax,y,z)),reach=min(arm(ax,y,z),hand(ax,y,z))
    const armG=smin(past(upper,S,ax,y,z)+.004,(trunk-reach)*.9,.02),a=ramp(armG,.055)
    const legG=a>.5?-.1:past(thighSeam,H,ax,y,z),l=(1-a)*ramp(legG,.06+.035*step((ax-.1)/.06)),core=1-a-l
    const headG=min(neck(ax,y,z),torso(ax,y,z))-head(ax,y,z),h=y>1.45?ramp(headG,.018):0
    add('Head',core*h)
    const blend={UpperArm:ramp(armG,.1),Thigh:(1-a)*ramp(legG,.11)}
    // Shoulder line and upper ribs go with the collarbone.
    const c=ramp(ax-.105,.06)*ramp(y-1.345,.07)
    for(const [n,f] of y>1.40?neckAt(y-6*ax*ax):trunkAt(y))add(n,core*(1-h)*(1-c)*f)
    add('Clavicle'+s,core*(1-h)*c)
    if(l>0){
      const own=ramp(ax,.03),k=ramp(past([0,-1,0],K,ax,y,z),.048),f=ramp(past(ankle,A,ax,y,z),.032),t=f*ramp(z-at.ToeL[2],.02)
      blend.Shin=ramp(past([0,-1,0],K,ax,y,z),.07)
      spread('Thigh',other,l*(1-own));spread('Thigh',s,l*own*(1-k));spread('Shin',s,l*own*k*(1-f));add('Foot'+s,l*own*k*(f-t))
      add('Toe'+s,l*own*k*t)
    }
    if(a>0){
      const e=ramp(past(elbow,E,ax,y,z),.04),r=ramp(past(palmY,W,ax,y,z),.028);blend.Forearm=ramp(past(elbow,E,ax,y,z),.06)
      blend.Hand=ramp(past(palmY,W,ax,y,z),.04);spread('UpperArm',s,a*(1-e));spread('Forearm',s,a*e*(1-r));let held=a*e*r
      if(r>.5){
        let best,d=1;for(const f of finger){const v=f.d(ax,y,z);if(v<d){d=v;best=f}}
        const g=best.J.map((J,i)=>ramp(past(best.Y[i],J,ax,y,z),.0065));g[0]*=ramp(palm(ax,y,z)-d+.004,.006)
        for(const [i,v] of g.entries()){const next=held*v;add(i?best.n+'0'+i+s:'Hand'+s,held-next);held=next}
        add(best.n+'03'+s,held)
      }else add('Hand'+s,held)
    }
    // Flesh bones are halfway through the bend: they count where the skin is too.
    for(const [n,f] of Object.entries(flesh)){
      const c=at[n+'L'],d=hypot(ax-c[0],y-c[1],z-c[2])/f.reach;if(d>=1)continue
      const b=blend[f.joint]??0,v=f.strength*(1-d*d)**2*4*b*(1-b)*step(ax/.05);for(const k in w)w[k]*=1-v;add(n+s,v)
    }
    const list=Object.entries(w).sort((p,q)=>q[1]-p[1]).slice(0,8),sum=list.reduce((t,e)=>t+e[1],0)
    return {list:list.map(([n,v])=>[n,v/sum]),limb:max(armG,legG),head:y>1.45?headG:-.1}
  }
  return {distance,weigh,at,planes:{knee:[[0,-1,0],K],ankle:[ankle,A],elbow:[elbow,E],wrist:[palmY,W]}}
}

// Surface nets on cells of three sizes. An edge belongs to the smallest cells
// around it, so the surface stays closed where the sizes meet.
const coarse=.014,fine=4,box=[[-.616,-.028,-.196],[88,128,28]]
const split=(x,y)=>x>.41&&y<.925?4:y<.12||y>1.5&&x<.11||y>.44&&y<.575&&x<.2||y>1.08&&y<1.22&&x>.26?2:1
export function grow(distance){
  const h=coarse/fine,[o,n]=box,nx=n[0]*fine+1,ny=n[1]*fine+1,key=(i,j,k)=>(k*ny+j)*nx+i
  const value=new Map,vertex=new Map,done=new Set,pos=[],index=[],cells=[]
  const at=(i,j,k)=>{
    const q=key(i,j,k);let v=value.get(q);if(v===undefined)value.set(q,v=distance(o[0]+i*h,o[1]+j*h,o[2]+k*h)||1e-9);return v
  }
  const size=(i,j)=>fine/split(abs(o[0]+(down(i/fine)+.5)*coarse),o[1]+(down(j/fine)+.5)*coarse)
  const near=(i,j,k,s,slack)=>abs(distance(o[0]+(i+s/2)*h,o[1]+(j+s/2)*h,o[2]+(k+s/2)*h))<s*h*slack
  const big=4
  for(let a=0;a<n[0];a+=big)for(let b=0;b<n[1];b+=big)for(let c=0;c<n[2];c+=big){
    if(!near(a*fine,b*fine,c*fine,big*fine,1.5))continue
    for(let i=a;i<a+big;i++)for(let j=b;j<b+big;j++)for(let k=c;k<c+big;k++){
      if(!near(i*fine,j*fine,k*fine,fine,1.5))continue
      const s=size(i*fine,j*fine)
      for(let u=0;u<fine;u+=s)for(let v=0;v<fine;v+=s)for(let w=0;w<fine;w+=s)
        if(s===fine||near(i*fine+u,j*fine+v,k*fine+w,s,1.5))cells.push([i*fine+u,j*fine+v,k*fine+w,s])
    }
  }
  const spot=(p,d,s,va,vb)=>{const q=[...p];q[d]+=s*va/(va-vb);return q}
  const edges=[];for(let d=0;d<3;d++)for(const u of [0,1])for(const v of [0,1]){const p=[0,0,0];p[(d+1)%3]=u;p[(d+2)%3]=v;edges.push([d,p])}
  const put=p=>pos.push(o[0]+p[0]*h,o[1]+p[1]*h,o[2]+p[2]*h)/3-1
  const crossings=[]
  for(const [i,j,k,s] of cells){
    let sum=[0,0,0],count=0
    for(const [d,p] of edges){
      const a=[i+p[0]*s,j+p[1]*s,k+p[2]*s],b=[...a];b[d]+=s;const va=at(...a),vb=at(...b);if(va<0===vb<0)continue
      const q=spot(a,d,s,va,vb);sum=sum.map((x,c)=>x+q[c]);count++;crossings.push([a,d,s,va,q])
    }
    if(count)vertex.set(key(i,j,k),put(sum.map(x=>x/count)))
  }
  for(const [a,d,s,va,q] of crossings){
    const id=key(...a)*3+d;if(done.has(id))continue
    const u=(d+1)%3,v=(d+2)%3,ring=[];let mine=true
    for(const [p,r] of [[-1,-1],[0,-1],[0,0],[-1,0]]){
      const c=[...a];c[u]+=p;c[v]+=r;c[d]+=s>>1;const t=size(c[0],c[1]);if(t<s){mine=false;break}
      const cell=key(...c.map(x=>down(x/t)*t));if(!vertex.has(cell))vertex.set(cell,put(q));ring.push(vertex.get(cell))
    }
    if(!mine)continue
    done.add(id);if(va>0)ring.reverse()
    const r=ring.filter((x,i)=>x!==ring[(i+3)%4]);if(r.length<3)continue
    const far=(x,y)=>hypot(pos[x*3]-pos[y*3],pos[x*3+1]-pos[y*3+1],pos[x*3+2]-pos[y*3+2])
    if(r.length===3)index.push(...r);else if(far(r[0],r[2])<far(r[1],r[3]))index.push(r[0],r[1],r[2],r[0],r[2],r[3])
    else index.push(r[0],r[1],r[3],r[1],r[2],r[3])
  }
  // Settle each point onto the surface itself and take the normal from it.
  const normal=new Float32Array(pos.length),e=.0012,T=[[1,-1,-1],[-1,-1,1],[-1,1,-1],[1,1,1]]
  const slope=(x,y,z,g)=>{
    g[0]=g[1]=g[2]=0;for(const t of T){const d=distance(x+t[0]*e,y+t[1]*e,z+t[2]*e);for(let c=0;c<3;c++)g[c]+=t[c]*d/(4*e)}
  }
  const g=[0,0,0]
  for(let i=0;i<pos.length;i+=3){
    slope(pos[i],pos[i+1],pos[i+2],g)
    const d=distance(pos[i],pos[i+1],pos[i+2])/max(.25,dot(g,...g)),cap=.5*h*size((pos[i]-o[0])/h,(pos[i+1]-o[1])/h),m=min(cap,max(-cap,d))
    for(let c=0;c<3;c++)pos[i+c]-=m*g[c]
    slope(pos[i],pos[i+1],pos[i+2],g);const l=hypot(...g)||1;for(let c=0;c<3;c++)normal[i+c]=g[c]/l
  }
  return {pos:Float32Array.from(pos),normal,index:Uint32Array.from(index)}
}

// Blended as rigid turns, not as averaged matrices: a joint folded past a
// right angle keeps its thickness. Plain blending flattens it like a hose.
const rigid=`
attribute vec4 skinIndexB,skinWeightB;
vec4 turnOf(mat4 m){
  float t=m[0][0]+m[1][1]+m[2][2];vec4 q;
  if(t>0.){float s=sqrt(t+1.)*2.;q=vec4((m[1][2]-m[2][1])/s,(m[2][0]-m[0][2])/s,(m[0][1]-m[1][0])/s,.25*s);}
  else if(m[0][0]>m[1][1]&&m[0][0]>m[2][2]){
    float s=sqrt(1.+m[0][0]-m[1][1]-m[2][2])*2.;
    q=vec4(.25*s,(m[1][0]+m[0][1])/s,(m[2][0]+m[0][2])/s,(m[1][2]-m[2][1])/s);
  }else if(m[1][1]>m[2][2]){
    float s=sqrt(1.+m[1][1]-m[0][0]-m[2][2])*2.;
    q=vec4((m[1][0]+m[0][1])/s,.25*s,(m[2][1]+m[1][2])/s,(m[2][0]-m[0][2])/s);
  }else{float s=sqrt(1.+m[2][2]-m[0][0]-m[1][1])*2.;q=vec4((m[2][0]+m[0][2])/s,(m[2][1]+m[1][2])/s,.25*s,(m[0][1]-m[1][0])/s);}
  return q;
}
void gather(mat4 m,float w,vec4 first,inout vec4 r,inout vec4 d){
  vec4 q=turnOf(m);if(dot(q,first)<0.)w=-w;vec3 t=m[3].xyz;
  r+=w*q;d+=w*.5*vec4(q.w*t+cross(t,q.xyz),-dot(t,q.xyz));
}
mat4 gathered(vec4 r,vec4 d){
  float l=length(r);r/=l;d/=l;vec3 a=r.xyz,t=2.*(r.w*d.xyz-d.w*a+cross(a,d.xyz));
  vec3 x=vec3(1.-2.*(a.y*a.y+a.z*a.z),2.*(a.x*a.y+r.w*a.z),2.*(a.x*a.z-r.w*a.y));
  vec3 y=vec3(2.*(a.x*a.y-r.w*a.z),1.-2.*(a.x*a.x+a.z*a.z),2.*(a.y*a.z+r.w*a.x));
  return mat4(vec4(x,0.),vec4(y,0.),vec4(cross(x,y),0.),vec4(t,1.));
}`
const blend=`#include <skinbase_vertex>
vec4 dqr=vec4(0.),dqd=vec4(0.),lead=turnOf(boneMatX);
gather(boneMatX,skinWeight.x,lead,dqr,dqd);
gather(boneMatY,skinWeight.y,lead,dqr,dqd);
gather(boneMatZ,skinWeight.z,lead,dqr,dqd);
gather(boneMatW,skinWeight.w,lead,dqr,dqd);
for(int i=0;i<4;i++)if(skinWeightB[i]>0.)gather(getBoneMatrix(skinIndexB[i]),skinWeightB[i],lead,dqr,dqd);
// three sums these over the first four weights alone, and what is missing from one pulls the skin towards the origin of the mesh.
boneMatX=boneMatY=boneMatZ=boneMatW=gathered(dqr,dqd)*(1./dot(skinWeight,vec4(1.)));`
const bend=s=>{
  s.vertexShader=s.vertexShader.replace('#include <skinning_pars_vertex>',
    '#include <skinning_pars_vertex>'+rigid).replace('#include <skinbase_vertex>',blend)
}

// Trunk: hips, waist, chest, neck, head. Limbs from the body outwards.
const tones={trunk:['#85847f','#a09e97','#8d908f','#a8a59c','#bab7ae'],right:['#b27650','#c8966d','#a3674a','#bd9476'],
  left:['#4f7d9b','#76a0b7','#456f8b','#86a7b8']}
function paint({planes,at}){
  const f=x=>x.toFixed(5),v=a=>`vec3(${a.map(f)})`,rgb=c=>v(new Color(c).toArray()),cut=([n,J])=>`dot(${v(n)},at-${v(J)})`
  const pick=(name,list)=>`vec3 ${name}(float k){return ${list.slice(0,-1).map((c,i)=>`k<${i}.5?${rgb(c)}:`).join('')}${rgb(list.at(-1))};}`
  const knuckle=planes.wrist[1].map((x,i)=>x+planes.wrist[0][i]*.09)
  return s=>{
    bend(s)
    s.vertexShader=s.vertexShader.replace('#include <common>',
      '#include <common>\nattribute vec2 seam;varying vec2 vSeam;varying vec3 vBind;').replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvSeam=seam;vBind=position+vec3(0.,1.633,0.);')
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
varying vec2 vSeam;varying vec3 vBind;
${pick('trunkTone',tones.trunk)}${pick('warmTone',tones.right)}${pick('coolTone',tones.left)}
float edge=1.;void seamAt(float d){edge=min(edge,abs(d));}`).replace('#include <color_fragment>',`#include <color_fragment>
vec3 at=vec3(abs(vBind.x),vBind.yz),tone;float k=0.;seamAt(vSeam.x);
if(vSeam.x<0.){
  float a=at.y-${f(at.Spine[1])},b=at.y-${f(at.Chest[1])},c=at.y-${f(at.Neck[1])}-6.*at.x*at.x,d=vSeam.y;
  k=d>0.?4.:c>0.?3.:b>0.?2.:a>0.?1.:0.;if(d<0.){seamAt(a);seamAt(b);seamAt(c);}if(c>0.)seamAt(d);tone=trunkTone(k);
}else{
  float a,b,c;if(at.x<.3&&at.y<1.05){a=${cut(planes.knee)};b=${cut(planes.ankle)};c=b>0.?at.z-${f(at.ToeL[2])}:-1.;}
  else{a=${cut(planes.elbow)};b=${cut(planes.wrist)};c=${cut([planes.wrist[0],knuckle])};}
  seamAt(a);seamAt(b);seamAt(c);k=step(0.,a)+step(0.,b)+step(0.,c);tone=vBind.x<0.?warmTone(k):coolTone(k);
}
float soft=length(fwidth(vBind));diffuseColor.rgb=mix(vec3(.018,.022,.025),tone,smoothstep(.0022,.0022+soft,edge));`)
  }
}

// Names on screen: bone, name, then whether it exists on both sides, or for
// the trunk how far up the part its middle is.
export const names=[['Head','Head',0,.25],['Neck','Neck',0,.04],['Chest','Chest',0,.08],['Spine','Waist',0,.09],['Hips','Hips',0,.10],
  ['UpperArm','Shoulder',1],['Forearm','Elbow',1],['Hand','Wrist',1],['Middle01','Fingers',1],['Thigh','Thigh',1],['Shin','Knee',1],
    ['Foot','Ankle',1],['Toe','Toes',1]]

export function createBase(rig){
  const body=shape(rig),{pos,normal,index}=grow(body.distance),n=pos.length/3
  const joint=[0,1].map(()=>new Uint16Array(n*4)),weight=[0,1].map(()=>new Float32Array(n*4)),seam=new Float32Array(n*2),
    order=Object.fromEntries(Object.entries(rig.bones).map(([k,b])=>[k,rig.skeleton.bones.indexOf(b)]))
  for(let i=0;i<n;i++){
    const w=body.weigh(pos[i*3],pos[i*3+1],pos[i*3+2]);seam[i*2]=w.limb;seam[i*2+1]=w.head
    for(const [k,[name,v]] of w.list.entries()){joint[k>>2][i*4+k%4]=order[name];weight[k>>2][i*4+k%4]=v}
    pos[i*3+1]-=floor
  }
  const geometry=new BufferGeometry(),set=(k,a,s)=>geometry.setAttribute(k,new BufferAttribute(a,s))
  set('position',pos,3);set('normal',normal,3);set('skinIndex',joint[0],4);set('skinWeight',weight[0],4);set('skinIndexB',joint[1],4)
  set('skinWeightB',weight[1],4);set('seam',seam,2);geometry.setIndex(new BufferAttribute(index,1))
  const material=new MeshStandardMaterial({name:'Mannequin',roughness:.78}),depth=new MeshDepthMaterial({depthPacking:RGBADepthPacking})
  material.onBeforeCompile=paint(body);depth.onBeforeCompile=bend
  const mesh=new SkinnedMesh(geometry,material);mesh.name='Mannequin';mesh.customDepthMaterial=depth;mesh.frustumCulled=false
  rig.model.add(mesh);mesh.bind(rig.skeleton,new Matrix4())
  // Fingers at rest curl more towards the little one.
  for(const [s,k] of [['L',-1],['R',1]])for(const [name,...turn] of [['Index',12,22,14],['Middle',17,27,17],['Ring',21,31,19],
    ['Little',25,33,20],['Thumb',2,8,12]])turn.forEach((a,i)=>rig.bones[name+'0'+(i+1)+s].rotateZ(k*a*Math.PI/180))
  return mesh
}
