import * as T from 'three'
import {skyLight} from './river.js'
import {emergence,nightfall} from './ritual.js'

const vertex=`
  varying vec2 coord;
  void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}
`

// Fade out the moving sun map at its edges. Install once, before compiling
// any materials, so additional cameras still use the same shadow function.
T.ShaderChunk.shadowmap_pars_fragment=T.ShaderChunk.shadowmap_pars_fragment.replace(
  'return mix( 1.0, shadow, shadowIntensity );',
  `vec2 margin=min(shadowCoord.xy,1.-shadowCoord.xy);
  float falloff=smoothstep(.002,.138,min(margin.x,margin.y));
  return mix(1.,shadow,shadowIntensity*falloff);`)

export function optics(renderer,scene,camera,night,art,clock) {
  const cloudField=art.noise
  const horizon={value:0}
  const vistaOffset=new T.Vector3()
  const unproject=new T.Matrix4()
  const fieldOfView=new T.Vector3()
  const hdr=renderer.extensions.has('EXT_color_buffer_float')
  const type=hdr?T.HalfFloatType:T.UnsignedByteType
  const frame = new T.WebGLRenderTarget(1,1,{
    type,depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType),samples:Math.min(4,renderer.capabilities.maxSamples)
  })
  const beam=new T.WebGLRenderTarget(1,1,{type,depthBuffer:false})
  const bloom=beam.clone()
  const shafts=beam.clone()
  const ortho=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const pixel=new T.Vector2()
  const screenPos=new T.Vector3()
  const opening=new T.Vector4(0,0,0,0)
  const drift={value:0}
  const plane=new T.PlaneGeometry(2,2)
  function pass(uniforms,fragmentShader) {
    return new T.Mesh(plane,new T.ShaderMaterial({
      depthTest:false,depthWrite:false,uniforms,
      vertexShader:vertex,fragmentShader
    }))
  }
  const blurring=pass({
    source:{value:frame.texture},direction:{value:new T.Vector2()},threshold:{value:1}
  },`
    varying vec2 coord;
    uniform vec2 direction;
    uniform sampler2D source;
    uniform float threshold;
    void main(){
      vec3 sum=vec3(0.);
      float weight=0.;
      for(int j=-7;j<=7;j++){
        float x=float(j);
        float f=exp(-x*x*.056);
        vec3 colour=texture2D(source,coord+direction*x).rgb;
        vec3 bright=max(vec3(0.),min(colour,3.2)-vec3(.41)*threshold);
        sum+=bright*f;
        weight+=f;
      }
      gl_FragColor=vec4(sum/weight,1.);
    }`)
  const scatter=pass({sceneDepth:{value:frame.depthTexture},sun:{value:screenPos},
    opening:{value:opening},skyColor:{value:frame.texture},cloudField:{value:cloudField},drift},`
    uniform sampler2D sceneDepth,skyColor,cloudField;
    uniform vec3 sun;
    uniform vec4 opening;
    uniform float drift;
    varying vec2 coord;
    void main(){
      vec2 ray=sun.xy-coord;
      float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
      if(opening.z>0.){
        // Integrate backwards from the cloud break. The already resolved
        // depth buffer includes the moving silhouette, down to the antlers.
        vec2 direction=coord-opening.xy;
        float coverage=0.;
        float scattered=0.;
        float shadow=0.;
        for(int i=0;i<32;i++){
          float t=(float(i)+jitter)/32.;
          vec2 at=opening.xy+direction*t;
          float gap=smoothstep(.99977,.99998,texture2D(sceneDepth,at).r);
          float density=smoothstep(.08,.78,texture2D(skyColor,at).g);
          // Weight each occluder by its angular extent. A passing wisp
          // at the aperture cannot extinguish the whole shaft in one frame.
          coverage+=(1.-gap)*smoothstep(.08,.43,t);
          float transmitted=1./(1.+.69*coverage);
          scattered+=transmitted*density*(.23+t);
          shadow+=(1.-transmitted)*(.7+t);
        }
        float angle=direction.x/max(.11,.108-direction.y);
        float curtain=texture2D(cloudField,vec2(.93*angle+drift,.19+drift)).r;
        float slit=texture2D(cloudField,vec2(2.46*angle,.41-drift)).r;
        float shafts=smoothstep(.22,.87,curtain+.32*slit);
        gl_FragColor=vec4(0.,scattered*(.12+.88*shafts)/32.,shadow/32.,1.);
        return;
      }
      float sum=0.;
      for(int i=0;i<32;i++){
        float t=(float(i)+jitter)/32.;
        vec2 at=coord+ray*t*.94;
        float d=texture2D(sceneDepth,at).r;
        sum+=smoothstep(.9996,.99999,d)*(.35+t*.63);
      }
      gl_FragColor=vec4(vec3(sum/32.),1.);
    }`)
  const composite=pass({
    mainMap:{value:frame.texture},depthMap:{value:frame.depthTexture},bloomMap:{value:bloom.texture},
    lightMap:{value:shafts.texture},sky:{value:art.sky},horizon,unproject:{value:unproject},
    ridge:{value:art.ridge},spires:{value:art.spires},valley:{value:art.valley},mist:{value:art.mist},
    vistaOffset:{value:vistaOffset},dampNoise:{value:cloudField},landform:{value:art.terrainChart},clock,
    texel:{value:pixel},sun:{value:screenPos},opening:{value:opening},night,
    planes:{value:new T.Vector2(camera.near,camera.far)}
  },`
    varying vec2 coord;
    uniform sampler2D mainMap,depthMap,bloomMap,lightMap;
    uniform sampler2D sky,ridge,spires,valley,mist,dampNoise,landform;
    uniform float clock;
    uniform vec3 vistaOffset;
    uniform float horizon;
    uniform mat4 unproject;
    uniform vec2 texel,planes;
    uniform vec3 sun;
    uniform vec4 opening;
    uniform float night;
    float depthAt(vec2 uv){
      float d=texture2D(depthMap,uv).r;
      return planes.x*planes.y/(planes.y+(planes.x-planes.y)*d);
    }
    // Project a glancing ray off the flagstones into the resolved view.
    // Break the reflected roofline at the rough, raised parts of each slab.
    vec3 wetLane(vec3 colour,vec3 point,vec3 ray,float depth){
      float facing=-normalize(ray).y;
      if(facing<.012||facing>.69)return colour;
      vec2 stone=point.xz*vec2(.17,.32);
      float pool=texture2D(dampNoise,stone*.37).r;
      float grain=texture2D(dampNoise,stone*vec2(1.38,3.12)).r;
      float pitting=texture2D(dampNoise,stone*vec2(5.1,14.3)).r;
      float sheen=smoothstep(.43,.75,pool*.76+grain*.44+.28*(pitting-.5));
      mat3 basis=mat3(unproject);
      vec3 lightRay=ray;
      lightRay.y*=-.285;
      vec3 local=lightRay*basis;
      vec2 uv=.5+.5*local.xy/(max(.18,local.z)*vec2(dot(basis[0],basis[0]),dot(basis[1],basis[1])));
      uv+=vec2(.01,.073)*(grain-.5)+vec2(.004,.046)*(pitting-.5);
      vec2 margin=min(uv,1.-uv);
      float visible=smoothstep(.01,.11,min(margin.x,margin.y));
      vec2 roll=vec2(.0022,.011+.018*(1.-sheen));
      vec3 light=texture2D(mainMap,uv).rgb*.44;
      light+=.28*(texture2D(mainMap,uv+roll).rgb+texture2D(mainMap,uv-roll).rgb);
      float grazing=1.-smoothstep(.05,.69,facing);
      float distant=smoothstep(14.,54.,depthAt(uv));
      float film=visible*sheen*grazing*(1.-smoothstep(8.,23.,depth));
      float exposed=smoothstep(.002,.023,dot(colour,vec3(.25,.66,.09)));
      film*=(1.-.68*distant)*(.68+.32*exposed);
      return mix(colour,min(light,vec3(1.19,.92,.66)),film*mix(.19,.34,night));
    }

    // The river mist occupies a shallow horizontal layer. Sample it along
    // the sight line, up to the first surface, so it also fills the arch.
    vec3 riverAir(vec3 colour,vec3 ray,float depth,float sunward){
      vec3 eye=vistaOffset*3450.;
      float town=(1.-smoothstep(7.,28.,eye.y))*(1.-smoothstep(43.,86.,length(eye.xz)));
      if(town<=0.)return colour;
      vec3 point=eye+ray*depth;
      float road=abs(point.x);
      if(abs(point.y-1.206)<.008&&road>6.&&road<13.3&&abs(point.z-6.5)<50.&&depth<33.){
        colour=wetLane(colour,point,ray,depth);
      }
      float day=town*(1.-night);
      float range=length(ray)*depth;
      // The uncovered bank receives warm fill across the canal. Dapple it
      // through the hanging branches and along the limewash.
      float east=smoothstep(1.,7.,point.x)*(1.-smoothstep(14.,21.,point.x));
      float lane=1.-smoothstep(26.,51.,abs(point.z));
      float scatter=texture2D(dampNoise,point.zy*vec2(.059,.071)+point.x*.037).r;
      float wash=east*lane*smoothstep(.12,4.,point.y)*smoothstep(.24,.66,scatter);
      float brokenLight=smoothstep(.365,.7,scatter+.09*sin(.82*point.z-.19*point.y));
      float rake=wash*(.17+.25*brokenLight);
      colour*=1.+day*vec3(1.26,1.08,.64)*rake;
      float colonnade=smoothstep(9.6,12.7,point.x)*(1.-smoothstep(18.,21.,point.x));
      colour*=1.-.34*day*colonnade*lane*(1.-smoothstep(.12,.43,dot(colour,vec3(.26,.64,.1))));
      float sunlit=smoothstep(.025,.28,dot(colour,vec3(.26,.64,.1)));
      float shelter=(1.-smoothstep(9.,41.,range))*(1.-sunlit);
      colour*=1.-day*shelter*vec3(.256,.205,.202);
      float chroma=dot(colour,vec3(.26,.64,.1));
      colour=mix(colour,vec3(chroma)*vec3(1.01,1.025,.982),day*.345);
      float d=min(52.,range);
      vec3 mid=eye+normalize(ray)*(.68*d);
      vec2 mistUV=mid.xz*.013-vec2(.0024,.0009)*clock;
      float eddy=texture2D(dampNoise,mistUV).r;
      float height=max(0.,mid.y-1.45-1.75*eddy);
      float low=exp(-.033*height*height);
      float water=1.-smoothstep(6.,22.,abs(mid.x));
      float damp=(.16+.195*water)*low*(.68+.6*eddy)*smoothstep(6.,47.,d);
      vec3 fog=mix(vec3(.065,.087,.079),vec3(.016,.029,.048),night);
      fog+=vec3(.046,.031,.014)*sunward*(1.-night);
      colour=mix(colour,fog,town*damp);
      // Sunlight diffuses through the gap between the eaves and the falls.
      float hillLight=smoothstep(40.,121.,range)*exp(-.028*abs(point.y-19.));
      colour+=day*hillLight*sunward*vec3(.24,.202,.164);
      float basin=smoothstep(32.,130.,range)*(1.-smoothstep(19.,63.,point.y));
      colour+=day*basin*vec3(.067,.051,.031)*(.58+.7*eddy);
      // Sunlit vapour backs the silhouette of the roofs at the foot of the cliffs.
      float gold=exp(-.0037*pow(abs(point.y-18.),2.))*smoothstep(54.,130.,range);
      colour=mix(colour,vec3(.62,.549,.495),day*gold*(.124+.169*sunward));
      float backwater=smoothstep(24.,65.,range)*(1.-smoothstep(3.,13.,point.y));
      colour+=day*backwater*vec3(.022,.027,.021);
      return colour;
    }
    // The near shadow map follows the player. Use the sun horizon in the
    // valleys beyond it so sunlight doesn't pass through the entire range.
    vec3 mountainAir(vec3 colour,vec3 ray,float depth,float transmission){
      float range=depth*length(ray);
      if(range<17.||range>680.||horizon<=0.)return colour;
      vec3 site=vistaOffset*3450.+ray*depth;
      float upland=smoothstep(46.,98.,length(site.xz));
      float weight=smoothstep(17.,53.,range)*(1.-smoothstep(393.,680.,range))*upland*horizon;
      if(weight<=0.)return colour;
      vec2 uv=.5+site.xz/(1121.*1.5);
      vec2 spread=vec2(1.,.27)*mix(1.4,4.2,smoothstep(60.,410.,range))/(1121.*1.5);
      vec3 crest=vec3(texture2D(landform,uv).g,texture2D(landform,uv+spread).g,
                      texture2D(landform,uv-spread).g)*204.-8.;
      float blocked=dot(vec3(.5,.25,.25),smoothstep(1.24,19.,crest-site.y));
      float cool=blocked*weight*transmission;
      vec3 key=vec3(1.078,1.025,.96);
      vec3 shade=vec3(.482,.601,.731);
      float day=1.-night;
      colour*=mix(vec3(1.),key,day*weight*transmission);
      colour*=mix(vec3(1.),shade,cool*(.56+.44*day));
      // Shallow blue light scatters around the base of each cliff. The
      // view through the vapour thins as the camera climbs above the lake.
      float cloud=texture2D(dampNoise,site.xz*.004-vec2(.0016,.0007)*clock).r;
      float floorMist=1.-smoothstep(1.,42.,max(0.,site.y-15.*cloud+4.));
      float bank=floorMist*smoothstep(49.,218.,range)*(.054+.139*cloud);
      vec3 air=mix(vec3(.17,.249,.257),vec3(.024,.051,.112),night);
      float light=dot(colour,vec3(.24,.68,.08));
      vec3 bounce=vec3(.009,.018,.024)*(.37+.63*day);
      colour+=cool*bounce*(1.-smoothstep(.05,.34,light));
      return mix(colour,air,weight*bank);
    }
    float cavity(float z) {
      if(z>82.)return 1.;
      float radius=clamp(.66/z, .014,.085);
      float ao=0.;
      for(int i=0;i<7;i++) {
        float angle=float(i)*2.39996;
        vec2 axis=vec2(cos(angle)*texel.x/texel.y,sin(angle));
        float ring=(float(i)+.5)/7.;
        vec2 d=axis*radius*(.034+.96*ring*ring);
        float l=z-depthAt(coord+d), r=z-depthAt(coord-d);
        float bias=.006+.021*ring;
        float a=max(0.,l+min(r,0.)-bias);
        float b=max(0.,r+min(l,0.)-bias);
        float falloff=1./(.062+.47*ring);
        ao+=min(a*falloff*2.,1.)*max(0.,1.-a*falloff);
        ao+=min(b*falloff*2.,1.)*max(0.,1.-b*falloff);
      }
      return clamp(1.-ao*.104,.53,1.);
    }
    // Adjacent views overlap by 16 degrees. Switch the unused view only
    // after its weight reaches zero, including at the atan discontinuity.
    vec3 mountains(vec3 sight,float elevation){
      float longitude=atan(sight.x,abs(sight.z)+.00001);
      float transverse=atan(sight.z,abs(sight.x)+.00001);
      float weight=smoothstep(.646,.925,abs(longitude));
      float y=1.48*elevation;
      vec3 ns,ew;
      if(sight.z<0.) ns=textureLod(ridge,vec2(.5+.49*longitude,.637+y),.04).rgb;
      else ns=textureLod(valley,vec2(.5-.49*longitude,.455+y),.04).rgb;
      if(sight.x>0.) ew=textureLod(spires,vec2(.5+.49*transverse,.65+y),.04).rgb;
      else ew=textureLod(mist,vec2(.5-.49*transverse,.506+y),.04).rgb;
      return mix(ns,ew,weight);
    }
    void main(){
      vec4 scene=texture2D(mainMap,coord);
      vec3 col=scene.rgb;
      vec3 view=mat3(unproject)*vec3(coord*2.-1.,1.);
      float depth=depthAt(coord);
      if(depth>88.&&horizon>0.){
        float metres=depth*length(view);
        vec3 ray=normalize(view);
        float h=asin(ray.y);
        float u=atan(ray.x,-ray.z)/3.14159265;
        float m=smoothstep(-.54,-.14,h)*(1.-smoothstep(.13,.32,h));
        vec3 wash=textureLod(sky,vec2(.412+u,.124+h*.98),0.).rgb;
        vec3 sight=normalize(ray+vistaOffset);
        float elevation=asin(clamp(sight.y,-1.,1.));
        vec3 hill=mountains(sight,elevation);
        float ink=smoothstep(.014,.48,dot(hill,vec3(.24,.68,.08)));
        // Hold the silhouette of dark peaks through the lower cloud band.
        float crest=(1.-ink)*smoothstep(.054,.14,elevation);
        float edge=smoothstep(-.309,-.141,elevation)*(1.-smoothstep(.069+.092*crest,.224,elevation));
        vec3 layers=vec3(.097,.148,.171)+hill*vec3(.774,.69,.591);
        float sunlight=pow(max(0.,dot(ray,normalize(vec3(-.155,.395,-1.)))),16.);
        vec3 day=mix(wash,vec3(.41,.465,.472),1.-smoothstep(-.23,.11,h));
        day=mix(day,layers,(.79+.166*crest)*edge)+vec3(1.,.696,.34)*sunlight*.47;
        vec3 dusk=vec3(.026,.061,.139)*(.63+day)+vec3(.042,.063,.083)*ink*edge;
        vec3 backdrop=mix(day,dusk,night);
        float cover=smoothstep(434.,736.,metres);
        float air=clamp(scene.a,0.,1.)*m*horizon;
        float mid=smoothstep(184.,364.,metres)*(1.-smoothstep(440.,701.,metres));
        float lowAir=1.-smoothstep(.013,.041,vistaOffset.y);
        col*=1.-mid*air*(1.-night)*(.76+.24*lowAir)*vec3(.604,.558,.513);
        backdrop+=vec3(.055,.052,.046)*lowAir*edge*(1.-night);
        col=mix(col,backdrop,air*cover);
      }
      col=mountainAir(col,view,depth,scene.a);
      col*=cavity(depth);
      vec2 uv=(coord-.5)*2.;
      vec2 sunRay=(coord-sun.xy)*vec2(texel.y/texel.x,1.);
      float glow=exp(-dot(sunRay,sunRay)*5.8)*sun.z*(1.-night);
      vec3 halo=texture2D(bloomMap,coord).rgb;
      vec3 rays=texture2D(lightMap,coord).rgb;
      float front=smoothstep(3.,32.,depth);
      float distanceLight=smoothstep(19.,117.,depth);
      col+=halo*mix(.225,.442,night);
      col+=vec3(1.,.677,.31)*glow*(.009+.09*distanceLight);
      float radial=exp(-dot(sunRay,sunRay)*2.77)*sun.z;
      // Catch the low morning sun through gaps in the roof and canopy.
      float windowLight=smoothstep(.036,.28,rays.r)*(1.-smoothstep(.31,.58,rays.r));
      float belowSun=smoothstep(.016,.44,-sunRay.y);
      float groundFog=1.-smoothstep(.0017,.006,vistaOffset.y);
      float shafts=windowLight*belowSun*groundFog*smoothstep(6.,32.,depth);
      col+=vec3(1.,.655,.331)*radial*(rays.r*(.026+.149*front)+.053*shafts)*(1.-night);
      col=riverAir(col,view,depth,glow);
      if(opening.z>0.&&depth>32.){
        // Suppress only the isolated, subpixel highlights in the fine mane.
        // A continuous edge has little second difference across its centre.
        vec3 dx=texture2D(mainMap,coord+vec2(texel.x,0.)).rgb+texture2D(mainMap,coord-vec2(texel.x,0.)).rgb;
        vec3 dy=texture2D(mainMap,coord+vec2(0.,texel.y)).rgb+texture2D(mainMap,coord-vec2(0.,texel.y)).rgb;
        vec3 difference=.25*(dx+dy)-texture2D(mainMap,coord).rgb;
        float alias=smoothstep(.026,.33,abs(dot(difference,vec3(.24,.67,.09))));
        col+=difference*(.56*alias*opening.z);
        vec2 gap=(coord-opening.xy)*vec2(texel.y/texel.x,1.);
        float reach=exp(-2.53*dot(gap,gap))*smoothstep(.007,.26,-gap.y);
        float distant=smoothstep(331.,449.,depth);
        float penumbra=opening.z*reach*distant;
        col*=1.-vec3(.47,.34,.26)*rays.b*penumbra;
        col+=vec3(1.,.712,.368)*rays.g*penumbra*opening.w;
      }
      col+=mix(vec3(.0016,.0022,.002),vec3(.0025,.0042,.0049),night);
      vec3 shadows=mix(vec3(.933,1.,1.015),vec3(.887,.977,1.079),night);
      col*=mix(shadows,vec3(1.033,1.014,.961),smoothstep(.007,.23,dot(col,vec3(.24,.68,.08)))+.08*night);
      float edge=dot(uv,uv);
      col*=1.06-.124*edge;
      col*=mix(vec3(1.035,1.006,.98),vec3(1.,1.01,.917),night);
      float moonlit=night*smoothstep(.003,.040,col.b-col.r);
      col=mix(col,vec3(dot(col,vec3(.25,.6,.15)))*vec3(.78,1.,1.17),.415*moonlit);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb+=.005*(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5);
    }
  `)
  const dims=new T.Vector2()
  function resize() {
    renderer.getDrawingBufferSize(dims)
    frame.setSize(dims.x,dims.y)
    beam.setSize(Math.round(dims.x/5),Math.round(dims.y/5))
    bloom.setSize(beam.width,beam.height)
    shafts.setSize(beam.width,beam.height)
    pixel.set(1/dims.x,1/dims.y)
  }
  function setSky(bell){
    horizon.value=1-T.MathUtils.smoothstep(bell?.time??0,1.24,3.84)+T.MathUtils.smoothstep(bell?.time??0,28.92,32.21)
    opening.z=0
    if(!bell)return
    const ease=(a,b)=>T.MathUtils.smoothstep(bell.time,a,b)
    const lit=ease(emergence-.48,emergence+.89)-ease(nightfall-2.31,nightfall)
    drift.value=.021*bell.time
    opening.set(.5-.245/camera.aspect,.824,lit,.68+.23*bell.roar-.28*bell.pass)
  }
  function draw(){
    renderer.setRenderTarget(frame)
    renderer.render(scene,camera)
    vistaOffset.copy(camera.position).multiplyScalar(1/3450)
    unproject.makeRotationFromQuaternion(camera.quaternion)
    unproject.scale(fieldOfView.set(1/camera.projectionMatrix.elements[0],1/camera.projectionMatrix.elements[5],-1))
    screenPos.copy(camera.position).addScaledVector(skyLight,50).project(camera)
    const edge=Math.max(Math.abs(screenPos.x),Math.abs(screenPos.y))
    const amount=screenPos.z>1?0:1-T.MathUtils.smoothstep(edge,.94,1.23)
    screenPos.set(screenPos.x*.5+.5,screenPos.y*.5+.5,amount)
    renderer.setRenderTarget(shafts)
    if(opening.z>0||amount>0 && night.value<.999) renderer.render(scatter,ortho)
    else renderer.clear()
    const u=blurring.material.uniforms
    u.source.value=frame.texture
    u.direction.value.set(1.38/beam.width,0)
    u.threshold.value=1
    renderer.setRenderTarget(beam)
    renderer.render(blurring,ortho)
    u.source.value=beam.texture
    u.direction.value.set(0,1.38/beam.height)
    u.threshold.value=0
    renderer.setRenderTarget(bloom)
    renderer.render(blurring,ortho)
    renderer.setRenderTarget(null)
    renderer.render(composite,ortho)
  }
  return {draw,resize,setSky}
}
