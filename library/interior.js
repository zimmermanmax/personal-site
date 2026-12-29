import * as THREE from 'three';

// Batches contain the evaluated Blender meshes in metres and independent daylight and lamplight visibility.
const base='./assets/walk28/', local='./assets/room29/';
async function read(name){
 const res=await fetch(local+name);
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
 const oct=stream(2),norm=new Int8Array(n*3);
 for(let i=0;i<n;i++){
  let x=(oct[i*2]-128)/127,y=(oct[i*2+1]-128)/127,z=1-Math.abs(x)-Math.abs(y);
  if(z<0){let a=x;x=(1-Math.abs(y))*(x<0?-1:1);y=(1-Math.abs(a))*(y<0?-1:1);}
  const sc=127/Math.max(.0001,Math.hypot(x,y,z));norm[3*i]=Math.round(x*sc);norm[3*i+1]=Math.round(y*sc);norm[3*i+2]=Math.round(z*sc);
 }
 attr(norm,'normal',3,true);attr(stream(4),'pigment',4,true);attr(stream(4),'finish',4,true);attr(stream(4),'accessibility',4,true);attr(stream(1),'warmth',1,true);attr(stream(3),'bounce',3);
 const idx=n<65536?new Uint16Array(z):new Uint32Array(z);
 let v=0;for(let i=0;i<z;i++){
  v+=bytes[k+i]|bytes[k+i+z]<<8|bytes[k+i+z*2]<<16|bytes[k+i+z*3]<<24;
  if(v<0||v>=n)throw Error('Invalid room index');idx[i]=v;
 }
 geo.setIndex(new THREE.BufferAttribute(idx,1));geo.computeBoundingBox();geo.computeBoundingSphere();return geo;
}
const vertex=`
attribute vec4 pigment,finish,accessibility;
attribute vec2 keys;
attribute float warmth;
attribute vec3 bounce;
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
 gl_Position=projectionMatrix*viewMatrix*w;
}`;
const fragment=`
uniform sampler2D penumbra,oak,oakNormal,hideMap,hideNormal,cloth,original;
uniform highp sampler2DArray reflectionMap;
uniform float dusk,pulse,glazing;
varying vec3 vP,vN,vMatter,vBounce;
varying vec2 vUV;
varying vec4 vStyle,vAccess,vKeys;
varying float vKind,vHot;
const vec3 candle=vec3(1.,.528,.203), ember=vec3(1.,.247,.037);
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
// All probe layers use the same azimuth. Project onto the actual wall,
// ceiling or floor first, so window and artwork reflections slide in the
// right direction across curved and polished objects.
vec3 probe(vec3 hit,vec3 eye,float index,float lod){
 vec3 r=normalize(hit-eye);
 vec2 uv=vec2(.5+atan(r.x,-r.z)*.159154943,.5-asin(clamp(r.y,-1.,1.))*.318309886);
 // Invert each camera response before blending incident light.
 vec3 a=textureLod(reflectionMap,vec3(uv,index+6.*step(1.,dusk)),lod).rgb;
 a=a/(1.-.773*a);
 if(dusk==0.||dusk==1.)return a;
 vec3 b=textureLod(reflectionMap,vec3(uv,index+6.),lod).rgb;
 return mix(a,b/(1.-.773*b),dusk);
}
vec3 reflected(vec3 r,float rough){
 vec3 p=clamp(vP,vec3(.07,.03,-8.36),vec3(8.94,6.17,-.07));
 vec3 t=(mix(vec3(0.,0.,-8.43),vec3(9.,6.23,0.),step(vec3(0.),r))-p)/(r+vec3(.000001));
 vec3 hit=p+r*min(t.x,min(t.y,t.z));
 float lod=clamp(.5+rough*9.,.65,7.);
 float south=1.-smoothstep(3.45,5.24,-p.z);
 float high=smoothstep(2.81,4.15,p.y);
 vec3 result=vec3(0.);
 if(high<1.){
  float desk=smoothstep(2.9,4.3,p.x),hearth=1.-smoothstep(.66,1.95,p.x);
  vec3 alcove=mix(probe(hit,vec3(2.654,1.536,-5.698),1.,lod),probe(hit,vec3(2.593,1.189,-2.491),0.,lod),south);
  if(desk>.0)alcove=mix(alcove,probe(hit,vec3(3.875,1.178,-3.018),2.,lod),desk);
  if(hearth>.0)alcove=mix(alcove,probe(hit,vec3(1.19,1.318,-4.682),5.,lod),hearth);
  result=alcove;
 }
 if(high>.0){
  vec3 loft=mix(probe(hit,vec3(1.962,4.475,-6.092),4.,lod),probe(hit,vec3(2.565,4.772,-3.082),3.,lod),south);
  result=mix(result,loft,high);
 }
 return result;
}
float specular(vec3 N,vec3 V,vec3 L,float rough){
 float p=2./max(.0038,rough*rough)-2.;
 return pow(max(0.,dot(N,normalize(V+normalize(L)))),max(p,1.0))*(p+2.)*.035;
}
// Resolve the tall windows inside the room probe's broad highlight. A
// rough finish, or a distant pane, spreads the reflection over the bars.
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
void main(){
 vec3 p=vP,N=normalize(vN)*(gl_FrontFacing?1.:-1.),V=normalize(cameraPosition-p);
 int k=int(vKind+.5);float r=clamp(vStyle.r,.105,.98),metal=vStyle.g,seed=vStyle.w,axis=vStyle.b*255.;
 vec3 col=vMatter;
 vec2 xy=mapped(p,N);vec2 dx=dFdx(xy),dy=dFdy(xy);
 float footprint=max(length(dx),length(dy));float nearDetail=1.-smoothstep(.002,.022,footprint);
 float fine=(grain(floor(xy*1140.))-.5)*nearDetail;
 vec3 nudge=vec3(0.);
 if(k==13||k==14){
  float rim=pow(1.-abs(dot(V,N)),3.);
  vec3 r0=reflected(reflect(-V,N),.095);
  float alpha=(k==13?.042:.039)+rim*(k==13?.35:.45);
  gl_FragColor=vec4((r0*.67+vec3(.018,.024,.031))*(1.-dusk*.29),alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  return;
 }
 if(k>=15||k==11){
  vec4 originalTex=texture2D(original,vUV);
  if(k==17&&originalTex.a<.4)discard;
  col=originalTex.rgb;
  if(k==11)col*=vec3(.80,.70,.59);
  if(k==15)col*=.8+fine*.15;
  if(k>=18)col*=.904;
 }else if(k==1||k==2){
  vec2 uv=axis<.5?vec2(p.x,p.y+p.z):axis<1.5?vec2(p.y,p.x+p.z):vec2(p.z,p.x+p.y);
  uv*=k==1?vec2(.295,1.29):vec2(.485,1.82);uv+=vec2(seed,seed*3.45);
  vec3 grainTex=texture2D(oak,uv).rgb;
  vec3 relief=texture2D(oakNormal,uv).rgb*2.-1.;
  float pattern=marble(uv*vec2(6.,56.))-.5;
  float wear=marble(uv*vec2(1.85,4.6))-.5;
  float fibre=marble(uv*vec2(54.,390.))-.5;
  float g=clamp(.45+dot(grainTex,vec3(1.04,2.17,.67))+.24*pattern+.22*wear+nearDetail*.18*fibre,.47,1.63);
  col*=g*mix(.78,1.095,seed);r=clamp(r+pattern*.12+.09*wear,.25,.75);
  // The end grain follows the cut instead of stretching the long fibres.
  vec3 woodAxis=axis<.5?vec3(1.,0.,0.):axis<1.5?vec3(0.,1.,0.):vec3(0.,0.,1.);
  float cut=smoothstep(.92,.999,abs(dot(N,woodAxis)));
  vec2 ring=xy*vec2(.88,1.06)+seed*6.;
  float run=length(ring-floor(ring)-.5);
  float sawn=sin(443.*run+wear*9.+pattern*1.95);
  col*=1.+cut*(.072*sawn*nearDetail-.095);
  col*=k==1?vec3(.98,.908,.846):vec3(.92,.955,.856);
  nudge=(axis<.5?vec3(relief.x,relief.y,relief.y):axis<1.5?vec3(relief.y,relief.x,relief.y):vec3(relief.y,relief.y,relief.x))*.16;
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
  nudge=vec3(grit-.25*fleck,veins,fine)*.093*nearDetail;
 }else if(k==4){
  vec2 uv=(p.xy+vec2(-.41,.37)*p.z)*1.8+seed;
  vec3 tint=texture2D(hideMap,uv).rgb;
  vec3 nap=texture2D(hideNormal,uv*1.44).xyz*2.-1.;
  float stain=marble(uv*5.)-.5;
  col*=clamp(.61+dot(tint,vec3(1.62,3.3,1.2))+.38*stain+fine*.21,.59,1.52);
  vec3 warp=vec3(.947,0.,.321);
  vec3 tangent=normalize(cross(abs(N.y)>.92?warp:vec3(0.,1.,0.),N));
  float palm=marble(uv*1.35+seed*.1);
  float polish=smoothstep(.4,.84,palm+.21*max(N.y,0.));
  float dye=marble(uv*9.7+3.4*stain)-.5;
  col*=vec3(.824,.829,.716)*mix(.77,1.14,polish)*clamp(1.+.48*dye+.13*stain,.67,1.29);
  nudge=(tangent*nap.x+cross(N,tangent)*nap.y)*.293;
  r=clamp(.479+stain*.136+nap.y*.12-.126*polish,.269,.76);
 }else if(k==5||k==9){
  vec2 uv=k==9?vUV:xy;
  float yarn=(sin(uv.x*2540.)*sin(uv.y*2010.))*(1.-smoothstep(.00028,.0017,footprint));
  if(k==9){vec2 w=uv*6.91;vec2 spread=clamp(fwidth(w)*.57,.001,.3);
   col=mix(tweed(w.x,spread.x),tweed(w.y,spread.y),.5+.22*yarn);}
  col*=.77+.93*texture2D(cloth,uv*1.62).r+.17*yarn+fine*.36;r=.865;
  nudge=vec3(fine,yarn,-fine)*.087;
 }else if(k==6){float patina=marble(xy*48.+seed*3.)-.5;col*=1.+patina*.31+fine*.12;r=clamp(r+.105*patina,.115,.84);}
 else if(k==7){col*=.82+seed*.4+.30*marble(xy*108.);}
 else if(k==10){col*=.53+marble(xy*130.);}
 else if(k==12){col=vec3(.825,.856,.918);}
 // Local finishes on the small furnishings, in the same metres as the
 // contact maps. Keep the casework, floors and wall materials untouched.
 bool tea=all(lessThan(abs(p-vec3(6.397,.56,-6.124)),vec3(.302,.0848,.219)));
 bool chess=all(lessThan(abs(p-vec3(2.65,.797,-6.95)),vec3(.46,.103,.46)));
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
  col*=mix(vec3(1.),vec3(.938,.903,.866)*(1.+curl*.17+.27*pores),polish);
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
  col*=(1.-.23*band)*(1.+.13*fibre*nearDetail);
  r=.49+.08*fibre*nearDetail;
 }
 N=normalize(N+nudge);float nv=sat(dot(N,V)),edge=pow(1.-nv,4.);
 float ao=mix(.098,1.,smoothstep(.069,1.063,vAccess.x));
 float shade=N.y>.58?grounding(p):1.;
 if(shade<.999)ao=mix(ao,1.,.42)*max(.077,pow(shade,1.94));
 vec3 north=vec3(4.3,3.7,-8.38)-p,east=vec3(8.95,3.8,-4.1)-p;
 float northI=(.22+.78*vAccess.g)*dotL(N,north)/(1.+.044*dot(north,north));
 float eastI=(.22+.78*vAccess.b)*dotL(N,east)/(1.+.046*dot(east,east));
 float day=1.-.842*dusk;
 float upper=smoothstep(2.9,3.6,p.y);
 vec3 sky=mix(vec3(.81,.91,1.),vec3(.50,.655,1.),dusk);
 float sheltered=(1.-smoothstep(1.55,3.8,-p.z))*(1.-smoothstep(2.93,3.39,p.y));
 float bay=smoothstep(4.1,7.8,-p.z);
 float vault=1.-.465*sheltered;
 vec3 ambient=vec3(.171,.136,.098)*(.80+.20*N.y)*mix(1.,.55,dusk)+sky*day*(.078+.037*N.y);
 ambient+=vBounce*vec3(.98,.91,.87)*mix(1.,.49,dusk);
 vec3 light=ambient*vault+sky*day*(northI*(1.52+.92*bay)+eastI*1.19)*vault;
 // A low, cool reflection from the snow reaches the north end of the cases.
 light+=sky*day*.214*bay*(.44+.56*N.y);
 vec3 center=vec3(4.,3.99,-4.)-p,deskL=vec3(4.73,1.157,-4.12)-p;
 vec3 readingL=vec3(3.15,1.056,-3.021)-p,fire=vec3(.566,.427,-4.275)-p;
 // Keep each emitter's penumbra independent, including the flicker
 // on the jambs. Low residual light stands for the shaded room bounce.
 vec4 keyLight=mix(vec4(.25,.31,.29,.425),vec4(1.),vKeys);
 float mainL=lamp(N,center,2.17,1.22);
 float tableBeam=smoothstep(-.038,.225,readingL.y);
 float smallL=keyLight.g*lamp(N,deskL,.326,.036)*(.29+.84*smoothstep(.0,.274,deskL.y));
 smallL+=keyLight.b*lamp(N,readingL,.674,.034)*(.135+1.18*tableBeam);
 smallL+=lamp(N,vec3(7.78,1.23,-7.44)-p,.375,.06);
 float locality=smoothstep(.026,.32,p.x)*(1.-smoothstep(.6,1.03,p.x));
 vec3 golf=vec3(.323,2.124,-1.958)-p,helmet=vec3(.313,1.752,-.655)-p;
 float wash=lamp(N,golf,.084,.013)*smoothstep(-.01,.05,golf.y)+lamp(N,helmet,.124,.018)*smoothstep(-.01,.07,helmet.y);
 smallL+=wash*locality;
 // Picture light and reflected illumination on the left wall.
 vec3 frame=vec3(.53,3.284,-4.275)-p;
 // This light has a horizontal diffuser, so spread its source across
 // the top rail and let it fall off just beyond the frame.
 vec3 diffuser=frame;diffuser.z-=clamp(diffuser.z,-.294,.294);
 smallL+=lamp(N,diffuser,.488,.054)*smoothstep(-.024,.122,frame.y)*locality;
 smallL+=lamp(N,vec3(1.255,2.217,-3.45)-p,.183,.31)*locality;
 float spots=lamp(N,vec3(2.89,4.89,-.92)-p,.387,.18);
 spots+=lamp(N,vec3(.55,3.22,-4.275)-p,.109,.156);
 spots+=lamp(N,vec3(5.12,4.95,-2.12)-p,.48,.3)+lamp(N,vec3(6.73,1.96,-6.64)-p,.24,.22);
 spots+=lamp(N,vec3(2.82,2.58,-6.49)-p,.20,.30);
 spots+=lamp(N,vec3(2.83,2.99,-.55)-p,.137,.147)+lamp(N,vec3(2.86,5.2,-.52)-p,.162,.10);
 spots+=lamp(N,vec3(6.55,2.51,-.52)-p,.132,.127);
 spots+=mix(1.,keyLight.r,smoothstep(.0,.34,p.z))*lamp(N,vec3(4.92,2.52,1.43)-p,.78,.18)+lamp(N,vec3(3.87,2.07,1.93)-p,.239,.07)+lamp(N,vec3(5.97,2.07,1.93)-p,.239,.07);
 float warm=(mainL*vault*keyLight.r+smallL*.88+spots*.768)*(.825+.53*dusk);
 light+=candle*warm;
 float pool=exp(-4.7*dot(readingL.xz,readingL.xz))*smoothstep(.14,.38,readingL.y);
 light+=vec3(.50,.235,.075)*pool*max(0.,N.y);
 if(k==21)light+=vec3(.49,.415,.307)*exp(-4.8*dot(diffuser,diffuser));
 float firePower=1.+(pulse-1.)*2.65;
 float glow=lamp(N,fire,.93,.102)*firePower*keyLight.a*(1.+.38*dusk);
 float aperture=(1.-smoothstep(.417,.57,abs(p.z+4.275)))*(1.-smoothstep(.9,1.2,p.y))*(1.-smoothstep(.33,.56,p.x));
 // Darkening from combustion deposits is strongest below the lintel.
 if(k==3&&p.x<.422&&abs(p.z+4.275)<.436&&p.y<1.144){
  float soot=smoothstep(.27,1.00,p.y)*(1.-smoothstep(.28,.57,abs(p.z+4.275)));
  col*=1.-soot*(.77+.21*marble(xy*14.));
 }
 light+=ember*glow+vec3(1.,.218,.028)*aperture*.31*firePower;
 if(p.z>3.||p.x>9.||p.y>6.1||p.x<-.12||p.z< -8.6||k==12)light+=sky*day*(.55+.56*max(0.,N.y));
 if(k==3&&p.x<.38&&abs(p.z+4.275)<.434&&p.y<.945)light*=.61;
 // Softer warm spill around the chandelier and the brass telescope.
 if(p.y>3.1){
  vec2 delta=p.xz-vec2(4.,-4.);
  vec3 fixture=vec3(4.+.73*normalize(delta+vec2(.00001)).x,4.285,-4.+.73*normalize(delta+vec2(.00001)).y);
  light+=candle*lamp(N,fixture-p,.25,.112)*(.59+.41*dusk);
 }
 vec3 diffuse=col*light*ao;
 vec3 F=mix(vec3(.037),col,metal);vec3 spec=mix(F,vec3(1.),edge*.86);
 vec3 reflectLight=reflected(reflect(-V,N),r)*mix(.907,.729,dusk);
 float windowSpec=(specular(N,V,north,max(.42,r))*vAccess.g+specular(N,V,east,max(.42,r))*vAccess.b);
 float gloss=mix(k==1?.48:k==4?.231:.162,1.37,metal);
 vec3 specL=reflectLight*gloss+sky*day*windowSpec*(.54+.42*metal);
 specL+=candle*(keyLight.g*specular(N,V,deskL,r)*.31/(.13+dot(deskL,deskL))+keyLight.b*specular(N,V,readingL,r)*.72/(.16+dot(readingL,readingL))+keyLight.r*specular(N,V,center,r)*.67);
 specL+=ember*keyLight.a*specular(N,V,fire,max(.32,r))*firePower*.88/(.38+dot(fire,fire));
 if(glaze||brass||satin||k==16){
  float pane=paneLight(p,reflect(-V,N),r);
  // Separate the cool rectangular source from the existing warmer
  // highlights. Preserve dark portions of brass between reflections.
  specL*=glaze?.82:brass?.69:.77;
  specL+=sky*day*pane*(glaze?1.85:brass?.63:k==16?.25:.29);
  specL+=reflectLight*(glaze?.84:brass?.38:k==16?.14:.265);
  if(glaze)specL+=candle*specular(N,V,vec3(7.78,1.23,-7.44)-p,r)*.82;
 }
 vec3 rgb=diffuse*(1.-metal*.61)+specL*spec*ao*(1.08-.66*r);
 // Flame reflected in polished oak and slate. The ellipse moves with the
 // viewer and is clipped to the physical floor and the hearth itself.
 if(N.y>.89&&p.y<.062&&p.x>.395&&p.x<3.2&&abs(p.z+4.275)<1.27){
  vec3 ray=reflect(-V,N);
  vec3 d=normalize(fire);
  vec2 diff=vec2(ray.y-d.y,ray.z-d.z);
  float lobe=exp(-dot(diff*vec2(1.6,2.7),diff*vec2(1.6,2.7))*5.2)*smoothstep(.05,.51,-ray.x);
  rgb+=vec3(.608,.204,.052)*lobe*ao*firePower/(.48+dot(fire,fire));
 }
 if(k==4)rgb+=vec3(.037,.011,.002)*pow(max(0.,dot(N,normalize(V+normalize(readingL)))),8.)*ao/(.24+dot(readingL,readingL));
 if(k==4||k==9||k==5)rgb+=col*pow(1.-nv,3.)*(k==4?.153:.372)*ao;
 if(k==8){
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
  rgb=rgb*.285+vec3(1.,.526,.243)*transmit*(1.025+.32*dusk);
 }
 if(k==7)rgb+=col*.18*day;
 if(k==10){
  float fissure=marble(xy*128.)*.57+marble(xy*33.)*.43;
  float coal=smoothstep(.24,.91,vHot*1.47+fissure*.63-.35);
  rgb+=vec3(2.72,.085+.278*coal*coal,.009)*coal*coal*firePower;
 }
 gl_FragColor=vec4(rgb,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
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
  all[name]=tex;progress((++downloaded)*.44/(Object.keys(meta.images).length+2));
 };
 let downloaded=0;
 async function probes(){
  const source=await new THREE.ImageLoader().loadAsync(local+'radiance.webp');
  const side=small?384:768,h=side/2;
  const c=document.createElement('canvas');c.width=side;c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  const bytes=new Uint8Array(side*h*4*12);
  for(let i=0;i<12;i++){
   ctx.drawImage(source,(i%3)*768,Math.floor(i/3)*384,768,384,0,0,side,h);
   bytes.set(ctx.getImageData(0,0,side,h).data,i*side*h*4);
  }
  const tex=new THREE.DataArrayTexture(bytes,side,h,12);
  tex.colorSpace=THREE.SRGBColorSpace;tex.wrapS=THREE.RepeatWrapping;
  tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.needsUpdate=true;
  all.reflectionMap=tex;progress((++downloaded)*.44/(Object.keys(meta.images).length+2));
 }
 const textures=Promise.all([...Object.entries(meta.images).map(([name,file])=>pic(name,base+file)),pic('penumbra',local+'penumbra.png'),probes()]);
 const materialCache={};
 function material(tex){
  if(materialCache[tex])return materialCache[tex];
  const transparent=tex==='glass'||tex==='bottle';
  const params={penumbra:all.penumbra,oak:all.oak,oakNormal:all.oakNormal,hideMap:all.hide,hideNormal:all.hideNormal,cloth:all.rug,original:all[tex]||all.desk,reflectionMap:all.reflectionMap};
  const uniforms=Object.fromEntries(Object.entries(params).map(([k,value])=>[k,{value}]));
  Object.assign(uniforms,{dusk:rig.dusk,pulse:rig.pulse});
  const m=new THREE.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:fragment,side:THREE.DoubleSide,transparent,opacity:transparent?.12:1,depthWrite:!transparent});
  m.name='Interior · '+tex;m.forceSinglePass=true;
  return materialCache[tex]=m;
 }
 let done=0;
 const lamps=packedBytes('lamplight.bin').then(raw=>{
  if(raw.length!==meta.vertices*2)throw Error('Lamp visibility field size');
  return raw;
 }).catch(error=>{console.warn('Using room fill light',error);return null;});
 const jobs=Array.from({length:meta.parts},(_,i)=>packedBytes(i));
 const projection=await lamps;let first=0;
 for(let part=0;part<jobs.length;part++){
  const bytes=await jobs[part];await textures;
  for(const record of meta.batches.filter(q=>q.part===part)){
   const geo=decode(bytes,record);
   const keys=new Uint8Array(record.n*2);
   if(projection&&record.group==='static'){
    for(let i=0;i<record.n;i++){
     keys[2*i]=projection[first+i];keys[2*i+1]=projection[meta.vertices+first+i];
    }
   }else keys.fill(0x99);
   first+=record.n;
   geo.setAttribute('keys',new THREE.BufferAttribute(keys,2));
   const mesh=new THREE.Mesh(geo,material(record.tex));
   mesh.name='Library / '+record.area+' / '+record.tex;mesh.userData.sector=record.area;
   if(rest[record.group]){mesh.matrix.copy(rest[record.group]);mesh.matrixAutoUpdate=false;}
   if(record.ranges){mesh.userData.ranges=record.ranges;mesh.userData.stride=meta.stride;}
   groups[record.group].add(mesh);
   progress(.44+.56*(++done/meta.batches.length));
  }
  await new Promise(resolve=>setTimeout(resolve,0));
 }
 return root;
}
