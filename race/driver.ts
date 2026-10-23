import type {Track} from './track.ts';
import type {VehicleState, DriveInput} from './vehicle.ts';
/** Used by the visible hot-lap showcase and the circuit driving regression. */
export function showcaseInput(track:Track,s:VehicleState,distance:number):DriveInput {
  const target=track.at(distance+6+Math.abs(s.speed)*.25);
  const desired=Math.atan2(-(target.p.x-s.x),-(target.p.z-s.z));
  const error=Math.atan2(Math.sin(desired-s.yaw),Math.cos(desired-s.yaw));
  let curvature=0;
  for(const d of [0,15,35,55])curvature=Math.max(curvature,track.at(distance+d).t.angleTo(track.at(distance+d+15).t)/15);
  const speed=Math.min(44,Math.sqrt(6/Math.max(.002,curvature)));
  return {throttle:s.speed<speed?1:0,brake:s.speed>speed+1?.65:0,steer:Math.max(-1,Math.min(1,error*4.2)),handbrake:false};
}
