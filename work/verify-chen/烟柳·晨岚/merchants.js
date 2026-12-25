import * as T from 'three'
import {group, joint, makeFace, palette, surface} from './traveler.js'
import {stalls} from './stalls.js'
import {sleeve, vessel} from './marketHands.js'

const {sin, cos, PI, abs, max, min, sqrt} = Math
const {smoothstep, clamp, lerp} = T.MathUtils
const circle = 2 * PI
const people = {
  bao:    {name:'蒸笼铺掌柜', skin:0xcd9571, cloth:0x456377, sash:0x74432b, apron:0xe4cca2, width:1.18, height:1.014, cap:0x39312e, beard:0x412f23},
  tea:    {name:'柳桥茶娘', skin:0xe4b294, cloth:0x80a297, sash:0x844237, apron:0x435a61, width:.96, height:.958, flower:0xf5c988},
  china:  {name:'窑口老师傅', skin:0xb88667, cloth:0x916542, sash:0x304447, apron:0x435555, width:1.12, height:.989, cap:0x35404a, beard:0x8e887b},
  spring: {name:'春水茶博士', skin:0xdca481, cloth:0x546959, sash:0x9e6b38, apron:0xceb788, width:1.04, height:1.025, cap:0x62513c},
  pot:    {name:'青瓷铺掌柜', skin:0xd19a7f, cloth:0x984f42, sash:0x574331, apron:0xcaa87b, width:1.02, height:.969, flower:0xdcb0a4},
  bun:    {name:'桂花点心娘', skin:0xca906e, cloth:0x775662, sash:0x3c4657, apron:0xe5d2ae, width:1.09, height:.94, scarf:0x667683}
}

// Keep the same head silhouette at a distance. Represent the recessed eyes,
// nose and jaw in one patch once the face occupies only a few pixels.
export function streetPortrait(parent, mats, p) {
  const close=group(parent), far=group(parent)
  const blink=makeFace(close,mats,p)
  const face=surface(far,'远处面容',mats.skin)
  const rows=[[1.711,.021,.025],[1.68,.068,.073],[1.631,.081,.086],
    [1.608,.079,.084],[1.585,.077,.089],[1.552,.067,.078],[1.521,.043,.064],[1.504,.011,.043]]
  face.grid(16,rows.length-1,(u,v,i,j)=>{
    const [y,w,d]=rows[j],a=u*circle
    const front=max(0,-cos(a))
    const shade=1-.32*(j===3)*front-.24*(j>5)+.07*(j===4)*front
    return [w*sin(a),y,d*cos(a)-.008-.019*front**9*(j===4),p.skin,shade]
  },{loop:true})
  face.finish()
  headdress(parent,p,mats)
  return (distance,time,mouth,gazeX,gazeY)=>{
    close.visible=distance<(close.visible ? 22 : 20)
    far.visible=!close.visible
    if(close.visible)blink(time,mouth,gazeX,gazeY)
  }
}

export function headdress(parent, p, materials) {
  const hair = surface(parent, '鬓发与头巾', materials.silk)
  const grey = p.faceAge === 'old'
  const ink = grey ? 0x554f48 : 0x271f1c
  hair.grid(40, 14, (u,v) => {
    const a = circle * u
    const angle = v * (1.14 + 1.14 * smoothstep(cos(a), -.78, .61) + .085 * cos(3*a))
    const r = sin(angle) * (1 + .015 * sin(18*a + 5*v))
    return [.088*r*sin(a), 1.617 + .121*cos(angle), .007 + .112*r*cos(a), ink, 1+.23*sin(26*a+v)]
  }, {loop:true})
  const trim = 0xc4a468
  for (const s of [-1,1]) {
    hair.cord([[s*.037,1.682,-.076],[s*.071,1.645,-.058],[s*.076,1.601,-.038],[s*.075,1.58,-.033]],
      t => .013*(1-t)+.0009, ink, 6, 9)
    if (p.beard) {
      for(let i=0;i<7;i++){
        const tone= i%3 ? p.beard : grey ? 0xaca18b : 0x4c382a
        const x=.032+.0017*i
        const tip=grey?1.513:1.542
        hair.cord([[s*(.0015+.0006*i),1.569+.0008*i,-.103],[s*.015,1.569+.0007*i,-.102],
          [s*.027,1.562+.00085*i,-.096],[s*x,1.551+.00074*i,-.088],
          [s*(x+.004),tip+.002*sin(i*2),-.086]],t=>.0026*(1-t*t)+.00021,tone,5,9)
      }
    }else{
      hair.cord([[s*.058,1.672,-.055],[s*.075,1.63,-.047],[s*.076,1.605,-.043],
        [s*.073,1.569,-.048],[s*.077,1.54,-.061]],t=>.0032*(1-t)+.0002,ink,5,11)
    }
  }
  if (p.beard) {
    const length=grey ? .107 : .031
    for (let i=-10;i<=10;i++) {
      const x=.00287*i, edge=abs(i)/10
      const tone=i%3 ? p.beard : grey ? 0x70685c : 0x473025
      hair.cord([[x,1.542-.01*edge+.003*cos(i*4),-.093+6*x*x],[x*1.11,1.523,-.097+6*x*x],
        [x*.85,1.505-.32*length,-.089+.004*cos(i*21)],
        [x*.47,1.504-length+.022*edge+.008*sin(5*i),-.073-.009*cos(i)]],
        t=>.0044*sin(PI*(.1+.9*t))**.62+.00019,tone,5,9)
    }
  }
  if (p.cap || p.scarf) {
    const fabric=p.cap || p.scarf
    const tied=Boolean(p.scarf||p.carry==='pole'||p.beard)
    const binding=p.scarf ? 0xd8c69e : tied ? fabric : 0x303536
    if(!tied){
      hair.loft([[1.754,.003,.004],[1.749,.058,.065],[1.734,.074,.094],[1.69,.089,.114],
        [1.66,.09,.11]],fabric,32)
      hair.oval(0,1.758,.037,.046,.031,.042,ink)
    }else {
      hair.oval(0,1.728,.053,.056,.047,.056,ink,20,12)
      if(!p.scarf) hair.loft([[1.737,.034,.042,.008],[1.72,.075,.091,.003],
        [1.7,.092,.112],[1.673,.09,.11]],fabric,30)
      hair.loft([[1.75,.055,.056,.053],[1.744,.06,.061,.053],[1.736,.058,.062,.053]],binding,22)
      if(p.scarf)hair.loft([[1.777,.006,.009,.037],[1.768,.05,.064,.037],
        [1.728,.085,.109,.021],[1.669,.097,.116,.009]],fabric,30)
    }
    for (let layer=0;layer<(tied ? 3 : 1);layer++){
      hair.grid(40,6,(u,v)=>{
        const a=circle*u
        const sweep=.017*sin(a+layer*2.8)+.006*cos(2*a-.5)
        const y=1.659+.014*layer+.032*v+.007*cos(a)+(tied ? .63*sweep : 0)
        const r=.99+.029*sin(PI*v)+layer*.014-.03*v
        return [.092*r*sin(a),y,.003+.114*r*cos(a),binding,.64+.39*sin(PI*v)+.093*cos(a*4)]
      },{loop:true})
    }
    if(!tied){
      hair.loft([[1.659,.093,.115],[1.655,.093,.116]],p.sash,30)
      hair.oval(0,1.666,-.114,.009,.011,.004,trim)
    }
    hair.oval(0,1.673,.127,.039,.026,.026,binding)
    for (const s of [-1,1]) {
      hair.grid(6,10,(u,v)=>{
        const x=s*(.013+.038*sin(2.28*v))+.036*(u-.5)
        return [x,1.677-v*(.146+.019*s)+.015*u,.124+.018*sin(3.1*v)+.006*cos(u*8),
          fabric,.89+.16*sin(u*7+v)]
      })
    }
  } else {
    const high=p.faceSeed%2===1
    const lift=high ? .022 : -.015
    hair.oval(0,1.691+lift,.074,.068,.067,.069,ink,26,15)
    for(let k=0;k<5;k++){
      hair.cord([[-.03,1.662,.079],[-.063+.002*k,1.709+lift,.081],
        [-.014,1.752+.004*k+lift,.068],[.049,1.742+lift,.072-.005*k],
        [.069,1.69+lift,.078],[.011,1.667+lift,.128]],t=>.011+.006*sin(t*PI),k%2 ? 0x352923 : ink,7,20)
    }
    hair.cord([[-.108,1.68+lift,.086],[.118,1.743+lift,.042]],.0032,trim)
    for(const s of [-1,1]){
      for(let i=0;i<3;i++)hair.cord([[s*.004,1.687+i*.005,-.078],
        [s*(.067+.004*i),1.662+.006*i,-.045],[s*(.085-.003*i),1.653+.008*i,.016],
        [s*.058,1.672+.009*i,.084],[0,1.694+lift,.106]],
        t=>.008*sin(t*PI)+.001,i===1 ? 0x392b23 : ink,7,15)
      hair.cord([[s*.081,1.59,-.009],[s*.083,1.563,-.01]],.0015,trim)
      hair.oval(s*.083,1.56,-.011,.005,.009,.005,0xc5cdb9)
    }
    // A cupped blossom faces out at each temple. Curve the larger flower
    // around the bun so its petals show from the street behind the wearer.
    for(const [x,y,z,r] of [[.089,1.718+lift,.035,.018],[.107,1.692+lift,.048,.01],[-.086,1.675+lift,.078,.013]]){
      const sign=Math.sign(x)
      for(let i=0;i<5;i++){
        const a=circle*i/5+.25*p.faceSeed
        hair.grid(4,5,(u,v)=>{
          const width=r*(2*u-1)*.94*sin(PI*v)**.64
          const span=r*2.04*v
          const across=span*sin(a)+width*cos(a)
          const depth=r*(.68*v*v+.19*sin(PI*v)-.23*sin(PI*u))
          return [x+sign*(.71*across+.7*depth),y+span*cos(a)-width*sin(a),
            z+.7*across-.71*depth,p.flower,.66+.53*v+.11*sin(PI*u)]
        })
      }
      hair.oval(x+sign*r*.23,y,z-r*.31,r*.55,r*.55,r*.5,trim,8,5)
    }
    hair.cord([[.089,1.704+lift,.043],[.073,1.7+lift,.109],
      [.025,1.673+lift,.141],[-.04,1.669+lift,.133],[-.085,1.673+lift,.081]],.0025,trim,5,14)
    for(let i=0;i<5;i++){
      const t=(i-2)*.5
      hair.oval(.064*t,1.668+lift+.014*t+.012*t*t,.144-.026*t*t,.006,.007,.006,
        i%2 ? p.flower : 0xd3c8a2,7,4)
    }
    hair.cord([[.101,1.708+lift,.041],[.103,1.645,.038]],.00135,trim)
    hair.oval(.103,1.642,.038,.004,.008,.004,0x9bb6a4)
  }
  hair.finish()
}

function apron(root, p, mats) {
  const skirt = surface(root, '长衫与围裙', mats.brocade)
  for (const s of [-1,1]) {
    skirt.loft([[.56,.085,.093],[.28,.077,.074],[.13,.054,.06],[.065,.061,.067]],0x383737,14,s*.109)
    skirt.oval(.109*s,.06,-.044,.069,.058,.147,0x282627)
  }
  skirt.grid(38,12,(u,v) => {
    const a = circle*u
    const fold = sin(12*a-v*2.1)+.53*cos(7*a+v)
    const w = .164+.084*v+.014*fold*v
    return [w*sin(a),1.06-.797*v+.01*fold*v,.81*w*cos(a),p.cap ? 0x454a4a : p.sash,.79+.115*fold]
  }, {loop:true})
  skirt.grid(27,16,(u,v,i,j) => {
    const a = (u-.5)*2.51
    const r = .185 + .07*v + .009*sin(5*a+v)
    return [r*sin(a),1.063-v*(.621+.009*cos(6*a)), -.89*r*cos(a)-.008, j===15?p.sash:p.apron,.89+.08*sin(8*a)]
  })
  skirt.loft([[1.104,.171,.148],[1.085,.178,.152],[1.014,.181,.15],[1.009,.177,.145]],p.sash,32)
  skirt.oval(-.12,1.056,-.109,.032,.025,.023,p.apron)
  skirt.finish()
}

function bib(coat, p, chest) {
  // The upper edge hangs between the two apron ties. The bottom tucks
  // under the belt, close to the spine pivot when the seller leans forward.
  const linen=p.cap ? 0xcda978 : 0xdec999
  for(const side of [-1,1]){
    const path=[[1.345,.078,.1],[1.417,.073,.092],[1.459,.08,.051],[1.469,.079,-.004],
      [1.45,.082,-.069],[1.406,.092,-.108],[1.35,.087,-.134],[1.295,.092,-.128]]
    coat.grid(5,path.length-1,(u,v,i,j)=>{
      const [y,x,z]=path[j]
      const fold=.0028*sin(PI*u)
      return [side*(x+.024*(u-.5)),y+.004*sin(PI*v),z-fold,
        i===1 ? linen : p.apron,i===0||i===5 ? .66 : .97,.31+.08*u,.11+.38*v]
    })
  }
  const cuts=[0,.022,.047,.068,.093,.16,.29,.44,.59,.73,.88,1]
  coat.grid(24,cuts.length-1,(u,_,i,j)=>{
    const v=cuts[j], side=2*u-1
    const width=.103+.049*smoothstep(v,.18,.97)
    const [x,y,z]=chest(side*width,4.15+4.22*v)
    const fold=sin(7*PI*u-1.8*v)+.45*cos(14*PI*u+3*v)
    const lip=(.025+.004*fold+.003*(j===2))*(1-.65*smoothstep(v,.66,1))
    const trim=j===1||i===1||i===23 ? p.sash : j===3 ? linen : p.apron
    return [x,y-.023*(1-side*side)*(1-v),z-lip,trim,
      .96+.1*fold-.18*v-.18*(i===0||i===24),.15+.63*u,.05+.73*v]
  })
}

export function jacket(upper, p, mats, vendor=false) {
  const neck = surface(upper,'颈',mats.skin)
  neck.loft([[1.579,.046,.052],[1.505,.05,.054],[1.397,.065,.059]],p.skin,16)
  neck.finish()
  const coat = surface(upper,'斜襟布衣',mats.brocade)
  const cut = [[1.49,.069,.071],[1.457,.104,.089],[1.418,.171,.105],[1.382,.193,.116],
    [1.324,.186,.13],[1.244,.171,.126],[1.185,.168,.132],[1.124,.169,.132],[1.05,.158,.121],[1.02,.152,.12]]
  const fold=(a,v)=>.0042*sin(11*a+7*v)+.0027*sin(18*a-5*v)+.0038*cos(25*v+3*a)*v
  coat.grid(48,cut.length-1,(u,v,i,j)=>{
    const a=circle*u, [y,w,d]=cut[j], f=fold(a,v)
    const shade=.91+19*f-.24*smoothstep(v,.69,.95)
    return [(w+f)*sin(a),y,(d+f)*cos(a),p.cloth,shade]
  },{loop:true})
  // Lay the inner band on the chest first and tuck its end underneath
  // the long diagonal lapel. Both follow the actual cut of the tunic.
  function chest(x,index){
    const j=min(8,Math.floor(index)), t=index-j
    const [y,w,d]=cut[j].map((a,i)=>lerp(a,cut[j+1][i],t))
    const a=PI-Math.asin(clamp(x/w,-1,1))
    const f=fold(a,index/9)
    return [x,y,-sqrt(max(0,1-(x/(w+f))**2))*(d+f)]
  }
  const linen=p.cap?0xd7c6a2:0xf0d9b7
  // Return the lapel around the nape. A folded selvage follows the
  // shoulder line instead of ending abruptly above the back panel.
  const collar=[p.cloth,linen,linen,p.sash,p.sash,p.sash,linen,p.cloth]
  coat.grid(32,7,(u,_,i,j)=>{
    const v=max(0,(j-1)/6)
    const a=(u-.5)*4.94
    const r=.004*sin(PI*v)+.002
    const w=j===0 ? .047 : .07+.041*v+r
    const d=j===0 ? .051 : .072+.021*v+r
    return [w*sin(a),1.496-.04*v+.004*cos(a),d*cos(a),collar[j],.72+.3*sin(PI*v)]
  })
  coat.grid(16,14,(u,v)=>{
    const [x,y,z]=chest(.094*(u-.5)*(1-v),2.49*v)
    return [x,y,z-.006,v<.44?p.skin:linen,.79+.15*v]
  })
  for (const side of [-1,1]) {
    const outer=side===1
    const rows=outer?32:14
    coat.grid(12,rows,(u,v,i)=>{
      const width=.045+.008*sin(v*PI)
      const idx=outer ? 7.63*v : 2.26*v
      const center=outer ? -.047+.021*idx+.004*sin(v*PI) : .047-.019*idx
      const [x,y,z]=chest(center+side*(u-.5)*width,idx)
      const base=outer ? .012 : .006-.004*smoothstep(v,.8,1)
      const trim=i<=2 ? linen : i===4 ? p.apron : i>=11 ? p.cloth : p.sash
      const shade=i===12 ? .51 : i===3 ? .65 : .9+.19*sin(u*PI)
      return [x,y,z-base-.0048*sin(u*PI)-.002*cos(u*4*PI),trim,shade]
    })
  }
  for (let k=0;k<3;k++) {
    const idx=4.55+k*1.01
    const [x,y,z]=chest(-.047+.021*idx+.031,idx)
    coat.cord([[x-.022,y,z-.023],[x+.008,y+.004,z-.009],[x+.018,y+.007,z+.002]],
      .0028,p.sash,5,5)
    coat.oval(x,y+.003,z-.012,.0067,.005,.005,p.apron,7,5)
  }
  if (vendor) bib(coat,p,chest)
  if (vendor && p.cap) {
    const path=[[1.31,.118],[1.42,.085],[1.463,.042],[1.468,-.014],[1.443,-.084],
      [1.407,-.124],[1.348,-.153],[1.225,-.166],[1.176,-.165],[1.153,-.167],[1.138,-.167]]
    coat.grid(18,path.length-1,(u,v,i,j)=>{
      const [y,z]=path[j],wave=cos(u*15-v*2)
      const x=-.114+.074*(u-.5)+.009*sin(PI*v)
      return [x,y+.002*wave+.011*(u-.5),z+.005*wave+.014*(.5-u),
        j===8 ? p.cloth : 0xddd0b5,.91+.15*wave]
    })
    for(let j=0;j<13;j++){
      const u=j/12, x=-.114+.074*(u-.5)
      const z=-.167+.005*cos(u*15-2)+.014*(.5-u)
      coat.cord([[x,1.145,z],[x+.003,1.123+.006*cos(4*j),z-.005]],.0015,0xddd0b5,4,2)
    }
  }
  coat.finish()
}

function breadService(root,spine,hand,stall,mats) {
  const bread=group(root)
  const bun=surface(bread,'笼中热包',mats.silk)
  bun.loft([[.116,.002,.002],[.119,.02,.02],[.108,.04,.04],[.094,.062,.062],
    [.075,.08,.08],[.048,.088,.088],[.022,.085,.085],[0,.075,.075],[0,.003,.003]],0xf5e5c1,18)
  for(let i=0;i<9;i++){
    const a=i*circle/9
    bun.cord([[.012*sin(a),.117,.012*cos(a)],[.041*sin(a+.27),.104,.041*cos(a+.27)],
      [.064*sin(a+.37),.091,.064*cos(a+.37)]],t=>.0065*sin(t*PI)+.002,0xf5e5c1,5,6)
  }
  bun.finish()
  const base=new T.Vector3(stall.offset-.315,1.2+.884+.154-.043-stall.y,-.748+.178*sin(PI/3))
  base.divide(root.scale)
  bread.scale.set(1/root.scale.x,1/root.scale.y,1/root.scale.z)
  const tongs=[-1,1].map(side=>{
    const branch=group(hand.anchor)
    const bamboo=surface(branch,'竹夹',mats.silk)
    const w=.081/root.scale.x
    bamboo.cord([[0,0,.057],[.007*side,0,0],[.035*side,0,-.109],[w*side,0,-.216],[w*side,0,-.273]],
      t=>.007+.005*t**5,0xc89a59,7,12)
    bamboo.cord([[.004*side,0,.038],[.008*side,0,.008]],.01,0x653b22)
    bamboo.finish()
    return branch
  })
  const direction=new T.Euler(),offset=new T.Vector3(),target=new T.Vector3()
  const inverse=new T.Quaternion()
  return (work,lift,roll)=>{
    bread.position.copy(base)
    bread.position.y+=.152*lift
    bread.position.z+=.032*lift
    bread.rotation.y=roll*.45
    // Aim the tips first. The grip and elbow follow even as the seller leans.
    const turn=-.51+.23*roll, pitch=-.57+.18*lift
    offset.set(0,0,-.244).applyEuler(direction.set(pitch,turn,0,'YXZ'))
    target.copy(bread.position)
    target.y+=.05
    target.sub(spine.pivot.position).applyQuaternion(inverse.copy(spine.pivot.quaternion).invert())
    target.sub(spine.model.position).sub(offset)
    hand.reach(lerp(-.202,target.x,work),lerp(1.245,target.y,work),lerp(-.271,target.z,work),pitch,turn)
    tongs[0].rotation.y=.083*(1-work)
    tongs[1].rotation.y=-tongs[0].rotation.y
  }
}

function teaService(root,spine,stall,mats,left,right) {
  // The saucer sits on the cloth at the back edge of the counter. Solve
  // the wrist from that fixed point until the fingers have fully closed.
  const base=new T.Vector3(stall.offset-.305,1.2+.884+.005-stall.y,-.73+.322).divide(root.scale)
  const tray=group(root,base.x,base.y,base.z)
  const saucer=surface(tray,'茶托',mats.jade)
  saucer.loft([[.009,.002,.002],[.009,.055,.055],[.017,.085,.085],
    [.012,.086,.086],[.002,.054,.054],[0,.04,.04]],0x92ac98,32)
  saucer.loft([[.0175,.085,.085],[.015,.0865,.0865]],0xb78f53,32)
  saucer.finish()
  base.y+=.009
  const cup=group(root)
  cup.name='奉茶'
  vessel(cup,mats,true)
  const inverse=new T.Quaternion(),grip=new T.Quaternion(),angles=new T.Euler()
  const present=new T.Vector3(),target=new T.Vector3()
  return (idle,beat,call,greet,listen)=>{
    const {teaLift:lift,reach}=beat
    const offer=max(greet*.8,beat.present)*(.91+.09*listen)
    const extend=offer*smoothstep(lift,.52,1)
    present.set(-.105+.052*extend,1.193+.076*extend+.018*beat.turn+.005*sin(2.4*idle),
      -.307-.147*extend-.024*beat.lift)
    cup.position.copy(base).lerp(present,lift)
    cup.position.y+=.027*sin(PI*lift)
    cup.rotation.set(.021*lift,.192*beat.turn*lift,.014*sin(2.43*idle)*lift,'YXZ')
    const pivot=spine.pivot
    inverse.copy(pivot.quaternion).invert()
    target.copy(cup.position).sub(pivot.position).applyQuaternion(inverse).sub(spine.model.position)
    grip.copy(inverse).multiply(cup.quaternion)
    angles.setFromQuaternion(grip,'YXZ')
    const relax=1-reach
    const open=1-beat.grip
    left.close(beat.grip)
    left.reach(lerp(-.178,target.x,reach)-.028*open*reach,
      lerp(1.041+.009*sin(2.2*idle),target.y,reach)+.038*sin(PI*reach)+.014*open*reach,
      lerp(-.186,target.z,reach)+.024*open*reach,
      angles.x*reach-.57*relax,angles.y*reach-.44*relax,angles.z*reach+.52*relax)
    // The free palm waits until the foot clears the saucer, then carries
    // the weight underneath. It withdraws before the bowl touches down.
    const support=smoothstep(lift,.29,.88)
    right.reach(lerp(.207,target.x+.105,support),lerp(1.076+.062*call,target.y-.028,support),
      lerp(-.205-.037*call,target.z+.024,support),lerp(.47,angles.x,support),
      lerp(-.34,angles.y-.21,support),lerp(-.19,-1.49,support))
  }
}

function shopWork(root,spine,stall,mats,p) {
  const food=stall.kind==='food', pottery=stall.kind==='pottery'
  const left=sleeve(spine.model,-1,p,mats,food?'handle':pottery?'cup':'serve')
  const right=sleeve(spine.model,1,p,mats,pottery?'handle':'open')
  if(stall.kind==='tea')return teaService(root,spine,stall,mats,left,right)
  const liftBread=food && breadService(root,spine,left,stall,mats)
  if(pottery){
    vessel(left.anchor,mats,false)
    const cloth=surface(right.anchor,'拭瓷布',mats.brocade)
    cloth.loft([[.057,.021,.029],[.043,.046,.053],[.006,.049,.049],[-.048,.041,.045],
      [-.107,.053,.035],[-.115,.055,.036]],0xdfd0a9,13)
    cloth.loft([[-.091,.053,.039],[-.098,.054,.039]],p.sash,13)
    cloth.finish()
  }
  return (idle,beat,call,greet,listen)=>{
    const offer=max(greet,beat.present)*(.9+.1*listen)
    const lifting=beat.lift
    if(food){
      liftBread(beat.handle,lifting,beat.turn)
      const hail=call*(p.cap ? .97 : .56)
      const gesture=max(offer,listen*.58)*(1-hail)
      right.reach(.236-.104*hail-.091*gesture,1.113+.331*hail+.099*gesture+.009*sin(2.1*idle),
        -.246+.12*hail-.17*gesture,1.26+1.22*hail+.32*gesture,.39+.29*hail,.17+.36*gesture)
    }else{
      const wipe=beat.handle
      const x=-.103+.062*offer+.031*wipe
      const y=1.193+.082*offer+.049*lifting+.006*sin(2.7*idle)
      const z=-.318-.137*offer-.036*lifting
      const tilt=.083+.18*wipe
      left.reach(x,y,z,tilt,.23*beat.turn+.16*wipe*sin(3.1*idle),.068*wipe)
      right.reach(x+.132-.065*wipe,y+.007+wipe*(.042+.026*sin(5.71*idle)),
        z+.048+wipe*(.044*cos(5.71*idle)-.043),.52+.127*wipe,.46+.19*sin(5.71*idle)*wipe,.24)
    }
  }
}

function merchant(stall,mats,index) {
  const p={...people[stall.id],faceSeed:17+index,faceAge:['adult','young','old','adult','adult','adult'][index]}
  const root=new T.Group()
  root.name=p.name
  root.position.set(stall.x,stall.y,stall.actorZ)
  root.rotation.y=stall.side*PI/2
  root.scale.set(p.width,p.height,.5*(p.width+p.height))
  const spine=joint(root,0,1.059)
  const head=joint(spine.model,0,1.49)
  head.pivot.scale.set(1.025/Math.sqrt(p.width),1.015,1)
  const portrait=streetPortrait(head.model,mats,p)
  apron(root,p,mats)
  jacket(spine.model,p,mats,true)
  const work=shopWork(root,spine,stall,mats,p)
  const lift={bao:1,tea:.44,china:.61,spring:.93,pot:.39,bun:.69}[stall.id]
  let look=0, pitch=0, attention=0, mouth=0, call=0, greet=0, listen=0
  return {root,update(t,dt,point,distance,state) {
    const visitor=state.marketVisitors[stall.id], beat=visitor.beat
    const facing=(stall.x-point.x)*stall.side
    const along=(point.z-stall.actorZ)*stall.side
    const inFront=smoothstep(facing,.14,1.05)*(1-smoothstep(distance,2.12,3.94))
    const song=state.marketCall?.id===stall.id ? state.marketCall : null
    const reply=state.marketReply?.id===stall.id ? state.marketReply : null
    const ease=1-Math.exp(-6.4*dt)
    const idle=t+index*2.37
    call=lerp(call,song&&!song.close?song.gesture:0,ease)
    greet=lerp(greet,song?.close?song.gesture:0,ease)
    listen=lerp(listen,reply?.gesture??0,ease)
    const interest=inFront*(state.speed<.26 ? .92 : .28)*(1-beat.lift)*(1-listen)
    attention=lerp(attention,max(interest,greet),ease)
    mouth=lerp(mouth,(song?.mouth??0)*(song?.close ? .71 : .75+.25*lift),1-Math.exp(-34*dt))
    const buyerYaw=Math.atan2((visitor.z-stall.actorZ)*stall.side,(stall.x-visitor.x)*stall.side)
    const playerYaw=clamp(Math.atan2(along,max(.1,facing)),-.97,.97)
    const busy=beat.handle*(1-max(call,greet,listen))
    const attend=max(listen,beat.present,beat.watch)
    let target=lerp(.08*sin(idle*.96),buyerYaw,attend)
    target=lerp(target,stall.kind==='food'?0:.16,busy)
    target=lerp(target,.58*playerYaw+.13*sin(idle),call)
    target=lerp(target,playerYaw,attention)
    const bend=beat.bend??0
    target=lerp(target,.105,bend)
    const eyePitch=lerp(lerp(-.11-.48*busy,-.032+.085*call,max(attend,attention,call)),-.72,bend)
    look=lerp(look,target,ease)
    pitch=lerp(pitch,eyePitch,1-Math.exp(-5*dt))
    const nod=greet*(.04*sin(4.1*idle)-.044)+.013*call*mouth-.066*listen-.079*beat.nod
    spine.pivot.position.y=1.059+.004*sin(2*idle)-.012*busy-.094*bend
    spine.pivot.rotation.set(lerp(-.057-.125*busy+.051*call-.063*greet,-.325,bend),
      .25*look,.013*sin(1.55*idle)+.026*call+.041*bend)
    head.pivot.rotation.set(.64*pitch+nod+.009*mouth,.65*look,.023*cos(idle*1.36)-.038*listen)
    portrait(distance,idle,mouth,clamp(-.45*look-2*(target-look),-1,1),clamp(.67*eyePitch+2*(eyePitch-pitch),-1,1))
    work(idle,beat,call*lift,greet,listen)
  }}
}

// Steam comes from the open basket and the cups, in the same frame as the counter.
function warmSteam(stall, parent, soft, cup, noise, clock) {
  const food = stall.kind === 'food'
  const centre = new T.Vector3()
  const wisps = []
  for (let i=0; i<(food ? 11 : 3); i++) {
    const mat = new T.SpriteMaterial({map:soft, color:0xfff5e7, transparent:true, depthWrite:false})
    mat.onBeforeCompile = shader => {
      shader.uniforms.eddy = {value:noise}
      shader.uniforms.steamTime = clock
      shader.uniforms.layer = {value:i * .271}
      shader.fragmentShader='uniform sampler2D eddy; uniform float steamTime, layer;\n'+shader.fragmentShader
        .replace('#include <map_fragment>', `
          vec2 q=vMapUv;
          vec2 plume=vec2(q.x*.49+layer,q.y*.36-steamTime*.096);
          float curl=texture2D(eddy,plume).r;
          q.x+=(curl-.5)*(.22+.35*q.y);
          float veil=texture2D(eddy,plume*2.6+vec2(.17*curl,steamTime*.063)).r;
          diffuseColor.a*=texture2D(map,q).a*smoothstep(.27,.75,.53*veil+.47*curl);
        `)
    }
    const sprite = new T.Sprite(mat)
    parent.add(sprite)
    wisps.push(sprite)
  }
  return (t, strength) => {
    if(cup)cup.getWorldPosition(centre)
    wisps.forEach((sprite,i)=>{
      const f = (t*.46+i/wisps.length)%1
      const r = food ? .23+.8*f : .06+.18*f
      const tall = food && i%3!==1
      if(food){
        centre.set(stall.side*(stall.front-.026),1.2+(tall?1.196:1.046),
          stall.z+stall.side*(tall?-.54:.16))
      }
      const drift = .19*f*f*sin(1.54*t-3.5*f)
      sprite.position.set(centre.x+drift-.41*f*f*stall.side,
        centre.y+(food?f*1.04:.081+f*.35),
        centre.z+f*(.19+.14*sin(3*f-t))+(i%3-1)*.058)
      sprite.scale.set(r,1.28*r,1)
      sprite.material.opacity = strength * (food ? .154 : .085) * sin(PI*f) * (1-.54*f)
    })
  }
}

export function createMarket(scene, soft, noise, clock) {
  const mats = palette()
  const crowd = group(scene)
  crowd.name = '烟柳早市'
  const vendors = stalls.map((stall,i) => {
    const actor = merchant(stall,mats,i)
    crowd.add(actor.root)
    const steam = group(crowd)
    if (stall.kind !== 'pottery') actor.warm = warmSteam(stall,steam,soft,actor.root.getObjectByName('奉茶'),noise,clock)
    return {actor, steam, food:stall.kind==='food'}
  })
  return (t,dt,point,dark,state) => {
    const day = 1-smoothstep(dark,.08,.56)
    crowd.visible = !state.bell && point.y<40
    if (!crowd.visible) return
    for (const mat of Object.values(mats)) {
      mat.transparent = day < .999
      mat.forceSinglePass = true
      mat.opacity = day
    }
    for (const {actor,steam,food} of vendors) {
      const distance = point.distanceTo(actor.root.position)
      actor.root.visible = day>.001 && distance<54
      if(actor.root.visible)actor.update(t,dt,point,distance,state)
      const heat = food ? .44 + .56*day : day
      steam.visible = distance<26 && heat>.001
      if(steam.visible)actor.warm?.(t,heat*(1-smoothstep(distance,13,26)))
    }
  }
}
