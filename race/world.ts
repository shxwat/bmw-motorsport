import * as THREE from 'three';
import {mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {createVenue} from './venue.ts';
import {surfaceTexture,asphaltTexture,rubberTexture} from './textures.ts';
import {ROAD_HALF, type Track} from './track.ts';
export {makeTrack, ROAD_HALF, type RoadPoint, type Track} from './track.ts';
function seeded(seed:number){return ()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};}
export const SUN_OFFSET=new THREE.Vector3(-160,95,-110);
export function sky(scene:THREE.Scene){
 const geo=new THREE.SphereGeometry(2600,40,24);
 const mat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{sun:{value:SUN_OFFSET.clone().normalize()}},vertexShader:`varying vec3 vPos;void main(){vPos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`
 varying vec3 vPos;uniform vec3 sun;
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
 void main(){vec3 d=normalize(vPos);float h=max(0.,d.y),s=max(0.,dot(d,sun));
 vec3 col=mix(vec3(.78,.71,.60),vec3(.18,.34,.53),pow(h,.38));
 col+=vec3(1.,.55,.22)*pow(s,12.)*.28;
 vec2 p=d.xz/max(.15,d.y+.12)*2.8;float n=noise(p)*.55+noise(p*2.1)*.28+noise(p*4.2)*.17;
 float clouds=smoothstep(.49,.73,n)*smoothstep(.01,.16,h)*(1.-smoothstep(.55,.95,h));
 col=mix(col,vec3(.80,.78,.72)+pow(s,10.)*vec3(.4,.24,.1),clouds*.5);
 col+=vec3(5.,3.4,1.9)*smoothstep(.99965,.9999,s);
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});const dome=new THREE.Mesh(geo,mat);scene.add(dome);return dome;
}
export function createWorld(track:Track){
 const scene=new THREE.Scene();scene.fog=new THREE.FogExp2(0xaeb8b5,.00072);sky(scene);
 scene.add(new THREE.HemisphereLight(0xb9d4ee,0x434638,1.9));
 const sun=new THREE.DirectionalLight(0xffdfba,3.4);sun.position.copy(SUN_OFFSET);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-26;sun.shadow.camera.right=26;sun.shadow.camera.top=26;sun.shadow.camera.bottom=-26;sun.shadow.camera.near=1;sun.shadow.camera.far=440;sun.shadow.bias=-.0003;sun.shadow.normalBias=.012;scene.add(sun,sun.target);
 const random=seeded(9142);
 // A sampled continuous road surface is also the height source for cars and terrain.
 function ribbon(inner:number,outer:number,material:THREE.Material,height=0){const verts:number[]=[],uvs:number[]=[],indices:number[]=[];for(let i=0;i<=track.samples.length;i++){const q=track.samples[i%track.samples.length];for(const r of [inner,outer]){const p=q.p.clone().addScaledVector(q.right,r);verts.push(p.x,p.y+height,p.z);uvs.push((r+ROAD_HALF)/(ROAD_HALF*2),i/track.samples.length*track.length/32);}if(i<track.samples.length){const k=i*2;indices.push(k,k+1,k+2,k+1,k+3,k+2);}}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));g.setIndex(indices);g.computeVertexNormals();const m=new THREE.Mesh(g,material);m.receiveShadow=true;scene.add(m);return m;}
 const asphaltTex=asphaltTexture();
 ribbon(-ROAD_HALF,ROAD_HALF,new THREE.MeshStandardMaterial({map:asphaltTex,roughness:.88,metalness:0,bumpMap:asphaltTex,bumpScale:.009}));
 const deposits=new THREE.MeshStandardMaterial({map:rubberTexture(),transparent:true,depthWrite:false,roughness:.96,polygonOffset:true,polygonOffsetFactor:-1});ribbon(-ROAD_HALF,ROAD_HALF,deposits,.005);
 const shoulder=new THREE.MeshStandardMaterial({color:0x405446,roughness:1});ribbon(-10.5,-ROAD_HALF,shoulder,-.012);ribbon(ROAD_HALF,10.5,shoulder,-.012);const escape=new THREE.MeshStandardMaterial({color:0x4e5555,roughness:.85});ribbon(-12.5,-10.5,escape,-.018);ribbon(10.5,12.5,escape,-.018);const gravel=new THREE.MeshStandardMaterial({color:0xa39b82,roughness:1});ribbon(-19,-12.5,gravel,-.07);ribbon(12.5,19,gravel,-.07);
 const white=new THREE.MeshStandardMaterial({color:0xd3d4c9,roughness:.9});ribbon(-7.7,-7.55,white,.018);ribbon(7.55,7.7,white,.018);
 // Curbs, dashed centre-line, rails and their supports each use one draw call.
 function instances(geometry:THREE.BufferGeometry,material:THREE.Material,transforms:{p:THREE.Vector3;yaw:number;pitch?:number;scale?:THREE.Vector3;color?:number}[]){const mesh=new THREE.InstancedMesh(geometry,material,transforms.length);const d=new THREE.Object3D();transforms.forEach((v,i)=>{d.position.copy(v.p);d.rotation.set(v.pitch||0,v.yaw,0,'YXZ');d.scale.copy(v.scale||new THREE.Vector3(1,1,1));d.updateMatrix();mesh.setMatrixAt(i,d.matrix);if(v.color!==undefined)mesh.setColorAt(i,new THREE.Color(v.color));});mesh.receiveShadow=true;scene.add(mesh);return mesh;}
 const curbs:{p:THREE.Vector3;yaw:number;pitch?:number;color:number}[]=[],rails:{p:THREE.Vector3;yaw:number;pitch?:number}[]=[],posts:{p:THREE.Vector3;yaw:number;pitch?:number}[]=[];
 for(let d=0;d<track.length;d+=3){const q=track.at(d),yaw=Math.atan2(q.t.x,q.t.z);[-1,1].forEach(side=>{curbs.push({p:q.p.clone().addScaledVector(q.right,side*8).add(new THREE.Vector3(0,.025,0)),yaw,pitch:-Math.atan2(q.t.y,Math.hypot(q.t.x,q.t.z)),color:Math.floor(d/3)%2?0xd1d2c7:0x973c32});rails.push({p:q.p.clone().addScaledVector(q.right,side*12.8).add(new THREE.Vector3(0,.8,0)),yaw,pitch:-Math.atan2(q.t.y,Math.hypot(q.t.x,q.t.z))});if(Math.floor(d/3)%2===0)posts.push({p:q.p.clone().addScaledVector(q.right,side*12.8).add(new THREE.Vector3(0,.4,0)),yaw});});}
 instances(new THREE.BoxGeometry(.65,.06,3),new THREE.MeshStandardMaterial({roughness:.85}),curbs);
 instances(new THREE.BoxGeometry(.18,.40,3.12),new THREE.MeshStandardMaterial({color:0x939d9b,metalness:.6,roughness:.45}),rails);
 instances(new THREE.BoxGeometry(.15,.9,.15),new THREE.MeshStandardMaterial({color:0x596561}),posts);

 // Terrain blends into the road shoulder, avoiding intersections with the driveable surface.
 const ground=new THREE.PlaneGeometry(2300,2300,128,128);ground.rotateX(-Math.PI/2);const pos=ground.attributes.position;const colors:number[]=[];
 for(let i=0;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i);const q=track.nearest(x,z);const base=-2+Math.sin(x*.004)*4+Math.cos(z*.005)*3;const blend=THREE.MathUtils.smoothstep(q.error,20,100);pos.setY(i,THREE.MathUtils.lerp(q.p.y-.55,base,blend));const c=new THREE.Color().setHSL(.21+random()*.035,.2+random()*.1,.13+random()*.035);colors.push(c.r,c.g,c.b);}
 ground.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));ground.computeVertexNormals();const grass=surfaceTexture('grass');const terrain=new THREE.Mesh(ground,new THREE.MeshStandardMaterial({vertexColors:true,map:grass,bumpMap:grass,bumpScale:.1,roughness:1}));terrain.receiveShadow=true;scene.add(terrain);
 // A continuous ridged massif: layered frequencies make irregular rock faces and summits.
 const massif=new THREE.PlaneGeometry(4800,4800,144,144);massif.rotateX(-Math.PI/2);const mp=massif.attributes.position;const mc:number[]=[];
 const ridge=(x:number,z:number)=>Math.abs(Math.sin(x*.0037+Math.cos(z*.0023)*1.3)*Math.cos(z*.0031-x*.001));
 for(let i=0;i<mp.count;i++){const x=mp.getX(i),z=mp.getZ(i),r=Math.hypot(x-60,z);const fade=THREE.MathUtils.smoothstep(r,850,1500);const detail=Math.sin(x*.021+z*.008)*Math.cos(z*.018)*24+Math.sin(x*.063-z*.04)*9;const height=-60+fade*(80+ridge(x,z)*160+detail*.3);mp.setY(i,height);const c=new THREE.Color();if(height>580)c.set(0x9da9a7);else if(height>320)c.set(0x64736e);else c.set(0x3e5246);c.multiplyScalar(.86+random()*.2);mc.push(c.r,c.g,c.b);}
 massif.setAttribute('color',new THREE.Float32BufferAttribute(mc,3));massif.computeVertexNormals();const rock=surfaceTexture('rock');const mountains=new THREE.Mesh(massif,new THREE.MeshStandardMaterial({vertexColors:true,map:rock,bumpMap:rock,bumpScale:1.8,roughness:1}));scene.add(mountains);
 // Three-dimensional broadleaf canopy clusters avoid cross-plane pine silhouettes.
 const foliage:{p:THREE.Vector3;yaw:number;scale:THREE.Vector3;color:number}[]=[],trunks:typeof foliage=[];
 for(let i=0;i<1050;i++){
  const x=-650+random()*1600,z=-740+random()*1600,q=track.nearest(x,z);
  if(q.error<38||(x>-70&&x<75&&z>-265&&z<140))continue;
  const base=-2+Math.sin(x*.004)*4+Math.cos(z*.005)*3;
  const y=THREE.MathUtils.lerp(q.p.y-.55,base,THREE.MathUtils.smoothstep(q.error,20,100)),size=6+random()*8;
  trunks.push({p:new THREE.Vector3(x,y+size*.35,z),yaw:0,scale:new THREE.Vector3(.22+size*.025,size*.7,.22+size*.025),color:0x535044});
  for(let crown=0;crown<4;crown++){
   const theta=random()*Math.PI*2,spread=crown===0?0:size*.2;
   foliage.push({p:new THREE.Vector3(x+Math.cos(theta)*spread,y+size*(.68+random()*.17),z+Math.sin(theta)*spread),yaw:random()*6.28,scale:new THREE.Vector3(size*(.25+random()*.12),size*(.28+random()*.13),size*(.25+random()*.12)),color:new THREE.Color().setHSL(.22+random()*.08,.25+random()*.18,.17+random()*.09).getHex()});
  }
 }
 const canopy=mergeVertices(new THREE.IcosahedronGeometry(1,1));
 const cp=canopy.getAttribute('position');for(let i=0;i<cp.count;i++){const x=cp.getX(i),y=cp.getY(i),z=cp.getZ(i),n=1+.08*Math.sin(x*13+z*7)*Math.sin(y*11-z*5);cp.setXYZ(i,x*n,y*n,z*n);}canopy.computeVertexNormals();
 instances(canopy,new THREE.MeshStandardMaterial({roughness:1}),foliage);
 instances(new THREE.CylinderGeometry(.7,1,1,7),new THREE.MeshStandardMaterial({roughness:1}),trunks);
 // Catch fencing follows the course in one instanced batch, with no per-frame CPU animation.
 const fenceCanvas=document.createElement('canvas');fenceCanvas.width=fenceCanvas.height=64;const fc=fenceCanvas.getContext('2d')!;fc.strokeStyle='#9ba7a4';fc.lineWidth=1.4;for(let n=-64;n<=128;n+=16){fc.beginPath();fc.moveTo(n,0);fc.lineTo(n+64,64);fc.moveTo(n,0);fc.lineTo(n-64,64);fc.stroke();}const fenceMap=new THREE.CanvasTexture(fenceCanvas);fenceMap.wrapS=fenceMap.wrapT=THREE.RepeatWrapping;fenceMap.repeat.set(5,2);fenceMap.colorSpace=THREE.SRGBColorSpace;
 const fences:{p:THREE.Vector3;yaw:number;pitch?:number}[]=[],highPosts:typeof fences=[];
 for(let d=0;d<track.length;d+=8){const q=track.at(d);for(const side of [-1,1]){fences.push({p:q.p.clone().addScaledVector(q.right,side*12.95).add(new THREE.Vector3(0,2.1,0)),yaw:Math.atan2(q.t.x,q.t.z)+Math.PI/2});highPosts.push({p:q.p.clone().addScaledVector(q.right,side*13).add(new THREE.Vector3(0,1.8,0)),yaw:0});}}
 instances(new THREE.PlaneGeometry(8.1,2.6),new THREE.MeshStandardMaterial({map:fenceMap,color:0x69767a,alphaTest:.65,side:THREE.DoubleSide,roughness:.75}),fences);instances(new THREE.BoxGeometry(.07,3.6,.07),new THREE.MeshStandardMaterial({color:0x7e8d8e,metalness:.6,roughness:.6}),highPosts);
 const boardCanvas=document.createElement('canvas');boardCanvas.width=1024;boardCanvas.height=128;const bc=boardCanvas.getContext('2d')!;bc.fillStyle='#19232a';bc.fillRect(0,0,1024,128);bc.fillStyle='#e8e8df';bc.font='italic 700 49px Arial';bc.textAlign='center';bc.fillText('M / DRIVE     MOTORSPORT',512,83);bc.fillStyle='#b84532';bc.fillRect(0,112,1024,16);const boardMap=new THREE.CanvasTexture(boardCanvas);boardMap.colorSpace=THREE.SRGBColorSpace;
 const boards:{p:THREE.Vector3;yaw:number}[]=[];for(let d=190;d<track.length;d+=145){const q=track.at(d);for(const side of [-1,1])boards.push({p:q.p.clone().addScaledVector(q.right,side*12.65).add(new THREE.Vector3(0,.85,0)),yaw:Math.atan2(q.t.x,q.t.z)+side*Math.PI/2});}
 instances(new THREE.PlaneGeometry(11,1.1),new THREE.MeshStandardMaterial({map:boardMap,side:THREE.DoubleSide,roughness:.85}),boards);
 const venue=createVenue(track,scene);let elapsed=0;
 // A small pool ahead of the driver, not thousands of permanent guide meshes.
 const guide=new THREE.InstancedMesh(new THREE.PlaneGeometry(.34,1.35).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({transparent:true,opacity:.48,depthWrite:false,side:THREE.DoubleSide,toneMapped:false}),48);guide.frustumCulled=false;scene.add(guide);const gd=new THREE.Object3D();let guideTimer=1;
 function update(distance:number,speed:number,_braking:number,dt:number){elapsed+=dt;venue.update(elapsed);guideTimer+=dt;if(!guide.visible||guideTimer<.08)return;guideTimer=0;for(let i=0;i<48;i++){const d=distance+9+i*3.4,q=track.at(d),next=track.at(d+20);const curve=q.t.angleTo(next.t)/20;const safe=Math.sqrt(12/Math.max(.002,curve));gd.position.copy(q.p);gd.position.y=track.heightAt(q.p.x,q.p.z,q.index)+.04;gd.rotation.set(-Math.atan2(q.t.y,Math.hypot(q.t.x,q.t.z)),Math.atan2(q.t.x,q.t.z),0,'YXZ');gd.updateMatrix();guide.setMatrixAt(i,gd.matrix);guide.setColorAt(i,new THREE.Color(speed>safe+3?0xff6338:0xb3e95b));}guide.instanceMatrix.needsUpdate=true;if(guide.instanceColor)guide.instanceColor.needsUpdate=true;}
 return {scene,sun,sunOffset:SUN_OFFSET,update,setGuide:(visible:boolean)=>{guide.visible=visible;},setLights:venue.setLights,spectators:venue.spectators};
}

