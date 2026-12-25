  document.getElementById('curtain').remove()
  document.getElementById('hud').style.display='none'
  window.removeEventListener('resize',resize)
  const pace = ms=>window.webkit.messageHandlers.pace.postMessage(ms)
  renderer.debug.onShaderError=(gl,p,v,f)=>report('error '+gl.getProgramInfoLog(p)+' '+gl.getShaderInfoLog(v)+' '+gl.getShaderInfoLog(f))
  const shots={
    lip:[26.85,33,-86.43,24.7,27.06,-95.3,48],
    foam:[31.29,25.32,-92.36,24.48,26.97,-95.3,55],
    mouth:[27.62,49.51,-99.14,26.1,47.78,-106,48],
    bank:[-8.17,2.46,27.31,-6.24,1.74,25.64,53],
    eave:[-7.48,3.33,26.91,-11.94,3.8,25.22,45],
    porter:[-8.26,2.6,27.41,-10.31,2.67,24.48,44],
    stone:[-4.37,1.48,5.27,-2.46,2.88,1.92,46],
    silk:[-8.18,2.68,29.23,-8.66,2.27,27.45,39],
    copse:[-.19,4.7,14.3,6.1,6.57,6.2,54],
    top:[-2.3,9.66,11.58,6.1,8.87,6.2,53],
    pads:[-3.14,1.84,25.19,-4.86,.8,22.96,51],
    inn:[7.28,2.96,21.33,13.48,2.7,16.29,49],
    open:[-9.12,2.94,28.13,-11.42,2.41,25.12,54],
    close:[-9.11,2.69,26.46,-11.34,2.43,25.19,53],
    tenon:[-8.52,3.17,28.29,-13.33,2.53,29.63,49],
    canopy:[-6.42,2.89,12.07,-6.41,3.49,9.81,54],
    masonry:[-.62,.91,4.91,-3.08,2.4,2.16,42],
    cliffside:[11.76,18.39,-73.5,24.44,28.12,-95.31,52],
    heights:[52.22,69.5,-138.7,35,67,-152,58],
    cliffveil:[21.28,26.54,-74.89,24.38,24,-95,53],
    crag:[50,56,-94,74,75,-124,47],
    broad:[-8.01,3.61,32.58,-5.92,4.73,20,48],
    punt:[1.11,2.72,21.12,4.27,.4,16.3,55],
    grain:[-8.64,2.52,27.54,-9.37,1.21,24.84,52],
    mist:[5,14,-68,23,31,-95,52,1],
    entry:null,
    canal:[-5.16,1.91,23.67,-.83,3.02,-.88,52],
    market:[-8.57,2.95,29.9,-10.46,2.87,22.79,54],
    skiff:[-.91,1.98,22.06,3.25,1.17,15.47,48],
    shade:[-6.95,2.14,23.19,6.11,4.74,9.42,51],
    spire:[-2.65,17,20.38,17.4,37.11,-107,43],
    gatehouse:[-11.65,8.76,29.51,-11.21,6.11,-18.8,56],
    eyot:[-1.47,3.57,18.14,-8.05,2.68,24.38,49],
    evening:[-5.16,1.91,23.67,-.83,3.02,-.88,52,1],
    duskflight:[-2,27,17,10,21,-127,58,1],
    mooring:[-1.47,3.57,18.14,-8.05,2.68,24.38,49,1],
    stairs:[2.36,2.32,19.34,6.2,1.97,9.39,56],
    flowers:[-1.65,1.02,17.45,-5.98,1.32,23.49,42],
    alley:[-8.8,3.10,32.95,-6.1,3.91,21.6,46.5],
    water:[-4.44,1.24,22.17,.25,2.86,2.7,47],
    rail:[-7.6,2.55,28.75,-6.1,1.79,26.43,36],
    boat:[.73,1.37,20.62,4.08,.62,16.02,39],
    craft:[2.51,1.66,20.42,4.24,.63,17.43,43],
    outfit:[-8.35,2.71,29.81,-8.66,2.27,27.45,45],
    morning:[-9.31,2.77,28.02,-11.12,2.46,25.22,53],
    under:[-3.71,1.01,12.73,0.2,2.1,-1.01,54],
    quaywalk:[-8.72,2.85,22.5,-7.72,3.59,1,50],
    quayback:[-8.27,2.93,13.6,-9.88,3.09,36.15,55],
    westgate:[-8.05,2.92,1.03,-9.31,4.83,-12.04,51],
    eastbank:[-3.61,1.11,17.36,11.61,4.77,9.87,46],
    palace:[18.6,56.13,-76.6,25,59.87,-121.01,54],
    cliffs:[12,22,-24,23,45,-123.67,54],
    ridges:[-40,51,-68,24,50.03,-124.4,52],
    zenith:[55.9,91.1,-94.8,34.8,66,-151.99,54],
    springhead:[16.41,51.65,-103.04,26.21,50.83,-106.88,60],
    awning:[-8.61,2.97,8.76,-12.88,3.28,18.45,64],
    lamp:[-8.44,3.64,29.55,-11.4,3.60,26.4,48],
    stall:[-9.95,2.9,22.4,-11.34,2.47,22.57,46],
    corner:[-9.15,3.8,29.98,-13.1,6.34,25.35,48],
    bud:[-5.84,3.7,4.1,-2.68,4.95,1.44,40],
    arch:[-4,2.39,12.9,0,2.81,1.63,48],
    quay:[-7.1,2.44,29.14,-5.04,1.41,24.3,49],
    avenue:[-8.19,3.16,24.75,-11.1,3.26,22.61,58],
    bellhall:[8.93,49.4,-110.4,13,50.67,-121,54],
    dusk:[-4.44,1.24,22.17,.25,2.86,2.7,47,1],
    tiles:[-9.04,3,19.6,-8.7,1.28,15.3,54],
    lantern:[-9.2,2.79,30.6,-8.1,2.68,21.4,49,1],
    gate:[-8.24,3.13,18.7,-11.48,3.3,13.1,50],
    roof:[-7.7,12.3,21,-16,9.6,15,49],
    path:[-6,3.14,11,1.5,2.3,.9,41],
    tower:[-70,88,322,-55,39,427,48],
    cloud:[-2,27,17,10,21,-127,58],
    cliff:[12.8,14,-60,16,23,-100,52],
    high:[4,83,202,-95,33,389,59],
    tea:[-24.38,7.22,98.44,-27.12,6.02,95,38],
    pier:[-6.72,3.54,59,-4.08,.8,64,48],
    bell:[11,49.9,-110,13,51.3,-120,50],
    bun:[-8.72,2.93,23.3,-11.26,2.57,22.84,60],
    lake:[-4,32,112,-28,12,292,57],
    aisle:[-6.1,4.9,-7.4,-13,3.6,-5.91,47],
    night:null
  }
  const [pixels,...names]=location.hash.slice(1).split('-')
  const width=Number(pixels),height=width*9/16
  const sheet=document.createElement('canvas')
  const cols=names.length>1?2:1
  sheet.width=width*cols
  sheet.height=height*Math.ceil(names.length/cols)
  const ctx=sheet.getContext('2d')
  renderer.setPixelRatio(1)
  renderer.setSize(width,height,false)
  lens.resize()
  camera.aspect=width/height
  camera.updateProjectionMatrix()
  const dt=1/60
  const {state}=pilot
  const t=4.37
  renderer.info.autoReset=false
  const gl=renderer.getContext()
  for(const [index,key] of names.entries()){
    const view=shots[key]
    if(view===undefined)throw Error(key)
    pilot.restart()
    time.value=t
    night=key==='night'||!!view?.[7]
    dark.value=Number(night)
    avatar.root.visible=contact.visible=true
    const showTraveler=!view||key==='alley'||key==='outfit'||key==='silk'
    if(showTraveler){
      for(let i=0;i<25;i++)pilot.step(dt,t-(24-i)*dt)
    }
    if(view){
      const [x,y,z,tx,ty,tz,fov]=view
      if(!showTraveler){
        avatar.root.visible=contact.visible=false
        player.set(x,y,z)
      }
      state.heading=Math.atan2(tx-x,z-tz)
      camera.position.set(x,y,z)
      camera.lookAt(tx,ty,tz)
      camera.fov=fov
    }
    camera.updateProjectionMatrix()
    illuminate(t,dt)
    effects(t,Number(night),state)
    renderer.info.reset()
    lens.draw()
    ctx.drawImage(canvas,(index%cols)*width,Math.floor(index/cols)*height,width,height)
    const error=gl.getError()
    if(error)throw Error(key+' WebGL '+error)
    report(key+' '+renderer.info.render.calls+' draws '+renderer.info.render.triangles+' triangles')
    await pace(10)
  }
  const image=sheet.toDataURL('image/jpeg',.981).split(',')[1]
  const chunk=384*1024
  for(let i=0;i<image.length;i+=chunk)report('part '+image.slice(i,i+chunk))
  report('complete')
