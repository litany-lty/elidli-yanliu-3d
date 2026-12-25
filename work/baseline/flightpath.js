import {smoothstep} from './materials.js'
export const rate=60
export const seconds=101
export function direct(frame,pilot,controls){
  const t=frame/rate
  const ease=(a,b)=>smoothstep(t,a,b)
  const at=sec=>frame===Math.round(sec*rate)
  const {state}=pilot
  const {keys}=controls
  keys.clear()
  controls.x=controls.y=0
  controls.inspect=false
  let yaw=.154, pitch=-.092, zoom=0
  function forward(direction,fast=false){
    controls.x=Math.sin(direction-yaw)
    controls.y=Math.cos(direction-yaw)
    if(fast)keys.add('ShiftLeft')
  }
  if(t<10.6) {
    // Keep the traveller and the bridge ahead in view as the shops pass.
    yaw+=-.163*ease(.72,3.47)+.22*ease(3.98,7.78)-.096*ease(8.05,10.6)
    pitch+=.213*ease(.83,4.61)-.086*ease(4.97,7.94)+.08*ease(8.54,10.6)
    zoom=-.89*(ease(.68,3.59)-ease(5.97,9.42))
    if(t>.5)forward(.037,t>=9.46&&t<10.23)
  }else if(t<=24.2){
    if(at(10.6)||at(21.57))pilot.toggleFlight()
    yaw=.115+.068*ease(13.63,15.9)-.113*ease(17.05,19.82)-.122*ease(20.22,22.95)
    pitch=.115-.309*ease(13.62,17.12)+.239*ease(17.75,19.51)+.108*ease(19.36,21.19)-.251*ease(21.28,23.92)
    zoom=.72*ease(13.9,15.3)+1.27*ease(16.6,19.73)-1.99*ease(20,23.92)
    if(t>=12.28&&t<21.56){
      yaw=.017+.34*ease(12.4,17.35)-.334*ease(17.81,20.5)
      pitch=-.122*(ease(13.63,15.9)-ease(17.05,19.82))
      const brake=1-.53*ease(19.57,20.94)
      controls.y=brake
    }else if(t>=21.56){
      yaw=.023-.068*ease(21.56,23.9)
      pitch=-.101*ease(21.56,23.9)
    }
    if(at(24.2))pilot.ring()
  }else{
    if(at(62.4))pilot.ring()
    if(at(89))pilot.toggleFlight()
    if(state.dragon?.phase==='riding'){
      if(t>=65&&t<88.62)keys.add('KeyW')
      if(t>66&&t<68.72)keys.add('KeyE')
      if(t>69.5&&t<77)keys.add('ShiftLeft')
      controls.x=-.46*(ease(67.8,68.9)-ease(69.22,70.6))-.42*(ease(76.1,77.5)-ease(79.43,80.58))-
        .47*(ease(81.4,82.56)-ease(84.14,85.65))
      const pan=s=>-1.91*(smoothstep(s,68.8,72.14)-smoothstep(s,72.16,75.38))+
        1.06*(smoothstep(s,77,79.72)-smoothstep(s,79.85,82.6))
      const look=s=>.21*(smoothstep(s,68.8,70.5)-smoothstep(s,73.4,75.38))+
        .32*(smoothstep(s,77,79.5)-smoothstep(s,79.9,82.6))
      controls.inspect=t>=68.8&&t<75.5||t>=77&&t<82.7
      controls.dx=pan(t)-pan(t-1/rate)
      controls.dy=look(t)-look(t-1/rate)
      controls.zoom=1.3*ease(65,68)+3.75*ease(68.9,71.5)-4.8*ease(80,86)
    }else if(t>95.3){
      controls.dy=.44*ease(95.3,100)-state.pitch
      if(t>=96)keys.add('KeyW')
      if(t>=96.42)keys.add('KeyQ')
    }
    return
  }
  controls.dx=yaw-state.heading
  controls.dy=pitch-state.pitch
  controls.zoom=zoom
}
