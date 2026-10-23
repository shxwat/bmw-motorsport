import type {VehicleState} from './vehicle.ts';
/** Four-axis separating-axis test for two car footprints. Rival is kinematic. */
export function resolveCarContact(s:VehicleState,rival:{x:number;z:number;yaw:number;speed:number}) {
 const af={x:-Math.sin(s.yaw),z:-Math.cos(s.yaw)},ar={x:Math.cos(s.yaw),z:-Math.sin(s.yaw)};
 const bf={x:-Math.sin(rival.yaw),z:-Math.cos(rival.yaw)},br={x:Math.cos(rival.yaw),z:-Math.sin(rival.yaw)};
 const dx=s.x-rival.x,dz=s.z-rival.z;let penetration=Infinity,nx=0,nz=0;
 for(const axis of [af,ar,bf,br]){
  const radiusA=2.36*Math.abs(af.x*axis.x+af.z*axis.z)+.94*Math.abs(ar.x*axis.x+ar.z*axis.z);
  const radiusB=2.36*Math.abs(bf.x*axis.x+bf.z*axis.z)+.94*Math.abs(br.x*axis.x+br.z*axis.z);
  const projection=dx*axis.x+dz*axis.z,overlap=radiusA+radiusB-Math.abs(projection);
  if(overlap<=0)return false;
  if(overlap<penetration){penetration=overlap;const sign=projection<0?-1:1;nx=axis.x*sign;nz=axis.z*sign;}
 }
 s.x+=nx*(penetration+.002);s.z+=nz*(penetration+.002);
 const closing=(s.vx-bf.x*rival.speed)*nx+(s.vz-bf.z*rival.speed)*nz;
 if(closing<0){s.vx-=nx*closing*1.025;s.vz-=nz*closing*1.025;}
 s.speed=s.vx*af.x+s.vz*af.z;
 return true;
}
