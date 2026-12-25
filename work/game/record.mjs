import {build} from 'esbuild'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const game=fs.readFileSync('game.js','utf8').replace("powerPreference:'high-performance'","powerPreference:'low-power'")
const start=game.indexOf('  let last=')
const end=game.indexOf('\n}\nstart().catch')
const capture=`
  const width=1920,height=1080
  let mix
  // Recording and contact sheets use a fixed render target even when the
  // browser window changes shape in the middle of a shot.
  window.removeEventListener('resize',resize)
  renderer.setPixelRatio(1)
  renderer.setSize(width,height,false)
  lens.resize()
  camera.aspect=width/height
  camera.updateProjectionMatrix()
  // Keep at most one drawing job on the GPU. The shot clock advances only
  // when the preceding frame has been completed, regardless of wall time.
  const gl=renderer.getContext()
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  // Composite after tone mapping so daylight and night share one signature.
  // This pass belongs only to the recording, outside the playable scene.
  const mark=document.createElement('canvas')
  mark.width=640
  mark.height=160
  const ink=mark.getContext('2d')
  ink.scale(2,2)
  ink.textAlign='center'
  ink.font='600 26px "Avenir Next", "Songti SC", serif'
  ink.shadowColor='rgba(9,15,15,.95)'
  ink.shadowBlur=7
  ink.shadowOffsetY=2
  ink.lineJoin='round'
  function letter(bright){
    ink.clearRect(0,0,320,80)
    ink.strokeStyle=bright?'rgba(15,19,18,.84)':'rgba(3,12,21,.58)'
    ink.fillStyle='#fff8e7'
    ink.lineWidth=bright?2.55:1.68
    ink.strokeText('elidlicom 李丰一',160,47)
    ink.fillText('elidlicom 李丰一',160,47)
  }
  letter(false)
  const signature=new T.Mesh(new T.PlaneGeometry(320,80),new T.MeshBasicMaterial({
    map:new T.CanvasTexture(mark),depthTest:false,depthWrite:false,
    transparent:true,toneMapped:false,opacity:.77
  }))
  const levels=new Uint8Array(112*4*4)
  let lastRead=-1,bright=false,luma=.4
  const titleLens=new T.OrthographicCamera(0,1920,1080,0,0,2)
  titleLens.position.z=1
  function signFrame(t){
    const ease=(a,b)=>smoothstep(t,a,b)
    const x=1460+100*Math.sin(t*.28)-1110*(ease(69.8,73.5)-ease(81,84.3))
    const y=215+55*Math.sin(t*.41)+377*(ease(85.3,90.73)-ease(93.8,99.9))
    signature.position.set(x,y,0)
    if(t-lastRead>.2){
      lastRead=t
      gl.readPixels(Math.round(x*width/1920)-56,Math.round(y*height/1080)-2,112,4,gl.RGBA,gl.UNSIGNED_BYTE,levels)
      let sum=0
      for(let i=0;i<levels.length;i+=4)sum+=.24*levels[i]+.66*levels[i+1]+.1*levels[i+2]
      luma=lerp(luma,sum*4/(levels.length*255),.63)
      if(bright?luma<.36:luma>.5){
        bright=!bright
        letter(bright)
        signature.material.map.needsUpdate=true
      }
    }
    signature.material.opacity=lerp(.56,.83,smoothstep(luma,.13,.72))
    const clear=renderer.autoClear
    renderer.autoClear=false
    renderer.render(signature,titleLens)
    renderer.autoClear=clear
  }
  async function yieldGPU(started) {
    const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
    if(!fence)throw Error('绘制中断')
    gl.flush()
    try{
      let status=gl.TIMEOUT_EXPIRED
      while(status===gl.TIMEOUT_EXPIRED){
        await pause(9)
        status=gl.clientWaitSync(fence,0,0)
      }
      if(status===gl.WAIT_FAILED)throw Error('等待画面完成时出错')
    }finally{
      gl.deleteSync(fence)
    }
    const elapsed=performance.now()-started
    await pause(Math.max(64-elapsed,Math.min(elapsed*.34,40)))
  }
  function draw(frame,visible=true) {
    const t=(frame+1)/rate
    const dt=1/rate
    time.value=t
    direct(frame,pilot,controls)
    pilot.step(dt,t)
    illuminate(t,dt)
    mix?.update(frame/rate,pilot.state,player,dark.value)
    effects(t,dark.value,pilot.state)
    if(visible)lens.draw()
  }
  const button=document.createElement('button')
  const from=Number(new URLSearchParams(location.search).get('from'))
  const first=Number.isInteger(from)&&from>0&&from<seconds?from*rate:0
  button.style.cssText='position:fixed;bottom:36px;left:50%;transform:translate(-50%,0);background:#12241ccc;padding:10px 24px;border:1px solid #eedcaa;border-radius:6px;font-size:18px'
  document.getElementById('curtain').remove()
  document.getElementById('hud').style.display='none'
  draw(0)
  button.textContent='录制实机演示'
  document.body.appendChild(button)
  button.onclick=async()=>{
    button.disabled=true
    try {
      const config={codec:'avc1.64002a',width,height,framerate:rate,bitrate:30000000,avc:{format:'annexb'},latencyMode:'realtime'}
      if(!(await VideoEncoder.isConfigSupported(config)).supported)throw Error('H264 unavailable')
      const audio=new OfflineAudioContext(2,48000*seconds,48000)
      mix=await createMix(audio)
      mix.volume.setValueAtTime(1,seconds-1.2)
      mix.volume.linearRampToValueAtTime(0,seconds-.035)
      const chunks=[]
      let failure=null
      const encoder=new VideoEncoder({
        output:chunk=>{
          if(chunk.timestamp!==Math.round(chunks.length*1000000/rate)) {
            failure=Error('编码帧的时间顺序异常')
            return
          }
          const bytes=new Uint8Array(chunk.byteLength)
          chunk.copyTo(bytes)
          chunks.push(bytes)
        },
        error:e=>{failure=e}
      })
      encoder.configure(config)
      // Rebuild all earlier motion and the complete audio graph for a pickup.
      // Start the new image stream with a keyframe at the edit point.
      for(let i=0;i<first;i++){
        if(i%(rate*2)===0){
          button.textContent='复演中 '+i/rate+' / '+first/rate
          await pause(8)
        }
        draw(i,false)
      }
      for(let i=first;i<rate*seconds;i++){
        if(failure)throw failure
        if(i%rate===0)button.textContent='录制中 '+Math.floor(i/rate)+' / '+seconds
        if(encoder.encodeQueueSize>2)await encoder.flush()
        const started=performance.now()
        draw(i)
        signFrame(i/rate)
        const timestamp=Math.round((i-first)*1000000/rate)
        const duration=Math.round((i-first+1)*1000000/rate)-timestamp
        const frame=new VideoFrame(canvas,{timestamp,duration})
        encoder.encode(frame,{keyFrame:(i-first)%(rate*2)===0})
        frame.close()
        await yieldGPU(started)
      }
      await encoder.flush()
      encoder.close()
      if(failure)throw failure
      if(chunks.length!==rate*seconds-first)throw Error('frame count '+chunks.length)
      button.textContent='合成游戏声音'
      const track=await audio.startRendering()
      const left=track.getChannelData(0),right=track.getChannelData(1)
      const stereo=new Float32Array(track.length*2)
      for(let i=0;i<track.length;i++){
        stereo[i*2]=left[i]
        stereo[i*2+1]=right[i]
      }
      const parts=[]
      const pack=new Zip((error,bytes)=>{
        if(error)throw error
        parts.push(bytes)
      })
      const video=new ZipPassThrough('video.h264')
      pack.add(video)
      chunks.forEach((chunk,i)=>video.push(chunk,i===chunks.length-1))
      const pcm=new ZipPassThrough('stereo.f32le')
      pack.add(pcm)
      pcm.push(new Uint8Array(stereo.buffer),true)
      pack.end()
      const data=new Blob(parts,{type:'application/zip'})
      const save=document.createElement('a')
      save.download='烟柳重录-'+seconds+'-'+(first?'续录'+from+'-':'')+Date.now()+'.zip'
      save.href=URL.createObjectURL(data)
      save.click()
      setTimeout(()=>URL.revokeObjectURL(save.href),30000)
      button.textContent='已录制 '+chunks.length+' 帧 · '+Math.round(data.size/1048576)+' MB'
    }catch(err){
      button.textContent=err.message
      console.error(err)
    }
  }
`
const imports=`
import {rate,seconds,direct} from './flightpath.js'
import {createMix} from './sound.js'
import {Zip,ZipPassThrough} from 'three/examples/jsm/libs/fflate.module.js'
`
const result=await build({
  stdin:{contents:imports+game.slice(0,start)+capture+game.slice(end),resolveDir:process.cwd()},
  bundle:true,format:'iife',write:false,define:{__PREVIEW__:'false'},
  loader:{'.webp':'dataurl','.mp3':'binary','.bin':'binary'}
})
const page=fs.readFileSync('index.html','utf8').replace('/* BUNDLE */',()=>result.outputFiles[0].text.replaceAll('</script','<\\/script'))
fs.writeFileSync('../demo/record.html',page)
