import * as T from 'three'
import {lerp,clamp,smoothstep} from './materials.js'
import {hill,surface} from './ground.js'

export const impact=1.06
export const emergence=5.65
export const roarStart=19.22
export const acrossValley=.36
export const dragonEnd=emergence+24
export const nightfall=28.92
export const ending=32.6
export const terrace=new T.Vector3(hill.x,47.04,hill.z+8.6)
const stop=hill.z+4.45
const courtyard=hill.z+10.25
const south=hill.z+11.38
const {sin,cos,atan2,hypot,PI}=Math
const turn=(a,b,k)=>a+atan2(sin(b-a),cos(b-a))*k

// Seconds from the sword call, position, then the player's yaw and pitch.
// Bank over the west roofs before descending along the lanterns toward the moon.
const views=[
  [1.32, hill.x,47.74,south, PI,-.135],
  [2.56, 12.42,52.18,-105.3,3.235,.165],
  [4.32, 7.5,55.1,-86,3.276,.459],
  [6.88, -2,43.3,-52,3.188,.58],
  [9.35, -12.5,29.5,-20,2.91,.531],
  [11.75, -17,21.4,10.5,2.655,.486],
  [13.41, -16,18.4,29,2.245,.473],
  [14.72, -10.3,16.3,38.1,1.452,.454],
  [15.86, -3.9,14.4,39.2,.696,.333],
  [17.07, -.97,11.4,33.9,.175,.211],
  [19.37, -.32,5.7,19.6,.014,.039],
  [21.6, -.28,3.35,10.92,-.027,-.105],
  [22.82, -.28,3.14,9.84,-.015,-.161]
]
export const nightRoute=new T.CubicInterpolant(views.map(v=>v[0]),views.flatMap(v=>v.slice(1)),5)
nightRoute.settings={endingStart:T.ZeroSlopeEnding,endingEnd:T.ZeroSlopeEnding}
export const nightEnd=views.at(-1)[0]

export function nearBell(point,state) {
  return !(state.bell||state.flying||state.launch||state.landing) &&
    Math.abs(point.y-terrace.y)<.2 && Math.abs(point.x-hill.x)<3.24 &&
    point.z>=stop-.2 && point.z<hill.z+11.85
}

export function aboveTerrace(point){
  return point.y>39 && Math.abs(point.x-terrace.x)<6 && point.z>=-122 && point.z< -103
}

export function approach(point,state,camera){
  const path=hypot(point.x-hill.x,point.z-stop)
  const duration=Math.max(1.15,path/1.91+.33)
  const gap=camera.position.clone().sub(point)
  return {
    time:-duration,duration,from:point.clone(),face:state.face,
    direction:path>.14?atan2(hill.x-point.x,point.z-stop):0,
    azimuth:atan2(-gap.x,gap.z),radius:hypot(gap.x,gap.z),
    height:gap.y,rotation:camera.quaternion.clone(),fov:camera.fov
  }
}

// Short ramps at either end keep the stride nearly constant on the approach.
function stride(p){
  const r=.16
  if(p<r)return p*p/(2*r*(1-r))
  if(p>1-r)return 1-stride(1-p)
  return (p-.5*r)/(1-r)
}

export function act(state,point,dt) {
  const b=state.bell
  const t=b.time+=dt
  const rise=(a,c)=>smoothstep(t,a,c)
  const progress=clamp(1+t/b.duration,0,1)
  const advance=stride(progress)
  const away=stride(clamp((t-2.05)/2.78,0,1))
  const px=point.x,pz=point.z
  point.x=lerp(b.from.x,hill.x,advance)
  const stepToEdge=rise(12.43,13.83)
  point.z=lerp(b.from.z,stop,advance)+(courtyard-stop)*away+(south-courtyard)*stepToEdge
  point.y=surface(point.x,point.z)+.007
  const distance=hypot(point.x-px,point.z-pz)
  state.speed=distance/dt
  const face=turn(b.face,b.direction,smoothstep(progress,0,.24))
  state.face=turn(face,0,smoothstep(progress,.70,1))+PI*rise(1.41,2.42)
  state.heading=PI
  state.pitch=-.135
  state.turn=0
  b.reach=rise(-.08,.47)-rise(1.10,1.63)
  b.draw=rise(.15,.76)-rise(.76,impact)
  b.push=rise(.76,impact)-rise(impact,1.43)
  b.gaze=rise(2.62,5.03)-rise(29.56,32.4)
  const d=t-emergence
  b.pass=rise(9.58,10.79)-rise(11.68,13.61)
  b.roar=rise(roarStart,19.86)-rise(21.22,22.3)
  const arrival=t-acrossValley
  const gust=(a,c)=>smoothstep(arrival,a,c)
  b.awe=gust(19.38,19.87)-gust(21.22,22.74)
  b.gust=gust(19.5,19.92)-gust(19.92,21.23)+.33*(gust(20.88,21.2)-gust(21.2,22.03))
  b.valley=rise(11.95,15.87)-rise(24.3,27.85)
  b.track=(.18*sin(d*1.19)-.10*cos(d*.74))*(rise(5.62,7.35)-rise(15.74,17.95))+
    .27*(rise(23.94,25.12)-rise(25.22,26.48))-.25*(rise(26.3,27.91)-rise(28.35,30.1))
  return distance
}

const eye=new T.Vector3()
const view=new T.Quaternion()
const euler=new T.Euler(0,0,0,'YXZ')
export function directView(camera,point,b) {
  const t=b.time
  const progress=smoothstep(t,-b.duration,.11)
  const lift=smoothstep(t,2.35,5.21)
  const orbit=smoothstep(t,1.29,4.72)
  const returnView=smoothstep(t,dragonEnd,ending)
  const narrow=clamp(camera.aspect/1.65,.39,1)
  const valley=b.valley
  // Stay in front of the pillars while dropping back towards the bell.
  // The wider angle holds the traveller in silhouette below the jaw.
  const wide=smoothstep(t,3.74,6.85)-smoothstep(t,27.3,29.95)
  const dist=lerp(b.radius,3.22,progress)+1.88*orbit-1.58*sin(PI*orbit)**2+
    .94*wide+1.52*valley+.14*b.gust
  const angleAtBell=.29+.79*narrow
  const framing=angleAtBell-.22*narrow
  const yaw=lerp(framing,PI,orbit)+.18*sin(PI*orbit)+(.102*valley-b.track*.35)*narrow
  const angle=turn(b.azimuth,angleAtBell,progress)+(PI-angleAtBell)*orbit
  const offset=(1.61+.71*wide+.47*valley)*narrow*orbit
  eye.copy(point)
  eye.x+=-sin(angle)*dist-offset
  eye.z+=cos(angle)*dist
  if(progress<1){
    // The player can ring again with their back to the temple. Guide that
    // return orbit around the posts and the suspended striker.
    const nearPost=smoothstep(Math.abs(eye.x-hill.x),2.49,3.14)
    const clearance=lerp(hill.z+4.29,hill.z+4.65,nearPost)
    eye.z=lerp(eye.z,Math.max(eye.z,clearance),smoothstep(progress,0,.18))
  }
  eye.y+=lerp(b.height,1.48,progress)-.91*lift-.224*wide+.68*valley
  const pitch=.115+.331*lift+.023*wide+.046*valley+.126*b.pass+
    .046*smoothstep(t,24.3,28.54)-.016*b.gust
  view.setFromEuler(euler.set(pitch,-yaw,.012*sin(PI*orbit)+.016*b.track-.012*b.gust))
  view.slerp(b.rotation,1-progress)
  camera.position.lerp(eye,1-returnView)
  camera.quaternion.slerp(view,1-returnView)
  camera.fov=lerp(lerp(b.fov,50,progress)+4.2*lift+14.8*wide+17.9*valley+
    4.1*b.pass+1.7*b.gust,50,returnView)
  camera.updateProjectionMatrix()
}
