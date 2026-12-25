import {clamp,lerp,smoothstep} from './materials.js'

const {abs,atan2,cos,sin,exp}=Math
const damp=(from,to,rate,dt)=>lerp(from,to,1-exp(-rate*dt))

// Free flight shares one line of sight. Only a deliberate right-button
// look-around can offset the view without steering the flight path.
export function airControl(state,controls){
  const held=key=>Number(controls.keys.has(key))
  let wheel=0,pan=0,tilt=0,pace=0
  const air={reset,step}
  function reset(){
    wheel=pan=tilt=pace=0
    air.yaw=state.heading
    air.pitch=state.pitch
    air.speed=air.lift=0
  }
  function step(dt,riding){
    const forward=clamp(held('KeyW')-held('KeyS')+controls.y,-1,1)
    const steer=clamp(held('KeyD')-held('KeyA')+controls.x,-1,1)
    const climb=controls.vertical??(held('KeyE')-held('KeyQ'))
    const boost=held('ShiftLeft')||held('ShiftRight')
    const drag=controls.dx+(held('ArrowRight')-held('ArrowLeft'))*1.64*dt
    const pitch=controls.dy+(held('ArrowDown')-held('ArrowUp'))*dt
    controls.dx=controls.dy=0
    const inspecting=controls.inspect
    if(inspecting){
      pan=atan2(sin(pan+drag),cos(pan+drag))
      tilt=clamp(state.pitch+tilt+pitch,-.74,1.19)-state.pitch
    }else{
      pan=damp(pan,0,5.8,dt)
      tilt=damp(tilt,0,5.8,dt)
      state.pitch=clamp(state.pitch+pitch,-.79,.96)
    }

    const rate=riding?1.45-.52*smoothstep(abs(pace),8,41):1.86
    wheel=damp(wheel,steer,riding?4.1:8.4,dt)
    const yawChange=wheel*rate*dt+(inspecting?0:drag)
    state.heading+=yawChange
    air.yaw=state.heading+pan
    air.pitch=state.pitch+tilt
    air.drive=forward
    air.steer=wheel

    // Dampen thrust as a scalar. Damping separate world-space components
    // makes the old course carry the player sideways after turning the view.
    const cruise=riding?(boost?46:25):(boost?25:13.5)
    const thrust=forward*(forward<0&&riding?9:cruise)
    const response=riding?(forward?2.24:2.8):(forward?5.4:6.5)
    pace=damp(pace,thrust,response,dt)
    if(abs(pace)<.01&&!forward)pace=0
    const aim=state.pitch*smoothstep(abs(state.pitch),.012,.052)
    const rise=riding?(boost?34:19.6):(boost?19:11.5)
    air.speed=pace*(climb?1:cos(aim))
    const vertical=climb?climb*rise:-pace*sin(aim)
    air.lift=damp(air.lift,vertical,riding?6.8:10,dt)
  }
  reset()
  return air
}
