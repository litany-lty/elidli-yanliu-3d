import * as T from 'three'
import {clamp,lerp,smoothstep} from './materials.js'
import {terrace} from './ritual.js'
import {flightMotion} from './dragonNature.js'
import {flightInertia} from './dragonInertia.js'
import {hipJoint} from './dragonProportions.js'

const {sin,cos,PI,hypot,atan2,min,max,abs}=Math
export const airRadius=520
export const ceiling=232
export const dragonScale=1.04
const saddle=14
const spacing=.47*dragonScale
const up=new T.Vector3(0,1,0)
const forward=new T.Vector3(),left=new T.Vector3(),normal=new T.Vector3()
const basis=new T.Matrix4()
const angle=(a,b)=>atan2(sin(a-b),cos(a-b))
const damp=(a,b,k,dt)=>lerp(a,b,1-Math.exp(-dt*k))
const vector=()=>new T.Vector3()

// The rider sits on an actual spinal joint. Bend and climb propagate from
// that joint towards the tail with a fixed delay in seconds per metre.
function makeBody(){
  const spine=Array.from({length:101},()=>({
    position:vector(),wake:vector(),settle:vector(),rotation:new T.Quaternion(),yaw:PI,tilt:0,roll:0,load:0,stream:0,stroke:0,coil:0
  }))
  const seat=vector(),rider=new T.Quaternion()
  const joints=spine.map(b=>b.position)
  function straighten(heading){
    for(const bone of spine){
      bone.yaw=heading
      bone.settle.setScalar(0)
      bone.tilt=bone.roll=bone.load=bone.stream=bone.stroke=bone.coil=0
    }
  }
  function pose(path,dt,floor){
    const {center,yaw,pitch,bank,age}=path
    const speed=abs(path.speed)
    const intent=smoothstep(speed,1,29)
    const rush=smoothstep(speed,25,46)
    // A long stroke, then a coast. The wave travels along the body even
    // while the hands rest. Head, seat, and tail each lead the next section.
    const arm=path.forelegs
    arm.speed=damp(arm.speed,path.speed,5.6,dt)
    arm.pitch=damp(arm.pitch,pitch,5,dt)
    arm.bank=damp(arm.bank,bank,7.3,dt)
    const surge=clamp((path.speed-arm.speed)*.106,-1,1)
    const motion=path.motion
    motion.lead=damp(motion.lead,path.steer,11,dt)
    motion.lean=damp(motion.lean,motion.lead,3.45,dt)
    motion.surge=damp(motion.surge,surge,6,dt)
    // A single catch when thrust rises. The pressure releases before
    // full speed, even if the boost button stays down.
    const pressure=clamp(3.14*surge-1.43*motion.surge,0,1)
    motion.brace=damp(motion.brace,pressure,15,dt)
    motion.rush=damp(motion.rush,rush,6.2,dt)
    motion.attention(path,dt)
    motion.respire(path,dt)
    const residual=path.inertia.turn(path,dt)
    motion.phase+=dt*(.65+.51*intent+.28*rush+.108*sin(.79*age)+.12*abs(motion.lean)-.31*motion.rest)
    const phase=motion.phase
    const hold=smoothstep(cos(phase*.68+.32*sin(age*.73)),-.77,.78)
    const stroke=(.565+.426*hold+.22*abs(motion.surge))*(1-.61*motion.rest-.46*motion.regard)
    const curve=motion.rest*(.26-.56*motion.neckYaw)+.39*motion.regard
      -.43*residual.x-.21*motion.unfurl
    const sweep=1-.28*abs(motion.lean)
    const breath=(motion.breathing-.46)*(1-.64*motion.rush)
    const chin=.155-.051*intent-.093*motion.rush+.086*breath+.223*max(0,-motion.surge)
      -.064*motion.recovery
    const travel=dt*(15+min(33,.78*speed))
    const rate=travel/(spacing+travel)
    joints[saddle].copy(center)
    for(let i=0;i<spine.length;i++){
      const bone=spine[i]
      // Propagate in the direction of travel, then integrate from the saddle
      // both ways. Fixed segment lengths keep fast turns from stretching scales.
      if(i<=saddle-4){
        bone.yaw=yaw
        bone.tilt=pitch
        bone.roll=bank
        bone.load=motion.brace-1.36*max(0,motion.surge)
        bone.stream=motion.rush
        bone.stroke=stroke
        bone.settle.copy(residual)
        bone.coil=curve
      }else{
        const prev=spine[i-1]
        bone.yaw+=angle(prev.yaw,bone.yaw)*rate
        bone.tilt=lerp(bone.tilt,prev.tilt,rate)
        bone.roll=lerp(bone.roll,prev.roll,rate)
        bone.load=lerp(bone.load,prev.load,rate)
        bone.stream=lerp(bone.stream,prev.stream,rate)
        bone.stroke=lerp(bone.stroke,prev.stroke,rate)
        bone.settle.lerp(prev.settle,rate)
        bone.coil=lerp(bone.coil,prev.coil,rate)
      }
    }
    function segment(i,prev,step){
      const s=(i-saddle)*spacing
      const waist=smoothstep(s,0,24)
      const tip=smoothstep(s,28,42)
      const target=spine[i]
      const neck=smoothstep(-s,.35-1.1*motion.regard,6.6)
      const look=motion.neckYaw+.12*(motion.lookYaw-motion.neckYaw)*neck
      const cycle=phase-.159*s-.34*tip
      const wave=sin(cycle)+.12*sin(2*cycle+.32)
      const sway=(.084+.52*waist+.162*tip)*sweep*target.stroke*wave*(1-.53*target.stream)
      const follow=.35+.65*waist+.28*tip-.63*neck
      const h=target.yaw+target.settle.x*follow+sway*(1-.91*neck)+neck*look+target.coil*waist*(1-1.88*tip)
      // The chest rises first. Delay the crest near the waist and let it
      // unfurl through the tail. A strong current straightens the back.
      const lift=sin(cycle+1.55-.24*waist)+.22*sin(.43*phase-.27*s)
      const heave=lift*(.051+.3*waist+.059*tip)*(.93-.37*target.stream)
        *(.45+.65*target.stroke)*(1-.77*neck)
      const recoil=-.26*target.load*(1-.37*waist)
      const spineTilt=lerp(pitch,target.tilt,.09+.91*smoothstep(s,2,23))
      const gaze=chin+motion.neckPitch+.1*neck*(motion.lookPitch-motion.neckPitch)
      const tilt=spineTilt+heave+recoil+target.settle.y*follow+gaze*neck+target.coil*(.36*waist-.91*tip)
      forward.set(sin(h)*cos(tilt),sin(tilt),-cos(h)*cos(tilt))
      target.position.copy(joints[prev]).addScaledVector(forward,step)
    }
    for(let i=saddle-1;i>=0;i--)segment(i,i+1,spacing)
    for(let i=saddle+1;i<spine.length;i++)segment(i,i-1,-spacing)
    // Raise trailing coils over ridgelines, easing the lift on either side.
    let raised=false
    for(let i=saddle+5;i<=100;i+=5){
      const p=joints[i]
      // Allow for the hanging hocks as the waist crosses a ridge.
      const reach=4.4*(1-smoothstep(abs(i-hipJoint),6,16))
      const rise=floor(p.x,p.z)+4+reach-p.y
      if(rise<=0)continue
      raised=true
      for(let j=max(saddle+1,i-18);j<=min(100,i+18);j++){
        joints[j].y+=rise*(1-smoothstep(abs(j-i),0,18))*smoothstep(j-saddle,0,12)
      }
    }
    if(raised){
      // Keep the height correction and shorten its horizontal projection.
      // In-place changes must not alter the next link's original heading.
      let x=center.x,z=center.z
      for(let i=saddle+1;i<=100;i++){
        const a=joints[i-1],b=joints[i]
        const dx=b.x-x,dz=b.z-z
        x=b.x
        z=b.z
        const dy=clamp(b.y-a.y,-.94*spacing,.94*spacing)
        const scale=Math.sqrt(spacing*spacing-dy*dy)/hypot(dx,dz)
        b.set(a.x+scale*dx,a.y+dy,a.z+scale*dz)
      }
    }
    // Trail the corrected world pose, so orbiting the camera cannot stir
    // the air. A new summon starts with no trace of the last departure.
    const follow=dt>0?1-Math.exp(-4.3*dt):1
    for(let i=0;i<spine.length;i++){
      spine[i].wake.lerp(joints[i],follow)
      forward.subVectors(joints[max(i-1,0)],joints[min(i+1,100)]).normalize()
      const trunk=smoothstep(i,15,80)
      const head=1-smoothstep(i,0,13)
      const roll=-spine[i].roll*(1-.41*trunk-.65*head)+(.025+.082*trunk)*sin(phase-.083*i)
        +motion.headTilt*head+spine[i].settle.z*(.53+.39*trunk-.49*head)
        -.21*bank*smoothstep(i,12,24)+.19*bank*trunk
      left.crossVectors(up,forward).normalize().applyAxisAngle(forward,roll)
      normal.crossVectors(forward,left)
      spine[i].rotation.setFromRotationMatrix(basis.makeBasis(forward,left,normal))
      if(i===saddle){
        seat.copy(center).addScaledVector(normal,1.425*dragonScale-.835+.035*breath)
        rider.setFromRotationMatrix(basis.makeBasis(left.negate(),normal,forward.negate()))
      }
    }
    path.inertia.chest.step(spine[18],dt)
    path.inertia.hips.step(spine[hipJoint],dt)
  }
  return {spine,seat,rider,pose,straighten}
}

export function dragonJourney(state,camera,avatar,controls,floor,air){
  const point=avatar.root.position
  const body=makeBody()
  const target=vector(),eye=vector(),launch=vector(),exit=vector(),offset=vector()
  const startCamera=vector(),startView=new T.Quaternion()
  const upright=new T.Quaternion()
  let startFov,orbit,range,boomLift,boardRequested,dusk
  function cut(phase){
    const d=state.dragon
    d.phase=phase
    d.time=0
    startCamera.copy(camera.position)
    startView.copy(camera.quaternion)
    startFov=camera.fov
    launch.copy(point)
    controls.dx=controls.dy=0
  }
  function summon(skip){
    state.bell=null
    state.speed=state.turn=0
    state.face=state.heading=PI
    state.pitch=-.135
    point.copy(terrace)
    point.z=-109.62
    point.y+=.007
    avatar.root.rotation.set(0,-PI,0)
    avatar.root.visible=true
    avatar.resetGait()
    air.reset()
    orbit=boomLift=0
    range=8.15
    boardRequested=dusk=false
    state.dragon={...body,traveller:point,age:0,wave:0,center:vector(),yaw:PI,bank:0,pitch:0,speed:0,fade:1,
      forelegs:{speed:0,pitch:0,bank:0},steer:0,
      heading:PI,sightPitch:0,motion:flightMotion(),inertia:flightInertia(),approaching:!skip}
    cut('waiting')
    state.dragon.time=skip?3:0
    arrival(state.dragon,0)
    body.straighten(state.dragon.yaw)
    body.pose(state.dragon,0,floor)
    controls.mode(false)
    controls.ceremony(true,false,false,'乘龙')
  }
  function board(){
    const d=state.dragon
    boardRequested=true
    controls.ceremony(false,false)
    if(d.time<3)return
    cut('boarding')
    state.flying=true
    state.flight=0
    controls.mode(true,false,false,true)
  }
  function leave(ridden){
    const d=state.dragon
    cut(ridden?'leaping':'departing')
    d.exitYaw=d.yaw
    d.exitHeight=d.center.y
    d.exitSpeed=d.speed
    d.exitPitch=d.pitch
    d.exitBank=d.bank
    exit.copy(point)
    if(ridden){
      offset.set(cos(d.yaw),0,sin(d.yaw))
      exit.addScaledVector(offset,4.7)
      exit.y=min(ceiling,max(exit.y+1.85,floor(exit.x,exit.z)+3))
      state.heading=air.yaw
      state.pitch=clamp(air.pitch,-.79,.96)
    }
    controls.ceremony(false,false)
  }
  function arrival(d,dt){
    const t=d.time
    const approach=d.phase==='waiting'?1-smoothstep(t,0,3):0
    const curl=d.phase==='boarding'?smoothstep(t,0,2.35):0
    const turn=d.phase==='waiting'?smoothstep(t,1.28,3):1
    // Peak-normalised velocities of the two approach curves. Their
    // residuals carry the shoulders past the stopping point independently.
    const slide=d.phase==='waiting'?min(1,t/3):1
    const bend=d.phase==='waiting'?clamp((t-1.28)/1.72,0,1):1
    const drift=d.inertia.approach(4*slide*(1-slide)*turn,4*bend*(1-bend),dt)
    d.yaw=PI+(1.31+.79*turn)*(1-curl)+.084*drift.y
    d.pitch=-.19*approach+.09*sin(PI*curl)-.064*drift.x
    d.bank=.33*sin(PI*approach)-.14*drift.y
    const dock=turn*(1-curl)
    const buoyancy=(.54*(d.motion.breathing-.49)-.19*d.motion.exhale)*dock
    d.center.set(14-6*curl+69*approach-1.63*drift.x-2.36*dock,
      52.5-.8*curl+16*approach+buoyancy-.49*drift.x,
      -82+7*curl-17*approach-14.67*dock+1.72*drift.z)
    d.fade=d.phase==='waiting'?1-smoothstep(t,0,1.1):0
  }
  function fly(d,dt){
    air.step(dt,true)
    const error=angle(state.heading,d.yaw)
    // When resuming from a rear view, turn the mount through its neck
    // before building forward speed. A small steering input stays immediate.
    const yawStep=air.drive||abs(air.steer)>.01 ? clamp(error,-2.42*dt,2.42*dt) : 0
    d.yaw+=yawStep
    const alignment=smoothstep(cos(error),-.38,.93)
    d.speed=air.speed*alignment
    const turn=clamp(yawStep/(1.26*dt),-1,1)
    d.bank=damp(d.bank,-turn*(.13+.29*smoothstep(abs(d.speed),0,27)),4,dt)
    const vx=sin(state.heading)*d.speed,vz=-cos(state.heading)*d.speed
    const p=d.center
    let x=p.x+dt*vx,z=p.z+dt*vz
    const r=hypot(x,z)
    if(r>airRadius-6){
      x*=(airRadius-6)/r
      z*=(airRadius-6)/r
    }
    // Scan the forthcoming corridor, including the head in front of the rider.
    let clearance=15
    for(let i=0;i<=16;i++){
      const ahead=.145*i
      const h=floor(x+vx*ahead,z+vz*ahead)
      clearance=max(clearance,h+14-max(0,ahead-.69)*31)
    }
    for(let i=0;i<8;i++){
      const a=d.yaw+PI*.25*i
      clearance=max(clearance,floor(x+sin(a)*11,z-cos(a)*11)+8)
    }
    const drift=.215*cos(d.wave*.66)*(1-.89*smoothstep(abs(d.speed),0,13))
    const lift=air.lift*(air.drive?alignment:1)+drift
    const velocity=clamp(max(lift,(clearance-p.y)*2.8),-38,39)
    const y=clamp(p.y+velocity*dt,15,ceiling)
    const slope=atan2(y-p.y,max(abs(d.speed),8)*dt)
    d.pitch=damp(d.pitch,clamp(slope,-.81,.75),7.3,dt)
    p.y=y
    if(floor(x,z)+8<=p.y){p.x=x;p.z=z}
    state.speed=abs(d.speed)
    d.steer=turn
    d.heading=state.heading
    d.sightPitch=clamp(-state.pitch-d.pitch,-.29,.28)
    state.turn=damp(state.turn,turn,6,dt)
  }
  function depart(d,dt){
    const t=d.time+(d.released?1.22:0)
    const speed=lerp(d.exitSpeed,56,smoothstep(t,0,2.1))
    d.yaw=d.exitYaw-.91*smoothstep(t,.12,3.2)+1.63*smoothstep(t,2.9,6.55)
    d.bank=lerp(d.exitBank,.48*sin(t*1.05),smoothstep(t,0,.72))
    d.steer=-d.bank/.48
    d.pitch=lerp(d.exitPitch,.48,smoothstep(t,.17,2.15))+.14*sin(t*1.31)
    d.center.x+=sin(d.yaw)*speed*dt
    d.center.z-=cos(d.yaw)*speed*dt
    const glide=d.exitHeight-3*sin(min(t,1.82)*1.71)+max(0,t-1.02)*19
    d.center.y=max(glide,floor(d.center.x,d.center.z)+6)
    d.speed=speed
    d.fade=smoothstep(t,4.5,6.85)
    if(t>4.75&&!dusk){controls.nightfall();dusk=true}
    if(t>6.9)state.dragon=null
  }
  function frame(d,dt){
    const waiting=d.phase==='waiting',mounting=d.phase==='boarding',leap=d.phase==='leaping'
    const riding=d.phase==='riding'
    const release=leap?smoothstep(d.time,0,1.22):0
    const narrow=clamp(camera.aspect/1.58,.36,1)
    range=damp(range,8.15+controls.zoom*(controls.zoom<0?1.13:1.93),5,dt)
    let yaw=PI,pitch=0,length=range+2.8*(1-narrow)
    let side=0,focus=1.12,headroom=0
    target.copy(point)
    if(waiting){
      orbit=clamp(orbit+controls.dx,-1.04,1.04)
      state.pitch=clamp(state.pitch+controls.dy,-.75,.53)
      yaw+=orbit
      pitch=state.pitch
      length=5.35
      side=1.4*narrow
      focus=1.53
    }else if(mounting){
      const settle=smoothstep(d.time,1.1,2.35)
      side=(3.4+4.1*sin(PI*d.time/2.35))*(1-settle)*narrow
      pitch=.185*(1-settle)
      headroom=.238*length*settle
    }else if(leap){
      yaw=state.heading
      pitch=state.pitch
      length=lerp(length,5.36+controls.zoom,smoothstep(d.time,.16,1.22))
      focus=lerp(focus,1.21,release)
      headroom=lerp(.238,.133,release)*length
    }else if(riding){
      yaw=air.yaw
      pitch=air.pitch
      const around=angle(yaw,d.yaw)
      const profile=smoothstep(abs(sin(around)),.12,.96)
      const front=smoothstep(abs(around),1.74,2.93)
      length+=front*max(0,17-range)+profile*(2.1+6.1*(1-narrow))
      const lateral=2.93*profile
      // Frame both the rider and head in profile. In pursuit the boom
      // and target share the same vertical plane as the flight path.
      target.copy(d.center)
      target.x+=sin(d.yaw)*lateral
      target.z-=cos(d.yaw)*lateral
      focus=1.76
      headroom=length*(.238-.2*profile-.114*front)
    }
    controls.dx=controls.dy=0
    target.y+=focus+headroom*cos(pitch)
    target.x+=headroom*sin(yaw)*sin(pitch)+side*cos(yaw)
    target.z-=headroom*cos(yaw)*sin(pitch)-side*sin(yaw)
    eye.set(-sin(yaw)*cos(pitch),sin(pitch),cos(yaw)*cos(pitch)).multiplyScalar(length).add(target)
    // The short launch arc is framed inside the terrace rail. Its extended
    // camera boom reaches behind the bell before the camera blend is applied.
    if(!waiting&&!mounting){
      const natural=eye.y
      for(let i=1;i<=6;i++){
        const f=i/6
        const h=floor(lerp(target.x,eye.x,f),lerp(target.z,eye.z,f))
        eye.y=max(eye.y,target.y+(h-target.y)/f)
      }
      if(riding){
        // Check the entire sight line to the rider. A coil can obscure
        // the seat midway along a long boom even with a clear lens.
        const behind=length*cos(pitch)-headroom*sin(pitch)
        const shoulder=d.center.y+1.96
        for(let i=saddle+3;i<69;i+=2){
          const p=d.spine[i].position
          const x=p.x-d.center.x,z=p.z-d.center.z
          const along=z*cos(yaw)-x*sin(yaw)
          if(along<.71||along>behind+2)continue
          const across=abs(x*cos(yaw)+z*sin(yaw))
          if(across>2.75)continue
          const top=p.y+1.52+.98*smoothstep(i,saddle+3,saddle+14)-.47*across*across
          const clearance=shoulder+(top-shoulder)*behind/along
          const weight=(1-smoothstep(along,behind,behind+2))*(1-smoothstep(across,1.48,2.75))
          eye.y+=max(0,clearance-eye.y)*weight
        }
        for(let i=0;i<65;i+=2){
          const p=d.spine[i].position
          const radius=hypot(p.x-eye.x,p.z-eye.z)
          if(radius<4.3)eye.y=max(eye.y,p.y+(i<saddle?3.62:2.69)-.25*radius*radius)
        }
      }
      boomLift=max(eye.y-natural,damp(boomLift,0,6.8,dt))
      eye.y=natural+boomLift
    }
    camera.position.copy(eye)
    camera.lookAt(target)
    camera.rotateZ(d.bank*.105*(1-release))
    const k=riding?1:smoothstep(d.time,0,waiting?.86:mounting?1.58:.52)
    camera.position.lerp(startCamera,1-k)
    camera.quaternion.slerp(startView,1-k)
    const fov=55+3*smoothstep(d.speed,6,25)+5*smoothstep(d.speed,25,46)
    camera.fov=riding?damp(camera.fov,fov,4.35,dt):lerp(startFov,waiting?54:leap?54.5:55,k)
    camera.updateProjectionMatrix()
  }
  function step(dt,t){
    const d=state.dragon
    d.time+=dt
    d.age+=dt
    d.wave+=dt*(1.39+.026*abs(d.speed))
    const phase=d.phase
    if(phase==='departing'||phase==='leaping')depart(d,dt)
    else if(phase==='riding')fly(d,dt)
    else arrival(d,dt)
    body.pose(d,dt,floor)
    if(phase==='departing')return false
    let ride=0
    if(phase==='boarding'){
      const k=smoothstep(d.time,.12,2.35)
      ride=smoothstep(d.time,1.76,2.34)
      state.flight=smoothstep(d.time,.08,.48)
      point.lerpVectors(launch,d.seat,k)
      point.y+=5.12*sin(PI*k)
      state.speed=16*sin(PI*k)
      state.face=PI+.41*sin(PI*k)
    }else if(phase==='riding'){
      point.copy(d.seat)
      state.face=d.yaw
      ride=1
    }else if(phase==='leaping'){
      const k=smoothstep(d.time,0,1.22)
      ride=1-smoothstep(d.time,0,.46)
      point.lerpVectors(launch,exit,k)
      point.y+=2.48*sin(PI*k)
      state.face=d.exitYaw+angle(state.heading,d.exitYaw)*k
      state.turn*=Math.exp(-5*dt)
      state.speed*=Math.exp(-3*dt)
    }
    state.riding=ride
    upright.setFromAxisAngle(up,-state.face)
    avatar.root.quaternion.copy(upright).slerp(d.rider,ride)
    state.gait=avatar.update({time:t,dt,speed:state.speed,flight:state.flight,turn:state.turn,ride,mount:d,distance:0})
    frame(d,dt)
    if(phase==='waiting'&&boardRequested&&d.time>=3)board()
    if(phase==='boarding'&&d.time>=2.35){
      cut('riding')
      state.heading=d.yaw
      state.pitch=0
      air.reset()
      controls.tip(controls.touch?'向前推 · 拖动定向 · 松开悬停':'W 向画面中央飞 · 右键环顾 · 空格下龙')
    }
    if(phase==='leaping'&&d.time>=1.22){
      d.released=true
      cut('departing')
      air.reset()
      controls.mode(true)
      controls.tip('金龙归云 · 回钟阁叩钟可再召唤')
    }
    return true
  }
  return {summon,board,leave,step}
}
