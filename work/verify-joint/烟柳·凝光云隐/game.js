import * as T from 'three'
import {loadArt,lerp,clamp,smoothstep} from './materials.js'
import {clouds,river,sunlight,terrainChart} from './river.js'
import {forest} from './grove.js'
import {buildGround,landings,hill,teaIsle,citadel} from './ground.js'
import * as architecture from './town.js'
import {buildPasses} from './ridgewalk.js'
import {createTraveler} from './traveler.js'
import {makePilot} from './pilot.js'
import {controller} from './controls.js'
import {atmosphere} from './atmosphere.js'
import {optics} from './optics.js'
import {bindSound} from './sound.js'
import {encounter} from './encounter.js'
import {createMarket} from './merchants.js'
import {createShoppers} from './shoppers.js'

async function start(){
  const canvas=document.querySelector('canvas')
  const renderer = new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.02
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(53.5,1,.16,1420)
  const time={value:0},dark={value:0}
  const art=await loadArt()
  const fogDay=new T.Color(0xa2b0b8),fogNight=new T.Color(0x233149)
  scene.fog=new T.FogExp2(fogDay,.00342)
  const hemi=new T.HemisphereLight(0xd9e7f6,0xb3a28b,1.45)
  const sun=new T.DirectionalLight(0xffe2ac,5.36)
  const nightColor=new T.Color(0xa4cafa),dayColor=sun.color.clone()
  const ambientDay=hemi.color.clone()
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  Object.assign(sun.shadow.camera,{left:-34,right:34,bottom:-34,top:34,near:1,far:215})
  sun.shadow.normalBias=.035
  sun.shadow.bias=-.00033
  sun.shadow.camera.updateProjectionMatrix()
  scene.add(hemi,sun,sun.target)
  clouds(scene,art,time,dark)
  buildGround(scene,art)
  art.terrainChart=terrainChart()
  const town=architecture.buildTown(scene,art,dark)
  const market=createMarket(scene,art.soft,art.noise,time)
  const shoppers=createShoppers(scene,art.soft)
  const temple=architecture.buildTemple(scene,hill.x,hill.y,hill.z,art.scans)
  const passes=buildPasses(scene,art,dark)
  const world=[town,temple,passes]
  const boats=new T.Group()
  scene.add(boats)
  world.push(architecture.buildBoats(boats,art.scans))
  const hallScales=[1.86,1.65,1.14,1.2,1.35,.88,1.17,.91,.95,.88,1.34,1.15,1.46,1.21,1.1]
  world.push(architecture.buildPavilions(scene,
    landings.slice(1).map(([x,y,z],i)=>[x,y,z,hallScales[i]])
      .filter(([x,,z])=>(x!==teaIsle.x||z!==teaIsle.z)&&(x!==citadel.x||z!==citadel.z)),art.scans))
  const boxes=world.flatMap(a=>a.boxes)
  const lights=world.flatMap(a=>a.lights).map(m=>({
    material:m,day:m.color.clone(),night:m.userData.nightColor.clone().multiplyScalar(m.name==='silk'?2.65:3.25)
  }))
  forest(scene,art,time,town.planters)
  const updateRiver=river(scene,art,time,dark)
  const avatar=createTraveler(passes.lantern)
  scene.add(avatar.root)
  const effects=atmosphere(scene,art,avatar)
  const lens=optics(renderer,scene,camera,dark,art,time)
  const contact=new T.Mesh(new T.PlaneGeometry(1.37,1.12),new T.MeshBasicMaterial({map:art.soft,
    color:0x070603,transparent:true,opacity:.91,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}))
  contact.rotation.x=-Math.PI/2
  scene.add(contact)
  let snapshot=false,night=false
  const controls=controller(canvas,{
    fly:()=>pilot.toggleFlight(),restart:()=>pilot.restart(),
    ring:()=>pilot.ring(),dismiss:()=>pilot.dismiss(),
    toggleNight:force=>night=force??!night,capture:()=>snapshot=true
  })
  const pilot=makePilot(camera,avatar,boxes,controls,new URLSearchParams(location.search).has('bell'))
  const player=avatar.root.position
  const updateTemple=await encounter(scene,camera,art,sun,hemi,dark,player)
  function resize(){
    const w=innerWidth,h=innerHeight
    renderer.setPixelRatio(Math.min(devicePixelRatio,Math.sqrt(2400000/(w*h)),1.65))
    renderer.setSize(w,h,false)
    lens.resize()
    camera.aspect=w/h
    camera.updateProjectionMatrix()
  }
  resize()
  window.addEventListener('resize',resize)
  const snapped=new T.Vector3()
  const lightX=new T.Vector3().crossVectors(new T.Vector3(0,1,0),sunlight).normalize()
  const lightY=new T.Vector3().crossVectors(sunlight,lightX)
  const texel=(sun.shadow.camera.right-sun.shadow.camera.left)/sun.shadow.mapSize.x
  function illuminate(t,dt){
    const k=dark.value=lerp(dark.value,Number(night),1-Math.exp(-2.12*dt))
    passes.lightTraveler(player)
    const lowTown=(1-smoothstep(player.y,5,31))*(1-smoothstep(Math.hypot(player.x,player.z),42,89))
    hemi.intensity=lerp(1.52-.65*lowTown,1.22,k)
    hemi.color.copy(ambientDay).lerp(nightColor,k)
    sun.intensity=lerp(4.62-.63*lowTown,1.38,k)
    sun.color.copy(dayColor).lerp(nightColor,k)
    scene.fog.color.copy(fogDay).lerp(fogNight,k)
    const beyond=Math.max(smoothstep(player.y,48,139),smoothstep(Math.hypot(player.x,player.z),135,310))
    scene.fog.density=lerp(.00342,.00211,beyond)-.00126*lowTown*(1-k)
    for(const lamp of lights){
      lamp.material.color.copy(lamp.day).lerp(lamp.night,k)
      if(lamp.material.name==='spill')lamp.material.opacity=lerp(.073,.136,k)
    }
    const aim=pilot.state.heading
    snapped.set(player.x+sin(aim)*10,player.y,player.z-cos(aim)*10)
    for(const axis of [lightX,lightY]){
      const d=snapped.dot(axis)
      snapped.addScaledVector(axis,Math.round(d/texel)*texel-d)
    }
    sun.target.position.copy(snapped)
    sun.position.copy(snapped).addScaledVector(sunlight,105)
    contact.position.copy(player)
    const {launch,flight}=pilot.state
    contact.position.y+=.02-(launch?.rise??0)
    contact.material.opacity=.91*(1-flight)
    boats.position.y=.023*Math.sin(t*1.34)
    boats.rotation.z=.0037*Math.sin(t*1.87)
    boats.position.x=.053*Math.sin(t*.61)
    shoppers(t,dt,player,k,pilot.state)
    market(t,dt,player,k,pilot.state)
    updateRiver(t,k)
    updateTemple(pilot.state.bell,pilot.state.dragon)
    lens.setSky(pilot.state.bell)
  }
  const {sin,cos}=Math
  const diagnostics=__PREVIEW__?document.createElement('output'):null
  if(diagnostics){
    diagnostics.style.cssText='position:fixed;top:4px;left:7px;white-space:pre;padding:3px 5px;color:white;font:12px monospace;text-shadow:1px 1px 1px black;pointer-events:none'
    document.body.append(diagnostics)
  }
  let last=0,stage=false,elapsed=0,frames=0
  const sound=bindSound(canvas,controls)
  function render(now){
    const dt=last?clamp((now-last)*.001,.001,pilot.state.bell?.18:.08):.016
    last=now
    const t=time.value+=dt
    pilot.step(dt,t)
    illuminate(t,dt)
    sound.update(pilot.state,player,dark.value)
    effects(t,dark.value,pilot.state)
    lens.draw()
    if(diagnostics && ++frames%12===0){
      diagnostics.textContent=[Math.round(12000/(now-elapsed))+' fps',player.toArray().map(n=>n.toFixed(1)).join(', '),
        'yaw '+pilot.state.heading.toFixed(2),'pitch '+pilot.state.pitch.toFixed(2),
        pilot.state.landing?'landing':pilot.state.flying?'flying':'walking',sound.status()].join('   ')
      elapsed=now
    }
    if(snapshot){
      snapshot=false
      canvas.toBlob(blob=>{
        if(!blob)return
        const a=document.createElement('a')
        a.href=URL.createObjectURL(blob);a.download='烟柳-'+Date.now()+'.png'
        a.click()
        setTimeout(()=>URL.revokeObjectURL(a.href),20000)
      },'image/png')
    }
    if(!stage){
      document.getElementById('curtain').style.opacity=0
      canvas.focus()
      stage=true
    }
    requestAnimationFrame(render)
  }
  // Paint the first view even when WebKit defers animation callbacks
  // while the file picker or another tab has focus.
  render(performance.now())
}
start().catch(error=>{
  document.getElementById('load').textContent='场景加载失败，请用支持 WebGL 2 的浏览器打开。'+error.message
  console.error(error)
})
