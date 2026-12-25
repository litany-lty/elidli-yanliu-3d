import {clamp,random,smoothstep} from './materials.js'
import {lipX,lipZ} from './ground.js'
import {impact,emergence,acrossValley,dragonEnd} from './ritual.js'
import {releaseTime} from './takeoff.js'
import crossing from './audio/crossing.mp3'
import canal from './audio/canal.mp3'
import jade from './audio/jade.mp3'
import wind from './audio/wind.mp3'
import falls from './audio/falls.mp3'
import night from './audio/night.mp3'
import sweep from './audio/sweep.mp3'
import touch from './audio/touch.mp3'
import bell from './audio/bell.mp3'
import dragon from './audio/dragon.mp3'
import dragonTheme from './audio/dragon-theme.mp3'
import step0 from './audio/step0.mp3'
import step1 from './audio/step1.mp3'
import step2 from './audio/step2.mp3'
import step3 from './audio/step3.mp3'
import market from './audio/market.mp3'
import morning from './audio/morning.mp3'
import {marketSound} from './marketSound.js'
import {cataracts,bankDistance} from './ranges.js'

const files={crossing,canal,jade,wind,falls,night,sweep,touch,bell,dragon,dragonTheme,step0,step1,step2,step3,market,morning}

// A loop of turbulent air with two broad throat resonances and a lighter
// nasal sound. The animation supplies the breaths, including their pauses.
function dragonAir(context){
  const rate=context.sampleRate
  const clip=context.createBuffer(1,rate*5,rate)
  const data=clip.getChannelData(0)
  const noise=random(46171)
  function chamber(frequency,width){
    const decay=Math.exp(-Math.PI*width/rate)
    const angle=2*Math.PI*frequency/rate
    const drive=(1-decay)*Math.sin(angle)
    const pole=2*decay*Math.cos(angle)
    let last=0,older=0
    return input=>{
      const value=drive*input+pole*last-decay*decay*older
      older=last
      last=value
      return value
    }
  }
  const chest=chamber(96,53)
  const throat=chamber(228,126)
  const air=chamber(781,532)
  const hiss=chamber(1870,1210)
  const flutter=chamber(28,18)
  const overlap=Math.round(rate*.06)
  let energy=0
  for(let i=0;i<data.length+overlap;i++){
    const wind=2*noise()-1
    const vibration=1+clamp(16*flutter(2*noise()-1),-.42,.42)
    const value=(chest(wind)+.59*throat(wind))*vibration+.221*air(wind)+.058*hiss(wind)
    if(i<data.length){
      data[i]=value
      energy+=value*value
    }else{
      const j=i-data.length
      data[j]+=(value-data[j])*(1-j/overlap)
    }
  }
  const gain=.18*Math.sqrt(data.length/energy)
  for(let i=0;i<data.length;i++)data[i]=clamp(data[i]*gain,-.98,.98)
  return clip
}

// Both the live game and the frame-by-frame recorder use this graph. Always
// schedule on the caller's audio clock, including during a slow GPU capture.
export async function createMix(context) {
  const samples={}
  await Promise.all(Object.entries(files).map(async ([name,data])=>{
    samples[name]=await context.decodeAudioData(data.buffer.slice(0))
  }))
  const rng=random(931)
  const master=context.createGain()
  master.connect(context.destination)
  const start=context.currentTime
  master.gain.setValueAtTime(0,start)
  master.gain.linearRampToValueAtTime(1,start+.16)
  const meter=__PREVIEW__?context.createAnalyser():null
  if(meter)master.connect(meter)

  function voice(name,when,level,rate=1,pan=0,loop=false,output=master,offset=0) {
    const source=context.createBufferSource()
    source.buffer=samples[name]
    source.loop=loop
    source.playbackRate.value=rate
    const gain=context.createGain()
    gain.gain.value=level
    source.connect(gain)
    const stereo=loop||pan||name==='market'?context.createStereoPanner():null
    if(stereo){
      stereo.pan.value=pan
      gain.connect(stereo).connect(output)
    }else gain.connect(output)
    source.start(when,offset)
    return {source,gain:gain.gain,rate:source.playbackRate,pan:stereo?.pan}
  }

  const neighbours=voice('morning',start,0,1,0,true)
  const updateMarket=marketSound(context,master,samples.market,voice,neighbours)
  let score=voice('crossing',start,0,1,0,true)
  let villageStart=start,bookmark=0,playingDragon=false
  const water=voice('canal',start,0,1,0,true)
  const breeze=voice('wind',start,0,1,0,true)
  const spray=voice('falls',start,0,1,0,true)
  const insects=voice('night',start,0,1,0,true)
  samples.dragonAir=dragonAir(context)
  const lungs=voice('dragonAir',start,0,.9,0,true)
  let nextBed=start,previousFoot,previousStep=-1,previousLaunch=0
  let descending=false,restartId
  let previousBell,previousTime=-Infinity,ceremonyMix
  let ascent,previousPhase

  // Preserve the village tune's playhead through the entire encounter,
  // including a skip, a restart or a second visit to the same bell.
  function music(t,scene) {
    const inConcert=!!scene&&scene.time>=impact&&scene.time<dragonEnd
    if(playingDragon===inConcert)return
    playingDragon=inConcert
    score.gain.setTargetAtTime(0,t,.07)
    score.source.stop(t+.44)
    if(inConcert) {
      bookmark=(t-villageStart)%samples.crossing.duration
      score=voice('dragonTheme',t,0,1,0,false,master,scene.time-impact)
    } else {
      villageStart=t-bookmark
      score=voice('crossing',t,0,1,0,true,master,bookmark)
    }
    nextBed=t
  }

  function environment(t,state,point,dark) {
    const {x,y,z}=point
    const {speed,heading,flight,launch}=state
    const rightX=Math.cos(heading),rightZ=Math.sin(heading)
    const riverDistance=Math.hypot(x,Math.max(0,y-1.2),Math.max(0,z-57,-44-z))
    const inlet=Math.hypot(Math.max(0,Math.abs(x-3)-9),y,Math.max(0,-92-z,z+45))
    const lakeside=z>54 ? Math.hypot(Math.max(0,bankDistance(x,z)),y) : Infinity
    const openWater=Math.min(inlet,lakeside)
    const nearWater=1-smoothstep(Math.min(openWater,riverDistance),5,29)
    // The sound follows the vertical sheet from the lake to the upper lip.
    const height=clamp(y,0,47)
    let dx=lipX-x,dz=lipZ+10*(1-height/47)-z
    let distance=Math.hypot(dx,dz,y-height)
    for(const [cx,top,cz] of cataracts){
      const d=Math.hypot(cx-x,cz+5-z,Math.max(0,y-top))
      if(d<distance){
        distance=d
        dx=cx-x
        dz=cz+5-z
      }
    }
    const nearFalls=1-smoothstep(distance,3,Math.hypot(x,z)>210?78:45)
    const rush=flight*smoothstep(speed,.5,25)
    const riding=state.riding||0
    const slipstream=riding*smoothstep(speed,19,46)
    const motion=state.dragon?.motion
    if(motion&&riding){
      const {inhale,exhale,recovery,breathing,neckYaw}=motion
      const flow=.064*inhale+(.121+.092*recovery)*exhale
      lungs.gain.setTargetAtTime(flow*riding*(1-.68*slipstream),t,.067)
      lungs.rate.setTargetAtTime(.87+.23*inhale+.043*breathing-.117*recovery,t,.14)
      lungs.pan.setTargetAtTime(.32*neckYaw,t,.15)
    }else{
      lungs.gain.setTargetAtTime(0,t,.11)
    }
    const summoning=launch?1-smoothstep(launch.time,1.03,2.25):0
    const scene=state.bell?.time??-10
    const cloud=smoothstep(scene,.54,1.34)-smoothstep(scene,27.8,30.8)
    if(playingDragon){
      const pass=smoothstep(scene,9.62,10.31)-smoothstep(scene,11.14,12.09)
      const breath=smoothstep(scene,18.48,19.36)-smoothstep(scene,21.75,22.81)
      score.gain.setTargetAtTime(.731-.309*pass-.538*breath,t,.102)
    } else {
      score.gain.setTargetAtTime(.516+.075*flight-.093*dark-.176*summoning,t,.24)
    }
    water.gain.setTargetAtTime(.245*nearWater,t,.25)
    const shoreline=1-smoothstep(riverDistance-openWater,0,12)
    water.pan.setTargetAtTime(clamp(-x*rightX/23,-.46,.46)*shoreline,t,.19)
    spray.gain.setTargetAtTime(.22*nearFalls,t,.26)
    spray.pan.setTargetAtTime(.65*(dx*rightX+dz*rightZ)/Math.max(7,distance),t,.21)
    breeze.gain.setTargetAtTime(.028+.032*smoothstep(y,3,50)+.058*flight+.102*rush+.123*cloud+.068*slipstream,t,.16)
    breeze.rate.setTargetAtTime(.77+.21*flight+.20*rush+.147*slipstream,t,.29)
    breeze.pan.setTargetAtTime(-.31*riding*state.turn,t,.21)
    insects.gain.setTargetAtTime(.051*dark*(1-.89*flight),t,.42)
    nextBed=t+.05
  }

  function dragonCall(t) {
    const valley=context.createGain()
    valley.connect(ceremonyMix)
    const sound=voice('dragon',t,.74,1,0,false,valley)
    // A gentle drop in pitch on the outbound pass makes the far call
    // arrive after the jaw opens. The area under this ramp is the delay.
    const receding=1-acrossValley/2.4
    sound.rate.setValueAtTime(1,t+7.4)
    sound.rate.linearRampToValueAtTime(receding,t+8.2)
    sound.rate.setValueAtTime(receding,t+9.8)
    sound.rate.linearRampToValueAtTime(1,t+10.6)
    const echo=context.createDelay(1)
    echo.delayTime.value=.54
    const cliffs=context.createBiquadFilter()
    cliffs.type='lowpass'
    cliffs.frequency.value=1460
    const reflection=context.createGain()
    reflection.gain.setValueAtTime(0,t)
    reflection.gain.setValueAtTime(0,t+13.75)
    reflection.gain.linearRampToValueAtTime(.23,t+14.29)
    valley.connect(echo).connect(cliffs).connect(reflection).connect(ceremonyMix)
  }

  function ceremony(t,scene){
    if(previousBell!==scene){
      if(ceremonyMix)ceremonyMix.gain.setTargetAtTime(0,t,.064)
      ceremonyMix=null
      previousBell=scene
      previousTime=scene?scene.time-.24:-Infinity
      if(scene){
        ceremonyMix=context.createGain()
        ceremonyMix.connect(master)
      }
    }
    if(!scene)return
    function cue(mark,name,level,rate=1,pan=0){
      if(previousTime<mark&&scene.time>=mark)voice(name,t,level,rate,pan,false,ceremonyMix)
    }
    cue(.74,'sweep',.094,1.52)
    cue(impact,'bell',.81,.79,.13)
    cue(impact+.021,'touch',.14,.53,.16)
    cue(2.7,'sweep',.19,.42,-.25)
    cue(4.76,'jade',.31,.78,-.19)
    if(previousTime<emergence&&scene.time>=emergence)dragonCall(t)
    cue(emergence+13.62+acrossValley,'sweep',.218,.48,-.16)
    cue(emergence+18.18,'sweep',.35,.68,.49)
    cue(emergence+19.81,'sweep',.29,.48,-.4)
    cue(emergence+21.86,'jade',.14,.68,-.33)
    previousTime=scene.time
  }

  function footstep(t,foot,speed,landing=false) {
    const run=smoothstep(speed,1.8,4.3)
    const choice=(previousStep+1+Math.floor(rng()*3))%4
    const pitch=.938+.125*rng()+.062*run
    const level=(landing?.321:.189+.046*run)*(.93+.14*rng())
    voice('step'+choice,t,level,landing?.84:pitch,foot?.116:-.116)
    previousStep=choice
  }

  function silenceAscent(t) {
    if(ascent)ascent.gain.setTargetAtTime(0,t,.072)
    ascent=null
  }

  function update(t,state,point,dark) {
    const {flying,speed,gait,launch,landing}=state
    const foot=Math.floor(2*gait)
    const phase=launch?.time??0
    if(restartId!==state.restartId){
      silenceAscent(t)
      restartId=state.restartId
      previousFoot=foot
      previousLaunch=0
      descending=false
      nextBed=t
    }
    music(t,state.bell)
    updateMarket(t,state,point,dark)
    if(t>=nextBed)environment(t,state,point,dark)
    ceremony(t,state.bell)
    const current=state.dragon?.phase
    if(current!==previousPhase){
      if(current==='waiting')voice('sweep',t,.21,.54,-.41)
      if(current==='boarding'){
        voice('jade',t,.25,.87,.08)
        voice('sweep',t,.22,.71)
      }
      if(current==='riding')voice('touch',t,.105,.66)
      if(current==='leaping'){
        voice('sweep',t,.31,.69,-.21)
        voice('jade',t,.24,1.22,.17)
      }
      if(current==='departing')voice('sweep',t,.19,.48,-.46)
      previousPhase=current
    }
    if(!flying&&!launch&&speed>.1&&foot!==previousFoot)footstep(t,foot,speed)
    previousFoot=foot

    // Play on forward crossings of the animation poses. Reversing the
    // summoning gesture should also pull back its still-ringing notes.
    const crossed=mark=>previousLaunch<mark&&phase>=mark
    if(phase<previousLaunch&&!flying)silenceAscent(t)
    if(crossed(.135)) {
      silenceAscent(t)
      ascent=context.createGain()
      ascent.connect(master)
      voice('jade',t,.399,1,.16,false,ascent)
    }
    if(crossed(.505))voice('sweep',t,.227,1.68,0,false,ascent??master)
    if(crossed(1.09)){
      voice('touch',t,.221,1,-.065,false,ascent??master)
      voice('step2',t,.126,.81,0,false,ascent??master)
    }
    if(crossed(releaseTime))voice('sweep',t,.258,.89)
    if(landing&&!descending)voice('sweep',t,.133,.76)
    if(!flying&&descending){
      footstep(t,0,0,true)
      voice('touch',t,.103,.666)
    }
    descending=Boolean(landing)
    previousLaunch=phase
  }

  return {update,volume:master.gain,meter}
}

export function bindSound(canvas,controls) {
  const button=document.getElementById('sound')
  let context,mix,muted=false
  function display(){
    const on=Boolean(mix&&!muted&&context.state==='running')
    const label=on?'静音':'开启声音'
    button.setAttribute('aria-pressed',String(on))
    button.setAttribute('aria-label',label)
    button.title=label+' M'
  }
  function failed(error) {
    console.error(error)
    controls.tip('声音加载失败，请点击声音按钮重试')
    context?.close().catch(()=>{})
    context=mix=null
    muted=true
    display()
  }
  function enable() {
    if(muted||document.hidden)return
    try {
      if(!context) {
        context=new AudioContext({latencyHint:'interactive'})
        context.onstatechange=display
        createMix(context).then(result=>{
          mix=result
          if(muted)mix.volume.setValueAtTime(0,context.currentTime)
          display()
        }).catch(failed)
      }
      if(context.state!=='running')context.resume().catch(failed)
    }catch(error){failed(error)}
  }
  function toggle(){
    muted=!!context&&!muted&&context.state==='running'
    if(!muted)enable()
    if(mix){
      const t=context.currentTime
      mix.volume.cancelScheduledValues(t)
      mix.volume.setTargetAtTime(muted?0:1,t,.023)
    }
    display()
    canvas.focus({preventScroll:true})
  }
  button.addEventListener('click',toggle)
  function gesture(e){
    if(!button.contains(e.target))enable()
  }
  window.addEventListener('pointerdown',gesture)
  window.addEventListener('touchend',gesture,{passive:true})
  window.addEventListener('keydown',event=>{
    if(event.metaKey||event.ctrlKey||event.altKey||event.repeat)return
    if(event.code==='KeyM'){
      event.preventDefault()
      toggle()
    }else if(event.defaultPrevented)enable()
  })
  document.addEventListener('visibilitychange',()=>{
    if(!context)return
    if(document.hidden)context.suspend().catch(console.error)
    else enable()
  })
  return {
    update(state,point,dark){
      if(mix&&context.state==='running')mix.update(context.currentTime,state,point,dark)
    },
    status(){
      if(!mix?.meter)return 'audio idle'
      const signal=new Float32Array(mix.meter.fftSize)
      mix.meter.getFloatTimeDomainData(signal)
      const power=signal.reduce((sum,x)=>sum+x*x,0)/signal.length
      return context.state+' '+Math.round(10*Math.log10(power+1e-10))+' dB'
    }
  }
}
