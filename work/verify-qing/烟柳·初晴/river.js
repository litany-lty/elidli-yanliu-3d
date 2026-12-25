import * as T from 'three'
import {Water} from 'three/examples/jsm/objects/Water.js'
import {random,instances} from './materials.js'
import {waterfall} from './cascade.js'
import {outerMist} from './ranges.js'
import {ground} from './ground.js'

export const sunlight=new T.Vector3(-.208,.399,-1).normalize()
export const skyLight=new T.Vector3(-.155,.395,-1).normalize()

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
        vec2 veilUV=dir.xz/(.33+max(.01,dir.y));
        float vapour=texture2D(haze,veilUV*.47).r;
        float wisp=texture2D(haze,veilUV*1.95+vapour*.042).r;
        float cover=smoothstep(.39,.712,vapour*.72+wisp*.28)*smoothstep(.06,.49,h);
        float clearBlue=smoothstep(.16,.47,h)*(1.-smoothstep(.77,.971,radiance));
        day=mix(day,vec3(.26,.409,.595),.88*clearBlue);
        float silver=smoothstep(.42,.64,vapour)*(1.-smoothstep(.64,.735,vapour));
        day=mix(day,vec3(.73,.738,.757)+vec3(.52,.4,.29)*silver,cover*.54*(1.-.78*clearBlue));
        day*=mix(vec3(1.),vec3(1.059,.718,.536),pow(radiance,7.));
        // A higher bank of cumulus rises behind the saddle. Use the same
        // angular coordinates for both the camera and its water reflection.
        vec2 cell=vec2(angle*1.39,h*1.78);
        float lobes=texture2D(haze,cell*.64+.32).r;
        float curl=texture2D(haze,cell*2.21+.074*lobes).r;
        float fray=texture2D(haze,cell*6.19-.135*curl).r;
        float layer=lobes*.46+curl*.27+fray*.12+.15*wisp;
        float mass=layer-1.1*(h-.411)-.71*abs(angle+.106);
        float rim=smoothstep(.32,.48,mass)*(1.-smoothstep(.47,.62,mass));
        float body=smoothstep(.37,.57,mass)*smoothstep(.14,.34,h);
        vec3 cloudTone=vec3(.56,.432,.346)*(.68+.48*curl+.34*fray);
        cloudTone+=vec3(1.08,.801,.562)*(.21+rim*.83)*pow(radiance,12.);
        day=mix(day,cloudTone,.94*body);
        day+=solar*vec3(1.,.662,.355)*(1.-.51*cover)*(1.-.37*body);
        vec3 dusk=vec3(.015,.032,.052)*(.39+dot(col,vec3(.4,.7,.54)))+vec3(.062,.082,.109)*pow(radiance,250.);
        dusk+=vec3(.041,.063,.095)*exp(-9.*abs(h-.05))*(.54+.46*below);
        dusk+=vec3(.54,.71,.85)*smoothstep(.99977,.99981,radiance);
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
  banks.push([36,28,-92,16,8,1],[44,31,-95,22,9,1],[51,34,-86,13,12,1],
    [54,33,-82,16,8,1],[63,35,-80,21,14,1],[67,38,-88,20,9,1],
    [73,40,-91,16,11,1],[89,38,-88,24,9,1])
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
        q.y+=.83*(n-.5)+.48*(p-.5)-q.x*.25;
        float face=max(0.,1.-dot(q,q));
        float fray=texture2D(haze,tex*vec2(4.8,2.54)+phase-wind*3.17).r;
        float shape=smoothstep(.49,1.14,n*.59+p*.31+fray*.18+face*.46);
        float lip=smoothstep(.22,1.03,tex.y*.77+n*.38+.18*fray);
        vec3 light=mix(vec3(.32,.415,.485),vec3(1.31,1.028,.71),lip);
        vec3 tint=mix(light,vec3(.045,.073,.145)*(.53+lip*.59),night);
        gl_FragColor=vec4(tint,face*density*(.042+shape*.348));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  outerMist(banks)
  const cloudSea=instances(scene,new T.PlaneGeometry(),billows,banks,false)
  cloudSea.renderOrder=2
}


// One ground sample serves both the shallows and the distant landscape.
// March away from the sun. Each row inherits the previous ridge silhouette,
// shifted sideways by the solar azimuth and lowered by the ray slope.
export function terrainChart(){
  const size=1121,half=(size-1)/2
  const pixels=new Uint8ClampedArray(size*size*2)
  const skyline=new Float32Array(size).fill(-8)
  const drift=sunlight.x/sunlight.z
  const drop=1.5*sunlight.y/-sunlight.z
  for(let j=0;j<size;j++){
    let previous=skyline[0]
    for(let i=0;i<size;i++){
      const height=ground((i-half)*1.5,(j-half)*1.5)
      const shade=skyline[i]+drift*(previous-skyline[i])-drop
      previous=skyline[i]
      skyline[i]=Math.max(height,shade)
      const index=2*(j*size+i)
      pixels[index]=25.5*(height+7)
      pixels[index+1]=(skyline[i]+8)*1.25
    }
  }
  const chart=new T.DataTexture(new Uint8Array(pixels.buffer),size,size,T.RGFormat)
  chart.unpackAlignment=1
  chart.magFilter=chart.minFilter=T.LinearFilter
  chart.needsUpdate=true
  return chart
}

export function river(scene,art,clock,moon) {
  const water=new Water(new T.PlaneGeometry(4100,4100,24,24),{
    textureWidth:1280,textureHeight:720,waterNormals:art.ripples,
    sunDirection:sunlight,sunColor:0xffdead,waterColor:0x365246,
    distortionScale:.39,fog:true
  })
  water.rotation.x=-Math.PI/2
  water.material.uniforms.size.value = 6.85
  water.material.uniforms.bed={value:art.terrainChart}
  water.material.uniforms.flow={value:art.noise}
  water.material.uniforms.night=moon
  water.material.fragmentShader=water.material.fragmentShader
    .replace('void main()',`
      uniform sampler2D bed, flow;
      uniform float night;

      // Short capillary waves run across the prevailing current. As they
      // recede, remove the wavelengths smaller than a screen pixel.
      vec2 windRipples(vec2 p, float t) {
        vec2 phase=vec2(p.y+.21*p.x,p.y-.37*p.x)*vec2(14.6,28.3);
        vec2 weight=1.-smoothstep(vec2(.65),vec2(3.25),fwidth(phase));
        float eddy=texture2D(flow,p*.063+vec2(.011,-.014)*t).r;
        vec2 wave=weight*cos(phase+vec2(4.3,-6.1)*t+vec2(6.,11.)*eddy);
        return vec2(.47*wave.x-.32*wave.y,wave.x+.68*wave.y)*(.011+.024*eddy);
      }
      // Drops fall from the overhanging willows. Each impact disturbs
      // reflection normals, so the rings take on the colour of the sky.
      vec2 droplets(vec2 p,float t,float width){
        vec2 cell=floor(p/2.);
        float phase=fract(dot(cell,vec2(.3157,.7934)))+t*.77;
        vec2 seed=fract(cell*vec2(.62,.38)+floor(phase)*vec2(.417,.713));
        vec2 offset=p-2.*cell-.74-.52*seed;
        float age=fract(phase);
        float r=length(offset);
        float wave=r-.79*age;
        float crest=exp(-84.*wave*wave)*sin(56.*wave);
        float envelope=smoothstep(0.,.075,age)*(1.-smoothstep(.23,.96,age));
        float visible=1.-smoothstep(.013,.063,width);
        return offset/max(.04,r)*crest*envelope*visible;
      }
      void main()`)
    .replace('vec3 diffuseLight = vec3(0.0);',`
      vec2 bankUV=worldPosition.xz;
      float canal=(1.-smoothstep(6.,12.,abs(bankUV.x)))*(1.-smoothstep(42.,60.,abs(bankUV.y)));
      surfaceNormal.xz*=mix(.84,.89,canal);
      surfaceNormal.xz+=windRipples(bankUV,time)*.64;
      float willow=canal*smoothstep(2.6,4.7,abs(bankUV.x));
      float footprint=length(fwidth(bankUV));
      if(willow>0.&&footprint<.063)surfaceNormal.xz+=droplets(bankUV,time,footprint)*willow*.142;
      surfaceNormal=normalize(surfaceNormal);
      vec3 diffuseLight = vec3(0.0);`)
    .replace('vec3 reflectionSample =',`
      distortion*=mix(vec2(1.),vec2(.73,1.44),canal);
      vec3 reflectionSample =`)
    .replace('vec3 outgoingLight = albedo;',`
      float level=texture2D(bed,.5+bankUV/(1121.*1.5)).r*10.-7.;
      float slip=texture2D(flow,bankUV*.089+vec2(.01,.036)*time).r;
      float depth=max(0.,-level+.27*(slip-.54));
      float inshore=(1.-smoothstep(.12,4.96,depth))*(1.-smoothstep(96.,263.,distance));
      float sand=smoothstep(.47,.88,slip)*.55+.31;
      vec3 outgoingLight=albedo+inshore*waterColor*vec3(.37,1.11,.68)*(.26+theta)*sand;
      float shore=1.-smoothstep(3.8,6.2,abs(bankUV.x));
      float gap=smoothstep(1.5,5.7,abs(bankUV.y));
      float openWater=shore*gap;
      vec3 jade=mix(vec3(.045,.054,.035),vec3(.002,.006,.01),night);
      vec3 channel=reflectionSample*vec3(1.04,.898,.787)+jade*(.38+.64*openWater)*(.66+.42*slip);
      outgoingLight=mix(outgoingLight,channel,canal*(.77-.46*theta));
      outgoingLight*=1.-canal*(1.-openWater)*(.23-.11*night);
      outgoingLight*=1.-canal*(1.-night)*.213;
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
    .replace('0.001 + 1.0 / distance','0.008 + 0.73 / max(4., distance)')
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
