import * as T from 'three'
import {group, joint, makeLeg, makeFooting, legSurface, palette, surface} from './traveler.js'
import {createLocomotion} from './locomotion.js'
import {streetPortrait, jacket} from './merchants.js'
import {sleeve, vessel} from './marketHands.js'
import {createWalker} from './footTraffic.js'
import {surface as streetHeight} from './ground.js'
import {stalls, produceTables} from './stalls.js'

const {sin,cos,PI,abs,max,min} = Math
const {smoothstep,lerp,clamp} = T.MathUtils

// Muted cloth at the counters, warm moving accents in the morning sun.
const buyers = {
  bao: {name:'提篮买早饭的姑娘',cloth:0x705248,skirt:0x453c37,sash:0xb49059,flower:0xbb792f,carry:'basket',size:.934},
  tea: {name:'歇脚的书生',cloth:0x818d70,skirt:0x445b54,sash:0x6d4331,cap:0x333033,carry:'cup',size:1.01},
  china: {name:'挑碗的织娘',cloth:0xa88664,skirt:0x364f53,sash:0x883c31,scarf:0x684833,carry:'bowl',size:.95},
  spring: {name:'喝早茶的船工',cloth:0x5e777c,skirt:0x484042,sash:0x9b6130,cap:0x544a39,carry:'cup',size:1.04},
  pot: {name:'窑前学徒',cloth:0x8c6444,skirt:0x53504b,sash:0x413437,cap:0x343030,size:.965},
  bun: {name:'买甜点的姑娘',cloth:0xb58174,skirt:0x64414d,sash:0xe0b578,flower:0xfae19b,carry:'basket',size:.922}
}
const routes = [
  {name:'挎菜篮的路人',cloth:0x69958b,skirt:0x344957,sash:0x9b5339,scarf:0xb68b5b,carry:'basket',size:.948,
    bank:-1,from:4.5,to:44,start:11.69,speed:1.16},
  {name:'挑鲜果的脚夫',cloth:0x88724e,skirt:0x464c4f,sash:0x85462b,cap:0x473a2d,carry:'pole',size:1.03,
    bank:-1,from:4.5,to:44,start:15.58,speed:1.16,back:true},
  {name:'过桥的女子',cloth:0xcf8771,skirt:0x8b4e42,sash:0xe8c382,flower:0xf3ce82,carry:'parasol',size:.96,
    from:-9.42,to:9.42,start:-6.46,speed:1.06},
  {name:'送货的伙计',cloth:0x54737c,skirt:0x4c4438,sash:0xa87541,cap:0x393337,carry:'pole',size:1.016,
    from:-9.42,to:9.42,start:7.9,speed:1.06,back:true},
  {name:'东岸挑担人',cloth:0x526d6b,skirt:0x414044,sash:0x734d2e,cap:0x453a2d,carry:'pole',size:1.02,
    bank:1,from:4.5,to:48,start:20.3,speed:1.13},
  {name:'东岸过客',cloth:0x985846,skirt:0x773932,sash:0xcca879,flower:0xffffff,carry:'parasol',size:.934,
    bank:1,from:4.5,to:48,start:12.6,speed:1.13,back:true},
  {name:'北巷提篮人',cloth:0xa67648,skirt:0x613f34,sash:0x404340,scarf:0x606568,carry:'basket',size:.964,
    bank:-1,from:-38,to:-4.5,start:-21.8,speed:1.1},
  {name:'北岸行商',cloth:0x6d7b56,skirt:0x514339,sash:0x74624c,cap:0x45382c,carry:'pole',size:1.035,
    bank:1,from:-38,to:-4.5,start:-10.4,speed:1.16,back:true}
]

function beltPurse(robe,p) {
  // Gathered pouch on the back hip, away from the hand holding the basket.
  const cloth=p.cap ? 0x75452d : p.cloth
  const cord=p.flower ? 0xe1ba74 : 0xc39258
  for(const side of [-1,1]){
    const x=.112+.016*side
    robe.cord([[x,1.09,.119-.011*side],[x,1.066,.143-.012*side],
      [x,1.03,.151-.01*side],[.114,1.003,.16]],.005,cord,5,6)
  }
  const section=[
    [1.019,.006,.005,.157,.51],[1.024,.037,.024,.158,1.24],
    [1.005,.024,.018,.16,.82],[.994,.022,.016,.162,.58],
    [.974,.047,.029,.166,.94],[.947,.061,.035,.17,1.11],
    [.914,.057,.036,.172,.93],[.896,.042,.028,.173,.78],[.89,.001,.001,.174,.63]
  ]
  robe.grid(16,section.length-1,(u,v,i,j)=>{
    const [y,w,d,z,value]=section[j],a=2*PI*u
    const fold=sin(7*a-2*v)*(.0046-.003*v)
    return [.114+(w+fold)*sin(a),y,z+(d+fold)*cos(a),cloth,value+fold*35]
  },{loop:true})
  robe.loft([[1.005,.028,.021,.16],[.999,.029,.022,.161],[.994,.027,.02,.162]],cord,12,.114)
  robe.cord([[.114,1.002,.18],[.142,.972,.193],[.142,.93,.212]],.0028,cord,5,6)
  robe.oval(.142,.928,.212,.007,.01,.007,p.flower ? 0x95b4a8 : cord,8,5)
}

function hem(parent, p, mats) {
  const robe=surface(parent,'裙裾',mats.brocade)
  const length=p.cap ? .676 : .822
  const levels=[0,.04,.09,.14,.2,.26,.32,.39,.46,.53,.6,.67,.73,.79,.85,.89,.92,.937,.951,.961,.974,.993,1]
  const edging=[p.skirt,p.sash,p.skirt,p.apron,p.apron,p.skirt,p.skirt]
  robe.grid(52,levels.length-1,(u,_,i,j)=>{
    const a=2*PI*u
    const v=levels[j]
    const fold=sin(12*a-1.8*v)+.5*cos(9*a+v)+.34*sin(24*a-3.6*v)
    const flare=(p.cap ? .062 : .106)*v**1.4+.017*sin(2.71*v)
    const ridge=.016*fold*(.22+.78*v)+.003*(j===19||j===21)
    const width=.168+flare+ridge
    return [width*sin(a),1.061-v*length+.011*v*v*cos(8*a),(.136+flare+ridge)*cos(a),
      j<16 ? p.skirt : edging[j-16],.91+.17*fold-.11*v-.16*(j===22),u,v]
  },{loop:true})
  const bands=[0,.08,.18,.35,.42,.51,.58,.68,.86,.95,1]
  robe.grid(32,bands.length-1,(u,_,i,j)=>{
    const v=bands[j], a=2*PI*u
    const roll=.005*sin(3*PI*v)+.004*sin(PI*v)+.002*(j===5)
    return [(.181+roll)*sin(a),1.111-.119*v+.01*sin(a+2*v),(.157+roll)*cos(a),
      j===4||j===5 ? p.apron : p.sash,.94+roll*25-.14*(j===10)]
  },{loop:true})
  beltPurse(robe,p)
  robe.oval(-.103,1.04,-.135,.031,.023,.019,p.sash)
  for(const s of [-1,1]){
    robe.cord([[-.099,1.046,-.141],[-.104+.051*s,1.048,-.146+s*.022],
      [-.108+.031*s,1.027,-.152+s*.014],[-.104,1.043,-.157]],.0055,p.apron,6,10)
    robe.grid(6,10,(u,v)=>{
      const x=-.114+(.016+.026*v)*s+.034*(u-.5)
      return [x,1.044-(.211+.035*s)*v+.024*(.5-u),-.162-.038*v+.005*sin(7*u+2*v)+.017*s,
        v>.8&&v<1?p.apron:p.sash,.89+.15*cos(6*u)]
    })
  }
  robe.oval(-.103,1.041,-.156,.014,.016,.009,p.apron)
  // The volume follows the hips and includes the longest skirt at full stride.
  const mesh=robe.finish(true,new T.Sphere(new T.Vector3(0,.67,0),.94))
  const position=mesh.attributes.position
  const rest=position.array.slice()
  // Only the lower rings contact the active shin. The belt and ties stay
  // in the same mesh without stretching as the step passes beneath them.
  function drape(time,legs,walk,cycle) {
    const sway=.016*walk*sin(2*PI*cycle-.72)
    const breeze=.004*sin(2.4*time)+.003*cos(1.37*time)
    for(let j=5;j<levels.length;j++){
      const v=levels[j], weight=smoothstep(v,.23,.71)
      for(let i=j*52*3;i<(j+1)*52*3;i+=3){
        const x=rest[i]+v*v*(sway+breeze)
        const y=rest[i+1]
        const z=rest[i+2]+v*v*(.017*walk+.72*breeze)
        const side=z>0 ? 1 : -1
        const envelope=max(legSurface(legs[0],x,y,side),legSurface(legs[1],x,y,side))
        const overlap=envelope-abs(z)
        const open=.5*(overlap+Math.sqrt(overlap*overlap+.00075))*weight*smoothstep(abs(z),.021,.106)
        position.array[i]=x
        position.array[i+1]=y+.15*open
        position.array[i+2]=z+side*open
      }
    }
    position.needsUpdate=true
    mesh.computeVertexNormals()
  }
  return drape
}

function footwork(body,hips,p,mats){
  const legs=[makeLeg(body,mats,-1,true),makeLeg(body,mats,1,true)]
  const robe=hem(hips,p,mats)
  const settle=makeFooting(hips,legs)
  const last=new T.Vector3()
  let lastYaw=0
  function groundAt(x,z){
    const wx=body.position.x+(x-body.position.x)*p.size
    const wz=body.position.z+(z-body.position.z)*p.size
    return (streetHeight(wx,wz)-streetHeight(body.position.x,body.position.z))/p.size
  }
  return (time,spot,pose,speed,cycle,stall,near,dt)=>{
    const yaw=body.rotation.y
    const dx=(spot.x-last.x)/p.size, dz=(spot.z-last.z)/p.size
    const angle=lastYaw-yaw
    const travel={angle,c:cos(angle),s:sin(angle),x:cos(yaw)*dx-sin(yaw)*dz,z:sin(yaw)*dx+cos(yaw)*dz}
    last.copy(body.position)
    lastYaw=yaw
    const stride=stall?0:spot.stride*smoothstep(speed,.014,.32)
    const motion={cycle,stride,walk:speed,run:0,mount:0,ride:0,brake:0,travel,pose,
      step:dt,groundAt:!stall&&!p.bank?groundAt:null,floor:0}
    for(let i=0;i<legs.length;i++){
      const side=i?1:-1
      const first=spot.step<0 ? 1-i : i
      const plant=stall ? Math.sign(spot.step)*smoothstep(abs(spot.step),first*.46,.54+first*.46)-spot.step : 0
      const pivot=spot.pivot||0
      const rise=stall?0:pivot*smoothstep(side*(spot.browse-.5),-.21,.18)
      motion.placement={x:.35*plant,z:stall?side*.048-.14*plant:0,lift:.121*abs(plant)+rise*.048,turn:-side*.25*pivot}
      legs[i].place(motion)
    }
    settle(motion)
    if(near)robe(time,legs,speed,cycle)
  }
}

function produce(bag, z, y, radius, greens) {
  // The horizontal split bamboo passes in front of every second stake,
  // changing sides on the next row. Roll the rim back into the basket.
  bag.loft([[y,.01,.01,z],[y,.82*radius,.82*radius,z]],0x714123,24)
  bag.grid(48,18,(u,v,i,j)=>{
    const a=2*PI*u, gap=j%3===0
    const over=cos(12*a)*sin(6*PI*v)
    const r=radius*(.82+.18*v)+.004*over-(gap ? .002 : 0)
    return [r*sin(a),y+.168*v,z+r*cos(a),gap ? 0x714323 : 0xc29152,.98+.24*over]
  },{loop:true,reverse:true})
  bag.loft([[y+.159,radius,radius,z],[y+.169,radius+.006,radius+.006,z],
    [y+.178,radius,radius,z],[y+.178,radius-.008,radius-.008,z],
    [y+.163,radius-.012,radius-.012,z],[y+.146,.01,.01,z,.44]],0xa87037,32)
  for(let i=0;i<24;i++){
    const a=i*PI/12
    const x=radius*sin(a), depth=radius*cos(a)
    bag.cord([[.82*x,y,.82*depth+z],[x,y+.168,depth+z]],.0037,i%2?0x9b642d:0xdbac66,4,4)
  }
  const count=radius>.28 ? 32 : 14
  for(let k=0;k<count;k++){
    const a=k*2.4
    const d=radius*.77*Math.sqrt(k/count)
    const h=y+.18+.054*(1-d/radius)
    const x=sin(a)*d, pz=z+cos(a)*d
    if(greens){
      const tall=.147+.052*sin(k*7)
      const leaf=[0x547a38,0x759846,0x9ba84c,0x3d6937][k%4]
      bag.grid(6,8,(u,v,i)=>{
        const width=.061*(2*u-1)*sin(PI*v)**.67*(1+.12*cos(19*v+k))
        const bend=.54+.56*v+.21*v*v
        const cup=.014*cos(2*PI*u)*sin(PI*v)
        const curl=cup+.011*sin(v*6+k)
        return [x*bend+width*cos(a)+curl*sin(a),h-.074+tall*v+.028*sin(PI*v),
          z+(pz-z)*bend-width*sin(a)+curl*cos(a),i===3 ? 0xb5bd70 : leaf,
          .57+.56*v+.13*sin(PI*u)]
      })
    }else {
      const r=radius<.2 ? .038 : .055
      bag.oval(x,h,pz,r,r*.96,r,[0xea942c,0xca5922,0xeab245][k%3],8,6)
      if(k%3===0){
        bag.cord([[x,h+r*.9,pz],[x+.006,h+r+.016,pz]],.0039,0x624625,4,2)
        bag.grid(2,5,(u,v)=>{
          const span=(u-.5)*.036*sin(PI*v)
          return [x+.004+.054*v*sin(a)+span*cos(a),h+r+.008+.015*sin(PI*v),
            pz+.054*v*cos(a)-span*sin(a),0x597432,.72+.38*sin(PI*u)]
        })
      }
    }
  }
}

function parasol(props,p) {
  props.cord([[0,-.18,0],[0,.967,0]],.012,0x68442a)
  props.cord([[0,-.157,0],[0,-.025,0]],.017,0x8d3925)
  props.loft([[1.006,.004,.004],[.987,.024,.024],[.961,.019,.019],
    [.95,.042,.042],[.93,.048,.048]],0x793f24,16)
  props.loft([[.966,.021,.021],[.955,.025,.025]],0xd7b064,16)
  const paper=p.bank ? 0xbd6248 : 0xd78364
  const levels=[0,.08,.16,.23,.249,.28,.35,.44,.52,.6,.68,.75,.81,.835,.85,.9,.924,.942,.96,.978,1]
  const border=[0x9f462b,p.sash,p.sash,p.cloth,p.cloth,0xdfad6f,0x86351e,0x8f3f28]
  function height(a,v){
    return .936-.24*v**1.53+.009*v*cos(16*a)
  }
  props.grid(96,levels.length-1,(u,_,i,j)=>{
    const a=u*2*PI,v=levels[j]
    const scallop=.5-.5*cos(16*a)
    const r=.65*v-.025*scallop*v**8
    const tone=j<3 ? p.cloth : j===4 ? p.sash : j>=13 ? border[j-13] : paper
    const shade=.88+.14*cos(16*a)+.06*sin(32*a)+.09*cos(8*a)
    return [r*sin(a),height(a,v)-.012*scallop*v**8,r*cos(a),tone,shade]
  },{loop:true})
  for(let i=0;i<16;i++){
    const a=i*PI/8
    const x=sin(a),z=cos(a)
    props.cord([[0,.47,0],[.276*x,.858,.276*z]],.005,0x855331,4,5)
    props.cord([[0,.928,0],[.321*x,.857,.321*z],[.645*x,.7,.645*z]],.005,0xc49259,4,7)
    props.oval(.649*x,.702,.649*z,.009,.013,.009,0x864327,6,5)
    // Willow leaves sit in the folds on alternating paper panels.
    if(i%2===0){
      for(const tilt of [-1,0,1]){
        props.grid(4,8,(u,v)=>{
          const radial=.78-v*(tilt===0 ? .38 : .24)
          const angle=a+PI/16+.089*v*tilt+.045*(u*2-1)*sin(PI*v)+.017*sin(PI*v)
          const r=.65*radial
          return [r*sin(angle),height(angle,radial)+.006+.002*sin(PI*u),r*cos(angle),
            tilt===0 ? 0xe1ac72 : p.sash,.95-.13*v]
        })
      }
    }
    if(i%4===1){
      props.cord([[.649*x,.704,.649*z],[.652*x,.647,.652*z]],.0025,0xba7440,5,3)
      props.oval(.652*x,.646,.652*z,.009,.012,.009,0xe6ba73,7,5)
      props.loft([[.639,.005,.005,.652*z],[.626,.012,.012,.652*z],
        [.575,.016,.016,.652*z],[.571,.003,.003,.652*z,.66]],0x963927,8,.652*x)
    }
  }
}

function cargo(parent,p,mats) {
  const carrying=group(parent)
  const props=surface(carrying,'随身物件',mats.silk)
  const panniers=[]
  if(p.carry==='basket'){
    produce(props,0,-.41,.164,true)
    props.cord([[0,-.244,-.151],[0,-.091,-.12],[0,0,0],[0,-.091,.12],[0,-.244,.151]],.012,0x966731)
    for(const s of [-1,1]){
      props.cord([[s*.009,-.195,-.146],[s*.008,-.087,-.121],[s*.008,0,0],[s*.008,-.087,.12],[s*.009,-.195,.146]],
        .0036,0xd6a969)
    }
  }else if(p.carry==='pole'){
    props.cord([[0,-.127,-.844],[0,-.033,-.43],[0,0,0],[0,-.03,.41],[0,-.127,.844]],.021,0x9c6c36,8,22)
    props.cord([[0,-.004,-.125],[0,0,0],[0,-.004,.125]],.028,0x50392c,8,7)
    for(const side of [-1,1]){
      for(const seat of [.738,.809]){
        const y=-.108-.24*(seat-.775)
        props.cord([[0,y+.002,side*(seat-.012)],[0,y-.002,side*(seat+.012)]],
          .025,0xcf9d55,8,2)
      }
      const basket=group(carrying,0,-.108,.775*side)
      const rope=surface(basket,'箩筐与吊绳',mats.silk)
      produce(rope,0,-.85,.232,side>0)
      for(let i=0;i<4;i++){
        const a=i*PI*.5+PI/4
        rope.cord([[0,.013,0],[.116*sin(a),-.454,.116*cos(a)],[.225*sin(a),-.69,.225*cos(a)]],
          .0065,0x78502c,5,4)
      }
      rope.oval(0,0,0,.029,.029,.024,0x60432d)
      rope.finish()
      panniers.push(basket)
    }
  }else parasol(props,p)
  props.finish()
  return {carrying,panniers}
}

function beat(t,start,peak,release,end) {
  return smoothstep(t,start,peak)*(1-smoothstep(t,release,end))
}

// Each pair shares a sequence. A spoken response can interrupt inspection
// or a sip, but never restarts the seller's hand in the middle of a task.
function counterVisit(stall,index) {
  const visitor={x:stall.buyerX,z:stall.buyerZ,beat:{}}
  const cycle=[9.75,12.6,14.1,13.26,10.9,11.73][index]
  const offset=[9.03,6.24,3.45,.1,7.4,5.68][index]
  let step=0,listen=0,answer=0,sip=0,direction=0
  function update(t,dt,player,state,revealing) {
    const phase=((t+offset)%cycle)*10/cycle
    const call=state.marketCall?.id===stall.id ? state.marketCall : null
    const reply=state.marketReply?.id===stall.id ? state.marketReply : null
    const hear=call ? (call.close ? .46 : 1) : Number(state.marketAnswering===stall.id)
    const ease=1-Math.exp(-6.4*dt)
    const action=visitor.beat
    action.handle=beat(phase,0,.69,3.31,4.38)
    action.lift=beat(phase,.79,1.58,2.49,3.22)
    action.turn=beat(phase,1.36,2.29,3.21,3.87)
    action.present=beat(phase,3.67,4.7,5.87,6.93)
    action.watch=beat(phase,3.1,3.98,6.49,7.96)
    action.nod=beat(phase,5.19,5.47,5.56,6.1)
    if(stall.kind==='tea'){
      // Sample the attachment interval on the same clock as the customer.
      // Re-entering town mid-gesture restores the cup to the right place.
      action.reach=beat(phase,.02,.71,6.79,7.69)
      action.grip=beat(phase,.5,.94,6.49,6.96)
      action.teaLift=beat(phase,1.01,1.98,5.54,6.38)
      action.bend=action.reach*(1-action.teaLift)
      // The ceramic sample peaks about 90 ms after its onset.
      action.setDown=phase>=6.30 && phase<6.43
    }
    listen=lerp(listen,hear,ease)
    answer=lerp(answer,reply?.gesture??0,ease)
    const notice=max(listen,answer)
    const choose=beat(phase,2.64,3.53,4.56,5.31)
    const examine=beat(phase,.41,1.57,3.96,5.24)
    const drink=stall.kind==='tea' ? beat(phase,5.98,6.97,7.8,8.89) : 0
    sip=lerp(sip,drink*(1-notice),1-Math.exp(-(reply?13:8)*dt))
    const distance=Math.hypot(player.x-stall.buyerX,player.z-stall.buyerZ)
    const grounded=player.y<3.2 && !state.flying
    const moveOver=grounded ? 1-smoothstep(distance,.46,1.26) : 0
    // Choose the empty side when someone approaches. Keep it until the
    // passer clears the counter so a small heading change cannot swap feet.
    if(distance>1.37 || !grounded || revealing)direction=0
    if(!direction && moveOver>0)direction=(player.z-stall.buyerZ)*stall.side<0 ? -1 : 1
    const sidestep=direction*moveOver
    step=revealing ? sidestep : lerp(step,sidestep,1-Math.exp(-5.6*dt))
    visitor.x=stall.buyerX+stall.side*.074*abs(step)
    visitor.z=stall.buyerZ-stall.side*.574*step
    const seller=Math.atan2(visitor.x-stall.x,visitor.z-stall.actorZ)
    const goods=Math.atan2(visitor.x-stall.side*stall.front,visitor.z-stall.z)
    const look=max(notice,beat(phase,4.02,4.76,5.34,6.39))
    visitor.yaw=seller+.13-.081*examine
    visitor.focus=lerp(goods,seller,look)-visitor.yaw
    visitor.pitch=lerp(-.41-.12*examine,.025,look)
    visitor.nod=beat(phase,5.8,6.09,6.19,6.61)+answer*.58*(1+sin(5.2*t))
    visitor.point=max(choose*.86,answer)*(1-sip)
    visitor.reply=reply
    visitor.sip=sip
    visitor.lean=examine*(1-notice)
    visitor.step=step
    return visitor
  }
  function reset(){
    step=listen=answer=sip=direction=0
  }
  return {body:visitor,update,reset}
}

// A load responds to changes of pace and heading. Its suspension continues
// past the stop, independently of the walk cycle and the porter's glance.
function suspendedLoad(load,chest) {
  const {carrying,panniers}=load
  const upright=new T.Quaternion()
  const swings=panniers.map(()=>({pitch:0,roll:0,dx:0,dz:0}))
  let lastSpeed=0,lastYaw=0,turn=0,acceleration=0
  return (spot,cycle,dt,reset)=>{
    const speed=spot.speed
    const delta=spot.yaw-lastYaw
    if(reset){
      turn=acceleration=0
      for(const s of swings)s.pitch=s.roll=s.dx=s.dz=0
    }else if(dt>0){
      const blend=1-Math.exp(-8.5*dt)
      turn=lerp(turn,clamp(Math.atan2(sin(delta),cos(delta))/dt,-2,2),blend)
      acceleration=lerp(acceleration,clamp((speed-lastSpeed)/dt,-3,3),blend)
    }
    lastYaw=spot.yaw
    lastSpeed=speed
    const beat=cycle*2*PI
    carrying.position.set(-.169,1.451,.009)
    carrying.rotation.set(.56*spot.grade-chest.rotation.x+.029*sin(beat-.55)*speed-.014*acceleration,
      -.54*chest.rotation.y-.038*turn,0,'YXZ')
    upright.copy(chest.quaternion).multiply(carrying.quaternion).invert()
    for(let i=0;i<panniers.length;i++){
      const s=swings[i], side=i*2-1
      const pitch=.036*sin(beat-.47*i)*speed-.052*acceleration
      const roll=.043*cos(beat-.66*i)*speed+turn*(.102*speed-.052*side)
      // Integrate in short steps, even on the first frame after a slow tab.
      let remaining=min(dt,.1)
      while(remaining>0){
        const h=min(remaining,1/90)
        const tension=22+4*i
        s.dx+=h*(tension*(pitch-s.pitch)-3.65*s.dx)
        s.dz+=h*(tension*(roll-s.roll)-3.65*s.dz)
        s.pitch+=h*s.dx
        s.roll+=h*s.dz
        remaining-=h
      }
      const basket=panniers[i]
      basket.quaternion.copy(upright)
      basket.rotateX(s.pitch)
      basket.rotateZ(s.roll)
    }
  }
}

function shopperHands(parent,head,p,mats) {
  const {carry}=p
  const tea=carry==='cup', cup=tea||carry==='bowl'
  const left=sleeve(parent,-1,p,mats,cup?'cup':carry?'handle':'open')
  const right=sleeve(parent,1,p,mats)
  if(cup)vessel(left.anchor,mats,tea)
  const load=carry&&!cup ? cargo(carry==='pole'?parent:left.anchor,p,mats) : null
  const target=new T.Vector3(),rim=new T.Vector3(),euler=new T.Euler()
  const balance=carry==='pole'&&suspendedLoad(load,parent.parent)
  if(carry==='parasol')load.carrying.rotation.x=PI/2
  return (time,spot,pose,cycles,visitor,dt,reset)=>{
    const speed=visitor?0:spot.speed
    const stride=sin(cycles*2*PI)
    const point=visitor?spot.point:spot.browse
    if(cup){
      const sip=spot.sip
      // Solve from the animated lip in chest space, including head nod,
      // rather than driving the cup from a guessed elbow angle.
      target.set(0,1.558,-.102).add(head.model.position)
        .applyQuaternion(head.pivot.quaternion).add(head.pivot.position)
      const tilt=.062+.52*sip, inspect=tea?0:spot.lean
      rim.set(0,.081,.064).applyEuler(euler.set(tilt,0,0))
      target.sub(rim)
      const x=lerp(-.114+.06*inspect,target.x,sip)
      const y=lerp(1.169+.116*inspect+.062*point+.009*sin(2*time),target.y,sip)
      const z=lerp(-.338-.048*inspect,target.z,sip)-.092*sin(PI*sip)
      left.reach(x,y,z,tilt,.24*inspect,-.22*inspect)
      const support=max(sip,inspect)
      right.reach(lerp(.148,x+.101,support),lerp(1.093+.11*point,y-.024,support),
        lerp(-.181-.179*point,z+.042,support),1.24-1.17*support,.79-1.23*support,-.07-1.4*support)
      return
    }
    if(carry==='pole'){
      const {carrying}=load
      balance(spot,cycles,dt,reset)
      target.set(0,-.023,-.345).applyQuaternion(carrying.quaternion).add(carrying.position)
      left.reach(target.x,target.y,target.z,carrying.rotation.x,carrying.rotation.y)
    }else if(carry==='basket'){
      left.reach(-.394,.954+.013*stride*speed+.057*point,-.103-.092*stride*speed-.017*point,
        .062*sin(PI*2*cycles-.92)*speed,.05,.057)
    }else if(carry==='parasol'){
      left.reach(-.192,1.207+.012*stride*speed,-.258,-PI/2+.27+.021*stride,-.043,.088)
    }else{
      left.reach(-.131,1.056+.037*point,-.178-.064*point,1.04,-.78,-.11)
    }
    if(visitor){
      right.reach(.179-.072*point,1.025+.198*point,-.191-.259*point,
        .82+.81*point,.84-.54*point,.11+.67*point)
    }else if(carry==='basket'){
      right.reach(.227-.084*point,.883+.211*point,
        -.069+pose.right.swing*.44*speed-.352*point,.28+1.28*point,.14+.31*point,-.08-.61*point)
    }else right.swing(pose.right,carry==='pole' ? .68 : .93)
  }
}

function shopper(root,p,stall,mats,shadow,index) {
  const phase=1.73*index
  const visit=stall && counterVisit(stall,index)
  const walker=stall ? null : createWalker(p,phase)
  const spot=stall?visit.body:walker.body
  const body=group(root)
  body.name=p.name
  body.scale.setScalar(p.size)
  const hips=group(body)
  const chest=joint(hips,0,1.05)
  const head=joint(chest.model,0,1.494)
  const portrait=streetPortrait(head.model,mats,p)
  jacket(chest.model,p,mats)
  const feet=footwork(body,hips,p,mats)
  const gesture=shopperHands(chest.model,head,p,mats)
  const contact=new T.Mesh(shadow.geometry,shadow.material)
  contact.rotation.x=-PI/2
  body.add(contact)
  const locomotion=createLocomotion()
  const slope=new T.Vector3(), normal=new T.Vector3(0,0,1)
  const pole=p.carry==='pole'
  let mouth=0,lastFoot,look=0,gaze=0,pitch=0,grade=0,chestTurn=0
  function update(time,dt,player,state,reset,revealing){
    const t=time+phase
    if(reset){
      if(stall)visit.reset()
      else walker.reset()
      lastFoot=undefined
      mouth=look=gaze=pitch=grade=chestTurn=0
    }
    if(stall)visit.update(time,dt,player,state,revealing)
    else {
      const grounded=abs(player.y-streetHeight(spot.x,spot.z))<1.8&&!state.flying
      walker.advance(time,dt,player,state.marketBodies??[],grounded,revealing)
    }
    const {x,z,yaw}=spot
    const y=spot.y=streetHeight(x,z)
    const distance=Math.hypot(x-player.x,z-player.z,y-player.y)
    const entering=revealing||!body.visible
    body.visible=distance<48
    if(!body.visible)return
    body.position.set(x,y+.006,z)
    body.rotation.y=yaw
    contact.position.y=.013
    const speed=stall?0:spot.speed
    const cycle=stall?phase:spot.cycle
    const planted=Math.floor(cycle*2)
    if(!stall && speed>.22 && lastFoot!==undefined && planted!==lastFoot && distance<(state.marketFoot?.range??6.4)) {
      state.marketFoot={x,z,range:distance,pitch:pole ? .74 : 1.03}
    }
    lastFoot=planted
    const pose=locomotion(t,cycle,speed,0,1-speed)
    mouth=lerp(mouth,(spot.reply?.mouth??0)*.83,1-Math.exp(-33*dt))
    const sip=spot.sip??0
    let turn=spot.focus ?? .059*sin(.8*t)
    if(!stall){
      const call=state.marketCall && stalls.find(k=>k.id===state.marketCall.id)
      const hearing=call ? 1-smoothstep(Math.hypot(call.x-x,call.actorZ-z),3.5,8.7) : 0
      const dx=x-(hearing?call.x:player.x),dz=z-(hearing?call.actorZ:player.z)
      const delta=Math.atan2(dx,dz)-yaw
      const angle=Math.atan2(sin(delta),cos(delta))
      const glance=(hearing ? .72*hearing : 1-smoothstep(distance,1.2,2.8))*(1-smoothstep(abs(angle),1.16,2.23))
      turn+=clamp(angle,-.84,.84)*glance+spot.browse*(p.bank??0)*.29
    }
    const focus=turn*(1-sip)
    const incline=stall ? lerp(spot.pitch,.018,sip) : -.061-.42*spot.browse
    // Lead with the eyes, then the head. The shoulder beneath a yoke can
    // only turn a fraction of the way before it would pull the load around.
    gaze=lerp(gaze,focus,1-Math.exp(-19*dt))
    look=lerp(look,gaze,1-Math.exp(-7*dt))
    chestTurn=lerp(chestTurn,look*(pole?.072:.23),1-Math.exp(-(pole?3.2:5)*dt))
    pitch=lerp(pitch,incline,1-Math.exp(-6.4*dt))
    const lean=spot.lean??spot.browse
    const nod=(spot.nod??0)*.096
    hips.position.set(pose.shift+.76*pose.roll+.021*lean-(pole?.015:0),
      pose.rise+.003*sin(2*t)-.014*speed-.011*lean-(pole?.018:0),0)
    hips.rotation.y=pose.twist
    if(!stall && !p.bank){
      const dx=.778*sin(yaw),dz=.778*cos(yaw)
      const incline=Math.atan2(streetHeight(x-dx,z-dz)-streetHeight(x+dx,z+dz),1.556)
      grade=lerp(grade,incline,1-Math.exp(-6.7*dt))
    }
    spot.grade=grade
    const leanForward=-.039-.094*lean-.055*Number(pole)-.038*sip-.157*max(0,grade)
    const chestWeight=pole?.52:1
    chest.pivot.rotation.set(pose.chestPitch*chestWeight+leanForward,
      pose.chestYaw*chestWeight-pose.twist+chestTurn,pose.chestRoll*chestWeight+.032*Number(pole))
    head.pivot.rotation.set(.73*pitch+pose.nod-nod+.02*sip+.43*grade,
      pose.look*(1-sip)+.85*look-chestTurn,pose.tilt-.024*lean)
    portrait(distance,t,mouth,clamp(-.59*gaze-2*(gaze-look),-1,1),.86*incline-.32*sip)
    feet(t,spot,pose,speed,cycle,stall,distance<21,dt)
    gesture(t,spot,pose,cycle,stall,dt,entering)
    if(!stall&&!p.bank){
      slope.set(3.15*PI/20*sin(x*PI/20),1,0).normalize()
      slope.applyAxisAngle(T.Object3D.DEFAULT_UP,-yaw)
      contact.quaternion.setFromUnitVectors(normal,slope)
    }
  }
  return {spot,update}
}

export function createShoppers(scene, soft) {
  const mats=palette()
  const root=group(scene)
  root.name='沿河赶集'
  const shadow={
    geometry:new T.PlaneGeometry(1.06,.90),
    material:new T.MeshBasicMaterial({map:soft,color:0x180f09,transparent:true,opacity:.61,depthWrite:false})
  }
  let index=0
  function make(style,stall){
    const age=['young','young','adult','adult','young','young','adult','adult','young','adult','adult','young','old','adult']
    const skin=style.cap?[0xc29170,0xc29877,0xbe8861]:[0xd6a483,0xe1b291,0xe5b699]
    const p={skin:skin[index%3],apron:0xdbc49a,faceSeed:27+index,faceAge:age[index],...style}
    return shopper(root,p,stall,mats,shadow,index++)
  }
  const actors=[...stalls.map(s=>make(buyers[s.id],s)),...routes.map(r=>make(r,null))]
  const visitors=Object.fromEntries(stalls.map((s,i)=>[s.id,actors[i].spot]))
  const bodies=actors.map(a=>a.spot)
  for (const table of produceTables) {
    const shelf=group(root,table.x,1.212+table.top,table.z)
    const wares=surface(shelf,'街边时蔬与鲜果',mats.silk)
    for(const i of [-1,0,1])produce(wares,i*.726,0,.336,i===table.side)
    wares.finish()
  }
  const fabrics=Object.values(mats)
  let started=0, restart, wasVisible=false
  return (time,dt,player,dark,state)=>{
    state.marketFoot=null
    const reset=restart!==state.restartId
    if(reset){
      started=time
      restart=state.restartId
    }
    const light=1-smoothstep(dark,.08,.56)
    root.visible=light>.001&&!state.bell&&player.y<40
    state.marketBodies=root.visible&&light>.48 ? bodies : null
    state.marketVisitors=visitors
    const revealing=!wasVisible || reset
    wasVisible=root.visible
    if(!root.visible)return
    for(const mat of fabrics){
      mat.transparent=light<.999
      mat.forceSinglePass=true
      mat.opacity=light
    }
    shadow.material.opacity=.76*light
    for(const actor of actors)actor.update(time-started,dt,player,state,reset,revealing)
  }
}
