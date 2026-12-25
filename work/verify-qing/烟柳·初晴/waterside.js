import * as T from 'three'

// A small irradiance volume lets the paper lanterns light the woodwork and
// ceramics in both the camera and the canal reflection without new lights.
function lanternField(lamps) {
  const width=112, height=32, depth=256
  const step=.42
  const origin=new T.Vector3(-width*step/2,0,-depth*step/2+6.5)
  const pixels=new Uint8Array(width*height*depth)
  for(const [x,y,z,power] of lamps){
    const radius=4.8
    const first=(p,offset)=>Math.max(0,Math.floor((p-offset-radius)/step))
    const last=(p,offset,size)=>Math.min(size,Math.ceil((p-offset+radius)/step))
    const x1=last(x,origin.x,width), y1=last(y,origin.y,height), z1=last(z,origin.z,depth)
    const x0=first(x,origin.x), y0=first(y,origin.y)
    for(let k=first(z,origin.z);k<z1;k++){
      const dz=origin.z+(k+.5)*step-z
      for(let j=y0;j<y1;j++){
        const dy=origin.y+(j+.5)*step-y
        for(let i=x0;i<x1;i++){
          const dx=origin.x+(i+.5)*step-x
          const d2=dx*dx+dy*dy+dz*dz
          if(d2>=radius*radius)continue
          const energy=power*(1-d2/(radius*radius))**2/(1+.84*d2)
          const cell=(k*height+j)*width+i
          pixels[cell]=Math.min(255,pixels[cell]+Math.round(240*energy))
        }
      }
    }
  }
  const light=new T.Data3DTexture(pixels,width,height,depth)
  light.format=T.RedFormat
  light.magFilter=light.minFilter=T.LinearFilter
  light.needsUpdate=true
  const extent=new T.Vector3(width,height,depth).multiplyScalar(step)
  return {light,origin,extent}
}

const finishes={
  wood:`
    float grain=texture2D(map,vMapUv).g;
    float patina=smoothstep(.3,.79,grain*.48+patinaNoise*.61+pores*.16);
    float worn=smoothstep(.42,.93,patina)*smoothstep(.2,.78,pores);
    diffuseColor.rgb*=mix(vec3(.59,.63,.68),vec3(1.06,.99,.87),patina);
    roughnessFactor=mix(.78,.41,worn);
  `,
  stone:`
    float waterline=1.-smoothstep(.18,2.03,site.y+.55*(patinaNoise-.52));
    float moss=waterline*smoothstep(.43,.75,.7*patinaNoise+.38*pores);
    float speck=texture2D(map,vMapUv*2.35).g;
    diffuseColor.rgb*=mix(vec3(.78,.85,.88),vec3(1.25,1.18,1.06),patinaNoise);
    diffuseColor.rgb*=mix(vec3(1.),vec3(.42,.57,.29),moss);
    diffuseColor.rgb*=1.+.29*(speck-.66)-.29*waterline;
    roughnessFactor=.77-.26*waterline-.15*pores;
  `,
  wall:`
    float mould=smoothstep(.45,.81,.77*patinaNoise+.39*pores);
    float low=1.-smoothstep(1.4,3.2,site.y+.63*pores);
    float damp=smoothstep(.28,.88,patinaNoise+low*.27);
    diffuseColor.rgb*=mix(vec3(1.18,1.14,1.05),vec3(.68,.74,.71),.75*damp+.25*mould);
    diffuseColor.rgb*=1.-low*(.21+.3*mould);
  `,
  brick:`
    diffuseColor.rgb*=mix(vec3(.74,.76,.71),vec3(1.12,1.11,1.07),patinaNoise);
    roughnessFactor=.71+.11*pores;
  `,
  roof:`
    float lichen=smoothstep(.58,.92,.66*patinaNoise+.41*pores);
    diffuseColor.rgb*=mix(vec3(.88,.96,1.04),vec3(.92,.98,.71),lichen);
    roughnessFactor=.52+.23*patinaNoise;
  `,
  bronze:`
    float oxide=smoothstep(.59,.91,.43*patinaNoise+.71*pores);
    diffuseColor.rgb*=mix(vec3(1.05,1.,.91),vec3(.32,.82,.68),oxide);
    roughnessFactor=.39+.32*oxide;
  `,
  glaze:'roughnessFactor=.19+.083*pores;'
}

export function finishWaterside(materials, lamps, noise, dark){
  const {light,origin,extent}=lanternField(lamps)
  for(const [name,finish] of Object.entries(finishes)){
    const material=materials[name]
    if(!material)continue
    if(name==='wall'){
      material.bumpMap=material.map
      material.bumpScale=.013
    }
    const previous=material.onBeforeCompile
    material.customProgramCacheKey=()=> 'canal-'+name
    material.onBeforeCompile=function(shader,renderer) {
      previous.call(this,shader,renderer)
      Object.assign(shader.uniforms,{
        rainMarks:{value:noise}, lampField:{value:light},
        lampOrigin:{value:origin}, lampExtent:{value:extent}, moonlight:dark
      })
      // Architecture batches already store their positions in world metres.
      shader.vertexShader='varying vec3 site;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nsite=position;')
      shader.fragmentShader=`
        varying vec3 site;
        uniform sampler2D rainMarks;
        uniform highp sampler3D lampField;
        uniform vec3 lampOrigin,lampExtent;
        uniform float moonlight;
      ` + shader.fragmentShader
        .replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          vec2 wallUV=vec2(site.x-.73*site.z,site.y+.27*site.x+.31*site.z);
          float patinaNoise=texture2D(rainMarks,wallUV*vec2(.135,.071)).r;
          float pores=texture2D(rainMarks,wallUV*1.09).r;
          ${finish}
        `)
        .replace('#include <opaque_fragment>',`
          vec3 actual=normalize(vViewPosition);
          vec3 reflectedSky=inverseTransformDirection(reflect(-actual,normal),viewMatrix);
          float skyBand=smoothstep(-.18,.62,reflectedSky.y);
          float grazing=pow(1.-saturate(dot(normal,actual)),3.);
          float skySheen=1.-material.roughness;
          float softbox=(.0008+.028*grazing*grazing)*skyBand*skySheen;
          vec3 lampUV=(site-lampOrigin)/lampExtent;
          vec3 inside=min(lampUV,1.-lampUV);
          float border=smoothstep(0.,.025,min(min(inside.x,inside.y),inside.z));
          float amber=texture(lampField,lampUV).r*border;
          vec3 bounced=diffuseColor.rgb*vec3(1.,.462,.159)*amber;
          outgoingLight+=bounced*mix(.073,1.39,moonlight)*(.46+.54*amber);
          // Window reveals and west-facing edges pick up warm light from the river.
          vec3 nWorld=inverseTransformDirection(normal,viewMatrix);
          float west=smoothstep(.17,.92,-nWorld.x+.32*nWorld.y);
          float eastBank=smoothstep(4.,6.7,site.x)*(1.-smoothstep(14.,19.,site.x));
          float shaft=texture2D(rainMarks,vec2(site.z-.66*site.y,site.x)*.092).r;
          float sunlit=eastBank*west*smoothstep(.37,.71,shaft+.12*pores)*(1.-moonlight);
          outgoingLight+=sunlit*vec3(1.,.695,.367)*(.97*diffuseColor.rgb+.037*skySheen);
          outgoingLight+=softbox*mix(vec3(.78,.92,1.),vec3(.21,.35,.63),moonlight);
          #include <opaque_fragment>
        `)
    }
  }
}
