import * as THREE from 'three';

// Ambient cube residuals in exposure stops, measured on the static room.
// Four families of diffuse receivers, six independent normal lobes and
// two lighting environments. No screen, camera or view selection inputs.
// Pack independent material-space fields into the unused fourth channel.
// The calibrated RGB illumination grid keeps its original address and mip.
async function surfaceStock57(){
 try{
  const r=await fetch('./assets/light57/stock57.bin');
  if(!r.ok)throw Error('Material fields unavailable');
  const raw=new Uint8Array(await r.arrayBuffer());
  const b=raw[0]===31&&raw[1]===139?new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()):raw;
  if(b.length===850944)return b;
 }catch{}
 return null;
}
function mountStock57(rgba,stock){
 if(!stock)return;
 let p=0;
 function place(x,y,z,w,h,d){
  for(let k=0;k<d;k++)for(let v=0;v<h;v++){
   let a=4*((k+z)*184*198+(v+y)*184+x)+3;
   for(let u=0;u<w;u++,a+=4)rgba[a]=stock[p++];
  }
 }
 place(0,0,0,64,64,64);
 place(64,0,0,40,40,40);
 let z=0;
 for(let rows=1024;rows>=32;rows/=2){
  const slices=Math.ceil(rows/128);
  place(0,64,z,128,Math.min(128,rows)+2,slices*2);z+=2*slices;
 }
 if(p!==stock.length)throw Error('Bad stock registration');
}

// Two single-channel profiles, sampled from the material nodes in the master.
// Levels 64–72 are clear of the upholstery, celadon and wood fields.
async function latheStock62(){
 try{
  const file=await fetch('./assets/room29/lathe62.bin');
  if(!file.ok)return null;
  const a=new Uint8Array(await file.arrayBuffer());
  const z=a[0]===31&&a[1]===139;
  const b=z?new Uint8Array(await new Response(new Blob([a]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()):a;
  if(b.byteLength===83406)return b;
 }catch{}
 return null;
}
function mountLathe62(rgba,profile){
 if(!profile)return;
 let source=0;
 for(let k=0;k<2;k++){
  let z=64;
  for(let level=0;level<=4;level++){
   const slices=Math.max(1,4>>level);
   const w=((k?320:512)>>level)/slices+2,h=(k?64:80)>>level;
   for(let i=0;i<slices;i++,z++){
    for(let row=0;row<h;row++){
     let dst=4*((z*198+row+96*k)*184)+3;
     for(let x=0;x<w;x++,dst+=4)rgba[dst]=profile[source++];
    }
   }
  }
 }
}

export async function indirect(){
 const stock57=surfaceStock57();
 const metal62=latheStock62();
 try{
  const r=await fetch('./assets/light48/fill162.bin');
  if(!r.ok)throw Error('No indirect light grid');
  const bytes=new Uint8Array(await r.arrayBuffer());
  const rgb=bytes[0]===31&&bytes[1]===139?new Uint8Array(await new Response(
   new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()):bytes;
  if(rgb.length!==184*198*86*3)throw Error('Invalid indirect light grid');
  const rgba=new Uint8Array(184*198*86*4);
  for(let i=0,j=0;i<rgba.length;i+=4){rgba[i]=rgb[j++];rgba[i+1]=rgb[j++];rgba[i+2]=rgb[j++];rgba[i+3]=255;}
  mountStock57(rgba,await stock57);
  mountLathe62(rgba,await metal62);
  const map=new THREE.Data3DTexture(rgba,184,198,86);
  map.minFilter=map.magFilter=THREE.LinearFilter;map.generateMipmaps=false;map.needsUpdate=true;
  return map;
 }catch{
  const flat=new THREE.Data3DTexture(new Uint8Array([128,128,128,255]),1,1,1);
  flat.needsUpdate=true;return flat;
 }
}

export const surveyCode=`
uniform highp sampler3D indirectMap;
vec3 offsetLight(vec3 base, float face){
 vec3 at=(base+vec3(0.,33.*face,0.))/vec3(184.,198.,86.);
 if(dusk>=.999)return textureLod(indirectMap,at+vec3(0.,0.,.5),0.).rgb;
 vec3 dayLight=textureLod(indirectMap,at,0.).rgb;
 if(dusk<=.001)return dayLight;
 return mix(dayLight,textureLod(indirectMap,at+vec3(0.,0.,.5),0.).rgb,dusk);
}
vec3 bounceGain(vec3 p,vec3 normal,int k){
 if(!(k==0||k==18||k==1||k==2||k==3||k==4||k==5||k==11||k==15||k==21))return vec3(1.);
 float inside=1.-smoothstep(-.045,.21,p.z);
 if(inside<=0.)return vec3(1.);
 vec3 base=clamp(p*vec3(5.,5.,-5.),vec3(0.),vec3(45.,32.,42.))+.5;
 base.x+=k==0||k==18?138.:k==4?92.:(k==1||k==2)?0.:46.;
 vec3 w=normal*normal;
 vec3 g=vec3(0.);
 if(w.x>.001)g+=w.x*(offsetLight(base,normal.x>=0.?0.:1.)-128./255.);
 if(w.y>.001)g+=w.y*(offsetLight(base,normal.y>=0.?2.:3.)-128./255.);
 if(w.z>.001)g+=w.z*(offsetLight(base,normal.z>=0.?4.:5.)-128./255.);
 return exp2(g*(255./82.*inside));
}
`;
