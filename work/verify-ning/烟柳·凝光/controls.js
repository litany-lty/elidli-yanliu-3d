import {clamp} from './materials.js'

const el=id=> document.getElementById(id)
export function controller(canvas,actions){
  const keys=new Set()
  let guideTimer, noteTimer,viewPointer=null,stickPointer=null,px=0,py=0
  let bellMode,lastBearing
  const style=(element)=>element.classList
  function reveal(delay=4700) {
    clearTimeout(guideTimer)
    style(el('guide')).remove('dim')
    if(delay)guideTimer=setTimeout(()=>style(el('guide')).add('dim'),delay)
  }
  const input={
    keys,dx:0,dy:0,zoom:0,x:0,y:0,inspect:false,touch:matchMedia('(pointer:coarse)').matches,
    nightfall:()=>night(true),
    bearing(point,heading,goal){
      const arrow=el('bearing')
      if(!point){
        arrow.hidden=true
        return
      }
      const x=goal.x-point.x,z=goal.z-point.z
      const distance=Math.round(Math.hypot(x,z))
      const theta=Math.atan2(x,-z)-heading
      const label='钟阁　'+distance+' m'
      if(lastBearing!==label)arrow.lastElementChild.textContent=lastBearing=label
      arrow.firstElementChild.style.transform='rotate('+theta+'rad)'
      arrow.hidden=false
    },
    ceremony(near,active,airborne=false,action) {
      const mode=action??(active?'演出':near?(airborne?'落地叩钟':'叩钟'):'')
      if(mode===bellMode)return
      bellMode=mode
      if(active||near)input.bearing()
      el('ring').hidden=!near
      if(near){
        el('ring').querySelector('span').textContent=mode
        el('ring').setAttribute('aria-label',mode)
      }
      style(el('hud')).toggle('ceremony',active)
      if(active)el('helpbox').hidden=true
    },
    tip(message) {
      const note=el('note')
      note.textContent=message
      note.style.opacity=1
      clearTimeout(noteTimer)
      noteTimer=setTimeout(()=>note.style.opacity=0,2100)
    },
    mode(inAir,landing,boarding,riding=false) {
      const word=riding?'下龙':boarding?'取消':landing?'取消落地':inAir?'落地':'御剑'
      el('move').textContent=inAir?'前后 · 转向':'移动'
      el('look').textContent=inAir?'拖动定向 · 右键环顾':'拖动环顾'
      el('fly').querySelector('i').textContent=word
      el('take').textContent=word
      for(const id of ['updown','down','up']) el(id).hidden=!inAir||landing
      reveal(inAir?6800:0)
    }
  }
  function night(force){
    const dark=actions.toggleNight(force)
    style(el('cycle')).toggle('night',dark)
  }
  function home(){
    input.zoom=0
    input.dx=input.dy=0
    actions.restart()
    input.tip('烟柳渡')
  }
  function help() {
    el('helpbox').hidden=!el('helpbox').hidden
    reveal()
  }
  function toggleHud(){
    el('helpbox').hidden=true
    if(!style(el('hud')).toggle('hidden')) reveal()
  }
  const cmds={Space:actions.fly, KeyF:actions.ring, KeyH:toggleHud, KeyR:home, KeyN:night,KeyP:actions.capture}
  const used=new Set(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ShiftLeft','ShiftRight',
    'ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Escape',...Object.keys(cmds)])
  window.addEventListener('keydown',event=>{
    if(event.metaKey||event.ctrlKey||event.altKey||!used.has(event.code))return
    if(event.code==='Escape'){
      actions.dismiss()
      el('helpbox').hidden=true
      style(el('hud')).remove('hidden')
      return
    }
    event.preventDefault()
    if(event.repeat)return
    keys.add(event.code)
    if(cmds[event.code])cmds[event.code]()
    else if(!guideTimer || !style(el('guide')).contains('dim'))reveal(3300)
  })
  window.addEventListener('keyup',event=>keys.delete(event.code))
  window.addEventListener('blur',()=>{
    keys.clear()
    viewPointer=stickPointer=null
    input.inspect=false
    input.dx=input.dy=0
    input.x=input.y=0
    el('joy').firstElementChild.style.transform=''
  })
  function click(id,callback){
    el(id).addEventListener('click',()=>{callback();canvas.focus({preventScroll:true})})
  }
  click('home',home)
  click('cycle',night)
  click('help',help)
  click('fly',actions.fly)
  click('take',actions.fly)
  click('ring',actions.ring)
  click('dismiss',actions.dismiss)
  canvas.addEventListener('pointerdown',e=>{
    if(viewPointer!==null)return
    viewPointer=e.pointerId
    input.inspect=e.button===2
    canvas.setPointerCapture(e.pointerId)
    el('helpbox').hidden=true
    px=e.clientX;py=e.clientY
    canvas.focus()
  })
  canvas.addEventListener('pointermove',e=>{
    if(e.pointerId!==viewPointer){
      if (e.pointerType==='mouse'&&e.clientY>innerHeight-86)reveal()
      return
    }
    const scale=(e.pointerType==='touch'?4.8:3.1)/Math.max(420,Math.min(innerHeight,930))
    input.dx+=(e.clientX-px)*scale;input.dy+=(e.clientY-py)*scale*.77
    px=e.clientX;py=e.clientY
  })
  canvas.addEventListener('lostpointercapture',e=>{
    if(viewPointer!==e.pointerId)return
    viewPointer=null
    // A pointer-up can precede the next display frame. A final orbit
    // delta must never be interpreted as a steering command.
    if(input.inspect)input.dx=input.dy=0
    input.inspect=false
  })
  canvas.addEventListener('contextmenu',e=>e.preventDefault())
  canvas.addEventListener('wheel',event=>{
    event.preventDefault()
    input.zoom=clamp(input.zoom+event.deltaY*.007,-2.36,5.5)
  },{passive:false})
  const joy=el('joy')
  function moveStick(event){
    if(stickPointer!==event.pointerId)return
    const r=joy.getBoundingClientRect(),dx=event.clientX-r.left-r.width/2,dy=event.clientY-r.top-r.height/2
    const size=Math.max(37,Math.hypot(dx,dy))
    input.x=dx/size
    input.y=-dy/size
    joy.firstElementChild.style.transform='translate('+input.x*34+'px,'+(-input.y*34)+'px)'
  }
  joy.addEventListener('pointerdown',e=>{stickPointer=e.pointerId;joy.setPointerCapture(e.pointerId);moveStick(e)})
  joy.addEventListener('pointermove',moveStick)
  joy.addEventListener('lostpointercapture',()=>{
    stickPointer=null;input.x=input.y=0;joy.firstElementChild.style.transform=''
  })
  for (const [id,key] of [['up','KeyE'],['down','KeyQ']]){
    const button=el(id)
    button.addEventListener('pointerdown',e=>{button.setPointerCapture(e.pointerId);keys.add(key)})
    button.addEventListener('lostpointercapture',()=>keys.delete(key))
  }
  if(input.touch) {
    el('instructions').innerHTML='<div>左侧摇杆移动，右侧拖动环顾</div><div>轻触御剑飞行，再次轻触落地</div><div>飞行时向前推，朝画面中央飞</div><div>上下拖动俯仰，长按升降调整高度</div><div>沿指引飞到钟阁，叩钟后点乘龙</div><div>摇杆左右转向，松开悬停</div><div>轻触下龙，返回钟阁可再召唤</div>'
  }
  return input
}
