import * as T from 'three'
import {hill} from './ground.js'
import {strikerMaterials} from './town.js'
import {lerp,smoothstep} from './materials.js'
import {impact,emergence,nightfall,roarStart,acrossValley} from './ritual.js'
import {createDragon} from './dragon.js'
import stormURL from './art/storm.webp'
import heavenURL from './art/heaven.webp'

function mallet(scene,art){
  const mount=new T.Group()
  mount.position.set(hill.x,hill.y+5.38,hill.z+2.95)
  scene.add(mount)
  const {wood,bronze,rope}=strikerMaterials()
  const drop=3.96
  function cylinder(material,radius,length,z,vertical=false){
    const piece=new T.Mesh(new T.CylinderGeometry(radius,radius,length,vertical?10:36),material)
    piece.position.set(0,vertical?-drop*.5:-drop,z)
    if(!vertical)piece.rotation.x=Math.PI/2
    piece.castShadow=piece.receiveShadow=true
    mount.add(piece)
    return piece
  }
  const trunk=cylinder(wood,.147,2.1,0)
  const uv=trunk.geometry.attributes.uv
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*.66,uv.getY(i)*1.45)
  for(const side of [-1,1]){
    cylinder(bronze,.155,.086,.958*side)
    cylinder(bronze,.151,.024,.847*side)
    cylinder(bronze,.15,.02,.146*side)
    for(let i=0;i<10;i++){
      const angle=i*Math.PI/5
      const rivet=new T.Mesh(new T.SphereGeometry(.011,8,5),bronze)
      rivet.position.set(.155*Math.cos(angle),-drop+.155*Math.sin(angle),.958*side)
      mount.add(rivet)
    }
    cylinder(rope,.026,drop,.644*side,true)
    for(let i=-2;i<=2;i++)cylinder(rope,.163,.029,side*.644+i*.034)
  }
  const spark=new T.Sprite(new T.SpriteMaterial({map:art.soft,color:0xffe6ab,blending:T.AdditiveBlending,depthWrite:false}))
  spark.position.set(hill.x-.24,hill.y+1.52,hill.z+1.73)
  spark.scale.setScalar(1.69)
  scene.add(spark)
  const lantern=new T.PointLight(0xffdfaa,4.2,6.5,1.75)
  lantern.position.set(hill.x-1.33,hill.y+2.46,hill.z+2.88)
  scene.add(lantern)
  const waves=[0,.34,.73].map(delay=>{
    const mesh=new T.Mesh(new T.RingGeometry(.984,1,160),new T.MeshBasicMaterial({
      color:0xe8dcb3,transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending
    }))
    mesh.position.set(hill.x,hill.y+1.42,hill.z)
    mesh.rotation.x=-Math.PI/2
    scene.add(mesh)
    return {mesh,delay}
  })
  return b=>{
    const age=(b?.time??0)-impact
    if(age<0)mount.rotation.x=b?.draw?-.053*b.draw+.097*b.push:0
    else mount.rotation.x=.097*Math.cos(6.45*age)*Math.exp(-1.34*age)
    spark.visible=age>0&&age<1.32
    spark.material.opacity=spark.visible?Math.exp(-4.1*age)*.94:0
    const glow=b?.gust??0
    const warmPass=b?smoothstep(b.time,8.24,9.67)-smoothstep(b.time,9.67,10.84):0
    lantern.position.z=hill.z+2.88+10.83*(b?.valley??0)
    lantern.intensity=4.2+spark.material.opacity*24+glow*47+warmPass*17
    for(const {mesh,delay} of waves){
      const s=age-delay
      mesh.visible=s>0&&s<1.57
      if(!mesh.visible)continue
      mesh.scale.setScalar(1.56+s*6.7)
      mesh.material.opacity=.33*Math.exp(-2.65*s)
    }
  }
}

// Place cloud banks at distinct depths so the head, coils and trailing tail
// can alternately pierce the mist as they pass the player.
const vertex=`
  uniform float distanceToEye;
  varying vec2 coord;
  void main(){
    coord=uv;
    vec4 plane=projectionMatrix*vec4(0.,0.,-distanceToEye,1.);
    gl_Position=vec4(position.xy*plane.w,plane.zw);
  }`
// The leading pressure front and its slower return through the vapour.
// Sample a different depth through the same disturbance for each cloud bank.
const air=`
  uniform vec2 voice,source;
  uniform float hush,callAge;
  // In the wake of each lit lip the cloud folds back into shadow. The
  // smaller second crest rises later and breaks on the opposite bank.
  vec3 wake(vec2 p,float age,float curl){
    if(age<0.||age>3.55)return vec3(0.);
    float span=length(p*vec2(.82,1.16));
    float reach=span+.126*p.x-.063*p.y;
    float first=.69*age-reach+.156*curl;
    float echo=.56*(age-1.08)-span+.069*p.x-.098*curl;
    float fade=smoothstep(.015,.25,age)*(1.-smoothstep(1.43,3.55,age));
    vec3 d=vec3(first,echo,first-.138);
    return fade*smoothstep(.04,.16,span)*exp(-vec3(98.,119.,46.)*d*d);
  }
  // The two shoulders of the pressure front shear against the slower
  // upper bank. Backtrace the cloud coordinates around the rolling tips.
  vec2 billowAt(vec2 p,float age,float shear){
    if(age<=0.||age>=2.94)return vec2(0.);
    float side=sign(p.x);
    float gust=smoothstep(.0,.94,age);
    float release=1.-smoothstep(1.03,2.94,age);
    vec2 centre=vec2(side*(.192+.225*gust+.058*age),.059+.061*side+.072*age);
    vec2 v=p-centre;
    float roll=exp(-dot(v,v*vec2(27.,36.)))*(1.51+.286*side+.64*shear)*gust*release;
    float angle=side*roll*smoothstep(.04,.31,abs(p.x));
    vec2 swirl=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*v;
    return swirl-v;
  }`
const sky=air+`
  varying vec2 coord;
  uniform sampler2D storm,heaven,haze,paint;
  uniform float aspect,clock,coverage,radiance,flash,tilt,moon;
  uniform float eclipse,call;
  void main(){
    vec2 p=coord-.5;
    vec2 uv=.5+p*vec2(min(1.,aspect*.5625),min(1.,1.7778/aspect));
    float t=clock;
    float drift=sin(.152*t-.43);
    vec2 wind=vec2(.082*drift,.014*cos(t*.18)-tilt);
    float f=texture2D(haze,uv*1.36+wind*1.32).r-.5;
    float g=texture2D(haze,uv*2.8-vec2(t*.016,.021*t)).r-.5;
    vec2 eddy=vec2(f,g)*.029;
    vec2 away=(p-voice)*vec2(aspect,1.);
    vec2 windward=(p-source)*vec2(aspect,1.);
    vec3 pulse=wake(windward,callAge,f+.54*g);
    vec2 swirl=billowAt(windward,callAge,f);
    eddy+=(.86*swirl-windward*(.083*pulse.x-.051*pulse.y))*vec2(1./aspect,1.);
    vec2 fromSun=vec2(p.x*aspect+.245,p.y-.324);
    float radius=length(fromSun);
    vec2 stormUV=.5+(uv-.5)*(.83+.083*sin(.36*t))+eddy+wind;
    vec3 dark=texture2D(storm,stormUV).rgb;
    float light=dot(dark,vec3(.26,.65,.09));
    dark=vec3(.008,.014,.016)+vec3(.38,.45,.46)*min(.46,light)*(.87+f*.5);
    vec2 base=.5+(uv-.5)*(.84+.026*sin(t*.45))+.44*wind+eddy;
    vec3 pearl=texture2D(heaven,base).rgb;
    float value=dot(pearl,vec3(.3,.59,.11));
    float fire=smoothstep(.1,.46,value+.18*f-.095*g);
    vec3 white=mix(vec3(.034,.057,.086),vec3(1.28,1.23,1.09),smoothstep(.073,.71,value));
    vec3 gold=pearl*vec3(1.14,.88,.56)+fire*vec3(.44,.147,.003);
    vec3 lit=mix(gold,white,smoothstep(-.21,.24,g+f*.45+.14-.37*fire)*.96);
    lit=mix(lit,pearl*vec3(.71,.87,1.06),.29);
    float passage=smoothstep(6.28,9.,clock)-smoothstep(25.4,28.99,clock);
    float trough=1.-smoothstep(.12,.84,length(p*vec2(1.45,1.11))+.34*f-.2*g);
    lit*=mix(.81,.16,passage*trough);
    lit+=passage*trough*vec3(.014,.029,.032);
    // Carry the painted valley sky through the opening between cloud banks.
    vec3 valley=texture2D(paint,vec2(.5+.54*p.x,.44+.47*p.y)+wind*.41+eddy*.38).rgb;
    float skylight=dot(lit,vec3(.23,.69,.08));
    vec3 ink=vec3(.018,.037,.043)+vec3(.87,.915,.82)*skylight;
    lit=mix(lit,ink,.31);
    lit=mix(lit,valley*vec3(.83,.88,.89),(.088+.052*f)*(.8+.2*passage));
    // A blue-green hollow in the upper bank frames the ivory mane. Keep the
    // opening over the mountains light, like bare silk between ink washes.
    float bank=smoothstep(-.19,.29,p.y+.13*f-.092*g-.145*p.x);
    float breakLight=smoothstep(.25,.74,value+f*.21-.23*p.x);
    vec3 shadow=vec3(.016,.04,.049)+lit*vec3(.227,.392,.44);
    lit=mix(lit,shadow,passage*bank*(.95-.68*breakLight));
    float horizon=1.-smoothstep(-.225,.032,p.y+.12*f+.045*g);
    lit=mix(lit,vec3(.69,.643,.50)+.13*valley,passage*horizon*.58);
    lit*=mix(vec3(1.),vec3(.74,.8,.96),moon);
    dark*=mix(vec3(1.),vec3(.32,.43,.62),moon);
    float front=1.-smoothstep(radiance*2.-.25,radiance*2.+.02,radius+f*.21+.12*g);
    vec3 color=mix(dark,lit,front);
    float shaft=abs(fromSun.x+fromSun.y*.32);
    float taper=.12+max(0.,.86-coord.y);
    float stripes=.38+.62*texture2D(haze,vec2(shaft*4./taper,.122+t*.024)).r;
    float ray=exp(-shaft*11./taper)*stripes;
    float thin=exp(-shaft*81./taper);
    float flare=exp(-radius*7.);
    vec3 sun=vec3(1.,.662,.283);
    color+=sun*(flash*(1.93*ray+2.48*thin*(1.-call)+3.*flare)+front*(.056*ray+.24*flare));
    color+=sun*flash*.069*exp(-shaft*4.);
    color*=mix(vec3(1.),vec3(.32,.388,.47),eclipse);
    // A cooler pocket of cloud separates the white mane from the sun.
    float turn=smoothstep(16.9,18.7,t)-smoothstep(23.,25.1,t);
    float first=smoothstep(7.48,9.36,t)-smoothstep(10.2,11.3,t);
    vec2 hollow=away-vec2(.012,.069);
    float pocket=1.-smoothstep(.112,.536,length(hollow)+.128*f+.12*g);
    float cool=clamp((turn+.87*first)*pocket,0.,1.);
    color=mix(color,color*vec3(.093,.222,.29)+vec3(.006,.024,.035),cool);
    float below=length(vec2(aspect*(p.x-.056),p.y-.053));
    color+=vec3(1.,.633,.245)*call*exp(-below*7.7)*(.052+.077*fire);
    float fold=smoothstep(.19,.59,fire+.14*g)*(1.-smoothstep(.44,.92,value));
    color*=mix(vec3(1.),vec3(.39,.56,.68),hush);
    color*=mix(vec3(1.),vec3(.25,.54,.64),pulse.z);
    color+=vec3(1.,.58,.18)*(.39*pulse.x+.23*pulse.y+1.08*length(swirl))*(.056+fold);
    float opening=smoothstep(.24,.92,callAge)-smoothstep(2.16,3.67,callAge);
    float gap=1.-smoothstep(.18,.68,length(windward*vec2(.84,1.2))+.21*f-.13*g);
    color=mix(color,vec3(.009,.027,.04)+color*vec3(.14,.33,.49),opening*gap);
    gl_FragColor=vec4(color,coverage);
  }`

// Keep the tree-lined ridges between the traveller and the retreating
// dragon. The painted peaks share the original valley's horizon texture.
const ridge=`
  varying vec2 coord;
  uniform sampler2D paint,haze;
  uniform float aspect,strength,call,front,clock,moon,eclipse;
  uniform vec4 shape;
  void main(){
    float x=(coord.x-.5)*min(1.12,aspect*.5625);
    float y=coord.y-.009*front;
    if(y>.495)discard;
    // Pull two overlapping ranges from different stretches of the town's
    // panorama. Drifting horizontal fog reveals the bases in narrow bands.
    vec2 uv=shape.xy+vec2(x,y)*shape.zw;
    vec3 rock=texture2D(paint,uv).rgb;
    float l=dot(rock,vec3(.21,.72,.07));
    float peaks=(1.-smoothstep(.164,.318,l))*(1.-smoothstep(.238,.267,uv.y));
    float nearBank=step(0.,shape.z);
    vec2 drift=vec2(1.14*x+.009*clock,4.9*y+.29*shape.x);
    float wisp=texture2D(haze,drift).r-.5;
    float valley=smoothstep(.108,.208,uv.y+.025*wisp);
    float strengthInk=mix(.64,.96,nearBank)*valley;
    vec3 stone=vec3(.012,.031,.033)+rock*vec3(.39,.56,.56);
    vec3 fog=vec3(.348,.413,.387)+vec3(.14,.066,.008)*(1.-x+call);
    vec3 tint=mix(fog,stone,strengthInk);
    tint*=mix(vec3(1.),vec3(.37,.48,.55),eclipse);
    tint*=mix(vec3(1.),vec3(.33,.47,.63),moon);
    float cover=peaks*smoothstep(.063,.152,uv.y+.033*wisp);
    gl_FragColor=vec4(tint,strength*cover);
  }`
const spillCount=6
const cloud=air+`
  varying vec2 coord;
  uniform sampler2D vapour,haze;
  uniform vec4 spill[${spillCount}];
  uniform float clock,strength,radiance,aspect,flash,tilt,moon;
  uniform float eclipse,call,front,distanceToEye,travelTime;
  uniform vec4 shape;
  void main(){
    vec2 p=(coord-.5)*vec2(min(1.,aspect*.5625),1.);
    float f=texture2D(haze,p*1.25+vec2(.018*clock,.21*shape.x)).r-.5;
    float ribbon=1.-smoothstep(.26,.44,abs(shape.w));
    float drift=texture2D(haze,p*vec2(.74,1.62)-vec2(clock*.014,0.)).r-.5;
    vec2 uv=.5+(p-shape.xy)/shape.zw+vec2(.012*f,.036*f-tilt+.31*drift*ribbon);
    vec2 away=(coord-.5-voice)*vec2(aspect,1.);
    vec2 windward=(coord-.5-source)*vec2(aspect,1.);
    float nearBank=1.-smoothstep(33.,301.,distanceToEye);
    float age=callAge-travelTime*nearBank;
    vec3 pulse=wake(windward,age,f-.72*drift);
    float pressure=pulse.x+.53*pulse.y;
    vec2 offset=windward*vec2(min(1./aspect,.5625),1.);
    vec2 roll=vec2(-offset.y,offset.x)*(.14*f+.11*drift);
    uv-=(offset*(.166*pulse.x-.087*pulse.y+.1*front)+roll*pressure)/shape.zw;
    vec2 swirl=billowAt(windward,age-.08*ribbon,f-drift);
    uv+=swirl*vec2(min(1./aspect,.5625),1.)*(.87-.56*ribbon)/shape.zw;
    if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)discard;
    vec4 tex=texture2D(vapour,uv);
    float l=dot(tex.rgb,vec3(.23,.68,.09));
    vec3 slate=vec3(.021,.033,.04)+vec3(.19,.26,.31)*l;
    vec3 pearl=mix(vec3(.057,.099,.108),vec3(1.03,.99,.877),smoothstep(.037,.79,l));
    vec3 color=mix(slate,mix(pearl,tex.rgb*vec3(1.29,1.06,.78),.29),radiance);
    float upper=smoothstep(.43,.97,coord.y+.16*f);
    float behind=smoothstep(6.83,9.1,clock)-smoothstep(24.9,28.7,clock);
    color*=mix(vec3(1.),vec3(.33,.485,.55),behind*upper*(1.-.64*l));
    color*=mix(vec3(1.),mix(vec3(.32,.43,.62),vec3(.69,.78,.93),radiance),moon);
    color+=vec3(1.,.71,.39)*.38*flash*l;
    color*=mix(vec3(1.),vec3(.38,.44,.51),eclipse);
    float billow=smoothstep(.053,.34,l)*(1.-smoothstep(.53,.865,l));
    color*=mix(vec3(1.),vec3(.53,.68,.78),hush);
    color*=mix(vec3(1.),vec3(.37,.58,.71),pulse.z*(.55+.45*billow));
    float edge=pressure*billow*(.59+.72*f+.24*drift);
    color+=vec3(1.,.631,.24)*(edge+.15*call*l+1.12*length(swirl)*billow);
    // Amber light breaks across the original cloud texture. The dark folds
    // and the tops of white clouds receive less colour than the thin edges.
    vec2 at=(coord-.5)*vec2(aspect,1.);
    float warmth=0.;
    for(int i=0;i<${spillCount};i++){
      vec2 delta=at-spill[i].xy;
      float reach=max(0.,1.-dot(delta,delta)*spill[i].z);
      warmth+=reach*reach*spill[i].w;
    }
    color+=vec3(1.,.487,.104)*min(.95,warmth)*(.28*billow+.105*l)*(.93+.62*f)*(1.-.54*call);
    float cavity=1.-smoothstep(.06,.39,length(away-vec2(.016,.08))+.11*f);
    color*=mix(vec3(1.),vec3(.24,.41,.49),call*upper*cavity);
    vec2 a=smoothstep(vec2(0.),vec2(.087),min(uv,1.-uv));
    gl_FragColor=vec4(color,tex.a*strength*a.x*a.y);
  }`

async function weather(scene,art,moon,spill){
  const loader=new T.TextureLoader()
  const [storm,heaven]=await Promise.all([stormURL,heavenURL].map(url=>loader.loadAsync(url)))
  for(const tex of [storm,heaven]){
    tex.colorSpace=T.SRGBColorSpace
    tex.wrapS=tex.wrapT=T.MirroredRepeatWrapping
  }
  const shared={storm:{value:storm},heaven:{value:heaven},vapour:{value:art.vapour},haze:{value:art.noise},paint:{value:art.sky},moon,
    spill:{value:spill},source:{value:new T.Vector2()},callAge:{value:0},travelTime:{value:acrossValley},
    aspect:{value:1},clock:{value:0},coverage:{value:0},tilt:{value:0},radiance:{value:0},flash:{value:0},
    eclipse:{value:0},call:{value:0},hush:{value:0},front:{value:0},voice:{value:new T.Vector2()}}
  const plane=new T.PlaneGeometry(2,2)
  const group=new T.Group()
  group.visible=false
  scene.add(group)
  function layer(distance,fragmentShader){
    const uniforms={...shared,distanceToEye:{value:distance},strength:{value:0},shape:{value:new T.Vector4()}}
    const mesh=new T.Mesh(plane,new T.ShaderMaterial({
      uniforms,vertexShader:vertex,fragmentShader,transparent:true,depthWrite:false
    }))
    mesh.frustumCulled=false
    mesh.layers.set(1)
    mesh.renderOrder=-distance
    group.add(mesh)
    return (x,y,w,h,opacity)=>{
      uniforms.shape.value.set(x,y,w,h)
      uniforms.strength.value=opacity*shared.coverage.value
      mesh.visible=uniforms.strength.value>.001
    }
  }
  layer(455,sky)
  const far=layer(301,cloud),middle=layer(243,cloud),left=layer(138,cloud),close=layer(52,cloud)
  // Both ranges stay beyond the dragon's farthest coil. Only cloud layers
  // cross the flight path or pass in front of the whiskers.
  const peaks=layer(413,ridge),mountains=layer(378,ridge),wisp=layer(33,cloud)
  const spray=layer(46,cloud)
  return (t,aspect,coverage,light,flash,bell,eclipse,head)=>{
    group.visible=coverage>0
    if(!group.visible)return
    const ease=(a,b)=>smoothstep(t,a,b)
    const s=t-emergence
    const pass=ease(9.3,10.56)-ease(10.56,12.65)
    const hide=ease(13.08,14.59)-ease(15.21,16.69)
    const reveal=ease(5.64,7.76)
    const part=ease(23.92,27.18)
    const {valley,roar,gust}=bell
    // The call parts the near cloud banks. Let the hind feet and the
    // lighter underside emerge for a beat before the mist rolls back.
    const clearing=ease(19.25,20.96)-ease(23.05,24.63)
    if(head){
      shared.voice.value.copy(head.mouth)
      shared.source.value.copy(head.source)
    }
    shared.callAge.value=t-roarStart
    shared.hush.value=ease(17.55,18.96)-ease(18.96,19.81)
    const wind=Math.sin(.39*s)
    shared.eclipse.value=eclipse
    shared.call.value=roar
    shared.front.value=gust
    shared.aspect.value=aspect
    shared.clock.value=t
    shared.coverage.value=coverage
    shared.radiance.value=light
    shared.flash.value=flash
    shared.tilt.value=.31*(1-ease(2.3,5.2))+.29*ease(29.65,32.6)-.011*gust
    const mountainsVisible=ease(6.48,9.15)-ease(25.78,29.3)
    far(.026+.075*wind,.53+.037*Math.sin(.46*s)-.32*hide,1.49,-.78,.96-.37*light)
    middle(.072+.22*wind,-.184-.17*reveal+.19*hide-.1*roar,1.43,.79+.18*hide,.92-.22*mountainsVisible)
    left(-.38+.094*Math.cos(.44*s)+.16*(1-reveal)-.16*roar-.119*clearing,
      -.36+.354*(1-reveal)+.265*hide+.109*valley+.15*part-.196*clearing,-1.33,.78,.94-.283*clearing)
    peaks(.647+.006*wind,.043+.028*pass,-.57,.449,.88*mountainsVisible)
    mountains(.463+.012*wind,.039+.033*pass,.552,.49,mountainsVisible*(.91+.087*valley))
    close(.28-.126*wind+.15*roar,-.535+.187*pass+.102*hide+.153*valley+.152*part-.167*clearing,1.51,.68,.74-.36*clearing)
    wisp(.166+.094*wind+.16*gust,-.318+.038*wind-.039*gust-.123*clearing,1.54,.301,.46*mountainsVisible)
    const drift=ease(6.49,8.11)-ease(25.14,28.73)
    const approach=ease(8.8,9.57)-ease(10.38,11.36)
    spray(-.28+.22*wind+.132*gust,-.202+.08*pass+.082*hide+.04*wind-.056*gust-.103*approach-.088*clearing,
      1.37,.231,drift*(.19+.119*valley-.131*roar-.112*approach-.085*clearing))
  }
}

export async function encounter(scene,camera,art,sun,hemi,moon,player){
  camera.layers.enable(1)
  const striker=mallet(scene,art)
  const spill=Array.from({length:spillCount},()=>new T.Vector4(0,0,0,0))
  const [dragon,clouds]=await Promise.all([createDragon(scene,art,moon,spill,player),weather(scene,art,moon,spill)])
  const cool=new T.Color(0x8bacba),warm=new T.Color(0xffe5b7),pearl=new T.Color(0xdfe7e3)
  const mist=new T.Color(0x596c70),dawn=new T.Color(0xb8b4a7)
  return function draw(bell,path){
    striker(bell)
    const t=bell?.time??-10
    const ease=(a,b)=>smoothstep(t,a,b)
    const cover=ease(1.24,3.84)-ease(nightfall,32.21)
    const light=ease(5.13,7.1)
    const beam=ease(4.72,5.36)-ease(5.47,7.13)
    const flash=beam+.13*(bell?.roar??0)+.37*(ease(26.4,27.73)-ease(27.73,29.52))
    const eclipse=ease(10.07,10.92)-ease(12.17,13.66)
    const head=dragon(t-emergence,camera,bell,path)
    clouds(t,camera.aspect,cover,light,flash,bell,eclipse,head)
    if(!cover)return
    sun.intensity=lerp(sun.intensity,(.47+3.08*light+flash*3.7)*(1-.91*eclipse-.35*bell.valley),cover)
    hemi.intensity=lerp(hemi.intensity,(.63+.85*light+.9*flash)*(1-.58*eclipse-.22*bell.valley),cover)
    sun.color.lerp(cool,cover).lerp(warm,cover*Math.max(light,beam))
    hemi.color.lerp(cool,cover).lerp(pearl,cover*light)
    scene.fog.color.lerp(mist,cover).lerp(dawn,cover*light)
  }
}
