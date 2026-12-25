import * as T from 'three'
import {clamp, instances, lerp, periodicNoise, random, smoothstep} from './materials.js'
import {crossing,buildBridge,lookout} from './cloudbridge.js'
import {archLevel} from './canal.js'
import {outcrops} from './outcrops.js'
import {buildRanges,seedRanges,rangeHeight,bridgeDeck,lakeBed,courts} from './ranges.js'

const {abs, sin, cos, max, min, sqrt} = Math
const step=1.5, count=281, half=(count-1)/2
const field=new Float32Array(count*count)
export const hill={x:13,z:-121,y:47}
export const citadel={x:35,z:-152,y:66,w:14,d:10}
export const lipX=24.4
export const lipZ=-100.64
export const waterGate={x:lipX+2.1,z:-109.55,y:hill.y}
export const riverTop=1.2
export const overlook={x:-8.9,y:2.55,z:-62.5,w:11,d:7}
export const trailEnd=overlook.z+overlook.d/2
export function pathX(z){
  const progress=clamp((-z-43.5)/(-trailEnd-43.5),0,1)
  return -9-4.45*sin(progress*Math.PI*.765)
}
export function pathY(z){
  return lerp(riverTop,overlook.y,smoothstep(-z,43.5,-trailEnd-.75))
}
export const teaIsle={x:-26,y:5,z:95,w:11,d:10}
export const ferry={start:56.5,end:88,half:1.81,berth:-5.45,boatX:-3.94,boatZ:64.6}
export const ferryX=z=>-9.15-10.21*smoothstep(z,65,88)
export const ferryY=z=>1.242+3.81*smoothstep(z,66,88)
export const pierEdge=z=>z>=61&&z<=67?ferry.berth:ferryX(z)+ferry.half
export function onPier(x,z,pad=0){
  return z>=ferry.start && z<=ferry.end && x>=ferryX(z)-ferry.half+pad && x<=pierEdge(z)-pad
}
export const landings=[
  [13,47,-121,15,13],[49,56,-133,9,8],[-7,37,-123,9,9],
  [-54,26,-63,10,9],[69,32,-58,10,10],[91,43,50,10,10],
  [-68,21,69,9,10],[-102,58,-87,12,12],[teaIsle.x,teaIsle.y,teaIsle.z,teaIsle.w,teaIsle.d],
  [48,11,88,15,11],[-43,3,-8,10,10],
  [-12,31,-98,6.4,6.4],[41,44,-101,6,5.6],[5,53,-152,10,9],
  [-23,28,-108,6.5,6.2],[62,47,-122,6,5.8],
  [citadel.x,citadel.y,citadel.z,citadel.w,citadel.d]
]
const peaks = [
  [13,47,-121,20,22],[48,56,-133,15,15],[-7,35,-123,14,17],
  [-54,26,-63,19,18],[69,32,-58,20,20],[91,43,50,22,20],
  [-68,21,69,18,20],[-102,58,-87,21,18],[-26,5,95,18,18],
  [48,11,88,27,22],[-43,3,-8,18,25],
  [-24,27,-132,11,18],[30,45,-111,11,16],[52,43,-106,10,15],
  [58,66,-133,11,14],[19,60,-142,16,16],[-37,18,-94,16,23],
  [-14,25,-112,13,12],[0,26,-106,8,9],[43,27,-85,11,15],
  [-86,31,16,16,15],[117,54,64,12,17],[-123,62,19,14,22],
  [124,64,-71,15,23],[114,33,112,19,16],[-107,65,74,10,12],
  [5,52,-152,16,15],[35,69,-152,28,26],[51,51,-117,9,10],
  [64,57,-119,8,8],[54,48,-109,9,9],[35,49,-107,6,8],
  [-12,30,-98,9,11],[-21,22,-89,6,9],[-26,30,-125,6,7],
  // The temple sits in a saddle. Narrow, staggered fingers of rock
  // continue east above the tiled roofs instead of a single flat ridge.
  [67,81,-130,5,7.2],[70,77,-125,4.5,7.2],[82,95,-133,10.5,13],
  [87,85,-127,7.6,9.5],[83,71,-115,6,8],[92,76,-126,6,7],
  [74,64,-103,8,10],[60,78,-143,4.8,6.6],
  [78,67,-135,24,26],[65,59,-114,17,14],[97,63,-121,9,13]
]
const rng=random(10)
for(let i=0;i<46;i++) {
  const theta=i*2.4
  const radius=158+rng()*50
  const x=sin(theta)*radius,z=cos(theta)*radius
  const lowPass=z<0&&x<0&&x> -116
  peaks.push([x,17+rng()*(lowPass?17:49),z,12+rng()*20,13+rng()*16])
}

const pinnacles=[
  [62,-139,4.1,6.5,73],[67,-144,3.4,5.7,81],[70,-142,2.3,3.9,72],
  [68,-131,4.6,6.2,66],[73,-133,4.6,5.6,78],[78,-135,6.7,7.3,91],
  [83,-131,7.2,7.5,91],[85,-125,4.7,6.7,82],[88,-132,5.1,6.2,87],
  [92,-127,7.1,6.7,78],[99,-123,6.4,5.3,76],[104,-120,4.2,4.7,64],
  [79,-119,4.2,6.1,71],[69,-113,3.6,7.5,65],[76,-108,3.1,4.1,54]
]

function karst(x,z,value,f) {
  const u=x+.51*sin(z*1.17)+f*1.16
  const v=z+.68*sin(x*1.37)+f*2.5
  for(const [cx,cz,w,d,h] of pinnacles){
    const dx=(u-cx)/w,dz=(v-cz)/d
    if(abs(dx)>2.3||abs(dz)>2.3)continue
    const r=sqrt(dx*dx+dz*dz)
    const plinth=1-smoothstep(r,.87,2.3)
    const column=1-smoothstep(r,.55,1.02)
    const step=1-smoothstep(r,.28,.61)
    value=max(value,(plinth*.64+column*.29+step*.07)*(h+3.5*f))
  }
  return value
}

function gorge(x,z,value,n,f) {
  const split=1-smoothstep(abs(x-8),5.2,11.7)
  const cleft=(1-smoothstep(abs(z+101.8),3.1,6.4))*split
  value=lerp(value,8+n*13+f*9,cleft)
  // The lookout is a separate spur on the near side of the arch.
  const radius=Math.hypot((x-lookout.x)*1.05,z-lookout.z)
  const ridge=radius+f*1.22+n*.64+.51*cos(x*1.7-z*.67)
  if(z> -99.5){
    const shoulder=1-smoothstep(ridge,4.4,7.38)
    const base=1-smoothstep(ridge,5.6,10.1)
    const flat=1-smoothstep(radius,4.6,5.95)
    // Sink the apron into the lake bed. A zero-height skirt would form a
    // second surface coincident with the water all the way out to the cove.
    const rock=(15*base+28.5*shoulder)*(1+.075*f)-2.38*(1-base)**5
    value=lerp(max(value,rock),lookout.y,flat)
  }
  // Leave a notch behind the falling water, and a broken shelf halfway down.
  const width=abs(x-lipX)
  const cut=(1-smoothstep(width,4.2,8.2))*(1-smoothstep(z,-82,-75))
  const head=1-smoothstep(z,-100.5,-99)
  const lip=1-smoothstep(z,-96,-94.5)
  const edge=1-smoothstep(width,2.35,4.5)
  const shelf=lerp(26.35+f*6.3,27.8,edge)
  const face=lerp(lerp(-2,shelf,lip),47,head)
  const bank=max(abs(x-waterGate.x)-5.6,abs(z-waterGate.z)-2.45)
  const apron=lerp(hill.y,value,smoothstep(bank,0,5))
  return lerp(apron,face,cut)
}

function landscape() {
  seedRanges()
  const heights=periodicNoise(count,5,112)
  const detail=periodicNoise(count,28,1352)
  const terraces=[...landings].reverse()
  for(let i=0;i<field.length;i++) {
    const x=((i%count)-half)*step, z=(Math.floor(i/count)-half)*step
    const n=heights[i], f=detail[i]
    const upland=smoothstep(Math.hypot(x*1.22,z),45,166)
    let value=1.5+n*4+f*1.3+upland*(26+n*30+f*8)
    if (z>50) {
      const shore=smoothstep(z,51,82)
      value=lerp(value, -3+3*n+smoothstep(abs(x),40,81)*(9+n*9),shore)
    }
    if (z< -40) {
      const channel=lerp(6,27+6*n,smoothstep(-z,45,70))
      const width=abs(x-10*smoothstep(-z,46,83))
      const hollow=1-smoothstep(width,channel,channel+14)
      value=lerp(value,-2.1+1.6*f,hollow*smoothstep(-z,41,56))
    }
    const alley=1-smoothstep(max(abs(x)-34,-z-43,z-56),0,10)
    value=lerp(value,1.2,alley)
    if(z>=-45 && z<=57 && abs(x)<6) value=-1.8
    if(z<-45||z>57) value=lerp(-1.8,value,smoothstep(abs(x),4,7))
    for(const [cx,h,cz,w,d] of peaks){
      const dx=(x-cx)/w,dz=(z-cz)/d
      if(abs(dx)>1.85||abs(dz)>1.85) continue
      const radius=sqrt(dx*dx+dz*dz)
      const r=radius+n*.18+f*.21+.08*sin(x*.57+z*.31)
      const shoulder=(1-smoothstep(r,.51,1.14))*.53+(1-smoothstep(r,.15,1.64))*.47
      value=max(value,shoulder*(h+f*9+n*8)-1.5)
    }
    if(x< -12&&x> -113&&z< -70)value*=1-.68*smoothstep(-z,78,133)*smoothstep(x,-110,-81)*smoothstep(-x,12,35)
    value=lakeBed(x,z,value)
    if(x>51&&x<116&&z> -160&&z< -96)value=karst(x,z,value,f)
    for(const [cx,h,cz,w,d] of terraces) {
      const distance=max(abs(x-cx)-w,abs(z-cz)-d)
      if(distance>=15)continue
      const fade=cx===13 || cx>=40 && cz< -90 ? 7 : 12
      const edge=distance+max(0,distance*.24)*(f+n+sin(x*.4+z*.2))
      value=lerp(h,value,smoothstep(edge,0,fade))
    }
    // The lower east court's falloff overlaps the upper stair. Reserve a
    // full terrain cell around its bearing surface before blending the cliff.
    const footing=max(abs(x-citadel.x)-citadel.w,abs(z-citadel.z)-citadel.d)
    if(footing<6)value=lerp(citadel.y,value,smoothstep(footing,1,6))
    if(x> -10 && x<38 && z>-117 && z< -74)value=gorge(x,z,value,n,f)
    if(z>=57 && z<95 && x<0 && x> -33){
      // The ferry sits in a sheltered inlet. Keep water under the piles,
      // then let the far bank meet the last few planks at walking height.
      const lane=abs(x-ferryX(z))
      const edge=1-smoothstep(lane,3.4,9.8)
      const bed=lerp(-2.5+f*.58,teaIsle.y,smoothstep(z,79,88))
      const inlet=1-smoothstep(abs(x+6.7),4.3,9.5)
      const cut=max(edge,inlet*(1-smoothstep(z,67,75)))
      value=lerp(value,min(value,bed),cut*smoothstep(z,57,62))
    }
    if(z < -43 && z > -72 && x < 0) {
      const trail=max(abs(x-pathX(z))-2.8,trailEnd-z)
      const court=max(abs(x-overlook.x)-6.6,abs(z-overlook.z)-4.5)
      value=lerp(pathY(z),value,smoothstep(min(trail,court),0,4.8))
    }
    if(z>=-43.5 && z<=57 && abs(x)<32.5)value=abs(x)<6?-1.8:riverTop
    const edge=max(abs(x),abs(z))
    field[i]=edge>172?lerp(value,rangeHeight(x,z),smoothstep(edge,172,209)):value
  }
}

// Same triangulation as the rendered terrain, including the sharp ledges.
export function ground(x,z) {
  if(abs(x)>=210||abs(z)>=210)return rangeHeight(x,z)
  const ax=clamp(x/step+half,0,count-1.001),az=clamp(z/step+half,0,count-1.001)
  const ix=Math.floor(ax), iz=Math.floor(az), u=ax-ix,v=az-iz, a=ix+iz*count
  if(u+v<=1)return field[a]+(field[a+1]-field[a])*u+(field[a+count]-field[a])*v
  return field[a+count+1]+(field[a+count]-field[a+count+1])*(1-u)+(field[a+1]-field[a+count+1])*(1-v)
}

export function surface(x,z) {
  if(max(abs(x),abs(z))>206){
    if(abs(z)>305){
      const deck=bridgeDeck(x,z)
      if(deck>0)return deck
    }
    for(const court of courts){
      if(abs(x-court.x)<=court.dx && abs(z-court.z)<=court.dz)return court.y
    }
    return ground(x,z)
  }
  if(z<=-43.5 && z>=trailEnd && abs(x-pathX(z))<=1.6)return pathY(z)+.048
  if(abs(z-overlook.z)<=overlook.d/2 && abs(x-overlook.x)<=overlook.w/2)return overlook.y+.048
  if(onPier(x,z))return ferryY(z)
  if(x>=-33&&x<=-16 && z>=ferry.end && z<=102)return teaIsle.y+.052
  if(abs(z)<2.3 && abs(x)<10)return archLevel(x)
  if(z< -94 && z> -111 && x>3 && x<14) {
    const span=crossing(x,z)
    if(span)return span.y
  }
  if(abs(x-13)<12.8 && z>-130.7 && z< -109)return 47.04
  if(abs(x)>=6 && abs(x)<=23 && z>=-43 && z<=56)return riverTop
  return ground(x,z)
}

// The stream meanders from the rocks below the temple to the cliff edge.
export function spring(z) {
  const u=clamp((lipZ-z)/7.55,0,1)
  return {center:lipX+(waterGate.x-lipX)*u*u+.54*sin(u*Math.PI),width:4.05-1.62*u+.47*sin(u*6.28)}
}

function terrainMaterial(texture,noise,scans) {
  const m=new T.MeshLambertMaterial({map:texture,vertexColors:true})
  m.onBeforeCompile = s=>{
    const shared='varying vec3 rockPosition; varying vec3 rockNormal;\n'
    s.vertexShader=shared+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n rockPosition = position; rockNormal = normal;')
    s.uniforms.weathering={value:noise}
    s.uniforms.stoneHeight={value:scans.rockHeight}
    s.uniforms.seams={value:scans.rockColour}
    s.uniforms.summit={value:new T.Vector4(citadel.x,citadel.z,citadel.w,citadel.d)}
    s.fragmentShader='uniform vec4 summit; uniform sampler2D weathering,stoneHeight,seams;\n'+shared+s.fragmentShader.replace('#include <map_fragment>',`
      vec3 cliffFace=normalize(cross(dFdx(rockPosition),dFdy(rockPosition)));
      vec3 w = pow(abs(normalize(mix(rockNormal,cliffFace,.68))),vec3(4.0));
      w /= max(.001,w.x+w.y+w.z);
      vec3 pos = rockPosition * .063;
      pos.xz+=.035*sin(pos.zx*3.1+pos.yy*2.6)+.069*sin(pos.xz*2.9+pos.yy);
      pos.y+=.057*cos(pos.x*4.3+pos.z*3.5);
      vec3 stone = texture2D(map, pos.zy).rgb*w.x
                + texture2D(map, pos.xz*.74).rgb*w.y
                + texture2D(map, pos.xy).rgb*w.z;
      vec2 fissureUV=vec2(pos.x-.74*pos.z,.34*pos.y);
      float cut=texture2D(weathering,fissureUV*.34).r;
      float fissure=texture2D(weathering,fissureUV*.78+vec2(.14*cut,.012)).r;
      vec3 strata=texture2D(map,vec2(pos.x+pos.z*.68,pos.y)*.52+cut*.19).rgb;
      float bluff=1.-smoothstep(.34,.79,rockNormal.y);
      // Follow the exposed strata round both sides of the ridge. Blend
      // height before differentiation to avoid a seam in the normal field.
      vec3 rockUV=rockPosition*vec3(.14,.216,.14);
      rockUV.y+=.11*sin(rockUV.z+.38*rockUV.x)+.16*cut;
      float mineral=dot(w,vec3(texture2D(stoneHeight,rockUV.zy).r,
        texture2D(stoneHeight,rockUV.xz).r,texture2D(stoneHeight,rockUV.xy).r));
      vec2 fault=vec2(rockUV.x-rockUV.z*.71,rockUV.y+.23*rockUV.x);
      float quartz=texture2D(seams,fault*.66).r;
      float slate=smoothstep(.014,.151,quartz);
      float rockShade=smoothstep(.21,.82,mineral);
      stone=mix(stone,strata,bluff*(.16+.34*smoothstep(.38,.79,cut)));
      float detail = texture2D(map,(pos.xy+pos.xz)*2.16).r;
      float breaks = texture2D(map,vec2(pos.x+pos.z,pos.y)*.37+vec2(.63,.54)).r;
      float moss = smoothstep(.46,.95,rockNormal.y+breaks*.7);
      float terrace = smoothstep(39.,43.,rockPosition.y) * (1.-smoothstep(2.,5.,distance(rockPosition.xz,vec2(4.5,-91.5))));
      vec2 platform=abs(rockPosition.xz-summit.xy)-summit.zw;
      float foundation=1.-smoothstep(-.6,1.46,max(platform.x,platform.y)+.68*cut);
      terrace=max(terrace,foundation);
      vec3 tint = mix(vec3(.95,1.01,1.04),vec3(.43,.61,.32),max(moss,smoothstep(.14,.35,breaks)*.67)*(1.-terrace));
      vec3 grit = texture2D(map,(rockPosition.xz+rockPosition.yy*.34)*.27).rgb;
      stone=mix(stone,grit,terrace*.72);
      vec3 cliff=stone*tint*(.87+detail*1.42+breaks*1.5+terrace*.33);
      float bed=rockPosition.y+.12*rockPosition.x+fissure*.66+cut*1.65;
      float seam=pow(.5+.5*cos(bed*1.32),7.)*(1.-smoothstep(.3,1.8,fwidth(bed)));
      float lichen=smoothstep(.64,.94,.5*fissure+.5*cut+.27*rockNormal.y);
      float wet=1.-smoothstep(.03,1.93,rockPosition.y-.76*fissure+.32);
      cliff*=mix(vec3(1.),vec3(.65,.79,.79),wet);
      cliff*=mix(vec3(.97,1.,1.04),vec3(.66,.82,.51),lichen*bluff);
      cliff*=1.+bluff*(.33*(fissure-.53)-.12*seam);
      cliff*=mix(vec3(.73,.76,.81),vec3(1.24,1.17,1.09),rockShade);
      cliff*=.931+.47*slate;
      cliff+=vec3(.019,.018,.016)*slate*bluff;
      // On nearly level ground, mineral veins give way to earth, lichen
      // and broken stone. Keep the upright strata on the cliff faces.
      vec2 groundUV=mat2(.81,-.59,.59,.81)*rockPosition.xz;
      float growth=texture2D(weathering,groundUV*.058).r;
      float grain=texture2D(weathering,groundUV*.68).r;
      float cover=smoothstep(.19,.87,.64*growth+.32*grain+.82*grit.r);
      vec3 earth=mix(vec3(.121,.095,.061),vec3(.062,.099,.033),cover);
      earth*=.46+.43*grain+2.2*grit.g+.91*stone.r;
      float turf=smoothstep(.75,.991,rockNormal.y)*(1.-terrace);
      diffuseColor.rgb*=mix(cliff,earth,.87*turf);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      // Use the blended stone heights so the relief crosses projection seams.
      vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
      vec3 right=cross(dy,normal),up=cross(normal,dx);
      float area=dot(dx,right);
      float elevation=dot(stone,vec3(.23,.65,.12))+.073*detail-.028*seam
                     +.173*(mineral-.5)+.044*slate;
      vec3 slope=(dFdx(elevation)*right+dFdy(elevation)*up)*sign(area)/max(1.e-7,abs(area));
      float strength=(.052+.19*bluff)*(1.-.79*smoothstep(23.,110.,vViewPosition.z));
      normal=normalize(normal-strength*slope/(1.+.38*length(slope)));
    `)
  }
  return m
}

function embankment(scene,art) {
  const map=art.stone
  const material = new T.MeshStandardMaterial({
    map, bumpMap:map, bumpScale:.056, roughness:.53, metalness:.041,
    color:0xb1b0a6, vertexColors:true
  })
  material.onBeforeCompile = shader=>{
    shader.uniforms.dampNoise={value:art.noise}
    shader.uniforms.stoneHeight={value:art.scans.rockHeight}
    shader.uniforms.cutStone={value:art.scans.rockFinish}
    shader.fragmentShader='uniform sampler2D dampNoise,stoneHeight,cutStone;\n'+shader.fragmentShader
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      // A pair of longitudinal stone borders flanks the broader walking
      // course. Filter their joints to a pixel as the path recedes.
      float across=10.-abs(vMapUv.x)*5.9;
      float chips=texture2D(dampNoise,vMapUv*4.1).r;
      float line=abs(abs(across-3.28)-1.24+.019*(chips-.5));
      float px=max(.004,fwidth(across));
      float edging=1.-smoothstep(.143-px,.143+px,line);
      float joint=1.-smoothstep(.002,.009+px,abs(line-.143));
      float recess=joint*min(1.,.011/px)*(.29+.48*chips);
      vec3 course=texture2D(map,vMapUv).rgb;
      vec3 strip=texture2D(map,vec2(vMapUv.y*.88,vMapUv.x*1.18)).rgb;
      diffuseColor.rgb*=mix(course,strip*1.25,edging)*(1.-.67*recess);
      float wear=texture2D(dampNoise, vMapUv*1.25).g;
      float grit=texture2D(map,vMapUv.yx*3.9+.21).g;
      float grain=1.-smoothstep(8.,28.,vViewPosition.z);
      vec2 scoreUV=mat2(2.63,.23,-.164,2.51)*vMapUv+.061*chips;
      vec2 roughStone=texture2D(cutStone,scoreUV).rg;
      float relief=texture2D(stoneHeight,scoreUV).r;
      diffuseColor.rgb*=mix(1.,(.76+.43*relief)*(.35+.65*roughStone.r),grain);
      diffuseColor.rgb*=mix(vec3(.86,.894,.84),vec3(1.13,1.1,1.06),wear);
      diffuseColor.rgb*=1.+grain*.22*(grit-.24);
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      float damp = texture2D(map, vMapUv * .19).g;
      float pools = texture2D(map, vMapUv * .64 + vec2(.32, .11)).r;
      float dry=texture2D(map, vMapUv*1.81+vec2(.72,.19)).r;
      float cloud=texture2D(dampNoise,vMapUv*.57).r;
      float wet=smoothstep(.35,.68,cloud+.88*dry-.7*pools+.32*(chips-.5));
      float streak=texture2D(dampNoise,vMapUv*vec2(3.7,9.3)).r;
      float glaze=wet*mix(.55,1.,smoothstep(.18,.75,streak))*(1.-edging*.26);
      diffuseColor.rgb*=.947-.33*wet;
      float polish=grain*((roughStone.g-.56)*.22+.082*(relief-.5));
      roughnessFactor=clamp(.55-.31*glaze+.075*(.56-streak)+.7*(damp-.11)+polish,.236,.715);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec2 slope=vec2(dFdx(relief),dFdy(relief))*.012*grain*(1.-.62*glaze);
      normal=perturbNormalArb(-vViewPosition,normal,slope,faceDirection);
    `).replace('#include <opaque_fragment>',`
      vec3 sun=reflectedLight.directSpecular;
      vec3 fleck=sun*(.203+.56*glaze);
      outgoingLight+=fleck/(1.+.61*fleck)-sun;
      // A wet stone reflects an elongated patch of sky between the eaves.
      // Modulate it by the surface normal and the open width of the street.
      #if NUM_DIR_LIGHTS > 0
        vec3 reflected=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
        vec3 direction=inverseTransformDirection(directionalLights[0].direction,viewMatrix);
        vec2 delta=(reflected.xy-direction.xy)*vec2(5.6,3.8);
        float alignment=exp(-dot(delta,delta))*smoothstep(.5,.85,-reflected.z);
        float gap=smoothstep(.6,1.74,across)*(1.-smoothstep(3.45,5.3,across));
        float openSky=gap*smoothstep(1.,3.55,directionalLights[0].color.r);
        float gloss=.007+.043*glaze*glaze*smoothstep(.33,.74,streak);
        float broken=.43+1.08*smoothstep(.3,.79,wear*.58+chips*.42);
        float skyWindow=smoothstep(.11,.28,reflected.y)*(1.-smoothstep(.48,.72,reflected.y));
        outgoingLight+=vec3(1.,.773,.54)*alignment*openSky*gloss*broken*skyWindow;
        // Light through the spaces between shopfronts travels diagonally
        // across the lane. Both pavement strips share the same world axes.
        vec3 site=cameraPosition-inverseTransformDirection(vViewPosition,viewMatrix)*length(vViewPosition);
        float along=site.z-.69*(site.x+9.);
        float alley=texture2D(dampNoise,vec2(along*.035,.29)).r;
        float opening=smoothstep(.48,.7,alley+.16*(chips-.5));
        float toStall=abs(along-23.48+.86*(wear-.5)+.57*sin(site.x*3.67));
        float gapLight=(1.-smoothstep(1.86,3.73,toStall))*(1.-smoothstep(-6.55,-5.95,site.x));
        float light=max(opening*.086,gapLight)*smoothstep(1.,3.6,directionalLights[0].color.r);
        float facing=smoothstep(.37,.93,-reflected.z);
        float wetLight=(.086+.77*glaze*glaze)*facing*smoothstep(.018,.187,reflected.y);
        float sparkle=smoothstep(.037,.38,course.g+.126*(grit-.15));
        vec3 incident=diffuseColor.rgb*1.66+wetLight*broken*(.15+2.37*sparkle);
        float raindrops=smoothstep(.16,.61,.72*wear+.27*chips);
        float clear=smoothstep(.74,1.6,across)*(1.-smoothstep(4.07,5.21,across));
        outgoingLight+=vec3(1.,.621,.294)*incident*light*clear*(.34+.68*raindrops);
      #endif
      outgoingLight+=reflectedLight.indirectDiffuse*vec3(.12,.17,.17);
      outgoingLight*=1.-.48*recess;
      #include <opaque_fragment>
    `)
  }
  for (const side of [-1,1]) {
    const road = new T.PlaneGeometry(20,100,28,120)
    road.rotateX(-Math.PI/2)
    const {position:p,uv}=road.attributes
    const colors=[]
    for(let i=0;i<p.count;i++) {
      const distance=10+side*p.getX(i)
      const darkness= smoothstep(distance,0,.7)*.23 + smoothstep(distance,4.4,7.6)*.36
      const shade=.38+darkness+smoothstep(distance,0,2.8)*.47-smoothstep(distance,4.7,9)*.98
      const c=max(.24,shade)*(.94+.12*rng())
      colors.push(c,c,c*.995)
      uv.setXY(i,p.getX(i)/5.9,p.getZ(i)/5.9)
    }
    road.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    const strip=new T.Mesh(road,material)
    strip.position.set(16*side,1.206,6.5)
    strip.receiveShadow=true
    scene.add(strip)
  }
  const brick=art.stone.clone()
  brick.repeat.set(14, .62)
  const wallMat=new T.MeshStandardMaterial({map:brick,bumpMap:brick,bumpScale:.067,color:0xbbb9a6})
  wallMat.onBeforeCompile=shader=>{
    shader.uniforms.pores={value:art.noise}
    shader.fragmentShader='uniform sampler2D pores;\n'+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      vec2 face=vMapUv*vec2(7.214,4.758);
      float streak=texture2D(pores,face*vec2(.42,.123)).r;
      float flecks=texture2D(pores,face*1.47).r;
      float height=face.y-1.755+.14*(flecks-.5)+.18*(streak-.5);
      float wet=1.-smoothstep(.08,.91,height);
      float green=smoothstep(.38,.82,streak*.63+flecks*.37)*wet;
      diffuseColor.rgb*=mix(vec3(1.),vec3(.32,.59,.19),green);
      diffuseColor.rgb*=(1.-.41*wet)*(.77+.44*flecks);
      roughnessFactor=.76-.38*wet+.12*green;
    `).replace('#include <opaque_fragment>',`
      // Cool light reflected up from the canal dies away under the coping.
      outgoingLight+=diffuseColor.rgb*vec3(.16,.21,.175)*(.32+wet*.68);
      #include <opaque_fragment>
    `)
  }
  const trim=[]
  for (const side of [-1,1]) {
    const wall=new T.Mesh(new T.BoxGeometry(.2,2.95,101),wallMat)
    wall.position.set(side*6.047,-.28,6.5)
    wall.receiveShadow=true; wall.castShadow=true
    scene.add(wall)
    for(let i=-22; i<29; i++) {
      const shade=rng()>.5?0xb0ac9c:0x89897c
      trim.push([side*6.08,1.124,i*2+1,.36,.17,1.982,0,shade])
      trim.push([side*6.08,1.219,i*2+1,.323,.036,1.953,0,shade])
      trim.push([side*5.977,.47,i*2+1,.19,.106,1.991,0,0x626659])
    }
  }
  instances(scene,new T.BoxGeometry(),new T.MeshLambertMaterial({map:art.stone}),trim)
}

export function buildGround(scene, art) {
  landscape()
  const shape=new T.PlaneGeometry((count-1)*step,(count-1)*step,count-1,count-1)
  shape.rotateX(-Math.PI/2)
  const p=shape.attributes.position, colors=[]
  for (let i=0;i<field.length;i++) {
    const h=field[i], x=p.getX(i), z=p.getZ(i)
    // Tuck the coarse riverbed triangles behind the masonry face.
    if(abs(x)===4.5&&z>=-43.5&&z<=57)p.setX(i,Math.sign(x)*5.97)
    p.setY(i,h)
    const r=.66+.31*sin(x*.12+sin(z*.21))+.12*rng()+.12*cos(z*.32)
    const k=.5+smoothstep(h,-.6,2.5)*.47
    colors.push((r+.23)*k,(r+.23)*k,(r+.20)*k)
  }
  shape.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  shape.computeVertexNormals()
  const mountains =new T.Mesh(shape,terrainMaterial(art.cliff,art.noise,art.scans))
  mountains.receiveShadow=true
  scene.add(mountains)
  buildRanges(scene,mountains.material)
  outcrops(scene,mountains.material,art,ground,lipX,spring)
  buildBridge(scene,art)
  embankment(scene,art)
  return mountains
}
