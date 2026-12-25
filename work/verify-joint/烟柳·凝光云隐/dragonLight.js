import * as T from 'three'
import {random} from './materials.js'
import {hipJoint} from './dragonProportions.js'

// Both the skin and its wake pass through the same animated lens. Keep the
// depth coordinate so a strand can duck behind a coil or a bank of mist.
export const dragonLens=`
  uniform float dragonScale;
  vec4 projectDragon(vec3 p){
    p.xy*=framing/projectionMatrix[1][1];
    vec4 clip=projectionMatrix*vec4(p*dragonScale,1.);
    clip.xy+=clip.w*aimOffset;
    return clip;
  }`

export const scaleLight=`
  uniform vec3 airflow;
  uniform float wakeClock;
  float pulse(float x,float width){
    float t=x/width;
    return exp(-t*t);
  }
  float passingLight(float along){
    if(dragonScale<2.){
      // The same crest runs across both the glaze and the shed air. Its
      // clock integrates speed so a sprint never restarts a highlight.
      float travel=.308*along-wakeClock;
      float swell=.5+.5*cos(travel+.23*sin(.7*travel+.18*along));
      return .205+.112*airflow.x+(.37+.24*airflow.x+.14*abs(airflow.y))*swell*swell*swell;
    }
    float reveal=pulse(along-8.6*(seconds-.81),9.);
    float sweep=pulse(along-12.*(seconds-3.9),9.8);
    float rise=pulse(along-9.*(seconds-6.87),11.);
    // The light gathers inward ahead of the call, then races to the tail.
    float gather=pulse(along+16.*(seconds-13.44),9.);
    float call=pulse(along-15.*(seconds-13.81),10.);
    float flight=pulse(along-11.*(seconds-17.96),11.);
    return .84*reveal+.83*sweep+.94*rise+.52*gather+1.21*call+.96*flight;
  }`

const spine=`
  uniform sampler2D rig;
  uniform float framing,recession,seconds,veil,breath,eclipse;
  uniform vec2 aimOffset;
  ${dragonLens}
  ${scaleLight}
  // Decode the centre of each spinal joint from the same palette as the skin.
  vec3 joint(int index,vec2 radial){
    vec4 q=texelFetch(rig,ivec2(0,index),0);
    vec4 d=texelFetch(rig,ivec2(1,index),0);
    vec3 anchor=vec3(-.47*float(index),radial);
    vec3 offset=2.*(q.w*d.xyz-d.w*q.xyz+cross(q.xyz,d.xyz));
    offset.z-=recession;
    return offset+anchor+2.*cross(q.xyz,cross(q.xyz,anchor)+q.w*anchor);
  }
  vec3 onSpine(float station,vec2 radial){
    float f=clamp(station,0.,99.999);
    int j=int(f);
    return mix(joint(j,radial),joint(j+1,radial),fract(f));
  }
  vec3 centre(float station){
    return onSpine(station,vec2(0.));
  }
  float appear(){
    return smoothstep(.07,1.32,seconds)*(1.-smoothstep(21.03,23.7,seconds))*(1.-veil);
  }
  // The displaced air trails the animated joints, even when frames are skipped.
  // Limit the reach on the two very fast crossings where the lens also moves.
  vec3 dragAt(float station){
    float s=clamp(station,0.,99.999);
    vec3 a=texelFetch(rig,ivec2(2,int(s)),0).xyz;
    vec3 b=texelFetch(rig,ivec2(2,int(s)+1),0).xyz;
    vec3 v=mix(a,b,fract(s));
    return v*inversesqrt(1.+dot(v,v)*.018);
  }
  vec2 projectSlope(vec3 p){
    return p.xy/max(.1,-p.z);
  }
`
// A common brush for the slipstream and the two returning gusts. The
// geometry carries the long bends. The brush supplies torn, lit edges.
const brush=spine+`
  attribute vec4 path;
  varying vec3 fabric;
  varying vec2 radiance;
  void stroke(vec3 p,vec3 before,vec3 after,float radius,float drift,float taper,vec2 energy){
    vec2 delta=projectSlope(after)-projectSlope(before);
    float speed=length(delta);
    vec2 side=vec2(-delta.y,delta.x)/max(.00001,speed);
    vec2 aspect=vec2(projectionMatrix[0][0]/projectionMatrix[1][1],1.);
    float width=clamp(radius*framing/max(-p.z,.1),.016,.24);
    vec4 clip=projectDragon(p);
    clip.xy+=clip.w*side*aspect*position.y*width;
    gl_Position=clip;
    fabric=vec3(position.y,drift,taper);
    radiance=energy*taper*appear()*smoothstep(.00007,.0017,speed);
  }
`

// A narrow ribbon turns with the rolled joint frame. Its second, wider
// imprint stays behind in the displaced air and presents an edge to the eye.
// The two are submitted together in one instanced draw.
const rideVertex=spine+`
  attribute vec4 path;
  varying vec4 ink;
  varying float light;
  vec3 strand(float s,float u,float loose){
    float side=sign(path.z);
    float along=.47*s;
    float phase=.39*along-.79*wakeClock+path.w;
    float spread=smoothstep(.01,.68,u);
    float outside=max(0.,airflow.y*side);
    float roll=.24+.29*sin(phase)+.17*cos(.63*phase+.11*s);
    roll+=.24*airflow.y*side+.32*sin(1.65*phase+.5)*loose;
    float taper=1.-.59*smoothstep(43.,99.,s);
    float reach=abs(path.z)+.124*sin(1.38*phase+.31);
    reach+=spread*(.38+.59*outside+.18*airflow.x+loose*(.54+.78*airflow.x));
    vec2 radius=taper*reach*vec2(side*cos(roll),sin(roll));
    vec3 p=onSpine(s,radius);
    p+=dragAt(s)*spread*(.08+.62*loose);
    return p;
  }
  void main(){
    float u=uv.x;
    float s=mix(path.x,path.y,u);
    float loose=step(0.,path.w);
    vec3 p=strand(s,u,loose);
    vec3 tangent=strand(s+.74,u+.009,loose)-strand(s-.74,u-.009,loose);
    vec3 radial=p-centre(s);
    vec3 normal=cross(tangent,radial);
    normal*=inversesqrt(max(dot(normal,normal),.00001));
    vec2 axis=tangent.xy+projectSlope(p)*tangent.z;
    vec2 across=vec2(-axis.y,axis.x)/max(.001,length(axis));
    float fade=smoothstep(1.72,5.17,-p.z)*(1.-smoothstep(176.,314.,-p.z));
    float width=mix(.32,1.46,loose)*(.87+.36*airflow.x+.45*u);
    width*=1.-.34*smoothstep(69.,100.,s);
    vec3 offset=mix(normal,vec3(across,0.),loose);
    gl_Position=projectDragon(p+position.y*width*offset);
    float life=smoothstep(0.,.16,u)*(1.-smoothstep(.56,1.,u));
    float stream=.24+.68*airflow.x+.21*abs(airflow.z)+.19*max(0.,sign(path.z)*airflow.y);
    float visibility=fade*smoothstep(.012,.23,length(axis))*(1.-veil);
    float flow=.144*s-.82*wakeClock+path.w;
    ink=vec4(position.y,flow,loose,visibility*life*stream);
    light=passingLight(s*.47);
  }`

const rideFragment=`
  uniform sampler2D hazeField,vapourField;
  uniform float moon,wakeClock;
  varying vec4 ink;
  varying float light;
  void main(){
    float x=ink.y;
    float y=ink.x;
    float fog=ink.z;
    float wave=texture2D(hazeField,vec2(.18*x,.33*y+.046*wakeClock)).r-.5;
    float streak=texture2D(hazeField,vec2(.31*x,1.62*y+.28*wave)).r;
    float curl=texture2D(hazeField,vec2(.094*x+.035*wakeClock,.47+.37*wave)).r-.5;
    float d=y+.43*wave+.136*sin(2.68*x+2.1*curl)+.124*curl;
    vec4 mist=texture2D(vapourField,vec2(.17*x+.11*wave,.5+.34*d));
    float body=(.33+.67*mist.a)*smoothstep(.16,.76,streak+.44*wave+.13*mist.g);
    float density=exp(-4.7*d*d)*body*(1.-smoothstep(.54,.97,abs(y)));
    float aa=clamp(fwidth(d)*.72,.001,.88);
    float edge=exp(-abs(d)/(.033+aa))*.033/(.033+aa);
    float fork=exp(-abs(d-.24*streak-.18*sin(2.41*x+.54*curl))/(.018+aa))*.018/(.018+aa);
    float leaf=smoothstep(.33,.72,streak+.52*wave+.26*curl);
    float thread=(edge+.53*fork)*(.09+.91*leaf)*(1.-fog);
    float glow=ink.w*(.36+.91*light)*(.92+.47*curl);
    vec3 warm=mix(vec3(1.,.47,.096),vec3(1.,.751,.346),streak);
    vec3 air=mix(vec3(.37,.61,.59),vec3(1.,.85,.55),mist.g);
    vec3 color=warm*(2.41*thread+.33*density*(1.-fog))+air*(.265*density*fog);
    color*=mix(vec3(1.),vec3(.67,.76,.85),moon);
    gl_FragColor=vec4(color*glow,glow*(density*.17+thread*.08));
  }`

const filamentVertex=brush+`
  vec3 current(float station){
    float x=(station-path.x)/(path.y-path.x);
    float t=.102*station-.94*seconds+path.z;
    float roll=path.z+.38*sin(t)+.62*sin(.71*t+.035*station);
    float taper=1.-.54*smoothstep(48.,99.,station);
    float open=smoothstep(0.,.74,x);
    float loft=step(0.,path.w);
    float radius=(abs(path.w)+.34*sin(1.47*t)+open*(.63+.31*cos(.72*t))*loft)*taper;
    vec2 radial=radius*vec2(sin(roll),cos(roll));
    vec3 p=onSpine(station,radial);
    p+=dragAt(station)*(.026+.54*open*loft);
    p.xy+=open*loft*vec2(.53*cos(.39*seconds),.42+.93*sin(t*.64));
    return p;
  }
  void main(){
    float x=uv.x;
    float s=mix(path.x,path.y,x);
    // Cubic B-spline with a continuous tangent across joints. In a tight
    // turn the inner edge must stay inside the projected radius of curvature.
    const float spacing=2.1;
    float t=fract(s/spacing);
    float base=s-t*spacing;
    vec3 a=current(base-spacing),b=current(base);
    vec3 c=current(base+spacing),d=current(base+2.*spacing);
    vec3 c1=(c-a)*.5;
    vec3 c2=(c-2.*b+a)*.5;
    vec3 c3=(d-a+3.*(b-c))/6.;
    vec3 p=(a+4.*b+c)/6.+t*(c1+t*(c2+t*c3));
    vec3 velocity=c1+t*(2.*c2+3.*t*c3);
    vec3 acceleration=2.*c2+6.*t*c3;
    vec2 tangent=velocity.xy+projectSlope(p)*velocity.z;
    vec2 bend=acceleration.xy+projectSlope(p)*acceleration.z;
    float speed=length(tangent);
    float curvature=abs(dot(vec2(-tangent.y,tangent.x),bend))/max(.00001,speed*speed*speed);
    float u=.15*s-.93*seconds+path.z;
    float fold=.5+.5*sin(1.67*u+.91*sin(u*2.37));
    float taper=smoothstep(0.,.19,x)*(1.-smoothstep(.59,1.,x));
    float ribbon=(.62+.76*fold+.19*breath)*(.64+.36*taper);
    float close=1.-smoothstep(14.,32.,-p.z);
    float flame=.28+.92*passingLight(s*.47)+.15*eclipse+.11*breath;
    float pinch=1./sqrt(1.+3.8*curvature*curvature*ribbon*ribbon);
    float light=(.17+.83*fold)*flame*(1.-.54*close);
    light*=smoothstep(.12,.74,speed)*smoothstep(.11,.81,pinch);
    float drift=.14*s-.86*seconds+path.z;
    if(path.w<0.){
      // A silk edge rolls with the back, narrowing as it turns edge-on.
      // Leave the delayed bank of mist facing the camera.
      vec3 across=cross(velocity,p-centre(s));
      across*=inversesqrt(max(.00001,dot(across,across)));
      float pass=smoothstep(1.2,2.62,seconds)*(1.-smoothstep(6.9,8.43,seconds));
      float width=(.21+.24*fold)*pinch;
      gl_Position=projectDragon(p+position.y*width*across);
      fabric=vec3(position.y,drift,taper);
      radiance=light*taper*pass*appear()*vec2(.39,1.54);
    }else{
      stroke(p,p-.36*velocity,p+.36*velocity,ribbon*pinch,drift,taper,light*vec2(.91,.83));
    }
  }`

// On the call, two unequal fronts turn up into the cloud bank, then a
// delayed, lower eddy draws back under the neck. Leave the face clear.
const gustVertex=brush+`
  uniform vec3 callOrigin;
  uniform float callAge;
  vec3 outflow(float t,float age){
    float side=sign(path.x);
    float lift=path.y;
    float bend=sin(t*3.64+path.z);
    vec3 p=callOrigin;
    p.z-=recession;
    p.x+=side*(1.21+t*abs(path.x)+2.29*bend*age);
    p.y+=lift*(.75+.77*t+5.11*t*t)+1.46*sin(4.17*t+path.z-.81*age);
    p.y+=.67*sin(t*8.28+path.z*2.-age*2.8)+1.92*age;
    p.z+=-2.49+(.33+2.94*age)*t+.68*bend;
    return p;
  }
  void main(){
    float age=clamp((callAge-path.w)/1.94,0.,1.);
    float echo=step(.9,path.w);
    float rush=1.-(1.-age)*(1.-age)*(1.-age);
    float x=uv.x;
    float t=mix(.12*age+.78*age*age+.16*echo,.19+.89*rush,x);
    float life=smoothstep(0.,.18,age)*(1.-smoothstep(.27,.96,age));
    float taper=smoothstep(.0,.32,x)*(1.-smoothstep(.69,1.,x));
    float radius=(.84+1.63*t+1.26*age)*(.9+.18*sin(7.*t+path.z));
    vec3 p=outflow(t,age);
    float sheen=.48+.61*smoothstep(-.3,.84,cos(9.1*t-4.9*age+path.z));
    vec2 light=mix(vec2(1.24,.49),vec2(.77,.32),echo)*life*sheen*abs(path.y);
    stroke(p,outflow(t-.013,age),outflow(t+.013,age),radius,4.5*t-2.87*age+path.z,taper,light);
  }`

// The valley mist climbs the outside of the coil and returns behind it.
// Place each pass in the dragon's lens so the belly breaks the far bank.
const mistVertex=brush+`
  void main(){
    float age=seconds-13.;
    float lift=smoothstep(11.92,13.65,seconds);
    float part=smoothstep(17.96,19.53,seconds);
    float phase=path.z;
    float a=mix(3.98,-.87,uv.x);
    float surge=.73*age+.29*breath;
    float curl=sin(2.12*a-surge+phase);
    float arc=a+.065*curl;
    vec3 p=centre(${hipJoint}.)+.37*dragAt(${hipJoint}.);
    float radius=9.68+.82*sin(1.32*a-.54*age+phase);
    p.x+=radius*sin(arc)-3.63+.73*sin(.78*age+phase);
    p.z+=6.64*cos(arc)+path.x;
    p.y+=-3.39+1.06*a+.48*curl+.71*breath+path.y;
    p.y+=2.63*smoothstep(.69,2.23,a);
    // The crest falls back to the talons a beat after the call.
    float settle=smoothstep(15.28,17.06,seconds);
    p.y+=1.72*(lift-1.)+1.27*part-.39*settle;
    // Use nested ellipses for the two edges so the inside edge turns
    // with the bank instead of folding back across neighboring segments.
    vec2 across=vec2(-.64*sin(arc),cos(arc));
    float open=smoothstep(.0,.86,abs(cos(arc+.14)));
    float taper=smoothstep(0.,.31,uv.x)*(1.-smoothstep(.705,1.,uv.x));
    float width=path.w*(.86+.19*sin(3.14*a+.53*age+phase))*(.4+.6*open);
    p.xy+=across*position.y*width;
    gl_Position=projectDragon(p);
    fabric=vec3(position.y,arc-.24*surge+phase,taper);
    float stream=(.51+.49*smoothstep(-.5,.31,arc))*(.23+.77*open);
    float weight=mix(.6,1.,smoothstep(1.,2.4,path.w));
    radiance=vec2(lift*(1.-part)*taper*stream*weight,cos(arc));
  }`

const mistFragment=`
  varying vec3 fabric;
  varying vec2 radiance;
  uniform sampler2D hazeField,vapourField;
  uniform float seconds,breath,moon;
  void main(){
    float x=fabric.y,y=fabric.x;
    float eddy=texture2D(hazeField,vec2(.41*x,.24*y+.031*seconds)).r-.5;
    float roll=.18*sin(4.63*x+.64*eddy)+.67*eddy;
    float d=y+roll;
    float air=texture2D(hazeField,vec2(.78*x+.17*eddy,.43*d-.037*seconds)).r-.5;
    float fibre=texture2D(hazeField,vec2(1.03*x,1.35*d+.33*air)).r-.5;
    float fold=d+.47*air+.16*fibre;
    vec4 bank=texture2D(vapourField,vec2(.37*x+.09*eddy,.49+.45*fold));
    float lobe=texture2D(vapourField,vec2(.63*x-.14*d,.6-.36*d+.16*air)).g;
    float crest=smoothstep(.17,.86,bank.g+.29*lobe+.22*air);
    float density=exp(-4.7*fold*fold)*(.63+.42*bank.a+.69*air+.52*fibre);
    float strand=fold-.22-.24*eddy;
    float threads=exp(-49.*strand*strand)*(.38+.74*air);
    float fringe=1.-smoothstep(.51,1.,abs(y));
    float nearBank=smoothstep(-.4,.8,radiance.y);
    float depth=(density+threads)*radiance.x*fringe*mix(.19,.49,nearBank);
    float alpha=1.-exp(-depth);
    vec3 pearl=mix(vec3(.22,.31,.33),vec3(1.08,.99,.83),.28+.67*crest+.16*fold);
    pearl+=vec3(1.,.62,.23)*(.21*threads+.063*breath+.07*nearBank);
    pearl*=mix(vec3(1.),vec3(.62,.75,.9),moon);
    gl_FragColor=vec4(pearl*alpha,alpha);
  }`

const brushFragment=`
  varying vec3 fabric;
  varying vec2 radiance;
  uniform sampler2D hazeField,vapourField;
  uniform float seconds;
  float grain(vec2 st){
    return texture2D(hazeField,st).r;
  }
  void main(){
    float x=fabric.y;
    float y=fabric.x;
    float curl=grain(vec2(.121*x,.23*y+.017*seconds))-.5;
    float fold=.169*sin(1.53*x+.84*curl)+.069*sin(3.8*x-.74)+.56*curl;
    float d=y+fold;
    float wash=grain(vec2(.19*x,.46*d+.32*curl));
    float fibre=grain(vec2(.55*x+.04*curl,1.97*d+.48*wash));
    float drag=grain(vec2(.162*x-.1,5.91*d+.57*wash));
    // Borrow the folds of the game's actual illuminated cloud texture.
    // A second, oblique sampling direction breaks the long symmetry.
    vec2 warp=vec2(.081*curl,.132*(wash-.5));
    vec4 cloud=texture2D(vapourField,vec2(.147*x,.52+.38*d)+warp);
    float bank=texture2D(vapourField,vec2(.245*x-.22*d,.61-.27*y)-warp).g;
    float plume=cloud.a*smoothstep(.09,.68,cloud.g+.31*bank);
    float paper=.61*wash+.22*fibre+.17*drag;
    float split=d+.37*(wash-.5)+.073*sin(3.24*x+.81);
    float depth=abs(split);
    float falloff=1.-smoothstep(.55,.99,abs(y));
    float mist=smoothstep(.14,.74,paper-.37*depth)*(.18+1.3*plume);
    float silk=smoothstep(.39,.82,paper+.086*fibre-.82*depth);
    float pale=smoothstep(.42,.73,.47*fibre+.53*drag);
    // A gently uneven core flanked by a separated dry brush mark.
    float aa=clamp(.58*fwidth(split),.001,.38);
    float width=.0025+.021*silk*fabric.z;
    float edge=1.-smoothstep(0.,width+aa,depth);
    float vein=abs(split-.19*curl-.139*sin(.91*x));
    float twin=1.-smoothstep(0.,.012+aa,vein);
    float fine=(edge*width/(width+aa)+.44*twin*.012/(.012+aa));
    float broken=smoothstep(.42,.77,grain(vec2(.217*x+.37,.49+.14*curl))+.23*wash);
    float filigree=(.32+1.32*pale)*fine*broken*(.19+.98*plume);
    // The finest flakes break off the lit side of the fold. Mip filtering
    // and a footprint fade let them dissolve when the plume recedes.
    vec2 flecks=vec2(x*.94,3.72*split+.42*curl);
    float leaf=smoothstep(.66,.89,grain(flecks));
    float footprint=max(fwidth(flecks.x),fwidth(flecks.y));
    float glints=leaf*leaf*mist*broken*(1.-smoothstep(.037,.19,footprint));
    vec3 fog=mix(vec3(.19,.295,.29),vec3(1.,.69,.35),plume)*(.41*mist+.19*mist*mist);
    vec3 satin=vec3(1.,.52,.128)*silk*(.13+.47*pale)*(.26+.84*plume);
    vec3 gold=vec3(1.,.709,.267)*(filigree*2.21+glints*1.64);
    float depthFade=(.16+.32*(1.-plume))*mist*radiance.x;
    gl_FragColor=vec4((fog*radiance.x+(satin+gold)*radiance.y)*falloff,depthFade*falloff);
  }`

// The illuminated bank is behind the silhouette. It stays broad and soft
// even when a moving flake catches the sun in front of it.
const haloVertex=spine+`
  attribute vec2 bank;
  varying vec2 plane;
  varying float shine;
  void main(){
    float station=bank.x*100.;
    vec3 p=centre(station);
    float neck=1.-smoothstep(1.,17.,station);
    float trail=1.-.48*smoothstep(49.,100.,station);
    p+=dragAt(station)*.20;
    p.y+=(.49+.84*neck)*trail;
    p.z-=.64;
    float radius=(4.97+1.86*neck)*trail;
    // Break the backlight at the call. Keep a rim on the moving coils,
    // letting the cooler sky show through the gap below the chin.
    float scatter=(1.-.57*breath)*(1.-.68*breath*neck);
    shine=(.068+.218*passingLight(station*.47)+.09*eclipse)*(.86-.52*neck)*appear()*scatter;
    vec4 clip=projectDragon(p);
    clip.z=clip.w;
    plane=position.xy;
    float yaw=bank.y+seconds*.19;
    vec2 turn=mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*plane;
    clip.xy+=clip.w*turn*radius*framing/(-p.z)*vec2(projectionMatrix[0][0]/projectionMatrix[1][1],1.);
    gl_Position=clip;
  }`
const haloFragment=`
  varying vec2 plane;
  varying float shine;
  uniform sampler2D hazeField;
  uniform float seconds;
  void main(){
    float r2=dot(plane,plane);
    vec2 uv=plane*vec2(.33,.51)+vec2(seconds*.046,-.024*seconds);
    float mist=texture2D(hazeField,uv).r;
    float halo=exp(-4.02*r2)*max(0.,1.-r2);
    gl_FragColor=vec4(vec3(1.,.505,.138)*halo*shine*(.21+1.49*mist),1.);
  }`

// Each small eddy has one direction and several uneven slivers. Start in
// the rolled frame of the spine, then let the same wind as the cloud bank
// peel them away. The rush at the call follows the sides of the mane.
const foilVertex=spine+`
  attribute vec4 eddy,flake;
  varying vec2 plane;
  varying vec3 lacquer;
  varying float fold;
  vec3 slipstream(float age){
    float s=eddy.w+age*(14.+7.*eddy.y)+1.4*flake.y;
    float roll=eddy.z+.48*age+.22*flake.z+.18*sin(s*.35-1.48*seconds);
    float taper=1.-.72*smoothstep(39.,97.,s);
    float radius=(1.21+age*(.72+.87*eddy.y)+.23*flake.w)*taper;
    vec2 surface=radius*vec2(cos(roll),sin(roll));
    vec3 p=onSpine(s,surface);
    float wind=cos(.39*seconds);
    p+=dragAt(s)*(.64*age*age);
    p.xy+=age*age*vec2(1.47*wind+.39*flake.z,.56+.63*flake.y);
    return p;
  }
  vec3 gust(float age){
    float side=sign(eddy.z);
    float travel=age*(2.-age);
    float turn=abs(eddy.z)+.83*age+.19*flake.z;
    vec3 p=joint(0,vec2(0.));
    p.x+=side*(2.21+travel*(4.24+2.15*eddy.y))+.61*flake.y;
    p.y+=sin(turn)*(1.67+3.2*travel)+age*age*1.9+.33*flake.z;
    p.z+=.68+travel*(.56+2.3*eddy.y)+.31*flake.w;
    return p;
  }
  void main(){
    bool call=eddy.w<0.;
    float age=fract(eddy.x+seconds*(.286+.179*eddy.y)+.059*flake.y);
    if(call)age=clamp((seconds-13.66-.62*eddy.x+.064*flake.y)/1.88,0.,1.);
    float life=smoothstep(0.,.19,age)*(1.-smoothstep(.43,.97,age));
    vec3 p=call?gust(age):slipstream(age);
    vec3 ahead=call?gust(age+.028):slipstream(age+.028);
    vec2 flow=ahead.xy/(-ahead.z)-p.xy/(-p.z);
    vec2 axis=flow/max(.00001,length(flow));
    float spin=flake.z*3.1+age*(5.3+3.6*flake.w);
    float tilt=.39*sin(spin)+.37*flake.y;
    axis=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*axis;
    vec2 crosswise=vec2(-axis.y,axis.x);
    float turn=abs(cos(spin+.42*axis.y-.16*axis.x));
    float catchLight=smoothstep(.73,1.,turn);
    float size=flake.x*flake.x;
    float scale=framing/max(.1,-p.z);
    float distanceFade=smoothstep(.029,.102,scale);
    float lengthwise=clamp(scale*(.022+.093*size),.0026,.021);
    float thickness=clamp(scale*(.005+.013*size)*(.64+.44*turn),.0017,.0048);
    float wave=call?breath:passingLight((eddy.w+17.*age)*.47);
    float energy=appear()*life*(.29+.71*distanceFade)*(.29+.71*flake.x);
    energy*=.46+.85*wave+.19*eclipse;
    float flash=.28+.53*turn+1.84*catchLight*catchLight;
    lacquer=mix(vec3(.83,.359,.052),vec3(1.,.711,.286),catchLight)*flash*energy;
    fold=flake.w;
    plane=position.xy;
    vec4 clip=projectDragon(p);
    vec2 offset=axis*plane.x*lengthwise+crosswise*plane.y*thickness*2.1;
    clip.xy+=clip.w*offset*vec2(projectionMatrix[0][0]/projectionMatrix[1][1],1.);
    gl_Position=clip;
  }`
const foilFragment=`
  varying vec2 plane;
  varying vec3 lacquer;
  varying float fold;
  void main(){
    // Two unequal facets, a narrow fold and a frayed, tapering trailing edge.
    float x=plane.x;
    float y=plane.y+.29*fold*(1.-x*x);
    float taper=max(0.,min((1.+x)*.83,(1.-x)*1.62));
    float width=taper*(.47+.15*fold);
    float pixel=max(.045,.57*fwidth(y));
    float shape=1.-smoothstep(-pixel,pixel,abs(y)-width);
    float face=mix(.38,1.,smoothstep(-pixel,pixel,y+.086*x));
    float glint=shape*face*smoothstep(0.,pixel+.12,taper);
    float fringe=taper*exp(-4.2*y*y)*.132;
    gl_FragColor=vec4(lacquer*(glint+fringe*vec3(1.,.61,.17)),1.);
  }`

export function addDragonLight(dragon,uniforms){
  function add(name,geometry,vertexShader,fragmentShader,order,painted=false){
    const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,
      transparent:true,depthWrite:false,premultipliedAlpha:painted,blending:painted?T.NormalBlending:T.AdditiveBlending,
      side:T.DoubleSide,forceSinglePass:true})
    const mesh=new T.Mesh(geometry,material)
    mesh.name=name
    mesh.layers.set(1)
    mesh.frustumCulled=false
    mesh.renderOrder=order
    dragon.add(mesh)
    return mesh
  }
  function paint(name,shader,paths,fragment=brushFragment){
    const strips=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2,128,1))
    strips.setAttribute('path',new T.InstancedBufferAttribute(new Float32Array(paths.flat()),4))
    strips.instanceCount=paths.length
    return add(name,strips,shader,fragment,-171,true)
  }
  // Signed radius selects the floating banks or the near silk edge.
  const clouds=[
    [0,41,-.31,2.08],[2,54,.24,2.47],[9,58,2.01,1.6],
    [24,71,-1.09,1.59],[42,88,.56,1.87],[62,100,-.31,1.41]
  ]
  const silk=[[7,46,1.41,-1.77],[15,59,-1.7,-1.91],[26,82,2.68,-1.69],[48,99,.61,-1.49]]
  const sweep=paint('云绡',filamentVertex,clouds.concat(silk))
  // Depth, rise, flow phase and half-width. The low bank carries the
  // tail, the near veil crosses the shins and a thinner curl peels away.
  const mist=paint('岚绕',mistVertex,[
    [-7.1,-1.06,1.91,3.54],[-.58,.33,.25,3.05],[.1,.7,4.76,1.12]
  ],mistFragment)
  // Signed reach, vertical sweep, phase, delay from the open jaw.
  paint('回澜',gustVertex,[
    [-16.4,.74,.08,0],[14.8,1.37,2.42,.075],
    [-12.5,-.85,4.11,.22],[16.2,-.61,1.19,.31],
    [-17.9,-1.21,.88,1.04],[18.6,.94,4.52,1.19]
  ])

  const halo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2))
  const banks=[]
  for(let i=0;i<39;i++)banks.push(i/38,i*2.39996)
  halo.setAttribute('bank',new T.InstancedBufferAttribute(new Float32Array(banks),2))
  halo.instanceCount=banks.length/2
  add('云霞',halo,haloVertex,haloFragment,-172)

  const foil=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2))
  const rng=random(91871)
  const eddies=[],flakes=[]
  function cluster(station,angle){
    const start=rng(),speed=rng()
    const count=4+Math.floor(rng()*4)
    for(let i=0;i<count;i++){
      eddies.push(start,speed,angle,station)
      const size=i===0 ? .78+.22*rng() : .17+.61*rng()
      flakes.push(size,2*rng()-1,2*rng()-1,2*rng()-1)
    }
  }
  for(let i=0;i<36;i++)cluster(3+72*rng()**1.52,Math.PI*(1.48*rng()-.24))
  for(const side of [-1,1]){
    for(const arc of [.12,1.58,3.48,5.2])cluster(-1,side*(arc+.34*rng()))
  }
  foil.setAttribute('eddy',new T.InstancedBufferAttribute(new Float32Array(eddies),4))
  foil.setAttribute('flake',new T.InstancedBufferAttribute(new Float32Array(flakes),4))
  foil.instanceCount=flakes.length/4
  add('流箔',foil,foilVertex,foilFragment,-170)
  // Path endpoints, signed distance from the spine and phase. Negative
  // phases bind the narrow threads, positive ones paint the wider wake.
  const wake=paint('乘风',rideVertex,[
    [2,39,-1.59,-.51],[3,46,1.69,-2.84],
    [15,65,1.42,-4.23],[22,72,-1.53,-3.16],
    [49,98,1.62,-.47],[54,100,-1.42,-4.62],
    [4,52,-1.57,1.65],[3,43,1.58,4.09],
    [26,86,-1.27,2.62],[30,90,1.53,.79],
    [67,100,1.24,3.51],[72,100,-1.12,1.13]
  ],rideFragment)
  return riding=>{
    const t=uniforms.seconds.value
    sweep.geometry.instanceCount=clouds.length+(t>1.2&&t<8.43 ? silk.length : 0)
    for(const pass of dragon.children)pass.visible=riding ? pass===wake : pass!==wake
    mist.visible=!riding&&t>11.92&&t<19.53
  }
}
