import {Quaternion,Vector3} from 'three'

const {atan2,cos,sin,exp,sqrt,tanh}=Math

// Exact damped spring for a piecewise constant load. Position and velocity
// survive changes of phase (approach, boarding, riding and release).
export function suspension(frequency,damping){
  const drag=damping*frequency
  const oscillation=frequency*sqrt(1-damping*damping)
  const offset=new Vector3(),velocity=new Vector3(),position=new Vector3()
  return (load,dt,replay=false)=>{
    if(replay)return position
    if(dt===0){
      velocity.setScalar(0)
      return position.copy(load)
    }
    const attenuate=exp(-drag*dt)
    const sine=attenuate*sin(oscillation*dt)/oscillation
    const cosine=attenuate*cos(oscillation*dt)
    offset.subVectors(position,load)
    position.copy(load).addScaledVector(offset,cosine+drag*sine).addScaledVector(velocity,sine)
    velocity.multiplyScalar(cosine-drag*sine).addScaledVector(offset,-frequency*frequency*sine)
    return position
  }
}

// A pair shares a moving rib or hip, but the two sides of a rolling
// body rise and fall in opposition. Express all reactions in the local
// frame. A camera orbit must never kick the feet.
function suspensionPair(fore){
  const previous=new Vector3(),velocity=new Vector3(),change=new Vector3()
  const orientation=new Quaternion(),inverse=new Quaternion(),rotation=new Quaternion()
  const load=new Vector3()
  const left=suspension(fore?8.6:7.1,.59)
  const right=suspension(fore?6.85:7.45,fore?.64:.58)
  const pair={left:new Vector3(),right:new Vector3(),step}
  function step(joint,dt){
    const {position,rotation:current}=joint
    if(dt===0){
      previous.copy(position)
      orientation.copy(current)
      velocity.setScalar(0)
      return
    }
    const decay=1-exp(-7.2*dt)
    change.subVectors(position,previous).multiplyScalar(1/dt)
    previous.copy(position)
    change.sub(velocity)
    velocity.addScaledVector(change,decay)
    change.multiplyScalar(decay/dt).applyQuaternion(inverse.copy(current).invert())
    rotation.copy(orientation).invert().multiply(current)
    orientation.copy(current)
    const rate=(rotation.w<0?-2:2)/dt
    const twist=tanh(1.94*rotation.x*rate)
    const pitch=tanh(1.67*rotation.y*rate)
    const yaw=tanh(1.76*rotation.z*rate)
    const thrust=tanh(change.x/24)
    const sway=tanh(change.y/18)
    const rise=tanh(change.z/18)
    function react(side,respond){
      // x trails the chest, y opens into the outside of the turn,
      // z flexes against rising air. Both feet trail during acceleration.
      load.x=tanh(1.12*thrust-.46*rise-.56*pitch+side*(.61*yaw-.57*twist))
      load.y=tanh(side*(-.79*sway-.58*twist+.27*yaw)+.26*rise)
      load.z=tanh(.68*rise-.32*thrust+.41*pitch+side*(.62*twist+.28*yaw))
      return respond(load,dt)
    }
    pair.left.copy(react(1,left))
    pair.right.copy(react(-1,right))
  }
  return pair
}

export function flightInertia(){
  const chest=suspensionPair(true),hips=suspensionPair(false)
  const bend=suspension(6.24,.54)
  const settle=suspension(4.74,.57)
  const load=new Vector3()
  // Drive this by the remaining slide and turn, so it can spend the
  // last of its momentum even if the traveller boards immediately.
  function approach(slide,turn,dt){
    return settle(load.set(slide,turn,slide-.67*turn),dt)
  }
  let heading=0,pitch=0
  function turn(path,dt){
    const delta=path.yaw-heading
    const angle=atan2(sin(delta),cos(delta))
    const yawRate=dt?tanh(angle/dt):0
    const climb=dt?tanh((path.pitch-pitch)/dt):0
    heading=path.yaw
    pitch=path.pitch
    load.set(-.155*yawRate,-.121*climb-.113*path.motion.surge,
      -.118*yawRate-.087*path.motion.surge)
    return bend(load,dt)
  }
  return {chest,hips,turn,approach}
}
