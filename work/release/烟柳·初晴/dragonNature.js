import {clamp,lerp,smoothstep,random} from './materials.js'
import {landings} from './ground.js'
import {summits,cataracts} from './ranges.js'

const {sin,cos,abs,max,min,hypot,atan2,exp}=Math
const landmarks=[...landings,...summits,...cataracts]
const damp=(a,b,rate,dt)=>lerp(a,b,1-exp(-rate*dt))
const angle=(a,b)=>atan2(sin(a-b),cos(a-b))

// Pick a fixed point in the valley. The eye may settle on it for a couple
// of seconds, but only the player's controls can move the flight path.
function findPerch(path,recent){
  const {center,yaw}=path
  let best=null,cost=Infinity
  for(const place of landmarks){
    const [x,y,z]=place
    const distance=hypot(x-center.x,z-center.z)
    const offset=angle(atan2(x-center.x,center.z-z),yaw)
    if(distance<24||distance>530||abs(offset)>.97||abs(y-center.y)>distance*.97)continue
    const bearing=clamp(offset,-.59,.59)
    const slope=clamp(atan2(y+4-center.y,distance),-.27,.22)
    // Two different peaks may line up in the same direction. Let the
    // dragon rest rather than nod at the same patch of sky every few seconds.
    const seen=recent.some(view=>view.place===place||
      hypot(view.bearing-bearing,view.slope-slope)<.24)
    if(seen)continue
    const last=recent[recent.length-1]
    const score=abs(abs(offset)-.49)+.00112*distance+(last&&last.bearing*bearing>0 ? .38 : 0)
    if(score<cost){best={place,bearing,slope,age:path.age};cost=score}
  }
  return best
}

// Per summon, so neither a restart nor a second call inherits a held
// glance, the end of a breath, or momentum from a previous flight.
export function flightMotion(){
  const rng=random(713)
  const recent=[]
  let nextLook=.88,holdUntil=0,held=null
  let air=.13,period=5.94,recoveryStart=-12,depth=0
  let heldAir=0,heldInhale=0,heldExhale=0
  const motion={
    phase:0,lead:0,lean:0,surge:0,brace:0,rush:0,gather:0,coast:0,unfurl:0,
    lookYaw:0,lookPitch:0,neckYaw:0,neckPitch:0,headTilt:0,regard:0,
    exertion:0,breathing:0,inhale:0,exhale:0,recovery:0,rest:0,
    attention,respire
  }
  function attention(path,dt){
    const {center,yaw,age,phase,speed}=path
    const m=motion
    const riding=phase==='riding'
    const idle=riding&&abs(speed)<3.2&&abs(path.pitch)<.17&&abs(path.steer)<.05
    m.rest=damp(m.rest,idle?1:0,idle?1.35:5.4,dt)
    let azimuth=0,elevation=0
    if(!idle){
      holdUntil=0
      nextLook=age+1.1
      if(abs(speed)>3.2)recent.length=0
    }else if(age>=nextLook){
      while(recent.length&&age-recent[0].age>24)recent.shift()
      held=findPerch(path,recent)
      if(held)recent.push(held)
      holdUntil=age+1.92+1.45*rng()
      const quiet=recent.length>1 ? 3+7*rng() : 0
      nextLook=holdUntil+3.1+3.6*rng()+quiet
    }
    const waiting=phase==='waiting'
    const meeting=waiting||phase==='boarding'
    if(meeting){
      // Measure from the last neck tip, not the saddle. Looking round a
      // bend moves the tip by several metres, especially during the leap.
      const eye=path.traveller
      const from=age>dt?path.spine[0].position:center
      const dx=eye.x-from.x, dz=eye.z-from.z
      const bearing=angle(atan2(dx,-dz),yaw)
      const slope=atan2(eye.y+1.57-from.y,hypot(dx,dz))
      const turn=waiting?smoothstep(path.time,1.61,3.03):1-smoothstep(path.time,.16,1.54)
      m.regard=waiting?smoothstep(path.time,1.47,2.53):1-smoothstep(path.time,.24,1.29)
      azimuth=clamp(bearing,-1.31,1.31)*turn
      elevation=clamp(slope-.143-path.pitch,-.48,.24)*turn
    }else if(riding){
      if(held&&age<holdUntil){
        const [x,y,z]=held.place
        azimuth=angle(atan2(x-center.x,center.z-z),yaw)*m.rest
        elevation=atan2(y+4-center.y,hypot(x-center.x,z-center.z))*m.rest
      }
      // Looking around with the right button only moves the camera.
      const aim=angle(path.heading,yaw)
      const follow=smoothstep(abs(aim),.035,.39)
      azimuth=lerp(azimuth,aim,follow)+.405*path.steer
      elevation+=.59*path.sightPitch-.086*abs(path.steer)
    }else{
      azimuth=.33*path.steer
    }
    if(!meeting)m.regard=0
    const step=dt===0?Infinity:dt
    const limit=meeting?1.31:.59
    m.lookYaw=damp(m.lookYaw,clamp(azimuth,-limit,limit),18,step)
    m.lookPitch=damp(m.lookPitch,clamp(elevation,meeting?-.48:-.27,.22),15,step)
    m.neckYaw=damp(m.neckYaw,m.lookYaw,idle?3.8:6.1,step)
    m.neckPitch=damp(m.neckPitch,m.lookPitch,idle?3.24:4.84,step)
    m.headTilt=damp(m.headTilt,m.neckYaw*(.178-.094*m.regard)+.16*(m.lookYaw-m.neckYaw),3.6,step)
  }
  function respire(path,dt){
    const m=motion
    // A single shoulder compression on entry into the current. The limbs
    // can stay in its wake through a bank, and fan out sooner on a hard stop.
    const fold=smoothstep(m.surge,.044,.33)
    const flow=smoothstep(path.speed,12,45)*(1-.48*fold)
    const flare=smoothstep(-m.surge,.045,.355)*smoothstep(path.forelegs.speed,3,21)
    m.gather=damp(m.gather,fold,fold>m.gather?12:5,dt)
    m.coast=damp(m.coast,flow,flow>m.coast?4.4:3.5,dt)
    m.unfurl=damp(m.unfurl,flare,flare>m.unfurl?10:3.35,dt)
    const demand=clamp(.69*m.rush+.47*abs(m.lean)+.88*max(path.pitch,0)+.42*abs(m.surge),0,1)
    m.exertion=damp(m.exertion,demand,demand>m.exertion?1.45:.31,dt)
    // A single long release after a hard run. Repeated taps cannot start
    // overlapping breaths. The next inhale continues from the same clock.
    if(m.surge<-.177&&m.exertion>.23&&path.age-recoveryStart>3.65){
      recoveryStart=path.age
      depth=min(1,.48+.72*m.exertion)
      heldAir=m.breathing
      heldInhale=m.inhale
      heldExhale=m.exhale
    }
    const elapsed=path.age-recoveryStart
    const catchBreath=smoothstep(elapsed,0,.29)*(1-smoothstep(elapsed,.43,2.27))
    m.recovery=depth*catchBreath
    if(elapsed<2.27){
      const catchUp=smoothstep(elapsed,0,.31)
      const release=smoothstep(elapsed,.19,.55)*(1-smoothstep(elapsed,.62,2.05))
      m.breathing=lerp(heldAir,.71+.29*depth,catchUp)*(1-smoothstep(elapsed,.3,1.88))
      m.inhale=heldInhale*(1-catchUp)
      m.exhale=lerp(heldExhale,depth*release,catchUp)
      air=.904
      return
    }
    air+=dt*(1+.56*m.exertion)/period
    if(air>=1){
      air-=1
      period=5.15+rng()*1.67
    }
    m.breathing=smoothstep(air,.015,.338)*(1-smoothstep(air,.408,.897))
    m.inhale=smoothstep(air,.036,.16)*(1-smoothstep(air,.185,.36))
    m.exhale=smoothstep(air,.397,.53)*(1-smoothstep(air,.578,.88))
  }
  return motion
}
