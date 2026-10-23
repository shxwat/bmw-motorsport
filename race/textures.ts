import * as THREE from 'three';
function noise(x:number,y:number){const n=Math.sin(x*127.1+y*311.7)*43758.5453;return n-Math.floor(n);}
export function surfaceTexture(kind:'grass'|'rock') {
 const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d')!,im=ctx.createImageData(256,256);
 const value=(x:number,y:number,period:number)=>{const cell=256/period;const gx=Math.floor(x/cell),gy=Math.floor(y/cell),fx=x/cell-gx,fy=y/cell-gy;const u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy);const a=noise(gx%period,gy%period),b=noise((gx+1)%period,gy%period),d=noise(gx%period,(gy+1)%period),e=noise((gx+1)%period,(gy+1)%period);return (a+(b-a)*u)*(1-v)+(d+(e-d)*u)*v;};
 for(let y=0;y<256;y++)for(let x=0;x<256;x++){const fine=noise(x,y),coarse=value(x,y,4)*.45+value(x,y,8)*.25+value(x,y,16)*.18+value(x,y,32)*.12;const n=kind==='grass'?85+coarse*130+fine*40:75+coarse*145+fine*35;const i=(y*256+x)*4;im.data[i]=n;im.data[i+1]=n;im.data[i+2]=n;im.data[i+3]=255;}
 ctx.putImageData(im,0,0);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(kind==='grass'?150:45,kind==='grass'?150:45);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
}
export function pineTexture(){
 const c=document.createElement('canvas');c.width=256;c.height=512;const ctx=c.getContext('2d')!;
 let seed=43;const r=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
 ctx.fillStyle='#443d2e';ctx.fillRect(123,100,9,410);
 // Needle clusters with irregular edges, lit on one side, keep a detailed silhouette at speed.
 for(let row=0;row<70;row++){const y=30+row*6.3,w=8+row*1.35;for(let side=-1;side<=1;side+=2){for(let j=0;j<12;j++){const reach=w*r(),px=128+side*reach,py=y+reach*.22+r()*12;const shade=Math.floor(26+r()*25+(side===-1?10:0));ctx.strokeStyle=`rgb(${shade*.64},${shade},${shade*.68})`;ctx.lineWidth=1+r()*2.5;ctx.beginPath();ctx.moveTo(128,y-6);ctx.lineTo(px,py);ctx.stroke();ctx.fillStyle=ctx.strokeStyle;ctx.beginPath();ctx.moveTo(px-3-r()*5,py+7);ctx.lineTo(px,py-8-r()*5);ctx.lineTo(px+4+r()*4,py+8);ctx.fill();}}}
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
}
