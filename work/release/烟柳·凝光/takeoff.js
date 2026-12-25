import {MathUtils} from 'three'

const {smoothstep,lerp}=MathUtils
export const releaseTime=1.32
export const revealEnd=2.96

// One clock drives the dancer, the camera and the floating platform. Heights
// are measured from the last planted foot until both feet are aboard.
export function sampleTakeoff(time) {
  const ease=(start,end)=>smoothstep(time,start,end)
  const pulse=(start,peak,end)=>ease(start,peak)-ease(peak,end)
  const gather=pulse(0,.24,.57)
  const call=pulse(.11,.47,.87)
  const coil=pulse(.36,.625,.77)
  const vault=pulse(.66,.9,1.13)
  const touch=pulse(1.055,1.175,1.45)
  const balance=pulse(.52,.91,1.8)
  const lift=ease(.665,1.01)
  const rise=lift*.92-.27*ease(.974,1.175)+.045*ease(1.175,releaseTime)
  const flight=ease(.685,1.108)
  return {time,gather,call,coil,vault,touch,balance,rise,flight,
    spread:ease(.115,.44)-ease(1.11,1.75),
    gatherLight:ease(.06,.34)-ease(.69,1.08),
    spark:pulse(.94,1.094,1.51),
    climb:ease(releaseTime,1.99),
    closeup:ease(.01,.72)-ease(1.18,2.20),
    arc:ease(.02,1.04)-ease(1.44,revealEnd),
    trail:ease(1.09,1.51)
  }
}

export function animateMount(sword,flight,launch) {
  if(!launch || launch.time>=1.09) {
    sword.visible=flight>.002
    sword.scale.setScalar(smoothstep(flight,.002,.69))
    sword.position.set(0,-.037-(1-flight)*.16,0)
    sword.rotation.set(0,0,0)
    return
  }
  const {time,rise}=launch
  const appear=smoothstep(time,.175,.48)
  const draw=smoothstep(time,.18,.615)
  const sweep=smoothstep(time,.505,.90)
  const seat=smoothstep(time,.742,1.017)
  const settle=smoothstep(time,.951,1.09)
  const x=lerp(1.66,.785,draw)*(1-seat)
  const y=.875+.302*draw-.694*sweep+.251*seat
  const z=1.26-1.49*draw+.23*seat
  sword.visible=appear>0
  sword.position.set(x,lerp(y-rise,-.037,settle),z)
  sword.rotation.set(.27+.21*draw-.545*sweep+.065*seat,
    -.99+.85*draw+.14*seat,-.88+.63*draw+.25*seat,'YXZ')
  sword.scale.set(appear,appear,Math.sqrt(appear))
}
