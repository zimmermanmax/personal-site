import * as THREE from 'three';

// Batches contain the evaluated Blender meshes in metres and independent daylight and lamplight visibility.
const base='./assets/walk28/';
async function read(name){
 const res=await fetch(base+name);
 if(!res.ok)throw Error('Room resource unavailable: '+name);
 return res;
}
export async function readInterior(){
 const desc=await (await read('interior.json')).json();
 if(desc.version!==28)throw Error('Unexpected room version');
 return desc;
}
async function packedBytes(part){
 const res=await read('room-'+part+'.bin');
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
 attr(norm,'normal',3,true);attr(stream(4),'pigment',4,true);attr(stream(4),'finish',4,true);attr(stream(4),'accessibility',4,true);attr(stream(1),'warmth',1,true);
 const idx=n<65536?new Uint16Array(z):new Uint32Array(z);
 let v=0;for(let i=0;i<z;i++){
  v+=bytes[k+i]|bytes[k+i+z]<<8|bytes[k+i+z*2]<<16|bytes[k+i+z*3]<<24;
  if(v<0||v>=n)throw Error('Invalid room index');idx[i]=v;
 }
 geo.setIndex(new THREE.BufferAttribute(idx,1));geo.computeBoundingBox();geo.computeBoundingSphere();return geo;
}
const vertex=`
attribute vec4 pigment,finish,accessibility;
attribute float warmth;
varying vec3 vP,vN,vMatter;
varying vec2 vUV;
varying vec4 vStyle,vAccess;
varying float vKind,vHot;
void main(){
 vec4 w=modelMatrix*vec4(position,1.);
 vP=w.xyz;vN=normalize(mat3(modelMatrix)*normal);
 vMatter=pigment.rgb*pigment.rgb;vKind=floor(pigment.a*255.+.5);
 vStyle=finish;vAccess=accessibility;vHot=warmth;vUV=uv;
 gl_Position=projectionMatrix*viewMatrix*w;
}`;
const fragment=`
uniform sampler2D penumbra,oak,oakNormal,hideMap,hideNormal,cloth,original,reflectionMap;
uniform float dusk,pulse,glazing;
varying vec3 vP,vN,vMatter;
varying vec2 vUV;
varying vec4 vStyle,vAccess;
varying float vKind,vHot;
const vec3 candle=vec3(1.,.596,.294), ember=vec3(1.,.309,.074);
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
vec3 reflected(vec3 r,float rough){
 vec2 uv=vec2(fract(.5+atan(r.x,-r.z)*.159154943),.5+asin(clamp(r.y,-1.,1.))*.318309886);
 return textureLod(reflectionMap,uv,rough*6.8).rgb;
}
float specular(vec3 N,vec3 V,vec3 L,float rough){
 float p=2./max(.0038,rough*rough)-2.;
 return pow(max(0.,dot(N,normalize(V+normalize(L)))),max(p,1.0))*(p+2.)*.035;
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
  float alpha=(k==13?.037:.06)+rim*(k==13?.35:.54);
  gl_FragColor=vec4((r0*1.65+vec3(.045,.059,.069))*(1.-dusk*.59),alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  return;
 }
 if(k>=15||k==11){
  vec4 originalTex=texture2D(original,vUV);
  if(k==17&&originalTex.a<.4)discard;
  col=originalTex.rgb;
  if(k==11)col*=.84;
  if(k==15)col*=.8+fine*.15;
  if(k>=18)col*=1.15;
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
  nudge=(axis<.5?vec3(relief.x,relief.y,relief.y):axis<1.5?vec3(relief.y,relief.x,relief.y):vec3(relief.y,relief.y,relief.x))*.16;
 }else if(k==3){
  vec2 uv=xy*1.3+seed;
  float bed=marble(uv*vec2(3.,7.))-.5;
  float veins=marble(uv*vec2(11.,74.)+bed*3.)-.5;
  float grit=marble(uv*210.)-.5;
  float veins2=marble(uv*vec2(13.,18.)+veins*.77)-.5;
  col*=1.+bed*.41+veins*.17+veins2*.23+grit*.155*nearDetail+fine*.12;
  col*=1.-.19*step(.414,grit)*nearDetail;
  nudge=vec3(grit,veins,fine)*.071*nearDetail;
 }else if(k==4){
  vec2 uv=(p.xy+vec2(-.41,.37)*p.z)*1.8+seed;
  vec3 tint=texture2D(hideMap,uv).rgb;
  vec3 nap=texture2D(hideNormal,uv*1.44).xyz*2.-1.;
  float stain=marble(uv*5.)-.5;
  col*=clamp(.61+dot(tint,vec3(1.62,3.3,1.2))+.38*stain+fine*.21,.59,1.52);
  nudge=vec3(nap.xy,nap.x)*.245;r=clamp(.425+stain*.095+nap.y*.12,.28,.76);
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
 N=normalize(N+nudge);float nv=sat(dot(N,V)),edge=pow(1.-nv,4.);
 float ao=mix(.16,1.,smoothstep(.030,1.05,vAccess.x));
 float shade=N.y>.58?grounding(p):1.;
 if(shade<.999)ao=mix(ao,1.,.42)*max(.077,pow(shade,1.94));
 vec3 north=vec3(4.3,3.7,-8.38)-p,east=vec3(8.95,3.8,-4.1)-p;
 float northI=(.22+.78*vAccess.g)*dotL(N,north)/(1.+.044*dot(north,north));
 float eastI=(.22+.78*vAccess.b)*dotL(N,east)/(1.+.046*dot(east,east));
 float day=1.-.842*dusk;
 float upper=smoothstep(2.9,3.6,p.y);
 vec3 sky=mix(vec3(.81,.91,1.),vec3(.50,.655,1.),dusk);
 vec3 ambient=vec3(.29,.218,.17)*(.79+.21*N.y)*mix(1.,.485,dusk)+sky*day*(.116+.066*N.y);
 vec3 light=ambient+sky*day*(northI*1.94+eastI*1.41);
 vec3 center=vec3(4.,3.99,-4.)-p,deskL=vec3(4.73,1.157,-4.12)-p;
 vec3 readingL=vec3(3.15,1.056,-3.021)-p,fire=vec3(.566,.427,-4.275)-p;
 float mainL=lamp(N,center,2.94,1.22);
 float smallL=lamp(N,deskL,.199,.043)+lamp(N,readingL,.218,.048)+lamp(N,vec3(7.78,1.23,-7.44)-p,.277,.065);
 float spots=lamp(N,vec3(2.89,4.89,-.92)-p,.387,.18);
 spots+=lamp(N,vec3(.55,3.22,-4.275)-p,.40,.12);
 spots+=lamp(N,vec3(5.12,4.95,-2.12)-p,.48,.3)+lamp(N,vec3(6.73,1.96,-6.64)-p,.24,.22);
 spots+=lamp(N,vec3(2.82,2.58,-6.49)-p,.20,.30);
 spots+=lamp(N,vec3(2.83,2.99,-.55)-p,.137,.147)+lamp(N,vec3(2.86,5.2,-.52)-p,.162,.10);
 spots+=lamp(N,vec3(6.55,2.51,-.52)-p,.132,.127);
 spots+=lamp(N,vec3(4.92,2.52,1.43)-p,.78,.18)+lamp(N,vec3(3.87,2.07,1.93)-p,.239,.07)+lamp(N,vec3(5.97,2.07,1.93)-p,.239,.07);
 float warm=(mainL*(.36+.64*vAccess.a)+smallL*(.45+.55*vAccess.a)+spots)*(.83+.43*dusk);
 light+=candle*warm;
 float firePower=1.+(pulse-1.)*2.65;
 float glow=lamp(N,fire,.61,.115)*firePower*(.49+.51*vAccess.a)*(1.+.38*dusk);
 float aperture=(1.-smoothstep(.417,.57,abs(p.z+4.275)))*(1.-smoothstep(.9,1.2,p.y))*(1.-smoothstep(.33,.56,p.x));
 // Darkening from combustion deposits is strongest below the lintel.
 if(k==3&&p.x<.422&&abs(p.z+4.275)<.436&&p.y<1.144){
  float soot=smoothstep(.27,1.00,p.y)*(1.-smoothstep(.28,.57,abs(p.z+4.275)));
  col*=1.-soot*(.77+.21*marble(xy*14.));
 }
 light+=ember*glow+vec3(1.,.218,.028)*aperture*1.28*firePower;
 if(p.z>3.||p.x>9.||p.y>6.1||p.x<-.12||p.z< -8.6||k==12)light+=sky*day*(.55+.56*max(0.,N.y));
 vec3 diffuse=col*light*ao;
 vec3 F=mix(vec3(.037),col,metal);vec3 spec=mix(F,vec3(1.),edge*.86);
 vec3 reflectLight=reflected(reflect(-V,N),r)*mix(1.18,.46,dusk);
 float windowSpec=(specular(N,V,north,max(.42,r))*vAccess.g+specular(N,V,east,max(.42,r))*vAccess.b);
 vec3 specL=reflectLight*mix(.45,1.62,metal)+sky*day*windowSpec*.96;
 specL+=candle*(specular(N,V,deskL,r)*.26/(.13+dot(deskL,deskL))+specular(N,V,readingL,r)*.35/(.16+dot(readingL,readingL))+specular(N,V,center,r)*.67);
 specL+=ember*specular(N,V,fire,max(.32,r))*firePower*.88/(.38+dot(fire,fire));
 vec3 rgb=diffuse*(1.-metal*.61)+specL*spec*ao*(1.14-.68*r);
 if(k==4||k==9||k==5)rgb+=col*pow(1.-nv,3.)*.38*ao;
 if(k==8)rgb+=candle*(.19+vHot*4.5)*(.89+.18*dusk);
 if(k==7)rgb+=col*.18*day;
 if(k==10){
  float fissure=marble(xy*128.)*.57+marble(xy*33.)*.43;
  float coal=smoothstep(.24,.91,vHot*1.47+fissure*.63-.35);
  rgb+=vec3(1.98,.103+.254*coal*coal,.015)*coal*coal*firePower;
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
 const textures=Promise.all([...Object.entries(meta.images).map(([name,file])=>pic(name,base+file)),pic('penumbra',base+'penumbra.png'),pic('reflectionMap','./fireside/files/aisle.jpg')]);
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
 const jobs=Array.from({length:meta.parts},(_,i)=>packedBytes(i));
 for(let part=0;part<jobs.length;part++){
  const bytes=await jobs[part];await textures;
  for(const record of meta.batches.filter(q=>q.part===part)){
   const geo=decode(bytes,record);
   const mesh=new THREE.Mesh(geo,material(record.tex));
   mesh.name='Library / '+record.area+' / '+record.tex;mesh.userData.sector=record.area;
   if(rest[record.group]){mesh.matrix.copy(rest[record.group]);mesh.matrixAutoUpdate=false;}
   groups[record.group].add(mesh);
   progress(.44+.56*(++done/meta.batches.length));
  }
  await new Promise(resolve=>setTimeout(resolve,0));
 }
 return root;
}
