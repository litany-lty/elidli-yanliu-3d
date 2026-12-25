import {Euler,Quaternion,Vector3,MathUtils} from 'three'
import {suspension} from './dragonInertia.js'
import {hindRatio,pawScale,hipStation,hipDepth,hipWidth,hipJoint,sourceHip} from './dragonProportions.js'

const {clamp,lerp,smoothstep}=MathUtils
const rest=(bind,id)=>new Vector3().fromArray(bind,4*id)

// Fit the two long bones to the foreleg, preserving the natural ratio of
// femur to shin. Only the game's private bind array and decoded mesh change.
function fitLeg(bind,side,thigh,shin,hock){
  const socket=rest(bind,thigh),knee=rest(bind,shin),ankle=rest(bind,hock)
  // Move the whole chain in bind space, including the five toe pivots.
  const shift=new Vector3(-hipStation,side*hipWidth,-hipDepth).sub(socket)
  socket.add(shift).toArray(bind,thigh*4)
  knee.add(shift)
  ankle.add(shift)
  const upper=knee.clone().sub(socket),lower=ankle.clone().sub(knee)
  const front=rest(bind,101).distanceTo(rest(bind,181))+rest(bind,181).distanceTo(rest(bind,182))
  const length=hindRatio*front/(upper.length()+lower.length())
  const paw=pawScale
  const axis=ankle.clone().sub(socket).normalize()
  const hinge=upper.dot(axis),end=hinge+lower.dot(axis)
  const newAnkle=ankle.clone().sub(socket).multiplyScalar(length).add(socket)
  socket.clone().addScaledVector(upper,length).toArray(bind,shin*4)
  newAnkle.toArray(bind,hock*4)
  for(let id=hock+1;id<=hock+5;id++){
    rest(bind,id).add(shift).sub(ankle).multiplyScalar(paw).add(newAnkle).toArray(bind,4*id)
  }

  // The model's knee volume sits outside the original pivot. Move the
  // centre of each ring toward the new hinge before thickening the thigh.
  const bow=new Vector3(-.37,side*.34,.43)
  bow.addScaledVector(axis,-bow.dot(axis))
  const center=new Vector3(),point=new Vector3(),normal=new Vector3()
  const delta=new Vector3(),slope=new Vector3(),other=new Vector3()
  function deform(s,out){
    const u=clamp(s/hinge,0,1),v=clamp((s-hinge)/(end-hinge),0,1)
    const muscle=smoothstep(u,.045,.69)*(1-smoothstep(v,.12,.94))
    const girth=1+.21*muscle+(paw-1)*smoothstep(v,.37,.93)
    const bulge=smoothstep(s,.58,1.58)*(1-smoothstep(s,1.79,2.82))
    center.copy(upper).multiplyScalar(u).addScaledVector(lower,v)
    out.copy(point).sub(socket).multiplyScalar(girth).add(socket)
      .addScaledVector(center,length-girth).addScaledVector(bow,-.79*bulge)
    return girth
  }
  function fitVertex(i,positions,normals,shapes,first,count){
    point.fromArray(positions,i*3).add(shift)
    const s=delta.subVectors(point,socket).dot(axis)
    if(s<=0){
      point.toArray(positions,i*3)
      return
    }
    // The derivative is a uniform radial scale plus a single axial
    // correction. Apply its inverse transpose to the original split normals.
    deform(s+.005,slope)
    deform(s-.005,other)
    slope.sub(other).multiplyScalar(100)
    const girth=deform(s,other)
    other.toArray(positions,i*3)
    normal.fromArray(normals,i*3)
    normal.addScaledVector(axis,-slope.dot(normal)/(girth+axis.dot(slope))).normalize()
    normal.toArray(normals,3*i)
    for(let j=first;j<first+count;j++){
      delta.fromArray(shapes,j*4)
      const along=delta.dot(axis)
      delta.multiplyScalar(girth).addScaledVector(slope,along).toArray(shapes,j*4)
    }
  }
  return {fitVertex,socket,knee:rest(bind,shin),ankle:newAnkle}
}

// One chain serves the authored encounter and the player-controlled flight.
// Rebuild positions from the current rotations even between source frames.
export function hindLeg(side,bind,skin){
  const left=side===1
  const thigh=left?102:104,shin=left?245:246,hock=left?196:190
  const {fitVertex,socket,knee,ankle}=fitLeg(bind,side,thigh,shin,hock)
  const hipLever=socket.clone().sub(rest(bind,hipJoint))
  const upper=knee.clone().sub(socket),lower=ankle.clone().sub(knee)
  const down=new Vector3(0,0,-1)
  const align=axis=>new Quaternion().setFromUnitVectors(axis.clone().normalize(),down)
  const thighRest=align(upper),shinRest=align(lower)
  // The source mesh was authored with the hind toes pointing tailward.
  // The fifth root lies on the ball of the foot, between the four long
  // digits. Hock and toe pad must be able to fold in opposite directions.
  const ball=rest(bind,hock+5)
  const instep=ball.clone().sub(ankle)
  const footRest=align(instep)
  const toes=Array.from({length:5},(_,i)=>{
    const pivot=rest(bind,hock+1+i)
    return {pivot,lever:pivot.clone().sub(ball),rotation:new Quaternion()}
  })
  const fan=toes[3].pivot.clone().sub(toes[0].pivot)
  const yaw=Math.atan2(fan.x,Math.abs(fan.y))
  const sole=new Quaternion(),pad=new Vector3()
  const femur=new Quaternion(),calf=new Quaternion(),foot=new Quaternion()
  const joint=new Vector3(),offset=new Vector3(),knuckle=new Vector3()
  const tilt=new Euler(),inverse=new Quaternion(),load=new Vector3()
  const femurSpring=suspension(9.75+.58*side,.81)
  const shinSpring=suspension(8.45+.56*side,.73)
  const ankleSpring=suspension(7.3+.39*side,.62)
  const clawSpring=suspension(6.5+.34*side,.76)
  let lastFlight,lastAge=0

  function place(id,pivot,rotation,where){
    offset.copy(pivot).applyQuaternion(rotation).negate().add(where)
    skin(id,rotation,offset)
  }
  function solve(origin,pelvis){
    joint.copy(hipLever).applyQuaternion(pelvis).add(origin)
    place(thigh,socket,femur,joint)
    joint.add(offset.copy(upper).applyQuaternion(femur))
    place(shin,knee,calf,joint)
    joint.add(offset.copy(lower).applyQuaternion(calf))
    place(hock,ankle,foot,joint)
    pad.copy(instep).applyQuaternion(foot).add(joint)
    toes.forEach(({pivot,lever,rotation},i)=>{
      knuckle.copy(lever).applyQuaternion(sole).add(pad)
      place(hock+1+i,pivot,rotation,knuckle)
    })
  }
  function rotate(q,angles,restPose,pelvis){
    tilt.set(side*angles.y,angles.x,side*angles.z,'YXZ')
    q.setFromEuler(tilt).multiply(restPose).premultiply(pelvis)
  }

  // The knee leads the recapture of balance. The shank trails behind and
  // the digits finish last. Drive the outside and inside legs from the
  // bend of the actual moving spine rather than a repeating foot cycle.
  function ride(pelvis,path){
    const {age,spine,motion}=path
    const hip=spine[hipJoint],trail=spine[hipJoint+11]
    const elapsed=age-lastAge
    const dt=path===lastFlight&&elapsed>=0&&elapsed<.5?elapsed:0
    const replay=path===lastFlight&&elapsed===0
    lastFlight=path
    lastAge=age
    const response=left?path.inertia.hips.left:path.inertia.hips.right
    inverse.copy(hip.rotation).invert()
    // Project gravity into this hip's frame, including the travelling wave.
    // At low speed the distal joints hang below the animal as the back rolls.
    offset.set(0,-1,0).applyQuaternion(inverse)
    const gravity=clamp(Math.atan2(-offset.x,-offset.z),-.67,.67)
    const lateral=side*offset.y
    offset.subVectors(trail.position,hip.position).applyQuaternion(inverse)
    const bend=clamp(side*offset.y/1.72,-1,1)
    const arch=clamp(offset.z/1.43,-1,1)
    const bank=clamp(side*hip.roll/.42,-1,1)
    const outside=Math.max(0,-bank),inside=Math.max(0,bank)
    const clearance=smoothstep(bend-.46*arch,.09,.94)
    const drive=smoothstep(path.speed,1,38)
    const stream=.33*drive+.42*motion.coast+.25*hip.stream
    const fold=stream+(1-stream)*.65*motion.gather
    const hang=1-.83*fold
    const brake=motion.unfurl+.34*motion.recovery
    const breath=(motion.breathing-.45)*(1-.7*stream)
    const trailLoad=response.x*(1-.38*stream)
    const flexion=response.z+.52*arch
    const balance=.59*response.y-.48*bend+.58*lateral*hang
    // Carry the right foot a little forward under the weight of the pearl.
    // The bias eases in a bank as the outside leg takes over the balance.
    const stagger=side*(1-.7*Math.abs(bank))*(.13*hang+.048*motion.exhale+.055*motion.gather)

    // A forward knee and a swept hock form the resting Z. In a glide
    // the thigh slips aft, leaving room for the tail to pass in a bank.
    const swing=-.43+1.04*fold-.1*brake+.13*inside-.17*outside
      +.23*trailLoad-.17*flexion+.2*bend+.16*side+.12*breath+.25*gravity*hang+.38*stagger
    const flare=.71-.12*fold+.17*outside+.12*brake+.21*balance+.24*clearance
    const thighAngles=femurSpring(load.set(clamp(swing,-.97,1.15),clamp(flare,.35,1.21),
      .068+.13*balance-.12*fold),dt,replay)
    rotate(femur,thighAngles,thighRest,pelvis)

    const reach=.78+.68*fold-.1*brake-.13*outside+.15*trailLoad
      -.098*trail.load+.72*gravity*hang+.13*flexion-.055*side+stagger
    const open=-.076+.08*stream+.2*outside+.31*clearance+.22*balance+.09*brake
    const calfAngles=shinSpring(load.set(clamp(reach,.33,1.76),open,.107+.13*outside),dt,replay)
    rotate(calf,calfAngles,shinRest,pelvis)

    const overrun=clamp(calfAngles.x-reach,-.55,.55)
    const rake=-.32+1.22*stream+.19*trailLoad-.12*brake+.13*flexion
      +.35*overrun+.09*side+.83*gravity*hang
    const ankleAngles=ankleSpring(load.set(rake,.18+.26*outside+.23*clearance+.13*balance,
      -.22+.19*stream-.14*outside+.21*balance),dt,replay)
    rotate(foot,ankleAngles,footRest,pelvis)

    const contract=.37+.48*fold+.16*inside-.24*outside-.47*brake
      +.23*trailLoad-.15*flexion+.09*breath
    const grip=clawSpring(load.set(clamp(contract,0,1),.18*overrun+.09*balance,0),dt,replay)
    articulate(pelvis,grip.x,ankleAngles.x,.25*balance+grip.y)
  }

  function articulate(pelvis,tension,trail,roll){
    // Turn the whole fan around its centre, including the sockets. The
    // short opposing digit remains medial on each foot as the pad rolls.
    // The toes yield at the end of the stroke while the hock keeps sweeping.
    const pitch=.33+.08*tension+.41*Math.tanh(1.42*trail)
    tilt.set(side*(.32+roll),pitch,side*.19,'ZYX')
    sole.setFromEuler(tilt).premultiply(pelvis)
    tilt.set(0,0,Math.PI+side*yaw)
    sole.multiply(inverse.setFromEuler(tilt))
    toes.forEach(({rotation},i)=>{
      const flex=smoothstep(tension,.043*i,.79+.048*i)
      if(i===4){
        tilt.set(-.12*side,-.32-.27*flex,-side*(1.39-.18*flex),'ZYX')
        rotation.setFromEuler(tilt).premultiply(pelvis)
      }else{
        const curl=(.17+.045*i)*flex+((i===0||i===3) ? .08 : 0)
        const splay=side*(i-1.5)*(.08-.23*flex)
        tilt.set(0,-curl,splay,'ZYX')
        rotation.setFromEuler(tilt).premultiply(sole)
      }
    })
  }

  // A delayed, pelvis-relative sample preserves the original twists without
  // inheriting camera motion. Evaluate at shot time so scrubbing is exact.
  const source=new Quaternion(),target=new Quaternion(),wrist=new Quaternion()
  function recorded(pelvis,sample,time){
    const lag=2.21+.37*side
    function retarget(id,result,restPose,delay,weight){
      sample(sourceHip,delay,inverse).invert()
      sample(id,delay,source).premultiply(inverse).premultiply(pelvis)
      rotate(target,load,restPose,pelvis)
      result.copy(source).slerp(target,weight)
    }
    // The outside knee leads the fold, then the hock sweeps aft and the
    // pad turns in. The far leg folds closer to the inside of the coil.
    function fold(bone,axis,amount,pitch,out,twist){
      if(!amount)return
      rotate(target,load.set(pitch,out,twist),axis,pelvis)
      bone.slerp(target,amount)
    }
    function settle(delay){
      const at=time-delay
      // Let the crossing tail clear the inner toes before drawing them up.
      const begin=left?13.32:13.71
      return smoothstep(at,begin,begin+1.12)-smoothstep(at,17.51,18.67)
    }
    sample(hipJoint,lag,inverse).invert()
    sample(hipJoint+9,lag,source).premultiply(inverse)
    offset.set(-1,0,0).applyQuaternion(source)
    const bend=clamp(side*offset.y*1.5,-1,1)
    const arch=clamp(offset.z*1.4,-1,1)
    // The inside knee lifts first as the tail passes under the hips.
    // The other foot opens on the call, then gathers to leave the coil.
    const t=time+.11*side
    const coil=smoothstep(t,10.84,12.97)-smoothstep(t,17.82,19.48)
    const catchAir=smoothstep(t,11.19,12.68)-smoothstep(t,12.68,14.26)
    const call=smoothstep(t,13.4,14.47)-smoothstep(t,14.58,16.2)
    const recoil=smoothstep(t,15.14,16.56)-smoothstep(t,16.84,18.4)
    const push=smoothstep(t,17.64,18.83)-smoothstep(t,18.9,20.08)
    const inside=smoothstep(bend,.12,.96)
    const gather=inside*(smoothstep(t,13.18,14.34)-smoothstep(t,15.46,16.95))
    // Bring the inner knee forward on the intake. Let the ankle hang
    // behind the knee until the body finishes rolling over the tail.
    const brace=gather*(1-smoothstep(t,14.45,15.18))
    // Make room on the two diving crossovers, and lift clear of the
    // narrow tip of the tail as it swings through on the way out.
    const dive=left ? smoothstep(t,10.44,11.16)-smoothstep(t,11.27,11.95)
      : smoothstep(t,20.01,20.45)-smoothstep(t,20.55,21.34)
    const launch=inside*(smoothstep(time,18.43,19.1)-smoothstep(time,19.2,19.81))
    const kneeLift=-.80+.33*inside+.14*call-.09*recoil-.1*gather+.12*recoil*inside-.29*brace
    const sweep=lerp(.39-.36*inside+.09*side,kneeLift,coil)-.15*catchAir+.19*push+.54*launch
    const flare=.61+.1*coil-.54*inside+.08*catchAir-.12*push+.29*dive
    load.set(sweep,flare,.09*side-.1*bend)
    retarget(thigh,femur,thighRest,0,.56+.24*coil+.15*inside)

    // Keep the inside leg below the plane of the turn. An outward
    // sweep here would put the hock straight through the next coil.
    const reach=1.39-.29*inside-.2*catchAir-.17*call+.07*recoil+.08*push-.27*dive+.15*gather
    const spread=.1-.13*inside-.47*coil*(1-inside)+.47*gather+.36*dive+.1*brace
    load.set(reach-.1*arch,spread,.16-.09*bend)
    retarget(shin,calf,shinRest,lag,.61+.2*coil+.13*inside)
    const rake=.76-.78*coil+.19*arch-.12*call+.2*recoil+.31*push-.18*gather-.12*brace
    const cant=.2-.15*inside-.59*coil*(1-inside)+.18*dive-.17*gather
    load.set(rake,cant,-.1-.24*coil+.12*bend)
    retarget(hock,foot,footRest,2*lag,.64+.19*coil+.12*inside)
    const release=smoothstep(t,13.64,14.74)-smoothstep(t,14.93,16.42)
    const lift=settle(0),swing=settle(.11),turn=settle(.22)
    if(left){
      fold(femur,thighRest,lift,-.94-.09*call+.07*recoil,.35+.07*recoil,.07)
      fold(calf,shinRest,swing,1.27+.16*recoil,.33+.12*call+.11*recoil,.09)
      fold(foot,footRest,turn,-.54-.1*recoil,-.49,-.14)
    }else{
      // One last flexion brings the pad inboard over the returning tail.
      const clear=smoothstep(time,17.1,17.91)-smoothstep(time,18.06,18.74)
      fold(femur,thighRest,lift,-.61+.06*recoil-.23*clear,.83-.21*clear,.06)
      fold(calf,shinRest,swing,1.63+.29*recoil+.37*clear,1.15,.11)
      fold(foot,footRest,turn,-.74,.21-.88*clear,-.19)
    }
    const cup=settle(.29)
    tilt.set(.08*side*cup,-.17*cup,(left?-.57:.19)*cup,'ZXY')
    wrist.setFromEuler(tilt).premultiply(pelvis)
    const grip=.71-.22*coil-.36*release+.24*recoil+.11*inside
    articulate(wrist,lerp(grip,.69+.1*recoil-.17*call,cup),rake,.12*arch)
  }
  function pose(origin,pelvis,path,sample,time){
    if(path)ride(pelvis,path)
    else recorded(pelvis,sample,time)
    solve(origin,pelvis)
  }
  return {fitVertex,pose,knee,ankle}
}
