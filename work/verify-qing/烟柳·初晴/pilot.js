import * as T from 'three'
import {ground,surface,spring,lipZ,onPier,ferryX,ferry} from './ground.js'
import {clamp,lerp,smoothstep} from './materials.js'
import {crossing,bridgeLanding} from './cloudbridge.js'
import {cataracts,courts,galleryAt,deckLevel,canopyHeight} from './ranges.js'
import {inHeadwater} from './watersheds.js'
import {rockTop} from './outcrops.js'
import {stalls} from './stalls.js'
import {canPass} from './footTraffic.js'
import {sampleTakeoff,releaseTime,revealEnd} from './takeoff.js'
import {act,approach,aboveTerrace,directView,ending,nearBell,terrace,nightRoute,nightEnd} from './ritual.js'
import {airControl} from './airControl.js'
import {dragonJourney,airRadius,ceiling} from './dragonRide.js'

const {sin,cos,hypot,atan2,max,min,abs}=Math
const up=new T.Vector3(0,1,0)
const damp=(a,b,k,dt)=>lerp(a,b,1-Math.exp(-dt*k))
const delta=(target,start)=>atan2(sin(target-start),cos(target-start))
const inBounds=(x,z)=>hypot(x,z)<airRadius
const quayRange=7.12
const quayFov=46.5

export function makePilot(camera, avatar, boxes, controls, arriveAtBell=false) {
  const keys=controls.keys
  const point=avatar.root.position
  const look=new T.Vector3(),back=new T.Vector3(),right=new T.Vector3()
  const state={flying:false,flight:0,launch:null,landing:null,tour:null,heading:0,pitch:0,turn:0,speed:0,face:0}
  let vx=0,vz=0,altitude=0,camRange=quayRange,bridgeLift=0
  let retract=false,autoView=false,bank=0,orbit=0,closeup=0,arcAngle=0,tiltBlend=0
  let ringOnLanding=false, canopy=0
  let shoreView=null
  const air=airControl(state,controls)
  const journey=dragonJourney(state,camera,avatar,controls,flightFloor,air)
  function summit(skip){
    vx=vz=0
    retract=autoView=false
    orbit=closeup=bank=tiltBlend=canopy=0
    journey.summon(skip)
  }
  function ring(){
    if(state.dragon){
      if(state.dragon.phase==='waiting')journey.board()
      else if(state.dragon.phase==='riding')journey.leave(true)
      return
    }
    if(state.flying&&!state.landing&&!state.launch&&aboveTerrace(point)){
      toggleFlight()
      ringOnLanding=true
      return
    }
    if(!nearBell(point,state))return
    state.bell=approach(point,state,camera)
    vx=vz=0
    state.flight=0
    autoView=false
    controls.dx=controls.dy=0
    controls.ceremony(false,true)
  }
  function dismiss(){
    ringOnLanding=false
    if(state.tour!==null){
      state.tour=null
      // follow() reads air.yaw on the very frame the tour hands back control.
      air.reset()
      controls.ceremony(false,false)
    }
    if(state.bell)summit(true)
  }
  function restart() {
    state.dragon=state.bell=state.tour=null
    state.riding=0
    ringOnLanding=false
    controls.ceremony(false,false)
    controls.bearing()
    avatar.root.rotation.set(0,0,0)
    point.set(-8.66,1.206,27.45)
    state.restartId=(state.restartId??0)+1
    Object.assign(state,{heading:.186,pitch:-.129,flying:false,flight:0,launch:null,landing:null,face:0,speed:0,turn:0})
    air.reset()
    vx=0;vz=0;altitude=1.206;camRange=quayRange;bridgeLift=0
    camera.fov=quayFov
    shoreView=null
    retract=autoView=false
    orbit=closeup=bank=tiltBlend=canopy=0
    avatar.resetGait?.()
    controls.mode(false)
  }
  function atBuilding(x,z,y,margin=.33) {
    return boxes.some(b=> x>b.minX-margin&&x<b.maxX+margin&&z>b.minZ-margin&&z<b.maxZ+margin&&
      y<b.top+.06&&y+1.76>b.bottom)
  }
  function route(x,z) {
    if(!inBounds(x,z))return false
    const span=crossing(x,z)
    if(span)return abs(span.side)<1.27
    const ridge=galleryAt(x,z)
    if(ridge)return abs(z-ridge.z)<1.26
    if(inHeadwater(x,z,cataracts))return false
    if(onPier(x,z))return onPier(x,z,.46)
    if (abs(z)>=1.7 && abs(z)<=2.67 && abs(x)<10.04)return false
    if (z>-44 && z<57.2 && abs(x)<6.80 && abs(z)>1.7)return false
    if(z>lipZ-8.4 && z<lipZ+.55){
      const {center,width}=spring(z)
      if(abs(x-center)<width*.5+1.37)return false
    }
    const y=surface(x,z)
    if(y<.24 || rockTop(x,z)>y+.21 || atBuilding(x,z,y))return false
    const k=.34
    return max(abs(surface(x+k,z)-y),abs(surface(x-k,z)-y),
      abs(surface(x,z+k)-y),abs(surface(x,z-k)-y))<.365
  }
  // A nearby bank can be a long way up a cliff, or on the far side of
  // a tree. Test the same corridor the sword will actually travel.
  function landingFloor(x,z,tx,tz){
    const steps=Math.ceil(hypot(tx-x,tz-z)/.68)
    let highest=0
    for(let i=steps;i>0;i--){
      const u=i/steps
      highest=max(highest,flightFloor(lerp(x,tx,u),lerp(z,tz,u)))
      if(highest>point.y+1.4)break
    }
    return highest
  }
  function landPoint() {
    if(aboveTerrace(point))return terrace
    const span=galleryAt(point.x,point.z,2.4)
    if(span && point.x>=span.start && point.x<=span.end && point.y>span.h-10){
      const y=deckLevel(span,(point.x-span.start)/span.length)
      return new T.Vector3(point.x,y,span.z)
    }
    if(point.y>37 && abs(point.x-10)<9 && point.z< -83 && point.z> -103){
      return bridgeLanding
    }
    for(const {x,z,dx,dz,dropX,dropZ} of courts){
      if(abs(point.x-x)>dx || abs(point.z-z)>dz)continue
      if(route(point.x,point.z) && !overhead(point.x,point.z))break
      if(route(dropX,dropZ) && !overhead(dropX,dropZ)){
        return new T.Vector3(dropX,surface(dropX,dropZ),dropZ)
      }
    }
    const around=hypot(vx,vz)>.12?atan2(vx,-vz):state.heading
    const limit=max(point.y,1.28)
    let choice=null,best=Infinity
    for(let r=0;r<=39 && r<best;r+=.64){
      const n=r===0?1:Math.ceil(r*5.4+5)
      for(let a=0;a<n;a++){
        const angle=around+(a%2===0?1:-1)*Math.ceil(a/2)*Math.PI*2/n
        const x=point.x+sin(angle)*r,z=point.z-cos(angle)*r
        if (abs(x)<10.24 && abs(z)>1.46 && abs(z)<4.1)continue
        const y=surface(x,z)
        if(y<.24 || y>limit || !route(x,z) || overhead(x,z))continue
        // A dry toe of rock may pass a single foot test. Prefer a wider
        // shelf where the traveller can take a step after touching down.
        const room=max(abs(surface(x+.89,z)-y),abs(surface(x-.89,z)-y),
          abs(surface(x,z+.89)-y),abs(surface(x,z-.89)-y))
        const score=r+9*smoothstep(room,.19,.95)+2*(1-smoothstep(y,.24,.78))
        if(score>=best || landingFloor(point.x,point.z,x,z)>point.y+1.4)continue
        best=score
        choice=new T.Vector3(x,y,z)
        if(score===r)return choice
      }
    }
    return choice
  }
  // At a low landing, a cliff immediately in front can hide the whole lake.
  // Look along the nearest open stretch of bank while the sword settles.
  function coastBearing(p) {
    if(p.y>5 || point.y>17 || hypot(p.x,p.z)<210)return null
    const ahead=(angle,r)=>ground(p.x+sin(angle)*r,p.z-cos(angle)*r)-p.y
    if(ahead(state.heading,13)<4 && ahead(state.heading,6)<3)return null
    let overlook=null
    for(let i=1;i<=6;i++)for(const sign of [-1,1]){
      const angle=state.heading+sign*i*Math.PI/12
      if(ahead(angle,6)>1.5 || ahead(angle,13)>2 || ahead(angle,23)>3)continue
      if(route(p.x+sin(angle),p.z-cos(angle)))return angle
      if(overlook===null && ahead(angle,6)<0)overlook=angle
    }
    return overlook
  }
  function overhead(x,z,margin=.96) {
    const y=surface(x,z)
    if(canopyHeight(x,z)>y+2.4)return true
    return boxes.some(b=>x>b.minX-margin&&x<b.maxX+margin&&z>b.minZ-margin&&z<b.maxZ+margin&&b.bottom>y+1.7)
  }
  function toggleFlight(){
    if(state.bell)return
    if(state.dragon?.phase==='waiting'){
      journey.leave(false)
      toggleFlight()
      if(state.launch)state.tour=0
      return
    }
    if(state.dragon?.phase==='riding')return journey.leave(true)
    if(state.dragon&&state.dragon.phase!=='departing')return
    if(state.tour!==null)dismiss()
    if(!state.flying) {
      if(state.launch){
        retract=!retract
        controls.mode(false,false,!retract)
        return
      }
      if(overhead(point.x,point.z,.4)){
        controls.tip('请先走出檐下再起剑')
        return
      }
      state.launch=sampleTakeoff(0)
      retract=false
      autoView=true
      const side=delta(state.heading,state.face)
      // A three-quarter view keeps the summoning hand and the jump in silhouette.
      arcAngle=side>.36 ? max(0,1.07-side) : min(0,-.856-side)
      controls.mode(false,false,true)
    } else if(state.landing) {
      ringOnLanding=false
      shoreView=null
      state.landing=null
      state.pitch=0
      air.reset()
      altitude=max(point.y+3.4,5)
      controls.mode(true)
    } else {
      state.landing=landPoint()
      shoreView=state.landing?coastBearing(state.landing):null
      if(!state.landing)controls.tip('此处没有落脚地，靠近岸边或山台再试')
      else {
        state.launch=null
        controls.mode(true,true)
      }
    }
  }
  function prepareFlight(dt) {
    const time=state.launch.time+dt*(retract?-1.65:1)
    if(time<=0 || time>=revealEnd) {
      state.launch=null
      if(retract)controls.mode(false)
      return
    }
    state.launch=sampleTakeoff(time)
    if(!state.flying && time>=releaseTime) {
      state.flying=true
      air.reset()
      altitude=surface(point.x,point.z)+16.5
      controls.mode(true)
    }
  }
  function flightFloor(x,z) {
    let floor=max(.08,surface(x,z),rockTop(x,z),canopyHeight(x,z))+.94
    for(const b of boxes) {
      if(x>b.minX-.85&&x<b.maxX+.85&&z>b.minZ-.85&&z<b.maxZ+.85)
        floor=max(floor,b.top+1.38)
    }
    if(abs(x)<10.9 && abs(z)<3.55)floor=max(floor,3.4+3.16*cos(x*Math.PI/20))
    if(crossing(x,z))floor+=1.06
    const ridge=galleryAt(x,z,1.45)
    if(ridge){
      const t=clamp((x-ridge.start)/ridge.length,0,1)
      floor=max(floor,deckLevel(ridge,t)+3.3+1.5*(1-sin(Math.PI*t)))
    }
    return floor
  }
  function free(x,z) {
    return route(x,z)&&canPass(x,z,point,state)&&(!state.launch||!overhead(x,z,.4))
  }
  function walk(dx,dz){
    const oldX=point.x, oldZ=point.z
    const lane=Math.abs(oldZ)
    if(onPier(oldX,oldZ) && abs(oldX-ferryX(oldZ))>ferry.half-.76){
      const bend=ferryX(oldZ+dz)-ferryX(oldZ)
      const side=Math.sign(oldX-ferryX(oldZ))
      if(side*(dx-bend)>0 && !onPier(oldX+dx,oldZ+dz,.47))dx=bend
    }
    const span=crossing(oldX,oldZ)
    if(span && abs(span.side)>.85 && Math.sign(dx*.925+dz*.38)===Math.sign(span.side)){
      // Slide along the parapet when approaching the arch at a shallow angle.
      const travel=dx*.38-dz*.925
      dx=travel*.38
      dz=travel*-.925
    }
    // Guide a diagonal approach around the stone posts at each end of the arch.
    if(abs(oldX)>=10.04&&abs(oldX)<10.75&&oldX*dx<0&&lane>1.48&&lane<2.85&&abs(dx)>abs(dz)){
      dz=-Math.sign(oldZ)*abs(dx)
    }
    if (free(oldX+dx,oldZ))point.x+=dx
    if (free(point.x,oldZ+dz))point.z+=dz
    else if((lane<3.25&&lane>2.62||lane<=1.7&&abs(point.x)>8.72)&&abs(point.x)<10.18&&abs(dz)>.002){
      const sideStep=point.x+Math.sign(point.x)*abs(dz)*.88
      if(free(sideStep,point.z))point.x=sideStep
    }
    point.y=surface(point.x,point.z)+.007+(state.launch?.rise??0)
  }
  function fly(dt) {
    let x=point.x+vx*dt,z=point.z+vz*dt
    const r=max(1,hypot(x,z)/airRadius)
    x/=r
    z/=r
    const clearance=flightFloor(x,z)
    let desired=clearance
    // A time-based approach slope leaves enough climbing distance even at full speed.
    for(let j=1;j<=16;j++){
      const ahead=j*.2
      const floor=flightFloor(x+vx*ahead,z+vz*ahead)
      desired=max(desired,min(point.y+19,floor-max(0,ahead-.96)*15))
    }
    if(!state.launch)altitude=point.y+air.lift/3.2
    altitude=clamp(max(altitude,desired),1.15,ceiling)
    const change=clamp((altitude-point.y)*3.2,-18,22)*dt*(state.launch?.climb??1)
    point.y=clamp(point.y+change,1.02,ceiling)
    if (clearance<=point.y+.31*(state.launch?.climb??1)) {
      point.x=x;point.z=z
      point.y=max(point.y,clearance)
    }
  }
  function descend(dt) {
    const p=state.landing
    if(shoreView!==null)state.heading+=clamp(delta(shoreView,state.heading)*2.25,-1.09,1.09)*dt
    if(p===bridgeLanding)state.pitch=damp(state.pitch,-.129,2.87,dt)
    else if(p.y<41)state.pitch=damp(state.pitch,clamp(state.pitch,.135,.53),4,dt)
    const distance=hypot(p.x-point.x,p.z-point.z)
    if(distance>.03){
      const speed=p===terrace?min(7.6,2.05+distance*1.76):min(16,5+distance*1.2)
      const fraction=min(1,dt*speed/distance)
      const x=lerp(point.x,p.x,fraction),z=lerp(point.z,p.z,fraction)
      const clearance=max(flightFloor(x,z),p.y+1)
      if(clearance>point.y+.35)point.y+=min(dt*16,clearance-point.y)
      else {
        point.x=x;point.z=z
        // Start descending while gliding over open water, but wait above
        // an intervening roof or canopy until the whole path clears it.
        if(p!==terrace && p!==bridgeLanding){
          const floor=max(clearance,landingFloor(x,z,p.x,p.z),p.y+distance*.26)
          point.y-=dt*clamp((point.y-floor)*2.7,0,16)
        }
        point.y=max(point.y,clearance)
      }
      return
    }
    const height=point.y-p.y
    point.y-=min(height,dt*clamp(height*2.42,1.7,24))
    if(height<.04) {
      point.copy(p);point.y+=.007
      state.flying=false
      state.landing=null
      shoreView=null
      state.pitch=clamp(state.pitch,-.14,.18)
      vx=vz=0
      controls.mode(false)
    }
  }
  function canSee(x,y,z) {
    if(y<ground(x,z)+.23)return false
    return !boxes.some(b=>x>b.minX-.3&&x<b.maxX+.3&&z>b.minZ-.3&&z<b.maxZ+.3&&y>b.bottom-.18&&y<b.top+.25)
  }
  // Check the whole boom before shifting it sideways. A canopy behind the
  // player can otherwise snag the lens on the way out of a market stall.
  function clearCounters(offset,distance) {
    const endZ=look.z+back.z*distance
    for (const booth of stalls) {
      const inward=booth.side*right.x
      if (inward<=0 || abs(booth.x-point.x)>4.35) continue
      const along=abs(booth.z-clamp(booth.z,min(look.z,endZ),max(look.z,endZ)))
      if (along>=5.1) continue
      const overhang=booth.kind==='tea'?1.60:1.29
      const margin=lerp(overhang,.855,smoothstep(-booth.side*back.x,0,.64))
      const room=booth.front-margin-booth.side*look.x
      offset=lerp(clamp(room/inward,0,offset),offset,smoothstep(along,3.46,5.1))
    }
    return offset
  }
  function follow(dt) {
    const {pitch,heading,flight,launch}=state
    const piloting=state.flying&&!state.landing&&state.tour===null
    const centre=launch?launch.climb:flight
    const widthRatio=clamp(camera.aspect/1.65,.35,1)
    orbit=damp(orbit,autoView&&launch?arcAngle*launch.arc:0,8,dt)
    closeup=damp(closeup,launch?.closeup??0,12,dt)
    // Lower the camera pivot before entering a canopy. This keeps the
    // collision ray under the eaves, even while walking past a counter.
    const stall=!state.flying && !launch && stalls.find(s=>abs(s.x-point.x)<2.68 && abs(s.z-point.z)<3.7)
    const shelter=stall ? (1-smoothstep(abs(stall.x-point.x),1.97,2.68))*
      (1-smoothstep(abs(stall.z-point.z),2.34,3.7)) : 0
    canopy=damp(canopy,shelter,10,dt)
    const view=(piloting?air.yaw:heading)+orbit
    // Leave a strip of water in the foreground on the canal walk. Give
    // the shorter lens back to the player under roofs and on take-off.
    const quay=(1-flight)*(1-canopy)*(1-smoothstep(abs(point.x),10,16))*
      (1-smoothstep(abs(point.z-6),43,55))*smoothstep(controls.zoom,-2.36,-.25)
    const normalRange=lerp(5.95,quayRange,quay)-.59*flight+controls.zoom
    const distance=lerp(normalRange,clamp(normalRange,4.06,4.34),closeup)
    const walkingHeight=lerp(1.12,2.08+.495*quay-.61*canopy,smoothstep(normalRange,3.62,5.95))
    const height=lerp(lerp(walkingHeight,1.21,flight),1.11,closeup)
    const anchorY=lerp(1.28,height,smoothstep(camRange,.65,4.55))
    let offset=lerp(1.52+.23*quay-flight*.18,.60,closeup)*widthRatio*smoothstep(camRange,.6,4.25)*(1-centre)
    const bridge=galleryAt(point.x,point.z,8)
    let overlookLift=0
    if(bridge){
      const approach=max(bridge.start-point.x,point.x-bridge.end,abs(point.z-bridge.z)-1.6)
      offset*=lerp(.29,1,smoothstep(approach,3.8,8))
      // Looking across the valley puts the near handrail between the
      // camera and the traveller. Ease over it only on a sideways view.
      overlookLift=1.51*smoothstep(abs(cos(view)),.23,.91)*(1-smoothstep(approach,0,3.5))*(1-flight)
    }
    right.set(cos(view),0,sin(view))
    look.copy(point).addScaledVector(up,anchorY)
    tiltBlend=autoView?closeup:damp(tiltBlend,0,9,dt)
    const tilt=lerp(piloting?air.pitch:pitch,.097,tiltBlend)
    // Raise the sight line in camera space so the destination remains
    // visible above the traveller even when diving.
    const headroom=.133*centre*camRange
    look.x+=headroom*sin(view)*sin(tilt)
    look.y+=headroom*cos(tilt)
    look.z-=headroom*cos(view)*sin(tilt)
    back.set(-sin(view)*cos(tilt),sin(tilt),cos(view)*cos(tilt))
    if (!state.flying && !state.bell) offset=clearCounters(offset,distance)
    if(canSee(look.x+right.x*offset,look.y,look.z+right.z*offset))look.addScaledVector(right,offset)
    let limit=distance,lift=overlookLift,slope=0
    const hillside=(!state.flying || state.landing) && max(abs(point.x),abs(point.z))>120
    const maxGrade=hillside && point.y<6 ? .34 : 1.4
    for(let r=.3;r<distance;r+=.17) {
      const x=look.x+r*back.x,y=look.y+r*back.y,z=look.z+r*back.z
      if(abs(x)<10.25 && abs(z)<3.85){
        const deck=1.2+3.15*cos(x*Math.PI/20)
        lift=max(lift,(deck+1.56-y)*(1-smoothstep(abs(z),2.38,3.85))*min(2.5,distance/r))
      }
      // Let the camera rise over the near bank instead of collapsing into the traveller.
      let grade=max(slope,(max(rockTop(x,z),surface(x,z))+.37-y)/r)
      // On a sloping shore the offset camera ray can clear a ridge that
      // still hides the player. Include the line from the waist to the lens.
      if(hillside){
        const u=r/distance
        const dx=point.x+back.x*r+(look.x-point.x)*u
        const dz=point.z+back.z*r+(look.z-point.z)*u
        const waist=lerp(point.y+.76,look.y,u)+back.y*r
        grade=max(grade,(ground(dx,dz)+.19-waist)/r)
      }
      if(grade>maxGrade || !canSee(x,y+grade*r,z)){
        limit=max(.39,r-.2)
        break
      }
      slope=grade
    }
    camRange=min(limit,damp(camRange,limit,6,dt))
    bridgeLift=damp(bridgeLift,min(lift,5.2),12,dt)
    camera.position.copy(look).addScaledVector(back,camRange)
    camera.position.y+=max(bridgeLift,slope*camRange)
    camera.position.y=max(camera.position.y,ground(camera.position.x,camera.position.z)+.35,.55)
    camera.lookAt(look)
    bank=damp(bank,-.046*state.turn*flight,4.3,dt)
    camera.rotateZ(bank)
    avatar.root.visible=camRange>.88
    camera.fov=damp(camera.fov,lerp(50,quayFov,quay)+flight*4.5+max(0,state.speed-10)*.52-5*closeup,6,dt)
    camera.updateProjectionMatrix()
  }
  function step(dt,t) {
    if(state.dragon&&journey.step(dt,t)){
      vx=vz=0
      altitude=point.y
      if(state.dragon.phase==='departing')camRange=5.36+controls.zoom
      return
    }
    if(state.bell){
      controls.dx=controls.dy=0
      const distance=act(state,point,dt)
      avatar.root.rotation.set(0,-state.face,0)
      state.gait=avatar.update({time:t,dt,speed:state.speed,distance,groundAt:surface,ritual:state.bell})
      follow(dt)
      avatar.root.visible=true
      directView(camera,point,state.bell)
      if(state.bell.time>=ending)summit(false)
      return
    }
    const key=k=>keys.has(k)?1:0
    if(state.tour!==null || shoreView!==null){
      const steering=controls.dx||controls.dy||controls.x||controls.y||
        ['KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].some(k=>keys.has(k))
      if(steering||controls.inspect)shoreView=null
      if(state.tour!==null){
        if(steering)dismiss()
        else state.tour+=dt
      }
    }
    const turn=(key('ArrowRight')-key('ArrowLeft'))*1.64*dt+controls.dx
    if(abs(turn)>.002 || abs(controls.dy)>.002 || key('ArrowDown') || key('ArrowUp'))autoView=false
    if(state.launch)prepareFlight(dt)
    const piloting=state.flying&&!state.landing&&state.tour===null
    if(piloting){
      if(state.launch&&autoView)state.pitch=damp(state.pitch,0,5.4,dt)
      air.step(dt,false)
      vx=sin(state.heading)*air.speed
      vz=-cos(state.heading)*air.speed
    }else{
      state.heading+=turn
      state.pitch=clamp(state.pitch+controls.dy+(key('ArrowDown')-key('ArrowUp'))*dt,-.65,1.26)
      controls.dx=controls.dy=0
      const lateral=key('KeyD')-key('KeyA')+controls.x
      const ahead=key('KeyW')-key('KeyS')+controls.y
      const pace=key('ShiftLeft')||key('ShiftRight')?4.35:1.65
      const speed=state.launch||state.landing?0:pace/max(1,hypot(ahead,lateral))
      const h=state.heading
      const responsiveness=state.launch?16:11
      vx=damp(vx,(sin(h)*ahead+cos(h)*lateral)*speed,responsiveness,dt)
      vz=damp(vz,(-cos(h)*ahead+sin(h)*lateral)*speed,responsiveness,dt)
      if(state.launch&&state.launch.time>.32)vx=vz=0
    }
    const px=point.x,py=point.y,pz=point.z
    const grounded=!state.flying
    if(state.flying&&state.tour!==null){
      const [x,y,z,yaw,pitch]=nightRoute.evaluate(state.tour)
      state.heading=yaw
      state.pitch=pitch
      const clearance=flightFloor(x,z)
      altitude=lerp(y,max(y,clearance),state.launch?.climb??1)
      point.set(x,altitude,z)
      vx=(x-px)/dt
      vz=(z-pz)/dt
      if(state.tour>=nightEnd)dismiss()
    }
    else if(state.landing)descend(dt)
    else if(state.flying)fly(dt)
    else walk(vx*dt,vz*dt)
    const distance=hypot(point.x-px,point.z-pz)
    state.speed=distance/max(.0001,dt)
    const steering=piloting&&(air.drive||abs(air.steer)>.01||state.speed>.17)
    const target=state.landing||steering?state.heading:state.speed>.17?atan2(point.x-px,pz-point.z):state.face
    const facing=delta(target,state.face)
    state.face+=facing*(1-Math.exp(-(state.flying?7:13)*dt))
    state.turn=damp(state.turn,clamp(facing*1.55,-1,1),7,dt)
    const lift=state.landing?smoothstep(point.y-state.landing.y,.025,.9):Number(state.flying)
    state.flight=state.launch?.flight??damp(state.flight,lift,9,dt)
    if(state.flight<.001)state.flight=0
    const incline=piloting&&!state.launch ? .58*atan2(point.y-py,max(distance,12*dt)) : 0
    avatar.root.rotation.set(damp(avatar.root.rotation.x,incline,6,dt),-state.face,0,'YXZ')
    state.gait=avatar.update({time:t,dt,speed:state.speed,flight:state.flight,turn:state.turn,launch:state.launch,
      distance:grounded?distance:0,groundAt:surface})
    follow(dt)
    const inRange=state.flying&&!state.landing&&!state.launch&&aboveTerrace(point)
    controls.ceremony(!state.dragon&&(nearBell(point,state)||inRange),state.tour!==null,inRange)
    const showDirection=state.flying&&!inRange&&!state.launch&&!state.landing&&state.tour===null
    controls.bearing(showDirection?point:null,piloting?air.yaw:state.heading,terrace)
    if(ringOnLanding&&!state.flying&&state.flight<.03){
      ringOnLanding=false
      ring()
    }
  }
  restart()
  if(arriveAtBell){
    point.copy(terrace)
    point.y+=.007
    state.heading=0
    state.pitch=-.08
  }
  return {step,toggleFlight,restart,ring,dismiss,state}
}
