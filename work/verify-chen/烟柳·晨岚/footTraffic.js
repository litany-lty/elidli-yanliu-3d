import {MathUtils} from 'three'
import {produceTables} from './stalls.js'

const {sin,cos,PI,abs,max,min,hypot,atan2}=Math
const {smoothstep,clamp,lerp}=MathUtils

// Straight stretches joined by half-circles at the ends. The parameter is
// metres walked, so waiting, yielding or changing speed never skips a corner.
function lane(route,distance) {
  const {from,to,bank,back,start}=route
  const radius=bank ? .56 : .76
  const length=to-from, half=length+PI*radius
  const u=(distance+(back ? half+to-start : start-from))%(2*half)
  const reverse=u>=half
  const d=u%half
  const bend=max(0,d-length)/radius
  const along=min(length,d)+radius*sin(bend)
  const cross=(reverse?-1:1)*radius*cos(bend)
  const angle=bend+(reverse?PI:0)
  const track=reverse?to-along:from+along
  const yaw=bank ? PI+angle*bank : -PI/2+angle
  const across=bank ? bank*(7.83-cross) : cross
  return {track,across,yaw,reverse,bend}
}

function turn(a,b) {
  return atan2(sin(b-a),cos(b-a))
}

function segmentBlocked(x,z,pedestrian,distance) {
  const dx=x-pedestrian.x,dz=z-pedestrian.z
  const along=clamp(-dx*sin(pedestrian.yaw)-dz*cos(pedestrian.yaw),-distance,distance)
  return hypot(dx+sin(pedestrian.yaw)*along,dz+cos(pedestrian.yaw)*along)
}

export function canPass(x,z,point,state){
  if(!state.marketBodies || state.flying || state.flight>.2 || state.launch)return true
  for(const person of state.marketBodies){
    if(abs(point.y-person.y)>1.65 || abs(person.x-x)>1.6 || abs(person.z-z)>1.6)continue
    const radius=person.pole ? .59 : .493
    const reach=person.pole ? .74 : 0
    const next=segmentBlocked(x,z,person,reach)
    if(next<radius && next<segmentBlocked(point.x,point.z,person,reach))return false
  }
  return true
}

export function createWalker(route,seed) {
  const bank=route.bank
  const pole=route.carry==='pole'
  const table=route.carry==='basket' && produceTables.find(t=>t.side===bank&&t.z>route.from&&t.z<route.to)
  const stop=table && table.z-.38
  const walker={pole}
  let distance,offset,velocity,wait,visited,drift,turnOffset,bypass,spawning
  function reset(){
    const path=lane(route,0)
    distance=offset=wait=drift=turnOffset=0
    visited=false
    bypass=false
    spawning=true
    velocity=route.speed
    walker.x=bank?path.across:path.track
    walker.z=bank?path.track:path.across
    walker.yaw=path.yaw
    walker.speed=1
    walker.cycle=seed
    walker.browse=0
    walker.pivot=0
  }
  reset()
  function advance(t,dt,player,bodies,grounded,revealing=false){
    let path=lane(route,distance)
    // Convert the shortened bend into metres on the return lane once.
    // Releasing the detour must never pull a departing walker backwards.
    if(turnOffset*(path.reverse?-1:1)>0){
      distance+=abs(turnOffset)
      turnOffset=0
      path=lane(route,distance)
    }
    const {track,across,yaw,reverse,bend}=path
    if(reverse)visited=bypass=false
    if(table && !reverse && track>stop-4.9 && track<stop-3.85 && grounded &&
        abs(player.z-stop)<4.38 && abs(player.x-table.x)<4.35)bypass=true
    const approaching=table && !reverse && !bypass && !visited
    if(approaching && stop-track<.018){
      const atTable=abs(walker.x-table.x)<1.68
      if(atTable)wait=3.8
      visited=true
    }
    const browsing=wait>0
    const nearTable=table && !reverse && !bypass ? 1-smoothstep(abs(track-stop),.08,3.83) : 0
    const normal=lerp(across,table ? table.x-1.31*bank : across,nearTable)
    const laneMin=bank ? (bank>0?7.06:-9.82) : -1.32
    const laneMax=bank ? (bank>0?9.82:-7.06) : 1.32
    let desired=normal, limit=1
    const along=bank?walker.z:walker.x, side=bank?walker.x:walker.z
    const signTravel=reverse?-1:1
    const straight=bend===0
    // Reserve two passing positions, even when the player occupies one
    // lane. In a narrow gap both directions pass on the wider side.
    if (grounded) {
      const ahead=((bank?player.z:player.x)-along)*signTravel
      const cross=bank?player.x:player.z
      const reach=pole ? .82 : .16
      const inside=bank ? 7.06 : -1.32
      const outside=bank ? 9.3 : 1.32
      const axis=bank||-1
      const obstacle=cross*axis
      const radius=.74
      if(straight && abs(ahead)<4.9 && obstacle>inside-.95 && obstacle<outside+.95){
        const passing=1-smoothstep(abs(ahead),2.26,4.9)
        const own=across*axis
        const margin=pole ? .87 : .81
        let position
        if(nearTable && normal*axis>obstacle && obstacle<8.99){
          position=max(normal*axis,obstacle+margin)
        }else if(obstacle-inside<radius){
          position=max(own,obstacle+.756+(reverse ? .875 : 0))
        }else if(outside-obstacle<radius){
          position=min(own,obstacle-.756-(reverse?0:.875))
        }else{
          position=reverse?max(own,obstacle+margin):min(own,obstacle-margin)
        }
        const slot=clamp(position,inside,max(outside,normal*axis))
        desired=lerp(normal,slot*axis,passing)
        if(ahead>-.06 && abs(cross-side)<radius-.024){
          limit=smoothstep(ahead,reach+.5,reach+1.42)
        }
      }
      if(!straight && hypot(player.x-walker.x,player.z-walker.z)<1.62){
        const dx=player.x-walker.x,dz=player.z-walker.z
        if(-sin(yaw)*dx-cos(yaw)*dz>.04)limit=min(limit,smoothstep(hypot(dx,dz),.64,1.42))
      }
    }
    // Respect an occupied passing lane. Give the loaded porter more room
    // to brake, including the leading basket rather than just the torso.
    for(const other of bodies){
      if(other===walker)continue
      const ahead=((bank?other.z:other.x)-along)*signTravel
      const cross=bank?other.x:other.z
      // Look down the lane before stepping away from the vegetable stall.
      if(table && !reverse && visited && track-stop<3.1 && other.pole &&
          abs(ahead)<1.94 && abs(cross-side)>.85 && abs(cross-across)<.74){
        desired=side
        limit=0
      }
      if(ahead<=0 || ahead>3.05)continue
      const spacing=other.beat ? .61 : pole||other.pole ? .728 : .64
      if(abs(cross-side)>=spacing)continue
      const clearance=.64+(pole ? .73 : 0)+(other.pole ? .73 : 0)
      limit=min(limit,smoothstep(ahead,clearance,clearance+.81))
    }
    if(approaching)limit=min(limit,.17+.83*smoothstep(stop-track,.025,1.53))
    if(browsing)limit=0
    const speed=route.speed*(1+.068*sin(.78*t+seed)+.039*cos(1.32*t+seed))
    velocity=lerp(velocity,limit*speed,1-Math.exp(-(limit<.45?9.4:4.8)*dt))
    let travelled=velocity*dt
    if(approaching)travelled=min(travelled,max(0,stop-track))
    if(browsing)travelled=velocity=0
    distance+=travelled
    const next=lane(route,distance)
    // The player may have crossed the empty market at night. Choose the
    // clear lane before the character fades in, not midway through a step.
    if(grounded && (spawning || revealing)){
      const near=segmentBlocked(player.x,player.z,walker,pole ? .74 : 0)
      if(near<.74)offset=desired-across
    }
    spawning=false
    const sidestep=clamp((desired-across-offset)*4.15,-1.16,1.16)
    offset+=sidestep*dt
    const lateral=clamp(next.across+offset,laneMin,laneMax)
    // Leave room to turn before a blocked bridgehead, instead of
    // holding two walkers on the same arc until the player moves.
    const end=track<(route.from+route.to)*.5 ? route.from : route.to
    const toEnd=abs(next.track-end)
    const obstacle=abs((bank?player.z:player.x)-end)
    const crossDistance=abs(bank?player.x-7.83*bank:player.z)
    const blocked=grounded && crossDistance<1.85 && obstacle<2.22
    const approachingEnd=reverse ? end===route.from : end===route.to
    if(blocked && approachingEnd){
      const space=(obstacle+1.69)*(1-smoothstep(toEnd,.93,10.55))
      const change=clamp(space-abs(turnOffset),0,dt*(straight ? .84 : 1.12))
      turnOffset-=signTravel*change
    }
    const trackPosition=next.track+turnOffset
    const x=bank?lateral:trackPosition, z=bank?trackPosition:lateral
    const dx=x-walker.x,dz=z-walker.z
    const step=hypot(dx,dz)
    const walk=step/max(.0001,dt)
    const angle=step>.0001 ? clamp(turn(next.yaw,atan2(-dx,-dz)),-.71,.71) : 0
    drift=lerp(drift,angle*smoothstep(walk,.07,.65),1-Math.exp(-7*dt))
    const look=browsing ? smoothstep(3.8-wait,0,.69)*smoothstep(wait,0,.82) : 0
    const direction=next.yaw+drift+1.19*(bank||0)*look
    walker.yaw+=turn(walker.yaw,direction)*(1-Math.exp(-11*dt))
    walker.speed=lerp(walker.speed,smoothstep(walk,.023,1.06),1-Math.exp(-12*dt))
    walker.stride=1.21*clamp(walk/1.06,.57,1)
    walker.cycle+=step/(walker.stride*route.size)
    walker.x=x
    walker.z=z
    walker.browse=look
    walker.pivot=look*(1-look)*4
    wait=max(0,wait-dt)
    return walker
  }
  return {body:walker,advance,reset}
}
