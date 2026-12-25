import * as T from 'three'
import {Water} from 'three/examples/jsm/objects/Water.js'
import {random,instances} from './materials.js'
import {waterfall} from './cascade.js'
import {outerMist} from './ranges.js'
import {ground} from './ground.js'

export const sunlight=new T.Vector3(-.192,.465,-1).normalize()
export const skyLight=new T.Vector3(-.154,.34,-1).normalize()

export function clouds(scene,art,clock,moon) {
  // The horizon pass needs the transmittance of all the intervening
  // wisps. Keep it in frame alpha even when their backdrop is the sky.
  const vapourBlend={
    transparent:true,depthWrite:false,blending:T.CustomBlending,
    blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
    blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor
  }
  const vault=new T.Mesh(new T.SphereGeometry(330,64,32),new T.ShaderMaterial({
    uniforms:{paint:{value:art.sky},night:moon,lightDir:{value:skyLight},haze:{value:art.noise}},
    side:T.BackSide,depthWrite:false,
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=clip.xyww;
      }`,
    fragmentShader:`
      uniform sampler2D paint;
      uniform sampler2D haze;
      uniform float night;
      uniform vec3 lightDir;
      varying vec3 ray;
      void main() {
        vec3 dir=normalize(ray);
        float h=asin(dir.y);
        float angle=atan(dir.x,-dir.z);
        vec2 uv=vec2(.412+angle/3.14159265, .124+h*.98);
        vec3 col=textureLod(paint,uv,0.).rgb;
        float rear=smoothstep(1.45,2.28,abs(angle));
        col=mix(col,col*vec3(.75,.83,.94), rear*.83);
        float below=textureLod(haze,vec2(angle/3.14159265,h*3.7),0.).r;
        vec3 cloud=vec3(.276,.32,.359)+vec3(.221,.189,.142)*below;
        col=mix(cloud,col,smoothstep(-.24,.13,h+.058*(below-.5)));
        col=mix(col,vec3(.178,.34,.54),smoothstep(.81,1.30,h));
        float radiance=max(0.,dot(dir,lightDir));
        float solar=pow(radiance,32.)*.41+pow(radiance,225.)*1.95+smoothstep(.99976,.99985,radiance)*6.1;
        float clearAir=smoothstep(.14,.55,h)*(1.-.8*pow(radiance,16.));
        vec3 day=mix(col*1.04,col*vec3(.34,.61,.91),clearAir);
        day+=solar*vec3(1.,.676,.314);
        vec3 dusk=vec3(.014,.041,.09)*(.39+dot(col,vec3(.4,.7,.54)))+vec3(.13,.19,.26)*pow(radiance,250.);
        dusk+=vec3(.041,.063,.095)*exp(-9.*abs(h-.05))*(.54+.46*below);
        dusk+=vec3(1.7,1.96,2.2)*smoothstep(.99977,.99981,radiance);
        gl_FragColor=vec4(mix(day,dusk,night),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  vault.frustumCulled=false
  vault.renderOrder=500
  scene.add(vault)
  const rng=random(124)
  const cloudShapes=[]
  for(let i=0;i<150;i++) {
    const a=rng()*6.28, r=55+rng()*139
    cloudShapes.push([Math.sin(a)*r,8+rng()*23,Math.cos(a)*r,20+rng()*52,7+rng()*18,1,a,0xffffff,0,(rng()-.5)*.33])
  }
  for(let i=0;i<17;i++){
    const x=-51+rng()*106
    cloudShapes.push([x,12+Math.sin(x*.12)*8+rng()*10,-76-rng()*32,14+rng()*30,6+rng()*9,1,rng(),0xffffff,0,(rng()-.5)*.57])
  }
  const fog=new T.ShaderMaterial({
    ...vapourBlend,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{noiseMap:{value:art.noise}, clock, night:moon},
    vertexShader:`
      uniform float clock;
      varying vec2 tex;
      varying float dist;
      varying float coverage;
      void main(){
        vec3 centre=instanceMatrix[3].xyz;
        float basin=1.-smoothstep(55.,134.,length(cameraPosition.xz));
        float low=basin*(1.-smoothstep(6.,33.,cameraPosition.y));
        vec4 p=instanceMatrix*vec4(position,1.);
        p.y=mix(p.y,centre.y*.83+(p.y-centre.y)*.57,low);
        vec3 eye=normalize(cameraPosition-instanceMatrix[3].xyz);
        coverage=smoothstep(.03,.49,abs(dot(eye,instanceMatrix[2].xyz)))*(1.-.39*low);
        tex=uv;
        p.x+=sin(instanceMatrix[3].x+clock*.12)*3.;
        vec4 mv=viewMatrix*p;
        dist=-mv.z;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec2 tex;
      varying float dist;
      varying float coverage;
      uniform sampler2D noiseMap;
      uniform float clock, night;
      void main(){
        float n=texture2D(noiseMap,tex*vec2(1.6,.88)-vec2(clock*.006,clock*.002)).x;
        float p=texture2D(noiseMap,tex*vec2(4.2,2.6)-vec2(clock*.011,clock*.004)).x;
        vec2 uv=tex*2.-1.;
        uv.y+=(n-.65)*.47;
        float f=max(0.,1.-dot(uv,uv));
        float mass=smoothstep(.44,1.16,n*.72+p*.33+f*.24);
        float a=(.033+.29*mass)*f*f*smoothstep(1.,14.,dist)*coverage;
        vec3 day=mix(vec3(.46,.54,.58),vec3(1.14,.957,.712),smoothstep(.2,.9,tex.y+.22*n));
        gl_FragColor=vec4(mix(day,vec3(.082,.137,.193),night),a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const mist=instances(scene,new T.PlaneGeometry(),fog,cloudShapes,false)
  mist.renderOrder=2
  const banks=[]
  for(let i=0;i<116;i++){
    const x=-10-rng()*108,z=-93-rng()*78
    const y=26+6*Math.sin(x*.094)+rng()*6
    banks.push([x,y,z,17+rng()*28,7.8+rng()*13,1])
  }
  for(let i=0;i<16;i++)banks.push([6-rng()*17,27+rng()*8,-96-rng()*14,18,9,1])
  banks.push([15,49,-130,21,13,1],[17,48,-132,18,12,1],[15,51,-132,18,12,1])
  const billows=new T.ShaderMaterial({
    ...vapourBlend,
    uniforms:{haze:{value:art.noise},clock,night:moon},
    vertexShader:`
      varying vec2 tex;
      varying float phase;
      varying float density;
      uniform float clock;
      void main(){
        tex=uv;
        vec4 world=instanceMatrix[3];
        phase=world.x*.31+world.z;
        vec4 eye=viewMatrix*world;
        density=smoothstep(1.,17.,-eye.z);
        vec2 size=vec2(instanceMatrix[0].x,instanceMatrix[1].y);
        float town=(1.-smoothstep(6.,33.,cameraPosition.y))*(1.-smoothstep(56.,118.,length(cameraPosition.xz)));
        size*=mix(vec2(1.),vec2(1.23,.52),town);
        density*=1.-.37*town;
        eye.x+=sin(phase+clock*.095)*1.91;
        eye.xy+=size*position.xy;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec2 tex;
      varying float phase;
      varying float density;
      uniform float clock,night;
      uniform sampler2D haze;
      void main(){
        vec2 q=tex*2.-1.;
        vec2 wind=vec2(.0034,.0011)*clock;
        float n=texture2D(haze,tex*vec2(.81,.64)+phase-wind).r;
        float p=texture2D(haze,tex*vec2(2.21,1.54)-phase-wind*2.3).r;
        float face=max(0.,1.-dot(q,q));
        float shape=smoothstep(.51,1.15,n*.64+p*.34+face*.51);
        float lip=smoothstep(.24,1.04,tex.y*.73+n*.49);
        vec3 light=mix(vec3(.42,.49,.56),vec3(1.26,.99,.654),lip);
        vec3 tint=mix(light,vec3(.045,.073,.145)*(.53+lip*.59),night);
        gl_FragColor=vec4(tint,face*density*(.066+shape*.33));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  outerMist(banks)
  const cloudSea=instances(scene,new T.PlaneGeometry(),billows,banks,false)
  cloudSea.renderOrder=2
}


// One texel per inner terrain vertex, including the exact channel banks.
// The outer range uses double this spacing and interpolates between samples.
function depthChart(){
  const size=1121,half=(size-1)/2
  const pixels=new Uint8ClampedArray(size*size)
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    pixels[j*size+i]=25.5*(ground((i-half)*1.5,(j-half)*1.5)+7)
  }
  const chart=new T.DataTexture(new Uint8Array(pixels.buffer),size,size,T.RedFormat)
  chart.magFilter=chart.minFilter=T.LinearFilter
  chart.needsUpdate=true
  return chart
}

export function river(scene,art,clock,moon) {
  const water=new Water(new T.PlaneGeometry(4100,4100,24,24),{
    textureWidth:1024,textureHeight:640,waterNormals:art.ripples,
    sunDirection:sunlight,sunColor:0xffdead,waterColor:0x365246,
    distortionScale:.39,fog:true
  })
  water.rotation.x=-Math.PI/2
  water.material.uniforms.size.value = 6.85
  water.material.uniforms.bed={value:depthChart()}
  water.material.uniforms.flow={value:art.noise}
  water.material.fragmentShader=water.material.fragmentShader
    .replace('void main()',`
      uniform sampler2D bed, flow;
      void main()`)
    .replace('vec3 outgoingLight = albedo;',`
      vec2 bankUV=worldPosition.xz;
      float level=texture2D(bed,.5+bankUV/(1121.*1.5)).r*10.-7.;
      float slip=texture2D(flow,bankUV*.089+vec2(.01,.036)*time).r;
      float depth=max(0.,-level+.27*(slip-.54));
      float inshore=(1.-smoothstep(.12,4.96,depth))*(1.-smoothstep(96.,263.,distance));
      float sand=smoothstep(.47,.88,slip)*.55+.31;
      float canal=(1.-smoothstep(6.,12.,abs(bankUV.x)))*(1.-smoothstep(42.,60.,abs(bankUV.y)));
      vec3 outgoingLight=albedo+inshore*waterColor*vec3(.37,1.11,.68)*(.26+theta)*sand;
      vec3 channel=reflectionSample*vec3(.91,.77,.62)+vec3(.009,.012,.008)*length(sunColor);
      outgoingLight=mix(outgoingLight,channel,canal*(.67-.41*theta));
      float wash=1.-smoothstep(.08,1.67,depth);
      float ripples=.5+.5*cos(depth*11.4+time*3.73+slip*6.5);
      float edge=wash*smoothstep(.53,.86,slip)*ripples*ripples;
      outgoingLight+=inshore*edge*sunColor*vec3(.034,.066,.075)*(1.-smoothstep(9.,32.,distance));
    `)
    .replace('float rf0 = 0.3;', 'float rf0 = 0.194;')
    .replace('vec3( 1.5, 1.0, 1.5 )','vec3( .51, 1.0, .51 )')
    .replace('sunColor * diffuseLight * 0.3 + scatter','waterColor * (0.47 + theta * 0.64) * (0.72 + diffuseLight)')
    .replace('vec3( 0.1 ) + reflectionSample * 0.9','vec3( .001,.002,.003 ) + reflectionSample * vec3(.79,.84,.81)')
    .replace('reflectionSample * specularLight','specularLight * .24 * getShadowMask()')
    .replace('0.001 + 1.0 / distance','0.006 + 0.71 / max(4., distance)')
  scene.add(water)
  waterfall(scene,art,clock,moon)
  const sun=new T.Color(0xffdbad),moonLight=new T.Color(0x4d6888)
  const dayWater=new T.Color(0x243e39),darkWater=new T.Color(0x101d28)
  return (t,night)=>{
    water.material.uniforms.time.value=t*.31
    water.material.uniforms.sunColor.value.copy(sun).lerp(moonLight,night)
    water.material.uniforms.waterColor.value.copy(dayWater).lerp(darkWater,night)
  }
}
