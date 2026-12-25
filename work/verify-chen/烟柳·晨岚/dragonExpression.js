import {Euler,Quaternion,Vector3} from 'three'
import {clamp,smoothstep} from './materials.js'

const {sin,abs,floor}=Math

// One blink per window, with room on both sides for a complete recovery.
// Index by elapsed time so a skipped frame or a new summon needs no reset.
function blink(age){
  const cycle=floor(age/5.47)
  const onset=2.04+1.23*sin(cycle*2.21)+.42*sin(cycle*.91)
  const t=age-cycle*5.47-onset
  const down=.087+.012*sin(1.64*cycle)
  const reopen=.31+.046*sin(2.78*cycle)
  const close=smoothstep(t,0,down)-smoothstep(t,down+.035,reopen)
  if(cycle%5!==2)return close
  return close+.64*(smoothstep(t,.39,.461)-smoothstep(t,.476,.619))
}

function flightEyes(path,weights,expression){
  const {age,motion}=path
  const {lookYaw,lookPitch,neckYaw=lookYaw,neckPitch=lookPitch,breathing,exhale,rush}=motion
  // The eyes acquire the target first, then relax as the neck catches up.
  // Small corrections come to rest between fixations.
  const beat=floor(age/1.83)
  const t=age-beat*1.83-.37*sin(beat*2.17)
  const refocus=smoothstep(t,.53,.62)-smoothstep(t,.96,1.18)
  const shift=refocus*(1-.83*rush)
  const yaw=.043*lookYaw+.107*(lookYaw-neckYaw)+.007*shift*sin(2.4*beat+.81)
  const pitch=.058*lookPitch+.102*(lookPitch-neckPitch)+.004*shift*sin(1.9*beat)-.009
  const turn=clamp(abs(lookYaw)*1.7,0,1)
  const narrow=.024+.107*rush+.033*exhale+.061*turn
  const left=blink(age)
  const right=blink(age-.009)
  expression.set(clamp(yaw,-.039,.039),clamp(pitch,-.023,.021),
    narrow+(1-narrow)*left,narrow+(1-narrow)*right)

  // r4 凝视, 瞳心·先兆 (shared by the nostrils), 揭唇 and 余韵·颏髯.
  // Keep the combined lid key positive so the rig identifies each lid
  // by its own signed displacement. Teeth follow the lip key in dragon.js.
  weights[2]=.19+.26*turn+.19*rush+.21*left
  weights[3]=-.155+.37*breathing+.19*rush+.085*turn
  weights[8]=exhale*(.024+.014*rush)
  weights[10]=exhale*(.083+.042*rush)
  return shift*sin(2.4*beat+.81)
}

// The staged pass is rendered through a shifted lens, while the waiting
// dragon lives in world space. In both cases the target is the traveller,
// even if the player orbits the camera. Work in the skull's local axes:
// +X along the muzzle, +Y to the left, +Z up.
export function dragonGaze(player){
  const target=new Vector3(),inverse=new Quaternion(),turn=new Quaternion()
  const angles=new Euler()
  const direction=new Vector3()
  function findTraveller(camera,rig,u){
    target.copy(player)
    target.y+=1.57
    target.sub(camera.position).applyQuaternion(inverse.copy(camera.quaternion).invert())
    const lens=camera.projectionMatrix.elements[5]
    const {x,y}=u.aimOffset.value
    target.x=(target.x*lens+x*target.z*camera.aspect)/u.framing.value
    target.y=(target.y*lens+y*target.z)/u.framing.value
    target.divideScalar(u.dragonScale.value)
    // The foreground figure is very close to the lens during the pass.
    // Carry that sight line a short way into the staged volume to keep the
    // inclination visible in silhouette, including in a narrow viewport.
    if(u.dragonScale.value>2&&target.z<-.1){
      const depth=.265*(u.recession.value-rig.pivot.z)
      target.multiplyScalar(clamp(depth/-target.z,1,5))
    }
    target.z+=u.recession.value
    target.sub(rig.pivot).applyQuaternion(inverse.copy(rig.head).invert())
    direction.copy(target).normalize()
  }
  function nod(rig,u,amount,bow,cant){
    const yaw=Math.atan2(direction.y,Math.max(.21,direction.x))
    const pitch=Math.asin(clamp(direction.z,-1,1))
    angles.set(cant,bow-.172*Math.tanh(3.96*pitch)*amount,
      .37*Math.tanh(1.98*yaw)*amount,'ZYX')
    turn.setFromEuler(angles)
    target.applyQuaternion(inverse.copy(turn).invert())
    // Apply the same rigid correction to the mouth of the cry and to
    // both whisker roots. The base turn already includes the calling pose.
    turn.premultiply(rig.head).multiply(inverse.copy(rig.head).invert())
    u.skull.value.premultiply(turn)
    rig.jaw.sub(rig.pivot).applyQuaternion(turn).add(rig.pivot)
  }
  function fixate(u,strength,drop,shift){
    // Each eye sees a different direction around the bridge of the nose.
    // Subtract its offset after the turn, retaining the actual distance.
    const expression=u.expression.value
    const ahead=Math.max(1,target.x-1.64)
    const left=Math.atan2(target.y-.82,ahead)
    const right=Math.atan2(target.y+.82,ahead)
    const down=Math.atan2(target.z-.415,Math.hypot(ahead,target.y))
    const yaw=-.043*Math.tanh(.88*(left+right))+shift
    const pitch=.036*Math.tanh(2.04*down)-drop
    const converge=.024+.027*(right-left)
    expression.x+=strength*(yaw-expression.x)
    expression.y+=strength*(clamp(pitch,-.038,.021)-expression.y)
    u.convergence.value+=strength*(converge-u.convergence.value)
  }
  function lid(t,start,down,hold,end){
    return smoothstep(t,start,down)-smoothstep(t,hold,end)
  }
  return function focus(t,camera,rig,u,path){
    const expression=u.expression.value
    u.skull.value.copy(rig.call)
    u.convergence.value=.004
    if(path){
      const refocus=flightEyes(path,rig.weights,expression)
      const {regard,rush,exhale,breathing}=path.motion
      u.pupil.value=.29+.59*regard+.153*breathing-.136*rush
      if(regard>0){
        findTraveller(camera,rig,u)
        // Acknowledge the waiting traveller and glance up with the jump.
        // The skipped ceremony has its own arrival clock.
        const arrival=path.age+(path.approaching?0:2.44)
        const bow=lid(arrival,2.63,3.38,3.54,4.48)
        const incline=lid(arrival,2.17,3.14,3.53,4.99)
        const leap=path.phase==='boarding'?lid(path.time,0,.17,.22,.65):0
        const check=lid(arrival,2.39,2.49,2.63,2.76)
        const settle=lid(arrival,3.11,3.32,3.36,3.72)
        const explore=lid(arrival,3.61,3.73,3.85,4.03)
        const release=lid(arrival,4.22,4.31,4.74,4.99)
        // Keep the face as the anchor even when the player waits a long
        // time. With a fresh breath, move attention between the eyes and
        // the sleeves before the weight of the muzzle catches up.
        const rest=smoothstep(arrival,4.84,5.63)
        const glance=rest*refocus*(.43+.57*breathing)
        nod(rig,u,regard,(.063*bow+.023*exhale-.031*leap-.019*rest*breathing)*regard,
          (-.039-.104*incline+.038*bow+.035*rest*(exhale-breathing))*regard)
        fixate(u,regard,.019+.014*check-.021*leap+.014*explore+.009*glance,
          .015+.018*check-.023*explore+.008*release-.017*leap+.017*glance)
        const soften=(.23*settle-.074*leap+.044*exhale-.051*release+.046*abs(glance))*regard
        expression.z+=soften*(1-expression.z)
        expression.w+=.89*soften*(1-expression.w)
        rig.weights[10]+=.085*bow*regard
        rig.weights[8]+=.039*bow*regard
      }
      return
    }
    // First glimpse, check the bell hand, settle on the face. The pupil
    // response takes longer than either saccade. Break eye contact before
    // the muzzle leaves frame, leading the turn back into the wind.
    const glance=lid(t,3.21,3.39,5.04,5.39)
    const watch=lid(t,11.52,11.87,17.04,17.84)
    const near=lid(t,3.72,4.32,4.76,5.3)
    const inhale=lid(t,12.37,13.21,13.36,13.86)
    const release=lid(t,16.08,16.73,17.18,18.06)
    const recognise=lid(t,3.95,4.24,4.42,4.88)
    const soften=lid(t,4.26,4.45,4.51,4.94)
    const hand=lid(t,3.8,3.9,4.055,4.16)
    const returnLook=lid(t,4.53,4.61,4.83,5.15)
    u.pupil.value=.29+.76*near+.12*recognise+.24*watch+.29*release-.12*inhale
    expression.set(0,0,0,0)
    if(glance+watch>0){
      findTraveller(camera,rig,u)
      const follow=lid(t,3.5,4.13,4.88,5.4)
      const bow=lid(t,4.02,4.54,4.58,5.08)
      nod(rig,u,.81*follow+.73*watch,.112*bow+.054*release-.026*returnLook+.039*near,
        -.094*follow+.131*bow-.059*inhale+.053*release)
      const look=.018*hand-.009*returnLook+.016*recognise+.012*near
      const shift=.017*hand+.047*recognise+.029*returnLook
      fixate(u,glance+watch,.013+look+.012*inhale,shift)
      u.convergence.value+=.009*near+.006*returnLook
    }
    function close(time){
      return .36*lid(time,3.31,3.41,3.43,3.61)
        +.46*lid(time,4.58,4.71,4.74,5.04)
        +.73*lid(time,5.32,5.42,5.44,5.68)
        +.66*lid(time,11.57,11.66,11.69,11.91)
        +lid(time,16.68,16.82,16.9,17.24)
    }
    const narrow=.122*glance-.109*recognise+.057*soften+.058*watch+.167*inhale+.101*release
    expression.z=narrow+(1-narrow)*close(t)
    expression.w=narrow+(1-narrow)*close(t-.018)
    rig.weights[2]=Math.max(.08,rig.weights[2]-.31*near+.135*expression.z)
  }
}

// 五爪随身 uses a separate slit mesh. This is the tangent frame of
// its new cornea in bind space, mirrored for the second eye.
export const eyeFrame=`
  const vec3 irisCentre=vec3(1.992,1.,.507);
  const vec3 across=vec3(.601,-.792,.105);
  const vec3 vertical=vec3(-.213,-.031,.977);
`
export const expressionVertex=`
    // The old white reflection cards are replaced by a soft window of
    // moving sky on the cornea, evaluated on both pupil and iris.
    if(id==18){
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    if(part==3&&carving.y>0.){
      float lid=position.y>0.?expression.z:expression.w;
      float inner=smoothstep(1.73,2.28,position.x);
      float relax=smoothstep(.32,.98,pupil);
      rest.z+=carving.y*((.015+.047*inner)*relax-.045*lid);
      rest.x-=carving.y*inner*.026*relax;
    }
    if(part==3&&(id==6||id==16||id==17||id==36||id==37)){
      float side=sign(position.y);
      vec3 mirror=vec3(1.,side,1.);
      vec3 origin=position*mirror-irisCentre;
      float distance2=dot(origin,origin);
      if(distance2<.156){
        vec3 outward=cross(vertical,across);
        float closure=side>0.?expression.z:expression.w;
        if(id==17||id==37){
          // Follow the curvature of the globe as the eye turns. The top
          // and bottom tips of the original spindle stay on its axis.
          vec2 uv=vec2(dot(origin,across),dot(origin,vertical));
          float glance=side*expression.x+convergence;
          vec2 delta=vec2(clamp(glance,-.056,.071),expression.y);
          delta*=1.-smoothstep(.127,.248,sqrt(distance2));
          if(id==37){
            // Retain the narrow tips. Round out the middle of the pupil
            // when it dilates and keep its lower tip clear of the lid.
            float axis=.003-.043*(uv.y-.034);
            float height=clamp(abs(uv.y-.036)*10.,0.,1.);
            delta.x+=(uv.x-axis)*pupil*(1.04+.35*height);
            delta.y-=(uv.y-.036)*(.046+.136*pupil);
            delta.y-=.002*pupil;
          }
          float sag=dot(vec2(1.47,2.42)*(uv+.5*delta),delta);
          rest+=mirror*((across*delta.x+vertical*delta.y-outward*sag)*(1.-.51*closure)
            -outward*(.025*closure));
          // Sample the reflection in corneal coordinates after all eye
          // keys, so the pupil can travel underneath the reflected sky.
          vec3 surface=rest*mirror-irisCentre;
          tooling=vec2(dot(surface,across),dot(surface,vertical));
        }else if(rest.z!=position.z){
          // Follow the swept corner of the authored upper lid and the
          // shallower lower arc. Carry the wet edge with the skin.
          float x=dot(origin,across);
          float y=dot(origin,vertical);
          bool upper=rest.z<position.z;
          // Match both canthi in the tilted tangent frame, including
          // the hooked inner corner where the new upper lid turns down.
          float outer=1.-smoothstep(-.247,-.128,x);
          float inner=smoothstep(.164,.273,x);
          float seam=-.043-.388*x+.052*outer-.003*inner;
          float margin=upper?.131-.385*x-1.747*x*x-.043*inner-.037*outer:
                             -.113-.177*x+.542*x*x+.134*outer*outer-.026*inner;
          float anchor=smoothstep(-.269,-.207,x)*(1.-smoothstep(.236,.302,x));
          float fold=1.-smoothstep(.024,.188,abs(y-margin));
          float reach=closure*anchor*max(fold,carving.z);
          float slide=seam-dot(rest*mirror-irisCentre,vertical)+.31*(y-margin);
          float open=smoothstep(.35,.94,pupil)*(1.-closure);
          float lift=open*fold*anchor*(upper?.017*smoothstep(-.09,.127,x):.009);
          rest+=mirror*((vertical*slide+outward*(upper?.012:.006))*reach+vertical*lift);
        }
      }
    }`

// Tea-dark upper arc, radial fibres and light returned from the lower
// rim. Filter the fine striations away before the iris becomes subpixel.
export const expressionFragment=`
    if(id==17||id==37){
      float side=sign(local.y);
      float closure=side>0.?expression.z:expression.w;
      vec3 iris=vec3(local.x,abs(local.y),local.z)-irisCentre;
      vec2 uv=vec2(dot(iris,across),dot(iris,vertical));
      float pixel=clamp(length(fwidth(uv)),.0001,.126);
      float detail=1.-smoothstep(.003,.019,pixel);
      float under=1.-smoothstep(-.105,.06,tooling.y+.14*tooling.x+.074*closure);
      float glow=.088*wave+.165*breath+.129*hush;
      float fleck=texture2D(hazeField,uv*vec2(5.3,6.1)+.37).r;
      if(id==17){
        vec2 radial=uv-vec2(.003,.024);
        float angle=atan(radial.y,radial.x+.00001);
        float arc=angle+.024*sin(9.*angle+4.6*grain)+.019*cos(3.*angle-7.1*grain);
        float fibre=.166*cos(39.*arc-3.2*grain)+.16*sin(23.*arc+5.4*grain);
        fibre+=.079*sin(64.*arc+11.*grain)+.61*(fleck-.5)+1.37*(carving.w-.16);
        float edge=1.-smoothstep(.58,.99,grain);
        float ring=smoothstep(.03,.38,grain)*edge;
        vec3 amber=mix(vec3(.039,.014,.006),vec3(.74,.254,.041),ring);
        float depth=.082+.73*under+glow+.09*(1.-detail);
        color=amber*depth*(.86+fibre*detail)*(.69+.31*ao);
        float inner=pulse(grain-.64,.106)*under;
        color+=vec3(.284,.154,.027)*inner*(.28+.96*fleck);
        float goldDust=smoothstep(.39,.787,fleck+.32*carving.w+.16*fibre);
        color+=vec3(.185,.107,.026)*ring*under*goldDust*detail;
        float aureole=length(radial*vec2(1.,.75));
        float copper=pulse(aureole-.089,.023)*(.51+.49*cos(34.*arc+2.*grain));
        color+=vec3(.164,.089,.019)*copper*(.22+under);
        color+=vec3(.016,.007,.003)*edge;
        color*=.56+.44*smoothstep(.051,.083,aureole);
      }else{
        color=vec3(.0027,.0013,.00073)+vec3(.004,.006,.009)*rim;
      }
      // A curved strip of the sky over the far ridge. A smaller break
      // in the reflected clouds slides across the pupil independently.
      float lightAngle=dot(key,eye);
      vec2 cornea=vec2(side*tooling.x,tooling.y);
      float horizon=cornea.y+1.37*cornea.x*cornea.x-.016*lightAngle;
      float ridge=texture2D(hazeField,vec2(.46+1.71*cornea.x,.317+.06*lightAngle)).r;
      float pool=smoothstep(.005,.041,horizon+.052*(ridge-.52));
      float skyFalloff=1.-smoothstep(.049,.137,horizon+.041*closure);
      float window=pulse(cornea.x-.036,.125)*skyFalloff;
      float open=1.-smoothstep(.16,.68,closure);
      color+=vec3(.022,.053,.072)*window*pool*open*(.62+.53*ridge);
      vec2 glintUV=cornea-vec2(.062+.033*lightAngle,.049+.012*lightAngle-.012*closure);
      glintUV.y-=glintUV.x*.18;
      float spread=.025+.32*pixel;
      float glass=.025/spread;
      float point=length(glintUV*vec2(1.,1.28))/spread;
      float cloud=1.-smoothstep(.22,1.28,point+.58*(.55-ridge)*detail);
      float dew=pulse(length(glintUV-vec2(.038,-.014)),.007+.23*pixel);
      float glint=glass*open*(cloud+dew*.58+.156*pulse(point,1.94));
      color+=vec3(.9,.959,.99)*glint*(1.085+.5*opening+.31*breath);
      color+=vec3(.091,.082,.051)*open*pulse(horizon+.065,.009)*pulse(cornea.x+.063,.08);
      color=mix(color,vec3(.013,.005,.002),smoothstep(.29,.93,closure));
    }`
