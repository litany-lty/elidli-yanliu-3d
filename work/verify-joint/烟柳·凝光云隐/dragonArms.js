import * as T from 'three'

const {clamp,smoothstep,lerp}=T.MathUtils

const damp=(a,b,k,dt)=>lerp(b,a,Math.exp(-k*dt))

// 五爪随身 already has a complete cinematic performance. Only the
// interactive rider drives these levers. The pearl and right talons use
// one rigid wrist, while five separate digits articulate the free paw.
export function dragonArms(bind) {
  const joints=[]
  const angles=new T.Euler()
  const turn=new T.Quaternion()
  const forward=new T.Vector3(1,0,0)
  function bone(id,parent) {
    const rest=new T.Vector3().fromArray(bind,4*id)
    const lever=parent?rest.clone().sub(parent.rest):null
    const joint={
      rest,lever,parent,position:new T.Vector3(),rotation:new T.Quaternion(),
      pose:new T.Quaternion()
    }
    joints[id]=joint
    return joint
  }
  const chestJoint=bone(18)
  function limb(side,shoulderId,elbowId,wristId) {
    const shoulder=bone(shoulderId,chestJoint)
    const elbow=bone(elbowId,shoulder)
    const wrist=bone(wristId,elbow)
    const fingers=side===1?[183,184,185,186,187].map(id=>bone(id,wrist)):[]
    const upper=elbow.lever.clone().normalize()
    const fore=wrist.lever.clone().normalize()
    const shoulderRest=new T.Quaternion().setFromUnitVectors(upper,new T.Vector3(0,side,0))
    const elbowRest=new T.Quaternion().setFromUnitVectors(fore,forward)
    const freedom=side===1?1:.69
    let lastFlight,lastAge=0,trailAmount=0,elbowPitch=0,latePitch=0,lateAdduction=0,lateRoll=0
    let fingerCurl=0,fan=0,bankLag=0,openLag=0,cradle=0

    return function pose(chest,path) {
      const response=path.inertia.chest
      const load=side===1?response.left:response.right
      const inertia=path.forelegs
      const lean=side*clamp(inertia.bank/.42,-1,1)
      const incline=clamp(inertia.pitch/.37,-1,1)
      const age=path.age
      const dt=path===lastFlight?age-lastAge:Infinity
      lastFlight=path
      lastAge=age
      const m=path.motion
      const {gather,coast,unfurl,breathing,exhale,rest,regard}=m
      const cruise=smoothstep(inertia.speed,0,26)
      const breath=(breathing-.43)*(1-.73*coast)
      const glance=clamp(side*m.neckYaw*1.9,-1,1)*rest
      const elapsed=dt>=0&&dt<.5 ? dt : Infinity
      // The pearl is a load, carried lower and closer. Release the empty
      // paw first. Do not start another stroke when changing direction.
      const follow=side===1?1:.76
      // Pressure at the wrists builds before the wake reaches the waist.
      const wake=.29*smoothstep(inertia.speed,24,43)+.44*smoothstep(coast,.18,.86)
        +.27*path.spine[side===1?21:30].stream
      trailAmount=damp(trailAmount,wake,follow*(wake>trailAmount?5.8:3.85),elapsed)
      bankLag=damp(bankLag,lean,9.3*follow,elapsed)
      openLag=damp(openLag,unfurl,9*follow,elapsed)
      // Gather the pearl below the cheek as the head bows. The empty
      // wrist stays lower and unfolds sooner when the rider jumps.
      const support=regard*(1-.26*breathing+.13*exhale)
      cradle=damp(cradle,support,3.55*follow,elapsed)
      const outer=Math.max(0,-bankLag)
      const inner=Math.max(0,bankLag)
      const splay=outer*freedom
      const stream=trailAmount
      const swing=load.x*freedom*(1-.31*stream)
      const flare=load.y*freedom
      const lift=load.z*freedom
      // Shape the humerus first. The shoulder blade stays on the ribs
      // as the elbow sweeps back. Keep a crook even at full extension.
      const sweep=.68-.15*side+.15*cruise+.117*gather+(.17+.064*side)*stream
        +.182*inner-.253*splay-.246*openLag+.083*breath+.113*glance+.083*rest
        +.177*swing-.091*flare-.12*regard+(.137-.08*side)*cradle
      const drop=.56-.081*cruise-(.067+.032*side)*stream-.072*gather-.082*inner
        +.144*splay+.138*openLag+.075*incline-.058*breath-.08*rest-.053*glance
        +.126*lift+.082*flare+.085*regard-(.14-.061*side)*cradle
      const twist=.57+.26*cruise+.19*stream+.067*bankLag+.089*gather-.08*openLag
        +.09*swing-.093*lift
      // Let the loaded elbow trail, then unfold past neutral on braking.
      // At speed both hands can sweep behind the shoulder together.
      const carry=.884-.162*side-.213*cruise-.114*gather-.12*inner
        +.093*splay-.107*rest-.044*glance-.077*breath+.113*incline+.23*regard
        -(.357-.193*side)*cradle
      const aft=2.405+.172*side-.22*incline-.39*inner-.107*splay
        +.08*path.spine[24].load+.11*(lean-bankLag)
      const target=lerp(carry,aft,stream)+openLag*(.216-.34*stream)+.36*swing-.092*lift
      elbowPitch=damp(elbowPitch,clamp(target,.29,2.61),9.8*follow,elapsed)
      const pitch=elbowPitch
      const adduction=.174+.045*cruise+.043*inner-.207*splay-.127*openLag+.093*stream
        +.035*glance-.169*flare
      const roll=.137-.211*bankLag+.109*stream+.085*openLag+.067*breath+.129*inner
        +.167*lift-.112*flare
      angles.set(-side*drop,twist,side*sweep,'ZXY')
      shoulder.pose.copy(chest).multiply(turn.setFromEuler(angles)).multiply(shoulderRest)
      angles.set(side*roll,pitch,-side*adduction,'YZX')
      elbow.pose.copy(chest).multiply(turn.setFromEuler(angles)).multiply(elbowRest)
      // Delay the wrist in chest space so the weight of the jade lags
      // the elbow without inheriting any camera motion.
      const lag=Math.exp(-elapsed*9.7*follow)
      latePitch=pitch+lag*clamp(latePitch-pitch,-.32,.32)
      lateAdduction=lerp(adduction,lateAdduction,lag)
      lateRoll=lerp(roll,lateRoll,lag)
      angles.set(side*lateRoll,latePitch,-side*lateAdduction,'YZX')
      wrist.pose.copy(chest).multiply(turn.setFromEuler(angles)).multiply(elbowRest)
      const palm=side===1?.045:-.164
      const flex=lerp(palm+.04*cruise,side===1?-.78:-.46,stream)
        -.138*bankLag-.23*openLag-.043*gather+.094*exhale+.054*glance+.36*stream*inner
        +.55*(latePitch-pitch)+.083*lift-.21*regard+.21*cradle
      const swivel=-.192*bankLag+.098*exhale+.142*flare+.061*lift
      const grip=.096+.135*coast+.06*gather-.129*openLag+.077*swing
      angles.set(side*swivel,flex,-side*grip,'YZX')
      wrist.pose.multiply(turn.setFromEuler(angles))
      // The digits spread before reaching, and settle after the palm.
      const tension=.46+.19*cruise+.216*gather+.09*stream+.133*inner
        -.186*outer-.452*unfurl-.112*exhale+.114*glance-.089*rest
        +.164*swing-.177*lift-.115*regard
      fan=damp(fan,clamp(tension,0,1),9.1,elapsed)
      fingerCurl=damp(fingerCurl,fan,6.4,elapsed)

      fingers.forEach((finger,i)=>{
        const thumb=i===4
        const flex=smoothstep(fingerCurl,.051*i,.858+.043*i)
        const angle=thumb?-.29*flex:.036+(.425+.055*i)*flex
        const spread=thumb?.064-.083*fan:(1.5-i)*(.075-.256*fan)
        angles.set(0,angle,spread,'XYZ')
        finger.pose.setFromEuler(angles)
        finger.pose.premultiply(wrist.pose)
      })
    }
  }
  const left=limb(1,101,181,182)
  const right=limb(-1,103,188,189)
  function update(position,chest,path) {
    chestJoint.position.copy(position)
    chestJoint.rotation.copy(chest)
    if(!path)return
    left(chest,path)
    right(chest,path)
  }
  function apply(id,position,rotation,path) {
    const joint=joints[id]
    if(!joint)return
    // Both modes use the same fixed levers. The encounter supplies
    // rotations, the interactive flight supplies joint targets.
    position.copy(joint.lever).applyQuaternion(joint.parent.rotation).add(joint.parent.position)
    if(path)rotation.copy(joint.pose)
    joint.position.copy(position)
    joint.rotation.copy(rotation)
  }
  return {update,apply}
}
