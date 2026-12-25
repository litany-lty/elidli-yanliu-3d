import * as T from 'three'
import {random,instances,lerp,smoothstep} from './materials.js'
import {lipX,lipZ,spring,waterGate} from './ground.js'
import {cataracts} from './ranges.js'
import {courses,headwater} from './watersheds.js'

function sheet(scene, material, source, target, width, seed, stream=false){
  const shape=new T.PlaneGeometry(1,1,32,64)
  const {position:p,uv}=shape.attributes
  for(let i=0;i<p.count;i++){
    const u=uv.getX(i)-.5
    const t=1-uv.getY(i)
    let x,y,z
    if(stream){
      z=lipZ-(1-t)*8.75
      const bank=spring(z)
      x=bank.center+bank.width*u
      y=47.089+.033*(1-t)+.019*Math.sin(7*u+15*t)
    }else{
      const surge=t*t
      const depth=target[2]-source[2]
      const fan=.9+.1*Math.cos(t*6.2)+.61*surge
      const eddy=Math.sin(seed*9+u*13+4*t)+.43*Math.cos(u*29-3*t)
      x=source[0]+(target[0]-source[0])*t+width*u*fan+eddy*t*.24
      z=source[2]+depth*t+eddy*t*.28+width*.24*(.25-u*u)*t
      y=source[1]+(target[1]-source[1])*surge
    }
    p.setXYZ(i,x,y,z)
    uv.setXY(i,u+.5,t)
  }
  const object=new T.Mesh(shape,material)
  object.renderOrder=1
  object.onBeforeRender=()=>{
    material.uniforms.offset.value=seed
    material.uniforms.pool.value=stream?1:0
    material.uniforms.thickness.value=Math.min(1,width*.38)
    material.uniformsNeedUpdate=true
  }
  scene.add(object)
}

// The creek, falling strands and impact ripples share one draw per site.
// In flight the water accelerates, so the longitudinal UV is time of flight.
function mountainWater(art,clock,night){
  return new T.ShaderMaterial({
    uniforms:{noiseMap:{value:art.noise},clock,night},
    side:T.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec4 channel;
      varying vec4 course;
      varying vec2 st;
      varying float distanceToEye;
      varying float fresnel;
      uniform float clock;
      void main(){
        course=channel;
        st=uv;
        vec3 p=position;
        if(channel.x==1.){
          float swell=uv.y*(.11+.12*channel.w);
          float a=uv.x*5.+channel.y*8.+(uv.y-clock*channel.z)*10.;
          p.xz+=vec2(cos(a),sin(a*.83))*swell;
        }
        vec4 eye=modelViewMatrix*vec4(p,1.);
        distanceToEye=length(eye.xyz);
        fresnel=pow(1.-abs(normalize(cameraPosition-p).y),3.);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec4 course;
      varying vec2 st;
      varying float distanceToEye;
      varying float fresnel;
      uniform sampler2D noiseMap;
      uniform float clock,night;
      float sampleAt(float x,float y){
        return texture2D(noiseMap,vec2(x+course.y,y)).r;
      }
      void main(){
        float t=st.y;
        float phase=clock*course.z;
        float flow=t-phase;
        float edge=min(st.x,1.-st.x);
        vec3 tint;
        float alpha;
        if(course.x<.5){
          // Stretch along the current and skew each octave independently.
          // The fast filaments drift around broader, slowly moving eddies.
          float along=flow*course.w*.42;
          float bend=sampleAt(.74*st.x+.27*along,.49*along-.45*st.x)-.65;
          float drift=sampleAt(1.49*st.x-.42*along,.71*st.x+.78*along+.12*bend)-.65;
          float x=st.x+.068*bend+.038*drift;
          float current=sampleAt(2.83*x+.41*along,1.19*x-.82*along+.15*drift);
          float strands=sampleAt(6.71*x-.74*along+.13*current,3.85*x+1.23*along);
          float glint=sampleAt(13.34*x+1.09*along,1.91*along-4.83*x+.26*strands);
          float lip=smoothstep(.72,1.,t);
          float rush=.37*current+.38*strands+.25*glint+.09*lip;
          float flecks=smoothstep(.76,.975,rush)*smoothstep(.51,.87,strands);
          tint=mix(vec3(.009,.027,.026),vec3(.063,.119,.102),current*current);
          tint+=vec3(.039,.052,.051)*strands*glint+vec3(.14,.18,.16)*fresnel;
          tint+=vec3(.29,.35,.32)*flecks*(.74+lip*.48);
          float roll=smoothstep(.66,.98,t)*smoothstep(.46,.88,strands*.49+.51*glint);
          tint+=vec3(.25,.33,.34)*roll;
          float rim=smoothstep(.82,.994,t+.032*drift);
          tint*=1.-rim*.32;
          alpha=.94*smoothstep(.0,.115,edge)*(1.-rim*.36);
        }else if(course.x<1.5){
          float width=course.w;
          float drift=sampleAt(st.x*.67,flow*1.86)-.65;
          float x=st.x+(.042+.26*t)*drift;
          float pulse=sampleAt(x*(.86+width),flow*2.3);
          float longFibre=sampleAt(x*(2.2+width*2.6),flow*1.43);
          float beads=sampleAt(x*(3.6+width*3.2)+pulse*.081,flow*5.3);
          float vein=sampleAt(x*1.1+drift*.13,t*.29-phase*.19);
          float rush=.31*pulse+.29*longFibre+.21*beads+.19*vein;
          float rim=smoothstep(.0,.27,min(x,1.-x)+(beads-.68)*.26);
          float air=smoothstep(.14,.85,t);
          float spray=smoothstep(.45,.86,rush+.18*drift);
          float broken=smoothstep(.41,.79,rush+.34*drift-air*.108);
          vec3 water=mix(vec3(.047,.128,.134),vec3(.51,.63,.62),spray);
          tint=water*(.59+.32*beads+.16*longFibre+.11*air);
          tint=mix(vec3(.04,.119,.115),tint,.34+.66*smoothstep(0.,.27,t));
          alpha=rim*mix(.052+.065*width,.92,broken)*(.72+.28*width);
          float sprayTip=smoothstep(.76,1.,t)*smoothstep(.41,.88,beads);
          tint+=vec3(.18,.24,.26)*(sprayTip+.48*longFibre*broken);
          alpha=mix(alpha,.83*rim,.52*sprayTip);
        }else{
          vec2 q=(st-.5)*2.;
          float eddy=sampleAt(.63*q.x+.39*q.y+phase*.27,.45*q.y-.29*q.x-phase*.53);
          float swell=sampleAt(1.29*q.x+.48*q.y+.26*eddy,.92*q.y-.76*q.x-phase*.81);
          float grit=sampleAt(q.x*3.15-q.y*1.45+.25*swell,q.y*2.07+q.x*1.79-phase*1.83);
          float radius=length(q)+.29*(eddy-.65)+.15*(swell-.65);
          float ripple=pow(.5+.5*cos(49.*radius-3.6*clock+grit*5.1),8.);
          float churn=smoothstep(.51,.944,.46*swell+.38*grit+.16*eddy+.093*ripple*grit);
          float wake=1.-smoothstep(.12,.86,radius+.083*(grit-.65));
          alpha=wake*(.12+churn*.74);
          tint=mix(vec3(.055,.186,.17),vec3(.71,.81,.79),churn);
          float spreading=1.-smoothstep(.1,.92,radius);
          float crest=smoothstep(.58,.89,.52*swell+.48*eddy)*ripple*spreading;
          alpha=min(.94,alpha+.43*crest);
          tint+=vec3(.27,.36,.37)*crest;
        }
        tint*=mix(vec3(1.),vec3(.16,.285,.49),night);
        vec3 fog=mix(vec3(.36,.422,.434),vec3(.036,.067,.105),night);
        tint=mix(tint,fog,smoothstep(61.,310.,distanceToEye)*.51);
        gl_FragColor=vec4(tint,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
}

function mountainCascade(scene,material,site,mist){
  const [cx,h,cz,w]=site
  const c=courses[cx],rng=random(cx*109+cz)
  const vertices=[],uv=[],channels=[],indices=[]
  function patch(cols,rows,kind,speed,scale,point){
    const start=vertices.length/3,seed=rng()*5
    for(let row=0;row<=rows;row++)for(let col=0;col<=cols;col++){
      const u=col/cols,t=row/rows
      const [x,y,z]=point(u-.5,t)
      vertices.push(cx+x,y,cz+z)
      uv.push(u,t)
      channels.push(kind,seed,speed,scale)
      if(!col||!row)continue
      const i=start+row*(cols+1)+col
      indices.push(i-cols-2,i-1,i-cols-1,i-1,i,i-cols-1)
    }
  }
  // The last metre of the stream and the first metre of each falling
  // strand share an uneven rock edge, including on the intermediate shelf.
  function lip(x,depth){
    const cut=.45*Math.sin(1.19*x+cx)+.29*Math.cos(.67*x+depth)+.16*Math.sin(2.7*x)
    const reach=.4+cut*.81
    return [reach,.19+.21*cut+.17*Math.cos(x*.94+cz)]
  }
  patch(36,32,0,.087,2.5,(u,t)=>{
    const v=(t-1)*(c.run+4)
    const {center,radius,rise}=headwater(c,w,v)
    const curl=smoothstep(v,-2.15,0)
    const x=center+u*(2*radius+6-3.9*curl)
    const [reach,drop]=lip(x,0)
    return [x,h+rise+.06+.024*Math.sin(u*19+t*14)-drop*curl,v+reach*curl]
  })
  const branches=[
    [-.409,.064,-.174],[-.273,.168,-.088],[-.11,.146,-.034],
    [.061,.24,.052],[.254,.079,.119],[.37,.058,.169]
  ]
  function fall(x,y,z,endX,endY,reach,width){
    const mirror=rng()>.5?1:-1
    for(const [across,size,drift] of branches){
      const span=size*width*(.88+rng()*.29)
      const launch=mirror*across*width
      const surge=reach*(.88+rng()*.21)
      const seed=rng()*6.28
      const speed=Math.sqrt(4.9/(y-endY))*(.96+.11*rng())
      patch(10,40,1,speed,Math.min(1,span*.29),(u,t)=>{
        const fan=1-.38*Math.sin(t*3.8)+.54*t*t
        const ripple=.43*Math.sin(u*8+t*6+seed)+.17*Math.cos(u*19-t*8)
        const dx=lerp(x,endX,t)+launch+width*mirror*drift*t+span*u*fan
        const [curl,drop]=lip(launch+span*u,z)
        const depth=z-.14+t*(surge+span*.44*(.25-u*u)+ripple*.8)+curl*(1-t)
        return [dx+ripple*t*.58,lerp(y+.074-drop,endY-.12,t*t),depth]
      })
    }
    mist(cx+x,y+.08,cz+z,width,.85,10)
    mist(cx+endX,endY+.09,cz+z+reach,width*1.15,2.35,24)
  }
  if(c.ledge){
    patch(36,10,0,.36,.68,(u,t)=>{
      const curl=smoothstep(t,.67,1)
      const x=u*w*(1.38-.22*curl)
      const [reach,drop]=lip(x,c.ledge)
      return [c.shift+x,c.shelf+.06+.023*Math.sin(u*18+t*7)-drop*curl,lerp(4,c.ledge,t)+reach*curl]
    })
    fall(0,h,0,c.shift,c.shelf,c.ledge-2.2,w)
  }
  const impact=c.ledge+c.throw
  fall(c.shift,c.shelf||h,c.ledge,c.shift,0,c.throw,c.ledge?w*1.16:w)
  patch(2,2,2,.068,1,(u,t)=>[c.shift+u*w*2.48,.059,impact+(t-.5)*24])
  mist(cx+c.shift,.4,cz+impact,w*1.12,5.3,13)
  const shape=new T.BufferGeometry()
  shape.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  shape.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  shape.setAttribute('channel',new T.Float32BufferAttribute(channels,4))
  shape.setIndex(indices)
  const water=new T.Mesh(shape,material)
  water.renderOrder=1
  scene.add(water)
}

export function waterfall(scene,art,clock,night){
  const material=new T.ShaderMaterial({
    uniforms:{noiseMap:{value:art.noise},clock,night,offset:{value:0},pool:{value:0},thickness:{value:1}},
    side:T.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 tex;
      varying float distanceToEye;
      varying float altitude;
      void main(){
        tex=uv;
        altitude=position.y;
        vec4 p=modelViewMatrix*vec4(position,1.);
        distanceToEye=length(p.xyz);
        gl_Position=projectionMatrix*p;
      }
    `,
    fragmentShader:`
      varying vec2 tex;
      varying float distanceToEye;
      varying float altitude;
      uniform sampler2D noiseMap;
      uniform float clock,night,offset,pool,thickness;
      float noiseAt(float x,float y){return texture2D(noiseMap,vec2(x+offset,y)).r;}
      void main(){
        float h=tex.y;
        float t=clock*(.45+.033*offset);
        float flow=h-t;
        float across=tex.x;
        float drift=noiseAt(across*.9,flow*.59);
        float u=across+(.028+.26*h)*(drift-.55);
        float bands=noiseAt(u*1.4,h*.22-t*.095);
        float fall=noiseAt(u*3.25,flow*1.12);
        float spray=noiseAt(u*5.1+h*.06,flow*3.36);
        float threads=noiseAt(u*11.7,flow*.93);
        float stream=noiseAt(across*2.9+drift*.11,flow*4.5);
        float rush=noiseAt(u*.73+drift*.33,flow*3.1);
        float water=fall*.29+bands*.21+threads*.12+spray*.19+rush*.19;
        float edge=min(u,1.-u);
        float mask=smoothstep(.002,.19,edge+(water-.71)*.42);
        // Feed a few strong ropes from the lip, then let the wind pull
        // narrow ribbons of aerated water away from them as they fall.
        float seam=noiseAt(u*1.86+drift*.08,h*.063-.022*t);
        float split=cos(u*12.+offset+drift*.76)*.078+.28*(seam-.52);
        float broken=smoothstep(.426,.829,water+split-h*.072);
        float lower=step(1.,offset)*thickness;
        float fringe=smoothstep(.26,.7,threads*.67+spray*.33);
        float alpha=mask*mix(.074+lower*.127,.982,broken)*(.54+thickness*.46);
        alpha*=mix(1.,.42+.58*fringe,h);
        float foam=smoothstep(.61,.935,stream*.72+.28*spray+max(0.,.17-edge));
        vec3 jade=mix(vec3(.016,.043,.035),vec3(.081,.185,.166),drift);
        jade+=vec3(.47,.58,.54)*foam*(.18+.76*fringe);
        vec3 curtain=mix(vec3(.048,.093,.111),vec3(.64,.698,.692),smoothstep(.55,.899,water));
        curtain*=.43+.41*spray+threads*.34+.22*lower;
        float lace=mask*smoothstep(.57,.87,.46*threads+.54*rush);
        curtain+=vec3(.24,.27,.28)*lace*(.42+.58*h);
        float impact=smoothstep(.72,1.,h+.091*(rush-.5));
        curtain+=vec3(.27,.33,.33)*impact*spray;
        alpha+=impact*mask*spray*.22*(1.-alpha);
        float head=(1.-smoothstep(0.,.34,h))*(1.-pool);
        float ripple=noiseAt(across*14.6+drift*.55,flow*11.93);
        float shallow=1.-smoothstep(6.,41.,distanceToEye);
        float bead=smoothstep(.61,.94,.53*ripple+.47*threads);
        curtain*=mix(1.,.58+.46*bead+.31*spray,shallow);
        jade+=vec3(.24,.34,.31)*bead*smoothstep(.44,.89,stream);
        // Let the upper ribbons break into froth on the rock shelf. The
        // receiving fan starts behind the spray, overlapping the last drops.
        float dissolve=smoothstep(.889,1.,h+.043*(rush-.5)+.034*(threads-.5));
        alpha*=1.-dissolve*smoothstep(14.,19.,altitude);
        vec3 tint=mix(curtain,jade,max(pool,head*.26));
        tint*=mix(vec3(1.),vec3(.423,.605,.876),night);
        float aerial=smoothstep(50.,200.,distanceToEye);
        tint=mix(tint,mix(vec3(.36,.422,.434),vec3(.036,.067,.105),night),aerial*.33);
        gl_FragColor=vec4(tint,mix(alpha,mask*(.745+.205*foam),pool));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const head=[lipX,47.085,lipZ]
  sheet(scene,material,head,null,4.05,0,true)
  const gateMouth=[waterGate.x,waterGate.y+7.46,waterGate.z+2.63]
  sheet(scene,material,gateMouth,[lipX+1.28,46.65,-105.13],2.61,3.11)
  sheet(scene,material,head,[lipX+.28,26.24,-96.14],3.8,0)
  sheet(scene,material,[lipX-.69,47.02,lipZ],[lipX-1.57,26.22,-97.44],1.46,1.79)
  sheet(scene,material,[lipX+.97,47.04,lipZ],[lipX+1.98,26.2,-97.35],1.35,3.64)
  for(const [x,y,z,tx,ty,tz,width,phase] of [
    [.27,28.16,-96.78,.33,-.34,-89.72,2.42,5.43],
    [-.84,28.04,-96.51,-3,-.27,-89.53,2.86,2.43],
    [1.23,28.1,-96.43,3.03,-.27,-90.69,1.86,1.56],
    [-.57,28.03,-96.34,-1.21,-.3,-91.9,1.98,4.1],
    [-.38,27.8,-96.5,-.62,-.3,-90.31,1.37,2.27],
    [1.97,27.94,-96.24,3.66,-.5,-92.5,.58,3.82],
    [-1.93,27.91,-96.26,-3.33,-.24,-91.45,.41,3.11]
  ]) sheet(scene,material,[lipX+x,y,z],[lipX+tx,ty,tz],width,phase)
  const rng=random(3136),spray=[]
  function mist(x,y,z,width,height,count){
    for(let i=0;i<count;i++){
      const size=(.66+rng()*.84)*height
      spray.push([x+(rng()-.5)*width,y,z+(rng()-.5)*width*.44,size,height,1,rng()*6.28])
    }
  }
  mist(lipX+1.28,47.32,-105.13,3.4,1.42,13)
  mist(lipX,47.01,lipZ,3.9,.4,16)
  mist(lipX+.18,27.78,-96.23,4.73,1.79,21)
  mist(lipX-.24,.14,-90.5,8.7,3.87,49)
  const highWater=mountainWater(art,clock,night)
  for(const site of cataracts)mountainCascade(scene,highWater,site,mist)
  const droplets=new T.ShaderMaterial({
    uniforms:{clock,night,noiseMap:{value:art.noise}},transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 tex;
      varying float alpha;
      uniform float clock;
      void main(){
        float s=float(gl_InstanceID);
        vec3 p=instanceMatrix[3].xyz;
        float size=instanceMatrix[1].y;
        float f=fract(s*.762+clock*(.41+.24*cos(s)));
        alpha=sin(f*3.14159);
        p+=size*f*vec3(sin(s*3.8)*.4,.37+.2*sin(s),.51);
        vec4 eye=viewMatrix*vec4(p,1.);
        alpha*=smoothstep(.65,3.6,-eye.z);
        eye.xy+=position.xy*size*(.82+f)*vec2(1.47,.94);
        tex=uv;
        gl_Position=projectionMatrix*eye;
      }
    `,
    fragmentShader:`
      varying vec2 tex;
      varying float alpha;
      uniform sampler2D noiseMap;
      uniform float clock,night;
      void main(){
        float f=max(0.,1.-4.*dot(tex-.5,tex-.5));
        float n=texture2D(noiseMap,tex*.78-vec2(.032,.073)*clock).r;
        gl_FragColor=vec4(mix(vec3(.49,.56,.56),vec3(.076,.111,.18),night),f*f*alpha*(.012+.292*n*n));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const sprayCloud=instances(scene,new T.PlaneGeometry(),droplets,spray,false)
  sprayCloud.renderOrder=2
  const foam=new T.Mesh(new T.PlaneGeometry(22,16),new T.ShaderMaterial({
    uniforms:{clock,night,noiseMap:{value:art.noise}},
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 xy;
      void main(){
        xy=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 xy;
      uniform float clock,night;
      uniform sampler2D noiseMap;
      void main(){
        float r=length(xy*vec2(.76,1.2));
        float n=texture2D(noiseMap,xy*.08-.065*clock*normalize(xy+.001)).r;
        float a=texture2D(noiseMap,xy*.27+vec2(clock*.04,.03)).r;
        float ring=pow(.5+.5*cos(4.4*r-clock*3.4+n*6.),6.);
        float foam=smoothstep(.29,.8,n*.66+.51*a+.29*ring)*(.18+.81*(1.-smoothstep(2.,5.,r)));
        foam+=ring*.38*smoothstep(.4,.83,a)*smoothstep(1.7,3.6,r);
        gl_FragColor=vec4(mix(vec3(.68,.79,.73),vec3(.08,.154,.19),night),foam*(1.-smoothstep(3.,7.5,r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  foam.rotation.x=-Math.PI/2
  foam.position.set(lipX-.17,.027,-90.3)
  scene.add(foam)
}
