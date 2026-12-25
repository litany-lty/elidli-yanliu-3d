import {clamp, smoothstep, random} from './materials.js'
import {stalls} from './stalls.js'
import cues from './audio/market.json' with {type:'json'}

// Separate close-up voices from the wash of the lanes. Use audio time for
// both live playback and the frame-by-frame game recorder.
export function marketSound(context, master, buffer, voice, neighbours) {
  const seed = random(185)
  const steps = random(874)
  const street = context.createGain()
  street.connect(master)
  // A pair of soft returns from the facades across the narrow waterway.
  const walls = context.createBiquadFilter()
  walls.type = 'lowpass'
  walls.frequency.value = 2050
  street.connect(walls)
  for (const side of [-1,1]) {
    const delay = context.createDelay(.25)
    delay.delayTime.value = side<0 ? .041 : .086
    const level = context.createGain()
    level.gain.value = side<0 ? .064 : .038
    const pan = context.createStereoPanner()
    pan.pan.value = side*.65
    walls.connect(delay).connect(level).connect(pan).connect(master)
  }

  // Derive articulation from each take before Web Audio acquires the buffer.
  const waveform = buffer.getChannelData(0)
  const envelopes = {}
  const hz = 40
  for (const [name,cue] of Object.entries(cues)) {
    const envelope = new Float32Array(Math.ceil(cue.duration*hz))
    for (let frame=0;frame<envelope.length;frame++) {
      const at = Math.floor((cue.offset+frame/hz)*buffer.sampleRate)
      const end = Math.min(at+Math.ceil(buffer.sampleRate/hz),waveform.length)
      let energy=0
      for (let j=at;j<end;j++) energy+=waveform[j]*waveform[j]
      envelope[frame]=clamp(5.35*Math.sqrt(energy/Math.max(1,end-at))-.047,0,1)
    }
    envelopes[name]=envelope
  }

  const sellers = stalls.map(stall=>({
    stall, buyer:{stall}, visits:0, next:0, nextGreeting:0, nextHandling:0, closeSince:null, greeted:false
  }))
  let active, props, restart, nextVoice=0, nextGreeting=0, nextFoley=0, previous, nextPan=0
  let pending, nextFoot=0

  function play(t, seller, clip, close, level) {
    const cue = cues[clip]
    const rate = 1 + (seed()-.5)*(clip===seller.stall.kind ? .11 : .016)
    const filter = context.createBiquadFilter()
    filter.type='lowpass'
    filter.Q.value=-3
    filter.frequency.value=seller.cutoff
    filter.connect(street)
    const take = voice('market',t,0,rate,seller.pan,false,filter,cue.offset)
    const end = t + cue.duration/rate
    take.source.stop(end)
    take.source.onended=()=>filter.disconnect()
    return {seller,clip,close,take,level,filter,start:t,end,rate}
  }

  function place(item, t) {
    const {take,filter,level,close,seller}=item
    const range=seller.range
    const reach=close ? 7.6 : 15.5
    const distance=(1-smoothstep(range,2.45,reach))/(1+.16*Math.max(0,range-2.45))
    take.gain.setTargetAtTime(level*distance*(1-.30*seller.behind),t,.065)
    take.pan.setTargetAtTime(seller.pan,t,.073)
    filter.frequency.setTargetAtTime(seller.cutoff,t,.078)
  }
  function hush(item,t) {
    if (!item || item.end<=t) return
    item.take.gain.setTargetAtTime(0,t,.065)
    item.take.source.stop(Math.min(item.end,t+.35))
  }

  function locate(source,dx,dz,dy,east,south) {
    source.range=Math.hypot(dx,dz,dy)
    const inverse=1/Math.max(1.6,source.range)
    const ahead=(dx*south-dz*east)*inverse
    source.behind=smoothstep(-ahead,.01,.82)
    const far=smoothstep(source.range,2,14)
    source.pan=(dx*east+dz*south)*inverse*(.74-.21*far-.09*source.behind)
    source.cutoff=(7600-5630*far)*(1-.47*source.behind)
    return ahead
  }

  let open=false
  return function update(t,state,point,dark) {
    state.marketCall=null
    state.marketReply=null
    state.marketAnswering=null
    const reset=restart!==state.restartId
    const leave=dark>.35 || state.bell || state.tour!=null || state.flying || state.flight>.28 || state.launch || point.y>7
    if (leave && !open && !reset) return
    if (reset || leave || !open) {
      hush(active,t)
      hush(props,t)
      active=props=previous=pending=null
      nextVoice=t+1.36
      nextGreeting=t+1.42
      nextFoley=t+.59
      nextFoot=t
      nextPan=t
      restart=state.restartId
      open=!leave
      for (const s of sellers) {
        s.closeSince=null
        s.greeted=false
        if (reset) s.visits=s.next=s.nextGreeting=s.nextHandling=0
      }
      if (leave) {
        neighbours.gain.setTargetAtTime(0,t,state.launch ? .36 : .16)
        return
      }
    }
    if (active && t>=active.end) active=null
    if (props && t>=props.end) props=null
    // Only a passer's planted steps leave a trace in the foreground.
    const foot=state.marketFoot
    if (foot && t>=nextFoot) {
      const dx=foot.x-point.x,dz=foot.z-point.z
      const pan=(dx*Math.cos(state.heading)+dz*Math.sin(state.heading))/Math.max(1.25,foot.range)
      const volume=.109*(1-smoothstep(foot.range,.85,6.4))
      voice('step'+Math.floor(steps()*4),t,volume,foot.pitch+steps()*.11,.78*pan,false,street)
      nextFoot=t+.138
    }
    if (t>=nextPan) {
      nextPan=t+1/30
      let first, close=false, best=Infinity, nearby
      const east=Math.cos(state.heading), south=Math.sin(state.heading)
      for (const s of sellers) {
        const {x,y,actorZ,side,buyerX,buyerZ}=s.stall
        const dx=x-point.x, dz=actorZ-point.z
        const ahead=locate(s,dx,dz,y-point.y,east,south)
        const guest=state.marketVisitors?.[s.stall.id]
        locate(s.buyer,(guest?.x??buyerX)-point.x,(guest?.z??buyerZ)-point.z,y-point.y,east,south)
        if (s.range>6) s.greeted=false
        const stopped=s.range<2.62 && dx*side>.3 && state.speed<.18 && ahead>.74
        s.closeSince=stopped ? (s.closeSince??t) : null
        if (!nearby || nearby.range>s.range) nearby=s
        if (active || s.range>11.4 || dx*side<.2) continue
        // A pause at the counter may get a quiet reply, once per visit.
        // Never start a street call over the customer's shoulder.
        if (stopped) {
          if (s.greeted || t-s.closeSince<1.48 || t<nextGreeting || t<s.nextGreeting) continue
        } else {
          // The last step against a counter can still carry walking velocity.
          if (s.range<2.12 || (s.range<3.12 && ahead>.69)) continue
          if (s.next>t || t<nextVoice || (ahead<-.52 && s.range>4.8)) continue
        }
        const cost=s.range+(s===previous?3:0)-(stopped?7:0)
        if (cost<best) {
          best=cost
          first=s
          close=stopped
        }
      }
      const bustle=1-smoothstep(nearby.range,5,23)
      neighbours.gain.setTargetAtTime(bustle*(active ? .117 : .152),t,.31)
      neighbours.pan.setTargetAtTime(.29*nearby.pan,t,.59)
      if (pending && t>=pending.time) {
        const {buyer,stall,closeSince}=pending.seller
        if (!active && !close && buyer.range<5.9 && closeSince===null) {
          active=play(t,buyer,stall.id+'Reply',true,.249)
          active.reply=true
          nextGreeting=active.end+1.55
        }
        pending=null
      }
      if (first && !active) {
        const id=first.stall.id
        const line=close ? 1 : 2*(first.visits%2)
        active=play(t,first,id+line,close,close ? .232 : .30*first.stall.projection)
        if (close) {
          first.greeted=true
          first.nextGreeting=active.end+38
        } else {
          if (line===0 && first.range<5.35) pending={seller:first,time:active.end+.34}
          first.visits++
        }
        first.next=active.end+36+seed()*17
        previous=first
        nextVoice=active.end+3.46+seed()*1.15
        nextGreeting=active.end+2.2
      }
      // Save the next handling sound for the counter the player actually passes.
      const motion=state.marketVisitors?.[nearby.stall.id]?.beat
      const working=motion && (motion.setDown ?? (motion.handle>.74 && (motion.lift<.41 || nearby.stall.kind==='pottery')))
      if (working && t>=nextFoley && t>=nearby.nextHandling && nearby.range<4.88 && !active?.reply) {
        props=play(t,nearby,nearby.stall.kind,true,.135)
        nextFoley=props.end+5.3+seed()*2.15
        nearby.nextHandling=props.end+17+seed()*14
      }
      if (props) place(props,t)
      if (active) place(active,t)
    }
    if(pending)state.marketAnswering=pending.seller.stall.id
    if (active) {
      const {seller,clip,close,start,end,rate}=active
      const frame=Math.floor((t-start)*rate*hz)+1
      const envelope=envelopes[clip]
      const mouth=envelope[frame]??0
      const accent=Math.max(mouth,envelope[frame+3]??0,envelope[frame-3]??0)
      const performance={
        id:seller.stall.id, close, mouth,
        gesture:smoothstep(t-start,0,.21)*smoothstep(end-t,0,.32)*(.74+.26*accent)
      }
      if (active.reply) state.marketReply=performance
      else state.marketCall=performance
    }
  }
}
