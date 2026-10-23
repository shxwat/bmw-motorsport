import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeVehicle,stepVehicle,TUNES,LapProgress} from '../race/vehicle.ts';
const idle={throttle:0,brake:0,steer:0,handbrake:false};
test('car accelerates, brakes and has bounded top speed',()=>{const s=makeVehicle(); for(let i=0;i<600;i++)stepVehicle(s,{...idle,throttle:1},TUNES[0],1/120); assert(s.speed>35&&s.speed<55); const fast=s.speed; for(let i=0;i<240;i++)stepVehicle(s,{...idle,brake:1},TUNES[0],1/120); assert(s.speed<fast-20); for(let i=0;i<10000;i++)stepVehicle(s,{...idle,throttle:1},TUNES[0],1/120); assert(s.speed<TUNES[0].topSpeed);});
test('steering needs motion and handbrake increases slip',()=>{const a=makeVehicle(),b=makeVehicle(); stepVehicle(a,{...idle,steer:1},TUNES[0],1/60); assert.equal(a.yaw,0); a.vz=b.vz=-25; for(let i=0;i<90;i++){stepVehicle(a,{...idle,steer:.8},TUNES[0],1/120);stepVehicle(b,{...idle,steer:.8,handbrake:true},TUNES[0],1/120);} assert(b.slip>a.slip); assert(a.x<0);});
test('grass slows the car',()=>{const a=makeVehicle(),b=makeVehicle(); a.vz=b.vz=-35; for(let i=0;i<120;i++){stepVehicle(a,idle,TUNES[0],1/120);stepVehicle(b,idle,TUNES[0],1/120,true);} assert(b.speed<a.speed*.7);});
test('lap requires a full forward circuit; reversing at start cannot award a lap',()=>{const p=new LapProgress(1000,0); for(let i=0;i<4;i++){p.update(990);p.update(0);} assert.equal(p.laps,0); for(let i=10;i<=1000;i+=10)p.update(i%1000); assert.equal(p.laps,1);});
const {makeTrack}=await import('../race/world.ts');
test('circuit has no overlapping non-adjacent road sections',()=>{const track=makeTrack();const samples=track.samples.filter((_,i)=>i%10===0);let separation=Infinity;for(let i=0;i<samples.length;i++)for(let j=i+1;j<samples.length;j++){const diff=Math.min(j-i,samples.length-(j-i));if(diff<4)continue;separation=Math.min(separation,Math.hypot(samples[i].p.x-samples[j].p.x,samples[i].p.z-samples[j].p.z));}assert(separation>22,`road sections only ${separation.toFixed(1)}m apart`);assert(track.length>2000);});
test('track projection wraps and finds the same elevation along the loop',()=>{const track=makeTrack();for(let d=0;d<track.length;d+=17){const p=track.at(d);const q=track.nearest(p.p.x,p.p.z);assert(q.error<1.5);assert(Math.abs(q.p.y-p.p.y)<.3);const wrapped=track.at(d+track.length);assert(p.p.distanceTo(wrapped.p)<.0001);}});
test('a driver can complete two physical laps without leaving the circuit',()=>{
 const track=makeTrack(),q=track.at(0),s=makeVehicle(q.p.x,q.p.z,Math.atan2(-q.t.x,-q.t.z)),laps=new LapProgress(track.length,0);
 let road=track.nearest(s.x,s.z),furthest=0;
 for(let frame=0;frame<120*420&&laps.laps<2;frame++){
  const target=track.at(road.distance+6+Math.abs(s.speed)*.25),ahead=track.at(road.distance+25);
  const desired=Math.atan2(-(target.p.x-s.x),-(target.p.z-s.z));const error=Math.atan2(Math.sin(desired-s.yaw),Math.cos(desired-s.yaw));
  const curvature=Math.max(road.t.angleTo(ahead.t)/25,...[15,35,55].map(d=>track.at(road.distance+d).t.angleTo(track.at(road.distance+d+15).t)/15));const speed=Math.min(30,Math.sqrt(4/Math.max(.002,curvature)));
  stepVehicle(s,{throttle:s.speed<speed?1:0,brake:s.speed>speed+1?.55:0,steer:Math.max(-1,Math.min(1,error*5)),handbrake:false},TUNES[0],1/120);
  road=track.nearest(s.x,s.z,road.index);furthest=Math.max(furthest,Math.abs(road.offset));laps.update(road.distance);
 }
 assert.equal(laps.laps,2);assert(furthest<8.2,`driver left road by ${furthest.toFixed(2)}m`);
});
