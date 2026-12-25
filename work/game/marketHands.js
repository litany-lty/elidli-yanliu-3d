import * as T from 'three'
import {group, surface} from './traveler.js'

const {PI, sin, cos, max, sqrt} = Math
const {clamp} = T.MathUtils
const down = new T.Vector3(0,-1,0)
const identity = new T.Quaternion()
const upperLength = .274, lowerLength = .252

function fingers(hand, side, skin, grip) {
  const inward = -side
  if (grip === 'cup' || grip === 'serve') {
    const digits=[]
    // Grip the foot and the flared wall, leaving the rim free.
    hand.cord([[0,0,0],[0,.023,-.035],[.009*inward,.027,-.075]],t=>.027-.006*t,skin,10)
    hand.oval(.006*inward,.013,-.054,.021,.032,.032,skin,12,7)
    hand.oval(.016*inward,.005,-.054,.016,.016,.022,skin,10,6)
    for (let i=0;i<4;i++) {
      const h=.047-i*.015, r=[.064,.06,.052,.039][i]
      const tip=1.29-.14*i
      const curve = [0,.34,.76,1].map(k=>[
        inward*(.071-(r+.006)*cos(k*tip)),h-.007*k,-.061-(r+.006)*sin(k*tip)
      ])
      digits.push(hand.cord(curve,t=>.009-.003*t,skin,7,8))
      hand.oval(...curve[3],.006,.006,.006,skin,7,4)
    }
    const thumb=[inward*.068,.041,.007]
    digits.push(hand.cord([[0,.017,-.014],[inward*.019,.029,-.008],[inward*.046,.039,.005],
      thumb],t=>.014-.006*t,skin,7,8))
    hand.oval(...thumb,.008,.008,.008,skin,7,4)
    return digits
  }
  const wrap=grip==='handle'
  hand.loft([[.026,.022,.025],[.003,.026,.03],[-.026,.023,.039],[-.054,.019,.038],[-.069,.012,.03]],skin,12)
  for (let i=0;i<4;i++) {
    const z=-.027+.017*i, l=[.128,.136,.128,.116][i]
    const curl=wrap ? .066 : .025+i*.006
    const end=wrap ? -.043 : -l+.002*i
    const path=[[0,-.049,z],[.007*inward,wrap?-.071:-.084,z],
      [inward*curl*.69,wrap?-.079:-l+.009,z*.98],[inward*curl,end,z*.91]]
    hand.cord(path,t=>.0092-.003*t,skin,7,9)
    hand.oval(...path[3],.006,.006,.006,skin,6,4)
  }
  const thumb=wrap ? [.058*inward,-.047,-.018] : [.033*inward,-.065,-.045]
  hand.cord([[0,-.007,-.018],[inward*.014,-.028,-.039],[inward*.031,-.042,-.044],thumb],t=>.014-.006*t,skin,7)
  hand.oval(...thumb,.008,.009,.008,skin,6,4)
}

// Keep the grip as the bind pose. The knuckles stay on the palm as the
// fingertips uncurl and fan apart. The thumb opposes them a beat later.
function teaGrip(geometry,starts,side) {
  const position=geometry.attributes.position
  const closed=position.array.slice()
  const delta=new Float32Array(closed.length)
  for(let i=0;i<starts.length;i++){
    const end=starts[i+1]??position.count
    for(let v=starts[i];v<end;v++){
      const t=Math.min(1,Math.floor((v-starts[i])/7)/8)
      const curl=t*t, spread=t*(i-1.5)
      const thumb=i===4
      delta[v*3]=side*curl*(thumb?.017:.042-i*.005)
      delta[v*3+1]=thumb?.003*t:-.003*spread+.003*curl
      delta[v*3+2]=thumb?.011*t:-.016*curl
    }
  }
  let previous=-1
  return amount=>{
    if(amount===previous)return
    previous=amount
    for(let i=0;i<starts.length;i++){
      const end=starts[i+1]??position.count
      const delay=.044*i
      const open=1-T.MathUtils.smoothstep(amount,delay,.82+delay)
      for(let j=starts[i]*3;j<end*3;j++)position.array[j]=closed[j]+open*delta[j]
    }
    position.needsUpdate=true
    geometry.computeVertexNormals()
  }
}

function drape(cloth, rows, color, side) {
  cloth.grid(24,rows.length-1,(u,v,i,j)=>{
    const [y,w,d,z=0]=rows[j], a=u*PI*2
    const crease=sin(6*a+3*v*side)+.46*sin(9*a-4*v)
    const fold=crease*.0048*sin(PI*v)
    return [(w+fold)*sin(a),y+.009*sin(a-.74)*sin(PI*v),z+(d+fold)*cos(a),
      color,.92+.105*crease-.09*cos(PI*v*6)]
  },{loop:true})
}

export function sleeve(parent,side,p,mats,grip='open') {
  const shoulder=group(parent,side*.172,1.372,0)
  const elbow=group(shoulder,0,-upperLength,0)
  const palm=group(elbow,0,-lowerLength,0)
  const upper=surface(shoulder,'肩褶',mats.brocade)
  drape(upper,[[.067,.0004,.0004],[.063,.022,.029],[.05,.048,.062],[.024,.067,.079],[-.04,.079,.088],
    [-.14,.08,.089],[-.178,.086,.097],[-.192,.078,.087],[-.222,.085,.097],
    [-.26,.077,.083],[-.304,.066,.073],[-.332,.027,.033],[-.338,.0004,.0004]],p.cloth,side)
  upper.finish()
  const cuff=surface(elbow,'挽袖与衬边',mats.brocade)
  drape(cuff,[[.063,.0004,.0004],[.052,.034,.034],[.022,.071,.075],[-.03,.079,.092,.01],[-.079,.08,.101,.023],
    [-.104,.074,.094,.017],[-.124,.084,.103,.022],[-.15,.079,.093,.021],[-.171,.073,.08,.018]],p.cloth,side)
  const trim=p.cap ? p.cloth : p.apron
  // Fold the cuff back on itself. The bindings are rows in the rolled
  // fabric so there is no second cylinder shimmering over the forearm.
  const braid=p.cap ? p.apron : 0xc69b61
  const roll=[
    [-.127,.076,.092,trim,.63],[-.135,.086,.103,trim,.9],[-.14,.089,.106,trim,1.15],
    [-.145,.088,.104,trim,.87],[-.151,.085,.1,trim,.74],[-.156,.086,.101,trim,1],
    [-.158,.087,.102,p.sash,1],[-.169,.085,.099,p.sash,1],[-.171,.083,.097,trim,.81],
    [-.177,.084,.098,braid,1.2],[-.181,.083,.097,braid,1.12],[-.183,.082,.096,trim,.83],
    [-.19,.081,.094,trim,1.04],[-.196,.076,.087,trim,.81],[-.194,.066,.076,trim,.55],
    [-.17,.05,.049,trim,.44]
  ]
  cuff.grid(24,roll.length-1,(u,v,i,j)=>{
    const [y,w,d,color,light]=roll[j], a=2*PI*u
    const bulge=.0023*sin(5*a+2*v*side)
    return [(w+bulge)*sin(a),y+.005*sin(2*a+side)*(.9-.5*v),
      .022-.004*v+(d+bulge)*cos(a),color,light+bulge*26,.32+.2*u,.08+.2*v]
  },{loop:true})
  cuff.loft([[-.172,.058,.067,.012,.53],[-.203,.05,.054,.009],[-.212,.044,.049,.007],
    [-.216,.046,.047,.006],[-.22,.039,.041,.004],[-.216,.029,.031]],0xe1d6bc)
  cuff.finish()
  const arm=surface(elbow,'腕',mats.skin)
  arm.loft([[-.176,.036,.036,0,.62],[-.218,.031,.03,0,.88],[-.252,.026,.027],[-.267,.018,.019]],p.skin,12)
  arm.finish()
  const hand=surface(palm,'掌指',mats.skin)
  const digits=fingers(hand,side,p.skin,grip)
  const geometry=hand.finish(grip==='serve')
  const close=grip==='serve'?teaGrip(geometry,digits,side):null
  const offset=digits ? new T.Vector3(-side*.071,-.014,-.061)
    : grip==='handle' ? new T.Vector3(-side*.038,-.05,0) : new T.Vector3()
  const anchor=group(palm,offset.x,offset.y,offset.z)
  const vector=new T.Vector3(), axis=new T.Vector3(), bend=new T.Vector3()
  const fore=new T.Quaternion(), orientation=new T.Quaternion(), euler=new T.Euler()
  // Aim the grip, solve both bones in chest coordinates, then remove the
  // forearm rotation from the wrist so a held object stays on its own axis.
  function reach(x,y,z,rx=0,ry=0,rz=0) {
    orientation.setFromEuler(euler.set(rx,ry,rz,'YXZ'))
    axis.copy(offset).applyQuaternion(orientation)
    vector.set(x,y,z).sub(axis).sub(shoulder.position)
    const d=clamp(vector.length(),.086,upperLength+lowerLength-.0008)
    vector.normalize()
    const projection=(d*d+upperLength**2-lowerLength**2)/(2*d)
    const h=sqrt(max(0,upperLength**2-projection**2))
    bend.set(.78*side,-1,.58)
    bend.addScaledVector(vector,-bend.dot(vector)).normalize().multiplyScalar(h)
    bend.addScaledVector(vector,projection)
    axis.copy(vector).multiplyScalar(d).sub(bend).normalize()
    fore.setFromUnitVectors(down,axis)
    shoulder.quaternion.setFromUnitVectors(down,bend.normalize())
    elbow.quaternion.copy(shoulder.quaternion).invert().multiply(fore)
    palm.quaternion.copy(fore).invert().multiply(orientation)
  }
  function swing(leg,weight=1) {
    shoulder.rotation.set((leg.swing-.09)*weight,.08*side,side*(.15+.35*Math.abs(leg.spread)))
    elbow.rotation.x=.24+leg.bend*weight
    palm.quaternion.copy(identity)
    palm.rotation.z=.035*side
  }
  return {anchor,reach,swing,close}
}

export function vessel(parent,mats,tea) {
  const cup=surface(parent,tea?'薄胎茶盏':'青釉碗',mats.jade)
  const glaze=tea ? 0xc5d3be : 0x79aaa4
  cup.loft([[.081,.065,.065],[.071,.064,.064],[.048,.058,.058],[.027,.047,.047],
    [.011,.029,.029],[.008,.027,.027],[.003,.029,.029],[0,.026,.026],[.001,.001,.001]],glaze,28)
  cup.loft([[.081,.065,.065],[.082,.061,.061],[.071,.06,.06],[.047,.054,.054],
    [.021,.03,.03],[.019,.001,.001]],tea?0xe4debe:0x96beae,28)
  cup.loft([[.08,.0655,.0655],[.076,.0655,.0655]],0xa8844f,28)
  cup.loft([[.067,.064,.064],[.064,.0638,.0638]],0x46746f,28)
  // A shallow lotus relief follows the changing slope of the glaze.
  const petals=tea ? 10 : 8
  const foot=[[.011,.029],[.019,.039],[.027,.047],[.038,.054],[.048,.059],[.057,.061]]
  cup.grid(petals*6,foot.length-1,(u,v,i,j)=>{
    const a=2*PI*u,[y,r]=foot[j]
    const ridge=.5-.5*cos(petals*a)
    const lift=.0011+.0027*sin(PI*v)*ridge
    const tone=tea ? 0xdee1c5 : 0x94c2b7
    return [(r+lift)*sin(a),y+.003*(ridge-.5)*v,(r+lift)*cos(a),tone,.63+.32*ridge+.11*v]
  },{loop:true,reverse:true})
  if(tea)cup.oval(0,.063,0,.059,.002,.059,0x9e5322,22,4)
  cup.finish()
}
