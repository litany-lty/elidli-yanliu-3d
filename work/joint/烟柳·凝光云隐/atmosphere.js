import * as T from 'three'
import {clamp, instances, random, softDisc, smoothstep} from './materials.js'
import {hill} from './ground.js'
import {stalls} from './stalls.js'
import {emergence,acrossValley} from './ritual.js'

// Two tapering strands spiral up to the hand, then follow the drop to the feet.
function summon(avatar,art) {
  const shimmer=new T.Group()
  avatar.root.add(shimmer)
  const jade=new T.PointLight(0x8bf9d9,0,2.7,1.58)
  avatar.root.add(jade)
  const additive={transparent:true,depthWrite:false,blending:T.AdditiveBlending}
  const glint=new T.Sprite(new T.SpriteMaterial({...additive,map:art.soft,color:0xb7fff1}))
  const star=new T.Sprite(new T.SpriteMaterial({...additive,map:art.soft,color:0xffefc8}))
  avatar.sword.add(glint,star)
  const strip=new T.ShaderMaterial({
    ...additive,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{intensity:{value:0}},
    vertexShader:`
      varying vec2 coord;
      void main(){
        coord=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 coord;
      uniform float intensity;
      void main(){
        float u=coord.x;
        float trace=sin(3.14159*u);
        float d=abs(2.*coord.y-1.+.17*sin(10.*u));
        float line=exp(-d*26.)+.21*exp(-d*4.);
        float silk=exp(-abs(d-.42*trace)*48.)*.4+.14*exp(-d*2.);
        vec3 color=vec3(1.6,2.,1.7)*line+vec3(.14,1.16,.88)*silk;
        gl_FragColor=vec4(color,intensity*trace*(1.-d*.58));
      }`
  })
  const segments=88
  const strands=[1,-1].map(side=>{
    const g=new T.PlaneGeometry(1,1,segments,1)
    const ribbon=new T.Mesh(g,strip)
    ribbon.frustumCulled=false
    shimmer.add(ribbon)
    return {pos:g.attributes.position,side}
  })
  const rng=random(255)
  const sparks=Array.from({length:82},()=>({
    start:rng()*.45,angle:rng()*Math.PI*2,radius:.4+rng(),height:.3+rng()*1.49
  }))
  const buffer=new T.BufferGeometry()
  const xyz=new T.Float32BufferAttribute(new Float32Array(sparks.length*3),3)
  const rgb=new T.Float32BufferAttribute(new Float32Array(sparks.length*3),3)
  buffer.setAttribute('position',xyz)
  buffer.setAttribute('color',rgb)
  const flecks=new T.Points(buffer,new T.PointsMaterial({...additive,size:.067,vertexColors:true,map:art.soft}))
  flecks.frustumCulled=false
  shimmer.add(flecks)
  return launch=>{
    const active=!!launch && launch.time<1.74
    glint.visible=star.visible=shimmer.visible=active
    if(!active){
      jade.intensity=0
      return
    }
    const {time,rise,gatherLight,spark}=launch
    const gleam=.77*gatherLight+spark
    const sweep=smoothstep(time,.27,.96)
    const z=.86-2.41*sweep+2.34*smoothstep(time,.95,1.18)
    glint.position.set(0,.03,z)
    star.position.copy(glint.position)
    glint.scale.setScalar(.86+.25*spark)
    star.scale.set(.82,.088,1)
    glint.material.opacity=.83*gleam
    star.material.opacity=1.26*gleam
    jade.position.copy(avatar.sword.position)
    jade.position.y+=.205
    jade.intensity=2.48*gleam
    const fade=smoothstep(time,.05,.32)-smoothstep(time,.94,1.41)
    strip.uniforms.intensity.value=fade
    for(const {pos,side} of strands){
      for(let i=0;i<=segments;i++){
        const u=i/segments
        const age=time-.56*u
        const angle=7.3*age-1.49+side*.33
        const arc=smoothstep(age,-.18,.48)-smoothstep(age,.47,.89)
        const radius=.56+u*.66+side*.084+.52*smoothstep(age,.78,1.33)
        const height=.14+arc*(.88+.29*side)+.066*Math.sin(2*angle)
        const y=height-rise*(1-.56*smoothstep(time,.86,1.35))
        const width=(.018+.115*Math.sin(Math.PI*u))*(side>0?1:.5)
        const x=radius*Math.sin(angle),z=radius*Math.cos(angle)
        pos.setXYZ(i,x+Math.sin(angle)*width*.5,y+width,z+Math.cos(angle)*width*.5)
        pos.setXYZ(i+segments+1,x-Math.sin(angle)*width*.5,y-width,z-Math.cos(angle)*width*.5)
      }
      pos.needsUpdate=true
    }
    for(let i=0;i<sparks.length;i++){
      const {start,angle,radius,height}=sparks[i]
      const burst=i%2===0
      const life=burst?clamp((time-.955-.33*start)/.63,0,1):clamp((time-start)/.82,0,1)
      const a=angle+(burst?.69:3.71)*life
      const r=radius*(burst?.15+1.11*life:1.18-.54*life)
      const y=burst?.015+height*life:height*life+.06-rise*.63
      const light=Math.sin(life*Math.PI)*(1.2+.62*Math.sin(31*time+angle))
      xyz.setXYZ(i,Math.sin(a)*r,y,Math.cos(a)*r)
      if(i%3)rgb.setXYZ(i,light*.57,light*1.86,light*1.4)
      else rgb.setXYZ(i,light*2.5,light*1.56,light*.71)
    }
    xyz.needsUpdate=rgb.needsUpdate=true
  }
}

function wake(scene,avatar,art) {
  const segments=42, marks=[]
  const positions=new T.BufferAttribute(new Float32Array((segments+1)*2*3),3)
  const mesh=new T.PlaneGeometry(1,1,1,segments)
  mesh.setAttribute('position',positions)
  const material=new T.ShaderMaterial({
    blending:T.AdditiveBlending,depthWrite:false,transparent:true,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{noiseMap:{value:art.noise},power:{value:0},clock:{value:0}},
    vertexShader:`
      varying vec2 tex;
      void main(){tex=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec2 tex;
      uniform sampler2D noiseMap;
      uniform float power, clock;
      void main(){
        float n=texture2D(noiseMap,vec2(tex.x*.67, tex.y*.85-clock*.36)).x;
        float taper=1.-tex.y;
        float d=tex.x-.5+.13*sin(12.*tex.y-clock*4.)*taper;
        float silk=exp(-abs(d)*6.)*.37+exp(-abs(d+.13*taper*sin(9.*tex.y+clock*4.))*52.)*.7;
        float line=exp(-abs(abs(d)-.19-.14*taper*sin(clock*2.+13.*tex.y))*98.);
        float f=(silk+line*.42)*power*smoothstep(.0,.82,tex.y);
        gl_FragColor=vec4(mix(vec3(.22,.59,.53),vec3(1.15,1.46,1.24),n),f*(.38+n*.69));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  const trail=new T.Mesh(mesh,material)
  trail.renderOrder=4
  trail.frustumCulled=false
  scene.add(trail)
  const halo=new T.Sprite(new T.SpriteMaterial({map:art.soft,color:0x90f8dd,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
  halo.position.set(0,-.04,.87)
  halo.scale.setScalar(.78)
  avatar.root.add(halo)
  const anchor=new T.Vector3(),side=new T.Vector3(),edge=new T.Vector3(),tail=new T.Vector3()
  let stamp=0,landingStart=null
  return (t,state)=>{
    const {face,speed}=state
    const flight=state.flight*(state.launch?.trail??1)*(1-smoothstep(state.riding,0,.08))
    trail.visible=halo.visible=flight>.01
    if(!trail.visible){marks.length=0;landingStart=null;return}
    halo.material.opacity=flight*(.43+.12*Math.sin(t*5))
    const forwardX=Math.sin(face),forwardZ=-Math.cos(face)
    anchor.copy(avatar.root.position)
    anchor.y-=.074
    anchor.x-=forwardX*.91
    anchor.z-=forwardZ*.91
    side.set(Math.cos(face),0,Math.sin(face))
    if(!marks.length||t-stamp>=.014) {
      marks.unshift({center:anchor.clone(),side:side.clone(),time:t})
      if(marks.length>segments+2)marks.pop()
      stamp=t
    }
    let index=0
    for(let i=0;i<=segments;i++) {
      const h=i/segments
      const sampleTime=t-h*.58
      while(index+1<marks.length && marks[index+1].time>sampleTime)index++
      const item=marks[index],prev=marks[Math.min(index+1,marks.length-1)]
      const blend=clamp((item.time-sampleTime)/Math.max(.001,item.time-prev.time),0,1)
      const length=h*(3.6-clamp(speed*.14,0,2.1))
      tail.copy(item.center).lerp(prev.center,blend)
      if(i===0)tail.copy(anchor)
      tail.x-=forwardX*length;tail.z-=forwardZ*length
      tail.y+=Math.sin(9*h+t*4)*.118*h-.21*h
      edge.copy(item.side).lerp(prev.side,blend).multiplyScalar(.12+.86*h)
      edge.y=.34*h+.055
      positions.setXYZ(i*2,tail.x-edge.x,tail.y-edge.y,tail.z-edge.z)
      positions.setXYZ(i*2+1,tail.x+edge.x,tail.y+edge.y,tail.z+edge.z)
    }
    positions.needsUpdate=true
    if(state.landing)landingStart??=t
    else landingStart=null
    const intensity=landingStart===null?1:.25+.75*Math.exp(-9*(t-landingStart))
    material.uniforms.power.value=(.24+Math.min(speed*.043,.72))*flight*intensity
    material.uniforms.clock.value=t
  }
}

function skyLanterns(scene,art){
  const rng=random(2861)
  const lanterns=[]
  // Leave the approach to the stone bridge and the flight line above the
  // waterfall open. The closer paper lamps are clustered over the courtyards.
  for(let i=0;i<74;i++){
    const bank=i%2?1:-1
    const x=bank*(9+rng()*35)
    const z=-47+rng()*106
    const y=13+Math.pow(rng(),1.36)*32
    if(x<0&&Math.abs(x+14)<9&&y<31&&z<45)continue
    lanterns.push({x,y,z,size:.61+rng()*.41,phase:rng()*6.28})
  }
  for(const [x,y,z] of [[-5,16,6],[6.5,12,-12],[2.7,13,19],[-6,24,-27],[12,28,-41],[16,44,-64],[-4,50,-68],[-2,33,-13]]){
    lanterns.push({x,y,z,size:.87,phase:rng()*6.28})
  }
  const fade={value:0}
  const profile=[[.17,-.38],[.183,-.35],[.27,.01],[.28,.32],[.24,.38],[0,.41]]
  const paper=new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),10)
  const shell=new T.InstancedMesh(paper,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{fade},
    vertexShader:`
      varying vec2 tex;
      varying float dist;
      void main(){
        vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
        tex=vec2(uv.x,position.y);
        dist=-p.z;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 tex;
      varying float dist;
      uniform float fade;
      void main(){
        float flame=exp(-pow(abs(tex.y+.17)*3.7,2.));
        float seam=smoothstep(.82,.99,cos(tex.x*31.4159))*(1.-smoothstep(.006,.03,fwidth(tex.x)));
        vec3 light=mix(vec3(.94,.19,.038),vec3(3.54,1.49,.29),flame);
        light*=mix(.19,1.,smoothstep(-.37,-.335,tex.y))*(1.-.3*seam);
        float mist=smoothstep(36.,165.,dist);
        gl_FragColor=vec4(light,fade*smoothstep(2.8,6.5,dist)*(1.-.56*mist));
      }`
  }),lanterns.length)
  const halo=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{fade,light:{value:art.soft}},
    vertexShader:`
      varying vec2 tex;
      varying float dist;
      void main(){
        tex=uv;
        vec4 p=modelViewMatrix*instanceMatrix[3];
        dist=-p.z;
        p.xy+=position.xy*length(instanceMatrix[0].xyz)*3.4;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 tex;
      varying float dist;
      uniform sampler2D light;
      uniform float fade;
      void main(){
        float glow=texture2D(light,tex).a*.23*fade*smoothstep(2.8,7.,dist);
        gl_FragColor=vec4(1.,.345,.065,glow);
      }`
  }),lanterns.length)
  shell.frustumCulled=halo.frustumCulled=false
  scene.add(shell,halo)
  const body=new T.Object3D()
  return (t,dark)=>{
    fade.value=smoothstep(dark,.22,.99)
    shell.visible=halo.visible=fade.value>.001
    if(!shell.visible)return
    lanterns.forEach(({x,y,z,size,phase},i)=>{
      const w=t*.19+phase
      body.position.set(x+1.24*Math.sin(w),y+1.89*Math.sin(w*.57+phase),z+.76*Math.sin(.82*w))
      body.rotation.set(.076*Math.sin(2*w),phase+w*.36,.083*Math.cos(w))
      body.scale.setScalar(size)
      body.updateMatrix()
      shell.setMatrixAt(i,body.matrix)
      halo.setMatrixAt(i,body.matrix)
    })
    shell.instanceMatrix.needsUpdate=halo.instanceMatrix.needsUpdate=true
  }
}

// A view-facing veil around each flame. Keep its centre at the lamp so
// that a post, a roof or the reflected shoreline can occlude the light.
export function lampHalos(scene,art,glow,amount,strength){
  const material=new T.ShaderMaterial({
    uniforms:{light:{value:art.soft},amount,strength:{value:strength}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 tex;
      varying float fade;
      void main(){
        tex=uv;
        vec4 v=modelViewMatrix*instanceMatrix[3];
        float size=instanceMatrix[0].x;
        float nearFade=smoothstep(.4*size,1.7*size,-v.z);
        fade=nearFade*(1.-smoothstep(64.,211.,-v.z));
        v.xy+=position.xy*size;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      varying vec2 tex;
      varying float fade;
      uniform sampler2D light;
      uniform float amount;
      uniform float strength;
      void main(){
        float haze=texture2D(light,tex).a;
        gl_FragColor=vec4(vec3(1.,.41,.112),haze*strength*fade*amount);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  return instances(scene,new T.PlaneGeometry(),material,glow,false)
}

function lotusLeaf(){
  const size=512
  const rng=random(7428)
  const pixels=new Uint8ClampedArray(size*size*4)
  for(let i=0;i<size*size;i++){
    const x=(i%size+.5)*2/size-1,y=(Math.floor(i/size)+.5)*2/size-1
    const r=Math.hypot(x,y),a=Math.atan2(y,x)
    const vein=a*7+.16*Math.sin(5*r+3*a)+.37*Math.sin(3*a)
    const rib=Math.abs(Math.sin(vein))
    const fork=Math.sin(39*r-2.9*rib+.8*Math.sin(11*a+8*r))
    const veinlets=Math.exp(-37*fork*fork)*(1-rib*.62)
    const bloom=.084*Math.sin(4*a+3*r)+.054*Math.sin(9*a-7*r)
    const flecks=Math.sin(32*x+1.35*Math.cos(y*29))*Math.cos(33*y+Math.sin(25*x))
    const tone=.63+.078*Math.cos(2*vein)+.108*veinlets+bloom+.049*flecks
      +.31*Math.exp(-rib*rib*188)+.44*Math.exp(-137*r*r)+.08*(rng()-.5)
    const edge=smoothstep(r+.039*flecks,.86,.98)
    pixels.set([211*tone+48*edge,237*tone+16*edge,188*tone+23-19*edge,255],4*i)
  }
  const map=new T.DataTexture(new Uint8Array(pixels.buffer),size,size)
  map.generateMipmaps=true
  map.needsUpdate=true
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.anisotropy=8
  const mat=new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.00086,roughness:.48,side:T.DoubleSide})
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      // The leaf's wax film picks up the sky, but the ribs stay visible
      // when looking almost parallel to the surface into the morning sun.
      vec3 spec=reflectedLight.directSpecular;
      outgoingLight+=spec/(1.+5.*spec)-spec;
      float edge=1.-saturate(dot(normal,normalize(vViewPosition)));
      outgoingLight+=diffuseColor.rgb*(.12+.19*edge)*vec3(.84,1.,.44);
      #if NUM_DIR_LIGHTS > 0
        vec3 sun=directionalLights[0].direction;
        float thin=smoothstep(.12,.81,-dot(normal,sun));
        outgoingLight+=diffuseColor.rgb*directionalLights[0].color*vec3(.15,.126,.052)*thin;
      #endif
      #include <opaque_fragment>
    `)
  }
  return mat
}

function lotusBlade(rings,segments){
  const vertices=[0,0,0],uv=[.5,.5],triangles=[]
  for(let row=1;row<=rings;row++){
    const radius=row/rings
    for(let j=0;j<=segments;j++){
      const spread=.023+.071*radius
      const a=spread+j/segments*(2*Math.PI-2*spread)
      const edge=radius*(.95+.041*Math.sin(5*a)+.034*Math.cos(9*a)-.055*Math.cos(a))
      const fold=.036*Math.sin(a*4+radius)+.028*Math.cos(a*7-.71*radius)
      vertices.push(edge*Math.cos(a),edge*Math.sin(a),radius**1.6*(.072+fold)+.013*Math.cos(14*a)*radius)
      uv.push(.5+.49*radius*Math.cos(a),.5+.49*radius*Math.sin(a))
      if(j===0)continue
      const k=vertices.length/3-1,prev=k-segments-1
      if(row===1)triangles.push(0,k-1,k)
      else triangles.push(prev-1,k-1,k,prev-1,k,prev)
    }
  }
  const shape=new T.BufferGeometry()
  shape.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  shape.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  shape.setIndex(triangles)
  shape.computeVertexNormals()
  return shape
}

function lanterns(scene,art){
  const rng=random(84)
  const pads=[],flowers=[],hearts=[],buoys=[],petals=[],glow=[]
  for(let i=0;i<56;i++){
    const cx=(rng()>.5?1:-1)*(4.3+1.38*rng()),cz=rng()*86-36
    for(let j=0;j<16;j++){
      const x=cx+rng()*1.6-.8,z=cz+rng()*3-1.5
      const r=.08+rng()*.25
      if(Math.abs(x)>5.86||Math.abs(z)<3)continue
      const y=.014+rng()*.033
      const tint=[0x608642,0x799453,0x98a947,0x537958,0x547544][j%5]
      const moored=x>2.94&&z>12.91&&z<21.48
      const padX=moored?5.35+.29*Math.sin(x*7):x
      pads.push([padX,y,z,r,r*.89,r,rng()*6,tint,-Math.PI/2+(rng()-.5)*.12])
      if(rng()>.082)continue
      const scale=.64+1.44*r
      const height=y+.076*scale
      hearts.push([padX,height+.021*scale,z,.036*scale,.029*scale,.036*scale])
      for(let k=0;k<15;k++){
        const a=k*2.399+z,inner=k>=9,spread=(inner?.049:.079)*scale
        flowers.push([padX+spread*Math.sin(a),height+(inner?.029:.003)*scale,z+spread*Math.cos(a),
          .041*scale,(inner?.082:.097)*scale,.019*scale,a,inner?0xffede2:0xf8afa7,inner?.65:1.04])
      }
    }
  }
  for (let i=0;i<99;i++) {
    const cluster=Math.floor(i/5)
    const z=33-cluster*4.63+3.7*rng(),x=1.86*Math.sin(cluster*1.73)+rng()*2.74-1.37
    const r=.14+rng()*.12
    buoys.push([x,.099,z,r*.41,.088,r*.41])
    for(let k=0;k<8;k++){
      const a=k*Math.PI*.25
      petals.push([x+r*.45*Math.sin(a),.066,z+r*.45*Math.cos(a),r*.37,r*.55,r*.13,a,k%2?0xffcfa4:0xffe2bc,.99])
    }
    glow.push([x,.145,z,r*3.68,r*3.68,1])
  }
  // Above the floating pads, a few cupped leaves catch the light at the
  // water stairs. Keep the central path free for boats and drifting lamps.
  const stems=[], raised=[]
  for(const [cx,cz] of [[-4.63,18.67],[-5.03,22.74],[5.1,8.8],[4.68,-14.6],[-4.63,21],[-4.01,22.28],[-4.72,24.52]]){
    for(let j=0;j<11;j++){
      const angle=j*2.4+cz
      const x=cx+.52*Math.cos(angle)*rng(),z=cz+Math.sin(angle)*(1.38*rng())
      const height=.11+(cz>20?1.21:.74)*rng(),r=.18+.2*rng()
      stems.push([x,(height-.06)*.5,z,.01,height+.06,.01])
      raised.push([x,height,z,r,r*.9,r,angle,j%3===1?0x8f9d58:0x5c7946,-1.52+.64*(rng()-.5),.42*(rng()-.5)])
    }
  }
  instances(scene,new T.CylinderGeometry(.79,1,1,5),new T.MeshLambertMaterial({color:0x647842}),stems,false)
  const leaf=lotusLeaf()
  instances(scene,lotusBlade(2,28),leaf,pads,false)
  instances(scene,lotusBlade(5,48),leaf,raised,false)
  const petal=new T.SphereGeometry(1,7,5)
  const p=petal.attributes.position,shades=[]
  for(let i=0;i<p.count;i++){
    const y=p.getY(i)
    p.setXYZ(i,p.getX(i)*(1-.34*y),y,p.getZ(i)*.75-.61*y*y)
    shades.push(.88+.12*y,.92-.29*y,.89-.15*y)
  }
  petal.setAttribute('color',new T.Float32BufferAttribute(shades,3))
  petal.computeVertexNormals()
  instances(scene,petal,new T.MeshLambertMaterial({vertexColors:true}),flowers,false)
  instances(scene,new T.SphereGeometry(1,8,4),new T.MeshLambertMaterial({color:0xe8ac45}),hearts,false)
  const lanternLight=new T.MeshBasicMaterial({color:new T.Color(4.8,2.3,.52)})
  const core=instances(scene,new T.SphereGeometry(1,7,4),lanternLight,buoys,false)
  const lotus=instances(scene,petal,new T.MeshBasicMaterial({color:new T.Color(1.79,.81,.39)}),petals,false)
  const brightness={value:0}
  const paperGlow=lampHalos(scene,art,glow,brightness,.23)
  const lamps=[]
  const breakfast=stalls.find(stall=>stall.id==='bao')
  for(const [x,y,z] of [[-10.11,3.25,breakfast.z-.62],[10.3,3.5,12.7],[-10,3.5,-7.1],[12.7,50,-115.9],[-.53,1.11,1.9]]){
    const lamp=new T.PointLight(0xffaf58,0,11,1.6)
    lamp.position.set(x,y,z);scene.add(lamp);lamps.push(lamp)
  }
  return (t,dark)=>{
    paperGlow.visible=core.visible=lotus.visible=dark>.27
    brightness.value=dark
    for(const mesh of [core,lotus,paperGlow]){
      mesh.position.z=Math.sin(t*.18)*.8
      mesh.position.y=.012*Math.sin(t*1.94)-Math.max(0,.73-dark)*.62
    }
    lamps.forEach((lamp,i)=>{lamp.intensity=(.45+dark*12)*(1+.036*Math.sin(t*3+i))})
  }
}

function motes(scene,avatar) {
  const rng=random(75)
  const p=new T.BufferAttribute(new Float32Array(3*250),3)
  const stars=new T.BufferGeometry()
  stars.setAttribute('position',p)
  const mat=new T.PointsMaterial({size:.084,map:softDisc(2),color:0xffe4a3,transparent:true,opacity:.73,depthWrite:false,blending:T.AdditiveBlending})
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying float pollenFade;\n'+shader.vertexShader.replace('#include <logdepthbuf_vertex>',`
      float range=-mvPosition.z;
      pollenFade=smoothstep(.86,3.7,range);
      gl_PointSize=min(gl_PointSize,scale*.017);
      #include <logdepthbuf_vertex>
    `)
    shader.fragmentShader='varying float pollenFade;\n'+shader.fragmentShader.replace('#include <map_particle_fragment>',`
      #include <map_particle_fragment>
      diffuseColor.a*=pollenFade;
    `)
  }
  const dots=new T.Points(stars,mat)
  dots.frustumCulled=false
  scene.add(dots)
  const pos=avatar.root.position
  const base=Float32Array.from({length:p.count*3},()=>rng()*29)
  const wrap=(value,c)=>value+29*Math.round((c-value)/29)
  let gust=0,lastTime=0
  return (t,dark,bell)=>{
    gust+=(bell?.awe??0)*Math.min(.1,t-lastTime)
    lastTime=t
    // Let the foil in the dragon's slipstream carry the glints above the
    // terrace. Fade the nearby pollen back in as the camera settles.
    mat.opacity=(.54+dark*.41)*(1-.94*(bell?.gaze??0))
    for(let i=0;i<p.count;i++) {
      const x=base[i*3]+t*.32+Math.sin(i+t*.55)*.75
      const y=base[i*3+1]+t*.13+Math.cos(i+t*.7)*.44-gust*1.48
      const z=base[i*3+2]+t*.55-gust*4.68
      p.setXYZ(i,wrap(x,pos.x),wrap(y,pos.y+4),wrap(z,pos.z))
    }
    p.needsUpdate=true
  }
}

// Loose leaves lift off the terrace in two waves. Each leaf rolls in the
// same wind as the traveller's sleeves, revealing its paler underside.
function blownLeaves(scene) {
  const randomLeaf=random(1861)
  const leaves=Array.from({length:78},()=>({
    x:randomLeaf()*18-9, z:randomLeaf()*5+1.6,
    delay:randomLeaf()**2*1.57, lift:.35+randomLeaf()**2*5.54,
    spin:randomLeaf()*6.28, size:.038+randomLeaf()*.096,
    speed:8.6+randomLeaf()*7.6
  }))
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([
    0,0,-.7, -.21,.065,-.12, 0,-.023,.03, .211,.088,-.061, -.12,.215,.65
  ],3))
  geometry.setIndex([0,1,2,0,2,3,1,4,2,2,4,3])
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,
    vertexShader:`
      varying float hue;
      void main() {
        hue=instanceColor.r;
        mat4 pose=modelViewMatrix*instanceMatrix;
        float nearFade=smoothstep(.88,3.26,-pose[3].z);
        gl_Position=projectionMatrix*pose*vec4(position*nearFade,1.);
      }`,
    fragmentShader:`
      varying float hue;
      void main() {
        vec3 leaf=mix(vec3(.024,.018,.008),vec3(.46,.227,.047),hue);
        gl_FragColor=vec4(leaf*(gl_FrontFacing?1.:2.8),1.);
      }`
  })
  const mesh=new T.InstancedMesh(geometry,material,leaves.length)
  const tint=new T.Color()
  for(let i=0;i<leaves.length;i++)mesh.setColorAt(i,tint.setScalar(randomLeaf()**2))
  mesh.frustumCulled=false
  mesh.layers.set(1)
  scene.add(mesh)
  const pose=new T.Object3D()
  return bell=>{
    const t=bell?.time??-1
    const flight=t<15
    const time=t-(flight?10.27:19.35+acrossValley)
    mesh.visible=time>0&&time<3.6
    if(!mesh.visible)return
    let count=0
    const number=flight?34:leaves.length
    for(let i=0;i<number;i++){
      const {x,z,delay,lift,spin,size,speed}=leaves[i]
      const age=time-delay
      if(age<=0||age>2)continue
      const roll=spin+age*8
      const height=(flight?.42:1)*lift*age*(1.24-.48*age)
      const sweep=flight?5.4:1.1
      pose.position.set(hill.x+x+age*sweep+.34*Math.sin(roll),
        hill.y+.09+height,hill.z+12+z-age*speed)
      pose.rotation.set(roll,spin-6.15*age,roll*1.15)
      pose.scale.setScalar(size*smoothstep(age,0,.14)*(1-smoothstep(age,1.44,2)))
      pose.updateMatrix()
      mesh.setMatrixAt(count++,pose.matrix)
    }
    mesh.count=count
    mesh.instanceMatrix.needsUpdate=true
  }
}

function swallows(scene,avatar) {
  const count=7
  const form=[],indices=[],colors=[]
  const ink=new T.Color(0x252936),plume=new T.Color(0x353b47)
  const breast=new T.Color(0xc2b6a5),rufous=new T.Color(0x994735)
  function vertex(x,y,z,color){
    form.push({x,y,z})
    colors.push(color.r,color.g,color.b)
    return form.length-1
  }
  function triangle(a,b,c){indices.push(a,b,c)}
  function stretch(a,b,c,d) {
    triangle(a,b,c)
    triangle(c,b,d)
  }
  // Elliptical body sections, from the beak to the fan of the tail.
  const outline=[[.28,.02,.026,.021],[.234,.066,.074,.022],[.16,.085,.091,.013],
                 [.07,.099,.091,0],[-.084,.074,.07,-.006],[-.205,.032,.021,.018]]
  for(const [z,w,r,h] of outline){
    const start=form.length
    for(let j=0;j<10;j++){
      const a=j*Math.PI*.2
      const color=Math.cos(a)<-.21?(z>.18?rufous:breast):ink
      const i=vertex(w*Math.sin(a),h+r*Math.cos(a),z,color)
      const next=start+(j+1)%10
      if(start)stretch(i,next,i-10,next-10)
    }
  }
  const beak=vertex(0,.014,.345,ink)
  for(let i=0;i<10;i++)triangle(i,(i+1)%10,beak)
  for(const side of [-1,1]){
    let prev
    // The narrow outer feathers sweep back behind the wrist.
    for(const [span,nose,tail,lift] of [[.04,.11,-.135,.016],[.19,.14,-.095,.058],
         [.31,.11,-.073,.071],[.438,.031,-.119,.061],[.565,-.091,-.179,.011],[.687,-.296,-.302,-.04]]){
      const front=vertex(span*side,lift,nose,ink)
      const mid=vertex(span*side,lift+.021,nose*.62+tail*.38,plume)
      const back=vertex(span*side,lift-.008,tail,ink)
      if(prev){
        stretch(...prev.slice(0,2),front,mid)
        stretch(...prev.slice(1),mid,back)
      }
      prev=[front,mid,back]
    }
    const root=vertex(0,.01,-.146,ink),base=vertex(side*.062,.012,-.129,ink)
    const notch=vertex(0,.026,-.271,plume),tip=vertex(side*.183,.07,-.545,ink)
    stretch(root,base,notch,tip)
  }
  const mesh=new T.BufferGeometry(),stride=form.length
  const pos=new T.Float32BufferAttribute(new Float32Array(count*stride*3),3)
  mesh.setAttribute('position',pos)
  mesh.setAttribute('color',new T.Float32BufferAttribute(Array(count).fill(colors).flat(),3))
  mesh.setIndex(Array.from({length:count},(_,i)=>indices.map(j=>j+i*stride)).flat())
  const flock=new T.Mesh(mesh,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}))
  flock.frustumCulled=false
  scene.add(flock)
  return (t,night,bell)=>{
    flock.visible=night<.76
    const hero=avatar.root.position
    const startle=(bell?.time??-1)-emergence
    const scattering=startle>=0&&startle<9
    for(let i=0;i<count;i++){
      const a=.157*t+.2*i
      let x=Math.sin(a)*34+Math.sin(5*i)*3,z=-24+18*Math.cos(a)
      const distance=Math.hypot(x-hero.x,z-hero.z)
      let y=16.5+Math.sin(i*9)*1.84+Math.cos(a*3+i)*1.3+3.1*Math.exp(-distance*distance*.021)
      let h=Math.atan2(34*Math.cos(a),18*Math.sin(a))
      if(scattering){
        // Bank into the clear sky beside the face before the close pass.
        // The upper three swallows catch the updraft a little earlier.
        const upper=i>=4
        const age=startle-.138*i
        const turn=smoothstep(age,2.2,5)
        const rush=1.78*Math.max(0.,age-1.31)**2
        x=hill.x-17+age*(4.89+.25*i)+turn*age*2.2+2.7*Math.cos(i*3.7)+rush
        y=hill.y-8+7.8*age-5.8*turn+2.1*Math.sin(i*8.1+age)
        if(upper){
          x+=12.7+1.61*(i-5)
          y+=6.8
        }
        z=hill.z+57-5.26*age+i*1.13
        h=.87+.43*turn+.21*Math.cos(i+age*1.2)
      }
      const c=Math.cos(h),s=Math.sin(h)
      const beat=(scattering?20:16.2)*t+i*2,bank=.33*Math.sin(a)
      const drive=.41+.36*Math.sin(t*1.6+i)
      for(let j=0;j<stride;j++){
        const v=form[j]
        const reach=Math.abs(v.x)
        const flap=drive*Math.sin(beat-reach*1.86)
        const wing=v.x*(1-.28*flap*flap)
        const lift=v.y+Math.max(0,reach-.082)*flap+wing*bank
        pos.setXYZ(i*stride+j,x+wing*c+v.z*s,y+lift,z+wing*s-v.z*c)
      }
    }
    pos.needsUpdate=true
  }
}

export function atmosphere(scene,art,avatar){
  const trail=wake(scene,avatar,art)
  const call=summon(avatar,art)
  const lotus=lanterns(scene,art)
  const paper=skyLanterns(scene,art)
  const dust=motes(scene,avatar)
  const leaves=blownLeaves(scene)
  const birds=swallows(scene,avatar)
  return (t,night,state)=>{
    trail(t,state)
    call(state.launch)
    lotus(t,night)
    paper(t,night)
    dust(t,night,state.bell)
    leaves(state.bell)
    birds(t,night,state.bell)
  }
}
