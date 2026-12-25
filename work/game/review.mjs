import {build} from 'esbuild'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const game=fs.readFileSync('game.js','utf8')
const start=game.indexOf('  let last=')
const end=game.indexOf('\n}\nstart().catch')
const capture=`
  document.getElementById('curtain').remove()
  document.getElementById('hud').style.display='none'
  canvas.style.display='none'
  const width=1360,height=765
  renderer.setPixelRatio(1)
  renderer.setSize(width,height,false)
  lens.resize()
  camera.aspect=width/height
  camera.updateProjectionMatrix()
  document.body.style.cssText='display:grid;grid-template-columns:1fr 1fr;align-content:start;overflow:auto'
  const shots=[
    ['水镇',[-9.15,1.21,26],0],
    ['御剑',[-3,22,3],1,[.118,.05],1.04],
    ['瀑布',[9,21,-58],1,[.152,-.215],.17,1.42],
    ['听钟',[4.28,43.51,-91],0,[.154,-.128],.154],
    ['近看',[-9.15,1.21,26],0,[3.25,.141],0,-2.25],
    ['夜游',[-9.15,1.21,26],0],
    ['侧面',[-2.35,48.45,-87.5],1,[.36,.042],.96,3],
    ['桥上',[8.1,45.98,-101.16],0,[.367,-.144],.35],
  ]
  let ticks=0
  for(const [name,position,flying,aim,face=0,zoom=0] of shots){
    pilot.restart()
    effects(ticks/60,dark.value,pilot.state)
    camera.fov=50
    night=name==='夜游'
    dark.value=Number(night)
    controls.zoom=zoom
    player.fromArray(position)
    if(flying)pilot.toggleFlight()
    if(aim) Object.assign(pilot.state,{heading:aim[0],pitch:aim[1]})
    for(let i=0;i<70;i++){
      const dt=1/60
      pilot.state.flight=flying
      pilot.step(dt,++ticks/60)
      player.fromArray(position)
      avatar.root.rotation.y=-face
      avatar.update({time:ticks/60,dt,speed:flying?11:0,flight:flying,turn:0})
    }
    const t=time.value=ticks/60
    illuminate(t,1)
    pilot.state.face=face
    effects(t,dark.value,pilot.state)
    lens.draw()
    const result=document.createElement('canvas')
    result.width=width;result.height=height
    result.style.cssText='width:100%;height:auto'
    result.getContext('2d').drawImage(canvas,0,0)
    result.title=name
    result.onclick=()=>{
      const a=document.createElement('a')
      a.download='烟柳精修-'+name+'-'+Date.now()+'.png'
      a.href=result.toDataURL()
      a.click()
    }
    document.body.append(result)
  }
`
const result=await build({
  stdin:{contents:game.slice(0,start)+capture+game.slice(end),resolveDir:process.cwd()},
  bundle:true,format:'iife',write:false,define:{__PREVIEW__:'false'},
  loader:{'.webp':'dataurl','.png':'dataurl','.jpg':'dataurl','.mp3':'binary','.bin':'binary'}
})
const page=fs.readFileSync('index.html','utf8').replace('/* BUNDLE */',()=>result.outputFiles[0].text.replaceAll('</script','<\\/script'))
fs.writeFileSync('../demo/views.html',page)
