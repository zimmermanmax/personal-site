import * as THREE from 'three';

// Batches contain the evaluated Blender meshes in metres and independent daylight and lamplight visibility.
import {indirect,surveyCode} from './indirect.js';
import {connectBookLight} from './book-light.js';
import {deskShadow} from './desk-shadow.js';
import {transmission,lensCode} from './transmission.js';
import {radiance,reflectedLight,reachUniforms} from './probe.js';
import {paneData,panesGLSL} from './panes.js';
import {winterLens53 as stringExposure56} from './snow-material.js';
const desk=deskShadow();
const base='./assets/walk28/', local='./assets/room29/';
async function read(name){
 const res=await fetch(name==='keepsakes.bin'?'./assets/sport32/'+name:name==='diffuse.bin'?'./assets/light30/'+name:local+name);
 if(!res.ok)throw Error('Room resource unavailable: '+name);
 return res;
}
export async function readInterior(){
 const desc=await (await read('interior.json')).json();
 if(desc.version!==29)throw Error('Unexpected room version');
 return desc;
}
async function packedBytes(part){
 const res=await read(typeof part==='number'?'room-'+part+'.bin':part);
 const packed=await res.arrayBuffer();
 if(new Uint8Array(packed)[0]!==31)return new Uint8Array(packed);
 const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
 return new Uint8Array(await new Response(stream).arrayBuffer());
}
function decode(bytes,b){
 const {n,z,offset}=b;
 let k=offset;
 const attr=(source,name,width,norm=false)=>geo.setAttribute(name,new THREE.BufferAttribute(source,width,norm));
 const geo=new THREE.BufferGeometry();
 function values(lo,sz){
  let a=new Float32Array(n*lo.length);
  for(let j=0;j<lo.length;j++){
   let prev=0,step=sz[j]/65535;
   for(let i=0;i<n;i++){
    prev=(prev+bytes[k+i]+256*bytes[k+n+i])&65535;
    a[i*lo.length+j]=lo[j]+step*prev;
   }
   k+=n*2;
  }return a;
 }
 function stream(width){
  const a=new Uint8Array(n*width);
  for(let j=0;j<width;j++,k+=n)for(let i=0;i<n;i++)a[i*width+j]=bytes[k+i];
  return a;
 }
 attr(values(b.min,b.size),'position',3);
 attr(values(b.uv,b.uvScale),'uv',2);
 // Normals use two octahedral components. Decode once so ray intersections agree with rendering.
 if(b.precise){
  const words=stream(6);
  attr(new Int16Array(words.buffer),'normal',3,true);
 }else{
 const oct=stream(2),norm=new Int8Array(n*3);
 for(let i=0;i<n;i++){
  let x=(oct[i*2]-128)/127,y=(oct[i*2+1]-128)/127,z=1-Math.abs(x)-Math.abs(y);
  if(z<0){let a=x;x=(1-Math.abs(y))*(x<0?-1:1);y=(1-Math.abs(a))*(y<0?-1:1);}
  const sc=127/Math.max(.0001,Math.hypot(x,y,z));norm[3*i]=Math.round(x*sc);norm[3*i+1]=Math.round(y*sc);norm[3*i+2]=Math.round(z*sc);
 }
 attr(norm,'normal',3,true);
 }
 attr(stream(4),'pigment',4,true);attr(stream(4),'finish',4,true);attr(stream(4),'accessibility',4,true);attr(stream(1),'warmth',1,true);attr(stream(3),'bounce',3);
 const idx=n<65536?new Uint16Array(z):new Uint32Array(z);
 let v=0;for(let i=0;i<z;i++){
  v+=bytes[k+i]|bytes[k+i+z]<<8|bytes[k+i+z*2]<<16|bytes[k+i+z*3]<<24;
  if(v<0||v>=n)throw Error('Invalid room index');idx[i]=v;
 }
 geo.setIndex(new THREE.BufferAttribute(idx,1));geo.computeBoundingBox();geo.computeBoundingSphere();return geo;
}
// The patterned kilims have eleven layers 12 micrometres apart. The web
// position stream has up to 156 micrometres per step. Keep the illuminated
// base, mapping the native pattern atlas into its two actual loom frames.
// Spans refer to the validated room29 index order. Using empty triangles
// preserves the spatial draw ranges and leaves the original bindings intact.
function fitKilims(geo,batch){
 const lounge=batch.id===0;
 if(!lounge&&batch.id!==11)return;
 if(batch.z!==(lounge?1033089:407691))throw Error('Unexpected kilim index layout');
 const {position,uv,finish}=geo.attributes,indices=geo.index.array;
 function omit(a,b){indices.fill(indices[a],a,b);}
 if(lounge){
  omit(255222,265824); // lounge motifs
  omit(272346,275418); // hidden textile cap
  omit(370548,372084); // hidden gallery cap below the separate Persian runner
 }else{
  omit(81057,82785);omit(84321,90555); // study motifs
  omit(95451,96987); // hidden textile cap
 }
 const start=lounge?52185:20228,end=lounge?52730:20517;
 const c=lounge?1:Math.cos(.035),s=lounge?0:Math.sin(.035);
 const width=lounge?4.3:3.75,height=lounge?3.2:2.75;
 for(let j=start;j<end;j++){
  const dx=position.getX(j)-(lounge?6.35:4.),dz=position.getZ(j)+(lounge?6.65:3.87);
  const u=.5+(dx*c+dz*s)/width,v=.5+(dx*s-dz*c)/height;
  uv.setXY(j,(12+1512*u)/1536,((lounge?12:1164)+1128*v)/2304);
  finish.array[4*j+2]=4;
 }
}
const replaced={"1":[[74352,107676],[108264,132216],[145788,249021],[631023,631407]],"7":[[129222,137562]],"12":[[250242,266922]]};
// The existing 3,054 autograph triangles are the printing plate. Integrate
// their union at 4x4 subpixels so shared edges and self-crossings stay solid.
// Coordinates are measured in the original ball's local Y,Z plane.
function ballPlate45(geo){
 const indices=geo.index.array,pos=geo.attributes.position;
 const start=254205,end=263367;
 const W=1024,H=256,ink=new Uint16Array(W*H);
 const px=i=>(pos.getZ(indices[i])+1.4448)/.00004+W*2;
 const py=i=>(pos.getY(indices[i])-1.9835)/.00004+H*2;
 for(let i=start;i<end;i+=3){
  const ax=px(i),ay=py(i),bx=px(i+1),by=py(i+1),cx=px(i+2),cy=py(i+2);
  const dir=Math.sign((bx-ax)*(cy-ay)-(by-ay)*(cx-ax));
  if(!dir)continue;
  const x0=Math.ceil(Math.min(ax,bx,cx)-.5),x1=Math.floor(Math.max(ax,bx,cx)-.5);
  const y0=Math.ceil(Math.min(ay,by,cy)-.5),y1=Math.floor(Math.max(ay,by,cy)-.5);
  if(x0<0||x1>=W*4||y0<0||y1>=H*4)throw Error('Autograph registration changed');
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const X=x+.5,Y=y+.5;
   if(dir*((bx-ax)*(Y-ay)-(by-ay)*(X-ax))<0||
      dir*((cx-bx)*(Y-by)-(cy-by)*(X-bx))<0||
      dir*((ax-cx)*(Y-cy)-(ay-cy)*(X-cx))<0)continue;
   ink[(y>>2)*W+(x>>2)]|=1<<((x&3)+4*(y&3));
  }
 }
 indices.fill(0,start,end);
 // Match the Blender staggered mould, 2.45 mm pitch and 0.198 mm height.
 // Keep the radii and radial gradients in linear channels. The same
 // mip chain averages the ink coverage independently in alpha.
 const data=new Uint8Array(W*H*4),s3=Math.sqrt(3);
 let seed=3197;
 const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296-.5);
 const grid=()=>Float32Array.from({length:32*8},random);
 const warpX=grid(),warpY=grid();
 const warp=(g,x,y)=>{
  const i=x>>5,j=y>>5,a=j*32+i,b=j*32+((i+1)&31);
  let u=(x&31)/32,v=(y&31)/32;
  u*=u*(3-2*u);v*=v*(3-2*v);
  return (g[a]+(g[b]-g[a])*u)*(1-v)+(g[(a+32)&255]*(1-u)+g[(b+32)&255]*u)*v;
 };
 for(let y=0,k=0;y<H;y++)for(let x=0;x<W;x++,k++){
  const u=(x+.5)/16+.219*warp(warpX,x,y),v=(y+.5)*9/H+.126*warp(warpY,x,y);
  let a=u-Math.floor(u)-.5,b=(v-Math.floor(v)-.5)*s3;
  const c=a+(a<0?.5:-.5),d=b+(b<0?.5:-.5)*s3;
  if(c*c+d*d<a*a+b*b){a=c;b=d;}
  const rho=Math.sqrt(a*a+b*b),shoulder=rho>.297;
  const width=shoulder?.165:.282,drop=shoulder?.7:.3;
  const t=Math.max(0,Math.min(1,(rho-(shoulder?.297:.015))/width));
  const height=(shoulder?.7:1)-drop*t*t*(3-2*t);
  const slope=.74*.198/2.45*drop*6*t*(1-t)/(width*Math.max(.001,rho));
  let bits=ink[k];bits-=(bits>>1)&0x5555;bits=(bits&0x3333)+((bits>>2)&0x3333);
  bits=(bits+(bits>>4))&0x0f0f;
  data[4*k]=Math.round(height*255);
  data[4*k+1]=Math.round(128+294*a*slope);
  data[4*k+2]=Math.round(128+294*b*slope);
  data[4*k+3]=Math.round(255*((bits+(bits>>8))&31)/16);
 }
 const tex=new THREE.DataTexture(data,W,H);
 tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
 tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;
 tex.generateMipmaps=true;tex.anisotropy=8;tex.needsUpdate=true;
 tex.name='Signed ball | printed ink and mould';
 return tex;
}

// Reuse the measured 12-sided guard sections, eight-sided strap sections
// and six-sided binding threads in the released keepsake. Preserve the
// exact rest coordinates, triangle winding, all dyes and lighting records.
function maskSections45(model,first,seat,seatEnd){
 const runs=[[222558,227226,12],[227226,229590,12],[229590,230514,12],[230514,231438,12],[231438,232650,12],[232650,237894,12],[237894,241986,12],[241986,244062,12],[244062,246138,12],[246138,247350,12],[247350,248562,12],[248562,250926,12],[403146,404526,8],[404526,405906,8],[406290,407286,8],[407286,408282,8],[411210,412242,6],[412242,413274,6],[413274,414306,6],[414306,415338,6]];
 const src=model.index.array,position=model.attributes.position;
 if(src.length!==415338||first!==164340||seat!==337242||seatEnd!==340266)throw Error('Helmet assembly changed');
 const modelIndex=[],objects=[],indices=[],central=[],across=[],along=[];
 const number=new Map(),g=new THREE.BufferGeometry(),point=v=>new THREE.Vector3().fromBufferAttribute(position,v);
 let cursor=first;
 const append=stop=>{for(;cursor<stop;cursor++)if(cursor<seat||cursor>=seatEnd)modelIndex.push(src[cursor]);};
 for(const [a,b,n]of runs){
  append(a);
  const strips=(b-a-6*(n-2))/(6*n),belt=n===8;
  for(let j=0;j<=strips;j++){
   const ring=[],where=a+Math.min(j,strips-1)*6*n;
   for(let k=0;k<n;k++)ring.push(src[where+6*k+(j===strips?5:0)]);
   const v=ring.map(point),center=new THREE.Vector3();
   for(const p of v)center.add(p);
   center.divideScalar(n);
   const u=belt?v[5].clone().add(v[6]).sub(v[1]).sub(v[2]).multiplyScalar(.25):v[0].clone().sub(center);
   const radius=u.length();u.normalize();
   const vertical=belt?v[3].clone().sub(v[0]):v[1].clone().sub(center);
   const axis=new THREE.Vector3().crossVectors(u,vertical).normalize();
   for(const id of ring){
    if(number.has(id))throw Error('Merged guard vertex');
    number.set(id,objects.length);objects.push(id);
    central.push(...center,belt?-radius:radius);across.push(...u);along.push(...axis);
   }
  }
  for(let i=a;i<b;i++){
   const mapped=number.get(src[i]);
   if(mapped===undefined)throw Error('Unknown strap topology');
   indices.push(mapped);
  }
  cursor=b;
 }
 append(src.length);
 for(const [key,attr]of Object.entries(model.attributes)){
  const n=attr.itemSize,arr=new attr.array.constructor(n*objects.length);
  for(let j=0;j<objects.length;j++)for(let k=0;k<n;k++)arr[j*n+k]=attr.array[objects[j]*n+k];
  g.setAttribute(key,new THREE.BufferAttribute(arr,n,attr.normalized));
 }
 g.setAttribute('core45',new THREE.Float32BufferAttribute(central,4));
 g.setAttribute('axis45',new THREE.Float32BufferAttribute(along,3));
 g.setAttribute('band45',new THREE.Float32BufferAttribute(across,3));
 g.setIndex(indices);g.computeBoundingSphere();
 return {guard:g,field:new src.constructor(modelIndex)};
}

const vertex=`
#ifdef GUARD45
attribute vec4 core45;
attribute vec3 axis45,band45;
uniform vec2 viewport45;
uniform float active45;
varying vec3 edgeProfile45;
#endif
attribute vec4 pigment,finish,accessibility;
attribute vec2 keys;
attribute float warmth;
attribute vec3 bounce;
attribute vec4 fieldSky,fieldLamp;
uniform float dusk,pulse;
varying vec3 vP,vN,vMatter,vBounce;
varying vec2 vUV;
varying vec4 vStyle,vAccess,vKeys;
varying float vKind,vHot;
void main(){
 vec4 w=modelMatrix*vec4(position,1.);
 vP=w.xyz;vN=normalize(mat3(modelMatrix)*normal);
 vBounce=bounce*bounce*(1./1024.);
 vMatter=pigment.rgb*pigment.rgb;vKind=floor(pigment.a*255.+.5);
 // The four 4-bit fields are separate area-light projections.
 vec2 hi=floor(keys/16.);
 vKeys=vec4(hi.x,keys.x-16.*hi.x,hi.y,keys.y-16.*hi.y)/15.;
 vStyle=finish;vAccess=accessibility;vHot=warmth;vUV=uv;
 // Recombine independently transported sources before interpolation. A reserved
 // aperture byte leaves moving pieces on the original analytic lighting path.
 vAccess.a=-1.;
 // Carry the ball's original location through pickup. Its analytic
 // lighting flag stays negative, and the gold stamp keeps its metalness.
 if(vKind==32.||vKind==33.){
  vStyle.ba=position.yz-vec2(1.9455,-1.4448);
  vAccess.a+=position.x-.196;
 }
 // Shed the shelf's directional occlusion when the reader lifts a piece.
 // Its recesses stay shaded even while they turn towards the windows.
 if(vKind>=32.&&w.x>.39)vAccess.gb=vec2(mix(.32,1.,smoothstep(.07,.82,vAccess.x)));
 if(vKind>=34.&&vKind<=36.)vUV=position.xy+vec2(.85,-.67)*position.z;
 // Only the 164 original green cup vertices fit this local bound.
 if(vKind==34.)vStyle.b=position.x>.25&&position.y<1.515&&abs(position.z+.624)<.034?1.:0.;
 if(fieldSky.a<.999){
  vec4 daylight=fieldSky*fieldSky,practical=fieldLamp*fieldLamp;
  vAccess.a=daylight.a*4.031558;
  vec3 nearStudy=vP-vec3(4.73,1.282,-4.12),nearWing=vP-vec3(3.151,1.11,-3.022);
  float nearBulb=1.-smoothstep(.04,1.54,min(dot(nearStudy,nearStudy),dot(nearWing,nearWing)));
  float nearCases=1.-smoothstep(-.65,.14,-vP.z);
  float rescue=max(nearBulb,nearCases);
  vBounce=daylight.rgb*mix(vec3(1.),vec3(.052,.091,.151),dusk)
   +practical.rgb*mix(.801,mix(.186,.678,rescue),dusk)
   +vec3(1.,.184,.028)*practical.a*(.83+.24*dusk)*max(.25,1.+2.65*(pulse-1.));
 }
 gl_Position=projectionMatrix*viewMatrix*w;
 #ifdef GUARD45
  // Resolve the swept section perpendicular to its projected axis.
  // Only the raster footprint is padded. The shaded point, hardware,
  // applied lettering and the geometry used for picking stay at rest.
  vec3 centre45=(modelViewMatrix*vec4(core45.xyz,1.)).xyz;
  vec3 direction45=normalize(mat3(modelViewMatrix)*axis45);
  vec3 cross45=cross(direction45,normalize(-centre45));
  float slope45=length(cross45);
  vec3 side45=cross45/max(1.e-7,slope45);
  float lens45=length(side45.xy);
  float fade45=active45*smoothstep(.16,.425,slope45)*smoothstep(.07,.35,lens45);
  float radius45=abs(core45.w);
  if(core45.w<0.){
   vec3 right45=normalize(mat3(modelViewMatrix)*band45);
   float width45=abs(dot(right45,side45))*radius45;
   float depth45=abs(dot(cross(direction45,right45),side45));
   radius45=max(.92*width45+.00084*depth45,width45+.00045*depth45);
  }else{
   // Project the exact six- or twelve-sided section onto its silhouette.
   // The ideal cylinder otherwise overfills the wire at profile angles.
   vec3 right45=normalize(mat3(modelViewMatrix)*band45);
   float a45=abs(dot(right45,side45));
   float b45=abs(dot(cross(direction45,right45),side45));
   float hex45=max(a45,.5*a45+.8660254*b45);
   radius45*=radius45<.001?hex45:max(hex45,max(b45,.8660254*a45+.5*b45));
  }
  float offset45=dot(side45,mat3(modelViewMatrix)*(position-core45.xyz))/max(.00009,radius45);
  float scale45=viewport45.y*projectionMatrix[1][1]*.5/max(.00001,-centre45.z*lens45);
  float radiusPx=radius45*scale45;
  // Give the edge enough support for one box-filtered pixel as the
  // camera moves. Avoid stretching the broad face under the lettering.
  fade45*=1.-(core45.w<0.?.255:.095)*smoothstep(1.68,4.39,radiusPx);
  float pad45=.535+min(.138,.024*radiusPx);
  float extra45=fade45*pad45*offset45;
  if(core45.w<0.)extra45*=smoothstep(.918,.996,abs(offset45));
  gl_Position.xy+=2.*extra45*gl_Position.w*side45.xy/(max(1.e-6,lens45)*viewport45);
  edgeProfile45=vec3(offset45*radiusPx+extra45,radiusPx,fade45);
 #endif

}`;
const fragment=`
uniform float cavity45;
uniform mat4 modelMatrix;
#ifdef GUARD45
varying vec3 edgeProfile45;
#endif
uniform sampler2D kilims,penumbra,oak,oakNormal,hideMap,hideNormal,cloth,original;
uniform highp sampler2DArray reflectionMap;
uniform float dusk,pulse,glazing,railPosition;
uniform vec3 orb60,cap60;
varying vec3 vP,vN,vMatter,vBounce;
varying vec2 vUV;
varying vec4 vStyle,vAccess,vKeys;
varying float vKind,vHot;
const vec3 candle=vec3(1.,.566,.267), ember=vec3(1.,.279,.063);
float sat(float x){return clamp(x,0.,1.);}
float grain(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float marble(vec2 p){vec2 u=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(grain(u),grain(u+vec2(1.,0.)),f.x),mix(grain(u+vec2(0.,1.)),grain(u+1.),f.x),f.y);}
float lineAt(float t,float a,float b,float blur){return smoothstep(a-blur,a+blur,t)*(1.-smoothstep(b-blur,b+blur,t));}
vec3 tweed(float p,float w){
 float t=fract(p);
 vec3 c=mix(vec3(.014,.031,.033),vec3(.055,.091,.066),lineAt(t,.18,.82,w));
 c=mix(c,vec3(.24,.205,.105),lineAt(t,.083,.104,w));
 c=mix(c,vec3(.41,.37,.255),lineAt(t,.438,.477,w));
 c=mix(c,vec3(.215,.064,.036),lineAt(t,.54,.563,w));
 c=mix(c,vec3(.16,.131,.072),lineAt(t,.949,.966,w));
 return mix(c,vec3(.057,.073,.058),smoothstep(.065,.32,w));
}
vec2 mapped(vec3 p,vec3 n){
 vec3 r=abs(n);if(r.x>r.y&&r.x>r.z)return p.zy;
 return r.y>r.z?p.xz:p.xy;
}
// The original 9.8 mm wide meridian lies on a 363 mm radius torus.
// Intersect a ray from the printed paper with its supporting sphere.
// A finite emitter spreads the cast shadow over the 23 mm air gap.
float meridian56(vec3 centre,vec3 toward,float angle,float span){
 vec3 ray=normalize(toward);
 float near56=dot(centre,ray);
 float path56=sqrt(max(.00001,.363*.363-dot(centre,centre)+near56*near56))-near56;
 float gap56=abs(dot(centre+ray*path56,vec3(.8617544,-.3987475,.3136555)));
 float blur56=max(.0006,path56*angle+.41*span);
 float width56=.00491+blur56;
 return (1.-smoothstep(max(0.,.00491-blur56),width56,gap56))
        *min(1.,.00615/blur56)*smoothstep(-.009,.104,near56);
}
float footprintShade(vec2 floorXY,vec4 bounds,vec4 tile){
 vec2 st=(floorXY-bounds.xy)/bounds.zw;
 if(min(st.x,st.y)<.001||max(st.x,st.y)>.999)return 1.;
 vec2 uv=(tile.xy+st*tile.zw)/vec2(2048.,1024.);
 return textureLod(penumbra,uv,0.).r;
}
float grounding(vec3 p){
 vec2 q=vec2(p.x,-p.z);
 if(p.y>-.012&&p.y<.030){
  if(q.y<0.)return footprintShade(q,vec4(3.54,-2.88,2.77,2.88),vec4(1779.,519.,153.,158.));
  return footprintShade(q,vec4(0.,0.,9.1,8.65),vec4(0.,0.,1024.,1024.));
 }
 if(p.y>3.18&&p.y<3.215)return footprintShade(q,vec4(0.,0.,9.,3.1),vec4(1024.,0.,930.,320.));
 if(abs(p.y-.77)<.003)return footprintShade(q,vec4(2.78,3.43,2.44,1.14),vec4(1024.,324.,750.,350.));
 if(abs(p.y-.751)<.003)return footprintShade(q,vec4(2.19,6.49,.92,.92),vec4(1024.,680.,344.,344.));
 if(abs(p.y-.475)<.002)return footprintShade(q,vec4(5.64,5.735,1.42,.83),vec4(1372.,680.,434.,254.));
 if(abs(p.y-.49)<.002)return footprintShade(q,vec4(6.09,5.90,.62,.45),vec4(1780.,330.,256.,185.));
 if(abs(p.y-.639)<.003)return footprintShade(q,vec4(2.825,2.81,.51,.51),vec4(1810.,680.,206.,206.));
 return 1.;
}
float dotL(vec3 n,vec3 delta){return sat(.16+.84*dot(n,normalize(delta)));}
float lamp(vec3 n,vec3 d,float brightness,float soften){return brightness*dotL(n,d)/(soften+dot(d,d));}

#define ROOM_DISTANCE 1
${reflectedLight}
${panesGLSL}
${lensCode}

// The rolled arms turn through every orientation. Blend surface slopes,
// keeping the projection weights continuous and their variance bounded.
// The authored long axis stretches the grain slightly along the panel.
// Rebuild a signed tangent plane from the authored UVs. Both derivatives
// use the same finite pixel and the chart's actual handedness.
vec3 rolledSlope60(vec3 N,vec3 px,vec3 py,vec2 sx,vec2 sy,vec2 slope){
 vec3 u=px*sy.y-py*sx.y;
 vec3 v=py*sx.x-px*sy.x;
 float orientation=sign(sx.x*sy.y-sx.y*sy.x);
 u-=N*dot(N,u);
 vec3 T=(orientation*inversesqrt(max(dot(u,u),1.e-20)))*u;
 vec3 B=cross(N,T);
 B*=sign(dot(B,v))*orientation;
 return T*slope.x+B*slope.y;
}
// The two real window banks form a broad, soft corner in saddle leather.
// Integrating the four bounds before division avoids a horizon cutoff.
float rollBank60(vec2 at,vec2 dir,float ray,float dist,float extent,float cone){
 float side=max(0.,ray),w=.050*side+cone*dist;
 vec2 h=at*side+dir*dist;
 vec2 span=smoothstep(-w,w,h-side*vec2(.065,.18))-smoothstep(-w,w,h-side*vec2(extent,6.24));
 return span.x*span.y;
}
vec3 panelSlope(vec3 p,vec3 N,float axis,float seed,vec3 px,vec3 py,bool legacy65){
 vec3 along=axis<.5?vec3(1.,0.,0.):axis<1.5?vec3(0.,1.,0.):vec3(0.,0.,1.);
 vec3 pitch=vec3(.72)-.17*along;
 vec3 q=p*pitch+seed,dx=px*pitch,dy=py*pitch;
 vec3 w=N*N;w*=w;w*=inversesqrt(dot(w,w));
 vec2 across65=q.yz,dx65=dx.yz,dy65=dy.yz;
 vec3 axes65=vec3(1.);
 if(legacy65){
  // Principal charts in the original 350 mm saddle-leather bake.
  // U, height, depth and side-U origins are in metres. Only at the
  // rounded returns are the three projections smoothly interleaved.
  float hand65=sign(p.z+6.95);
  axes65=vec3(-hand65,1.,hand65);
  vec3 local65=axes65*(p-vec3(2.65,0.,-6.95))-vec3(0.,0.,.74);
  vec4 start65;
  if(axis>1.5){
   if(local65.x<0.)start65=hand65>0.?vec4(.48237,-.39153,.24247,.19437):vec4(.42558,-.53218,.10182,.13758);
   else start65=hand65>0.?vec4(-.29194,-.29404,.33996,.00606):vec4(-.02965,-.57581,.05819,.26835);
  }else if(p.y<.50)start65=hand65>0.?vec4(.33501,-.09051,.32149,.34701):vec4(.03531,-.22188,.19012,.04731);
  else start65=hand65>0.?vec4(.25504,-.67292,-.08692,.07604):vec4(.25883,-.46349,.12252,.07983);
  q=(local65+start65.xyz)/.35;
  dx=axes65*px/.35;dy=axes65*py/.35;
  across65=(local65.zy+start65.wy)/.35;
  dx65=dx.zy;dy65=dy.zy;
 }
 vec2 yz=textureGrad(hideNormal,across65,dx65,dy65).xy*2.-1.;
 if(legacy65)yz=yz.yx;
 vec2 xz=textureGrad(hideNormal,q.xz,dx.xz,dy.xz).xy*2.-1.;
 vec2 xy=textureGrad(hideNormal,q.xy,dx.xy,dy.xy).xy*2.-1.;
 vec3 slope=w.x*vec3(0.,yz)+w.y*vec3(xz.x,0.,xz.y)+w.z*vec3(xy,0.);
 slope*=legacy65?axes65:pitch*1.514;
 return slope-N*dot(N,slope);
}
// Stripe meshes and hems share a continuous length coordinate measured
// over the rolled arm. Filter the twisted yarn before the Nyquist limit.
// Keep the coarser pile in the existing mipmapped fabric texture.
void wovenDrop(vec2 uv,vec3 N,float rough,inout vec3 col,inout vec3 nudge,inout float r){
 vec2 turns=vec2(362.,419.)*uv;
 vec2 pixel=max(abs(dFdx(turns)),abs(dFdy(turns)));
 float strand=1.-smoothstep(.22,.54,max(pixel.x,pixel.y));
 vec2 twist=sin(6.2831853*turns);
 float yarn=twist.x*twist.y*strand;
 float pile=texture2D(cloth,uv*.532).r-.26887;
 float fuzz=(marble(uv*540.)-.5)*(1.-smoothstep(.68,1.79,540.*max(pixel.x/362.,pixel.y/419.)));
 col*=1.024+3.25*pile+.084*yarn+.232*fuzz;
 vec3 warp=vec3(N.y,-N.x,0.);
 nudge=.047*strand*(twist.y*warp+twist.x*cross(N,warp));
 r=clamp(mix(.865,rough,.56)-.026*yarn-.95*pile,.73,.92);
}
// Follow the plant's own surface coordinates. In addition to the genus,
// each thin West blade carries its age from the original growth study.
bool stoneware41(){
 int code=int(vStyle.r*255.+.5);
 return code==102||code==79||(code==117&&vMatter.r>.30);
}
void shelfSurface41(vec3 p,vec3 N,inout vec3 col,inout float rough,out vec3 relief){
 vec3 dx=dFdx(p),dy=dFdy(p);
 float px=max(length(dx),length(dy));
 float closeDetail=1.-smoothstep(.0011,.0056,px);
 float broadDetail=1.-smoothstep(.0048,.016,px);
 vec2 surface=p.xy+vec2(.391,-.64)*p.z;
 float height=0.;
 if(vUV.x>.25){
  int code=int(vStyle.r*255.+.5);
  bool fern=code==124||code>=135;
  bool west=code==94||code==124;
  float growth=floor(.5*vUV.x);
  float u=clamp(vUV.x-(growth*2.+.5),0.,1.);
  float v=abs(vUV.y),age=growth/255.;
  vec2 span=fwidth(vUV);
  float mottling=(marble(surface*(fern?64.:49.))-.5)*broadDetail;
  float life=(.5+.65*mottling)*.60+age*.40;
  vec3 deep=fern?vec3(.0185,.063,.0222):vec3(.0086,.0482,.0168);
  vec3 medium=fern?vec3(.0666,.1812,.0319):vec3(.0395,.1651,.0331);
  vec3 young=fern?vec3(.2542,.4452,.0762):vec3(.2195,.3813,.0612);
  vec3 blade=mix(deep,medium,sat((life-.19)/.30));
  blade=mix(blade,young,sat((life-.49)/.35));
  if(!fern){
   float veinage=.50+.52*(marble(surface*112.)-.50)+age*.126;
   float speckle=smoothstep(.673,.745,veinage);
   blade=mix(blade,vec3(.6172,.6308,.1529),.69*speckle*closeDetail);
  }
  // Broaden the vein by the blade's projected footprint before it
  // becomes subpixel. Let the broad pigment take over at shelf scale.
  float midWidth=fern?.071:.036;
  float width=midWidth+.54*span.y;
  float mid=.65*(1.-smoothstep(.004,width,v))*(midWidth/width);
  float phase=(u-(fern?.308:.196)*pow(v,1.38))*(fern?14.13717:21.04867);
  float spread=(fern?14.13717:21.04867)*(span.x+.29*span.y);
  float arc=abs(sin(phase)),gate=1.-smoothstep(.19,1.54,spread);
  float line=.25*(1.-smoothstep(.007,.14+.44*spread,arc))*gate/(1.+2.3*spread);
  float ribs=max(mid*(1.-smoothstep(.18,.86,span.y)),line);
  vec3 vein=fern?vec3(.4072,.5647,.1384):vec3(.4508,.5149,.1413);
  col=mix(mix(col,blade,west?.88:.38),vein,ribs);
  // The thin wax coat breaks up into very fine relief at arm's length.
  float minute=(marble(surface*1470.)-.5)*(1.-smoothstep(.00012,.00049,px));
  height=(.34*minute+ribs)*(fern?.000034:.000078);
  rough=clamp(rough+.04*minute-.027*ribs+.024*mottling,.318,.618);
 }else if(stoneware41()){
  // The glazed clay and the unglazed foot share a material ID with
  // the plant. Only the thrown, glazed body has this second reflection.
  float wash=(marble(surface*57.)-.5)*broadDetail;
  float fleck=marble(surface*813.);
  float detail=1.-smoothstep(.00027,.00088,px);
  col*=1.+.67*wash;
  col=mix(col,vec3(.1022,.0369,.0144),.30*smoothstep(.763,.923,fleck)*detail);
  rough=clamp(.302-.125*wash+.03*(fleck-.5)*detail,.236,.375);
  height=.000024*fleck*detail;
 }else{
  // Matte clay, wet peat, pieces of bark, perlite and the plant stems.
  float grainScale=rough>.65?193.:112.;
  col*=1.+(marble(surface*grainScale)-.5)*closeDetail*(rough>.65?.36:.1);
 }
 vec3 right=cross(dy,N),up=cross(N,dx);
 float jac=dot(dx,right);
 vec3 slope=(right*dFdx(height)+up*dFdy(height))*(sign(jac)/max(1.e-12,abs(jac)));
 relief=-slope*inversesqrt(1.+30.*dot(slope,slope));
}

// Contact extends across neighbouring channels, unlike the pebbles which
// are pressed into each piece separately. Use the unlifted ball coordinates.
float handling45(vec3 P){
 vec2 q=P.zy+P.x*vec2(.51,-.72);
 float a=marble(q*18.2+vec2(3.2,8.1));
 float b=marble((P.xy+vec2(.41,.24)*P.z)*42.6+.67*a);
 return smoothstep(.22,.78,.61*a+.39*b);
}
// Filter the height and both components of the radial gradient over the
// projected pixel ellipse. Grazing views still resolve the longer direction.
float ballFinish(vec3 p,vec2 uv,vec3 localP,inout vec3 col,inout vec3 N,inout float r){
 float palm=handling45(localP);
 bool rubber=col.r<.04&&r>.54;
 bool edge=col.r>.22&&col.r<.4&&col.g<.09;
 bool panel=col.r>.45&&col.g<.23;
 vec2 du=dFdx(uv),dv=dFdy(uv);
 vec3 dx=dFdx(p),dy=dFdy(p);
 vec2 size=vec2(.1568,.03819172);
 vec3 grainPrint=textureGrad(original,uv/size,du/size,dv/size).rgb;
 float pixel=max(length(du),length(dv));
 float hide=step(.1,col.r)*(1.-step(.28,col.g));
 float press=mix(.475,1.,hide*step(.4,col.r));
 float dye=marble(uv*32.)-.5;
 float cloud=marble(uv*81.+1.56*dye)-.5;
 float rub=smoothstep(.60,.92,marble(uv*19.+cloud*.13))*hide;
 float fibre=(marble(uv*3270.)-.5)*(1.-smoothstep(.000095,.00035,pixel));
 float crown=grainPrint.r-.4;
 // Compressed hide turns lighter at a channel lip. Slightly darker,
 // smoother high areas catch a wide highlight where the hand rests.
 float high=smoothstep(.20,.86,grainPrint.r);
 if(panel||edge){
  float edgeRub=(edge?.79:.11)*palm*(.73+.27*cloud);
  col*=mix(vec3(1.035,.994,.964),vec3(.896,.823,.777),palm*(.69+.31*high));
  col+=vec3(.067,.043,.021)*edgeRub;
  r+=.031-palm*(.051+.041*high);
 }else if(rubber){
  // The exposed shoulder polishes first. Keep the rolled-in rubber deep.
  col+=vec3(.014,.010,.006)*palm*(.68+.32*dye);
  r-=.079*palm;
 }
 col*=1.+press*(.172*dye+.137*cloud+.257*crown+.065*fibre);
 col=mix(col,col*vec3(1.052,1.137,1.176),rub);
 r=clamp(r-.043*rub-.103*crown+.025*fibre,.37,.81);
 vec3 U=cross(dy,N),V=cross(N,dx);
 float jac=dot(dx,U);
 vec2 slope=(grainPrint.gb*255.-128.)/294.;
 vec3 shift=(dot(du,slope)*U+dot(dv,slope)*V)*(sign(jac)/max(abs(jac),1.e-14));
 shift*=inversesqrt(1.+1.25*dot(shift,shift));
 N=normalize(N+shift*press*(1.-.137*palm*hide));
 // Keep the silver marker on its original face. Clamp the footprint inside
 // the clear border, since the mould itself repeats into adjoining panels.
 vec2 at=(localP.zy-vec2(0.,.038))/vec2(.16384,.04096)+.5;
 vec2 da=dFdx(at),db=dFdy(at);
 float coverage=textureGrad(original,at,da,db).a;
 vec2 st=abs(at-.5);
 float fade=1.-smoothstep(.135,.49,max(length(da),length(db)));
 // Pressure follows the original silver mark at handwriting scale.
 // A dry nib leaves less pigment below the rolled pebbles. The plate's
 // coverage and the physical edge positions remain exactly the same.
 vec2 write=localP.zy*vec2(44.,69.);
 float load=marble(write+vec2(3.76,-2.22));
 float wet=marble(write*2.36+vec2(.58,.77)*load);
 float pressure=.73+.27*smoothstep(.125,.805,.67*load+.33*wet);
 float trough=1.-smoothstep(.062,.567,grainPrint.r);
 float deposit=pressure*(1.-(.40-.14*load)*trough);
 return coverage*deposit*fade*step(.066,localP.x)*(1.-step(.5,max(st.x,st.y)));
}

${desk.glsl}
${surveyCode}
// The original noise was evaluated on local coordinates before the
// furniture groups were rotated and translated into the room.
float solid57(vec3 q){
 return textureLod(indirectMap,q/vec3(184.,198.,86.),0.).a;
}
// A cylindrical chart follows each physical stair, expanded by radius
// as well as height. Adjacent texels guard the cut across each turn.
float tread62(vec2 chart,vec2 size,float level,float row){
 vec2 xy=chart*size*exp2(-level);
 float strips=max(1.,4.*exp2(-level));
 float stretch=size.x*exp2(-level)/strips;
 float ix=min(strips-1.,floor(xy.x/stretch));
 float sheet=72.-2.*strips+max(0.,level-2.)+ix;
 return solid57(vec3(1.+xy.x-ix*stretch,
     row+clamp(xy.y,.5,size.y*exp2(-level)-.5),sheet+.5));
}
float lathe62(vec3 local,float radius,vec3 du,vec3 dv,bool stone){
 float span=stone?.09:.145;
 vec2 size=stone?vec2(512.,80.):vec2(320.,64.);
 vec2 chart=vec2(fract(atan(-local.z,local.x)*.1591549431),
      (local.y+(stone?.181:.089)-radius)/span);
 // Analytic footprint through the angle seam, including foreshortening.
 vec2 axis=local.xz/radius;
 vec2 tangent=vec2(axis.y,-axis.x)*(.1591549431*size.x/radius);
 vec2 dA=vec2(dot(du.xz,tangent),dot(dv.xz,tangent));
 vec2 dB=(vec2(du.y,dv.y)-vec2(dot(du.xz,axis),dot(dv.xz,axis)))*(size.y/span);
 vec2 rate=dA*dA+dB*dB;
 float level=clamp(.5*log2(max(1.,.613*max(rate.x,rate.y))),0.,4.);
 float j=floor(level),band=stone?0.:96.;
 return mix(tread62(chart,size,j,band),tread62(chart,size,min(4.,j+1.),band),level-j);
}
vec2 sawn57(vec2 uv, float level){
 // Independent scales across the grain. Each edge has its neighbour's
 // guard texel for bilinear interpolation between consecutive strips.
 float rows=1024.*exp2(-level);
 float strips=max(1.,rows*(1./128.));
 float first=32.-4.*strips+max(0.,level-3.)*2.;
 float y=min(.999999,uv.y)*rows;
 float tile=floor(y/128.);
 vec3 sample57=vec3(clamp(128.*uv.x,.5,127.5),65.+y-128.*tile,first+tile+.5);
 return vec2(solid57(sample57),solid57(sample57+vec3(0.,0.,strips)));
}
vec2 turned57(vec2 local,vec2 span){
 vec2 uv=clamp(local*(1./.48)+.5,0.,1.);
 float lod=clamp(log2(max(1.,max(span.x*128.,span.y*1024.)*(.76/.48))),0.,4.999);
 float j=floor(lod);
 return mix(sawn57(uv,j),sawn57(uv,j+1.),lod-j);
}
vec2 hideMount57(vec3 p){
 // Local x and y of the 129.8 degree reading chair and its upholstery.
 vec2 d=vec2(p.x-2.57,-p.z-2.51);
 return vec2(dot(d,vec2(-.640110,-.768284)),dot(d,vec2(.768284,-.640110)));
}
float specular(vec3 N,vec3 V,vec3 L,float rough){
 float p=2./max(.0038,rough*rough)-2.;
 return pow(max(0.,dot(N,normalize(V+normalize(L)))),max(p,1.0))*(p+2.)*.035;
}
// The probe grid cannot see the 18 mm feet of the chessmen. Integrate
// the stem and foot on the board's own ray, before the screen return.
// Fade to zero on a change of file or rank and at grazing incidence.
vec2 turnedBand(vec2 p,vec2 d,float invY,float invD,vec4 band,float penumbra,float spread){
 vec2 t=(band.xy+vec2(.0005))*invY;
 vec2 q=p+d*(.5*(t.x+t.y));
 bool back=abs(q.y)>.21;
 vec2 centre=vec2(clamp((floor(q.x/.07)+.5)*.07,-.245,.245),sign(q.y)*(back?.245:.175));
 vec2 delta=centre-p;
 float u=clamp(dot(delta,d)*invD,t.x,t.y);
 float radius=back?band.w:band.z;
 float blur=penumbra+u*spread;
 float f=1.-smoothstep(radius-blur,radius+blur,length(delta-u*d));
 f*=radius*radius/(radius*radius+.6*blur*blur);
 vec2 edge=abs(q-centre);
 f*=1.-smoothstep(.026,.035,max(edge.x,edge.y));
 return q.y<0.?vec2(f,0.):vec2(0.,f);
}
vec2 overBoard(vec2 p,vec3 ray,float r,float footprint){
 if(ray.y<=.09)return vec2(0.);
 float iy=1./ray.y,id=1./max(.025,dot(ray.xz,ray.xz));
 float w=.0012+min(.002,.21*footprint),s=.52*r*r;
 vec2 f=turnedBand(p,ray.xz,iy,id,vec4(.001,.012,.016,.020),w,s);
 f=max(f,turnedBand(p,ray.xz,iy,id,vec4(.012,.037,.008,.013),w,s));
 f=max(f,turnedBand(p,ray.xz,iy,id,vec4(.037,.064,.011,.011),w,s));
 return f*smoothstep(.09,.24,ray.y);
}
// Resolve the tall windows inside the room probe's broad highlight. A
// rough finish, or a distant pane, spreads the reflection over the bars.
// Soft angular integral over the actual bars and open panes of one wall.
// Work in the vertical plane through the reflected ray. Keeping the ray
// homogeneous avoids a singular division at grazing incidence.
float metalWall42(float d,vec2 origin,vec3 ray,float stepX,float countX,float cone){
 if(ray.z<=0.||d<=0.)return 0.;
 vec4 h=vec4(.18,3.12,3.28,6.24)-origin.y;
 vec4 rise=max(vec4(.00001),cone*sqrt(d*d+h*h));
 vec4 y=smoothstep(-rise,rise,h*ray.z-d*ray.y);
 float vertical=max(0.,(y.y-y.x)+(y.w-y.z));
 vec2 sides=vec2(.065,stepX*countX-.065)-origin.x;
 vec2 span=max(vec2(.00001),cone*sqrt(d*d+sides*sides));
 vec2 x=smoothstep(-span,span,sides*ray.z-d*ray.x);
 // Subtract the integrated area of the 130 mm uprights, including
 // the two partial silhouettes when a reflection crosses a corner.
 vec4 bars=vec4(1.,2.,3.,4.)*stepX-origin.x;
 vec4 width=max(vec4(.00001),cone*sqrt(d*d+bars*bars));
 vec4 off=ray.z*bars-d*ray.x;
 vec4 extent=smoothstep(-width,width,off+ray.z*.065)-smoothstep(-width,width,off-ray.z*.065);
 float opaque=dot(extent,vec4(1.,1.,1.,countX-4.));
 return max(0.,x.y-x.x-opaque)*vertical;
}
// A rectangular strip behind the diffuser, projected in the tilted lamp plane.
// Integrate the GGX marginal over the source, including the change in reflected
// direction across a pixel. The shell's base and clear coat share this lobe.
float strip47(vec3 p,vec3 ray,float cone,bool lifted){
 vec3 d=(lifted?vec3(.813,1.842,-.655):vec3(.317,1.7515,-.655))-p;
 vec2 up=vec2(.49239,.87038);
 float facing=dot(ray.xy,up);
 float t=dot(d.xy,up)/max(.025,facing);
 vec3 h=t*ray-d;
 vec2 q=vec2(dot(h.xy,vec2(up.y,-up.x)),h.z);
 vec2 blur=max(.0013,t*cone)*sqrt(vec2(1.)+pow(vec2(abs(dot(ray.xy,vec2(up.y,-up.x))),abs(ray.z))/max(.18,facing),vec2(2.)));
 vec2 bound=vec2(.007,.0955);
 vec2 a=q+bound,b=q-bound;
 vec2 energy=.5*(a*inversesqrt(a*a+blur*blur)-b*inversesqrt(b*b+blur*blur));
 return energy.x*energy.y*smoothstep(.04,.22,facing)*smoothstep(.0,.015,t);
}
// Reflection of the ivory binding at the edge of the bay. The source is
// partially hidden from its board by the shell. Use an ellipsoid for this
// penumbra only. No change to the book or to shadowing on other surfaces.
vec3 shelf47(vec3 p,vec3 ray,float cone,vec3 remote){
 float toFront=(.325-p.x)/max(.012,ray.x);
 vec2 mouth=p.yz+ray.yz*toFront;
 float pen=.003+min(.13,toFront*cone);
 float escape=lineAt(mouth.x,1.408,1.763,pen)*lineAt(mouth.y,-.8032,-.505,pen)*smoothstep(.015,.19,ray.x);
 vec3 wall=reflectBox(p,ray,vec3(.021,1.407,-.882),vec3(.34,1.767,-.503));
 float wash=smoothstep(1.443,1.705,wall.y);
 vec3 local=vec3(.174,.076,.031)*(.116+.884*wash);
 float t=(p.z+.80318)/max(.012,-ray.z);
 vec3 h=p+t*ray;
 float edge=.003+min(.10,t*cone);
 float book=lineAt(h.x,.109,.325,edge)*lineAt(h.y,1.407,1.736,edge)*smoothstep(.02,.22,-ray.z);
 vec3 d=vec3(.317,1.7515,-.655)-h;
 float d2=max(.008,dot(d,d));
 vec3 mask=h+clamp(dot(vec3(.176,1.583,-.654)-h,d)/d2,0.,1.)*d-vec3(.176,1.583,-.654);
 float lit=smoothstep(.006,.015,dot(mask,mask));
 float paper=.099*max(0.,dot(d.xy,vec2(.49239,.87038)))*d.z/(d2*(d2+.004))*(.16+.84*lit);
 vec3 page=vec3(1.,.82,.565)*(.092+paper);
 local=mix(local,page,book);
 return mix(local,remote,escape);
}
// Soft reflections of the centre and lower cage bars on the green chin cup.
// The points below are the measured centres of the existing swept profiles.
float rail47(vec3 p,vec3 ray,vec3 a,vec3 b,float cone){
 vec3 at=a-p,span=b-a;
 vec3 u=span-dot(span,ray)*ray;
 float s=clamp(-dot(at,u)/max(1.e-8,dot(u,u)),0.,1.);
 at+=span*s;
 float t=dot(at,ray);
 float blur=.00068+cone*abs(t);
 return (1.-smoothstep(.0028-blur,.0028+blur,length(at-t*ray)))*smoothstep(.0,.009,t)*min(1.,.0039/blur);
}

float paneLight(vec3 p,vec3 ray,float rough){
 vec2 dist=vec2(9.015-p.x,8.415+p.z)/max(vec2(.0001),vec2(ray.x,-ray.z));
 float t=min(dist.x,dist.y);
 if(t>13.)return 0.;
 bool side=dist.x<dist.y;
 vec3 hit=p+ray*t;
 float x=side?-hit.z:hit.x,width=side?2.1:1.8;
 float blur=.04+t*rough*rough*.52;
 float aperture=lineAt(x,.065,side?8.335:8.935,blur)*lineAt(hit.y,.18,6.24,blur);
 float rail=abs(hit.y-3.2),stile=abs(fract(x/width+.5)-.5)*width;
 float bars=1.-smoothstep(.0,.12+blur,min(rail,stile));
 return aperture*(1.-.85*bars/(1.+6.*blur))*(side?vAccess.b:vAccess.g);
}

// The brass reflectors are 40 mm deep. Integrate a horizontal strip
// over its apparent angle. Separate the receiver normal and the cosine
// at the emitter so shadows do not climb onto the shelf above it.
float stripIrradiance(vec3 L, vec3 N, vec2 aim, float span){
  float r2=.0026+dot(L.yz,L.yz);
  float e=L.x-span, f=L.x+span;
  float arc=f*inversesqrt(f*f+r2)-e*inversesqrt(e*e+r2);
  L.x-=clamp(L.x,-span,span);
  float inv=inversesqrt(.001+dot(L,L));
  float receive=.13+.87*max(0.,dot(L,N)*inv);
  float beam=max(0.,dot(L.yz,aim)*inv);
  return receive*beam*arc/(.028+r2);
}
// Desk, cut to scale. A 0.78 mm line can be narrower than a single
// sample across the grain. Integrate both edges over the pixel footprint.
float deskBand(float x,float radius,float w){
 w=max(.00008,w);
 return smoothstep(-w,w,x+radius)-smoothstep(-w,w,x-radius);
}
vec3 deskLines(vec3 p,vec3 N,vec3 span){
 vec2 edge=vec2(1.2,.55)-abs(p.xz-vec2(4.,-4.));
 float top=min(edge.x,edge.y),side=max(edge.x,edge.y);
 float dark=0.,light=0.;
 if(p.y>.76982&&N.y>.91&&top<.107){
  float w=clamp(0.73*(edge.x<edge.y?span.x:span.z),.00013,.026);
  dark=deskBand(top-.03964,.00064,w)+deskBand(top-.04615,.00115,w)+deskBand(top-.04939,.00039,w);
  light=deskBand(top-.04140,.000395,w)+deskBand(top-.04779,.00038,w);
  // Keep the stepped diamond on the outer corners.
  if(p.x>5.03&&side<.125){
   float rho=dot(abs(edge-vec2(.073)),vec2(1.));
   float f=clamp(0.73*(span.x+span.z),.00025,.03);
   float inlay=1.-smoothstep(-f,f,rho-.010);
   dark+=1.-smoothstep(-f,f,rho-.013)-inlay+1.-smoothstep(-f,f,rho-.0062);
   light+=inlay-1.+smoothstep(-f,f,rho-.0062);
  }
 }else if(abs(N.y)<.16&&p.y<.74&&(edge.y<.0003||p.x>5.1997)){
  float w=clamp(0.73*span.y,.0001,.025);
  float endCut=smoothstep(-w,w,side-.0325);
  dark=deskBand(p.y-.709,.00125,w)*endCut;
  light=deskBand(p.y-.714,.00065,w)*endCut;
 }
 return vec3(1.)-min(1.,dark)*vec3(.708,.762,.794)+min(1.,light)*1.94*vec3(.98,.94,.768);
}
uniform float stringExposure56;
// Integral over the detector square cut by one projected straight edge.
float stringArea56(float dist,vec2 span){
 float major=max(.0000001,max(span.x,span.y)),b=min(span.x,span.y)/major;
 float x=dist/major,t=max(0.,.5*(1.+b)-abs(x));
 return abs(x)<=.5*(1.-b)?.5+x:.5+sign(x)*(.5-.5*t*t/max(b,1.e-7));
}
void main(){
 vec3 dx56=dFdx(vP),dy56=dFdy(vP);
 vec3 deskFootprint=abs(dx56)+abs(dy56);
 vec3 p=vP,N=normalize(vN)*(gl_FrontFacing?1.:-1.),V=normalize(cameraPosition-p);
 int k=int(vKind+.5);float r=clamp(vStyle.r,.105,.98),metal=vStyle.g,seed=vStyle.w,axis=vStyle.b*255.;
 bool edgeCord65=k==5&&vUV.x< -2.&&abs(vUV.y+64.)<2.;
 bool piping65=vStyle.r>.83;
 if(edgeCord65){axis=0.;seed=(piping65?78.:162.)/255.;}
 float cottonCoverage71=1.;
 vec3 col=vMatter;
 vec3 receivingNormal=N;
 bool arm60=k==4&&vUV.x< -5.;
 vec2 sx60=dFdx(vUV),sy60=dFdy(vUV);
 // Three beds of shell limestone only. Preserve slate, brick and the desk plinth.
 bool ashlar50=false;
 if(k==3&&p.x>.04&&p.x<.57&&abs(p.z+4.275)<1.157&&p.y>.008&&p.y<1.502){
  int bedCode50=int(vStyle.r*255.+.5);
  ashlar50=bedCode50==117||bedCode50==122||bedCode50==135;
 }
 // The long grain follows the direction from clock to score card.
 // The panel and square boundaries keep their original materials.
 bool panel55=k==2&&p.y>.680&&p.y<.7512&&max(abs(p.x-2.65),abs(p.z+6.95))<.4502;
 bool board55=panel55&&abs(vMatter.r-.12735)<.00090&&abs(vStyle.r-.4)<.0017&&axis>1.8;
 bool check55=panel55&&p.y>.7488&&vMatter.r>.2&&max(abs(p.x-2.65),abs(p.z+6.95))<.2801;
 if(board55||check55)axis=0.;
 vec2 xy=mapped(p,N);vec2 dx=dFdx(xy),dy=dFdy(xy);
 float footprint=max(length(dx),length(dy));float nearDetail=1.-smoothstep(.002,.022,footprint);
 float fine=(grain(floor(xy*1140.))-.5)*nearDetail;
 vec3 nudge=vec3(0.);
 // The packed window and bottle batches are exclusively kinds 13 and
 // 14. Give them the glass shader without the opaque surface code.
 #if defined(WINDOW_PANE) || defined(CURVED_GLASS)
 {
  float rim=pow(clamp(1.-abs(dot(V,N)),0.,1.),5.);
  vec3 r0=reflected(reflect(-V,N),k==13?.085:.139);
  float alpha=.053+.42*rim;
  #ifdef WINDOW_PANE
    if(!gl_FrontFacing)discard;
    r0=glassView(r0,p);
    // Double glazing reflects two interfaces. At night the dark
    // exterior makes even weak reflected light perceptible.
    float fresnel=mix(.076,.045,dusk);
    alpha=fresnel+(.70-.12*dusk)*rim;
    float sill=(1.-smoothstep(.65,1.043,p.y))*smoothstep(.31,.707,abs(dot(N,V)));
    // The snowy strip directly outside the sill scatters cold light
    // into the lower panes of both glazed walls. Taper it by incidence,
    // and keep it separate from the parallax-correct room reflection.
    float snowSide=max(smoothstep(8.30,8.4,-p.z),smoothstep(8.90,9.,p.x));
    float contact=snowSide*(1.-smoothstep(.31,.9,p.y));
    float incident=abs(dot(V,N));
    vec3 snowFill=vec3(.135,.164,.19)*sill;
    vec3 scatter=vec3(.087,.103,.128)*contact*smoothstep(.04,.41,incident);
    float coating=.172*contact*(1.-.82*dusk);
    float reflectance=alpha;
    alpha=mix(alpha,1.,coating);
    float westShade=1.-smoothstep(.32,2.78,p.x);
    float edgeShade=westShade*smoothstep(1.43,2.25,p.y);
    float sideLight=1.-smoothstep(.12,.55,incident);
    float depth=smoothstep(1.1,2.7,p.y)*(1.-smoothstep(3.13,4.6,p.y));
    float source=1.15-.54*edgeShade+.142*sideLight*depth;
    r0=r0*mix(source,1.09,dusk)+snowFill*(1.-dusk);

    if(p.z< -8.35){
     // At a shallow angle the reflected room dominates. The deep
     // window reveal shadows the nearest sky at normal incidence.
     float skim=1.-smoothstep(.19,.49,incident);
     float end=1.-smoothstep(.48,2.67,p.x);
     float exposed=1.-smoothstep(.7,1.5,p.y);
     float day=1.-dusk;
     float farSide=smoothstep(.43,.81,incident);
     float inner=day*skim*(.44+.56*end);
     float cold=day*(.29+.71*farSide);
     float reflection=1.+0.29*inner;
     r0*=reflection;
     // At oblique incidence the two glass surfaces return more room
     // light than the fifth-power approximation. Use the unpolarized
     // dielectric reflectance with internal secondary bounces.
     float mu64=max(.015,incident);
     float ct64=sqrt(.56835+.43165*mu64*mu64);
     vec2 u64=vec2(mu64,1.522*mu64);
     vec2 t64=vec2(1.522*ct64,ct64);
     vec2 f64=(u64-t64)/(u64+t64);
     vec2 r64=f64*f64;
     vec2 plate64=r64/(vec2(1.)+r64);
     float F64=plate64.x+plate64.y;
     float shoulder64=smoothstep(.12,.335,mu64)*(1.-smoothstep(.45,.7,mu64));
     float clean64=smoothstep(.68,.98,p.y)*day;
     float response64=clamp(F64/max(.02,reflectance),.81,1.43);
     float head64=smoothstep(.57,.80,mu64);
     r0*=1.+clean64*(.286*shoulder64*(response64-1.)-.218*head64);
     float absorption=cold*0.136*(.62+.38*exposed);
     float snowEdge=day*0.095*contact*(1.-.72*skim);
     scatter*=1.-snowEdge;
     alpha+=(1.-alpha)*absorption;
     // A weak cool return from the exterior face at the broadest angles.
     vec3 veil=vec3(.81,.899,1.);
     scatter+=veil*0.018*inner;
    }
    r0=(r0*reflectance+scatter*mix(1.,.018,dusk))/max(.01,alpha);
    // North sill. Trace across the air gap to the outside edge of the
    // plinth. This is an opaque return behind the moving reflection.
    if(p.z< -8.35 && V.z>.0){
     float cosine64=max(.025,V.z);
     vec2 ray64=V.xy/cosine64;
     vec2 lip64=p.xy-.277*ray64;
     float gap64=lip64.y-.103;
     float footprint64=clamp(.61*fwidth(gap64),.002,.046);
     float sill64=1.-smoothstep(-footprint64,footprint64,gap64);
     float span64=smoothstep(-.06,.03,min(lip64.x,9.-lip64.x));
     float weight64=span64*(1.-dusk);
     float cover64=sill64*weight64;
     vec3 incident64=r0*alpha;
     vec3 plinth64=vec3(.080,.091,.086);
     // Broad return from fresh snow immediately beyond the edge.
     // The sky-facing part of the drift falls into shade at the wood.
     float facing64=smoothstep(.093,.461,V.y);
     float edge64=1.-smoothstep(-.095,.597,gap64);
     float depth64=(p.y+.04)*cosine64/max(.012,V.y);
     float shade64=.231*smoothstep(.241,.601,gap64)*(1.-smoothstep(3.74,6.12,depth64));
     float frost64=(.042+.124*facing64)*smoothstep(.04,.184,V.y);
     // Retain the reflected lamp and indoor light on the glass face.
     vec3 face64=max(vec3(0.),incident64-scatter*mix(1.,.018,dusk))+plinth64;
     incident64+=weight64*frost64*edge64*vec3(.782,1.042,1.081);
     incident64=mix(incident64,face64,cover64);
     alpha+=(1.-alpha)*mix(weight64*shade64,1.,cover64);
     r0=incident64/max(.01,alpha);
    }
    // Raised, exposed south lights. A layer of rime scatters the
    // bright overcast into the pane and attenuates the distant wood.
    // Keep the sharp indoor reflection on the inner face of the pane.
    if(p.z>.08 && p.z<.24 && p.x>5.84 && p.y>3.3 && V.z<0.){
     float grazing=1.-max(.08,incident);
     float sun=smoothstep(3.29,3.67,p.y);
     // Only light that clears the outside edge of the timber
     // reaches this side. Trace through the 373 mm deep reveal.
     vec2 outside=p.xy-V.xy*((.355-p.z)/max(.02,-V.z));
     vec2 lo=p.x<6.767?vec2(5.935,6.729):p.x<7.683?vec2(6.805,7.645):vec2(7.721,8.515);
     // Meeting rails end 12 mm short of the outer frame.
     bool rail=(V.x>.0?lo.x>6.:lo.y<8.);
     if(rail)outside.x+=V.x*.012/max(.02,-V.z);
     vec2 clearance=min(outside-vec2(lo.x,3.635),vec2(lo.y,5.765)-outside);
     float opening=smoothstep(-.012,.003,min(clearance.x,clearance.y));
     float wetting=opening*0.74*sun*mix(1.,.69,grazing);
     vec3 sky=mix(vec3(0.246,0.286,0.316),vec3(.016,.041,.083),dusk);
     vec3 reflectedLight=r0*alpha;
     float forward=(1.-alpha)*wetting;
     alpha+=forward;
     r0=(reflectedLight+forward*sky)/max(.01,alpha);
    }
  #endif
  #ifdef CURVED_GLASS
   if(backplateRect.z>0.){
    if(!gl_FrontFacing)discard;
    r0=transmit(p,V,N,r0,.072+.835*rim);
    alpha=.972;
   }
  #endif
  gl_FragColor=vec4(r0+vec3(.003,.004,.005)*(1.-.87*dusk),alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  return;
 }
 #else
 #ifdef GUARD45
  // A narrow powder-coated rail reflects a range of normals in one pixel.
  vec3 fdx45=dFdx(vN),fdy45=dFdy(vN);
  float normalVariance45=min(1.8,dot(fdx45,fdx45)+dot(fdy45,fdy45));
  r=sqrt(r*r+.028*normalVariance45);
 #endif
 float signedInk=0.;
 if(k>=32){
  if(k==32){
   signedInk=ballFinish(p,vUV,vec3(vAccess.a+1.,vStyle.ba),col,N,r);
   col=mix(col*vec3(.86,.84,.74),vec3(.95,.817,.62),signedInk);
   r=mix(r,.395,signedInk);metal=mix(metal,.28,signedInk);
  }
  if(k==33){
   // Wear continues across the recessed rubber and is weakest at the floor.
   float worn=handling45(vec3(vAccess.a+1.,vStyle.ba));
   col+=vec3(.0056,.0038,.0028)*worn;
   r-=.037*worn;
  }
  if(k==38){col=vec3(.95,.817,.62);r=.395;metal=.28;}
  if(k==34||k==35||k==36){
   // Coated shell, applied graphics and powder-coated steel.
   vec2 pat=vUV;
   float peel=(marble(570.*pat)-.5)*(1.-smoothstep(.0004,.0018,footprint));
   float wear=(marble(73.*pat)-.5)*nearDetail;
   r+=.045*peel+.022*wear;
   nudge=vec3(peel,wear*.34,-peel)*.019;
   if(k==34)col*=1.+.046*wear+.109*peel;
  }
 }else if(k==5&&axis>6.5){
  // The first two channels store irradiance-independent red pigment
  // times area, and covered area. All four dyes follow the same locus.
  vec2 thread71=textureGrad(kilims,vUV,sx60,sy60).rg;
  float tea71=thread71.x/max(.001,thread71.y);
  cottonCoverage71=thread71.y;
  col=max(vec3(.026),vec3(tea71,.80565*tea71-.015815,.51348*tea71-.011665));
  r=.864;
 }else if((k==5&&axis>3.5)||k==15){
  // Use the same palette and cloth modulation as the rest of the room.
  // Fade each yarn axis independently before its period drops below two pixels.
  vec2 loom=p.xz;
  if(k==5&&vUV.y>.5)loom=mat2(.99938756,-.03499285,.03499285,.99938756)*loom;
  float streak=(marble(loom*vec2(6.,43.))-.5)*(1.-smoothstep(.004,.017,footprint));
  vec2 phase=loom*vec2(2540.,2010.);
  vec2 passBand=1.-smoothstep(vec2(.73),vec2(2.69),fwidth(phase));
  vec2 yarn=sin(phase+vec2(.72,1.13)*streak)*passBand;
  float stitch=yarn.x*yarn.y;
  if(k==15){
   col=texture2D(original,vUV).rgb*.8;
  }else{
   col=texture2D(kilims,vUV).rgb*(.77+.93*texture2D(cloth,p.xz*1.62).r);
  }
  col*=1.+.147*stitch+.027*yarn.y+.094*streak;
  nudge=vec3(yarn.x,0.,yarn.y)*.055;
  r=.865;
  if(k==5)col*=vec3(1.27,1.38,1.64);
 }else if(k>=15||k==11){
  vec4 originalTex=texture2D(original,vUV);
  // The only kind 17 print in room29 is an opaque RGB JPEG. No
  // alpha cutout is needed in this pass, so covered pixels can skip it.
  col=originalTex.rgb;
  if(k==11)col*=mix(vec3(1.061,1.03,.914),vec3(.795,.811,.864),dusk);
  if(k>=18)col*=.904;
 }else if(k==1||k==2){
  vec2 uv=axis<.5?vec2(p.x,p.y+p.z):axis<1.5?vec2(p.y,p.x+p.z):vec2(p.z,p.x+p.y);
  uv*=k==1?vec2(.295,1.29):vec2(.485,1.82);uv+=vec2(seed,seed*3.45);
  if(board55||check55)uv.x=mix(seed,uv.x,board55?.487:.71);
  // Principal charts of the original game furniture. Keep the end cuts
  // separate from the 900 mm slab and the two 632 mm frame faces.
  bool slab65=board55&&abs(seed*255.-130.)<.32;
  bool post65=k==2&&axis<.5&&abs(vStyle.r-.4)<.0017&&abs(vMatter.r-.13016)<.00067
   &&abs(p.x-2.65)<.317&&abs(abs(p.z+6.95)-.969)<.052&&p.y>.462&&p.y<1.054;
  float arc65=1.;
  vec3 along65=vec3(0.),cross65=vec3(0.);
  if(slab65||post65){
   vec3 orient65=abs(receivingNormal);
   vec2 rank65=vec2(max(orient65.x,orient65.y),min(orient65.x,orient65.y));
   float minor65=max(rank65.y,min(rank65.x,orient65.z));
   arc65=smoothstep(.025,.32,max(rank65.x,orient65.z)-minor65);
   bool x65=orient65.x>max(orient65.y,orient65.z);
   bool y65=orient65.y>=max(orient65.x,orient65.z);
   if(slab65){
    along65=x65?vec3(0.,0.,-1.):vec3(1.,0.,0.);
    cross65=y65?vec3(0.,0.,-1.):vec3(0.,1.,0.);
    uv=vec2(x65?-5.549273:-1.249273,y65?-6.802934:-.577935);
   }else{
    float side65=sign(p.z+6.95);
    vec4 log65=side65>0.?vec4(3.623920,.215919,-.462788,6.276212)
     :vec4(-2.229926,-.337926,-.447505,-7.608504);
    along65=x65?vec3(0.,1.,0.):vec3(-side65,0.,0.);
    cross65=x65||y65?vec3(0.,0.,side65):vec3(0.,1.,0.);
    uv=vec2(x65?log65.y:log65.x,x65||y65?log65.w:log65.z);
   }
   // The original swatch is two metres along the grain by half a metre
   // across it. Both existing texture lookups use the same projection.
   uv=(uv+vec2(dot(p,along65),dot(p,cross65)))*vec2(.5,2.);
  }
  vec3 grainTex=texture2D(oak,uv).rgb;
  vec3 relief=texture2D(oakNormal,uv).rgb*2.-1.;
  // Value noise has a different footprint across the timber than along
  // it. Filter the three bands separately in the board's own coordinates.
  vec2 spanUV=max(abs(dFdx(uv)),abs(dFdy(uv)));
  vec3 bands=vec3(1.);
  float rings=1.;
  if(k==2&&p.z<0.&&p.z> -8.4&&p.x>0.&&p.x<9.&&p.y>0.&&p.y<6.4){
   vec3 cells=max(spanUV.x*vec3(6.,19.,54.),spanUV.y*vec3(56.,125.,390.));
   bands=inversesqrt(1.+.38*cells*cells);
   rings=1.-smoothstep(.94,5.4,443.*footprint);
  }
  float pattern=bands.x*(marble(uv*vec2(6.,56.))-.5);
  float wear=marble(uv*vec2(1.85,4.6))-.5;
  float fibre=bands.z*(marble(uv*vec2(54.,390.))-.5);
  float g=clamp(.45+dot(grainTex,vec3(1.04,2.17,.67))+.24*pattern+.22*wear+nearDetail*.18*fibre,.47,1.63);
  float curl=bands.y*(marble(uv*vec2(19.,125.)+1.6*vec2(wear,.13*pattern))-.5);
  float latewood=sin(uv.y*365.+.65*pattern+1.42*wear);
  float filtered=1.-smoothstep(.5,2.85,fwidth(uv.y*365.));
  float contrast=k==1?.53:.672;
  // These men came from two blocks. Their encoded pigments already carry
  // individual colour. Keep independent pore phase but reduce the second
  // random dye variation that was being applied to every carved component.
  bool spindle55=abs(vStyle.r-.321569)<.0017&&k==2&&p.y>.75126&&p.y<.879&&max(abs(p.x-2.65),abs(p.z+6.95))<.279;
  float lot55=seed;
  if(spindle55)lot55=.31+.172*seed;
  if(check55)lot55=.309+.148*seed;
  float tint=mix(k==1?.787:.68,g*mix(.74,1.09,lot55),contrast);
  if(check55&&vMatter.r>.39)tint=mix(.764+.14*lot55,tint,.642);
  // Mean zero grain about the measured linear stock colour of oak.png.
  if(board55)tint=mix(.781,tint,.761);
  col*=tint*vec3(1.,1.027,.98)*(1.+.137*curl*nearDetail+.051*latewood*filtered);
  r=clamp(r+pattern*.094+.072*wear,.25,.75);
  // The end grain follows the cut instead of stretching the long fibres.
  vec3 woodAxis=axis<.5?vec3(1.,0.,0.):axis<1.5?vec3(0.,1.,0.):vec3(0.,0.,1.);
  float cut=smoothstep(.92,.999,abs(dot(N,woodAxis)));
  vec2 ring=xy*vec2(.88,1.06)+seed*6.;
  float run=length(ring-floor(ring)-.5);
  float sawn=rings*sin(443.*run+wear*9.+pattern*1.95);
  col*=1.+cut*(.072*sawn*nearDetail-.095);
  nudge=(axis<.5?vec3(relief.x,relief.y,relief.y):axis<1.5?vec3(relief.y,relief.x,relief.y):vec3(relief.y,relief.y,relief.x))*(.045+.043*nearDetail);
  if(slab65||post65){
   // The red carrier is shared by both stocks in the Blender bake.
   // Restore the original linear pigment and roughness slopes around
   // their own means. At a mitre fade the uncertain chart to bare stock.
   float extent65=max(spanUV.x*2.,spanUV.y*.5);
   float warmth65=slab65?.784:mix(.852,.862,step(-6.95,p.z));
   float scaleWood65=arc65*(1.-.64*smoothstep(.0025,.0145,extent65));
   float figure65=clamp(grainTex.r-.2196,-.074,.074)*scaleWood65;
   vec3 stock65=vec3(1.)+figure65*vec3(4.645,4.553,4.501)*(slab65?.788:.665);
   col=vMatter*stock65*vec3(1.,1.027,.98)*warmth65*(1.-.080*cut);
   r=.410+.535*figure65;
   vec3 slope65=along65*relief.x+cross65*relief.y;
   nudge=(slope65-N*dot(N,slope65))*(.45*scaleWood65);
  }
  // In the frame and raised panel the growth rings of each cut continue
  // across the mitre in log coordinates. The map only stores the scalar
  // from the solid wood shader. Light, polish and exposure still respond
  // to the full scene and the grain stays attached as the eye moves.
  if(k==2&&vUV.x< -9.5){
   bool stock68=vUV.x< -12.;
   vec2 slice61=vUV+vec2(11.,0.);
   vec2 ds68=sx60,dt68=sy60;
   float across68=0.;
   if(stock68){
    float cut68=vUV.x< -22.?3.:vUV.x< -18.?2.:1.;
    float address68=vUV.x+12.+4.*cut68;
    slice61=vec2(.25*cut68+(fract(address68)-.5)*(24./2048.),
                 vUV.y+floor(address68)*(cut68==1.?212.:320.)/640.);
    ds68.x*=24./2048.;dt68.x*=24./2048.;
    vec2 pitch68=vec2(2048.,640.);
    across68=max(length(ds68*pitch68),length(dt68*pitch68));
    // Beyond this width the narrowest groove can no longer be resolved.
    float cover68=min(1.,1.25/max(.001,across68));
    ds68*=cover68;dt68*=cover68;
   }
   float print61=textureGrad(original,slice61,ds68,dt68).r;
   if(stock68){
    bool post68=axis<1.5;
    float dye68=(print61-128./255.)*(255./415.);
    float side68=smoothstep(.355,.367,p.x);
    float span68=1.-smoothstep(1.1,3.7,across68);
    float strength68=.95*span68*side68;
    float crown68=post68?smoothstep(.3907,.395,p.x):smoothstep(.3742,.378,p.x);
    // Raised grain lightens the pale fibres and breaks up the return
    // from the clear oil. Keep existing sculpted normals and light probes.
    // Individual plank means are already represented by the
    // pigment on the mesh. Subtract their measured averages.
    float board68=floor(vUV.y*5.);
    float mean68=board68<.5?.0174:board68<1.5?-.0171:board68<2.5?.0442:board68<3.5?-.010:.0348;
    dye68-=post68?.006:.78*mean68;
    vec3 tone68=1.+dye68*vec3(2.18,2.35,1.97)+max(0.,dye68)*vec3(1.61,1.95,1.25);
    float density68=post68?.725:.747;
    vec3 match68=vMatter*vec3(1.,1.027,.98)*max(vec3(.395),tone68);
    col=mix(col,match68*density68,strength68);
    r=mix(r,clamp(.413-.247*dye68-.027*crown68,.28,.51),strength68);
    nudge*=1.-.478*strength68;
   }else{
   float spread61=max(length(sx60*vec2(4.,2.)),length(sy60*vec2(4.,2.)));
   float coverage61=1.-smoothstep(.10,.26,spread61);
   float dye61=(print61-128./255.)*(255./415.)*coverage61;
   vec2 face61=(.5-abs(fract(slice61*vec2(4.,2.))-.5))*vec2(.6,.375)-vec2(.023,.01475);
   float dist61=min(face61.x,face61.y);
   float bead61=smoothstep(.051,.053,dist61)*(1.-smoothstep(.068,.070,dist61));
   float bevel61=smoothstep(.068,.070,dist61)*(1.-smoothstep(.093,.095,dist61));
   // The carcase is walnut. The projecting bead is rubbed oak.
   float veneer61=smoothstep(.050,.054,dist61);
   vec3 slope61=mix(vec3(2.15,2.22,1.86),vec3(2.03,2.18,1.86),veneer61);
   slope61=mix(slope61,vec3(1.87,2.,1.63),bead61);
   vec3 tone61=vec3(1.)+.93*(dye61*slope61+vec3(1.5,1.72,1.14)*max(0.,dye61));
   vec3 match61=vMatter*vec3(1.,1.027,.98)*max(tone61,vec3(.42));
   float strength61=.957*smoothstep(.53,.91,abs(receivingNormal.x));
   float t61=.749+bevel61*.187+bead61*.023;
   // Keep a little nap on end cuts. The flat faces get the open pores.
   col=mix(col,t61*match61,strength61);
   r=mix(r,clamp(vStyle.r+.012-dye61*.264-.041*bead61,.275,.53),strength61);
   nudge*=1.-.49*strength61;
   }
  }
  // Upper raised panels use the actual figured plank at each mitre.
  // The staggered widths follow the opening and the two end stiles.
  if(k==2&&vUV.x< -6.5&&vUV.x> -8.5){
   vec2 local63=vUV+vec2(8.,0.);
   float field63=textureGrad(original,local63,sx60,sy60).r;
   float coverage63=1.-smoothstep(.024,.09,max(length(sx60),length(sy60)));
   float body63=(field63-128./255.)*(255./415.)*coverage63;
   float h63=p.y,y63=-p.z;
   float l63=max(min(y63-3.098,3.549-y63),min(y63-5.001,5.422-y63));
   float end63=smoothstep(-.06,0.,l63);
   float rim63=min(max(l63,min(y63-3.611,4.939-y63)),min(h63-3.431,5.784-h63));
   if(h63<3.431)rim63=3.299-h63;
   float slab63=smoothstep(.070,.081,rim63);
   float lip63=smoothstep(.035,.04,rim63)*(1.-slab63);
   float fillet63=1.-smoothstep(.033,.037,rim63);
   float joint63=1.-smoothstep(.001,.007,abs(rim63));
   float mean63=.707+end63*slab63*.049+.112*lip63-.048*fillet63-.046*joint63;
   if(h63>3.299&&h63<3.431)mean63=.73;
   vec3 slope63=mix(vec3(1.86,1.9,1.67),vec3(2.19,2.38,1.89),slab63);
   vec3 walnut63=vec3(1.)+.73*(body63*slope63+max(body63,0.)*vec3(1.28,1.375,1.03));
   float amount63=.90*smoothstep(.39,.90,abs(receivingNormal.x));
   col=mix(col,mean63*vMatter*vec3(1.,1.027,.98)*max(walnut63,vec3(.40)),amount63);
   r=mix(r,clamp(vStyle.r+.014-.304*body63-.037*fillet63,.287,.535),amount63);
   nudge*=1.-.5*amount63;
  }
  col*=k==1?mix(vec3(.687,.682,.669),vec3(.734,.695,.66),dusk):vec3(.94,1.,1.096);
  if(k==2){
   float backlit=max(smoothstep(8.143,8.326,-p.z),smoothstep(8.83,8.95,p.x));
   col*=1.-.483*backlit*(1.-.63*dusk);
   // Spindle chairs and chessboard show lighter end grain.
   float table=1.-smoothstep(.92,1.37,length(p.xz-vec2(2.65,-6.95)));
   col*=1.+.23*table;
   // Secondary return around the hearth piers.
   float crown=1.-smoothstep(1.7,2.84,abs(p.z+4.275));
   col*=1.+.211*crown*(1.-smoothstep(.3,.78,p.x));
   if(p.x<.64&&p.y<1.65){
    float corner=smoothstep(5.17,8.12,-p.z);
    float end=1.-smoothstep(.34,.63,p.x);
    col*=1.+end*(.55-1.031*corner)*smoothstep(4.73,5.42,-p.z);
   }
  }
  // Clear oil over quarter-sawn oak. Suppress only the finest perturbations
  // once the eye cannot resolve them. Glints follow the board grain.
  if(k==1)r=clamp(r*.81+.066+.035*curl,.285,.61);
 }else if(k==3){
  vec2 uv=xy*1.3+seed;
  float bed=marble(uv*vec2(3.,7.))-.5;
  float veins=marble(uv*vec2(11.,74.)+bed*3.)-.5;
  float grit=marble(uv*210.)-.5;
  float veins2=marble(uv*vec2(13.,18.)+veins*.77)-.5;
  col*=1.+bed*.41+veins*.17+veins2*.23+grit*.155*nearDetail+fine*.12;
  col*=1.-.19*step(.414,grit)*nearDetail;
  // Long irregular inclusions and small open pores in the shell limestone.
  float shell=marble(uv*vec2(22.,41.)+bed*2.);
  float fleck=smoothstep(.71,.86,marble(uv*vec2(178.,247.)+veins))*(.32+shell);
  float seam=1.-smoothstep(.018,.039,abs(marble(uv*vec2(3.4,11.8)+.48*veins2)-.435));
  col*=1.+(.12*shell-.068)-.09*seam-.29*fleck*nearDetail;
  nudge=vec3(grit-.25*fleck,veins,fine)*.071*nearDetail;
  col*=vec3(.883,.953,1.015);
 }else if(k==4){
  vec2 uv=(p.xy+vec2(-.41,.37)*p.z)*1.8+seed;
  vec2 swatch60=vUV+vec2(8.,0.);
  vec3 tint=texture2D(hideMap,uv).rgb;
  bool panel=vUV.x<-.5;
  bool saddle65=k==4&&vUV.x<-.5&&abs(p.x-2.65)<.336&&abs(abs(p.z+6.95)-.735)<.259&&p.y>.348&&p.y<1.025;
  int code65=int(vStyle.r*255.+.5);
  vec3 px=dFdx(p),py=dFdy(p);
  float pitch=panel?max(length(px),length(py)):footprint;
  // Remove the unresolved, screen-sized hash from distant hide.
  if(panel)fine*=1.-smoothstep(.00022,.00078,pitch);
  vec3 nap=vec3(0.);
  vec3 stamp60=vec3(0.);
  if(arm60){
   // Use the baked x/y slopes and the leather roughness channel.
   stamp60=textureGrad(original,swatch60,sx60,sy60).rgb;
   nap=rolledSlope60(N,dx56,dy56,sx60,sy60,stamp60.xy*2.-1.);
  }else if(panel){
   bool legacy65=saddle65&&code65==102;
   // The tumbled russet has much finer nap than the club chairs.
   float scale65=saddle65&&(code65==111||code65==108)?3.79:1.;
   nap=panelSlope(p*scale65,N,axis,seed,px*scale65,py*scale65,legacy65);
  }
  else nap=texture2D(hideNormal,uv*1.44).xyz*2.-1.;
  float stain=marble(uv*5.)-.5;
  float closeHide=1.-smoothstep(.0006,.0031,pitch);
  vec3 baseHide=col;
  col*=clamp(.61+dot(tint,vec3(1.62,3.3,1.2))+.21*stain+fine*.153,.67,1.39);
  float palm=marble(uv*1.35+seed*.1);
  float polish=smoothstep(.4,.84,palm+.21*max(N.y,0.));
  float dye=marble(uv*9.7+3.4*stain)-.5;
  float fat=marble(uv*4.1+vec2(stain,-stain)*.62)-.5;
  float scar=marble(uv*vec2(78.,14.)+p.y*11.)-.5;
  vec3 hide=mix(vec3(.768,.823,.678),vec3(.845,.932,.732),smoothstep(-.4,.38,dye+.78*fat));
  col*=hide*mix(.723,1.057,polish)*clamp(1.+.47*dye+.16*stain+.17*fat+.081*scar*nearDetail,.74,1.31);
  // Adjust absorption independently for oxblood, saddle and sofa hides.
  col=mix(baseHide*vec3(.722,.813,.636),col,.19+.421*closeHide);
  float player=(1.-smoothstep(.40,.61,abs(p.x-2.65)))*lineAt(-p.z,5.93,7.95,.21);
  float study=1.-smoothstep(3.,3.55,-p.z);
  col*=mix(vec3(.828,.845,.961),vec3(.704,.677,.623),study);
  col*=mix(vec3(1.),vec3(1.69,1.66,1.914),player);
  r=clamp(.498+stain*.075+nap.y*.071-.127*polish,.326,.655);
  if(panel){
   // Firmer saddle hide keeps a deeper grain. The narrower piping
   // and protected valleys retain the rougher, less polished finish.
   float saddle=smoothstep(.135,.210,baseHide.r);
   float detail=1.-smoothstep(.0028,.0085,pitch);
   nudge=nap*mix(.705,1.38,saddle)*detail;
   r+=.33*max(0.,vStyle.r-.4)+.023*(1.-smoothstep(.26,.68,vAccess.r));
   if(saddle65){
    // Keep the pressure pattern, tame the large generic stains and
    // let the rolled pad use the .70 normal scale from its swatch.
    float mix65=code65==102?.44:.625;
    col=mix(col,baseHide*vec3(1.007,1.122,1.157),mix65);
    r=mix(r,vStyle.r,code65==102?.49:.706);
    float clarity65=1.-smoothstep(.00083,.0041,pitch);
    nudge=nap*(code65==102?.70:.954)*clarity65;
   }
   if(arm60){
    // Pigment and relief share a single 400 mm period. The cognac dye
    // already comes from the receiving sofa, with a deeper pressed grain.
    vec3 pores60=textureGrad(hideMap,swatch60,sx60,sy60).rgb;
    float tone60=clamp(dot(pores60,vec3(3.36,10.8,10.6))-1.068,-.385,.385);
    float fade60=1.-smoothstep(.0034,.011,pitch);
    float weight60=mix(.60,1.,saddle)*fade60;
    col*=1.+tone60*(.69*weight60);
    nudge=nap*(1.17*weight60);
    r=clamp(r+.72*weight60*(stamp60.z-.50),.323,.635);
   }
  }else{
   vec3 warp=vec3(.947,0.,.321);
   vec3 tangent=normalize(cross(abs(N.y)>.92?warp:vec3(0.,1.,0.),N));
   nudge=(tangent*nap.x+cross(N,tangent)*nap.y)*(.081+.115*closeHide);
  }
 }else if(k==5&&vUV.x< -2.){
  // For each detected strand, measure the normal of the projected
  // centre line. Integrate its two sides over the current detector
  // cell. Keep the original surface, weave, light and silhouette.
  if(edgeCord65&&stringExposure56>.5){
   float step65=piping65?.000012:.00034;
   vec3 delta65=vec3((vStyle.ba*255.-128.)*step65,(vUV.y+64.)/32.);
   vec3 core65=p-delta65;
   vec3 alongX65=dFdx(core65),alongY65=dFdy(core65);
   vec3 tangent65=dot(alongX65,alongX65)>dot(alongY65,alongY65)?alongX65:alongY65;
   float travel65=dot(tangent65,tangent65);
   vec3 side65=cross(V,tangent65);
   float extent65=dot(side65,side65);
   if(extent65>.08*travel65&&extent65>1.e-14){
    side65*=inversesqrt(extent65);
    vec2 foot65=abs(vec2(dot(dx56,side65),dot(dy56,side65)));
    float pitch65=max(foot65.x,foot65.y);
    float cut65=dot(delta65,side65);
    // The mean width of a convex cross-section is perimeter / pi.
    // Five sides at 1.33 mm give this 1.245 mm projected half-width.
    float width65=.001245;
    float span65=smoothstep(.00079,.00247,pitch65)*(1.-smoothstep(.007,.014,pitch65));
    float sideWeight65=smoothstep(.08,.34,extent65/max(travel65,1.e-14));
    float support65=1.-smoothstep(.005,.010,length(delta65));
    float area65=clamp(stringArea56(cut65+width65,foot65)-stringArea56(cut65-width65,foot65),0.,1.);
    float amount65=span65*sideWeight65*support65;
    float cream65=mix(piping65?1.:0.,area65,amount65);
    vec3 dye65=mix(vec3(38.,60.,60.),vec3(213.,192.,150.),cream65)/255.;
    col=dye65*dye65;
   }
  }
  vec2 weave65=vec2(vUV.x+4.,(edgeCord65?-p.z:vUV.y)-7.);
  wovenDrop(weave65,N,vStyle.r,col,nudge,r);
  col*=vec3(.553,.525,.50);
 }else if(k==5||k==9){
  // Keep the visible three-dimensional cord and cut ends steady too.
  if(k==5&&(p.y<.03||abs(p.y-3.205)<.018))
   fine*=1.-smoothstep(.00016,.00046,footprint);
  vec2 uv=k==9?vUV:xy;
  float yarn=(sin(uv.x*2540.)*sin(uv.y*2010.))*(1.-smoothstep(.00028,.0017,footprint));
  if(k==9){vec2 w=uv*6.91;vec2 spread=clamp(fwidth(w)*.57,.001,.3);
   col=mix(tweed(w.x,spread.x),tweed(w.y,spread.y),.5+.22*yarn);}
  col*=.77+.93*texture2D(cloth,uv*1.62).r+.17*yarn+fine*.36;r=.865;
  nudge=vec3(fine,yarn,-fine)*.087;
  if(k==5&&p.y>.28)col*=vec3(.553,.525,.50);
 }else if(k==6){float patina=marble(xy*48.+seed*3.)-.5;col*=1.+patina*.31+fine*.12;r=clamp(r+.105*patina,.115,.84);}
 else if(k==7){shelfSurface41(p,N,col,r,nudge);}
 else if(k==10){col*=.53+marble(xy*130.);}
 else if(k==12){col=vec3(.825,.856,.918);}
 // The two inscriptions stand 0.34 mm above their cloth backing.
 // Intersect this exact ray and its neighbouring rays with the top
 // printing plane. A resolved mark retains its full profile and relief.
 if(abs(vUV.y+64.)<.05&&(k==0||k==5)&&p.y>.63695&&p.y<.63742&&V.y>.028){
  vec2 slope64=V.xz/V.y;
  vec2 plane64=p.xz+(.63735-p.y)*slope64;
  vec2 centre64=plane64-vec2(7.825,-7.4915);
  if(abs(centre64.x)<.081&&abs(centre64.y)<.059){
   float ratio64=(cameraPosition.y-.63735)/max(.001,cameraPosition.y-p.y);
   vec2 u64=(dx56.xz-dx56.y*slope64)*ratio64;
   vec2 v64=(dy56.xz-dy56.y*slope64)*ratio64;
   float pitch64=max(length(u64),length(v64));
   float filter64=smoothstep(.00035,.00145,pitch64)*smoothstep(.028,.080,V.y);
   // Resolve the original relief whenever the narrower dimension
   // of a pixel fits within a stroke, including near grazing views.
   float narrow64=abs(u64.x*v64.y-u64.y*v64.x)/max(1.e-8,pitch64);
   filter64*=smoothstep(.00110,.00235,narrow64);
   if(filter64>.0001){
    vec2 paper64=.5+centre64/.2048;
    vec2 gradX64=u64/.2048,gradY64=v64/.2048;
    float ink64=textureGrad(original,paper64,gradX64,gradY64).a;
    // Two half-footprints along the long axis keep the short axis
    // legible at grazing angles without increasing stored resolution.
    if(V.y<.34){
     float a64=gradX64.x*gradX64.x+gradY64.x*gradY64.x;
     float b64=gradX64.x*gradX64.y+gradY64.x*gradY64.y;
     float c64=gradX64.y*gradX64.y+gradY64.y*gradY64.y;
     float span64=length(vec2(a64-c64,2.*b64));
     vec2 eig64=max(vec2(1.e-13),.5*(a64+c64+vec2(span64,-span64)));
     vec2 main64=a64>c64?vec2(eig64.x-c64,b64):vec2(b64,eig64.x-a64);
     main64*=inversesqrt(max(1.e-24,dot(main64,main64)));
     vec2 run64=.5*sqrt(eig64.x)*main64;
     vec2 side64=sqrt(eig64.y)*vec2(-main64.y,main64.x);
     float detail64=.5*(textureGrad(original,paper64-.5*run64,run64,side64).a+
       textureGrad(original,paper64+.5*run64,run64,side64).a);
     ink64=mix(ink64,detail64,1.-smoothstep(.16,.34,V.y));
    }
    // The ink film's original colours are stored in square-root space.
    vec3 cream64=mix(vec3(192.,180.,149.),vec3(191.,179.,148.),step(-7.49,plane64.y))*(1./255.);
    if(k==5){
     float share64=filter64*ink64;
     // Interpolate the measured square-root pigments, then convert
     // to linear light once. Preserve both unmodified end colours.
     vec3 dye64=mix(sqrt(max(vec3(0.),col)),cream64,share64);
     col=dye64*dye64;
     r=mix(r,.67843137,share64);
     nudge*=1.-share64;
    }else{
     vec3 thread64=vec3(29.,60.,50.)*(1./255.);
     float weave64=textureGrad(cloth,plane64*1.62,u64*1.62,v64*1.62).r;
     vec3 cloth64=thread64*thread64*vec3(.553,.525,.50)*(.77+.93*weave64);
     float share64=filter64*(1.-ink64);
     vec3 dye64=mix(sqrt(max(vec3(0.),col)),sqrt(max(vec3(0.),cloth64)),share64);
     col=dye64*dye64;
     r=mix(r,.865,share64);
     N=normalize(mix(N,vec3(0.,1.,0.),filter64));
    }
   }
  }
 }
 // The drum table is from one 478 mm board. The origin and cut belong to
 // that board, so the close grain does not turn with the undercut edge.
 vec2 drum57=vec2(p.x-3.078,-p.z-3.065);
 bool top57=k==2&&p.y>.5759&&p.y<.640&&abs(vStyle.r-.4)<.0017&&dot(drum57,drum57)<.240*.240&&vMatter.r<.090;
 if(top57){
  vec2 ring57=turned57(drum57,deskFootprint.xz);
  if(ring57.x<.992){
   float heart57=ring57.x;
   float low57=smoothstep(.18,.38,heart57);
   float high57=smoothstep(.38,.61,heart57)*(1.-smoothstep(.61,.80,heart57));
   float grain57=(.37+.63*low57+1.21*high57)/1.556;
   float pore57=.28+.57*smoothstep(.19,.43,ring57.y)+.15*smoothstep(.43,.72,ring57.y);
   float cut57=(.63+.37*pore57)*grain57;
   float crown57=smoothstep(.600,.637,p.y);
   vec3 oil57=vMatter*vec3(.789,.878,.87)*mix(1.,cut57,.715);
   col=mix(col,oil57,.25+.737*crown57);
   float sheen57=.49-.155*smoothstep(.21,.70,heart57);
   r=mix(r,sheen57,.485*crown57);
   nudge*=1.-.89*crown57;
  }
 }
 // The 86 mm celadon body and handle are separate pieces of clay. Keep
 // the bone ring, hand-pulled handle and coffee on their own materials.
 vec2 dMug57=vec2(p.x-2.977,-p.z-3.157);
 bool cup57=k==0&&abs(vStyle.r-.23137)<.0017&&vMatter.g>.125&&vMatter.r<.04&&dot(dMug57,dMug57)<.044*.044&&p.y>.6431&&p.y<.735;
 bool drink57=k==0&&abs(vStyle.r-.11373)<.0017&&dot(dMug57,dMug57)<.038*.038&&abs(p.y-.72013)<.00079;
 if(cup57){
  vec2 clay57=vec2(dot(dMug57,vec2(-.986972,.160890)),dot(dMug57,vec2(-.160890,-.986972)));
  vec3 q57=vec3(clay57/.092+.5,(p.y-.6423)/.094);
  float kiln57=solid57(clamp(q57*40.,.5,39.5)+vec3(64.,0.,0.));
  if(kiln57<.992){
   float jade57=smoothstep(.46,.71,kiln57);
   float base57=smoothstep(.23,.46,kiln57);
   float resolve57=1.-smoothstep(.004,.012,footprint);
   vec3 colour57=mix(vec3(.21,.254,.27),vec3(.794,.856,.904),base57);
   colour57=mix(colour57,vec3(2.195,2.005,1.914),jade57);
   col*=mix(vec3(1.),colour57,.54+.46*resolve57);
   r=.266-.062*jade57+.013*(.5-marble(p.xy*425.))*resolve57;
  }
 }
 // Object-space stains on the saddle and exterior shell share the
 // upholstery coordinate system of the swept leather and its buttons.
 bool leather57=k==4&&p.y>.125&&p.y<1.162&&abs(p.x-2.566)<.609&&abs(p.z+2.52)<.624&&abs(vStyle.r-.4)<.0017;
 if(leather57){
  vec2 seat57=hideMount57(p);
  vec3 local57=(vec3(seat57,p.y)+vec3(.54,.54,-.04))/vec3(1.08,1.11,1.16);
  float tan57=solid57(clamp(local57*64.,.5,63.5));
  if(tan57<.992){
   bool inside57=vMatter.r>.131;
   float vat57=smoothstep(.44,.68,tan57)*(1.-smoothstep(.68,.89,tan57));
   float deep57=smoothstep(.14,.44,tan57);
   float stain57=(.263+.737*deep57+vat57*(inside57?1.22:.933));
   float bloom57=stain57/(inside57?1.228:1.167);
   col*=mix(1.,bloom57,inside57?.268:.604);
   r=clamp(r+.021*(1.-bloom57),.308,.652);
   // Keep Blender's original 64-cube colour structure on the pulled
   // arms. Increase separation where the saddle is stretched taut.
   int grain66=int(vStyle.w*255.+.5);
   if(grain66==142||grain66==68||grain66==170||grain66==96)
    col*=1.+.53*clamp(tan57-.50,-.169,.161);
  }
 }
 // Match the base pigment of the engraved journal strips to the
 // surrounding paper. The rule itself is integrated once per pixel.
 if(k==0&&abs(vStyle.r-.65098)<.0017&&abs(p.x-4.081)<.149&&
    abs(p.z+3.761)<.096&&p.y>.782&&p.y<.7935){
  col=vec3(.82779,.75111,.58478);
  r=.74902;
 }
 // Local finishes on the small furnishings, in the same metres as the
 // contact maps. Keep the casework, floors and wall materials untouched.
 bool tea=all(lessThan(abs(p-vec3(6.397,.56,-6.124)),vec3(.302,.0848,.219)));
 bool chess=all(lessThan(abs(p-vec3(2.65,.797,-6.95)),vec3(.46,.103,.46)));
 // The turned pieces, the veneers and the clock have separate finishes.
 // Coordinates refer to the 70 mm grid on the physical playing surface.
 vec2 square55=abs(p.xz-vec2(2.65,-6.95));
 bool set55=chess&&k==2&&p.y>.75126&&p.y<.879&&abs(vStyle.r-.321569)<.0017&&max(square55.x,square55.y)<.279;
 bool grid55=chess&&k==2&&p.y>.74880&&p.y<.7512&&vMatter.r>.20&&max(square55.x,square55.y)<.2801;
 bool clock55=chess&&p.y>.7517&&p.x<2.321&&p.x>2.227&&square55.y<.112;
 bool globe=all(lessThan(abs(p-vec3(3.75,.673,-5.2)),vec3(.427,.675,.427)));
 bool lampArea=all(lessThan(abs(p-vec3(4.73,1.12,-4.12)),vec3(.154,.38,.154)))||
               all(lessThan(abs(p-vec3(3.151,.977,-3.022)),vec3(.115,.344,.115)));
 bool glaze=k==0&&r<.27&&tea;
 bool brass=k==6&&metal>.56&&col.r>col.b*1.9&&(chess||tea||globe||lampArea);
 bool satin=k==11||(k==2&&(chess||tea||globe));
 if(satin){
  // Close-pored turned boxwood has its grain along the spindle. The
  // veneer and desktop are rubbed flat, with longer open pores.
  bool turned=chess&&vStyle.r<.33;
  vec2 cut=turned?vec2(p.y,p.x+.57*p.z):vec2(p.x,p.z+.6*p.y);
  float curl=marble(cut*vec2(4.,27.))-.5;
  float pores=(marble(cut*vec2(27.,410.)+curl*2.4)-.5)*(1.-smoothstep(.0009,.004,footprint));
  float polish=chess?smoothstep(.705,.734,p.y):1.;
  col*=mix(vec3(1.),vec3(.97,.99,1.042)*(1.+curl*.17+.27*pores),polish);
  if(chess&&p.y>.748&&p.y<.752&&vMatter.r>.2&&vMatter.r<.3)col*=.79;
  r=mix(r,(turned?.296:k==11?.396:.354)+.075*curl-.105*pores,polish);
  nudge=mix(nudge,nudge*.24+vec3(.006,.014,.043)*pores,polish);
 }else if(brass){
  // Low points in spun brass hold warmer oxide below the burnished high spots.
  vec2 q=vec2(p.x+.59*p.z,p.y+.13*p.z);
  float oxide=marble(q*63.)-.5;
  float brush=(marble(vec2(q.x*29.,p.y*712.))-.5)*(1.-smoothstep(.00045,.0023,footprint));
  col=vMatter*vec3(1.,.976,.94)*(1.-.31*oxide+.16*brush);
  metal=mix(metal,.91,.62);r=.294+.177*oxide+.099*brush+.08*(vStyle.r-.32);
  nudge=vec3(oxide,brush,-oxide)*.028;
 }else if(glaze){
  metal=0.;
  if(r<.17){
   // The tea is deeper in the centre. Turn its outer millimetres up
   // into the cup to catch the light along the wet edge.
   vec2 rad=p.xz-vec2(6.4794,-6.1886);
   float radius=length(rad);
   col*=vec3(.66,.55,.41)+vec3(.69,.58,.39)*smoothstep(.018,.041,radius);
   nudge.xz=-rad*(4.3*smoothstep(.037,.0402,radius));
  }else{
   float pool=marble((p.xy+vec2(.43,.22)*p.z)*91.)-.5;
   col*=.958+.11*pool;
   r=clamp(r-.036+pool*.048,.17,.255);
   nudge=vec3(pool,fine,-pool)*.023*nearDetail;
  }
 }else if(k==16){
  // Preserve the printed map. The walnut horizon ring shades a narrow
  // band on the curved paper, strongest just below the frame.
  float band=1.-smoothstep(.009,.065,abs(p.y-.977));
  float fibre=marble((p.xy+vec2(.47,.81)*p.z)*148.)-.5;
  // The scanned visibility already includes most of the horizon ring.
  // Keep the soft lower penumbra and the original filtered paper texture.
  col*=(1.-.23*band*mix(.45,.046,smoothstep(.958,.996,p.y)))*(1.+.13*fibre*nearDetail);
  r=.49+.08*fibre*nearDetail;
 }
 // The four split billets sit in a carrier, its open end rotated by
 // .044 radians in plan. The two cut faces give matching tree centres.
 if((k==0||k==2)&&p.x>.434&&p.x<.797&&p.z< -3.192&&p.z> -3.556&&p.y<.282){
  int stock50=int(vStyle.r*255.+.5);
  vec2 pivot50=vec2(p.x-.608,-p.z-3.374);
  vec2 sling50=mat2(.99903216,-.0439858,.0439858,.99903216)*pivot50;
  float span50=max(deskFootprint.y,length(deskFootprint.xz));
  if(k==0&&stock50==150){
   // Actual growth pitch, height and skew from each radial split.
   bool pale50=vMatter.r>.493;
   bool left50=pale50?vMatter.r<.543:vMatter.r>.405;
   vec4 stockA50=pale50?(left50?vec4(.342,.008,-.004,2.):vec4(.278,.007,.008,3.)):
      (left50?vec4(.307,-.013,.003,0.):vec4(.316,-.002,-.005,1.));
   vec3 pith50=pale50?(left50?vec3(-.041724,.093677,211.):vec3(.008873,.091880,221.)):
      (left50?vec3(-.011278,.017688,193.):vec3(.00458,.00931,254.));
   float depth50=clamp((sling50.x-stockA50.y)/stockA50.x+.5,0.,1.);
   vec2 grain50=vec2(sling50.y,p.y-.00908)-pith50.xy-vec2(stockA50.z*(depth50-.5),.0026*sin(depth50*3.+stockA50.w));
   float knot50=marble(grain50*23.+.37*sling50.x+seed)-.5;
   float grainSpan50=length(vec2(deskFootprint.z+.044*deskFootprint.x,deskFootprint.y));
   float rings50=1.-smoothstep(.221,.526,grainSpan50*pith50.z);
   float hair50=1.-smoothstep(.00052,.00188,span50);
   float pulp50=hair50*(marble((grain50+vec2(.074,.046)*sling50.x)*577.)-.5);
   float growth50=6.2831853*pith50.z*(length(grain50)+.0063*knot50+.00087*pulp50);
   float late50=-cos(growth50+.268);
   float pores50=smoothstep(.90,.996,abs(receivingNormal.x));
   col*=vec3(1.)+vec3(.151,.18,.204)*rings50*late50+(.119*pulp50+.058*knot50)*(.68+.32*pores50);
   r=clamp(r+.051*pulp50-.032*late50*rings50,.44,.77);
   nudge.yz+=vec2(pulp50+.18*rings50*late50,pulp50-.2*rings50*late50)*.062;
  }else if(k==2&&stock50==204){
   // Short, circumferential lenticels in the birch. Dark oak on the
   // other splits has longitudinal furrows which follow the bark plates.
   bool birch50=vMatter.r>.295;
   vec2 bark50=vec2(sling50.x,sling50.y+p.y*.795);
   vec2 scale50=birch50?vec2(106.,15.8):vec2(23.6,139.);
   float relief50=1.-smoothstep(.0027,.0095,span50);
   float patina50=marble(bark50*19.+seed)-.5;
   float fissure50=marble(bark50*scale50+.51*patina50)-.5;
   float burst50=smoothstep(.221,.43,-fissure50);
   float mark50=birch50?.136:.461;
   col*=1.+.128*patina50+relief50*(mark50*fissure50-(birch50?.326:.224)*(burst50-.095));
   nudge+=relief50*.117*vec3(fissure50,-burst50,.46*fissure50);
   r=clamp(.794+.04*fissure50*relief50,.70,.88);
  }else if(k==0&&stock50==133){
   float nap50=(marble((p.xy+vec2(.282,.721)*p.z)*288.)-.5)*(1.-smoothstep(.00069,.00276,span50));
   float stain50=marble((p.zy+.351*p.x)*7.+seed)-.5;
   col*=vec3(1.136,1.062,1.013)*(.988+.174*stain50+.233*nap50);
   r=clamp(.519+.187*nap50,.32,.71);
   nudge+=vec3(nap50,-nap50,.47*nap50)*.058;
  }
 }
 if(set55){
  // Above the turned foot, suppress the table's broad end-grain lift.
  // The open crowns receive direct sky. Keep the board's warm local
  // return under the skirt, even for the darker stained set.
  float rise55=smoothstep(.757,.814,p.y);
  float sky55=smoothstep(.689,.974,vAccess.r);
  float stain55=step(vMatter.r,.275);
  float open55=.49*rise55+.51*sky55;
  vec3 absorb55=mix(vec3(.776,.748,.732),vec3(.722,.731,.74),stain55);
  col*=mix(vec3(1.054,1.05,1.052)-.042*stain55,absorb55,open55);
  // The four horse heads (B/G files on the back ranks) have deeper
  // carved folds than the lathe-turned pieces. Keep their faces waxed,
  // with warmer, weaker first-surface return on pale end grain.
  if(abs(square55.x-.175)<.028&&abs(square55.y-.245)<.032&&p.y>.7805){
   col*=mix(vec3(.887,.891,.904),vec3(1.137,1.134,1.109),stain55);
  }
  r=clamp(r+.031*rise55,.29,.47);
 }else if(grid55){
  // Keep the actual pigment of each square. The open pores of walnut
  // have a warmer return than the closed, light maple veneer.
  float maple55=step(.394,vMatter.r);
  col*=mix(vec3(1.066,1.031,1.018),vec3(.901,.893,.891),maple55);
  r+=.013+.013*maple55;
 }
 N=normalize(N+nudge);float nv=sat(dot(N,V)),edge=pow(1.-nv,4.);
 float ao=mix(.098,1.,smoothstep(.069,1.063,vAccess.x));
 float shade=N.y>.58?grounding(p):1.;
 if(shade<.999)ao=mix(ao,1.,.42)*max(.077,pow(shade,1.94));
 // The thin score pad and felt clock base have their own contact
 // shadows. The diffuse transport already includes their silhouettes.
 // Confine the extra darkening to the turn of the paper and felt.
 if(board55&&receivingNormal.y>.99&&p.y>.7499&&square55.y<.18&&square55.x>.303){
  bool score63=p.x>2.65;
  vec2 local63=p.xz-(score63?vec2(3.023,-6.951):vec2(2.274,-6.95));
  if(score63)local63=mat2(.999048,.043619,-.043619,.999048)*local63;
  vec2 extent63=score63?vec2(.052,.084):vec2(.0415,.1055);
  vec2 df63=abs(local63)-extent63;
  float dist63=length(max(df63,vec2(0.)))+min(0.,max(df63.x,df63.y));
  float width63=min(length(dx56),length(dy56));
  float resolved63=1.-smoothstep(.0027,.0067,width63);
  float lip63=.0011+min(.005,.44*width63);
  float seat63=smoothstep(-.001-lip63,(score63?.0023:.008)+lip63,dist63);
  float release63=1.-smoothstep(.014,.055,dist63);
  // Only the front of the clock looks out onto the lit score pad.
  // The far edge remains in shadow beneath the overhanging case.
  if(!score63)release63*=smoothstep(.029,.043,local63.x)*(1.-smoothstep(.096,.116,abs(local63.y)));
  float target63=score63?(.616+.372*seat63)*(.931+.069*shade):
                         (.389+.593*seat63)*(.84+.16*shade);
  ao=mix(ao,clamp(target63,ao,3.*ao),resolved63*release63);
 }
 bool lifted=k>=32&&p.x>.39;
 bool signedBall=k==32||k==33||k==38;
 if(lifted)ao=mix(ao,1.,signedBall?.78:.26);
 // The soft inner liner is deeply enclosed by the shell. It sees the
 // small shelf emitter only through gaps, unlike exterior rubber.
 // Match the original pearl, graphite and impact foam material records.
 if(cavity45>.5&&k==37&&vStyle.r>.66&&vMatter.r>.018){
  float pearl45=step(.15,vMatter.r);
  float path45=max(vHot,max(vAccess.g,vAccess.b));
  float open45=max(smoothstep(.46,.958,vAccess.x),smoothstep(.018,.71,path45));
  float inner45=lifted?.54:mix(.147,.522,pearl45);
  ao*=mix(inner45,1.,open45);
 }
 vec3 north=vec3(4.3,3.7,-8.38)-p,east=vec3(8.95,3.8,-4.1)-p;
 float northI=(.22+.78*vAccess.g)*dotL(N,north)/(1.+.044*dot(north,north));
 float eastI=(.22+.78*vAccess.b)*dotL(N,east)/(1.+.046*dot(east,east));
 float day=1.-.875*dusk;
 float upper=smoothstep(2.9,3.6,p.y);
 vec3 sky=mix(vec3(.81,.91,1.),vec3(.419,.665,1.),dusk);
 float sheltered=(1.-smoothstep(1.55,3.8,-p.z))*(1.-smoothstep(2.93,3.39,p.y));
 float bay=smoothstep(4.1,7.8,-p.z);
 float vault=1.-.465*sheltered;
 float analytic=(northI*(1.52+.92*bay)+eastI*1.19)*vault+.214*bay*(.44+.56*N.y);
 vec3 light;
 if(vAccess.a>=0.){
  // Keep normal-map directionality and use actual visible solid angle at
  // window reveals, case interiors and on the underside of the gallery.
  vec3 fill=vec3(.139,.122,.108)*(.79+.21*N.y)*mix(1.,.218,dusk)+sky*day*(.050+.032*N.y);
  float aperture=mix(analytic,1.26*vAccess.a,.59);
  light=fill*vault+sky*day*aperture+vBounce*1.84;
 }else{
  vec3 ambient=vec3(.171,.136,.098)*(.80+.20*N.y)*mix(1.,.265,dusk)+sky*day*(.078+.037*N.y);
  ambient+=vBounce*vec3(.98,.91,.87)*mix(1.,.49,dusk);
  light=ambient*vault+sky*day*analytic;
 }
 vec3 center=vec3(4.,3.99,-4.)-p,deskL=vec3(4.73,1.282,-4.12)-p;
 vec3 readingL=vec3(3.151,1.11,-3.022)-p;
 // Source dimensions and ratios from the master lighting rig. The opening
 // clips the light cone so it can spill onto the floor but not through stone.
 vec3 fire=vec3(.406,.404,-4.275)-p;
 float crossing=clamp((p.x-.50)/max(.001,-fire.x),0.,1.);
 vec2 atArch=p.yz+crossing*fire.yz;
 float through=(1.-smoothstep(.315,.516,abs(atArch.y+4.275)))*(1.-smoothstep(.876,1.046,atArch.x));
 float facingOut=smoothstep(-.05,.176,-fire.x);
 float behind=1.-smoothstep(.401,.553,p.x);
 float throat=(1.-smoothstep(.377,.469,abs(p.z+4.275)))*(1.-smoothstep(.86,.973,p.y));
 float hearthMask=mix(facingOut*through,throat,behind);
 float fixtures=mix(1.,.159,dusk);
 // Keep each emitter's penumbra independent, including the flicker
 // on the jambs. Low residual light stands for the shaded room bounce.
 vec4 keyLight=mix(vec4(.25,.31,.29,.425),vec4(1.),vKeys);
 float mainL=lamp(N,center,2.17,1.22);
 float tableBeam=smoothstep(.035,.292,readingL.y);
 // The wide study shade illuminates the page from above. At a shallow angle
 // the spill is blocked by its rim. A second, weaker source is under the pleats.
 float cone=smoothstep(.285,.671,deskL.y*inversesqrt(.01+dot(deskL,deskL)));
 float studyBeam=keyLight.g*lamp(N,deskL,.49,.061)*(.124+1.087*cone);
 // The pool on the leather insert is bounded by the shade. A second
 // reflection from the lining softens its edge near the base.
 if(k==11){
  float studyPaper=exp(-2.96*dot(deskL.xz,deskL.xz));
  float baffle=smoothstep(.12,.69,deskL.y)*(1.-smoothstep(.599,1.043,length(deskL.xz)));
  studyBeam+=.221*studyPaper*baffle;
  float draught=smoothstep(.03,.48,deskL.y)*(1.-smoothstep(.02,.606,deskL.x));
  col*=mix(vec3(1.),vec3(.63,.68,.86),dusk*(1.-draught));
 }
 float lowFill=lamp(N,readingL-vec3(0.,.113,0.),.13,.045);
 float wingBeam=keyLight.b*(lamp(N,readingL,.443,.04)*(.081+.79*tableBeam)+lowFill*tableBeam);
 float smallL=studyBeam*mix(1.,1.077,dusk)+wingBeam*mix(1.,1.153,dusk);
 smallL+=lamp(N,vec3(7.78,1.23,-7.44)-p,.186,.06)*mix(1.,.22,dusk);
 float locality=smoothstep(.026,.32,p.x)*(1.-smoothstep(.6,1.03,p.x));
 vec3 golf=vec3(.323,2.124,-1.958)-p,helmet=vec3(.317,1.7515,-.655)-p;
 float wash=lamp(N,golf,.084,.013)*smoothstep(-.01,.05,golf.y)+lamp(N,helmet,.124,.018)*smoothstep(-.01,.07,helmet.y);
 smallL+=wash*1.245*locality*(k>=32?(lifted?0.:vHot):1.);
 if(k>=32){
  // Warm shelf return balanced by spill from the windows, with the
  // occlusion of the rim, cage, padding and seams baked independently.
  vec3 front=vec3(1.,.45,.18);
  float facing=dotL(N,front);
  light+=sky*day*(.117+.283*facing)*(signedBall?.33:1.);
  light+=vec3(.117,.072,.035)*dotL(N,vec3(.5,-.8,.2));
  if(signedBall)light+=vec3(.077,.042,.017)*(.81+.43*dusk);
 }
 vec3 displayStrip=vec3(.337,2.1415,-1.445)-p;
 if(!lifted&&p.x<.61&&abs(displayStrip.z)<.295&&p.y>1.788&&p.y<2.153){
  vec3 dxStrip=displayStrip;
  dxStrip.z-=clamp(dxStrip.z,-.088,.088);
  float displayFade=1.-smoothstep(.142,.277,abs(displayStrip.z));
  smallL+=lamp(N,dxStrip,.102,.019)*displayFade*(k==32||k==33?vHot:1.)*smoothstep(0.,.052,dxStrip.y);
 }
 // Picture light and reflected illumination on the left wall.
 vec3 frame=vec3(.53,3.284,-4.275)-p;
 // This light has a horizontal diffuser, so spread its source across
 // the top rail and let it fall off just beyond the frame.
 vec3 diffuser=frame;diffuser.z-=clamp(diffuser.z,-.294,.294);
 smallL+=lamp(N,diffuser,.488,.054)*mix(1.,.749,dusk)*smoothstep(-.024,.122,frame.y)*locality;
 smallL+=lamp(N,vec3(1.255,2.217,-3.45)-p,.183,.31)*locality*mix(1.,.32,dusk);
 float spots=lamp(N,vec3(2.89,4.89,-.92)-p,.387,.18);
 spots+=lamp(N,vec3(.55,3.22,-4.275)-p,.109,.156);
 spots+=lamp(N,vec3(5.12,4.95,-2.12)-p,.48,.3)+lamp(N,vec3(6.73,1.96,-6.64)-p,.24,.22);
 spots+=lamp(N,vec3(2.82,2.58,-6.49)-p,.20,.30);
 spots+=lamp(N,vec3(2.83,2.99,-.55)-p,.137,.147)+lamp(N,vec3(2.86,5.2,-.52)-p,.162,.10);
 spots+=lamp(N,vec3(6.55,2.51,-.52)-p,.132,.127);
 spots*=mix(1.,.295,dusk);
 spots+=mix(1.,keyLight.r,smoothstep(.0,.34,p.z))*lamp(N,vec3(4.92,2.52,1.43)-p,.78,.18)+lamp(N,vec3(3.87,2.07,1.93)-p,.239,.07)+lamp(N,vec3(5.97,2.07,1.93)-p,.239,.07);
 float warm=(mainL*vault*keyLight.r*fixtures+smallL*.88+spots*.766)*.82;
 light+=candle*warm;
 // Warm return from the hearth on the lower flutes and pale stone.
 if(k==3&&p.x<.89&&abs(p.z+4.275)<1.17&&p.y<1.56)
  light+=vec3(.235,.105,.037)*keyLight.a*exp(-1.75*dot(fire,fire))*(.15+.85*hearthMask);
 if(k==2&&p.x<.51&&p.y>1.8&&p.y<2.2&&abs(p.z+1.445)<.174){
  float pits=marble(xy*327.);
  col*=vec3(1.,.95,.9)*(.895+.13*pits);
 }
 if(k>=32){
  // Block the gallery fill below the shelf return. Carry a softer key
  // around the object once the reader has picked it up.
  if(lifted){
   vec3 key=normalize(vec3(.59,.814,.31));
   float a=clamp(.048+.952*dot(N,key),0.,1.);
   light=light*.41+vec3(1.,.809,.636)*(a*1.61+.071)+sky*day*.236*dotL(N,vec3(.3,.3,-1.));
  }else if(signedBall){
   light*=.425+.492*smoothstep(-.54,.74,N.y);
  }
  if(k==38||k==32)light+=vec3(.612,.548,.468)*(k==38?1.:signedInk);
 }
 float pool=exp(-4.7*dot(readingL.xz,readingL.xz))*smoothstep(.14,.38,readingL.y);
 light+=vec3(.50,.235,.075)*pool*max(0.,N.y);
 if(k==21)light+=vec3(1.24,.968,.587)*mix(1.,.75,dusk)*exp(-5.7*dot(diffuser,diffuser));
 float firePower=1.+(pulse-1.)*2.65;
 float glow=lamp(N,fire,.869,.111)*firePower*keyLight.a*(.903+.292*dusk)*(.066+.934*hearthMask);
 float aperture=(1.-smoothstep(.417,.57,abs(p.z+4.275)))*(1.-smoothstep(.9,1.2,p.y))*(1.-smoothstep(.33,.56,p.x));
 // Darkening from combustion deposits is strongest below the lintel.
 if(k==3&&p.x<.422&&abs(p.z+4.275)<.436&&p.y<1.144){
  float soot=smoothstep(.27,1.00,p.y)*(1.-smoothstep(.28,.57,abs(p.z+4.275)));
  col*=1.-soot*(.77+.21*marble(xy*14.));
 }
 light+=ember*glow+vec3(1.,.218,.028)*aperture*.31*firePower;
 // The interior visibility field does not include the south sky. The
 // front boards stand at z=.314 and .322. The porch projects to 4.55.
 bool siding=k==2&&p.z>.237&&p.z<.46&&p.y>.624&&p.x>-.18&&p.x<9.18&&receivingNormal.z>-.06;
 bool masonry=(k==0||k==3)&&p.z>.25&&p.z<.45&&p.y<.635&&p.y>-.19&&p.x>-.16&&p.x<9.23;
 bool portico=(k==2||k==3||k==0)&&p.z>2.784&&p.z<4.58&&p.y>-.19&&p.y<3.39&&abs(p.x-4.93)<2.01;
 if(siding||masonry||portico){
  // Diffuse sky above a snow-covered court. Integrate the occlusion of
  // the pitched eave and the canopy, including light from the open sides.
  float head=max(0.,9.395-.552*abs(p.x-4.5)-p.y);
  float roof=head*inversesqrt(.49+head*head);
  float reach=max(0.,4.55-p.z);
  float gap=max(0.,3.31-.1305*(p.z-.26)-p.y);
  float under=1.-gap*inversesqrt(.008+gap*gap+reach*reach);
  float flank=1.-smoothstep(1.29,2.44,abs(p.x-4.93));
  float shelter=flank*under*(1.-smoothstep(3.18,3.52,p.y));
  float entry=portico?smoothstep(2.825,2.94,p.z):1.;
  float openSky=roof*(1.-.94*shelter);
  float court=(1.-.54*shelter)*(.228-.119*N.y);
  float irradiance=court+openSky*(.362+.266*N.y+.082*N.x);
  light+=sky*day*irradiance*entry;
 }else if(p.z>3.||p.x>9.||p.y>6.1||p.x<-.12||p.z< -8.6||k==12)light+=sky*day*(.55+.56*max(0.,N.y));
 if(k==3&&p.x<.38&&abs(p.z+4.275)<.434&&p.y<.945)light*=.61;
 // Softer warm spill around the chandelier and the brass telescope.
 if(p.y>3.1){
  vec2 delta=p.xz-vec2(4.,-4.);
  vec3 fixture=vec3(4.+.73*normalize(delta+vec2(.00001)).x,4.285,-4.+.73*normalize(delta+vec2(.00001)).y);
  light+=candle*lamp(N,fixture-p,.25,.112)*.59*fixtures;
 }
 // Light reaches a shelf return through a narrow slot. Broad vertex
 // interpolation on the original wall cannot represent this recess.
 if(k==0&&p.x<.51&&p.z>-.39&&p.z<.02&&vMatter.r>.60){
  float seal=smoothstep(.112,.451,p.x);
  ao*=.037+.963*seal;
 }
 // Room fill is more neutral than the direct amber sources.
 float grey=dot(col,vec3(.242,.686,.072));
 if(k==1||k==2||k==4||k==11)col=mix(col,vec3(grey),k==11?.17:.085);
 // Preserve local contact shadows where the upper gallery lamps
 // meet the carved return, the frame and the lip of the case.
 if(p.y>3.51&&p.z>-.65&&p.z<0.){
  if(abs(p.x-2.86)<1.09&&p.y<5.426){
   vec3 arm=vec3(2.86,5.30172,-.44)-p;
   float artWash=stripIrradiance(arm,N,vec2(.90838,-.41815),.375);
   float shield=(1.-smoothstep(.833,1.064,abs(p.x-2.86)))*(1.-smoothstep(5.334,5.424,p.y));
   light+=vec3(1.,.791,.58)*artWash*shield*mix(.648,.432,dusk);
  }
  if(abs(p.x-4.925)<.643&&p.y>5.418&&p.y<5.843){
   vec3 arm=vec3(4.925,5.8,-.54)-p;
   float wash=stripIrradiance(arm,N,vec2(.97318,-.23003),.25);
   light+=vec3(1.,.775,.563)*wash*smoothstep(5.418,5.483,p.y)*mix(.261,.060,dusk);
  }
 }
 if(k==7){
  // The top and back of each shelf mask most analytic sky and bulb
  // spill. Use its transported sky and lamp field plus the measured
  // aperture, and admit the broad fill only through exposed openings.
  bool blade=vUV.x>.25,pot=stoneware41();
  float visible=.61*vAccess.g+.39*vAccess.b;
  float opening=smoothstep(.225,.92,visible+.41*vKeys.r);
  float area=vAccess.a<0.?max(0.,analytic)*visible:vAccess.a;
  vec3 fill=min(light,vec3(.45))*(.028+.117*opening);
  vec3 garden=vBounce*(.80+.43*opening)+sky*day*(.36*area+.016+.044*opening)+fill;
  if(blade){
   int code=int(vStyle.r*255.+.5);
   bool fern=code==124||code>=135;
   // A thin blade transmits part of the light arriving on its other
   // side. The angle changes with the folded leaf, including underneath.
   float reverse=.64*dotL(-N,north)+.36*dotL(-N,east);
   vec3 through=vBounce*.96+sky*day*(.021+.235*opening)*(.41+.59*reverse)+fill*.69;
   light=mix(garden,through,fern?.235:.18);
  }else if(pot||r>.65){
   light=vBounce*(.806+.86*opening)+sky*day*(.384*area+.195*opening*opening)+fill*(.53+1.16*opening);
   // The baked fields already contain much of the shelf occlusion.
   // Retain contact under the saucer while softening double darkening.
   ao=mix(ao,1.,pot?.225:.348);
  }else light=garden;
  // Light returned by the timber and the fixtures below the upper board.
  // A reflected ray from inside a shelf has a warm bias even by daylight.
  float gap=smoothstep(.025,.684,.79*vKeys.r+.21*min(vAccess.g,vAccess.b));
  float overcast=smoothstep(.085,.81,visible);
  float nearShelf=smoothstep(.04,.72,-N.y);
  float diffuseFill=.09+.91*gap;
  vec3 wood=mix(vec3(.168,.118,.085),vec3(.046,.028,.008),dusk);
  vec3 bounced=vec3(0.);
  int finishCode=int(vStyle.r*255.+.5);
  if(blade){
   bool spore=finishCode==124||finishCode>=135;
   bool folded=finishCode==94||finishCode==124;
   // The older, thick leaves have two separate walls. Take a share of the
   // outward diffuse sky on the turned side, including the shadowed tips.
   float back=1.-smoothstep(.09,.54,visible);
   float wrapped=folded?.0:back*(.065+.169*dotL(-N,north));
   bounced=wood*diffuseFill*(spore?.49:.94);
   bounced+=sky*day*(wrapped+.039*overcast);
  }else if(pot){
   // The fired glaze picks up light from the timber below its belly.
   // Temper the second AO term on the curved return, away from contact.
   float low=(1.-ao)*(.39+.61*nearShelf);
   bounced=wood*(.254+1.36*low+.47*dusk)*diffuseFill;
   bounced+=sky*day*.061*overcast;
   if(finishCode!=102)bounced+=sky*day*.118*(1.-overcast);
   ao=mix(ao,1.,.27*1.000);
  }else if(finishCode==176&&vMatter.r>.16){
   // A bare clay rim is lit from above and below. Retain the deep
   // contact at the actual footprint, masking the returned light there.
   float clear=smoothstep(.11,.39,vAccess.x);
   bounced=wood*clear*(.85+1.66*nearShelf)*(.23+.77*gap);
   bounced+=sky*day*overcast*(.09+.16*nearShelf);
   ao=mix(ao,1.,.58*clear*1.000);
  }else if(r<.70)bounced=wood*diffuseFill*.43;
  light+=bounced*1.000;
 }
 vec3 gain67=bounceGain(p,receivingNormal,k);
 vec3 diffuse=col*light*ao*gain67;
 vec3 F=mix(vec3(.037),col,metal);vec3 spec=mix(F,max(F,vec3(1.-.75*r)),edge*.91);
 vec3 rayToCourt=reflect(-V,N);
 vec3 reflectLight;
 // Reflect the existing outdoor probe on wood and stone facing the court.
 if(siding||masonry)reflectLight=measured(rayToCourt,vec3(0.),19.,smoothstep(.31,.65,r),ggxRegion(2),ggxRegion(4));
 else reflectLight=reflected(rayToCourt,r);
 float windowSpec=(specular(N,V,north,max(.42,r))*vAccess.g+specular(N,V,east,max(.42,r))*vAccess.b);
 if(arm60){
  vec3 lobe60=normalize(mix(receivingNormal,N,.62));
  vec3 ray60=reflect(-V,lobe60);
  float cone60=.09+1.57*r*r;
  float front60=rollBank60(p.xy,ray60.xy,-ray60.z,8.415+p.z,9.,cone60)*vAccess.g;
  float side60=rollBank60(vec2(-p.z,p.y),vec2(-ray60.z,ray60.y),ray60.x,9.015-p.x,8.4,cone60)*vAccess.b;
  windowSpec=mix(windowSpec,.276*min(1.,front60+side60),0.073);
 }
 // The rounded crest of the saddle hide is open to the sky. The
 // underside rolls back into shadow at both seats. Keep the receiving
 // normal independent of the finer grain for this broad light.
 if(arm60){
  float sofa60=1.-smoothstep(-6.91,-6.81,p.z);
  float up60=receivingNormal.y;
  float crest60=smoothstep(.425,.731,up60)*(1.-smoothstep(.921,1.,up60));
  float return60=1.-smoothstep(-.122,.452,up60);
  diffuse*=1.-.112*return60*mix(1.,.57,sofa60);
  diffuse+=col*vec3(.92,1.,1.14)*day*ao*crest60*mix(.013,.083,sofa60);
 }
 float gloss=mix(k==1?.91:k==4?.437:k==5||k==9?.065:.34,1.29,metal);
 vec3 specL=reflectLight*gloss+sky*day*windowSpec*(.54+.42*metal);
 specL+=candle*(keyLight.g*specular(N,V,deskL,r)*.31/(.13+dot(deskL,deskL))+keyLight.b*specular(N,V,readingL,r)*.72/(.16+dot(readingL,readingL))+keyLight.r*specular(N,V,center,r)*.67*fixtures);
 specL+=ember*keyLight.a*specular(N,V,fire,max(.32,r))*firePower*.79*hearthMask/(.38+dot(fire,fire));
 // Clear lacquer on polished brass returns a neutral first-surface
 // glint. Resolve both window banks continuously in its reflected cone.
 if(k==6&&vStyle.r<.38&&vStyle.g>.56&&vMatter.r>1.9*vMatter.b&&(brass||vStyle.g>.76)){
  float coneWidth=max(.012,r*r*.87);
  vec3 reflectedRay=vec3(rayToCourt.xy,-rayToCourt.z);
  float back=metalWall42(8.409+p.z,p.xy,reflectedRay,1.8,5.,coneWidth)*vAccess.g;
  float side=metalWall42(9.009-p.x,vec2(-p.z,p.y),reflectedRay.zyx,2.1,4.,coneWidth)*vAccess.b;
  vec3 source=mix(vec3(.65,.812,1.),vec3(.331,.537,1.),dusk);
  // Replace the broad point-light estimate so it is not counted twice.
  specL-=sky*day*(.81*windowSpec)*(.54+.42*metal);
  if(brass)specL=specL*.69+reflectLight*.38;
  specL+=source*day*min(1.,side+back)*(brass?.46:.3312);
  spec+=.044*(1.-spec)*(1.-edge);
 }else if(glaze||brass||satin||k==16){
  float pane=paneLight(p,reflect(-V,N),r);
  // Separate the cool rectangular source from the existing warmer
  // highlights. Preserve dark portions of brass between reflections.
  specL*=glaze?.82:brass?.69:.77;
  specL+=sky*day*pane*(glaze?1.85:brass?.63:k==16?.25:.29);
  specL+=reflectLight*(glaze?.84:brass?.38:k==16?.14:.265);
  if(glaze)specL+=candle*specular(N,V,vec3(7.78,1.23,-7.44)-p,r)*.82;
 }
 if(k>=32){
  vec3 hRay=reflect(-V,N);
  // Integrate the narrow rectangular display light over the shell in
  // world space. Its apparent length changes with the viewer's angle.
  if(k==34){
   vec3 dhx=dFdx(hRay),dhy=dFdy(hRay);
   float variance=min(.16,dot(dhx,dhx)+dot(dhy,dhy));
   float cone=sqrt(pow(.0245+.68*r*r,2.)+.158*variance);
   bool cup=vStyle.b>.5;
   vec3 room=specL+reflectLight*1.48+sky*day*paneLight(p,hRay,r)*.97;
   vec3 reflected47=lifted?room:shelf47(p,hRay,cone,(cup?.47:.76)*room);
   float direct47=strip47(p,hRay,cone,lifted);
   float open47=lifted?.88:vHot;
   float entering47=lifted?1.:smoothstep(.04,.74,vHot);
   // The case blocks light from the far wall. The lower cup sits below
   // the paired horizontal bars, facing away from the shelf spotlight.
   diffuse*=lifted?(cup?.85:1.):(cup?.49:mix(.55,.95,entering47));
   spec=mix(F+vec3(.021),vec3(.86),pow(1.-nv,5.));
   if(cup){
    vec3 localP=(p-modelMatrix[3].xyz)*mat3(modelMatrix);
    vec3 localRay=hRay*mat3(modelMatrix);
    float rail=rail47(localP,localRay,vec3(.3108,1.4728,-.6135),vec3(.3251,1.5408,-.6091),cone);
    rail=max(rail,rail47(localP,localRay,vec3(.3216,1.5298,-.654),vec3(.299,1.5298,-.575),cone));
    rail=max(rail,rail47(localP,localRay,vec3(.316,1.4746,-.646),vec3(.298,1.4746,-.581),cone));
    reflected47=mix(reflected47,vec3(.41,.365,.32),rail*.85);
   }
   specL=reflected47+vec3(1.,.82,.629)*direct47*open47*(lifted?30.:103.);
   // The clear coat returns neutral light at the strip itself. Off
   // that highlight the pigmented base is a cooler, deeper green.
   if(!lifted){
    float open60=smoothstep(.74,.98,vHot);
    float rise60=smoothstep(.112,.759,receivingNormal.y);
    float skirt60=1.-smoothstep(-.565,.015,receivingNormal.y);
    float partial60=smoothstep(.275,.582,vHot)*(1.-smoothstep(.742,.963,vHot));
    float core60=smoothstep(.0005,.021,direct47);
    if(!cup){
     float gloss60=open60*rise60;
     diffuse*=mix(vec3(1.),vec3(.703,.886,1.044),gloss60);
     specL*=mix(vec3(1.),vec3(.723,.869,1.006),gloss60*(1.-core60));
     diffuse+=vec3(.017,.014,.010)*partial60*(.43+.57*rise60);
     diffuse+=vec3(.0059,.0043,.0027)*skirt60*ao;
    }else{
     // Warm chin web and lower edge return in the recess between bars.
     diffuse+=vec3(.004,.0018,.002)*(.66+.34*ao);
    }
   }
  }else if(!signedBall){
   float path=((lifted?1.842:1.7515)-p.y)/max(.002,hRay.y);
   vec2 hit=p.xz+path*hRay.xz-vec2(lifted?.813:.317,-.655);
   float blur=.0043+path*r*r*1.27;
   vec2 edgeDist=max(vec2(0.),abs(hit)-vec2(.011,.091));
   float soft=exp(-dot(edgeDist,edgeDist)/max(1e-7,blur*blur))*step(.01,hRay.y)*(lifted?.84:vHot);
   specL+=vec3(1.,.824,.657)*soft*11.*(.8+.3*dusk);
   specL+=candle*specular(N,V,lifted?vec3(.58,.68,.37):helmet,max(.23,r))*(lifted?.65:vHot)*.47;
  }else{
   specL*=.68;
   specL+=vec3(1.,.834,.671)*specular(N,V,lifted?vec3(.59,.814,.31):displayStrip,max(.37,r*.82))*(lifted?.91:vHot)*5.1;
  }
  if(k==35){
   specL+=reflectLight*1.48;
   specL+=sky*day*paneLight(p,hRay,r)*.97;
   spec+=vec3(.021)*(1.-edge);
  }
 }
 // Satin shellac. The 14 mm roundover sees a continuous arc of the
 // tall panes. Its angular footprint widens with the projected pixel.
 if(board55&&p.y>.681){
  float pitch63=min(length(dx56),length(dy56));
  float edge63=max(square55.x,square55.y);
  float arc63=smoothstep(.433,.438,edge63)*smoothstep(.731,.739,p.y);
  float polish63=1.-smoothstep(.0029,.0081,pitch63);
  if(arc63>.001){
   vec3 dir63=normalize(mix(receivingNormal,N,.24));
   vec3 ray63=reflect(-V,dir63);
   float cone63=.105+.37*r*r+min(.36,32.*pitch63);
   float north63=metalWall42(8.409+p.z,p.xy,vec3(ray63.xy,-ray63.z),1.8,5.,cone63)*vAccess.g;
   float east63=metalWall42(9.009-p.x,vec2(-p.z,p.y),vec3(-ray63.z,ray63.yx),2.1,4.,cone63)*vAccess.b;
   float glass63=min(1.,north63+east63);
   // The cool part of the reflected cone clears the chairs and
   // muntins at its crown. The underside sees warmer floor return.
   float high63=smoothstep(.29,.80,ray63.y);
   float open63=.27+.73*smoothstep(.31,.87,dir63.y);
   float end63=abs(dir63.x);
   float turn63=arc63*(.4+.6*polish63);
   float glazing63=glass63*(.144+.851*high63);
   float origin63=smoothstep(-.04,.44,-dir63.z);
   float blocked63=smoothstep(-.11,.56,dir63.z);
   specL*=1.-turn63*(.19+.42*origin63+.13*blocked63);
   specL+=vec3(.253,.631,1.)*day*turn63*glazing63*open63*(.471+.557*end63);
   // End grain on the radius faces the east windows. Keep the
   // longitudinal face next to the upholstered player in the shade.
   float eastEnd63=smoothstep(.31,.82,dir63.x);
   float waist63=smoothstep(.12,.56,dir63.y)*(1.-smoothstep(.74,.97,dir63.y));
   diffuse*=1.+turn63*(.206*eastEnd63*waist63-.089*blocked63-.061*origin63);
  }
  // Bound the first-surface return at a low angle. The room probe
  // and the traced contacts still replace the light behind the men.
  float grazing63=(1.-smoothstep(.18,.566,V.y))*smoothstep(.965,.994,receivingNormal.y);
  specL*=1.-.283*grazing63;
  if(receivingNormal.y>.994&&p.y>.7499&&square55.y<.16&&p.x>2.319&&p.x<2.363){
   // A diffuse return from the two enamel dials only where the
   // eye's ray really points through their 68 mm circles.
   float d63=max(.015,-rayToCourt.x);
   float t63=(p.x-2.3127)/d63;
   vec2 face63=p.yz+rayToCourt.yz*t63-vec2(.8202,-6.95);
   face63.y=abs(face63.y)-.0517;
   float spread63=.0063+.251*t63;
   float area63=1.-smoothstep(.034-spread63,.034+spread63,length(face63));
   area63*=smoothstep(.05,.48,d63)*(.034/(.034+spread63));
   specL+=vec3(.74,.608,.367)*day*area63*polish63;
  }
 }
 // The playing surface is 1 mm above the walnut table. Reuse the
 // local illumination on each side's measured linear pigment. Only
 // replace the reflected light intercepted by one of the chessmen.
 if(chess&&k==2&&abs(p.y-.751)<.0002&&receivingNormal.y>.95){
  vec2 q=p.xz-vec2(2.65,-6.95);
  if(max(abs(q.x),abs(q.y))<.2801){
   vec2 f=overBoard(q,rayToCourt,r,footprint);
   float covered=f.x+f.y;
   vec3 piece=vec3(.102,.046,.018)*f.x+vec3(.661,.477,.253)*f.y;
   specL+=(light*piece-specL*covered)*(.8/max(1.,covered));
  }
 }
 if(k==7){
  bool pot=stoneware41(),blade=vUV.x>.25;
  // Resolve the same finite panes as the nearby lacquer. The ceramic's
  // clear glaze has a stronger, narrower lobe than a living cuticle.
  float opening=smoothstep(.05,.82,.48*vAccess.b+.52*vAccess.g);
  specL*=pot?.36+.51*opening:blade?.175+.32*opening:.235;
  if(pot||blade){
   float pane=paneLight(p,rayToCourt,r);
   float coating=pot?.28:vStyle.r>.48?.06:.145;
   specL+=sky*day*pane*opening*coating*(pot?1.46:.53);
   specL+=reflectLight*opening*coating*.32;
  }
 }
 // Bound the broad glints of oiled brass and rough, lacquered surfaces.
 // Alloy high spots carry current and return light in reflection. Leave
 // diffuse scatter to the oxidized fraction. The clear finish contributes
 // a weak neutral first surface, most apparent in moving blue highlights.
 if(k==6){
  float exposed=.955*smoothstep(.817,.94,vStyle.g);
  diffuse*=1.-.31*metal*exposed/(1.-metal*.69);
  spec+=(1.-spec)*(.034*exposed*(1.-edge));
 }
 // The room stations are outside the two parchment shades. Trace the
 // short reflected path from the brass harp, finial or spindle to the
 // inside of its own lining before sampling the rest of the room.
 vec3 reflected59=vec3(0.);
 if(k==6&&lampArea){
  bool wing=p.x<4.;
  vec3 fromMetal=wing?readingL:deskL;
  float upperRim=fromMetal.y+(wing?.1163:.137);
  float lateral2=dot(fromMetal.xz,fromMetal.xz);
  if(lateral2<.107*.107&&upperRim>-.046&&upperRim<.632){
   float support=(1.-smoothstep(.102*.102,.107*.107,lateral2))*
     smoothstep(-.046,-.03,upperRim)*(1.-smoothstep(.54,.632,upperRim));
   // Intersect both circular hems in the vertical plane through the
   // reflection ray. With the receiver inside the top radius only the
   // two forward roots bound the luminous wall of the frustum.
   float horizontal=max(.0002,length(rayToCourt.xz));
   float along=dot(rayToCourt.xz,fromMetal.xz)/horizontal;
   float offAxis=lateral2-along*along;
   vec2 run=along+sqrt(max(vec2(0.),vec2(.198*.198,.107*.107)-offAxis));
   vec2 rise=vec2(upperRim-.222,upperRim);
   vec2 span=(run*rayToCourt.y-rise*horizontal)*vec2(1.,-1.);
   vec2 spread=max(.03,1.64*r*r)*sqrt(run*run+rise*rise);
   vec2 gate=smoothstep(-spread,spread,span);
   // A small bulb in front of the lining covers part of the return.
   // Conserve its integrated area as the reflected cone grows.
   vec3 bulb=vec3(fromMetal.x,upperRim-.108,fromMetal.z);
   vec3 bulbRay49=rayToCourt*vec3(1.,.66,1.);
   bulb.y*=.66;
   float sphere49=dot(bulbRay49,bulbRay49);
   float path=dot(bulbRay49,bulb)/sphere49;
   float miss2=max(0.,dot(bulb,bulb)-sphere49*path*path);
   float width=max(.004,1.3*r*r*max(0.,path));
   float core=max(0.,.033-width),outer=.033+width;
   float lampHit=support*smoothstep(.006,.026,path)*(.033*.033)/(.033*.033+width*width)
     *(1.-smoothstep(core*core,outer*outer,miss2));
   float linerHit=support*gate.x*gate.y*(1.-lampHit);
   vec3 lining=wing?vec3(1.,.575,.311)*mix(3.,3.75,dusk):vec3(1.,.65,.383)*mix(1.64,1.76,dusk);
   vec3 nearby=lining*linerHit+vec3(1.,.605,.36)*(9.1*lampHit);
   float distant=(brass?.69*gloss+.38:gloss)*(linerHit+lampHit);
   specL+=(wing?.83:.6308)*nearby-reflectLight*distant;
   // Bronze is oiled on the shaft but burnished on the moulding.
   // The spun brass sees a 194 × 163 mm softbox under the reading
   // light, centred on the stem and tilted toward the table edge.
   float h59=(wing?.47:.45)-fromMetal.y;
   float d59=sqrt(lateral2);
   float grey59=1.-smoothstep(.129,.31,vMatter.r);
   float post59=(1.-smoothstep(.014,.023,d59))*lineAt(h59,.061,.356,.008);
   if(wing&&post59>0.){
    vec3 source59=fromMetal-vec3(0.,.1127,0.);
    float slope59=max(.0001,rayToCourt.y);
    float rise59=max(.013,source59.y);
    vec2 spot59=rayToCourt.xz*rise59-source59.xz*slope59;
    vec2 spread59=vec2(.097,.0815)*slope59;
    float blur59=.003+(.067+r*r*.67)*rise59;
    vec2 lower59=(spread59-abs(spot59))/blur59;
    vec2 side59=smoothstep(vec2(-1.),vec2(1.),lower59);
    float disk59=side59.x*side59.y*smoothstep(-.05,.27,rayToCourt.y);
    float height59=smoothstep(.083,.279,h59);
    float hot59=(linerHit*(.328+.702*height59)+lampHit*2.46+disk59*.89);
    // The irradiance contribution belongs to a light inside the shade.
    // Recess occlusion from remote room probes cannot block that light.
    float fall59=.117+.883*height59;
    float mass59=post59*fall59*mix(.37,.685,grey59);
    float mirror59=hot59*mass59;
    vec3 warm59=vec3(1.,.309,.063);
    reflected59+=warm59*mirror59;
   }

  }
 }
 // Remington picture light. A 750 by 40 mm emitter tilted toward
 // the moulding. The small metal fillet sees its entire near face.
 if(k==6&&p.x<.364&&abs(frame.z)<1.24&&p.y<3.307&&p.y>1.26){
  vec3 bank=vec3(.53,3.30452,-4.275)-p;
  float incident=stripIrradiance(bank.zxy,N.zxy,vec2(.32448,.94589),.375);
  float falloff=smoothstep(1.26,1.58,p.y)*(1.-smoothstep(.955,1.186,abs(frame.z)));
  vec3 toward=bank;toward.z-=clamp(bank.z,-.375,.375);
  float polish=specular(N,V,toward,max(.418,r));
  specL+=vec3(1.,.716,.428)*(incident*falloff*mix(1.,.76,dusk))*(1.2400+0.6300*polish);
 }
 if(set55){
  float stem55=smoothstep(.755,.783,p.y);
  float coat55=step(vMatter.r,.275);
  specL*=1.-(.13+.195*coat55)*stem55;
  // Diffuse board return seen by the undersides of the mouldings.
  float horizon55=max(.0,-receivingNormal.y);
  diffuse+=col*vec3(.058,.041,.022)*horizon55*ao*day;
 }else if(chess&&k==0&&abs(vStyle.r-.4)<.0017&&vMatter.r>.38&&p.y<.7513&&p.y>.7487){
  // Narrow unpainted stringing surrounding the eight files.
  diffuse*=vec3(1.11,1.22,1.244);
 }else if(clock55&&k==6){
  if(vStyle.g>.67){
   // Brass bezel and plunger. Prefer the reflected wood to a white sky reflection.
   specL*=vec3(.925,.91,.881);
  }else if(abs(vStyle.r-.321569)<.0017&&vStyle.g>.25){
   // Integrate the 0.5–1.2 mm dial ticks against the enamel as they
   // become finer than the footprint. The original hands stay intact.
   vec2 dial55=vec2((p.y-.8202)*1.022,abs(p.z+6.95)-.0517);
   float outer55=smoothstep(.025,.032,length(dial55));
   float pixel55=max(deskFootprint.z,deskFootprint.y*1.022);
   float tick55=smoothstep(.00062,.00376,pixel55)*outer55;
   diffuse+=light*ao*vec3(.074,.063,.043)*tick55;
  }
 }
 // A close, rolled leather top over the seat's timber rail. The rail
 // screens glancing sky while the turned seam exposes a thin cut edge.
 if(k==4&&vUV.x<-.5&&abs(vStyle.r-.4)<.0017&&abs(p.x-2.65)<.308){
  float leaf55=abs(p.z+6.95);
  if(leaf55>.856&&leaf55<.978&&p.y>.51&&p.y<1.025){
   float crown55=smoothstep(.975,1.015,p.y)*smoothstep(.62,.99,receivingNormal.y);
   float open55=smoothstep(.65,.887,vAccess.x);
   float roll55=crown55*(.39+.61*open55);
   // Preserve the normal tuft valleys and studs lower on both backs.
   float edge55=(1.-smoothstep(.62,.895,vAccess.r))*smoothstep(.929,1.013,p.y);
   diffuse*=1.-.295*roll55+.171*edge55;
   specL*=1.-.616*roll55;
  }else if(leaf55>.475&&leaf55<.983&&p.y>.421&&p.y<.4522){
   // Soft light scattered through the nap of the horizontal cushions.
   diffuse*=1.+.042*smoothstep(.51,.986,receivingNormal.y);
  }
 }
 // Saddle hide on the two game chairs. The swept cord and its covered
 // buttons share one hide, separate from the 506 mm cushion and its rail.
 if(k==4&&vUV.x<-.5&&abs(p.x-2.65)<.336&&abs(abs(p.z+6.95)-.735)<.259&&p.y>.348&&p.y<1.025){
  int skin65=int(vStyle.r*255.+.5);
  float upper65=smoothstep(.13,.76,vAccess.g);
  if(skin65==111){
   // The packed russet swatch carries the original linear Pressure
   // attribute. The unstressed red channel rounds to 94 and 95.
   float dye65=94.+step(-6.95,p.z);
   float pressed65=clamp(1.-vMatter.r*(65025./(dye65*dye65)),0.,.61);
   // A depression sees its opposite slope. Allow that diffuse return
   // under the larger north light, retaining the vertex contact field.
   float fold65=pressed65*(.793+.475*upper65);
   vec3 face65=vec3(.973)+fold65*vec3(1.,1.032,1.045);
   // The back turns through 90 degrees over a 64 mm tail. The rolled
   // top is open to the sky even though its side nearly meets the pad.
   float tail65=1.-smoothstep(.08,.54,abs(receivingNormal.z));
   float open65=(1.-ao)/max(ao,.405);
   vec3 roll65=vec3(1.)+vec3(.610,.774,.847)*min(1.04,open65);
   diffuse*=mix(face65,roll65,tail65);
   specL*=1.+.385*min(1.,open65)*tail65;
  }else if(skin65==108){
   if(p.y>1.){
    // The narrow 6.8 mm crest goes around the compressed top edge.
    diffuse*=vec3(.811,.858,.934);
    specL*=.833;
   }else{
    // Leather-covered tacks and wrist cords reflect a short pale return
    // from the surrounding hide. Their centre stays darker than the skin.
    float seam65=1.-smoothstep(.39,.97,vAccess.r);
    float wrist65=step(.242,abs(p.x-2.65));
    float inset65=.43+.57*max(upper65,wrist65);
    diffuse*=1.+vec3(.193,.324,.398)*seam65*inset65;
    specL+=day*sky*(.091+.333*seam65)*inset65;
   }
  }
  else if(skin65==102){
   float y65=receivingNormal.y;
   float rake65=1.-smoothstep(.055,.536,nv);
   if(p.y>.5&&axis<.5){
    // A squared backing remains underneath the turned panel. Suppress
    // the second narrow contact shadow only at their shared return.
    float forward65=-sign(p.z+6.95)*receivingNormal.z;
    float join65=1.-smoothstep(.005,.028,abs(abs(p.x-2.65)-.253));
    float crest65=smoothstep(.976,1.016,p.y)*smoothstep(.34,.89,y65);
    float reach65=max(join65*.95,crest65*.49)*smoothstep(.545,.642,p.y);
    float close65=1.-smoothstep(.904,.942,abs(p.z+6.95));
    float return65=reach65*close65;
    float full65=smoothstep(.46,.882,forward65);
    float sky65=.48+.52*max(-receivingNormal.z,0.);
    float ring65=(1.-smoothstep(.598,.962,vAccess.r))*(.56+.44*full65);
    float lip65=return65*ring65*(.39+.56*sky65);
    float sheen65=smoothstep(.755,.987,vAccess.r);
    float crestLoss65=crest65*sheen65*.088*upper65;
    diffuse*=1.+lip65-.071*return65*sheen65-crestLoss65;
    specL*=1.+.37*lip65-.34*return65*sheen65;
   }else if(axis>1.5){
    // Shoulder between the crown and the wrist welt. A soft lobe crosses
    // its shoulder, then falls into shade on the underside of the roll.
    float belly65=1.-smoothstep(-.37,.11,y65);
    float shoulder65=smoothstep(.031,.361,y65)*(1.-smoothstep(.75,.964,y65));
    float glow65=shoulder65*(.056+.051*upper65);
    diffuse*=1.-.301*belly65+glow65;
    specL*=1.-.315*belly65-.204*rake65;
   }else{
    // A short return from the continuous boxed seam around the seat.
    float seat65=1.-smoothstep(.415,.655,vAccess.r);
    float pad65=smoothstep(.29,.83,y65);
    diffuse*=1.+seat65*pad65*.163-.113*(1.-pad65);
    specL*=1.-.308*rake65;
   }
  }
  if(skin65==108||skin65==111){
   // The 14 percent topcoat has roughness .29. Trace the visible
   // opening along the reflected ray with its own footprint. The
   // cross-grain response rides on the broader base reflection.
   vec3 top65=normalize(mix(receivingNormal,N,.59));
   vec3 ray65=reflect(-V,top65);
   float window65=paneLight(p,ray65,.29);
   float facing65=max(0.,dot(V,top65));
   float shield65=1.-smoothstep(.044,.441,facing65);
   float clip65=1.-smoothstep(.004,.016,max(length(dx56),length(dy56)));
   vec3 film65=sky*day*window65*(.439+.085*clip65);
   specL=mix(specL,specL*.67+film65,.14);
   // Grazing microfacets mask one another. Temper the duplicate velvet
   // response of the generic upholstery on the sealed leather alone.
   specL*=1.-.329*shield65;
   diffuse*=1.-.052*shield65;
  }
 }
 // Reflected parchment around the local opal light. Project its 42-fold
 // frustum onto the hemisphere about the reflected view direction.
 if(leather57||top57||cup57||drink57){
  vec3 aim57=normalize(readingL);
  float distance57=max(.12,length(readingL));
  float spread57=clamp(r*r*.82,.025,.29);
  vec3 line57=reflect(-V,receivingNormal);
  float forward57=max(dot(line57,aim57),0.);
  vec3 crossing57=(line57-forward57*aim57)*distance57;
  float softness57=distance57*spread57;
  float radius57=.155+.035*aim57.y;
  float onShade57=forward57*forward57*(1.-smoothstep(radius57-softness57,radius57+softness57,length(crossing57)));
  float narrow57=radius57*radius57/(radius57*radius57+softness57*softness57);
  float incidence57=smoothstep(-.14,.39,dot(receivingNormal,aim57));
  float hem57=onShade57*incidence57*narrow57;
  float oil57=leather57?.157:drink57?.38:cup57?.20:.14;
  specL+=vec3(.994,.512,.198)*hem57*(.26+oil57*1.82)*(.32+.68*keyLight.b);
  if(leather57){
   // Floor return along the seat edges. Reflect the diffuse bay
   // through the narrow horizon visible to the curved back.
   float grazing57=pow(1.-nv,2.);
   float turn57=smoothstep(-.245,.78,receivingNormal.x);
   float canopy57=smoothstep(.7,1.16,p.y);
   float rim57=grazing57*(.3+.7*canopy57)*turn57;
   vec3 west57=mix(vec3(.34,.194,.085),vec3(.24,.106,.053),dusk);
   specL+=sky*day*rim57*.085*max(.24,vAccess.g);
   diffuse*=1.+.085*turn57*grazing57;
   diffuse+=west57*col*(1.-ao)*.46;
   if(vMatter.r<=.131){
   // Diffuse reflection from the front panel on the splayed lower
   // back, and cooler illumination on the opposite shoulder.
   float lift57=smoothstep(-.48,.63,-receivingNormal.z);
   float gather57=smoothstep(.102,.65,1.-vAccess.r);
   float crown57=smoothstep(.30,.86,p.y);
   diffuse*=.965+.059*lift57+.042*grazing57+.038*crown57-.022*turn57;
   diffuse+=west57*col*gather57*1.47;
   specL+=vec3(.019,.013,.0075)*grazing57*lift57*ao;
   }
  }
  if(top57){
   float crown57=smoothstep(.549,.934,receivingNormal.y);
   // The brass foot is local, with an 89 mm outer radius and 13 mm rim.
   vec2 back57=p.xz-vec2(3.151,-3.022);
   float tilt57=max(.046,line57.y);
   vec2 hit57=back57*tilt57+line57.xz*.022;
   float footprint57=.007+.022*spread57;
   float bronze57=1.-smoothstep(.080*tilt57-footprint57,.087*tilt57+footprint57,length(hit57));
   specL=mix(specL,vec3(.43,.204,.049),bronze57*crown57*.59);
   // Diffuse return below the reading light's base. The cut edge sees less
   // of the reflector than the upward-facing end grain.
   float vertical57=max(0.,dot(receivingNormal,aim57));
   vec3 return57=vec3(1.24,.72,.31)*col;
   diffuse*=mix(.879,1.004,crown57)*(.856+.205*nv);
   diffuse+=return57*(1.-vAccess.r)*(.758+.803*crown57);
   specL*=.727+.246*nv;
   diffuse+=col*(1.-vertical57)*crown57*.21;
  }
  if(cup57||drink57){
   float skirt57=smoothstep(-.66,.18,receivingNormal.y);
   vec3 glint57=vec3(.95,.555,.32)*hem57*.34;
   specL+=glint57*skirt57*(.46+1.22*edge);
   if(cup57){
    float lip57=smoothstep(.23,.836,receivingNormal.y);
    diffuse*=.919+.324*lip57;
    diffuse+=col*vec3(1.96,.86,.53)*(1.-vAccess.r)*.197;
   }
  }
 }
 // The narrow veneer is 1.012 mm above the top. Project all transverse
 // footprints to its true height, including the visible walnut in the gap.
 // Keep the highlights, clock, playing grid and sides on their own surfaces.
 if(chess&&stringExposure56>.5&&(k==0||k==2)&&p.y>.74994&&p.y<.75105&&V.y>.042
    &&receivingNormal.y>.99&&(abs(vStyle.r-.4)<.0017||abs(vStyle.r-.34117647)<.0017)){
  vec2 run56=V.xz/V.y;
  vec2 q56=p.xz-vec2(2.65,-6.95)+run56*(.751006-p.y);
  vec2 u56=abs(q56);
  float rad56=max(u56.x,u56.y);
  bool string56=k==0&&vMatter.r>.38;
  bool bed56=k==2&&vMatter.r<.16&&max(square55.x,square55.y)>.28015;
  if((string56||bed56)&&abs(rad56-.299)<.026&&min(u56.x,u56.y)<.296){
   bool across56=u56.x>u56.y;
   vec2 row56=across56?vec2(1.,0.):vec2(0.,1.);
   float slope56=dot(row56,run56);
   vec2 pitch56=abs(vec2(dot(row56,dx56.xz)-slope56*dx56.y,dot(row56,dy56.xz)-slope56*dy56.y));
   pitch56*=clamp((cameraPosition.y-.751006)/max(.0005,cameraPosition.y-p.y),.98,1.02);
   float width56=max(pitch56.x,pitch56.y);
   float k56=smoothstep(.00037,.00165,width56);
   float area56=clamp(stringArea56(rad56-.2975,pitch56)-stringArea56(rad56-.3005,pitch56),0.,1.);
   float fraction56=(string56?1.-area56:area56)*k56*1.0;
   if(fraction56>.0001){
    // Retain the surveyed colour of each leg. Pigment in the packed
    // mesh is gamma-two. Use the existing lighting at the supporting point.
    vec3 bright56=across56?(q56.x<0.?vec3(170.,145.,108.):vec3(176.,150.,112.)):
                            (q56.y<0.?vec3(173.,147.,110.):vec3(174.,148.,111.));
    vec3 bedColour56=mix(vec3(58.,40.,28.),vec3(91.,60.,37.),smoothstep(.295,.302,rad56));
    vec3 adjacent56=(string56?bedColour56:bright56)/255.;
    adjacent56*=adjacent56;
    adjacent56*=string56?vec3(.866,.946,.981):vec3(1.11,1.22,1.244);
    vec3 received56=light*ao*bounceGain(p,receivingNormal,string56?2:0);
    diffuse=mix(diffuse,received56*adjacent56,fraction56);
   }
  }
 }
 float brassFactor=mix(1.,.72,smoothstep(.43,.91,metal));
 if(k==16){
  // The paper changes from an open upper hemisphere to one receiving
  // indirect light off the furniture. Keep this separate from the room
  // bounce field which does not include the printed map.
  vec3 centre56=p-vec3(3.75,.99,-5.2);
  vec3 pole56=normalize(centre56);
  vec2 openings56=normalize(normalize(north.xz)+.741*normalize(east.xz));
  float aperture56=smoothstep(-.49,.32,dot(openings56,pole56.xz));
  float sky56=smoothstep(.195,.84,pole56.y);
  float shoulder56=1.-smoothstep(.023,.177,pole56.y);
  float upper56=.199+.524*sky56+.132*shoulder56;
  upper56-=aperture56*mix(.793,.612,dusk)*(1.-.119*sky56);
  float above56=smoothstep(-.072,.018,p.y-.985);
  float lower56=mix(-.961-.475*aperture56,-.655-.037*aperture56,dusk);
  lower56+=.226*smoothstep(.48,.94,-pole56.y);
  // Study-light return from the underside of the 49 mm walnut rail.
  float side56=1.-smoothstep(.029,.159,abs(centre56.y+.016));
  lower56+=.208*dusk*side56;
  float gain56=exp2(mix(lower56,upper56,above56));
  vec3 ground56=mix(vec3(1.048,.98,.755),vec3(1.038,.983,.827),dusk);
  vec3 tint56=mix(ground56,mix(vec3(1.046,.991,.835),vec3(.979,1.025,1.123),sky56),above56);
  // The hemisphere facing both windows receives cooler daylight. At
  // glancing angles keep more of the skylight and less warm wood return.
  float window56=aperture56*(1.-dusk)*(.99-.53*sky56);
  tint56+=mix(vec3(-.036,.044,.247),vec3(-.108,.013,.214),above56)*window56;
  diffuse*=gain56*tint56;
  specL*=mix(.47,.956,above56);
  // Preserve the measured diffuse contact at the meridian. Only the
  // glossy component needs the additional occlusion of the reflected ray.
  float span56=clamp(max(deskFootprint.y,max(deskFootprint.x,deskFootprint.z)),.00009,.028);
  float arch56=meridian56(centre56,rayToCourt,.22,span56);
  specL=mix(specL,specL*vec3(.699,.61,.463),arch56);
 }
 if(globe&&(k==2||k==6)){
  vec3 mount56=p-vec3(3.75,.99,-5.2);
  float radius56=length(mount56.xz);
  vec2 openings56=normalize(normalize(north.xz)+.741*normalize(east.xz));
  float nearGlass56=smoothstep(-.192,.226,dot(mount56.xz,openings56));
  float upward56=smoothstep(.20,.889,receivingNormal.y);
  if(k==2&&radius56>.366&&p.y>.9698){
   // The rail sees the local sky on the north and east sides. The
   // opposite face sees mostly a reflection of the warm study desk.
   float exposed56=.46*vAccess.g+.54*vAccess.b;
   float crown56=upward56*smoothstep(.993,1.,p.y);
   float skirt56=(1.-smoothstep(.970,.976,p.y))*smoothstep(.177,.854,-receivingNormal.y);
   diffuse*=1.-.383*skirt56*(1.-.6*nearGlass56);
   vec3 rail56=mix(vec3(.419,.228,.066),sky*1.20,nearGlass56);
   diffuse+=col*ao*crown56*rail56*day*(.26+.424*exposed56);
   specL*=1.+(.066+.22*nearGlass56)*crown56-.331*skirt56;
  }else if(k==6&&p.y>.649){
   // Subdued return on the meridian itself. Both scribed wires and the
   // 72 measured divisions use the original brass mesh and real probe.
   float wire56=smoothstep(.364,.368,radius56);
   float inside56=1.-smoothstep(.371,.398,radius56);
   float face56=.23+.77*upward56;
   vec3 paper56=vec3(.101,.057,.017)*(.44+.56*upward56);
   vec3 near56=paper56*(.20+.65*wire56+.22*inside56);
   vec3 far56=sky*(.082+wire56*(.312+.257*inside56))*face56;
   specL+=mix(near56,far56,nearGlass56)*mix(1.,.182,dusk);
   specL*=mix(vec3(1.003,.975,.92),vec3(.982,1.013,1.048),nearGlass56);
  }else if(k==2&&radius56<.098&&p.y>.244){
   // Turned spindle and beads below the collar. No extra broad source.
   float bead56=smoothstep(-.31,.675,receivingNormal.y);
   float seat56=1.-smoothstep(.002,.03,abs(p.y-.605));
   diffuse*=1.+.047*bead56-.16*seat56;
   specL*=mix(.923,1.069,bead56);
  }else if(k==2&&p.y<.965){
   float return56=smoothstep(.051,.264,dot(mount56.xz,receivingNormal.xz));
   float contact56=max(1.-smoothstep(.021,.082,p.y),smoothstep(.878,.978,p.y));
   diffuse*=1.-.142*contact56-.012*dusk;
   specL*=.903+.184*return56;
  }else if(k==6&&p.y<.641){
   float shoe56=1.-smoothstep(.031,.083,p.y);
   specL*=mix(vec3(.955,.914,.824),vec3(.932,.91,.87),shoe56);
  }
 }
 // The west casework uses a running 35 mm shelf lip and a reeded post.
 // Retain broad irradiance on the crests. Along each hollow, the adjacent
 // beads block the open sky and most of the room reflection. Filter by
 // the physical width of the hollow, before it goes below a few pixels.
 if(k==2&&abs(vStyle.r-.4)<.0019&&p.x>.362&&p.x<.39518&&
    p.z<-.414&&p.z> -8.092&&(p.z> -3.04||p.z< -5.475)){
  float broad59=1.,shine59=1.;
  float bay59=abs(mod(-p.z-1.065+.6375,1.275)-.6375);
  if(abs(axis-1.)<.2&&p.x>.38894&&bay59>.560&&p.y>.233&&p.y<5.682&&
     (p.y<.585||(p.y>.661&&p.y<3.293)||p.y>3.459)){
   // 4.5 mm cove below the rubbed crown, 15–18 mm across the flutes.
   float pitch59=max(deskFootprint.z,.66*deskFootprint.x);
   float fade59=1.-smoothstep(.00193,.00571,pitch59);
   float seat59=smoothstep(.38919,.39007,p.x)*(1.-smoothstep(.39052,.39356,p.x));
   seat59*=smoothstep(.26,.74,receivingNormal.x);
   float lip59=smoothstep(.39345,.39495,p.x)*smoothstep(-.15,.34,-receivingNormal.z);
   broad59+=fade59*(.042*lip59-.203*seat59);
   shine59+=fade59*(.078*lip59-.286*seat59);
  }else if(abs(axis-2.)<.2&&p.x<.37811&&bay59<.56112&&p.y>.982&&p.y<5.778){
   // Shelf centres are 390 mm apart. The lower top shelf is set
   // 10 mm higher to meet the gallery. Profiles repeat upstairs.
   float height59=p.y-(p.y>3.3?3.42:p.y>2.9?2.96:1.);
   float y59=height59-.39*floor(height59/.39+.5);
   if(abs(y59)<.01761){
    float pitch59=max(deskFootprint.y,.57*deskFootprint.x);
    float fade59=(1.-smoothstep(.00191,.00584,pitch59))*smoothstep(.362,.370,p.x);
    float cove59=lineAt(y59,-.0064,.0067,.0033);
    float bead59=lineAt(y59,-.0156,-.0084,.0026);
    float roll59=lineAt(y59,.0097,.0154,.0023);
    float top59=smoothstep(.79,.998,receivingNormal.y);
    broad59+=fade59*(.093*bead59+.046*roll59-.093*cove59-.096*top59);
    shine59+=fade59*(.143*bead59+.108*roll59-.287*cove59-.16*top59);
   }
  }
  diffuse*=broad59;
  specL*=shine59;
 }
 // The visible roundover is 4.5 mm high. On each flank the
 // adjacent reed hides the grazing part of the sky. Resolve the
 // sheen along the crest and the reflected lamp under each bead.
 if(k==2&&vUV.x< -12.){
  bool upright68=axis<1.5;
  float span68=max(length(sx60*vec2(24.,640.)),length(sy60*vec2(24.,640.)));
  float near68=1.-smoothstep(1.18,4.25,span68);
  vec3 ray68=reflect(-V,normalize(mix(receivingNormal,N,.38)));
  if(upright68){
   float mask68=near68*smoothstep(.3891,.3905,p.x);
   float seat68=1.-smoothstep(.39064,.39255,p.x);
   float arch68=smoothstep(.3918,.3948,p.x);
   float north68=smoothstep(-.18,.39,-receivingNormal.z);
   float pocket68=smoothstep(.019,.485,receivingNormal.z);
   float clear68=smoothstep(.39,.91,-ray68.z)*north68;
   float dark68=seat68*(1.-.887*clear68);
   float flank68=pocket68*(1.-.53*arch68);
   float broad68=.116*arch68+.064*north68-.263*dark68-.195*flank68;
   float varnish68=.245*clear68+.123*arch68-.351*dark68-.332*flank68;
   diffuse*=1.+mask68*broad68;
   specL*=1.+mask68*varnish68;
  }else{
   float bead68=p.y-1.-.39*floor((p.y-.805)/.39);
   float mask68=near68*smoothstep(.359,.371,p.x);
   float under68=lineAt(bead68,-.0157,-.0097,.0021);
   float return68=lineAt(bead68,-.0094,-.0063,.0019);
   float lip68=lineAt(bead68,.0095,.0122,.00176);
   float top68=smoothstep(.721,.975,receivingNormal.y);
   // The rounded underside opens onto the warm room. The top
   // reflects the lower, darker face of the next board.
   float edge68=smoothstep(.143,.722,-ray68.y);
   diffuse*=1.+mask68*(.276*under68-.111*return68+.10*lip68-.117*top68);
   specL*=1.+mask68*((.161+.229*edge68)*under68-.201*return68+.201*lip68-.175*top68);
  }
 }
 // The seven book transforms follow removal and settling. The face of
 // the lacquer sees the reflected path. Its pigment sees a different
 // set of paths to the windows, two lamps and the room.
 vec3 field64=vec3(1.);
 if(k==11){
  if(abs(p.y-.77)<.00032&&receivingNormal.y>.97){
   vec3 axis64=normalize(mix(receivingNormal,N,.69));
   vec3 ray64=reflect(-V,axis64);
   float reflected64;
   vec4 live64=deskBookVisibility(p,ray64,r*r,reflected64);
   float seat64=1.-live64.x;
   float open64=live64.x;
   float range64=dot(deskL.xz,deskL.xz);
   float sky64=(1.-live64.y)*mix(.32,.11,dusk);
   float lamp64=(1.-live64.z)*.34/(1.+2.2*range64)
               +(1.-live64.w)*.39/(1.+2.6*dot(readingL.xz,readingL.xz));
   vec3 fill64=1.-sky64*vec3(.89,.98,1.11)-lamp64*mix(1.,1.42,dusk)*vec3(1.13,.95,.73);
   float span64=min(.013,min(length(dx56),length(dy56)));
   float resolved64=1.-smoothstep(.0035,.012,span64);
   // A soft shadow already contains the light obscured by the book.
   // Keep the seam dark, release part of the extra ambient occlusion
   // where the penumbra opens, and retain the spectral tint of paper.
   float support64=smoothstep(.069,.258,seat64)*(1.-.81*smoothstep(.50,.776,seat64));
   open64+=seat64*support64*(.61+.094*dusk)*resolved64;
   // Opaque cards mask the distant environment inside the gloss cone.
   // At shallow angles let the broader, prefiltered room take over.
   float blocked64=(1.-reflected64)*smoothstep(.129,.485,ray64.y)*(.21+.79*resolved64);
   specL*=1.-blocked64*vec3(.159,.284,.374);
   // The original stationary chart is linear visibility at 3.25 mm per
   // sample. The short return off paper, polished walnut and metal does
   // not continue through the room enough to take the full second loss.
   vec2 cover64=p.xz-vec2(4.081,-3.761);
   vec2 paper64=abs(mat2(.996304,-.085894,.085894,.996304)*cover64)-vec2(.161,.11152);
   float folio64=length(max(paper64,vec2(0.)))+min(0.,max(paper64.x,paper64.y));
   vec2 body64=p.xz-vec2(3.36,-4.03);
   vec2 heel64=abs(mat2(.990268,-.139173,.139173,.990268)*body64)-vec2(.34163,.1148);
   float plinth64=length(max(heel64,vec2(0.)))+min(0.,max(heel64.x,heel64.y));
   float foot64=sqrt(range64)-.119;
   float white64=1.-smoothstep(.003,.019,folio64);
   float wood64=smoothstep(-.0008,.0032,plinth64)*(1.-smoothstep(.006,.018+.006*dusk,plinth64));
   float gilt64=smoothstep(.001,.005,foot64)*(1.-smoothstep(.006,.017+.009*dusk,foot64));
   float release64=max(.977*white64,max(wood64*(.48+.10*dusk),gilt64*(.704+.16*dusk)));
   float gain64=min(2.8,pow(max(.35,shade),-1.78*release64));
   // The outer shelter of the folio and the taller bottle support are
   // wider than the creases at the feet. Preserve the day and dusk ratios.
   float curl64=smoothstep(.009,.032,folio64)*(1.-smoothstep(.045,.104,folio64));
   float wide64=smoothstep(.010,.034,plinth64)*(1.-smoothstep(.051,.105,plinth64));
   float ambient64=1.-max(.082*curl64,.119*wide64*(1.-.56*dusk));
   float rest64=mix(1.,gain64*ambient64,resolved64);
   diffuse*=rest64;
   specL*=mix(1.,rest64,.817);
   // Intersect the outgoing lobe with the 340 mm writing light. Work
   // in slope space to keep the horizon finite. A filtered disc replaces
   // the broad point approximation only within reach of this opening.
   float lift64=max(.0,ray64.y);
   float path64=deskL.y;
   float miss64=length(path64*ray64.xz-deskL.xz*lift64);
   float beam64=sqrt(range64);
   float cone64=.018+(.044+.745*r*r)*path64+.051*beam64+span64;
   vec2 ends64=.17*lift64+vec2(-miss64,miss64);
   vec2 lobe64=ends64*inversesqrt(ends64*ends64+cone64*cone64);
   float disc64=.5*(lobe64.x+lobe64.y)*smoothstep(.05,.39,lift64);
   float through64=reflected64*mix(.3,1.,live64.z);
   float reach64=(1.-smoothstep(.34,.91,beam64))*(.37+.63*resolved64);
   vec3 point64=candle*(.77*keyLight.g*specular(N,V,deskL,r)*.31/(.13+dot(deskL,deskL)));
   vec3 flax64=vec3(1.,.746,.511)*disc64*through64*.452;
   // The partially covered opening occludes the distant room.
   // Keep the front reflection separate from the warm transmitted flux.
   float coverLoss64=(1.-smoothstep(.12,.38,beam64))*(1.-smoothstep(.61,.86,nv));
   specL=max(vec3(0.),specL-reach64*.78*point64);
   specL*=1.-reach64*(.259*disc64+.184*coverLoss64);
   specL+=reach64*flax64;
   field64=max(vec3(.105,.085,.071),fill64*mix(vec3(1.),vec3(1.02,.999,.962),seat64)*open64);
  }else field64=deskShadow(p,dusk);
 }
 // The curved exterior, upper facings and rolls are separate skins.
 // Select the baked finish ID before considering an angular response.
 vec3 contact66=vec3(.019,.012,.006);
 if(leather57){
  int hide66=int(vStyle.w*255.+.5);
  bool bend66=hide66==39||hide66==220;
  bool rim66=hide66==202||hide66==244;
  bool roll66=hide66==142||hide66==68;
  if(bend66||rim66||roll66){
   vec3 plane66=normalize(mix(receivingNormal,N,.33));
   vec3 path66=reflect(-V,plane66);
   float cosine66=clamp(dot(plane66,V),0.,1.);
   if(bend66){
    // A close linen cone intercepts the broad probe. The clear surface
    // keeps a narrow glint. The broader return traverses dyed hide.
    vec3 neck66=readingL-vec3(0.,.028,0.);
    float run66=max(.09,length(neck66));
    float along66=max(0.,dot(path66,neck66)/run66);
    float occult66=smoothstep(.05,.68,dot(plane66,neck66)/run66)
      *smoothstep(.14,.94,along66)*(1.-smoothstep(.55,1.06,run66));
    vec3 tint66=min(vec3(1.),col/max(.008,col.r));
    specL*=mix(vec3(1.),tint66,.65*occult66);
    contact66=mix(contact66,tint66*.0215,.95*occult66);
   }
   if(bend66||rim66){
    // The crown sees a cool sky dome at grazing angles. Transfer some
    // energy from the stained substrate into the clear top coat.
    float sky66=day*smoothstep(.55,.94,plane66.y)*(1.-smoothstep(.11,.62,cosine66));
    float open66=.34+.66*max(vAccess.g,vAccess.b);
    diffuse*=1.-.395*sky66*open66;
    specL+=sky*vec3(.56,.664,1.)*(.0275*sky66*open66/(.094+spec.r));
   }
   if(roll66){
    // Lower aperture of the reading shade at 1.0043 m. Project its
    // 198 mm radius on the actual reflected ray without a horizon divide.
    vec3 mouth66=readingL-vec3(0.,.1057,0.);
    float rise66=max(0.,path66.y);
    float radial66=length(mouth66.xz*rise66-path66.xz*mouth66.y);
    float width66=.009+(.092+.45*r*r)*max(.065,abs(mouth66.y));
    float circle66=1.-smoothstep(.198*rise66-width66,.198*rise66+width66,radial66);
    float face66=smoothstep(.02,.20,rise66)*smoothstep(.00,.119,mouth66.y);
    float pearl66=circle66*face66*keyLight.b*smoothstep(.055,.42,cosine66);
    specL+=vec3(1.,.739,.461)*(.146*pearl66/(.068+spec.r));
    // The hearth opening and the lit underside of the adjacent table
    // travel across the outer curve as the sightline turns downward.
    float over66=max(0.,dot(path66,normalize(fire)));
    float flame66=smoothstep(.862,.996,over66)*keyLight.a*firePower*hearthMask;
    float floor66=(1.-smoothstep(-.56,-.025,path66.y))
      *smoothstep(.01,.32,cosine66)*(1.-smoothstep(.45,.92,cosine66));
    specL+=(vec3(.114,.088,.061)*floor66+vec3(.198,.083,.033)*flame66)*(.3+.7*keyLight.b);
   }
  }
 }
 // The facing tobacco and cognac chairs have identical 420 mm
 // arm centres. Their panels share neither the sofa nor chess trim.
 if((k==4||k==6)&&abs(p.z+6.15)<.586&&p.y>.107&&p.y<1.025
    &&min(abs(p.x-4.8),abs(p.x-7.86))<.510){
  int batch66=int(vStyle.w*255.+.5),finish66=int(vStyle.r*255.+.5);
  if(k==6&&axis>1.9&&axis<2.1){
   bool nail66=finish66==77&&(batch66==29||batch66==144);
   bool stud66=finish66==102&&(batch66==1||batch66==116);
   if(nail66||stud66){
    // Dark collars cover the shanks. Preserve the small moving metal glint.
    specL*=nail66?.475:.397;
    diffuse*=.684;
   }
  }
  if(k==4&&vUV.x<-.5){
   bool seat66=finish66==108&&(batch66==85||batch66==200);
   if(arm60&&finish66==102){
    // Light returned through the unoccluded upper hemisphere of the
    // roll. The receiver and its reflection must clear the turned edge.
    vec3 arch66=normalize(mix(receivingNormal,N,.26));
    vec3 ray66=reflect(-V,arch66);
    float high66=smoothstep(.082,.58,V.y)*smoothstep(-.45,.39,ray66.y);
    float crest66=smoothstep(.04,.75,arch66.y)*(.34+.66*max(vAccess.g,vAccess.b));
    float body66=high66*day*crest66*smoothstep(.035,.36,dot(V,arch66));
    vec3 shell66=mix(min(vec3(1.),col/max(.01,col.r)),sky,.221);
    specL+=shell66*(.065*body66/(.091+spec.r));
   }
   if(seat66){
    // Interreflection between adjacent rolls of the pressed leather.
    // Keep contact at each button and the printed edge of the facing.
    float pull66=smoothstep(.075,.433,vAccess.r)*(1.-smoothstep(.47,.849,vAccess.r));
    diffuse+=col*vec3(.117,.121,.129)*(day*pull66);
   }
   if(finish66==108&&(batch66==57||batch66==172)){
    float turn66=.78+.22*max(0.,receivingNormal.y);
    diffuse*=1.-turn66*mix(.024,.241,dusk);
    specL*=1.-turn66*mix(.047,.277,dusk);
   }
  }
 }
 // Between the gallery's two mouldings the narrow contact on the
 // veneer spans several long triangles. Integrate the two profiles
 // separately before admitting light reflected from the tilted north bank.
 if(k==2&&p.y>2.884&&p.y<3.201&&abs(p.z+3.008)<.031
    &&abs(p.x-3.60)<2.29&&axis<.1&&abs(vStyle.r-.4)<.00195){
  int stock67=int(vStyle.w*255.+.5);
  float face67=(1.-dusk)*smoothstep(.11,.91,-receivingNormal.z);
  if(stock67==29&&p.y>2.938&&p.y<3.120){
   // Clearances to the 28.6 mm cornice and 15.6 mm lower bead.
   vec2 gap67=max(vec2(0.),vec2(3.116-p.y,p.y-2.943));
   vec2 depth67=vec2(.0286,.0156);
   vec2 view67=gap67*inversesqrt(gap67*gap67+depth67*depth67);
   float access67=.55+.225*(view67.x+view67.y);
   float release67=mix(ao,access67,.951);
   float cover67=face67*smoothstep(2.938,2.945,p.y)*(1.-smoothstep(3.114,3.120,p.y));
   // A broad local return from the chandelier above the unbroken flat.
   float offset67=p.x-4.;
   float lamps67=1.82/(1.82+offset67*offset67);
   float broad67=(.657+.433*lamps67)*release67/max(.098,ao);
   float reach67=smoothstep(-.002,.021,gap67.x)*(.69+.282*lamps67);
   float gapLight67=max(.0,reach67-vAccess.g);
   vec3 open67=col*vec3(.865,.789,.735)*gapLight67;
   diffuse=mix(diffuse,diffuse*broad67+open67,cover67);
   vec3 path67=reflect(-V,normalize(mix(receivingNormal,N,.32)));
   vec3 light67=normalize(vec3(4.6,4.9,-8.35)-p);
   float sheen67=smoothstep(.949-1.84*r*r,.986,dot(path67,light67));
   specL*=mix(1.,broad67,cover67);
   specL+=sky*(.86*sheen67*release67*cover67);
  }else if(stock67==203){
   // The taller return shields the hollow immediately under its lip.
   diffuse*=1.-.115*face67;
   specL*=1.-.229*face67;
  }else if(stock67==91){
   diffuse+=col*(.147*face67);
  }
 }
 // The west plaster between the last case and north stile sees the
 // illuminated side of the area light only below its tilted plane.
 if(k==0&&p.x<.001&&p.x>-.001&&p.z< -8.072&&p.y>4.20&&
    abs(vStyle.r-.65098)<.00195&&receivingNormal.x>.97){
  float side67=dot(p.yz-vec2(4.9,-8.35),vec2(-.57875,.81551));
  float head67=1.-smoothstep(-.291,.418,side67);
  float recess67=smoothstep(8.072,8.147,-p.z)*smoothstep(4.20,4.57,p.y);
  vec3 high67=mix(vec3(1.),vec3(.227,.292,.373),head67*recess67*(1.-dusk));
  diffuse*=high67;
  specL*=high67;
 }
 // The cotton mat of the maritime photograph is 3 mm behind the
 // print. Its exposed border sees daylight under the gallery soffit.
 if(k==0&&abs(vStyle.r-.941176)<.00195&&int(vStyle.w*255.+.5)==27
    &&abs(p.x-2.825)<.521&&abs(p.y-2.51)<.401&&abs(p.z+.163)<.002){
  float run67=3.008+p.z;
  float gap67=max(0.,2.89-p.y);
  float arc67=gap67*inversesqrt(run67*run67+gap67*gap67);
  vec2 side67=vec2(.52,.40)-abs(p.xy-vec2(2.825,2.51));
  float frame67=.816+.184*smoothstep(.0,.026,min(side67.x,side67.y));
  vec3 paper67=vec3(.151,.134,.134)+sky*arc67*vec3(.714,.835,1.026);
  diffuse+=col*paper67*(frame67*smoothstep(.21,.86,-receivingNormal.z)*(1.-dusk));
 }
 // Separate the upward oak receiver from the other timber inside
 // its 200 mm lighting cells. The measured sky aperture remains the
 // authority on exposed boards near the north windows.
 if(k==1&&p.z< -5.707&&p.z> -8.4&&p.x>.0&&p.x<9.
    &&abs(p.y-.009)<.000409&&receivingNormal.y>.85){
  float north67=(1.-dusk)*smoothstep(5.707,6.376,-p.z)*smoothstep(.851,.995,receivingNormal.y);
  float open67=smoothstep(.803,1.124,vAccess.a);
  float excess67=max(0.,gain67.r-1.01);
  float shoulder67=excess67*excess67/((excess67+.074)*max(.01,gain67.r));
  diffuse*=1.-north67*open67*shoulder67;
  // Warm return from the lower face of the 120 mm sill, whose inside
  // edge sits 21 mm above the oak. Keep the deepest joint dark.
  float edge67=p.z+8.34;
  float gap67=max(0.,edge67);
  float sill67=1.-gap67*inversesqrt(.002116+gap67*gap67);
  float seal67=smoothstep(-.037,.002,edge67);
  diffuse+=col*vec3(.235,.229,.221)*(sill67*seal67*north67*shade);
  // On a grazing path the broad room probe can see sky through
  // the game table. Project the oil lobe onto its 900 mm square
  // underside in homogeneous coordinates, including the roughness.
  vec3 path67=reflect(-V,normalize(mix(receivingNormal,N,.24)));
  float up67=max(0.,path67.y);
  float run67=.75-p.y;
  vec2 table67=abs((p.xz-vec2(2.65,-6.95))*up67+path67.xz*run67);
  float cone67=.034+1.82*r*r*run67;
  float blocked67=1.-smoothstep(.45*up67-cone67,.45*up67+cone67,max(table67.x,table67.y));
  float rim67=smoothstep(2.84,3.433,p.x);
  float window67=smoothstep(.26,.852,-path67.z)*smoothstep(.368,.812,vAccess.g);
  float rake67=(1.-smoothstep(.393,.763,up67))*north67;
  float shadow67=rake67*max(.516*window67,rim67*max(.625*open67,.724*blocked67));
  vec3 sky67=reflectLight*gloss+sky*day*windowSpec*.464;
  specL-=min(specL,sky67*shadow67);
  // Where the clear coat returns the local table, less light exits
  // through the stained wood. Diffuse contact is already in the field.
  diffuse*=1.-rake67*rim67*(.07*blocked67+.095*open67);
 }
 vec3 rgb=diffuse*(1.-metal*.69)+specL*spec*ao*(1.08-.66*r)*brassFactor;
 // Continue the reflection over the 14 mm roll. The coating on
 // the end grain sees the tall reflected window wash. The long grain
 // alongside the chair sees the warmer seat, then its shadow.
 if(board55&&p.y>.709&&max(p.x-2.65,p.z+6.95)>.433){
  vec3 n69=receivingNormal;
  vec3 ray69=reflect(-V,n69);
  vec3 wash69=normalize(vec3(3.5,3.48,-7.81)-p);
  float sky69=smoothstep(.578,.968,dot(ray69,wash69));
  float y69=n69.y;
  float bank69=smoothstep(.737,.944,y69)*(.38+.62*sky69);
  float wrap69=1.-smoothstep(.13,.51,y69);
  float waist69=smoothstep(.605,.743,y69)*(1.-smoothstep(.777,.892,y69));
  float fall69=1.-smoothstep(.54,.718,y69);
  // Transfer part of the existing broad specular lobe back to the
  // crown. Taper it through the warmer return from the floor.
  vec3 end69=vec3(-.003,.005,.0105)*bank69-vec3(.009,.009,.011)*waist69;
  end69+=fall69*(vec3(.011,.008,.005)+vec3(.012,.004,.001)*wrap69);
  float crown69=smoothstep(.70,.906,y69);
  float under69=1.-smoothstep(.13,.482,y69);
  vec3 flank69=mix(vec3(.015,.007,.003),vec3(.028,.014,.007),crown69);
  flank69-=under69*(vec3(.019,.009,.004)+rgb*vec3(.327,.450,.493));
  // At the corner the same quarter-round joins the two cuts.
  vec2 cuts69=smoothstep(vec2(.433),vec2(.438),p.xz-vec2(2.65,-6.95));
  float roll69=max(cuts69.x,cuts69.y)*smoothstep(.709,.737,p.y);
  float clear69=smoothstep(.095,.545,V.y)*(1.-dusk);
  vec3 shift69=mix(flank69*cuts69.y,end69,cuts69.x);
  rgb+=roll69*clear69*max(-.53*rgb,shift69);
 }
 // The clock occupies only part of the hemisphere visible in the
 // rubbed squares. Project the reflected ray into its front plane,
 // with a penumbra set by the distance and the actual finish.
 if(grid55&&p.x<2.60&&receivingNormal.y>.95){
  float gap69=p.x-2.3127;
  float path69=gap69/max(.06,-rayToCourt.x);
  vec2 hit69=vec2(p.z+6.95,p.y)+rayToCourt.zy*path69;
  vec2 edge69=vec2(.1115-abs(hit69.x),.8664-hit69.y);
  float spread69=.028+gap69*r;
  vec2 clip69=smoothstep(vec2(-spread69),vec2(spread69),edge69);
  float case69=clip69.x*clip69.y*smoothstep(.07,.55,-rayToCourt.x);
  float base69=(1.-smoothstep(.04,.236,gap69))*(1.-smoothstep(.116,.25,square55.y));
  float cover69=1.-smoothstep(.209,.286,gap69);
  rgb*=1.-(.121*case69+.117*base69)*smoothstep(.12,.62,V.y)*cover69*(1.-dusk);
 }else if(set55){
  // Light bounced off the veneer reaches under each carved foot.
  // Keep the receiver on the piece, including its own occlusion.
  float fold69=1.-smoothstep(.511,.793,vAccess.r);
  float skirt69=1.-smoothstep(-.172,.243,receivingNormal.y);
  float neck69=1.-smoothstep(.021,.386,abs(receivingNormal.y));
  if(vMatter.r>.275)rgb*=1.+(.41*fold69-.093*neck69-.042)*(1.-dusk);
  else rgb+=vec3(.0083,.0064,.0042)*(.99*skirt69+fold69)*(1.-dusk);
 }
 // The rolled wrist, covered tacks and padded front each receive
 // a different fraction of reflected light from the north panes.
 if(k==4&&vUV.x<-.5&&abs(p.x-2.65)<.336&&abs(abs(p.z+6.95)-.735)<.259&&p.y>.348&&p.y<1.025){
  int hide69=int(vStyle.r*255.+.5);
  float rake69=1.-smoothstep(.029,.59,dot(V,receivingNormal));
  float open69=smoothstep(.51,.89,vAccess.r);
  float gain69=0.;
  float film69=smoothstep(.24,.61,-V.z);
  if(hide69==111){
   float sky69=smoothstep(.19,.74,receivingNormal.y);
   float north69=smoothstep(.02,.52,-receivingNormal.z);
   float room69=smoothstep(.0,.58,receivingNormal.z);
   gain69=north69*(.029*sky69-.123*film69)-.097*room69*rake69;
  }else if(hide69==108&&abs(p.x-2.65)<.245&&p.y<1.){
   // Resolve the 18 mm tacks only while their profile spans several pixels.
   float pitch69=min(dot(dx56,dx56),dot(dy56,dy56));
   float cap69=1.-smoothstep(.00000676,.00003364,pitch69);
   gain69=(.023-.182*rake69-.064*open69-.082*max(.0,-receivingNormal.y))*cap69;
  }else if(hide69==102&&axis>1.5){
   float shoulder69=smoothstep(.71,.95,receivingNormal.y);
   gain69=.067*(1.-open69)-.103*rake69+(.009-.022*shoulder69)*open69;
   gain69-=.079*film69+.026*max(.0,-receivingNormal.y);
  }
  rgb*=1.+gain69*(1.-dusk);
 }
 // Each hood opens downward and sits close to the much darker walnut.
 // Intersect the cone from the varnish with its actual diffuser. Integrate
 // along the reed to preserve the soft ends at a glancing angle.
 if(k==2&&p.x<.107&&p.y>1.397&&p.y<2.152&&-p.z<1.794&&receivingNormal.x>.93){
  bool upper53=p.y>1.789;
  vec3 delta53=upper53?displayStrip:helmet;
  float band53=abs(delta53.z);
  if(delta53.y>-.011&&delta53.y<.332&&band53<.43){
   vec3 return53=reflect(-V,normalize(mix(receivingNormal,N,.48)));
   float facing53=max(.14,return53.x);
   float slope53=delta53.x/facing53;
   vec2 centre53=delta53.yz-slope53*return53.yz;
   // Horizontal source length 176 or 182 mm. A local roughness
   // floor keeps response continuous where the veneer changes grain.
   float half53=upper53?.088:.091;
   float cone53=max(.03,slope53*0.35*clamp(.78+.4*r,.85,1.23));
   float y53=centre53.x/cone53;
   float z53=abs(centre53.y);
   vec2 end53=vec2(z53+half53,z53-half53)/cone53;
   vec2 area53=end53*inversesqrt(vec2(1.)+end53*end53);
   float hit53=(area53.x-area53.y)*.59*exp(-y53*y53);
   float spill53=mix(0.9,1.,smoothstep(-.011,.103,delta53.y));
   float hood53=1.-smoothstep(.184,.293,delta53.y);
   float trim53=smoothstep(.13,.57,return53.x)*(1.-smoothstep(.315,.43,band53));
   float attenuation53=mix(.55,1.,smoothstep(.0,.3,ao));
   float light53=(upper53?0.143:0.241)*spill53*hood53*trim53*attenuation53*hit53;
   rgb+=vec3(.90,.708,.542)*light53;
  }
 }
 // Add the finite return from the open fire to the facets actually facing it.
 // The 430 x 320 mm spill panel faces partly south. Keep its soft tail
 // up the jamb instead of extinguishing it at the top of the aperture.
 if(ashlar50&&p.y<1.132&&abs(p.z+4.275)<.542){
  float side50=p.z+4.275;
  vec3 source50=vec3(.495,.463,-4.270)-p;
  float near50=clamp(abs(side50)-.4,0.,.14);
  float turn50=sign(-side50)*receivingNormal.z;
  float wrap50=smoothstep(.078,.630,turn50);
  float support50=(1.-smoothstep(.042,.082,near50))*(1.-smoothstep(.448,.490,p.x));
  float face50=mix(smoothstep(.25,.76,turn50),wrap50,smoothstep(.399,.429,p.x));
  float angle50=smoothstep(-.27,.625,-dot(source50,vec3(.84276,.07887,.53248))/
          sqrt(.16*.16+dot(source50,source50)));
  float spread50=.368+1.48*angle50;
  float height50=p.y-.54;
  float lobe50=1./(1.+17.8*height50*height50);
  float arc50=(.247+.753*smoothstep(.274,.564,p.y));
  float plume50=lobe50*arc50;
  float coal50=.168*(1.-smoothstep(.055,.226,p.y));
  float rise50=spread50*(.392*plume50+.047*smoothstep(.445,.734,p.y));
  float heel50=smoothstep(.28,.86,receivingNormal.y)*(1.-smoothstep(.084,.122,p.y));
  float spill50=support50*((rise50+coal50)*face50+.205*heel50);
  float high50=smoothstep(1.101,1.119,p.y)*max(0.,-receivingNormal.y);
  spill50+=.041*high50;
  float fire50=mix(1.,firePower,.61)*mix(.88,1.,keyLight.a);
  rgb+=vec3(1.,.224,.033)*spill50*fire50*mix(.84,1.,dusk);
  rgb.gb*=1.-vec2(.054,.191)*support50*face50*dusk;
 }
 // Projecting ovolo above the rail and the recessed neck above each pier.
 // The depth of each ledge controls the penumbra on the face below.
 if(ashlar50){
  float point50=abs(p.z+4.275),front50=smoothstep(.18,.96,receivingNormal.x);
  if(p.y>1.129){
   float wing50=smoothstep(.53,.547,point50);
   if(p.y<1.2745){
    float rise50=smoothstep(1.205,1.254,p.y);
    vec3 cap50=mix(vec3(1.078,1.101,1.105),mix(vec3(.635),vec3(.61,.485,.439),dusk),rise50);
    vec3 lintel50=vec3(.959,.971,.991)-.049*rise50;
    rgb*=mix(vec3(1.),mix(lintel50,cap50,wing50),front50);
   }else if(p.y<1.403){
    float span50=1.403-p.y;
    float occlusion50=1.-smoothstep(.011,.047,span50);
    float side50=1.-smoothstep(1.064,1.107,point50);
    vec3 open50=mix(vec3(1.158,1.183,1.213),vec3(1.070,1.105,1.115),dusk);
    vec3 dark50=mix(vec3(.722,.719,.704),vec3(.713,.557,.519),dusk);
    vec3 band50=mix(open50,dark50,occlusion50);
    // Narrow soffit is lit by light returning from the floor.
    float lip50=smoothstep(1.291,1.300,p.y);
    band50=mix(vec3(.847)+.314*(1.-smoothstep(1.283,1.294,p.y)),band50,lip50);
    rgb*=mix(vec3(1.),band50,front50*side50);
   }else if(p.y>1.438){
    float roll50=1.-smoothstep(.001,.029,p.y-1.438);
    rgb*=mix(vec3(1.),vec3(.96,.989,1.014)+.142*roll50,front50);
   }
  }else if(point50<.546&&point50>.39){
   // Occlusion of sky and room bounce at the inner shoulder.
   float shut50=smoothstep(.447,.481,point50)*front50;
   float room50=smoothstep(-.47,-.37,-p.z-4.275);
   rgb*=1.-shut50*mix(.076,mix(.012,.163,room50),dusk);
  }
 }
 // The projecting jamb extends 108 mm past the cheek. It blocks a
 // share of the upper sky. The north end turns toward the window
 // beyond the chess table and receives a cooler secondary return.
 if(ashlar50){
  float flank59=p.z+4.275,dist59=abs(flank59);
  float normal59=smoothstep(.64,.967,receivingNormal.x);
  float open59=1.-dusk;
  if(dist59>.54&&p.y<1.153){
   float roll59=smoothstep(.54,.595,dist59)*(1.-smoothstep(.962,1.073,dist59));
   float face59=smoothstep(.246,.402,p.y)*(1.-smoothstep(.901,1.111,p.y));
   float low59=1.-smoothstep(.182,.347,p.y);
   float mask59=normal59*roll59;
   float shelter59=mix(.058,.042,dusk);
   if(flank59<0.)shelter59*=mix(.11,1.,dusk);
   rgb*=1.+mask59*(low59*.045-face59*shelter59);
   if(flank59<0.){
    float sky59=smoothstep(.49,.94,-receivingNormal.z)*smoothstep(.985,1.047,dist59);
    rgb+=col*sky*open59*.146*sky59*ao*dotL(receivingNormal,north);
   }
  }else if(p.y<1.132&&dist59<.548){
   // Scattered firelight on the rounded inside return. The recess
   // turns into the shade of the projecting moulding at the flat.
   float turn59=-sign(flank59)*receivingNormal.z;
   float arc59=lineAt(dist59,.397,.456,.021);
   float aperture59=smoothstep(.103,.192,p.y)*(1.-smoothstep(1.028,1.132,p.y));
   float root59=lineAt(dist59,.467,.515,.025)*normal59;
   float ember59=smoothstep(.135,.729,turn59)*arc59;
   if(flank59<0.)ember59*=1.-smoothstep(.389,.429,dist59);
   float height59=p.y-.496;
   float glow59=.14+.86/(1.+6.5*height59*height59);
   float warmth59=ember59*aperture59*mix(.35,1.,dusk)*mix(.63,1.,firePower)*glow59;
   rgb*=1.-root59*aperture59*(flank59<0.?.080:.032);
   rgb+=vec3(.069,.024,.008)*warmth59*mix(.63,1.,keyLight.a);
  }
  // The projection above the dressed lintel shades its upper flat.
  if(dist59<.54&&p.y>=1.129&&p.y<1.2745){
   float head59=smoothstep(1.129,1.17,p.y);
   rgb*=1.-normal59*head59*mix(.035,.044,dusk);
  }
 }
 // The small polished collars on the companion stand remain brighter
 // than the oxidised forged irons lying in the deep pier shadow.
 if(k==6&&p.z< -4.94&&p.z> -5.34&&p.x>.42&&p.x<.712&&p.y<.76){
  int temper50=int(vStyle.r*255.+.5);
  if(temper50==94||temper50==115||temper50==97)
   rgb*=mix(.885,temper50==94?.48:temper50==115?.72:.85,dusk);
 }

 if(k==5&&p.y>.28){
  float throw=lineAt(p.x,4.49,6.14,.18)*lineAt(-p.z,6.32,7.8,.21);
  rgb*=mix(vec3(1.),vec3(.70,.764,.86),throw);
 }
 if(k==5&&p.y<.08){
  float desk=lineAt(p.x,2.524,5.435,.36)*lineAt(-p.z,2.1,5.2,.37);
  rgb*=mix(vec3(1.13,1.073,1.05),vec3(.742,.664,.603),desk*dusk);
 }
 if(k==21)rgb*=mix(vec3(1.071,1.087,1.18),vec3(1.51,1.76,2.25),dusk);
 if(k==6){
  float lampMetal=1.-smoothstep(.47,.728,length(deskL));
  float stand=locality*lineAt(-p.z,.36,1.97,.12)*lineAt(p.y,1.44,2.1,.12);
  float channel=(1.-smoothstep(.379,.494,p.x))*lineAt(-p.z,.34,1.96,.115)*lineAt(p.y,1.545,2.231,.072);
  rgb*=mix(.781,1.31,lampMetal)*(1.-.684*stand)*mix(1.,.26,channel);
  float shade=(1.-smoothstep(.207,.302,length(p.xz-vec2(3.151,-3.022))))*lineAt(p.y,.76,1.3,.15);
  rgb*=1.+.422*shade;
 }
 // The fluted stem and turned foot see a second warm source below
 // eye level. Intersect the broad reflected cone with the real table
 // top, in slope space so there is no division at the horizon.
 if((k==6||k==3)&&lampArea){
  bool study49=p.x>4.;
  vec3 point49=p-(study49?vec3(4.73,.832,-4.12):vec3(3.151,.6393,-3.022));
  float rho49=length(point49.xz),z49=point49.y;
  if(k==6&&vStyle.g>.56&&rho49<.121){
   float table49=max(0.,z49+(study49?.062:0.));
   float down49=max(0.,-rayToCourt.y);
   vec2 source49=point49.xz+(study49?vec2(0.):vec2(.073,.043));
   vec2 reach49=source49*down49+rayToCourt.xz*table49;
   float extent49=(study49?.34:.239)*down49;
   float cone49=.006+.215*table49;
   float return49=(1.-smoothstep(extent49-cone49,extent49+cone49,length(reach49)))*smoothstep(.0,.26,down49);
   float spindle49=lineAt(z49,.061,.364,.018)*(1.-smoothstep(.017,.024,rho49));
   float foot49=lineAt(z49,.003,.065,.009)*(1.-smoothstep(.086,.094,rho49));
   float body49=spindle49*(study49?mix(.25,.855,dusk):1.)+(study49?0.:foot49*(.27+.64*max(0.,receivingNormal.y)));
   float bounce49=(.040+.042*return49+.024*max(0.,receivingNormal.y))*(.30+.70*ao);
   rgb+=body49*bounce49*vec3(1.,.351,.121);
   // Soft return through the lining on the two harp wires. Leave
   // the line of shadow across the metal crown and all foot rings.
   float harp49=lineAt(z49,.412,.586,.009)*(1.-smoothstep(.044,.061,rho49));
   float angle49=dot(receivingNormal,normalize(study49?deskL:readingL));
   float round49=smoothstep(-.188,.871,angle49);
   rgb*=1.-.103*harp49*(1.-round49);
   rgb+=vec3(.846,.404,.118)*harp49*round49*(.54+.46*abs(dot(receivingNormal,V)));
   float acorn49=smoothstep(.588,.598,z49);
   rgb*=1.-acorn49*(1.-dusk)*.114;
   if(study49&&z49<.061&&rho49<.096)rgb*=mix(.81,.908,dusk);
   // Bronzed stem and flutes, then the thin rolled foot. Keep the
   // sweep of the flare separate from illumination of the vertical lip.
   float aged59=1.-smoothstep(.129,.31,vMatter.r);
   if(spindle49>.001){
    float lower59=smoothstep(.113,.284,z49);
    float collar59=1.-smoothstep(.012,.017,rho49);
    float exposed59=spindle49*collar59;
    if(study49){
     float socket59=1.-smoothstep(.103,.133,z49);
     rgb*=1.-spindle49*socket59*(.379+.146*(1.-aged59));
     reflected59+=vec3(.016,.008,.004)*smoothstep(.113,.151,z49)*exposed59;
    }else{
     float neck59=smoothstep(.201,.302,z49)*spindle49;
     reflected59+=vec3(.31,.101,.032)*neck59;
    }
    vec3 tone59=study49?vec3(1.103,.994,.566):vec3(.863,.834,.434);
    rgb*=mix(vec3(1.),tone59,spindle49*(1.-.65*lower59));
    reflected59+=vec3(.27,.093,.016)*exposed59*lower59*
                 (study49?.21:.22)*(.35+.65*(1.-aged59));
   }
   if(z49<.072){
    float height59=max(0.,receivingNormal.y);
    float rim59=1.-aged59;
    float plinth59=lineAt(z49,-.0004,.065,.0062)*(1.-smoothstep(.088,.093,rho49));
    float front59=smoothstep(-.23,.49,dot(receivingNormal,normalize(study49?deskL:readingL)));
    float crown59=smoothstep(.002,.042,z49);
    float bleed59=smoothstep(.004,.009,z49)*(1.-smoothstep(.0085,.013,z49));
    float lip59=lineAt(rho49,.086,.092,.0016)*bleed59;
    float edge59=length(deskFootprint.xz);
    float resolution59=1.-smoothstep(.006,.014,edge59);
    float inner59=1.-smoothstep(.017,.024,rho49);
    float rate59=height59*height59;
    float white59=rate59*(.2+.8*crown59)*front59;
    float crownLight59=.061*white59*aged59;
    float baseLight59=lip59*(.096+.135*rim59)*(.65+.35*resolution59);
    vec3 bronze59=vec3(1.,.299,.031);
    float cut59=aged59*(.159+.31*inner59);
    if(!study49){
     rgb*=1.-plinth59*cut59;
     reflected59+=bronze59*(baseLight59+crownLight59)*plinth59;
    }else{
     rgb*=mix(vec3(1.),vec3(.97,.896,.548),plinth59*(.72+.28*rim59));
    }
   }
   rgb+=reflected59;
   // The brass finial reflects the lamp below, and much darker
   // timber above. The three bronze rods and the heavier harp have
   // different projected widths and oxide content.
   if(z49>.408&&z49<.622&&rho49<.107){
    float crown62=reflect(-V,receivingNormal).y;
    float undershot62=smoothstep(.22,.91,-crown62);
    float ceiling62=smoothstep(-.117,.534,crown62);
    float wireSpan62=min(length(dx56),length(dy56));
    float veiled62=smoothstep(.00115,.0048,wireSpan62);
    if(z49>.58604&&rho49<.0112&&aged59<.32){
     float occluded62=(study49?.24:mix(.521,.799,dusk))*ceiling62;
     rgb*=1.-occluded62;
     float lamp62=study49?.024:1.081;
     rgb+=vec3(1.,.383,.080)*lamp62*undershot62*(1.-.44*veiled62);
    }else if(z49<.5901){
     float bronze62=aged59*smoothstep(.577,.581,z49);
     float rod62=1.-bronze62;
     vec3 flax62=vec3(1.,.463,.152);
     if(!study49){
      float canopy62=smoothstep(.018,.17,receivingNormal.y);
      float dark62=(.371+.371*bronze62)*ceiling62*dusk;
      float white62=undershot62*(.182+.523*dusk*rod62);
      float back62=bronze62*(.166+.161*ceiling62);
      back62+=rod62*(.126+.203*ceiling62)*canopy62;
      float ground62=mix(back62,.102*rod62,dusk);
      rgb*=1.-dark62;
      rgb+=flax62*(white62+ground62)*(.85+.15*veiled62);
     }else{
      rgb+=flax62*(.046+.071*ceiling62)*veiled62*bronze62;
     }
    }
   }
   // The bell under each fluted shaft is oil-darkened brass, with
   // distinctly brighter beads. Redistribute the broad fill into the
   // reflected solid angle of the actual emitter over that particular foot.
   if(z49>.001&&z49<.066&&rho49>.008&&rho49<.091){
    float bell62=smoothstep(.006,.016,z49)*(1.-smoothstep(.037,.051,z49));
    bell62*=smoothstep(.14,.76,receivingNormal.y);
    float pressure62=0.;
    if(aged59>.0001){
     float coat62=lathe62(point49,rho49,dx56,dy56,false);
     if(coat62<.99)pressure62=(coat62-.504)*smoothstep(.001,.016,z49);
    }
    vec3 surface62=normalize(mix(receivingNormal,N,.42));
    vec3 gloss62=reflect(-V,surface62);
    vec3 light62=normalize(study49?deskL:readingL);
    float sight62=clamp(dot(gloss62,light62),-1.,1.);
    float rim62=smoothstep(-.21,.54,dot(surface62,light62));
    vec3 film62=rgb;
    if(study49){
     // The writing light has the broad 340 mm downward source. The
     // old diffuse return remains under the rim and on the curled edge.
     float spill62=mix(.503,.292,dusk);
     film62*=1.-vec3(spill62,spill62+.043,spill62+.12)*aged59*bell62;
     float kick62=.067*smoothstep(.327,.911,sight62)*(1.-.38*smoothstep(.857,.99,sight62));
     film62+=vec3(1.,.271,.042)*kick62*bell62*aged59*rim62;
    }else{
     // Reading lamp. The lower 194 by 163 mm card is aimed 45 mm
     // off axis. Work in slope space to keep the horizon continuous.
     vec3 card62=vec3(.12472,.99219,0.);
     vec3 delta62=vec3(0.,.358,0.)-point49;
     float run62=dot(delta62,card62);
     float up62=max(.004,dot(gloss62,card62));
     vec3 spot62=gloss62*run62-up62*delta62;
     vec2 uv62=vec2(dot(spot62.xy,vec2(card62.y,-card62.x)),spot62.z);
     float blur62=.0015+.315*run62;
     vec2 plane62=smoothstep(vec2(-blur62),vec2(blur62),vec2(.097,.0815)*up62-abs(uv62));
     float soft62=plane62.x*plane62.y*smoothstep(.04,.36,gloss62.y);
     float width62=.112-.055*pressure62;
     float cone62=width62/(width62+1.-sight62);
     float peak62=.796*cone62*cone62+.082*soft62;
     film62*=1.-vec3(.455,.512,.618)*aged59*bell62;
     film62+=vec3(1.,.279,.043)*peak62*(.18+.82*aged59)*bell62*rim62;
    }
    float patina62=clamp(pressure62*(3.18+1.32*max(0.,sight62)),-.46,.52);
    film62*=1.+patina62*aged59;
    float glancing62=smoothstep(.12,.44,abs(V.y));
    float resolved62=1.-smoothstep(.0038,.0088,min(length(dx56),length(dy56)));
    rgb=mix(rgb,film62,resolved62*(.26+.74*glancing62));
   }

  }else if(k==3&&study49&&z49<-.001&&z49>-.0622&&rho49<.120){
   // Green serpentine with long calcite inclusions. Reflect the two
   // lower brass slips and the inset shoulder on the clear coat.
   vec2 sweep49=point49.xz*vec2(8.2,12.7)+z49*vec2(4.1,27.);
   float bed49=marble(sweep49)-.50;
   float trace49=marble(sweep49*vec2(1.8,2.8)+bed49*1.42);
   float detail49=1.-smoothstep(.0016,.012,max(deskFootprint.y,length(deskFootprint.xz)));
   float hair49=(1.-smoothstep(.009,.060,abs(trace49-.435)))*detail49;
   float travel49=min(min(abs(z49+.056),abs(z49+.046)),abs(z49+.028));
   float bright49=1.-smoothstep(.0008,.0054+min(.006,.38*deskFootprint.y),travel49);
   vec3 stoneBase62=rgb;
   vec3 stone49=rgb*(1.+.97*bed49+.31*(trace49-.5));
   vec3 slip49=vec3(.027,.013,.002)*bright49*(.68+.32*max(0.,rayToCourt.y));
   rgb=stone49+vec3(.067,.055,.030)*hair49+slip49+vec3(.008,.002,.0001)*dusk;
   // Local coordinates of the 96-sided stepped green serpentine base.
   // Mineral codes are square roots of the linear ramp, after the fleck.
   if(rho49>.088){
    float quartz62=lathe62(point49,rho49,dx56,dy56,true);
    if(quartz62<.99){
     float value62=9.*quartz62*quartz62;
     vec3 cut62=mix(vec3(.37,.32,.33)+vec3(1.23,.635,.62)*value62,
                   vec3(.299,.288,.30)+vec3(.972,.573,.571)*value62,dusk);
     float grade62=1.-.38*smoothstep(.0046,.011,min(length(dx56),length(dy56)));
     vec3 foundation62=mix(stoneBase62,rgb,.22);
     vec3 colour62=foundation62*cut62;
     // The clear coat has a weak first surface. The lower bevel
     // reflects the desk, and the lower brass inlay shades the bevel.
     float shoulder62=smoothstep(.33,.86,receivingNormal.y);
     float glaze62=smoothstep(.62,.99,dot(rayToCourt,normalize(deskL)));
     colour62+=vec3(.0096,.005,.002)*shoulder62*glaze62;
     colour62+=slip49*.42;
     colour62*=.53+.47*smoothstep(-.061,-.054,z49);
     rgb=mix(rgb,colour62,grade62);
    }
   }
  }
 }
 if(k==32)rgb*=vec3(.92,1.071,1.31);
 // Broad return from the opal reed on the pebbled down-slope.
 // Integrate the centre and the two ends separately. Keep the recesses,
 // compressions, original stamp and silver marker in their own materials.
 if(k==32||k==33){
  vec3 shell60=normalize(p-orb60);
  vec3 lampBall60=lifted?vec3(.35,.482,.184):displayStrip;
  vec3 a60=normalize(lampBall60+vec3(0.,0.,.075));
  vec3 b60=normalize(lampBall60-vec3(0.,0.,.075));
  vec3 c60=normalize(lampBall60);
  vec3 plane60=normalize(mix(shell60,N,.45));
  vec3 cosine60=max(vec3(0.),vec3(dot(plane60,a60),dot(plane60,b60),dot(plane60,c60)));
  float beam60=dot(cosine60,vec3(.25,.25,.5));
  float source60=lifted?.24:vHot;
  float peak60=smoothstep(.144,.84,beam60)*source60;
  float wing60=pow(max(0.,dot(N,normalize(c60+V))),6.);
  float shade60=smoothstep(-.94,-.408,shell60.y);
  bool tread60=k==33||vMatter.r<.024;
  float press60=tread60?.291:1.-.903*signedInk;
  float scatter60=peak60*(.892+.324*wing60);
  float emboss60=clamp(.98+2.94*(.57-r),.71,1.25);
  rgb+=vec3(.182,.095,.062)*scatter60*press60*emboss60;
  if(!lifted){
   // First bounce off the terracotta shell. The raised brass seat
   // masks the lower hemisphere where it approaches the plinth.
   float belt60=smoothstep(-.63,-.13,shell60.y)*(1.-smoothstep(.15,.31,shell60.y));
   float rim60=(1.-smoothstep(.03,.54,vHot))*belt60;
   float near60=smoothstep(.39,.69,vHot)*(1.-smoothstep(.69,.969,vHot));
   float side60=smoothstep(.19,.61,shell60.y);
   rgb*=1.-.66*(1.-shade60)*(.74+.26*ao);
   rgb*=1.-.084*near60*(1.-side60)*belt60;
   rgb+=col*vec3(.065,.042,.017)*(rim60+.805*near60*side60)*press60;
  }
 }
 if(k==36)rgb*=.664;
 #ifdef GUARD45
  // A wrapped cross-section must not copy the bright crown all the way
  // to the silhouette. Reduce the broadened edge return most on thin wire.
  float curve45=sat(abs(edgeProfile45.x)/max(.01,edgeProfile45.y));
  float shoulder45=curve45*curve45*edgeProfile45.z/(1.+.37*edgeProfile45.y);
  if(k==36)rgb*=vec3(.855,.862,.879)*(1.-.256*shoulder45);
  else rgb*=vec3(.936,.863,.786)*(1.-.122*shoulder45);
 #endif
 if(k==34)rgb*=1.176;
 if(k==37)rgb*=.836;
 // Preserve the vinyl decals on the helmet and the dark voids behind
 // the cage. Fill is strongly occluded between the pads of the liner.
 if(!lifted){
  if(k==35&&abs(vStyle.r-.262745)<.002){
   rgb*=vec3(1.117,1.159,1.187);
  }else if(k==37){
   int finish60=int(vStyle.r*255.+.5);
   if(cavity45>.5&&finish60==173&&vMatter.r>.16)
    rgb*=vec3(.778,.735,.694);
   else if(cavity45>.5&&finish60==189)rgb*=.832;
   else if(cavity45>.5&&finish60==201)rgb*=.908;
   else if(finish60==46&&vStyle.g>.74)
    rgb+=vec3(.025,.017,.010)*ao*(.55+.45*vHot);
   else if(finish60==56&&vMatter.r>.3)
    rgb*=vec3(1.094,1.115,1.139);
  }
 }
 // The luminous part of the flame is an upright patch, so the reflected
 // footprint is a stretched, shifting highlight. Integrate over the patch
 // rather than adding a viewer-facing glow to the whole floor.
 if(N.y>.78&&p.y<.062&&p.x>.395&&p.x<3.5&&abs(p.z+4.275)<1.43){
  vec3 ray=reflect(-V,N);
  float t=clamp((p.x-.395)/max(.033,-ray.x),.01,5.);
  vec2 image=vec2(p.y,p.z+4.275)+t*ray.yz;
  float curl=(pulse-1.)*.23;
  // A bright core and the fainter shoulders of the ember bed.
  // The apparent width of each is convolved with the floor finish.
  vec2 span=vec2(.172+curl,.308);
  vec2 separation=abs(image-vec2(.416+curl,curl));
  vec2 spread=vec2(.087,.085)+vec2(.66,.39)*t*r;
  vec2 o=max(separation-span,0.)/spread;
  vec2 core=separation/(vec2(0.181,0.21)+vec2(.48,.23)*t*r);
  vec2 fall=vec2(dot(o,o),dot(core,core));
  float lobe=dot(vec2(0.59,0.62),exp(-fall))*smoothstep(.05,.49,-ray.x);
  if((k==1||(k==3&&abs(vStyle.r-.470588)<.0021))&&p.y>.0081&&p.y<.00962){
   bool slate53=k==3;
   float slope53=clamp(dot(receivingNormal,V),.0,1.);
   float edge53=smoothstep(.063,.362,abs(image.y-.43*curl));
   float arc53=1.-smoothstep(.78,1.26,image.x);
   float spread53=slate53?mix(.747,.541,smoothstep(.425,.577,slope53)):mix(1.22,.89,smoothstep(.508,.655,slope53));
   float bright53=spread53*(1.-(slate53?.287:.235)*edge53*arc53);
   float surface53=clamp(col.g/max(.005,vMatter.g)-.835,-.46,.49);
   float flow53=1.+(slate53?.55:.592)*surface53;
   vec3 tint53=slate53?vec3(.439,.134,.037):vec3(.436,.133,.036);
   // The grate sits above the slate. Integrate its long lower edge
   // separately from the reflected image of the flame. This line of
   // radiation reaches the stone immediately in front of the threshold
   // even where the back of the log occludes the tall flame.
   float reach66=max(.0,p.x-.438);
   float lateral66=abs(p.z+4.275);
   float visibility66=ao*smoothstep(.814,.984,receivingNormal.y);
   float sun66=1.-dusk;
   if(slate53){
    float rr66=reach66*reach66+.0076;
    vec2 field66=vec2(lateral66+.414,lateral66-.414);
    vec2 ends66=field66*inversesqrt(vec2(rr66)+field66*field66);
    float mouth66=.5*(ends66.x-ends66.y);
    float bed66=(.0076/rr66)*mouth66*smoothstep(.412,.454,p.x);
    float outer66=(1.-smoothstep(.493,.766,lateral66));
    float softness66=1.-smoothstep(.024,.165,reach66);
    vec3 footing66=vec3(.073,.026,.008)*bed66*mix(1.,firePower,.61);
    vec3 sill66=vec3(.037,.031,.025)*sun66*outer66*(.13+.87*softness66);
    float nearPier66=smoothstep(.286,.433,lateral66)*(1.-smoothstep(.535,.735,lateral66));
    // Diffuse return beneath the pale, rounded mouth of the surround.
    vec3 scatter66=vec3(.015,.007,.0035)*nearPier66*(.145+1.58*softness66)*mix(1.,firePower,.29);
    rgb+=1.*visibility66*(footing66+sill66+scatter66);
   }
   // Slate is honed. A wider lobe puts less of the image into the
   // bright core. On oiled planks the tall, faint shoulder of the
   // source survives beyond the sharply reflected ember bed.
   vec2 delta66=image-vec2(.444+curl,curl);
   float view66=smoothstep(.019,.38,-ray.x);
   if(slate53){
    vec2 rim66=delta66/(vec2(.254,.419)+t*r*vec2(.38,.24));
    float tail66=view66*exp(-dot(rim66,rim66));
    float lift66=mix(.259,.165,sun66);
    float widen66=1.-smoothstep(.303,.556,abs(delta66.y));
    vec3 ash66=mix(vec3(.351,.116,.042),vec3(.291,.104,.065),sun66);
    vec3 direct66=tint53*lobe*(1.-lift66*widen66);
    float wing66=smoothstep(.29,.475,abs(delta66.y));
    direct66+=ash66*tail66*mix(.181,.295,wing66);
    vec3 spall66=vec3(.016,.008,.004)*smoothstep(.237,.39,reach66);
    rgb+=spall66*visibility66*tail66;
    rgb+=mix(tint53*lobe,direct66,1.)*bright53*flow53*ao*firePower/(.457+dot(fire,fire));
   }else{
    vec2 oil66=(delta66-vec2(.322,0.))/(vec2(.266,.245)+t*r*vec2(.63,.332));
    float plume66=exp(-dot(oil66,oil66))*view66;
    float high66=smoothstep(.409,.855,image.x);
    float hot66=mix(.043,.226,high66)*mix(1.,.58,sun66);
    float feather66=plume66*hot66;
    vec3 upper66=vec3(.413,.126,.026)*feather66;
    rgb+=(tint53*lobe+1.*upper66)*bright53*flow53*ao*firePower/(.457+dot(fire,fire));
   }
   if(k==1&&abs(p.y-.009)<.000409&&p.x<2.55){
    // The ash bed and opening also illuminate the dyed wood itself.
    // Diffuse light stays with the boards as the reflected image travels.
    float height53=.463-p.y;
    vec2 source53=vec2(.495,-4.270)-p.xz;
    float reach53=dot(source53,source53)+height53*height53;
    float warm53=height53*inversesqrt(.064+reach53)/(.695+reach53);
    // Soft footprint of the 430 mm opening return. The exposed top
    // is within 0.4 mm of the plank crown. Grounding and the fire's
    // direct visibility independently reject intervening contacts.
    float length53=max(.0,-source53.x);
    float exit53=smoothstep(.757,1.17,p.x)*(1.-smoothstep(1.78,2.55,p.x));
    float mark53=clamp(vKeys.a,.0,1.)*shade*ao;
    float normal53=smoothstep(.866,.998,receivingNormal.y);
    float gate53=1.-smoothstep(.215+.112*length53,.425+.269*length53,abs(source53.y));
    float fade53=(.69+reach53)/(.55+1.22*reach53);
    float pass53=exit53*mark53*normal53*gate53*warm53*fade53;
    rgb+=col*vec3(.427,.195,.067)*pass53*firePower;
   }
  }else if(k==5||k==15){
   // Preserve the broad response of the high-roughness woven pile.
   rgb+=vec3(.439,.14,.034)*lobe*ao*firePower/(.457+dot(fire,fire));
  }
 }
 if(k==4)rgb+=contact66*pow(max(0.,dot(N,normalize(V+normalize(readingL)))),9.)*ao/(.29+dot(readingL,readingL));
 // The raised pile of the oatmeal lounge kilim receives its light
 // from the same room field as the knots. The fibre tips still have
 // their own angular sheen, but cannot light a dark corner unaided.
 if(k==4||k==9||k==5){
  vec3 fibre59=vec3(k==4?.153:.372);
  if(k==5&&axis>3.5&&vUV.y<.5&&p.y<.026){
   vec3 lum59=vec3(.24,.68,.08);
   float irradiance59=dot(diffuse,lum59)/max(.0005,ao*dot(col,lum59));
   float power59=min(1.,5.*irradiance59);
   fibre59*=power59;
  }
  rgb+=col*pow(1.-nv,3.)*fibre59*ao;
 }
 // The two linen cones share a 222 mm section, a 107 mm crown and a
 // 198 mm skirt. Use the actual 42 pleats and the fitted orientation.
 // Only the shades, brass-bound hems and opal glass carry these tags.
 if(k==8||k==5){
  bool study49=p.x>4.;
  vec3 local49=p-(study49?vec3(4.73,.832,-4.12):vec3(3.151,.6393,-3.022));
  float radial49=length(local49.xz);
  float h49=local49.y;
  float toHem49=min(abs(h49-.365),abs(h49-.587));
  bool linen49=h49>.359&&h49<.593&&radial49<.202;
  if(k==8&&linen49){
   if(vHot>.24){
    // A pear-shaped opal lamp, 66 by 100 mm. Scattering inside the
    // glass softens the limb. No cloth folds or cut-off from the shade.
    float body49=1.-.125*pow(max(0.,1.-abs(dot(receivingNormal,V))),2.);
    rgb=rgb*.068+vec3(1.,.522,.189)*(5.52*body49);
   }else{
    float u49=clamp((h49-.365)/.222,0.,1.);
    vec2 spoke49=local49.xz/max(.001,radial49);
    float face49=dot(receivingNormal.xz,spoke49);
    float inside49=1.-smoothstep(-.30,.30,face49);
    float span49=max(deskFootprint.y,length(deskFootprint.xz));
    float detail49=1.-smoothstep(.0013,.0105,span49);
    float thread49=1.-smoothstep(.00032,.00143,span49);
    float nap49=sin(h49*4110.)*sin(atan(spoke49.x,spoke49.y)*556.)*thread49;
    vec3 silk49;
    if(study49){
     // A downward 340 mm area emitter at 1.282 m cuts through the
     // inside of the cone. Its rim overhangs the silk by about 14 mm.
     // Broaden its one-sided transition only by the local pixel span.
     float below49=deskL.y;
     float width49=clamp(.00144+.82*deskFootprint.y,.00185,.013);
     float profile49=.198-.091*u49-.008*sin(3.14159265*u49);
     float overlap49=max(.0109,mix(.01436,.01193,dusk)-.18*(radial49-profile49)*detail49);
     float beam49=max(0.,below49)/overlap49;
     float disk49=inversesqrt(1.+beam49*beam49);
     float light49=disk49*disk49*disk49*smoothstep(-width49,width49,below49);
     vec3 base49=mix(vec3(1.28,.787,.455),vec3(.776,.372,.137),dusk);
     base49*=1.-.115*smoothstep(.47,.596,h49);
     silk49=base49*(1.+.10*inside49)+vec3(1.,.585,.226)*mix(7.7,10.67,dusk)*light49;
     silk49*=1.+.238*(abs(face49)-.824)*detail49;
    }else{
     // A 48 mm source spreads through the reading light. Integrate
     // the folded surface against its distance and incidence. The
     // warm inner return scatters more evenly through the lining.
     float dd49=max(.001,dot(readingL,readingL));
     float incident49=abs(dot(readingL,receivingNormal))*inversesqrt(dd49);
     float source49=.0227/(dd49+.048*.048);
     source49*=mix(.936,.62+.38*incident49,detail49);
     float direct49=mix(.996+.751*source49,.636+1.811*source49,dusk);
     direct49+=dusk*.109*smoothstep(.50,.584,h49);
     float inner49=mix(.141,.203,dusk)+.111*max(0.,1.-source49);
     silk49=mix(vec3(1.,.52,.214),vec3(1.,.457,.145),dusk)*direct49*(1.+inside49*inner49);
     // Diffuse daylight on the pleats opposite the north glazing.
     silk49+=vec3(.066,.155,.118)*max(0.,-spoke49.y)*(1.-dusk);
    }
    // Separate transmission through the fold from light incident on
    // the woven face. Read the true 42 lobes with their measured normals.
    if(axis<1.5){
     vec2 tangent49=vec2(-spoke49.y,spoke49.x);
     float slope49=dot(tangent49,receivingNormal.xz);
     float projected49=dot(deskFootprint.xz,abs(tangent49));
     float cycles49=6.684508*projected49/max(.093,radial49);
     float visible49=1.-smoothstep(.181,.489,cycles49);
     float peak49=.198-.091*u49-.008*sin(3.14159265*u49);
     float fold49=clamp((radial49-peak49)*263.,-1.,1.);
     float pressure49=.165-slope49*slope49;
     // North light grazes the silk. Opposite faces and recessed gutters
     // respond differently to the bulb and the warm secondary floor light.
     vec2 bank49=normalize(vec2(.216,-1.));
     float lean49=dot(tangent49,bank49)*slope49;
     float faceLight49=mix(.164,.041,dusk)*lean49;
     faceLight49+=.047*pressure49-.012*fold49;
     float daylight49=dot(spoke49,bank49);
     float model49=study49?-.071*fold49-.058*pressure49-.052*lean49:
       mix(faceLight49,.131*pressure49+.061*lean49+.016*fold49,inside49);
     float weft49=study49?1.-.043*smoothstep(.486,.561,h49):
       1.+inside49*.061*dusk+.051*daylight49*(1.-dusk);
     silk49*=weft49*(1.+visible49*model49);
    }
    // Two overlapping 2.4 mm rolled edges and their stitched binding.
    float turned49=1.-smoothstep(.0013,.0078,toHem49);
    if(axis>1.5){
     // Resolve the rolled tube with its own normal. A turn into the
     // opening is translucent, the outer welt is backed with tape.
     float slope49=dot(receivingNormal,normalize(study49?deskL:readingL));
     float wrap49=smoothstep(-.71,.52,slope49);
     wrap49=mix(.44,wrap49,.40+.60*detail49);
     float overlap49=study49?.47:mix(.44,.208,dusk);
     silk49*=mix(overlap49,.937,wrap49);
    }else silk49*=1.-.17*turned49+.027*nap49;
    // One-sided disk light. The lower western skirt also faces
    // the fire aperture. The upper cloth sees the shaded desk side.
    float azimuth62=smoothstep(.696,.978,dot(spoke49,normalize(fire.xz)));
    float east62=dusk*azimuth62*(1.-smoothstep(.378,.445,h49));
    if(study49){
     float inside62=smoothstep(.447,.459,h49)*(1.-smoothstep(.462,.519,h49));
     silk49*=1.-.154*dusk*inside62+.213*east62;
    }
    // The hem is a doubled roll of dyed silk with a woven core.
    // Add the warm lining behind it as the three radii merge
    // into one sample. The real pleat normals above remain intact.
    if(axis>1.5){
     float bottom62=1.-smoothstep(.38,.56,h49);
     float woven62=smoothstep(.00155,.0065,min(length(dx56),length(dy56)));
     float sheath62=study49?.052+.15*woven62+.091*bottom62:
           mix(.24*woven62,-.071+.106*bottom62,dusk);
     silk49*=1.+sheath62;
    }
    rgb=rgb*.167+silk49;
   }
  }else if(k==5&&linen49&&toHem49<.003&&abs(vStyle.r-.54118)<.002){
   // Keep the dark binding visible through the adjoining translucent yarn.
   float incidence49=dot(receivingNormal,normalize(study49?deskL:readingL));
   float stitch49=smoothstep(-.173,.197,incidence49);
   float fine49=1.-smoothstep(.00091,.0048,max(deskFootprint.y,length(deskFootprint.xz)));
   vec3 scatter49=study49?vec3(.437,.163,.074):vec3(1.90,.609,.153);
   rgb*=1.-.358*fine49*(1.-stitch49);
   rgb+=scatter49*mix(.071,stitch49,.34+.66*fine49);
   // As the sewn centre approaches the sampling limit, the two
   // illuminated turns on either side contribute to its apparent width.
   float skirt62=1.-smoothstep(.392,.549,h49);
   float small62=smoothstep(.00095,.00548,min(length(dx56),length(dy56)));
   float thread62=study49?.39+.112*small62:
      mix(.226+.141*skirt62+.127*small62,-.205+.708*skirt62,dusk);
   rgb*=1.+thread62;
  }else if(k==8){
  // The parchment is brightest opposite its bulb. Radial fibres,
  // overlapping stock and the doubled hems attenuate the edges.
  vec3 centre=vec3(3.151,1.116,-3.022);float height=.112;
  if(p.y>4.05){
   float angle=floor(.5+atan(p.z+4.,p.x-4.)*1.27323954)*.785398163;
   centre=vec3(4.+.73*cos(angle),4.31,-4.+.73*sin(angle));height=.123;
  }else if(p.z>.8){centre=vec3(p.x<4.9?3.805:6.045,2.09,1.94);height=.1;}
  else if(p.x>4.45)centre=vec3(4.73,1.309,-4.12);
  vec3 from=p-centre;
  float d=abs(from.y)/height,az=atan(from.x,from.z);
  float strand=sin(az*57.)*.034+sin(az*24.)*.052;
  float soft=1.-smoothstep(.82,1.13,d);
  float lampCloth=.37+(.68+.25*soft)*exp(-d*d*2.54)+.157*soft+strand*nearDetail+fine*.065;
  float transmit=vHot>.24?4.8:mix(lampCloth,1.,smoothstep(.32,.75,length(from)));
  float studyShade=p.x>4.43&&p.y<1.6&&p.z< -3.71?1.:0.;
  // Brass harp casts a small lip on the upper half of the desk shade.
  float hem=1.-smoothstep(1.242,1.268,p.y);
  float tableCut=mix(1.,.528+1.53*hem,studyShade);
  // A linen reading shade transmits more towards the open crown.
  // The heavier desk shade has a low, narrow area under the liner.
  vec3 cloth=vec3(1.);
  if(studyShade>.5){
    float crown=smoothstep(1.343,1.424,p.y);
    float lip=1.-smoothstep(1.202,1.265,p.y);
    vec3 dark=mix(vec3(.53,.636,.62),vec3(.817,.929,1.003),crown);
    cloth=mix(vec3(.921,1.112,1.193),dark,dusk)*(1.-.34*lip);
  }else if(centre.x<3.5 && length(from)<.33){
    float crown=smoothstep(1.107,1.221,p.y);
    float hemFold=smoothstep(1.213,1.232,p.y);
    vec3 broad=mix(vec3(.873,.95,.883),vec3(.714,.812,.704),dusk);
    vec3 openEnd=mix(vec3(1.404,1.475,1.295),vec3(1.477,1.595,1.339),dusk);
    cloth=mix(broad,openEnd,crown)*(1.-.44*hemFold);
  }else if(p.x<.61&&p.z> -2.24&&p.y<2.47){
    // The metal channel masks the upper face of the display strip.
    cloth=mix(vec3(.331,.389,.433),vec3(.441,.49,.53),dusk);
  }
  rgb=rgb*.167+mix(vec3(1.,.486,.228),vec3(1.071,.446,.171),dusk)*transmit*tableCut*(1.747+.405*dusk)*cloth;
 }
 }
 // The two sports bays end at the boards of Exercises in Style and
 // The Godfather. Their 191 x 18 mm glass reeds are set 7.7 mm below
 // the shelf. A tilted reflector loads the inner side of each lens.
 if(p.x>.0655&&p.x<.3601&&
    ((p.y>1.7972&&p.y<2.15281&&p.z> -1.6262&&p.z< -1.255)||
     (p.y>1.4072&&p.y<1.76281&&p.z>-.81&&p.z<-.5038))){
  bool upper60=p.y>1.78;
  vec3 lamp60=upper60?vec3(.336,2.1525,-1.445):vec3(.316,1.7625,-.655);
  vec3 bumper60=upper60?orb60:cap60;
  float seated60=1.-smoothstep(.016,.178,abs(bumper60.x-.195));
  vec3 d60=lamp60-p;
  float fall60=1.-smoothstep(upper60?.15:.121,upper60?.190:.154,abs(d60.z));
  float contact60=.355-d60.y;
  if(k==8&&abs(d60.x)<.00915&&abs(d60.z)<.09562&&d60.y<.00905){
   float sigma60=.0035+.42*min(.016,deskFootprint.x);
   float core60=1.-smoothstep(.00015,sigma60+.0011,abs(d60.x-.0052));
   float capShade60=1.-smoothstep(.082,.097,abs(d60.z));
   float aspect60=min(1.,.0068/sigma60);
   float peak60=core60*aspect60*(.73+.27*capShade60);
   vec3 lampTint60=mix(vec3(.532,.676,.724),vec3(1.218,1.414,1.511),peak60);
   rgb*=mix(vec3(.71,.83,.88),lampTint60,aspect60)*(.87+.13*capShade60);
  }else if(k==6&&abs(d60.x)<.01312&&abs(d60.z)<.10161&&d60.y<.00718){
   // Front of the patinated housing occludes the bulb. Its turned-under
   // brass edge picks up the warm line directly beside the opal glass.
   float rim60=smoothstep(.10,.916,-receivingNormal.y);
   float silver60=smoothstep(.71,.94,-receivingNormal.y);
   rgb*=mix(upper60?.184:.766,1.,rim60);
   rgb+=vec3(.062,.043,.025)*rim60*(upper60?.52:1.)*(.50+.5*silver60);
  }else if(k==2&&abs(vStyle.r-.4)<.00195){
   if(receivingNormal.y<-.90&&abs(d60.y)<.00038){
    // Receding ceiling of the case. The light grazes the facing veneer
    // behind the lens, with broader warm return off the basketball.
    float across60=max(0.,abs(d60.z)-.082);
    float reach60=d60.x-(upper60?.059:.069);
    vec2 uv60=vec2(across60/.067,reach60/(upper60?.077:.049));
    float halo60=exp(-dot(uv60,uv60))*smoothstep(.008,.045,d60.x);
    vec3 amber60=upper60?vec3(.032,.0046,.0017):vec3(.022,.009,.0036);
    float hood60=(1.-smoothstep(-.002,.024,d60.x))*(1.-smoothstep(.09,.131,abs(d60.z)));
    rgb*=1.-.178*hood60;
    rgb+=amber60*halo60*ao*(.813+.187*seated60);
   }else if(receivingNormal.x>.938&&abs(p.x-.066)<.00033){
    vec3 source60=lamp60-vec3(0.,.011,0.)-p;
    vec3 to60=bumper60-p;
    float along60=clamp(dot(source60,to60)/max(.001,dot(source60,source60)),0.,1.);
    float miss60=length(to60-along60*source60);
    // Resolve the gap between the leather and the strip. The brass
    // ring fixes the sphere 148 mm above the bottom of this bay.
    if(upper60){
     float umbra60=1.-smoothstep(.103,.139,miss60);
     float arc60=smoothstep(.093,.15,d60.y)*(1.-smoothstep(.288,.332,d60.y));
     float warm60=(1.-smoothstep(.021,.064,d60.y))*fall60;
     rgb*=1.-.844*seated60*arc60*umbra60*fall60;
     rgb+=vec3(.024,.0088,.0034)*warm60*(.66+.34*ao);
    }else{
     // The open helmet leaves a bright penumbra along the walnut.
     float lift60=smoothstep(.042,.106,miss60)*(1.-smoothstep(.123,.168,miss60));
     float edge60=smoothstep(.038,.113,d60.y)*(1.-smoothstep(.177,.287,d60.y));
     rgb+=vec3(.034,.015,.007)*lift60*edge60*fall60*seated60;
     float return60=(1.-smoothstep(.044,.148,d60.y))*fall60;
     rgb+=vec3(.012,.001,.0)*return60;
     rgb.b*=1.-.119*return60;
    }
   }else if(abs(receivingNormal.z)>.93&&abs(p.z+(upper60?1.626:.504))<.0004){
    // At the end return the lamp is an extended line, not a point.
    // Spread a fraction of the central hot spot up towards the housing.
    float wall60=smoothstep(.016,.071,d60.y)*(1.-smoothstep(upper60?.092:.172,upper60?.173:.265,d60.y));
    float halo60=(1.-smoothstep(.019,.064,d60.y))*smoothstep(.086,.276,p.x);
    float heel60=1.-smoothstep(.002,.043,contact60);
    rgb*=1.-(upper60?.157:.126)*wall60*smoothstep(.128,.211,p.x);
    rgb+=halo60*(upper60?vec3(.031,.008,.002):vec3(.044,.020,.007));
    rgb+=heel60*vec3(.016,.008,.003)*ao;
   }else if(!upper60&&abs(contact60)<.00035&&receivingNormal.y>.926){
    // The permanent rubber base is 128 by 174 mm. Keep its footprint
    // when the helmet is inspected. The wider soft shoulder travels.
    vec2 inset60=abs(p.xz-vec2(.1887,-.6536))-vec2(.064,.087);
    float gap60=length(max(inset60,0.));
    float base60=1.-smoothstep(.001,.020,gap60);
    float reach60=smoothstep(.017,.041,gap60)*(1.-smoothstep(.063,.099,gap60));
    float arc60=seated60*(1.-smoothstep(.085,.137,length(p.xz-cap60.xz)));
    rgb*=1.-(.36+.10*arc60)*base60;
    rgb+=vec3(.016,.005,.0015)*reach60*fall60*smoothstep(.213,.270,p.x);
   }
   // Around the two display recesses, the long opal strip has
   // a softer edge than the point term. The reflected path at the
   // back is cut by the helmet. Lifting it clears the local sheen.
   if(receivingNormal.x>.938&&abs(p.x-.066)<.00033&&!upper60){
    vec3 travel68=reflect(-V,normalize(mix(receivingNormal,N,.28)));
    vec3 stop68=cap60-p;
    vec3 delta68=stop68-max(0.,dot(stop68,travel68))*travel68;
    float blocked68=1.-smoothstep(.081,.151,length(delta68));
    float pass68=1.-smoothstep(.039,.131,abs(d60.z));
    float halo68=smoothstep(.033,.101,d60.y)*(1.-smoothstep(.168,.254,d60.y));
    rgb+=vec3(.038,.0145,.0054)*pass68*halo68*(1.-.61*blocked68*seated60);
   }else if(abs(receivingNormal.z)>.93&&abs(p.z+(upper60?1.626:.504))<.0004){
    float span68=smoothstep(.036,.064,d60.y)*(1.-smoothstep(.078,.121,d60.y));
    float near68=smoothstep(.14,.31,p.x);
    vec3 travel68=reflect(-V,normalize(mix(receivingNormal,N,.24)));
    float beam68=smoothstep(.765,.981,dot(travel68,normalize(d60)));
    float rear68=1.-smoothstep(.191,.292,p.x);
    float run68=smoothstep(.083,.157,d60.y)*(1.-smoothstep(.272,.344,d60.y));
    rgb*=1.-(upper60?.162*span68*near68:.163*rear68*run68);
    rgb+=vec3(.008,.004,.0013)*beam68;
   }
  }else if(upper60&&contact60<.056&&abs(p.z+1.4448)<.127&&p.x<.292){
   if(k==6&&abs(vStyle.r-.36863)<.002){
    float bead60=.38+.62*smoothstep(.122,.738,max(receivingNormal.y,receivingNormal.x));
    rgb+=vec3(.027,.015,.0062)*bead60*(.76+.24*ao);
   }else if(k==0&&abs(vStyle.r-.56078)<.002){
    float gap60=length(orb60-p)-.1199;
    rgb*=1.-.526*(1.-smoothstep(.012,.066,gap60));
   }
  }
 }
 if(k==2&&p.y>.898&&p.y<1.014&&distance(p,vec3(3.7418,.9593,-3.9777))<.052){
  vec3 delta=p-vec3(3.7418,.9593,-3.9777);
  vec2 bark=vec2(dot(delta,vec3(.98,0.,.17)),atan(delta.y,delta.z-.17*delta.x)*.039);
  float grain1=marble(bark*vec2(241.,515.)),grain2=marble(bark*vec2(97.,229.));
  float pits=(1.-smoothstep(.10,.39,grain1))*(1.-smoothstep(.00051,.004,footprint));
  rgb*=vec3(1.,.849,.68)*(.75+.37*grain2+.17*grain1-.51*pits);
 }
 if(k==10){
  float fissure=marble(xy*128.)*.57+marble(xy*33.)*.43;
  float coal=smoothstep(.24,.91,vHot*1.47+fissure*.63-.35);
  rgb+=vec3(2.72,.085+.278*coal*coal,.009)*coal*coal*firePower;
 }
 // The two real casters have a 690 mm wheelbase across the rail.
 // Their shadows stay attached even at a corrected upper-book viewpoint.
 if(p.y<.034&&p.x<2.45&&abs(-p.z-railPosition)<1.22){
  vec2 delta=vec2(p.x-1.55,abs(-p.z-railPosition)-.345);
  vec2 tyre=delta/vec2(.032,.026);
  vec2 spread=(delta-vec2(-.028,0.))/vec2(.13,.114);
  vec2 pen=(delta-vec2(-.103,0.))/vec2(.31,.242);
  float mask=.697*exp(-dot(tyre,tyre))+.271*exp(-dot(spread,spread))+.125*exp(-dot(pen,pen));
  rgb*=1.-min(.924,mask);
 }
 // The sides of the 3–4 mm joints cannot mirror the entire court at
 // grazing incidence. Keep their wood tone, attenuating the glint as
 // the return recedes towards the sheathing.
 if(siding&&vStyle.r<.47&&axis>.5&&axis<1.5&&p.z<.323){
  float edgeDepth=(p.y<6.4?.314:.322)-p.z;
  float recess=1.-smoothstep(.05,.65,abs(receivingNormal.z));
  rgb=mix(rgb,min(rgb,col*sky*day*(.07+.26*exp(-245.*max(0.,edgeDepth)))),recess);
 }
 // The underside of the desk light is a broad downward-facing disc.
 // Set the spill back from the 119 mm plinth, keeping a narrow warm
 // return from the lower brass band beneath the existing screen glint.
 if(k==11&&abs(p.y-.770)<.00032&&receivingNormal.y>.97){
  float range49=length(deskL.xz);
  if(range49<.55){
   float offset49=max(0.,range49-.119);
   float stop49=smoothstep(.011,.057,offset49)*(1.-smoothstep(.111,.206,offset49));
   float cloth49=(1.-smoothstep(.028,.43,offset49))*(1.-dusk);
   rgb*=1.-vec3(.968,1.,1.058)*(mix(.192,.156,dusk)*stop49+.078*cloth49);
   vec2 toAxis49=-deskL.xz;
   float up49=max(.005,rayToCourt.y);
   float ring49=length(toAxis49*up49+.016*rayToCourt.xz)-.119*up49;
   float span49=.004+up49*.009+.016*r*r;
   float seen49=1.-smoothstep(.0004,span49,abs(ring49));
   float heel49=(1.-smoothstep(.006,.051,offset49))*smoothstep(.0,.009,offset49);
   rgb+=vec3(.037,.015,.004)*heel49*(.52+.48*seen49)*mix(.4,1.,dusk);
  }
 }
 // Endurance lies along a measured eight-degree axis. The sealed model
 // receives diffuse light through the bottle. Keep the cork, desk,
 // support straps and other furnishings outside this correction.
 if(p.x>3.036&&p.x<3.655&&p.y>.803&&p.y<1.097&&p.z> -4.163&&p.z< -3.879){
  vec3 local57=p-vec3(3.02727,.959282,-4.076762);
  vec2 axis57=vec2(.990268,.139173);
  float length57=dot(axis57,local57.xz);
  float radial57=length(vec2(local57.y,dot(vec2(-axis57.y,axis57.x),local57.xz)));
  // The thin wood lining of the support at station 481.6 mm
  // touches the inside of the shoulder. Keep its own finish.
  bool insert57=k==2&&length57>.475&&radial57>.136;
  if(!insert57&&length57>.052&&length57<.637&&radial57<.13952){
   vec2 source57=normalize(normalize(north.xz)+.741*normalize(east.xz));
   float aperture57=smoothstep(-.074,.631,dot(source57,receivingNormal.xz));
   float side57=aperture57*(1.-dusk);
   float cap57=smoothstep(.26,.91,receivingNormal.y);
   float canvas57=(k==5&&vStyle.r>.93)?1.:0.;
   float line57=(k==0&&vStyle.r>.749&&vStyle.r<.944)?1.:0.;
   float inside57=mix(.414,.225,dusk)+.063*cap57+.134*line57;
   float flood57=mix(inside57,.957+.035*canvas57,side57);
   vec3 cast57=mix(vec3(.985,.988,.936),vec3(.96,1.043,1.127),side57);
   rgb*=cast57*flood57;
   // Below the ship's pale sheer stripe, the deep hull and the gunwale
   // are shielded by the deck. The far broadside receives the windows.
   float high57=smoothstep(.915,.947,p.y);
   float sideLight57=aperture57*(1.-dusk);
   if(k==2&&vStyle.r>.48&&vStyle.r<.50){
    rgb*=mix(mix(vec3(.704,.639,.572),vec3(.96),dusk),vec3(1.138,1.168,1.212),sideLight57);
   }else if((k==0&&vStyle.r>.71&&vStyle.r<.73&&p.y<.93)||
            (k==2&&vStyle.r>.39&&vStyle.r<.41&&vMatter.r<.049)){
    rgb*=mix(vec3(.571,.504,.432),vec3(1.04,1.11,1.18),sideLight57);
   }else if(canvas57>.5){
    float daylight57=.965+.136*sideLight57;
    rgb*=mix(vec3(1.0,.993,.946)*daylight57,vec3(1.229,1.16,1.063),dusk);
   }else{
    float thread57=step(.875,vStyle.r);
    float mast57=smoothstep(.928,.98,p.y);
    rgb*=vec3(.956,.924,.848)+vec3(.167,.176,.161)*mast57+.096*thread57;
    // Low warm return from the wooden deck beneath the fittings.
    rgb+=vec3(.0068,.00335,.00109)*dusk*ao*(.45+.55*cap57)*high57;
   }
   if(canvas57>.5){
    // Each of the three curved squares carries a spar across its
    // upper edge. Their measured heads are 39.2, 78.4 and 109.8 mm
    // above the vessel axis. Integrate the shadow at pixel scale.
    float width57=max(.00054,deskFootprint.y);
    float head57=local57.y<.041?.0392:local57.y<.080?.0784:.1098;
    float from57=abs(local57.y-head57);
    float fold57=.0053*inversesqrt(.0053*.0053+width57*width57);
    float shade57=(1.-smoothstep(.0002,.007+width57,from57))*fold57;
    float yards57=smoothstep(.409,.422,length57)*(1.-smoothstep(.494,.507,length57));
    // Waxed canvas catches a thin warm edge, unlike the heavy fabric
    // of the room. Retain the five real curved panels and the jibs.
    float pitch57=max(width57,length(deskFootprint.xz));
    float weft57=(1.-smoothstep(.0003,.0017,pitch57));
    float thread57=sin((local57.y+length57*.16)*4207.)*weft57;
    rgb*=1.-.274*shade57*yards57+.032*thread57;
    rgb+=col*ao*sky*day*.029*smoothstep(.442,.967,vAccess.g);
   }
  }
 }
 if(p.x>2.98&&p.x<3.79&&p.y>.767&&p.y<1.014&&p.z> -4.241&&p.z< -3.821){
  vec3 q57=p-vec3(3.02727,.959282,-4.076762);
  float run57=dot(q57.xz,vec2(.990268,.139173));
  float across57=dot(q57.xz,vec2(-.139173,.990268));
  float rad57=length(vec2(q57.y,across57));
  float foot57=min(abs(run57-.1344),abs(run57-.4816));
  float pitch57=length(deskFootprint.xz);
  if(k==2&&p.y<.798&&abs(vStyle.a-.219608)<.0019){
   // Keep the walnut figure parallel to the hull. The physical cover
   // protects the strip directly under the keel from overhead light.
   float close57=1.-smoothstep(.00075,.0058,pitch57);
   float figure57=marble(vec2(run57*3.12,across57*81.17))-.5;
   float curl57=marble(vec2(run57*21.4,across57*329.+figure57*7.1))-.5;
   float wash57=smoothstep(-.016,.049,-across57);
   float support57=1.-smoothstep(.004,.034,foot57);
   float mat57=exp(-139.*across57*across57)*smoothstep(.03,.155,run57)*(1.-smoothstep(.426,.588,run57));
   rgb*=vec3(1.015,.996,.971)*(1.+.612*figure57+.39*curl57*close57);
   float rim57=smoothstep(.09,.57,-receivingNormal.z)*(1.-dusk);
   rgb*=1.+.12*wash57-.41*mat57-.176*support57;
   rgb*=1.+vec3(.221,.261,.345)*rim57;
  }else if(k==6&&rad57>.1401&&foot57<.021){
   // Oxidised saddles carry a warmer return where the bottle meets them.
   float view57=smoothstep(.03,.181,-across57)*(1.-dusk);
   rgb*=mix(vec3(.614,.526,.445),vec3(1.156,1.176,1.206),view57);
  }else if(k==2&&run57>.688&&abs(vStyle.a-.780392)<.0019){
   float bevel57=1.-smoothstep(.0,.008,abs(run57-.704));
   rgb*=vec3(.993,.974,.955)*(1.-.168*bevel57);
   // Dark compression where the cork seals against the 37 mm bore.
   // The exposed end has the softer, sanded finish of the stopper.
   float compressed63=1.-smoothstep(.703,.713,run57);
   float end63=smoothstep(.742,.756,run57);
   rgb*=1.-.264*compressed63-.071*end63;
  }
 }
 // Open journal. The ruled leaves lie across the fold, with the
 // fountain pen running 0.172 radians across the page direction.
 if(abs(p.x-4.081)<.176&&abs(p.z+3.761)<.15&&p.y>.7698&&p.y<.8043){
  int finish62=int(vStyle.r*255.+.5);
  vec2 pen62=p.xz-vec2(4.17485,-3.752925);
  vec2 penX62=vec2(.996304,-.085894);
  vec2 penY62=vec2(.085894,.996304);
  vec2 body62=vec2(dot(pen62,penX62),dot(pen62,penY62));
  vec2 from62=vec2(p.x-4.081,-p.z-3.761);
  vec2 pad62=vec2(dot(from62,penX62),dot(from62,penY62));
  if(k==0&&(finish62==166||(finish62==191&&vMatter.r>.774))&&p.y>.7816){
   // Both leaves carry twenty 0.2 mm rules, pitched at 8.33 mm.
   // Integrate the physical width over both pixel axes. The ruled
   // strips and the stock underneath agree even at a raking angle.
   vec2 across62=vec2(.085894,-.996304);
   vec2 step62=abs(vec2(dot(dx56.xz,across62),dot(dy56.xz,across62)));
   float visible62=1.-smoothstep(.0023,.0056,max(step62.x,step62.y));
   float run62=clamp(floor((.07540-pad62.y)/.00833+.5),0.,19.);
   float error62=pad62.y+run62*.00833-.07540;
   float amount62=clamp(stringArea56(error62+.00010,step62)-stringArea56(error62-.00010,step62),0.,1.);
   float length62=lineAt(abs(pad62.x),.016,.139,.00093);
   float rows62=length62*lineAt(pad62.y,-.0867,.0795,.0019);
   rgb*=1.-vec3(.66638,.52070,.43172)*(1.+mix(.655,.323,dusk)*smoothstep(.00022,.00081,max(step62.x,step62.y)))*mix(.024,amount62,visible62)*rows62;
   // The archive already includes the diffuse pen shadow. Restrict
   // it to the contact and shift the direct component with the lamp.
   float height62=clamp(.79148-p.y,.0001,.014);
   float runout62=max(0.,abs(body62.y)-.062);
   float radius62=length(vec2(body62.x,runout62));
   if(radius62<.058){
    float cap62=.00678+.00067*(1.-smoothstep(.010,.020,body62.y));
    float pitch62=min(.006,.41*(length(dx56)+length(dy56)));
    float contact62=1.-smoothstep(.0044,.0095+pitch62,radius62);
    float soft62=1.-smoothstep(.008,.044,radius62);
    vec2 toLamp62=deskL.xz*(height62/max(.33,deskL.y));
    vec2 beam62=body62+vec2(dot(toLamp62,penX62),dot(toLamp62,penY62));
    float width62=.0014+pitch62+.17*height62/max(.33,deskL.y);
    float offset62=length(vec2(beam62.x,max(abs(beam62.y)-.062,0.)));
    float shade62=1.-smoothstep(cap62-width62,cap62+width62,offset62);
    float area62=1.-smoothstep(.003,.010+pitch62,min(length(dx56),length(dy56)));
    float fill62=1.+soft62*mix(.194,.456,dusk);
    float ray62=1.-shade62*mix(.053,.396,dusk);
    float near62=1.-contact62*mix(.564,.612,dusk);
    rgb*=mix(1.,fill62*ray62*near62,area62);
   }
  }else if((k==0&&finish62==56)||(k==6&&finish62==74)){
   // Paper reflected by the barrel and the gilt clasp. Use the
   // metal or lacquer normal, with soft falloff over the horizon.
   float page62=1.-smoothstep(-.46,.38,rayToCourt.y);
   float side62=1.-smoothstep(.43,.84,receivingNormal.y);
   float paper62=.26*side62+.74*page62;
   float penGlint62=max(0.,dot(normalize(deskL),rayToCourt));
   float pearl62=.092/(1.092-penGlint62);
   if(k==0){
    rgb+=mix(vec3(.082,.069,.053),vec3(.0085,.0068,.0041),dusk)*paper62;
    rgb+=vec3(.109,.064,.027)*pearl62*pearl62;
   }else{
    rgb*=vec3(1.169,1.08,.919);
    rgb+=vec3(.073,.038,.011)*(.29*paper62+pearl62*pearl62);
   }
  }else if(k==0&&finish62==140&&abs(pad62.x)<.034){
   // The marker receives a second bounce off the turns of paper.
   rgb*=vec3(1.88,1.98,2.06);
   rgb+=mix(vec3(.019,.014,.009),vec3(.004,.005,.003),dusk);
  }else if(k==4&&(finish62==140||finish62==145)){
   float flange62=smoothstep(.145,.158,abs(pad62.x));
   float lip62=max(flange62,smoothstep(.097,.108,abs(pad62.y)));
   rgb*=mix(vec3(1.45,1.49,1.57),vec3(1.23,1.31,1.41),dusk);
   rgb+=vec3(.014,.007,.002)*lip62*(1.-.68*dusk);
  }
 }
 // The hood of the Nootka light is 750 mm long. Its reflection
 // follows the eye across the top rail and the panel behind the frame.
 if(p.y>3.35&&p.y<5.567&&abs(p.x-2.86)<1.203&&p.z<-.014&&p.z>-.498){
  int lot68=int(vStyle.w*255.+.5);
  vec3 reed68=vec3(2.86,5.30172,-.44)-p;
  float lit68=mix(1.,.35,dusk);
  float front68=smoothstep(.44,.98,-receivingNormal.z);
  if(k==2&&lot68==46&&p.z<-.08&&p.y>5.196){
   // Project the reflected lobe into the plane through the diffuser.
   // Sum the angular width between its two ends. Its apparent height
   // includes spread in the oil and the projected receiver footprint.
   vec3 shine68=reflect(-V,normalize(mix(receivingNormal,N,.29)));
   float c68=max(.105,-shine68.z);
   float flight68=-reed68.z/c68;
   vec2 miss68=reed68.xy-shine68.xy*flight68;
   float wing68=(.131+.816*r*r)*flight68+.018;
   float height68=.023+(.121+.853*r*r)*flight68;
   vec2 ends68=.375+vec2(-miss68.x,miss68.x);
   vec2 span68=ends68*inversesqrt(ends68*ends68+wing68*wing68);
   float bank68=.5*(span68.x+span68.y);
   float gap68=dot(reed68.yz,vec2(.90838,-.41815));
   float leak68=smoothstep(.016,.094,gap68);
   float core68=height68*height68/(height68*height68+miss68.y*miss68.y);
   float film68=bank68*core68*core68*leak68*smoothstep(.12,.52,c68);
   float apron68=stripIrradiance(reed68,receivingNormal,vec2(.90838,-.41815),.375);
   // The high-angle tail is blocked by the brass. In the open part of
   // the beam the diffuse and clear-coat components change independently.
   float cover68=smoothstep(5.196,5.204,p.y)*smoothstep(.08,.108,-p.z)*front68;
   vec3 oil68=vec3(1.,.796,.575)*film68*mix(.902,.274,dusk);
   vec3 wash68=vec3(.024,.008,.003)*apron68*leak68*mix(1.,-.227,dusk);
   rgb+=cover68*(oil68+wash68);
  }else if(k==2&&lot68==223&&p.y>5.14&&abs(p.x-2.86)<1.131){
   // Along the upper rail a sliver of oil faces the same bank.
   float end68=1.-smoothstep(.31,.742,abs(reed68.x));
   vec3 return68=reflect(-V,receivingNormal);
   float near68=smoothstep(.69,.99,dot(return68,normalize(reed68)));
   vec3 colour68=mix(vec3(.922,1.066,1.321),vec3(.844,.969,1.219),dusk);
   rgb*=mix(vec3(1.),colour68,front68*end68);
   rgb+=vec3(.080,.057,.04)*near68*end68*lit68;
  }else if(k==6&&lot68==167&&abs(p.y-5.13773)<.0043){
   // The 8 mm burnished fillet turns back into the bright side of the
   // lamp. Limit the response to the actual raised strip.
   vec3 l68=reflect(-V,receivingNormal);
   float bell68=smoothstep(.4,.972,dot(l68,normalize(reed68)));
   float reach68=1.-smoothstep(.277,.763,abs(reed68.x));
   rgb+=vec3(.443,.263,.121)*reach68*(.67+.33*bell68)*lit68;
  }else if(k==6&&lot68==139&&abs(reed68.x)<.3756&&abs(reed68.z)<.0431&&abs(reed68.y)<.043){
   // The upper face sees the room. Only the rounded lower lip
   // sees the emitting side of the 40 mm strip.
   float lower68=smoothstep(.871,.998,-receivingNormal.y);
   float trim68=smoothstep(.416,.988,-receivingNormal.y);
   float crown68=max(0.,receivingNormal.y);
   float rake68=1.-smoothstep(.13,.72,dot(receivingNormal,V));
   vec3 cool68=mix(vec3(.334,.383,.446),vec3(.271,.352,.482),dusk);
   rgb*=mix(cool68*(1.+.172*crown68),vec3(1.),lower68);
   rgb+=vec3(.126,.060,.022)*trim68*(.85+.32*lower68+.10*rake68)*mix(1.,.49,dusk);
  }
  // Conservation paper sits 3 mm below the image, 47 mm back
  // from the rail. Its light field includes occlusion by the print
  // across the entire face. Open the narrow border to the sky again.
  if(k==0&&lot68==164&&abs(vStyle.r-.941176)<.00195&&abs(p.z+.163)<.001){
   float head68=5.14173-p.y;
   float run68=max(.001,-reed68.z);
   float step68=head68-.047*reed68.y/run68;
   float pen68=.009+.60*min(.022,deskFootprint.y);
   float source68=smoothstep(-pen68,pen68,step68);
   float inset68=min(1.130-abs(reed68.x),min(head68,p.y-4.15827));
   float edge68=smoothstep(.0,.022,inset68);
   float recess68=1.-smoothstep(.056,.121,head68);
   float direct68=1.-smoothstep(.231,.82,abs(reed68.x));
   // Warm reflection from the chamfer remains below the hard shadow.
   // The open part of the sheet reflects the cooler room.
   vec3 room68=mix(vec3(.273,.296,.328),vec3(.046,.059,.083),dusk)*col;
   float clear68=.88+.12*edge68;
   vec3 neutral68=room68*clear68;
   float shade68=.45+.40*edge68;
   vec3 hidden68=room68*shade68+rgb*.117;
   vec3 open68=rgb*(1.+.468*direct68)+neutral68;
   vec3 sheet68=mix(rgb+neutral68,mix(hidden68,open68,source68),recess68);
   rgb=mix(rgb,sheet68,front68);
  }else if(k==19){
   // Rebalance the unprinted stock between daylight and warm spill.
   // Both components multiply the original pigment and retain the
   // engraved linework. No image-space filtering is involved.
   float wash68=stripIrradiance(reed68,receivingNormal,vec2(.90838,-.41815),.375);
   float end68=1.-smoothstep(.507,.906,abs(reed68.x));
   float load68=wash68/(.861+wash68)*end68;
   vec3 sun68=vec3(.754,.876,.984)+vec3(.733,.700,.653)*load68;
   float lip68=smoothstep(.27,.76,load68);
   vec3 lamp68=vec3(.846,1.019,1.202)+vec3(.248,.192,.138)*load68
                 -vec3(.073,.133,.206)*lip68;
   rgb*=mix(sun68,lamp68,dusk);
  }
 }
 // Companion 500 mm light over the white owl and the clock.
 // The rolled metal screens its own front face. The underside and the
 // vertical front of the moulding below it see very different angles.
 if(p.x>4.25&&p.x<5.60&&p.y>4.965&&p.y<5.875&&p.z<-.05&&p.z>-.588){
  int shelf68=int(vStyle.w*255.+.5);
  float axisLight68=abs(p.x-4.925);
  if(k==6&&shelf68==82&&axisLight68<.266&&abs(p.y-5.83)<.0181){
   float round68=smoothstep(.868,.999,-receivingNormal.y);
   float lip68=smoothstep(.564,.979,-receivingNormal.y);
   float turn68=1.-smoothstep(.07,.86,dot(receivingNormal,V));
   vec3 cover68=mix(vec3(.347,.397,.461),vec3(.30,.372,.453),dusk);
   rgb*=mix(cover68,vec3(.96),round68);
   rgb+=vec3(.268,.121,.035)*lip68*(.53+.47*round68+.14*turn68)*mix(1.,.344,dusk);
  }else if(k==2&&shelf68==163&&abs(p.y-5.825)<.0255){
   vec3 n68=normalize(mix(receivingNormal,N,.139));
   vec3 r68=reflect(-V,n68);
   float ray68=max(.13,-r68.z);
   float h68=.54+p.z;
   float dx68=p.x-4.925+r68.x*h68/ray68;
   vec2 t68=.25+vec2(-dx68,dx68);
   float cone68=.011+.56*r*r*h68+.43*min(.014,deskFootprint.x);
   vec2 v68=t68*inversesqrt(t68*t68+cone68*cone68);
   float spread68=.5*(v68.x+v68.y);
   float open68=1.-smoothstep(.19,.38,axisLight68);
   float under68=smoothstep(.0,.86,-receivingNormal.y);
   float face68=smoothstep(.09,.89,-receivingNormal.z);
   float reach68=max(0.,p.y-5.8035);
   float beam68=1.-smoothstep(.001,.020,reach68);
   float peak68=beam68*beam68*smoothstep(5.8001,5.805,p.y);
   float gain68=(.337*open68+.663*spread68)*peak68*face68;
   float shut68=smoothstep(5.817,5.828,p.y);
   rgb*=1.-(.44+.251*open68)*shut68*face68;
   rgb+=vec3(.984,.448,.21)*gain68*mix(1.,.229,dusk)*(1.-.73*under68);
  }else if(k==2&&p.y>5.43&&p.y<5.80&&p.x>4.28&&p.x<5.571){
   // The reed passes above the case opening and lights the returns
   // below the moulding. The existing book shadows remain in place.
   float reveal68=smoothstep(.015,.076,5.8-p.y);
   float head68=smoothstep(5.43,5.46,p.y)*reveal68;
   float face68=smoothstep(.38,.914,-receivingNormal.z);
   float spread68=1.-smoothstep(.144,.72,axisLight68);
   rgb*=1.+head68*(.122+.215*spread68)*(.68+.32*face68)*mix(1.,.36,dusk);
  }else if(k==0&&abs(p.x-5.2)<.089&&abs(p.y-5.12)<.136&&abs(p.z+.236)<.077){
   // The snowy ceramic sits behind the projecting shelf. Its pale
   // feathers see the broad sky while the eye sockets stay recessed.
   float body68=smoothstep(.36,.57,vMatter.r);
   float feather68=smoothstep(.013,.30,vMatter.r);
   float visible68=smoothstep(.0,.42,vAccess.r);
   float horizon68=.732+.268*smoothstep(-.27,.91,-receivingNormal.z);
   float room68=.85+.15*max(.0,dot(receivingNormal,normalize(north)));
   vec3 cool68=mix(vec3(.131,.175,.208),vec3(.007,.014,.029),dusk);
   vec3 glaze68=col*cool68*room68*horizon68*(1.29-.48*visible68);
   float mark68=mix(.35,1.,feather68)*smoothstep(.011,.154,vMatter.r);
   rgb+=glaze68*mark68*(.72+.58*body68);
  }else if(k==6&&abs(p.x-4.59)<.109&&abs(p.y-5.098)<.114&&abs(p.z+.237)<.073){
   // Cool return around the clock without lifting the dial or hands.
   float curve68=smoothstep(-.02,.57,receivingNormal.y);
   rgb*=mix(vec3(.785,.852,.949),vec3(1.02,1.04,1.09),curve68);
  }
 }
 if(k==11)rgb*=field64*deskLines(p,receivingNormal,deskFootprint);
 gl_FragColor=vec4(rgb,cottonCoverage71);
 #ifdef GUARD45
  // Integrate both edges. Very thin thread remains proportional to its
  // projected width, while the centre of the coated bar stays opaque.
  float q45=abs(edgeProfile45.x),r45=edgeProfile45.y;
  // Full footprint for the thinnest cord. A slightly narrower kernel
  // on broad shapes avoids a second full box filter before history.
  float span45=(1.-.216*smoothstep(.67,2.13,r45))*max(.025,edgeProfile45.z);
  float area45=sat(.5+(r45-q45)/span45)-sat(.5-(r45+q45)/span45);
  gl_FragColor.a=mix(1.,area45,smoothstep(0.,.075,edgeProfile45.z));
  if(!gl_FrontFacing&&edgeProfile45.z>.001)discard;
  if(gl_FragColor.a<.008)discard;
 #endif
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 #endif
}`;
// Arc length along the window-seat throw. Its long drop passes over a
// 166 mm arm roll and a 50 mm turn onto the cushion. The existing stripe
// meshes share these coordinates even though the panels are separate.
// The two ecru piping cords are 62 strips of five-sided rings.
// Reuse the woven edge's deterministic material fields for offsets
// to each strand. The table below is local to this packed batch.
function braid65(g,record){
 if(record.id!==13||record.n!==89524||record.z!==462168||record.area!=='north11')return false;
 const {position,pigment,finish,uv}=g.attributes,t=g.index.array;
 const p=position.array,c=pigment.array,f=finish.array,chart=uv.array;
 const changes=[];
 function verify(i,cord){
  return c[4*i+3]===5&&c[4*i]===(cord?213:38)&&f[4*i]===(cord?214:209)
    &&f[4*i+2]===0&&f[4*i+3]===(cord?78:162)&&chart[2*i]<-2.&&chart[2*i+1]>7.;
 }
 for(const [start,first,stripe]of [[447564,86304,82701],[449442,86629,82705]]){
  const line=[];
  for(let j=0;j<63;j++){
   const ids=[],m=[0,0,0];
   for(let v=0;v<5;v++){
    const i=t[start+30*Math.min(j,61)+6*v+(j===62?2:1)];
    if(i<first||i>=first+315||!verify(i,true))return false;
    ids.push(i);
    for(let k=0;k<3;k++)m[k]+=.2*p[3*i+k];
   }
   for(const i of ids){
    const a=p[3*i]-m[0],b=p[3*i+1]-m[1],d=p[3*i+2]-m[2];
    const radius=a*a+b*b+d*d;
    if(radius<.00000156||radius>.00000196)return false;
    changes.push([i,a,b,d,.000012]);
   }
   line.push(m);
  }
  // Only the connected blue selvage directly under this cord.
  const active=new Set([stripe]);
  let n;
  do{
   n=active.size;
   for(let j=432804;j<434988;j+=3){
    if(active.has(t[j])||active.has(t[j+1])||active.has(t[j+2])){
     active.add(t[j]);active.add(t[j+1]);active.add(t[j+2]);
    }
   }
  }while(active.size!==n);
  if(n!==146)return false;
  for(const i of active){
   if(i<82701||i>83262||!verify(i,false))return false;
   let best=Infinity,X,Y,Z;
   for(let j=0;j<62;j++){
    const a=line[j],b=line[j+1];
    const x=p[3*i]-a[0],y=p[3*i+1]-a[1],z=p[3*i+2]-a[2];
    const u=b[0]-a[0],v=b[1]-a[1],w=b[2]-a[2];
    const t=Math.min(1,Math.max(0,(x*u+y*v+z*w)/(u*u+v*v+w*w)));
    const dx=x-t*u,dy=y-t*v,dz=z-t*w;
    const d=dx*dx+dy*dy+dz*dz;
    if(d<best){best=d;X=dx;Y=dy;Z=dz;}
   }
   if(!(best<.003))return false;
   changes.push([i,X,Y,Z,.00034]);
  }
 }
 if(new Set(changes.map(c=>c[0])).size!==922)return false;
 for(const [i,a,b,d,step]of changes){
  f[4*i+2]=128+Math.round(a/step);f[4*i+3]=128+Math.round(b/step);
  chart[2*i+1]=-64.+32.*d;
 }
 return true;
}
function throwArc(x,y){
 const u=x-5.295,v=y-.676;
 if(v>=0)return .166*(Math.atan2(u,v)+Math.PI*.5);
 if(u<0)return v*1.04+.065*Math.min(0,y-.41);
 const lower=.166*Math.PI+.092;
 if(y>.584)return .166*Math.PI-v;
 return x<5.535?lower+.050*Math.atan2(.584-y,5.535-x):lower+.050*Math.PI*.5+x-5.535;
}
// These evaluated seating panels have no UV layout. Mark just the
// upholstery in the existing empty channel. Leave the other hides,
// book bindings, desk inserts, coasters and textiles alone.
// Four inside-out wooden carvings have irradiance from inside the stock.
// Orient the indexed shells outward, retaining the original UVs and picks.
// Ears, manes, eyes and turned plinths are separate outward components.
// The 900 mm top has a 14 mm quarter-round. Its two flat bevel normals
// used to turn 45 degrees in one pixel. Reconstruct the radial normal
// above the rail, then join the two light samples at each shared seam.
function tableLip63(geo,record){
 if(record.id!==31)return;
 if(record.n!==75518||record.z!==392592||record.area!=='chess')throw Error('Unexpected chess tabletop');
 const a=geo.attributes,p=a.position.array,n=a.normal.array;
 if(!(n instanceof Int8Array))throw Error('Unexpected tabletop normal width');
 const joins=new Map();
 for(let i=0;i<1516;i++){
  const k=i*3,x=p[k]-2.65,y=p[k+1]-.736,z=p[k+2]+6.95;
  if(y<-.00006||Math.max(Math.abs(x),Math.abs(z))<.43594)continue;
  const nx=Math.sign(x)*Math.max(0,Math.abs(x)-.436);
  const nz=Math.sign(z)*Math.max(0,Math.abs(z)-.436);
  const ny=Math.max(0,y),f=127/Math.hypot(nx,ny,nz);
  // At the tangent, the adjacent plane owns the incident light.
  // Between tangents both facets contribute in linear light.
  const weight=ny>.01395?(n[k+1]===127?1:0):ny<.00006?(n[k+1]===0?1:0):1;
  const key=p[k]+','+p[k+1]+','+p[k+2];
  if(!joins.has(key))joins.set(key,[]);
  joins.get(key).push([i,weight]);
  n[k]=Math.round(f*nx);n[k+1]=Math.round(f*ny);n[k+2]=Math.round(f*nz);
 }
 for(const list of joins.values()){
  if(list.length<2)continue;
  let total=list.reduce((sum,m)=>sum+m[1],0);
  if(!total){total=list.length;for(const m of list)m[1]=1;}
  for(const name of ['accessibility','fieldSky','fieldLamp','warmth','bounce']){
   const attr=a[name],values=attr.array,stride=attr.itemSize;
   const square=name==='fieldSky'||name==='fieldLamp'||name==='bounce';
   for(let c=0;c<stride;c++){
    let integrated=0;
    for(const [i,w] of list){
     const v=values[i*stride+c];
     integrated+=w*(square?v*v:v);
    }
    const mean=integrated/total,code=Math.round(square?Math.sqrt(mean):mean);
    for(const [i] of list)values[i*stride+c]=code;
   }
  }
 }
}
function orientKnights55(geo,record){
 if(record.id!==31)return;
 if(record.area!=='chess'||record.n!==75518||record.z!==392592)throw Error('Unexpected carving layout');
 const groups=[[10672,40080,48],[24724,118236,203],[35943,172068,13],[49995,250224,168]];
 const a=geo.attributes,normal=a.normal.array,p=a.position.array,tri=geo.index.array;
 const access=a.accessibility.array,warm=a.warmth.array,keys=a.keys.array,bounce=a.bounce.array;
 const sky=a.fieldSky.array,lamp=a.fieldLamp.array;
 // The shared, cosine-weighted 32 mm visibility integral. Two local heights
 // each sample a 26-direction cube measured from surrounding turned stock.
 const read=x=>Uint8Array.from(atob(x),s=>s.charCodeAt(0));
 const carving=read('kJaceH6Ee3eEam+RPJGNNpBOZVZTX1JCRW5cYUo8PlBF+fv7///++/39/v///////////////////////v//////////2dvP4ebg6u/g7unc39P08eDr6OTu6/r6/fL29vr2+PL59v7+/v////7///////P39vj7+fz///7////////////+/v////n5+Pr5+vv9+f37+Pj2/Pv6+vn4/fn7+vn7//3///v9/P//////////////////////////////////////////////////////////////////////////////////////////9fX0+Pf39/f3+Pf8+/z+/P37+vr6+/7+/v37/f79/v37/LCypMPGvqzBwL/ExaaqlcW2vce7xb+owKW1m7a5pKK+u7bm6Obr7unt8+rx8u/t7vXz8vDw7vHw9vr18/j3+Pj59veakIHMvraysJ7LwP36/f39/fTl8uzq2OngtNHG6fbz5fGLlJttd3p7fYdqcIQ8fo83i0hZTlBUXUxPd2drTTxBVEf////////////////7/Pv7/vv////////////////////////b2dLj6uTs8eXw7N3c0ffy4+vm6u/q+v349vj4+Pb6+Pf49Pj1+//79/z8/v/+//7///7//////////////P/+////////+/n3/f38+/v3/Pz6/fb8/Pv9/f38/fn59fr9+/37+/37///////////////////////////////////////////////////////////////////////////////////////////6+/v4+fn6/Pv6/PX08vn39/b29/j3//7+/v7+/fz7/fz8rKmfw8O6qMG+wMXDsq2fvrnCwsDFxazBpbictbiZp7vCtujv6+nt6vLx8fDv7Oro9PHs7uzq8Oz5+fr19/f39/j19JCNf7mvpbK8ps/E+vL1/fv769Pi597v+PrL49/0/fvt9nITwow9J3JXnYj///////////7+//7+/v3+/Pz6+/n19vn09O3x4+j26vXy5+/s2+fhzN36+/b48PLo6////////v///v////////////39/f////7///////36/Pz+/v79//3//v/+//3+/f3++fz79fjs7v////z/+f30+////////////////////////////v///////////////v7////////+/4N4SIhqp4KRwpwv/in+hf+Pkf6R+/78//////////3//v7//////f3+///////////////N6+je9O/19Pz6zOHT6+P4+P39/fb7+/b8+/z8/Pz4/Pf++/z7+/37///////////////////////////8/f38/v7+/v////Ht8vP3+fv9/pa7tszA19He35nQotzCvuO2qOuk6PTo9+369vb8+Pr+/////////f5aTlB5apiItKb39v/9/////v+6ttvIwMjLt8P+/f////7/8Pnz8vn19Pb28fP/////////////////////////8fD09fP49/v5hoCvlo6VnXmJ3t3q4eHi4eHidV9UmoVzwKjm16PayP///sz++sP8/Mn8/v/N2Orc6vf3+//7/f////////z9/tnh5ZOht+fX4f75+vz+/v3//4lycjg1RlBqVPr//f////////7//+Pj7Obx5vjt+PL+////9fn8/v/////5+fv4/f3//f3////////////////////////3+Pf7/fz++/38vsW4yL3ApqO1wOnu7vD17/j39KLQxP369N2/24hnbjo1RVpyXv/////6/v/+/////+Lq7ufv6v3v+PL2/vr//v7////+///8/f38/fv7+/v///////////////////////////r4+/f49/7+/v2+xbXDv5+gs8Pv7PDs9/T48veYv772+/Lx0Ot9nP/////49+vp4dT////+/v////3+/v7++/n1//779//////////+/////31zmrb7/v///P/////////W5N/n8/z39vv+/vz///////////z9/v7s8fb7ncvV3+rz9fj6/P1AXv//19/+9vn7//////P2p7zn63+wvYd67P3///////v///38/+3n//7///3/79LDzf+46/P+///7z3vf/u7xpvz97P////////////n7//7/9+3//////+3s///9+fz////38v39/P3//v///////v////b////////+///n//z////+/////f/+//////3+//7w///+/e7v+fr+t9fh4Oq3xtifeujg5cz+/v/9+//////////+///4+/z+/P348c7d6uvr9Ni5+f7//svH/s3E/P/HxvfK/tH/+f3+////////7f/+///9/v3///////////////////v+/e38o+7SvtrHvKLn5/rB1O/D4JGnkbhhdGKE3uHr4OHr4enh4eHq3eHd539+pJaKqpe6lp2Wu4CNgKL6+/v4+fv4+fX39fbx8/Hz//////////////////////7/////////////////////8/L49vP59vz09fT78fPz+e/w/vj+///////+//7/urvTy8Pcy+bJysjhtcC00//+///////////5/vf7tracmaeMmXt5iHtgXGtdRf799f/////7//////3///7+/P7//v/9/f/9//38//z/+/v++/72+vb08/fz8O717fXo8uXt5O3t4qDm6PPXtdng7Mu5zdPfu5f79vv2+Pbw9vDz7+bv5u3o2+ja//////7+//79/v79/P//////////////////////////////////////////////+/36/P3+//7////////+/f/9///+9/7+//z7/v3+/Pb+/fz2/v/+/vv++/n2/PXw7fXu/fz6+/3+9fj7+v7x4vT36dX////////////////////9//3////////////////9/f3//////////////////v7/////////////////////////FHkbKj+dRF5yyXXOjdme5Z7l//0v/v7//4T///7+///9/v///vz+/P////////////////////////77/v7//////////////////////////////////+zU5+3y4PL19/T49Pr4/fr9+OHdze/v59v09vL5+/37/f789/r8/fr8/f76/vr8+vz5/Pf8+/X+//z8+f7//P38//r8+v3///////////7///79//3//////////////////////////vz+/v79/v7+/v7///7/7e3y6Nv08fbx5/j3+fbv/Pv69bubusDLybnQttix2LPdquOm5aHRypri7t/T7fLm4PT37Oj2+fPz5fr++PTp/P76+f3//fr+///9/////f////z//P/1/vP+83mf6Yl1XHTLqJtDo8O3G4Dr3+Lr3efd/f379PTl49L4/fjx5+zr7PTP0cTe0vn57uDu9tDaz9bCvr7KsLGQopag9fby+Pb39/f39/T09/fz+Pf39/Dy8PL06+zs7e7y9Onq6Ovy7/Pv8fPv7+zt7/Hu8MPDwMPDw8WapKKluKe1qKbBpcKixsLDxsfFxcfAl72wwre4x8PExcbBwbG0xsSqtL37+vr7+v38/Pz5/P7+/f79/v7++Pr4+vf29vj3+ff2+PT39vf6+fr5+vz9/Pr5+/v7+v/////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////9+fv5+fv9+/39+/v7+/v5+/v6/Pz8/Pv7/f39/fv4+/38+/z9/P39+/v8/f36+Pf8///////////+//7//////v////////////////7+/v7///7///////z+/Pr/////+f32+fPw8fHy8fb07/j4+/bv/fr5/e/x6+bo7Oru7eHa6N7m8vLu8O7x4PHo6t/m4Ob///////////7//v///////////////v///////v7+/Pz8+v////////////////////9VX1dYYF9mNjw7R0RlZ28/OElXUVBPT0RcW2ZXYD08Qk5CP2hbaVttfXxwd3aUiJKG5dvj4dnazPj4+PH009PD7vPr4uru7u703+XQ6tf9+/rv+PvP3c/bxq2xwLzCjJyWpPbx9PHy8/X49vX39vj39Pn5+fry9fL18e/v7vDx8+/t7u3w8fLw8u708/Xu7ejr6Om7wrrCwL/Al6CopLKdtKCjwKHBp8W/vMPGw7/Ev5+turK1wsXFxci/w7S3xsqxuL/7+vr8+vv6/fz8/f37+fv5+/79/v76+/r7/Pr6+Pv5/Pz9+/r7+/j5+Pn39/b49/f19/b3///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////9+/37+/39//79+v3//f36//39/f39/f35+fn5+/v9+Pj4+P38/fz7/f37+fn6+fj5//////////78/vz////////+//////7//////fv7+Pr6///////////////////+///++fLy8vLy8vT28fb2+vbv+vj6+O7y7ejo5+vu8Nzb5eDi8PLq8Ort4+3q6Nvj3uL////////////////////+//////////////////////////////3//f3///////v+/PpRW1lTXFZjNTs8RERZW2k8OkJPU1BQTkVnZ3FfZj09SllIQGhfal9xd3ZsfXqVh46F////3vCAuci37+j+/v/////x+Pz++7bO9PXr+cr7xFD6//9U0vfh9+DA47SMe17p3+jt4O3q4ebem3qgupS8v5inhvv6/Pn4+vf18/H///////////////////////////nz+fr2+vr1+PL27//+//7VttbeyOHiyNK6///////4nLWefJh9XXdAWf7////3+/X69/Sg7eHaz+3m2cv9+fTt///////+//7///////////n9+/7+/P/////+/v7+/f37+Ovh//3//vr++/f//////f///v3///+R/pD//v6fw4WoinB+/3qJ/4eQ/o/9/v////7/////////9fn8/9Tg1uLu4/b2+/39/v79+Pz3+/z5/fz5/P////3////////////+//7///Lt8vf09/j8zNvm65/Qpb7e5aDv6PLn7vjv9fr3/P////9Oc0hri2qGqp7F7v3l++HR++7PuKqF8Pj3+O7s7urx9ezvvUuHv8TCtq68m8Km/Pz+/vj3+PP6+/n7////////////////////////////////+/v7+f39+v37+/36/////////v7//P/5+PP2/e3m6try6ura/////////vz/////TzZnQ1NaNz5qf3mX6/jT7Ork/frLqryE9/n5+fHv8+3y8O7ouYNOvsLEsqa9kcGs+/37/fv5/Pz4+Pj0////////////////////////////////+fv8+Pr5+vn9/fn6//7/////+/f////++fX4++vm59vw6OTa/////////////f/7TjZaPVhmNkFpeoCY'),light=read('skwBAQAAAAAEDgsIX089SyESCA6seB0CAAAAAAAQDQpoV0RTIBEIDbOjeRUAAQAAAA8MCWNSP1siEggLwWsDBAAAAAADDQoHV0c3WSESCA3GwS8IAAAAAAANCghURTVvIBEIC8LAhzAAAwAAAA0KB1hHNmwhEggL5bUiLwAGAAACCQcFVUU1diESCAzq6mlXAAgAAAAIBgVWRTWIIREIDOXlnn0ACwAAAAgGBVdGNIciEggMqSEABAAAAAAHDgwIYlE+KSUUCRSIEBsBAAAAAAYTDwxyYEgVKBYKF6hykkkABAAAARANCmpYQUEnFQoPvzoCFwACAAAJCwkGWUk4NSQTCREAAAAAAAAAAAAAAAAAAAAAAAAAAL2SoIYACwAAAAsJBlxJNlQkEwkO55IlbwALAAAHCAYFWkk4VyUUCQ/pzYaRAAsAAAMGBQNiUDtaJxQJEefRqaAADQAAAAcGBF1KN3EmFAkOsgwLLgADAAAJDQoHXUw5ESgVChaoCkRgAAcAAAsOCwhgTjoTKxcLF7BIkIoACwAACA4LCGJPOi8oFgoSxxgVXwAJAAALCggFWEc2FiYUCRPKHWqZAA0AAA0KBwVYRzUeJxUJFMVjoJ8ADgAACQoIBVpHNDkmFAkR42Y7jgANAAAJCAYEWUg3MygVChLmkI2iAA0AAAoHBQRcSjg3KhYKE+KrqKIADQAABwcFBFxJNk8oFQkRuVIEAwAAAAAHDwwJdWRMRiwYCxOych8DAAAAAAEQDQl9bFRLLRgLELiXcxUAAQAAAA8MCXdmT1QsGAsPzYAIBAAAAAAFDAkHVkY2WyISCQ7R0ToHAAAAAAALCQdVRTVuIRIIDMzLgUMABQAAAAsIBlVEM20iEggM7bkeJQAEAAAECAcFT0AyfSISCQvx7WtNAAcAAAAHBgROPi+RIhIIC+3rn30ACgAAAAcGBE48LZAiEggMsigDCgAAAAAMDwwJdWNLKS8aDBmbHiUHAAAAAAkRDgp8alAgMBoMGa9qizYAAwAAAQ8MCXlnTj0wGgwTzUEDHAACAAAOCwgGWEg4OiUUChMAAAAAAAAAAAAAAAAAAAAAAAAAAM6ZoI0ADAAAAQkHBFZFM18lFAkP8JUiYwAKAAAMCAYFVUU2YSYVCg/z3IiQAA0AAAQFBANbSjhvKRYKD/HWqZkADAAAAAUEA1NAMHwmFAkNvhIVLgADAAANDQoHZ1ZAFC4ZDBu1ElJJAAUAAA0NCgdsWkMXMhsMG7tElG4ACQAACQwJBmpYQTAvGQsW2h0ZbQAKAAAPCQcFVUQ0HSgVChXfI3WWAA0AAA8IBQRUQjEmKRYKFdhoppwADgAACggGBFVCMEMoFQkR72M2igAMAAAOBwYEU0M0OygVChLyjJKVAAwAAA0FBANVQzJEKhYKEe+vq5oADQAABgUEA1NAL1soFQkPs1gBAgAAAAAEEA4KaVhEUCITCQutfx4CAAAAAAAQDgpvX0tZIRIICrahjBAAAAAAAA4MCWlYRGIiEggJwnQDBgAAAAAEDgsIYE8+XyITCQvIyDEIAAAAAAAMCgdbSzx1IRIICMW+nSkAAgAAAAsJB11MO3IhEggJ5r8mOgAFAAADCQcFW0o4eyESCArs8HFaAAcAAAAHBgRaSTeNIREICefmq3kACAAAAAcGBFpINYwiEggKqC4BBgAAAAAGEQ0KblxFLyUUCRCJEiABAAAAAAUTDwt7aU8YKBYKEqttqD0AAgAAAQ8MCW5cRUgmFQkMvUUDHAABAAAJDgsIY1E+OyUUCQ8AAAAAAAAAAAAAAAAAAAAAAAAAAMKOvH8ACAAAAAoIBl1LOVwkEwgM6J0udwAIAAAGCQcFYlA8XCUUCQzq0YyRAAgAAAIGBQNnVT9dJhQJDenPuKEACgAAAAYFA15LN3YmFAkMsBITOwADAAAHDwsIZlQ/FigVChKoCVtmAAUAAAkPDAhmVD4XKhcLE7JDq4sACAAABg0KB2VSPTQoFQoOxR8fbQAHAAAJDAoHYE46GicVChHKHISfAAoAAAsLCAZdSzciJxUJEchcu6MACgAABwoIBVxJNj8mFAkO4m9LlAAKAAAHCQcFYE47NygVCg/mkaGjAAoAAAgHBQRhTjo7KhYKD+OluKUACgAABQcFBF1KNlQoFQkOu1cDAgAAAAAHEA0Kd2dQSCkXChK3dR4CAAAAAAEQDQqAcVtKKhcKD76aghEAAQAAAA4MCXdoUlgpFgoOy4sHBAAAAAAFDAoHW0s6XSITCQzT2DoGAAAAAAAKCAZbTT1xIRIICs/KmTgAAwAAAAkHBVhIN3IhEggK7cEfJQAEAAAFCAcFVEQ1fyISCQv083RLAAYAAAAHBQRQQDKUIhIICvDstXkACAAAAAYFA049LpQhEQgKsyoCCAAAAAANDwwJd2VNJy4ZCxukHCgGAAAAAAkRDgp/blQbLhkLGrZmmDYAAgAAAQ4LCHppUj4uGQsSykgDIwACAAAODAoHXUw6OyYVCRMAAAAAAAAAAAAAAAAAAAAAAAAAANOWwIwACQAAAAgGBFhHNmQlEwkM8ZsqbgAJAAAMCAYFWEg3YycVCg/136aSAAoAAAQEAwJfTzxvKhYKEPPTw5wACgAAAAUDAlE/L38lEwkMwBIZOwAEAAANDQoHZVM+FC4ZCxu5DlxPAAUAAA0NCgdqV0AXMRsMG8JBqHQACAAACAsJBmhWQDMtGAsU1yEmewAJAAAOCwgGWEY0HigWChThIJCaAAoAAA8IBgRVQzEnKhYKE9tlxp4ACgAACAgFBFZEMkcnFQkP72VEkgAKAAAOCAYFVkU0OykWChL0jKuYAAoAAA0FBANVQzJFKhYKEfKtxZwACgAABQUEAlI/Ll0oFQkOskQBAQAAAAAACwkGOCofVBQKBAWoYhcBAAAAAAAMCQc0JRlSEggDBbCXghMAAAAAAAwJBjMkGVgTCQQFx2kEAwAAAAAACAYFOiwibBULBAbKuigFAAAAAAAIBgQ1Jht5FAoEBsXDkSIAAgAAAAkHBTQkGXEUCgQG46gkKAAFAAAABgQDPC8lfhcMBQfm4m5MAAcAAAAFBAI4KyCKFwsFB+Lgs3UACQAAAAYFAzgpHYcYDAUIqSMBBQAAAAABDgsIOy0jNRULBQaIDSQCAAAAAAERDgsyIxgXEAgDBKhtsU0AAwAAAA4LCDkqH0AVCwUFwEcCFAABAAABCgcFPjEnTBcMBQYAAAAAAAAAAAAAAAAAAAAAAAAAAL2es3cABwAAAAoIBjorH1oXDAUG55EwbwAKAAABBgQDQTQpYhwPBwjpyaCQAAoAAAEFAwI8LiJeGw4GCOjPyqMADAAAAAcFBEAwI3IeDwcJsxAbPgAEAAABDgsIQTMoGxoOBgisDXlxAAcAAAIQDQpAMygaGw4GCLNNxZQACQAAAQ4MCUEzKDIaDgYHwiYjZwAIAAABCwkHQjUqIxwPBwjGJaCgAAsAAAEMCgdGNysiHhAHCcJxwp4ACwAAAQwJB0I0KDwcDwcI5HValwALAAACCAYFRTcrPiARCArqnLymAAwAAAIIBgVIOCs+IxIICuazz6YADAAAAQgGBUc3KVQiEQgKvUoDAwAAAAADCQcFPi0hVxUKBAe1YRwDAAAAAAAKBwU9Kx1TFAkEBruQdxQAAQAAAAoHBTspHF0UCgQG2ncFBAAAAAABBwUDPjEmehYLBQfgyi4EAAAAAAAHBAM6Kh6JFgsEB9fJjikAAgAAAAcFAzkoG4IWCwQH8KsbIwAEAAABBQMCQTQpihoOBgny6W9NAAYAAAAEAwI+LySZGw0GCe7ntXgACQAAAAUEAj0tIJYbDQYJsioEDQAAAAAHDAkHPi4iNhYLBQmbGywMAAAAAAQOCwg6KR0lFAoEB69ooUQAAwAAAQwJBj0sH0EWCwQG0VIDHgADAAADBwUEQDMpWhgNBggAAAAAAAAAAAAAAAAAAAAAAAAAAMmjp3QABwAAAAgGBDsrHmgYDAUH8Y0lXgAKAAAFBAMCRzkubR8QBwr03KegAAwAAAIDAgJGNil2IREICu/RyKUADAAAAAYEA0U0JYEhEAcKuRogPwAEAAAHDQoIPzElHxgNBgqyFmtiAAcAAAcODAk+LyQaGQ0GCrdHsoEACQAABA0KCD4vIjIZDQUIzi8rfQAKAAADCQcFPzIoLRsOBgnRMJ+hAAwAAAQJBwU/MSYlHA8HCst1tZoADAAAAgkHBT0uI0MbDgYI7nBOmwAMAAAFBgUESzwwRyMSCAzxoLioAAwAAAYHBQROPS9LJRQJDeyyzKkADAAABAcGBEo5Kl4jEggLsEsBAQAAAAAADAoHNykeThMKBAWnYhYBAAAAAAANCgc2JhpTEgkEBbKUeRAAAAAAAAsJBjkoG2AUCgQFxW8EBAAAAAAACQcFOSshZxUKBAbKuSgFAAAAAAAIBgQ2Jxt6FQoEBsi5iyAAAQAAAAgGBDgoG3oVCgQG4q8lNAAFAAABBgQDOy4kehgMBQfm5G5SAAYAAAAFBAI5KyCLFwsFB+Pdp3kABwAAAAYEAzoqHo0YDAUHqC0BBwAAAAABDw0KOiwiLxULBQaJDxwCAAAAAQESDws1JRoYEggDBKttoEQAAgABAA0KCD0tIUoXCwUFvU4CGgABAAABCwkGPTAmRxcMBgcAAAAAAAAAAAAAAAAAAAAAAAAAAMGcqXgABQABAAkHBT4uIWUYDAUG6JkygAAJAAACBgUEQTQpYB0PBwnqypSaAAgAAQEFAwI9LiNfGw4GCOnKuK0ACgABAAYFA0ExI3keDwcIsxgRSgAEAAEBDwwJQjUqGRsOBwitDV55AAYAAgEQDQpDNSobHA8HCLVKrZoABwACAQ0LCEU1KDgcDgYHwi4ZdgAHAAECDAoHRDYrIhwPBwnIJYWtAAkAAgIMCghJOi4kIBEICcRusaoACQACAQsJBkY2KUIeDwcI5n1RowAKAAECCAcFSDouPiISCArsnqWwAAoAAQIHBgRKOi1BJBMICuevuLMACgACAQgGBEg3KlkiEggKv1ADAwAAAAACCgcFPS0gVhQKBAa5YhkCAAAAAAAKBwU+Kx1REwkEBcKTeRIAAAAAAAkHBT4rHWIUCgQF2H0FBAAAAAABBwUDPi8kdhYLBQfgzC8DAAAAAAAHBAM8Kx6IFgsEB9vDkSYAAgAAAAYEAzwqHYkWCwQG8bIbJgAEAAACBQMCQTMoiBsOBgn073ROAAUAAAAEAwI+LyOZGg0GCfHouoMACAAAAAQDAj4tIJobDQYIsysDCgAAAAAGDQsIPCwhMRUKBAijGSgKAAAAAAQPDAk5KBwfEwkEBrZmnkYAAwABAQwJBj4sH0MWCwQGz1UEMgADAAAEBwYEPzIoVhgNBggAAAAAAAAAAAAAAAAAAAAAAAAAAM+hq38ABgABAAcFBD4tIHAYDAUG8pIngAAJAAAFBQMCSDkubCARCAr14aqqAAsAAQIDAgJHNil1IREICvLRzLgACwABAAUEA0U0JoUgEAcJuxobTAAEAAEGDQsIPjAlHRkNBgq3EmVqAAYAAQYPDAk9LiMZGQ0GCb5JsY0ACQABBAwKBz8wIzUZDQYIzDMnlAAKAAEFCQcFPzIoKxsOBwnTL5S3AAsAAgUKCAZBMyglHQ8HCs50r6sACwACAwkHBUAxJUccDgYI7nJOtAALAAEGBwUETD0xRiMTCQz0pLm6AAsAAQYHBQRPPjBLJhQJDO+xzLwACwACAwcFBEs6LGAkEggL');
 const value=new Float32Array(20);
 if(carving.length!==4284||light.length!==4320||!(normal instanceof Int8Array))throw Error('Carving source changed');
 for(let g=0;g<4;g++){
  const [first,start,seed]=groups[g];
  for(let i=start;i<start+25704;i+=3){
   const v=tri[i+2];tri[i+2]=tri[i+1];tri[i+1]=v;
  }
  for(let j=0;j<4284;j++){
   const i=first+j,t=i*3,w=i*4;
   if(a.finish.array[w+3]!==seed||a.pigment.array[w+3]!==2)throw Error('Carved component mismatch');
   const nx=normal[t]=-normal[t],ny=normal[t+1]=-normal[t+1],nz=normal[t+2]=-normal[t+2];
   const s=Math.max(1,Math.abs(nx),Math.abs(ny),Math.abs(nz));
   const x=nx/s+1,y=ny/s+1,z=nz/s+1;
   const u=Math.min(1,x|0),v=Math.min(1,y|0),b=Math.min(1,z|0);
   const dx=x-u,dy=y-v,dz=z-b;
   const k=g*54+u+3*v+9*b;
   const h=Math.max(0,Math.min(1,(p[t+1]-.794)/.050));
   const open=carving[j]/255;
   value.fill(0);
   for(let d=0;d<8;d++){
    const q=(d&1?dx:1-dx)*(d&2?dy:1-dy)*(d&4?dz:1-dz);
    if(q===0)continue;
    const bin=20*(k+(d&1)+(d&2?3:0)+(d&4?9:0));
    for(let l=0;l<20;l++){
     const a=light[bin+l];value[l]+=q*(a+h*(light[bin+540+l]-a));
    }
   }
   const short=.43+.57*open,window=.21+.79*open,blur=.72+.28*open;
   access[w]=Math.round(short*value[0]);
   for(let l=1;l<4;l++)access[w+l]=Math.round(window*value[l]);
   warm[i]=Math.round(window*value[4]);
   keys[i*2]=16*Math.round(window*value[5])+Math.round(window*value[6]);
   keys[i*2+1]=16*Math.round(window*value[7])+Math.round(window*value[8]);
   for(let l=0;l<3;l++)bounce[t+l]=Math.round(blur*value[l+9]);
   if(sky[w+3]!==255){
    for(let l=0;l<4;l++){
     sky[w+l]=Math.round((l===3?Math.sqrt(window):blur)*value[l+12]);
     lamp[w+l]=Math.round(blur*value[l+16]);
    }
   }
  }
 }
}
function seatingFinish(geo,record){
 if(record.tex!=='body')return;
 const seating=/^(?:seat[01]0|study10|chess|north(?:0[12]|1[12]|2[12]))$/.test(record.area);
 const throwOverArm=record.area==='north11';
 if(!seating&&!throwOverArm)return;
 const {pigment,finish,position,uv}=geo.attributes;
 for(let i=0;i<position.count;i++){
  const k=pigment.array[i*4+3];
  if(k!==4&&k!==5)continue;
  const y=position.array[3*i+1],r=finish.array[4*i];
  if(seating&&k===4&&y>.09&&y<1.2&&r!==140&&r!==145)uv.array[2*i]=-1;
  if(throwOverArm&&k===5&&y>.18&&position.array[3*i+2]<-7.04){
   uv.array[2*i]=-4+throwArc(position.array[3*i],y);
   uv.array[2*i+1]=-position.array[3*i+2];
  }
 }
}
// Recover the original blade coordinates from the evaluated mesh order. The
// UV stream is empty on this family. Encode age in the integer part of the
// first component, keeping the pre-existing finish and light fields intact.
const growth41={"1":[[82989,80,1],[83096,80,1],[83203,80,1],[83342,80,1],[83449,80,1],[83556,80,1],[83687,80,1],[83794,80,1],[83941,80,1],[84048,80,1],[84155,80,1],[84262,80,1],[84409,80,1],[84516,80,1],[84623,80,1],[84730,80,1],[84837,80,1],[84929,80,1],[85021,80,1],[85113,80,1],[142026,99,"anOdeg=="],[142947,99,"GWp9kA=="],[143868,99,"G4+Bpg=="],[144789,99,"L1dubw=="],[145710,99,"O0ikyA=="],[146601,99,"TY2O"],[152313,40,"Ly8vLy8vLy8vLy8vLy8vLy8vLy8vLy8v",[679,756,839]],[153384,40,"ZWVlZWVlZWVlZWVlZWVlZWVlZWVlZQ=="],[154378,40,"oaGhoaGhoaGhoaGhoaGhoaGhoaGhoQ=="],[155372,40,"jIyMjIyMjIyMjIyMjIyMjIyMjIw=",[676,799]],[156284,40,"Ly8vLy8vLy8vLy8vLy8vLy8vLy8vLy8v"],[157358,40,"JSUlJSUlJSUlJSUlJSUlJSUlJSUlJSUl",[679,959]],[158430,40,"ampqampqampqampqampqampqampqag=="],[159424,40,"Xl5eXl5eXl5eXl5eXl5eXl5eXl4="],[160338,40,"YmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJi"],[161412,40,"t7e3t7e3t7e3t7e3t7e3t7e3t7e3t7e3"],[162486,40,"29vb29vb29vb29vb29vb29vb29vb29vb29vb2w=="],[163720,40,"qKioqKioqKioqKioqKioqKioqKioqKioqKg="],[170140,40,"VlZWVlZWVlZWVlZWVlZWVlZWVlY=",[799]],[171053,40,"QEBAQEBAQEBAQEBAQEBAQEBAQEBAQA==",[636]],[172046,40,"mZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZ"],[173120,40,"T09PT09PT09PT09PT09PT09PT09PT09P"],[174194,40,"RUVFRUVFRUVFRUVFRUVFRUVFRUVFRQ=="],[175188,40,"qqqqqqqqqqqqqqqqqqqqqqqqqqo=",[199]],[176101,40,"YmJiYmJiYmJiYmJiYmJiYmJiYmI=",[679]],[177014,40,"Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs="],[177928,40,"qqqqqqqqqqqqqqqqqqqqqqqqqqqqqg=="],[178922,40,"Tk5OTk5OTk5OTk5OTk5OTk5OTk4="],[179836,40,"ysrKysrKysrKysrKysrKysrKysrKysrK"],[180910,40,"paWlpaWlpaWlpaWlpaWlpaWlpaWlpQ=="],[181904,40,"qKioqKioqKioqKioqKioqKioqKioqA=="]],"3":[[59350,40,"enp6enp6enp6enp6enp6enp6enp6enp6"],[60424,40,"hoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaG",[439,876,959]],[61495,40,"nZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnQ==",[836]],[62488,40,"hISEhISEhISEhISEhISEhISEhISEhISE",[796,916,959]],[63559,40,"ZmZmZmZmZmZmZmZmZmZmZmZmZmZmZg=="],[64553,40,"WVlZWVlZWVlZWVlZWVlZWVlZWVlZWQ=="],[65547,40,"nJycnJycnJycnJycnJycnJycnJycnJyc"],[66621,40,"oKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCg"],[67695,40,"gYGBgYGBgYGBgYGBgYGBgYGBgYGBgQ=="],[68689,40,"MTExMTExMTExMTExMTExMTExMTExMTEx"],[69763,40,"d3d3d3d3d3d3d3d3d3d3d3d3d3c="],[70677,40,"zs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs4="],[71831,40,"urq6urq6urq6urq6urq6urq6urq6urq6"],[72905,40,"qKioqKioqKioqKioqKioqKioqKioqKioqKg="],[79746,99,"V2Belg=="],[80667,99,"b1uAkA=="],[81588,99,"a4RNhA=="],[82509,99,"M4+Org=="],[83430,99,"GS2UwA=="],[84321,99,"PDNr"],[90122,99,"NjWdxw=="],[91043,99,"Rj1lkg=="],[91964,99,"ZXGcnw=="],[92885,99,"LXp3dg=="],[93806,99,"K1NUug=="],[94697,99,"NG9N"]],"4":[[16375,40,"n5+fn5+fn5+fn5+fn5+fn5+fn5+fn5+f",[279]],[17448,40,"jIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyM"],[18522,40,"nZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ0=",[199,596]],[19434,40,"g4ODg4ODg4ODg4ODg4ODg4ODg4ODgw==",[439]],[20427,40,"MTExMTExMTExMTExMTExMTExMTE="],[21341,40,"dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0",[916]],[22414,40,"bW1tbW1tbW1tbW1tbW1tbW1tbW1tbQ=="],[23408,40,"nJycnJycnJycnJycnJycnJycnJw="],[24322,40,"QUFBQUFBQUFBQUFBQUFBQUFBQUE="],[25236,40,"QUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFB"],[26310,40,"S0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tL"],[27384,40,"rKysrKysrKysrKysrKysrKysrKysrKysrKw="],[28538,40,"ra2tra2tra2tra2tra2tra2tra2tra2tra0="],[29692,40,"3t7e3t7e3t7e3t7e3t7e3t7e3t7e3t7e3t7e3g=="]],"5":[[16720,99,"EUWjkg=="],[17641,99,"YzNgcA=="],[18562,99,"Q0mpsg=="],[19483,99,"GoV1iA=="],[20404,99,"G1GRrw=="],[21295,99,"HkOd"]],"21":[[48535,70,17],[49785,70,17],[51035,70,17],[52285,70,17],[53535,70,17],[54785,70,17],[56035,70,17],[57285,70,17],[58535,70,17],[59785,70,17],[62024,70,17],[63274,70,17],[64524,70,17],[65774,70,17],[67024,70,17],[68274,70,17],[69524,70,17],[70774,70,17],[72024,70,17],[73274,70,17],[112310,99,"YDFsgw=="],[113231,99,"MYp8ow=="],[114152,99,"T0Bfmw=="],[115073,99,"OXCdxw=="],[115994,99,"akOsmQ=="],[116885,99,"LWNh"]],"23":[[17893,40,"jo6Ojo6Ojo6Ojo6Ojo6Ojo6Ojo6Ojg==",[516]],[18886,40,"l5eXl5eXl5eXl5eXl5eXl5eXl5eXl5eX",[636,836]],[19958,40,"T09PT09PT09PT09PT09PT09PT08=",[596]],[20871,40,"n5+fn5+fn5+fn5+fn5+fn5+fn58="],[21785,40,"mZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZ",[39,319,359,799,836]],[22854,40,"Z2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2c=",[516]],[23767,40,"MTExMTExMTExMTExMTExMTExMTExMTEx"],[24841,40,"pqampqampqampqampqampqampqampqam",[519]],[25914,40,"q6urq6urq6urq6urq6urq6urq6s="],[26828,40,"WVlZWVlZWVlZWVlZWVlZWVlZWVlZWQ==",[39]],[27821,40,"2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dk="],[28975,40,"p6enp6enp6enp6enp6enp6enp6enpw=="],[29969,40,"sLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCw"]],"27":[[69845,80,1],[69952,80,1],[70059,80,1],[70198,80,1],[70305,80,1],[70412,80,1],[70543,80,1],[70650,80,1],[70797,80,1],[70904,80,1],[71011,80,1],[71118,80,1],[71265,80,1],[71372,80,1],[71479,80,1],[71586,80,1],[71693,80,1],[71785,80,1],[71877,80,1],[71969,80,1],[86776,70,17],[88026,70,17],[89276,70,17],[90526,70,17],[91776,70,17],[93026,70,17],[94276,70,17],[95526,70,17],[96776,70,17],[98026,70,17]],"33":[[169493,80,1],[169600,80,1],[169707,80,1],[169846,80,1],[169953,80,1],[170060,80,1],[170191,80,1],[170298,80,1],[170445,80,1],[170552,80,1],[170659,80,1],[170766,80,1],[170913,80,1],[171020,80,1],[171127,80,1],[171234,80,1],[171341,80,1],[171433,80,1],[171525,80,1],[171617,80,1]]};
function leafCharts41(geo,batch){
 const recipes=growth41[batch.id];
 if(!recipes)return;
 const {uv,finish,pigment}=geo.attributes,chart=uv.array,ink=pigment.array;
 const longitudinal=[0,.036,.105,.206,.331,.472,.622,.75,.859,.948,1];
 const width=[-1,-.69,-.32,-.07,0,.07,.32,.69,1],pinna=[-1,-.20,0,.20,1];
 for(const [start,step,entry,gaps] of recipes){
  let index=start;
  const set=(a,u,v,age)=>{
   const i=index+a;
   if(ink[4*i+3]!==7||chart[2*i]!==0.||chart[2*i+1]!==0.)throw Error('Unexpected shelf plant chart');
   chart[2*i]=age*2+.5+u;chart[2*i+1]=v;
  };
  if(step<90&&step!==40){
   // The earlier south and entrance specimens have two complete faces and
   // a narrow return edge. Carry the same midrib onto their undersides.
   const fern=step===70,h=fern?6:7;
   for(let j=0;j<entry;j++,index+=step){
    const rough=finish.array[index*4],age=fern?rough===135?72:rough===142?132:174:rough===107?94:rough===120?171:126;
    const pair=(r,k,l,m=0)=>{
     for(let s=0;s<5;s++){
      set(k[s]+m,r/h,s*.5-1,age);
      set(l[s]+m,r/h,s*.5-1,age);
     }
    };
    if(fern){
     pair(0,[0,6,10,14,66],[3,8,12,16,67]);
     pair(1,[2,1,7,11,15],[4,5,9,13,17]);
    }else{
     pair(0,[0,1,8,12,16],[4,7,11,15,19]);
     pair(1,[3,2,9,13,17],[5,6,10,14,18]);
    }
    for(let r=2;r<h;r++)pair(r,[1,0,4,6,8],[2,3,5,7,9],10*r-(fern?2:0));
    pair(h,[fern?10:8,0,2,4,6],[fern?11:9,1,3,5,7],step-10-(fern?2:0));
   }
   continue;
  }
  // West blades follow two mirrored fern windings and one pothos winding.
  // Skip only the 35 merged, sub-millimetre points at the tips of pinnae.
  const ages=atob(entry),fern=step===40,w=fern?5:9,h=fern?7:10;
  let slot=0,lost=0;
  for(let j=0;j<ages.length;j++){
   const age=ages.charCodeAt(j),rev=fern&&!(j%2);
   const point=(r,s)=>{
    if(gaps&&slot===gaps[lost]){lost++;slot++;return;}
    set(0,fern?r/7:longitudinal[r],fern?pinna[s]:width[s],age);
    index++;slot++;
   };
   point(0,+rev);point(1,+rev);point(1,+!rev);point(0,+!rev);
   for(let s=2;s<w;s++){point(rev?0:1,s);point(rev?1:0,s);}
   for(let r=2;r<=h;r++){
    point(r,+rev);point(r,+!rev);
    for(let s=2;s<w;s++)point(r,s);
   }
  }
 }
}

// The GLTF seating swatches originally used 400 mm repeats. Recover the
// discontinuous UVs at the roll ends without disturbing a single light sample.
// Map a front cut to the stock from which it was made. The eight doors use
// separate stiles and rails. The grain changes direction at the mitres.
function doors61(geo,record,stock){
 if(!stock||record.tex!=='body'||record.group!=='static')return false;
 const sets={1:['west0',184814],3:['west2',95179],4:['west3',31022],5:['west1',21777]};
 const s=sets[record.id];if(!s||record.area!==s[0]||record.n!==s[1])return false;
 const {pigment,position,uv}=geo.attributes,k=pigment.array,p=position.array;
 // A dedicated material can reuse the existing original sampler only on
 // these batches with no other printed surfaces.
 for(let i=3;i<k.length;i+=4)if(k[i]>7)return false;
 const centres=[.785,1.345,2.06,2.62,5.885,6.445,7.16,7.72];
 let n=0;
 for(let i=0;i<position.count;i++){
  if(k[4*i+3]!==2)continue;
  const x=p[i*3],h=p[i*3+1],y=-p[i*3+2];
  if(x<.35875||x>.382||h<.2415||h>.588)continue;
  for(let j=0;j<8;j++){
   const local=y-centres[j];
   if(Math.abs(local)>.2772)continue;
   // Earlier carcase door, behind the applied mouldings.
   const f=geo.attributes.finish.array;
   if(f[i*4+2]===2&&f[i*4+3]===202-28*j)continue;
   uv.setXY(i,-11+((j%4)+.5+local/.60)/4,(Math.floor(j/4)+.5+(h-.41475)/.375)/2);
   n++;break;
  }
 }
 // Two posts and five moulded lips, cut from the same solid walnut
 // as the lower joinery. Keep the uninterrupted coordinates through
 // the coves. Split the long charts after evaluating their footprint.
 if(record.id===1){
  const f=geo.attributes.finish.array;
  const west68=(a,b,u,span,along,length,start,rows,section,stock)=>{
   if(f[4*a+3]!==stock||f[4*b-1]!==stock)return;
   const post=section!==2,repeat=section===0?3:section===1?2:1;
   for(let j=a;j<b;j++){
    const y=-p[3*j+2],h=p[3*j+1];
    const s=Math.max(.00001,Math.min(.99999,((post?y:h)-u)/span));
    const t=Math.max(0,Math.min(1,((post?h:y)-along)/length));
    uv.setXY(j,-16.-4*section+s*repeat,(start+4+(rows-8)*t)/640);
   }
  };
  west68(120813,123716,1.626,.153,.662,2.228,0,212,0,88);
  west68(115141,117212,.415,.089,.662,2.338,0,320,1,54);
  const lips=[95621,96274,96927,97579,98231,98876];
  for(let i=0;i<5;i++)west68(lips[i],lips[i+1],.9825+.39*i,.035,.5042,1.1216,128*i,128,2,140-28*i);
 }
 return n>0;
}
// The study kilim has 1,398 cotton ends on each side, of radius 0.79 mm.
// Integrate premultiplied pigment and coverage together, following the
// measured sag of the yarn bundles. Retain the original 3D overcast knots.
async function cotton71(){
 const data=await packedBytes('warp69.bin');
 if(data.length!==2*(128*4096*2+513*17))throw Error('Cotton field dimensions');
 return data;
}
function edge71(source,record,bytes,material){
 if(!bytes||record.n!==31104||record.z!==146676)return;
 const west=record.id===49;
 if(west?record.area!=='threads01':record.id!==51||record.area!=='threads21')return;
 const attrs=source.attributes,indices=source.index.array,marks=attrs.finish.array;
 const hues=west?[52,108,164,220]:[55,111,167,254];
 const loose=i=>hues.includes(marks[4*i+3]);
 let count=0;
 for(let i=0;i<indices.length;i+=3)if(loose(indices[i]))count++;
 if(count!==27456)return;
 const nx=16,ny=512,row=nx+1,total=row*(ny+1),base=west?0:128*4096*2+total;
 const c=Math.cos(.035),s=Math.sin(.035),span=2.78528;
 const geo=new THREE.BufferGeometry(),fields={},tris=new Uint16Array(nx*ny*6);
 for(const [key,a]of Object.entries(attrs)){
  if(key==='normal')continue; // Accumulate triangle normals in float.
  const attr=new THREE.BufferAttribute(new a.array.constructor(a.itemSize*total),a.itemSize,a.normalized);
  geo.setAttribute(key,attr);fields[key]=attr.array;
 }
 // Carry the existing bake. Integrate the incident sky, fire and lamp
 // measurements over 43.5 mm of cotton, away from the shaded underside.
 // For the packed visibility pairs, average each nibble independently.
 const names=['keys','fieldSky','fieldLamp','accessibility','warmth','bounce'];
 const columns=64,bands=Array.from({length:columns+1},()=>new Float32Array(21));
 for(let i=0;i<record.n;i++){
  if(!loose(i)||attrs.normal.getY(i)<.16)continue;
  const x=attrs.position.getX(i)-4,z=attrs.position.getZ(i)+3.87;
  const v=Math.min(columns-.0001,Math.max(0,columns*(.5+(s*x-c*z)/span))),j=Math.floor(v);
  for(let a=j;a<=j+1;a++){
   const weight=(1.-Math.abs(v-a))*attrs.normal.getY(i);
   const group=bands[a];group[0]+=weight;
   let t=1;
   for(const key of names){
    const {array,itemSize}=attrs[key];
    for(let k=0;k<itemSize;k++){
     const value=array[itemSize*i+k];
     if(key==='keys'){group[t++]+=weight*(value>>4);group[t++]+=weight*(value&15);}
     else group[t++]+=value*weight;
    }
   }
  }
 }
 if(bands.some(b=>b[0]<.0001))return;
 for(const b of bands)for(let i=1;i<b.length;i++)b[i]/=b[0];
 const {position,uv}=geo.attributes;
 let q=0;
 for(let j=0;j<=ny;j++){
  const r=Math.min(columns-1,j>>3),t=j/8-r;
  const at=k=>Math.round((1.-t)*bands[r][k]+t*bands[r+1][k]);
  for(let i=0;i<=nx;i++){
   const a=j*row+i,x=(west?-1:1)*(1.875+.0896*i/nx),y=span*(j/ny-.5);
   const h=.009+bytes[base+128*4096*2+a]/16200;
   position.setXYZ(a,4+c*x+s*y,h,-3.87+s*x-c*y);
   uv.setXY(a,i/nx,j/ny);
   fields.pigment.set([174,151,122,5],4*a);
   fields.finish.set([219,0,7,0],4*a);
   let l=1;
   for(const key of names){
    const sz=attrs[key].itemSize;
    for(let k=0;k<sz;k++){
     fields[key][a*sz+k]=key==='keys'?16*at(l++)+at(l++):at(l++);
    }
   }
   if(i===nx||j===ny)continue;
   const b=a+1,d=a+row,e=d+1;
   tris[q++]=a;tris[q++]=west?d:b;tris[q++]=e;
   tris[q++]=a;tris[q++]=e;tris[q++]=west?b:d;
  }
 }
 geo.setIndex(new THREE.BufferAttribute(tris,1));geo.computeVertexNormals();
 geo.computeBoundingBox();geo.computeBoundingSphere();
 const tex=new THREE.DataTexture(bytes.subarray(base,base+128*4096*2),128,4096,THREE.RGFormat);
 tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;
 tex.generateMipmaps=true;tex.anisotropy=8;tex.needsUpdate=true;
 const mat=material(west?'warpWest':'warpEast');
 mat.transparent=true;mat.depthWrite=false;mat.forceSinglePass=true;
 mat.uniforms.kilims.value=tex;
 const edge=new THREE.Mesh(geo,mat);
 edge.name=west?'Study kilim / hearth fringe':'Study kilim / gallery fringe';
 // Only retire the sparse old spans after the replacement is ready.
 for(let i=0;i<indices.length;i+=3){
  if(loose(indices[i]))indices[i]=indices[i+1]=indices[i+2]=0;
 }
 return edge;
}
async function grain61(){
 // The original 2048 x 640 R8 is first, then three narrow cuts.
 // Build the lower door levels before putting new grain in the gaps.
 const data68=await packedBytes('grain68.bin');
 const size68=2048*640;
 if(data68.length!==size68+84*640)throw Error('West walnut dimensions');
 const raw=data68.slice(0,size68);
 const tex=new THREE.DataTexture(raw,2048,640,THREE.RedFormat);
 let a68=raw,w68=2048,h68=640;
 for(;;){
  tex.mipmaps.push({data:a68,width:w68,height:h68});
  if(w68===1&&h68===1)break;
  const w=Math.max(1,w68>>1),h=Math.max(1,h68>>1),q=new Uint8Array(w*h);
  for(let y=0;y<h;y++){
   const pos=(y+.5)*h68/h-.5,j=Math.floor(pos),t=pos-j;
   let a=j*w68,b=Math.min(j+1,h68-1)*w68;
   for(let x=0;x<w;x++,a+=2,b+=2){
    q[y*w+x]=Math.round(.5*((1-t)*(a68[a]+a68[a+1])+t*(a68[b]+a68[b+1])));
   }
  }
  w68=w;h68=h;a68=q;
 }
 // Keep the three strips separate through the 4 mm filtering range.
 // The wider levels keep the eight old panels and nothing else.
 for(let level=0;level<3;level++){
  const {width,height,data}=tex.mipmaps[level],step=1<<level,half=[14,6,2][level];
  for(let cut=0;cut<3;cut++)for(let y=0;y<height;y++)for(let x=-half;x<half;x++){
   let v=0,start=size68+28*cut+14+(84*y+x)*step;
   for(let i=0;i<step;i++)for(let j=0;j<step;j++)v+=data68[start+i*84+j];
   data[y*width+(cut+1)*(512>>level)+x]=Math.round(v/(step*step));
  }
 }
 tex.minFilter=THREE.LinearMipmapLinearFilter;
 tex.magFilter=THREE.LinearFilter;
 tex.generateMipmaps=false;
 tex.anisotropy=4;
 tex.name='West cabinets · cut surfaces';
 tex.needsUpdate=true;
 return tex;
}
// Three raised fields over the mantel. The lower panel is behind
// the painting. Only its top moulding, shoulder and rail are visible.
function panels63(geo,record,img){
 if(!img||record.tex!=='body'||record.group!=='static')return false;
 const {id,area,n}=record;
 const cuts=id===21&&area==='upper00'&&n===117367?[[97146,101186]]:
   id===22&&area==='upper01'&&n===55092?[[17262,17690],[19247,20732],[22532,34525]]:null;
 if(!cuts)return false;
 const {pigment,position,uv}=geo.attributes;
 const color=pigment.array,points=position.array;
 for(let j=3;j<color.length;j+=4)if(color[j]>7)return false;
 // Ignore the extra beads, reading light and vertical separators.
 for(const [a,b] of cuts)for(let j=a;j<b;j++){
  if(color[4*j+3]!==2||points[3*j]>.222||points[3*j+1]<3.224||
     Math.abs(points[3*j+2]+4.26)>1.163)return false;
 }
 for(const [a,b] of cuts)for(let j=a;j<b;j++){
  uv.setXY(j,-8.+(-points[3*j+2]-3.06)/2.4,(points[3*j+1]-1.41)/4.8);
 }
 return true;
}
async function mantel63(){
 const raw=await packedBytes('mantel63.bin');
 if(raw.length!==768*1536)throw Error('Mantel wood dimensions');
 const grain=new THREE.DataTexture(raw,768,1536,THREE.RedFormat);
 grain.minFilter=THREE.LinearMipmapLinearFilter;
 grain.magFilter=THREE.LinearFilter;
 grain.generateMipmaps=true;
 grain.anisotropy=4;
 grain.name='Walnut above the chimney';
 grain.needsUpdate=true;
 return grain;
}
async function rolledStock60(){
 const bytes=await packedBytes('rolled60.bin');
 if(bytes.length!==847760||bytes[0]!==85||bytes[1]!==86||bytes[2]!==54||bytes[3]!==48)throw Error('Leather packet');
 const words=new Int16Array(bytes.buffer,bytes.byteOffset,bytes.length/2);
 const heads=[[13,157,26747,48348,218,639],[13,17,31105,56864,218,638],[13,89,13753,22688,218,638],[18,204,10182,16904,218,639]];
 let p=4;
 const sets=heads.map(h=>{
  if(!h.every((x,i)=>(words[p+i]&65535)===x))throw Error('Leather chart');
  const [id,seed,start,first,n,m]=h;p+=6;
  const sources=words.slice(p,p+n);p+=n;
  const turns=words.slice(p,p+2*m);p+=2*m;
  const st=words.slice(p,p+2*(2864+n));p+=st.length;
  return {id,seed,start,first:first*3,sources,turns,st};
 });
 const pixels=512*512,raw=new Uint8Array(pixels*4);
 if(2*p+3*pixels!==bytes.length)throw Error('Leather channels');
 for(let i=0,j=0,k=2*p;i<pixels;i++,k++){
  raw[j++]=bytes[k];raw[j++]=bytes[k+pixels];raw[j++]=bytes[k+2*pixels];raw[j++]=255;
 }
 const texture=new THREE.DataTexture(raw,512,512);
 texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
 texture.generateMipmaps=true;texture.anisotropy=4;
 texture.minFilter=THREE.LinearMipmapLinearFilter;texture.magFilter=THREE.LinearFilter;
 texture.name='Rolled hide · relief and roughness';texture.needsUpdate=true;
 return {sets,texture};
}
// The actual MSU volume has 877 triangles on the top faces of the
// raised lettering. Integrate their area in the unused alpha channel
// of the existing rolled-hide plate for this batch. No additional sampler.
function print64(geo,record,stock){
 if(!stock||record.id!==18||record.n!==58814||record.z!==298398||record.area!=='north21')return false;
 const texture=stock.texture,rgba=texture?.image?.data;
 if(!rgba||rgba.length!==512*512*4)return false;
 const ix=geo.index.array,{position,pigment,uv}=geo.attributes;
 const p=position.array,color=pigment.array;
 // Keep all original relief, including the 0.10 mm vertical letter walls.
 // A changed book or batch takes its ordinary unfiltered path.
 for(let j=222504;j<222840;j++){
  const i=ix[j];
  if(i<41348||i>41533||color[4*i+3]!==5||Math.abs(p[i*3+1]-.635)>.0021)return false;
 }
 const field=new Float32Array(512*512);
 const x=i=>(p[3*i]-7.825)*2500+256;
 const y=i=>(p[3*i+2]+7.4915)*2500+256;
 // Integrate x dy around each triangle, clipped to one square texel.
 // The antiderivative of clamp(x,0,1) accounts for both vertical sides.
 const primitive=t=>t<=0?0:t>=1?t-.5:.5*t*t;
 function edge64(a,b,c,d){
  const y0=Math.max(0,Math.min(1,b)),y1=Math.max(0,Math.min(1,d));
  if(y0===y1)return 0;
  const slope=(c-a)/(d-b),x0=a+(y0-b)*slope,x1=a+(y1-b)*slope;
  if(Math.abs(x1-x0)<1.e-8)return (y1-y0)*Math.max(0,Math.min(1,x0));
  return (y1-y0)*(primitive(x1)-primitive(x0))/(x1-x0);
 }
 let tops=0;
 for(let j=223212;j<233934;j+=3){
  const a=ix[j],b=ix[j+1],c=ix[j+2];
  for(let h=0;h<3;h++){
   const i=ix[j+h];
   if(i<41762||i>45399||color[4*i+3]!==0||Math.abs(p[3*i+1]-.6373)>.000061)return false;
  }
  if(Math.min(p[3*a+1],p[3*b+1],p[3*c+1])<.63732)continue;
  tops++;
  const ax=x(a),ay=y(a),bx=x(b),by=y(b),cx=x(c),cy=y(c);
  const loX=Math.floor(Math.min(ax,bx,cx)),hiX=Math.floor(Math.max(ax,bx,cx));
  const loY=Math.floor(Math.min(ay,by,cy)),hiY=Math.floor(Math.max(ay,by,cy));
  if(loX<0||hiX>=512||loY<0||hiY>=512)return false;
  for(let v=loY;v<=hiY;v++)for(let u=loX;u<=hiX;u++){
   const area=edge64(ax-u,ay-v,bx-u,by-v)+edge64(bx-u,by-v,cx-u,cy-v)+edge64(cx-u,cy-v,ax-u,ay-v);
   field[v*512+u]+=Math.abs(area);
  }
 }
 if(tops!==877)return false;
 for(let j=0;j<field.length;j++)rgba[4*j+3]=Math.min(255,Math.round(field[j]*255));
 for(let i=41348;i<=41533;i++)uv.setY(i,-64);
 for(let i=41762;i<=45399;i++)uv.setY(i,-64);
 texture.needsUpdate=true;
 return true;
}
function chartArms60(geo,record,stock){
 if(!stock||record.tex!=='body'||record.group!=='static')return false;
 const {id,n,z,area}=record;
 if(!(id===13&&n===89524&&z===462168&&area==='north11'||id===18&&n===58814&&z===298398&&area==='north21'))return false;
 const parts=stock.sets.filter(t=>t.id===id),a=geo.attributes,ix=geo.index.array;
 const pigment=a.pigment.array,finish=a.finish.array;
 // Only these six material classes occur. The original-image sampler is
 // idle here. A future textured, desk, or sports class forces the fallback.
 for(let i=3;i<pigment.length;i+=4)if(!((1<<pigment[i])&119)||pigment[i]>6)return false;
 for(const {start,seed,first,sources,turns}of parts){
  for(let i=start;i<start+2864;i++){
   if(pigment[4*i+3]!==4||finish[4*i]!==102||finish[4*i+3]!==seed||a.uv.array[2*i]!==-1)return false;
  }
  for(let i=first;i<first+17172;i++)if(ix[i]<start||ix[i]>=start+2864)return false;
  for(let i=0;i<turns.length;i+=2){
   if(turns[i]<0||turns[i]>=17172||turns[i+1]<0||turns[i+1]>=sources.length)return false;
   if(ix[first+turns[i]]!==start+sources[turns[i+1]])return false;
  }
 }
 const extra=parts.reduce((n,t)=>n+t.sources.length,0);
 for(const [name,b]of Object.entries(a)){
  const k=b.itemSize,r=b.array,out=new r.constructor((n+extra)*k);out.set(r);
  let offset=n*k;
  for(const {start,sources}of parts)for(const j of sources){
   for(let d=0;d<k;d++)out[offset++]=r[(start+j)*k+d];
  }
  geo.setAttribute(name,new THREE.BufferAttribute(out,k,b.normalized));
 }
 const target=geo.attributes.uv.array;
 let cursor=n;
 for(const {start,first,turns,sources,st}of parts){
  for(let i=0;i<turns.length;i+=2)ix[first+turns[i]]=cursor+turns[i+1];
  for(let i=0;i<2864+sources.length;i++){
   const q=i<2864?start+i:cursor+i-2864;
   target[2*q]=-8+st[2*i]/16384;target[2*q+1]=st[2*i+1]/16384;
  }
  cursor+=sources.length;
 }
 return true;
}
export async function loadInterior(meta,manifest,rig,progress){
 const root=new THREE.Group();root.name='The woodland library';
 const groups={static:root},rest={};
 for(const [name,record] of Object.entries(manifest.groups)){
  const node=groups[name]=new THREE.Group();node.name=name;
  const m=new THREE.Matrix4().set(...record.restLocalGltf.flat());
  if(name==='WEB_MOVABLE_LADDER')m.elements[14]=-7.51;
  m.decompose(node.position,node.quaternion,node.scale);
  rest[name]=new THREE.Matrix4().set(...record.restWorldGltf.flat());
  if(name==='WEB_MOVABLE_LADDER')rest[name].elements[14]=-7.51;
  rest[name].invert();
 }
 for(const [name,record] of Object.entries(manifest.groups))(groups[record.parent]||root).add(groups[name]);
 const loader=new THREE.TextureLoader(),all={};
 const small=matchMedia('(max-width: 760px), (pointer: coarse)').matches||navigator.deviceMemory<=4;
 const pic=async(name,path)=>{
  const tex=await loader.loadAsync(path);
  if(small&&name!=='penumbra'&&Math.max(tex.image.width,tex.image.height)>1024){
    const factor=1024/Math.max(tex.image.width,tex.image.height);
    const c=document.createElement('canvas');
    c.width=Math.round(tex.image.width*factor);c.height=Math.round(tex.image.height*factor);
    const ctx=c.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(tex.image,0,0,c.width,c.height);
    tex.image=c;tex.needsUpdate=true;
  }
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  if(name!=='penumbra'&&!name.endsWith('Normal'))tex.colorSpace=THREE.SRGBColorSpace;
  if(name==='penumbra')tex.flipY=false;
  tex.anisotropy=name==='reflectionMap'?1:4;
  if(name==='kilims'||name==='runner'){
   tex.anisotropy=8;tex.minFilter=THREE.LinearMipmapLinearFilter;
   tex.wrapS=tex.wrapT=THREE.ClampToEdgeWrapping;
   if(name==='kilims')tex.flipY=false;
  }
  all[name]=tex;progress((++downloaded)*.44/(Object.keys(meta.images).length+3));
 };
 let downloaded=0;
 async function probes(){
  all.reflectionMap=await radiance(small);connectBookLight(all.reflectionMap,rig.pulse,root.userData.railPosition);progress((++downloaded)*.44/(Object.keys(meta.images).length+3));
 }
 const leather60=rolledStock60().catch(()=>null);
 const loom71=cotton71().catch(()=>null);
 const wood61=grain61().catch(()=>null);
 const upper63=mantel63().catch(()=>null);
 const textures=Promise.all([indirect().then(r=>all.indirectMap=r),...Object.entries(meta.images).map(([name,file])=>pic(name,base+file)),pic('kilims','./assets/light30/kilims.png'),pic('penumbra','./assets/light30/contact.png'),probes()]);
 const rail=root.userData.railPosition={value:7.60};
 // Link the shadows to the same two transforms that pickup changes.
 const orb60={value:new THREE.Vector3(.196,1.9455,-1.4448)};
 const cap60={value:new THREE.Vector3(.194,1.555,-.652)};
 const materialCache={};
 function material(tex){
  if(materialCache[tex])return materialCache[tex];
  const transparent=tex==='glass'||tex==='bottle';
  const params={indirectMap:all.indirectMap,penumbra:all.penumbra,oak:all.oak,oakNormal:all.oakNormal,hideMap:all.hide,hideNormal:all.hideNormal,cloth:all.rug,kilims:all.kilims,original:all[tex]||all.desk,reflectionMap:all.reflectionMap};
  const uniforms=Object.fromEntries(Object.entries(params).map(([k,value])=>[k,{value}]));
  Object.assign(uniforms,{dusk:rig.dusk,pulse:rig.pulse,railPosition:rail,...desk.uniforms});
  Object.assign(uniforms,reachUniforms);
  uniforms.stringExposure56=stringExposure56;
  Object.assign(uniforms,{orb60,cap60});
  uniforms.cavity45={value:tex==='liner45'?1:0};
  if(tex==='glass')Object.assign(uniforms,paneData);
  const m=new THREE.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:fragment,side:THREE.DoubleSide,transparent,opacity:transparent?.12:1,depthWrite:!transparent});
  if(tex==='bottle'){
   m.defines={CURVED_GLASS:1};
   Object.assign(uniforms,{backplate:{value:null},backplateRect:{value:new THREE.Vector4()},focalPixels:{value:0}});
  }
  if(tex==='glass')m.defines={WINDOW_PANE:1};
  if(tex==='guard45'){
   m.defines={GUARD45:1};m.transparent=true;m.depthWrite=true;m.side=THREE.DoubleSide;
   m.uniforms.active45={value:1};
   m.uniforms.viewport45={value:new THREE.Vector2(1,1)};
  }
  m.name='Interior · '+tex;m.forceSinglePass=true;
  return materialCache[tex]=m;
 }

 let done=0;
 const transport=packedBytes('diffuse.bin').then(raw=>{
  if(raw.length!==2048+4*meta.vertices)throw Error('Diffuse transport field size');
  return raw;
 }).catch(error=>{console.warn('Using analytic sky lighting',error);return null;});
 const lamps=packedBytes('lamplight.bin').then(raw=>{
  if(raw.length!==meta.vertices*2)throw Error('Lamp visibility field size');
  return raw;
 }).catch(error=>{console.warn('Using room fill light',error);return null;});
 const props=packedBytes('keepsakes.bin');
 const jobs=Array.from({length:meta.parts},(_,i)=>packedBytes(i));
 const [projection,bounceField,stock60,walnut61,panel63,weft71]=await Promise.all([lamps,transport,leather60,wood61,upper63,loom71]);let first=0;
 if(stock60)all.rolled60=stock60.texture;
 if(walnut61)all.wood61=walnut61;
 if(panel63)all.wood63=panel63;
 for(let part=0;part<jobs.length;part++){
  const bytes=await jobs[part];await textures;
  for(const record of meta.batches.filter(q=>q.part===part)){
   const geo=decode(bytes,record);
   // Preserve the baked per-vertex light and visibility offsets in this batch.
   for(const [start,end] of replaced[record.id]||[])geo.index.array.fill(0,start,end);
   fitKilims(geo,record);leafCharts41(geo,record);seatingFinish(geo,record);
   // The same ground and snowy branches are in landscape batches
   // 018 and 005, with full outdoor lighting. Keep those copies.
   // Clear only the duplicate indices and retain the roof snow.
   if(record.id===0&&record.z===1033089&&record.n===246361){
    geo.index.array.fill(0,372300,397842);
   }
   const keys=new Uint8Array(record.n*2);
   if(projection&&record.group==='static'){
    for(let i=0;i<record.n;i++){
     keys[2*i]=projection[first+i];keys[2*i+1]=projection[meta.vertices+first+i];
    }
   }else keys.fill(0x99);
   const skyField=new Uint8Array(4*record.n),lampField=new Uint8Array(4*record.n);
   if(bounceField&&record.group==='static'){
    const f=bounceField,n=meta.vertices;
    for(let i=0;i<record.n;i++){
     const p=2048+first+i,j=4*i,a=4*f[p],b=1024+4*f[p+n];
     skyField[j]=f[a];skyField[j+1]=f[a+1];skyField[j+2]=f[a+2];skyField[j+3]=f[p+3*n];
     lampField[j]=f[b];lampField[j+1]=f[b+1];lampField[j+2]=f[b+2];lampField[j+3]=f[p+2*n];
    }
   }else skyField.fill(255);
   geo.setAttribute('fieldSky',new THREE.BufferAttribute(skyField,4,true));
   geo.setAttribute('fieldLamp',new THREE.BufferAttribute(lampField,4,true));
   first+=record.n;
   geo.setAttribute('keys',new THREE.BufferAttribute(keys,2));
   orientKnights55(geo,record);
   tableLip63(geo,record);
   // The engraved strips are between 0.06 and 0.17 mm above this
   // particular desktop. Their footprint now follows its shaded surface.
   if(record.id===11&&record.n===89555&&record.z===407691&&record.area==='desktop'){
    geo.index.array.fill(0,206163,207711);
   }
   if(record.id===1)all.signedBall=ballPlate45(geo);
   if(record.id===47){
    // Matching under-shelf brass fillet and frosted reed for the signed ball.
    const housing=new THREE.BufferGeometry();
    for(const [key,a]of Object.entries(geo.attributes)){
     const array=new a.array.constructor(708*a.itemSize);
     for(let i=0;i<708;i++){
      const first=geo.index.array[374088+i]*a.itemSize;
      array.set(a.array.subarray(first,first+a.itemSize),i*a.itemSize);
     }
     housing.setAttribute(key,new THREE.BufferAttribute(array,a.itemSize,a.normalized));
    }
    housing.translate(.020,.390,-.790);
    const fixture=new THREE.Mesh(housing,material('body'));
    fixture.name='Signed ball | shelf light';
    root.add(fixture);
   }
   if(record.id===13)braid65(geo,record);
   const hide60=chartArms60(geo,record,stock60);
   if(hide60&&record.id===18)print64(geo,record,stock60);
   const ink61=doors61(geo,record,walnut61);
   const cut63=panels63(geo,record,panel63);
   if(record.id===49||record.id===51){
    const edge=edge71(geo,record,weft71,material);
    if(edge)groups[record.group].add(edge);
   }
   const mesh=new THREE.Mesh(geo,material(cut63?'wood63':ink61?'wood61':hide60?'rolled60':record.tex));
   if(record.tex==='bottle')transmission(mesh);
   mesh.name='Library / '+record.area+' / '+record.tex;mesh.userData.sector=record.area;
   if(rest[record.group]){mesh.matrix.copy(rest[record.group]);mesh.matrixAutoUpdate=false;}
   if(record.ranges){mesh.userData.ranges=record.ranges;mesh.userData.stride=meta.stride;}
   groups[record.group].add(mesh);
   progress(.44+.56*(++done/meta.batches.length));
  }
  await new Promise(resolve=>setTimeout(resolve,0));
 }
 const specimen=decode(await props,{"n":96180,"z":415338,"offset":0,"min":[0.07612163573503494,1.463819980621338,-1.5646990537643433],"size":[0.259407103061676,0.6015822887420654,1.031300663948059],"uv":[-0.15701082348823547,-0.1582047939300537],"uvScale":[0.2796393930912018,0.3158571124076843],"precise":true});
 const count=specimen.attributes.position.count;
 specimen.setAttribute('keys',new THREE.BufferAttribute(new Uint8Array(count*2).fill(0x49),2));
 specimen.setAttribute('fieldSky',new THREE.BufferAttribute(new Uint8Array(count*4).fill(255),4,true));
 specimen.setAttribute('fieldLamp',new THREE.BufferAttribute(new Uint8Array(count*4),4,true));
 const keepsakes=new THREE.Group();
 keepsakes.name='Signed basketball and Michigan State helmet';
 const split=164340;
 // The two oval cushions support the helmet. They stay on the
 // pedestal when the reader lifts the shell, padding and chin strap.
 const indices=specimen.index.array,saddleStart=337242,saddleEnd=340266;
 function cut(ids){
  const g=new THREE.BufferGeometry();
  for(const [name,attr]of Object.entries(specimen.attributes))g.setAttribute(name,attr);
  g.setIndex(new THREE.BufferAttribute(ids,1));
  // Both pieces share one vertex array but have disjoint index sets.
  // Cull against each piece's actual bounds, including after pickup.
  const bounds=new THREE.Box3(),point=new THREE.Vector3();
  for(const i of ids)bounds.expandByPoint(point.fromBufferAttribute(g.attributes.position,i));
  g.boundingBox=bounds.expandByScalar(.002);
  g.boundingSphere=bounds.getBoundingSphere(new THREE.Sphere());
  return g;
 }
 const pads=new THREE.Mesh(cut(indices.slice(saddleStart,saddleEnd)),material('body'));
 pads.name='Helmet display support';
 root.add(pads);
 const {guard,field}=maskSections45(specimen,split,saddleStart,saddleEnd);
 for(const helmet of [false,true]){
  const group=new THREE.Group();
  group.name=helmet?'Field helmet':'Autographed ball';
  const middle=helmet?new THREE.Vector3(.194,1.555,-.652):new THREE.Vector3(.196,1.9455,-1.4448);
  group.position.copy(middle);group.userData.home=middle;
  const g=cut(helmet?field:indices.slice(0,split));
  const m=new THREE.Mesh(g,material(helmet?'liner45':'signedBall'));
  m.position.copy(middle).negate();group.add(m);
  if(helmet){
   const cage=new THREE.Mesh(guard,material('guard45'));
   cage.name='Powder-coated guard and leather straps';
   const rect=new THREE.Vector4(),extent=cage.material.uniforms.viewport45.value;
   // A moving helmet or viewer has just one current edge sample. Fade
   // this supplement as the room resolves its four native subpixel passes.
   // Keep the reflection and room transforms independent. Lens jitter is
   // excluded, so a settled viewpoint does not restart the filter.
   const previous45=new WeakMap(),mv45=new THREE.Matrix4();
   cage.onBeforeRender=(renderer,scene,camera)=>{
    mv45.multiplyMatrices(camera.matrixWorldInverse,cage.matrixWorld);
    const now=performance.now(),lens=camera.projectionMatrix.elements[5];
    let prev=previous45.get(camera);
    if(!prev){prev={view:new THREE.Matrix4(),lens,changed:now};previous45.set(camera,prev);}
    if(prev.lens!==lens||!prev.view.equals(mv45)){
     prev.view.copy(mv45);prev.lens=lens;prev.changed=now;
    }
    const t=Math.min(1,(now-prev.changed)/94);
    cage.material.uniforms.active45.value=1.-t*t*(3.-2.*t);
    renderer.getCurrentViewport(rect);
    extent.set(Math.max(1,rect.z),Math.max(1,rect.w));
   };
   cage.position.copy(m.position);group.add(cage);
  }
  (helmet?cap60:orb60).value=group.position;
  keepsakes.add(group);
 }
 root.add(keepsakes);
 // Continuous dark sheathing behind the seams in the south gable.
 // Keep it inside the timber edges, above the clerestory and out
 // of the snow. Daylight leaking between boards sparkles at a distance.
 const back=new THREE.BufferGeometry();
 back.setAttribute('position',new THREE.Float32BufferAttribute([
   -.117,5.852,.261,9.117,5.852,.261,9.117,6.84,.261,
   4.5,9.39,.261,-.117,6.84,.261],3));
 back.setIndex([0,1,2,0,2,3,0,3,4]);
 const cover=new THREE.Mesh(back,new THREE.MeshBasicMaterial({color:0x241707}));
 cover.name='South gable sheathing';
 root.add(cover);
 return root;
}
