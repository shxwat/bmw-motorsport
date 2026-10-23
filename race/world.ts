import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
export const ROAD_HALF=8.2;
const UP=new THREE.Vector3(0,1,0);
export interface RoadPoint {p:THREE.Vector3;t:THREE.Vector3;right:THREE.Vector3;distance:number;index:number}
export function makeTrack(){
 const points=[ [0,8,0],[0,12,-190],[100,24,-310],[255,34,-290],[330,31,-180],[272,21,-62],[360,12,75],[295,7,220],[132,14,290],[-38,24,215],[-172,20,255],[-260,12,135],[-215,6,-20],[-125,6,-125],[-65,8,-80],[-65,8,100],[0,8,110] ];
 const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p as [number,number,number])),true,'catmullrom',.35);
 curve.arcLengthDivisions=4000;
 const length=curve.getLength(),count=1200;
 const samples:RoadPoint[]=Array.from({length:count},(_,i)=>{const t=curve.getTangentAt(i/count).normalize();return {p:curve.getPointAt(i/count),t,right:new THREE.Vector3().crossVectors(t,UP).normalize(),distance:i/count*length,index:i};});
 function at(distance:number):RoadPoint{const u=((distance/length)%1+1)%1;const t=curve.getTangentAt(u).normalize();return {p:curve.getPointAt(u),t,right:new THREE.Vector3().crossVectors(t,UP).normalize(),distance:u*length,index:Math.floor(u*count)};}
 function nearest(x:number,z:number,hint?:number){let min=Infinity,best=samples[0];const radius=hint===undefined?count:100;for(let j=hint===undefined?0:hint-radius;j<(hint===undefined?count:hint+radius);j++){const q=samples[(j%count+count)%count];const d=(q.p.x-x)**2+(q.p.z-z)**2;if(d<min){min=d;best=q;}}const dx=x-best.p.x,dz=z-best.p.z;return { ...best,offset:dx*best.right.x+dz*best.right.z,error:Math.sqrt(min)};}
 return {curve,length,samples,at,nearest};
}
export type Track=ReturnType<typeof makeTrack>;
function seeded(seed:number){return ()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};}
export function sky(scene:THREE.Scene){
 const geo=new THREE.SphereGeometry(2600,32,20);
 const mat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{sun:{value:new THREE.Vector3(-.7,.18,-.45).normalize()}},vertexShader:`varying vec3 vPos;void main(){vPos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`varying vec3 vPos;uniform vec3 sun;void main(){vec3 d=normalize(vPos);float h=max(0.,d.y);vec3 col=mix(vec3(.80,.81,.73),vec3(.22,.43,.61),pow(h,.4));float s=max(0.,dot(d,sun));col+=vec3(1.,.70,.35)*pow(s,35.)*.23;col+=vec3(1.,.84,.57)*smoothstep(.9997,.9999,s)*2.;gl_FragColor=vec4(col,1.);}`});
 const dome=new THREE.Mesh(geo,mat);scene.add(dome);
 return dome;
}
function label(text:string,bg='#172426',fg='#edf3e7',width=512,height=128){const c=document.createElement('canvas');c.width=width;c.height=height;const ctx=c.getContext('2d')!;ctx.fillStyle=bg;ctx.fillRect(0,0,width,height);ctx.fillStyle=fg;ctx.font='600 52px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,width/2,height/2);const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;return texture;}
export function createWorld(track:Track){
 const scene=new THREE.Scene();scene.fog=new THREE.FogExp2(0x9caeb2,.00075);sky(scene);
 scene.add(new THREE.HemisphereLight(0xc7e0f1,0x30392a,1.35));
 const sun=new THREE.DirectionalLight(0xffe3b3,2.6);sun.position.set(-140,180,-100);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-38;sun.shadow.camera.right=38;sun.shadow.camera.top=38;sun.shadow.camera.bottom=-38;sun.shadow.camera.near=1;sun.shadow.camera.far=440;sun.shadow.bias=-.0003;sun.shadow.normalBias=.025;scene.add(sun,sun.target);
 const random=seeded(9142);
 // A sampled continuous road surface is also the height source for cars and terrain.
 function ribbon(inner:number,outer:number,material:THREE.Material,height=0){const verts:number[]=[],uvs:number[]=[],indices:number[]=[];for(let i=0;i<=track.samples.length;i++){const q=track.samples[i%track.samples.length];for(const r of [inner,outer]){const p=q.p.clone().addScaledVector(q.right,r);verts.push(p.x,p.y+height,p.z);uvs.push(r,i*.35);}if(i<track.samples.length){const k=i*2;indices.push(k,k+1,k+2,k+1,k+3,k+2);}}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));g.setIndex(indices);g.computeVertexNormals();const m=new THREE.Mesh(g,material);m.receiveShadow=true;scene.add(m);return m;}
 const asphalt=document.createElement('canvas');asphalt.width=asphalt.height=256;const ac=asphalt.getContext('2d')!;const data=ac.createImageData(256,256);for(let i=0;i<data.data.length;i+=4){const n=48+random()*22;data.data.set([n,n+2,n+2,255],i);}ac.putImageData(data,0,0);const asphaltTex=new THREE.CanvasTexture(asphalt);asphaltTex.wrapS=asphaltTex.wrapT=THREE.RepeatWrapping;asphaltTex.repeat.set(.7,.8);asphaltTex.colorSpace=THREE.SRGBColorSpace;asphaltTex.anisotropy=8;
 ribbon(-ROAD_HALF,ROAD_HALF,new THREE.MeshStandardMaterial({map:asphaltTex,roughness:.93}));
 const shoulder=new THREE.MeshStandardMaterial({color:0x7a8071,roughness:1});ribbon(-10,-ROAD_HALF,shoulder,-.03);ribbon(ROAD_HALF,10,shoulder,-.03);
 const white=new THREE.MeshStandardMaterial({color:0xd3d4c9,roughness:.9});ribbon(-7.7,-7.55,white,.018);ribbon(7.55,7.7,white,.018);
 // Curbs, dashed centre-line, rails and their supports each use one draw call.
 function instances(geometry:THREE.BufferGeometry,material:THREE.Material,transforms:{p:THREE.Vector3;yaw:number;scale?:THREE.Vector3;color?:number}[]){const mesh=new THREE.InstancedMesh(geometry,material,transforms.length);const d=new THREE.Object3D();transforms.forEach((v,i)=>{d.position.copy(v.p);d.rotation.set(0,v.yaw,0);d.scale.copy(v.scale||new THREE.Vector3(1,1,1));d.updateMatrix();mesh.setMatrixAt(i,d.matrix);if(v.color!==undefined)mesh.setColorAt(i,new THREE.Color(v.color));});mesh.receiveShadow=true;scene.add(mesh);return mesh;}
 const curbs:{p:THREE.Vector3;yaw:number;color:number}[]=[],rails:{p:THREE.Vector3;yaw:number}[]=[],posts:{p:THREE.Vector3;yaw:number}[]=[],dashes:{p:THREE.Vector3;yaw:number}[]=[];
 for(let d=0;d<track.length;d+=3){const q=track.at(d),yaw=Math.atan2(q.t.x,q.t.z);[-1,1].forEach(side=>{curbs.push({p:q.p.clone().addScaledVector(q.right,side*8).add(new THREE.Vector3(0,.025,0)),yaw,color:Math.floor(d/3)%2?0xd1d2c7:0x973c32});rails.push({p:q.p.clone().addScaledVector(q.right,side*10.7).add(new THREE.Vector3(0,.8,0)),yaw});if(Math.floor(d/3)%2===0)posts.push({p:q.p.clone().addScaledVector(q.right,side*10.7).add(new THREE.Vector3(0,.4,0)),yaw});});if(Math.floor(d/3)%3===0)dashes.push({p:q.p.clone().add(new THREE.Vector3(0,.025,0)),yaw});}
 instances(new THREE.BoxGeometry(.65,.06,3),new THREE.MeshStandardMaterial({roughness:.85}),curbs);
 instances(new THREE.BoxGeometry(.18,.40,3.12),new THREE.MeshStandardMaterial({color:0x939d9b,metalness:.6,roughness:.45}),rails);
 instances(new THREE.BoxGeometry(.15,.9,.15),new THREE.MeshStandardMaterial({color:0x596561}),posts);
 instances(new THREE.BoxGeometry(.12,.025,3),white,dashes);
 // Terrain blends into the road shoulder, avoiding intersections with the driveable surface.
 const ground=new THREE.PlaneGeometry(2300,2300,160,160);ground.rotateX(-Math.PI/2);const pos=ground.attributes.position;const colors:number[]=[];
 for(let i=0;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i);const q=track.nearest(x,z);const base=-7+Math.sin(x*.007)*12+Math.cos(z*.009)*10+Math.sin(x*.028+z*.017)*3;const blend=THREE.MathUtils.smoothstep(q.error,11,70);pos.setY(i,THREE.MathUtils.lerp(q.p.y-1.8,base,blend));const c=new THREE.Color().setHSL(.24+random()*.035,.24+random()*.15,.14+random()*.06);colors.push(c.r,c.g,c.b);}
 ground.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));ground.computeVertexNormals();const terrain=new THREE.Mesh(ground,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));terrain.receiveShadow=true;scene.add(terrain);
 // A continuous ridged massif: layered frequencies make irregular rock faces and summits.
 const massif=new THREE.PlaneGeometry(4800,4800,220,220);massif.rotateX(-Math.PI/2);const mp=massif.attributes.position;const mc:number[]=[];
 const ridge=(x:number,z:number)=>Math.abs(Math.sin(x*.0037+Math.cos(z*.0023)*1.3)*Math.cos(z*.0031-x*.001));
 for(let i=0;i<mp.count;i++){const x=mp.getX(i),z=mp.getZ(i),r=Math.hypot(x-60,z);const fade=THREE.MathUtils.smoothstep(r,540,970);const detail=Math.sin(x*.021+z*.008)*Math.cos(z*.018)*24+Math.sin(x*.063-z*.04)*9;const height=-60+fade*(160+ridge(x,z)*650+detail);mp.setY(i,height);const c=new THREE.Color();if(height>580)c.set(0x9da9a7);else if(height>320)c.set(0x64736e);else c.set(0x3e5246);c.multiplyScalar(.86+random()*.2);mc.push(c.r,c.g,c.b);}
 massif.setAttribute('color',new THREE.Float32BufferAttribute(mc,3));massif.computeVertexNormals();const mountains=new THREE.Mesh(massif,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));scene.add(mountains);
 const treeLocations:{p:THREE.Vector3;yaw:number;scale:THREE.Vector3;color:number}[]=[];const trunks:typeof treeLocations=[];
 for(let i=0;i<2200;i++){const x=-600+random()*1500,z=-650+random()*1400;const q=track.nearest(x,z);if(q.error<17)continue;const base=-7+Math.sin(x*.007)*12+Math.cos(z*.009)*10+Math.sin(x*.028+z*.017)*3;const y=THREE.MathUtils.lerp(q.p.y-1.8,base,THREE.MathUtils.smoothstep(q.error,11,70));const size=3+random()*7;treeLocations.push({p:new THREE.Vector3(x,y+size*.6,z),yaw:random()*6,scale:new THREE.Vector3(size*.45,size,size*.45),color:new THREE.Color().setHSL(.31,.13+random()*.18,.14+random()*.08).getHex()});trunks.push({p:new THREE.Vector3(x,y+size*.2,z),yaw:0,scale:new THREE.Vector3(size*.07,size*.6,size*.07),color:0x4b4738});}
 const tiers=[new THREE.ConeGeometry(1,.65,9).translate(0,-.16,0),new THREE.ConeGeometry(.8,.6,9).translate(0,.1,0),new THREE.ConeGeometry(.55,.5,9).translate(0,.36,0)];
 instances(mergeGeometries(tiers),new THREE.MeshStandardMaterial({roughness:1}),treeLocations);
 instances(new THREE.CylinderGeometry(.8,1,1,5),new THREE.MeshStandardMaterial({roughness:1}),trunks);
 // Starting gantry and a chequered stripe across the tarmac.
 const start=track.at(0),yaw=Math.atan2(start.t.x,start.t.z);const gantry=new THREE.Group();gantry.position.copy(start.p);gantry.rotation.y=yaw;
 const metal=new THREE.MeshStandardMaterial({color:0x253334,metalness:.6,roughness:.5});[-1,1].forEach(s=>{const pole=new THREE.Mesh(new THREE.BoxGeometry(.3,7,.3),metal);pole.position.set(s*10,3.5,0);gantry.add(pole);});const board=new THREE.Mesh(new THREE.BoxGeometry(20.4,1.5,.4),metal);board.position.y=6.8;gantry.add(board);const face=new THREE.Mesh(new THREE.PlaneGeometry(16,1.15),new THREE.MeshBasicMaterial({map:label('M / DRIVE    —    ALPINE RUN'),side:THREE.DoubleSide}));face.position.set(0,6.8,.22);gantry.add(face);const reverseFace=face.clone();reverseFace.position.z=-.22;reverseFace.rotation.y=Math.PI;gantry.add(reverseFace);scene.add(gantry);
 const check=document.createElement('canvas');check.width=128;check.height=16;const cc=check.getContext('2d')!;for(let x=0;x<16;x++)for(let y=0;y<2;y++){cc.fillStyle=(x+y)%2?'#333c3c':'#cdd5ca';cc.fillRect(x*8,y*8,8,8);}const line=new THREE.Mesh(new THREE.PlaneGeometry(16,1.7),new THREE.MeshStandardMaterial({map:new THREE.CanvasTexture(check),side:THREE.DoubleSide}));line.rotation.set(-Math.PI/2,0,-yaw);line.position.copy(start.p).y+=.04;scene.add(line);
 // Distance boards ahead of corners, readable as landmarks at speed.
 [120,330,610,870,1140,1440].filter(d=>d<track.length).forEach((d,i)=>{const q=track.at(d);const sign=new THREE.Group();sign.position.copy(q.p).addScaledVector(q.right,12);sign.rotation.y=Math.atan2(q.t.x,q.t.z)+Math.PI;const plate=new THREE.Mesh(new THREE.PlaneGeometry(2.8,1.4),new THREE.MeshStandardMaterial({map:label(i%2?'‹ ‹ ‹':'› › ›','#d3dbcf','#283b38'),side:THREE.DoubleSide}));plate.position.y=2;sign.add(plate);scene.add(sign);});
 return {scene,sun};
}
