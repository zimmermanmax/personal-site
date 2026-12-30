import * as THREE from 'three';

// This is raw geometry data, in centimetres. It shares the axes of the
// Blender captures but has reversed Z to run south to north through the room.
export const reachUniforms={roomDistance:{value:null}};
async function distanceField(small){
 if(small)return null;
 try{
  const response=await fetch('./assets/light31/scatter.bin');
  if(!response.ok)throw Error('Missing distance field');
  let raw=new Uint8Array(await response.arrayBuffer());
  if(raw[0]===31&&raw[1]===139){
   const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
   raw=new Uint8Array(await new Response(stream).arrayBuffer());
  }
  if(raw.length!==108*78*101)throw Error('Incomplete distance field');
  const tex=new THREE.Data3DTexture(raw,108,78,101);
  tex.format=THREE.RedFormat;
  tex.minFilter=tex.magFilter=THREE.LinearFilter;
  tex.needsUpdate=true;
  return tex;
 }catch(err){console.warn('Using the room bounds for reflection parallax.',err);return null;}
}

// Six GGX integrals per viewpoint. Keep them as separate, padded patches in
// log radiance so filtering cannot mix the poles or bleed across viewpoints.
export async function radiance(small){
 const [im,field]=await Promise.all([new THREE.ImageLoader().loadAsync('./assets/light30/radiance.webp'),distanceField(small)]);
 reachUniforms.roomDistance.value=field;
 const c=document.createElement('canvas'), w=c.width=small?200:400, h=c.height=small?152:304;
 const ctx=c.getContext('2d',{willReadFrequently:true,alpha:false});
 const pixels=new Uint8Array(w*h*4*40);
 for(let i=0;i<40;i++){
  ctx.drawImage(im,i%4*400,Math.floor(i/4)*304,400,304,0,0,w,h);
  pixels.set(ctx.getImageData(0,0,w,h).data,i*w*h*4);
 }
 const tex=new THREE.DataArrayTexture(pixels,w,h,40);
 tex.minFilter=tex.magFilter=THREE.LinearFilter;tex.generateMipmaps=false;
 tex.needsUpdate=true;
 return tex;
}
export const reflectedLight=`
vec4 ggxRegion(int level){
 if(level<1)return vec4(4.,4.,384.,192.);
 if(level==1)return vec4(4.,204.,192.,96.);
 if(level==2)return vec4(204.,204.,96.,48.);
 if(level==3)return vec4(308.,204.,48.,24.);
 if(level==4)return vec4(308.,238.,24.,12.);
 return vec4(342.,238.,24.,12.);
}
vec3 readLight(vec2 uv,float index){
 vec3 logE=textureLod(reflectionMap,vec3(uv,index),0.).rgb;
 return (exp2(logE*11.)-1.)*(1./64.);
}
vec3 measured(vec3 hit,vec3 origin,float index,float f,vec4 a,vec4 b){
 vec3 d=normalize(hit-origin);
 vec2 uv=vec2(.5+atan(d.x,-d.z)*.159154943,.5-asin(clamp(d.y,-1.,1.))*.318309886);
 vec2 uv0=(a.xy+uv*a.zw)/vec2(400.,304.),uv1=(b.xy+uv*b.zw)/vec2(400.,304.);
 float layer=index+20.*step(1.,dusk);
 vec3 e=mix(readLight(uv0,layer),readLight(uv1,layer),f);
 if(dusk>0.&&dusk<1.)e=mix(e,mix(readLight(uv0,index+20.),readLight(uv1,index+20.),f),dusk);
 return e;
}
// Triangulate the station grid. Shared edges have zero weight on the
// opposite vertex. Reflecting surfaces are projected onto the room bounds
// before conversion into the local tangent direction of each capture.
vec3 volumeLight(vec3 p,vec3 hit,bool loft,float f,vec4 a,vec4 b){
 vec3 x=loft?vec3(1.64,4.4,7.32):vec3(1.24,3.4,5.86);
 float x3=loft?7.32:7.91,columns=loft?3.:4.;
 float x0=p.x<x.y?x.x:(p.x<x.z||loft?x.y:x.z);
 float x1=p.x<x.y?x.y:(p.x<x.z||loft?x.z:x3);
 float col=p.x<x.y?0.:(p.x<x.z||loft?1.:2.);
 float z0=loft?1.14:(-p.z<4.275?1.46:4.275);
 float z1=loft?5.92:(-p.z<4.275?4.275:6.92);
 float y=loft?4.68:1.465;
 float row=loft?12.:(-p.z<4.275?0.:4.);
 vec2 st=smoothstep(vec2(x0,z0),vec2(x1,z1),p.xz*vec2(1.,-1.));
 vec3 weights=vec3(1.-max(st.x,st.y),abs(st.x-st.y),min(st.x,st.y));
 vec3 light=vec3(0.);
 for(int i=0;i<3;i++){
  if(weights[i]<.0001)continue;
  bool right=i==2||(i==1&&st.x>=st.y),north=i==2||(i==1&&st.x<st.y);
  float id=row+col+(right?1.:0.)+(north?columns:0.);
  light+=weights[i]*measured(hit,vec3(right?x1:x0,y,north?-z1:-z0),id,f,a,b);
 }
 return light;
}
vec3 reflectBox(vec3 p,vec3 r,vec3 lo,vec3 hi){
 p=clamp(p,lo+.015,hi-.015);
 vec3 t=(mix(lo,hi,step(vec3(0.),r))-p)/(r+mix(vec3(-.00001),vec3(.00001),step(vec3(0.),r)));
 return p+r*min(t.x,min(t.y,t.z));
}
#if defined(ROOM_DISTANCE) && !defined(WINDOW_PANE)
uniform highp sampler3D roomDistance;
// Reproject the linear-light probes onto nearby geometry as the eye moves.
// For glass panes the higher-resolution mirror cameras have their own depth.
vec3 roomParallax(vec3 p,vec3 ray,vec3 box,float rough){
 float fade=smoothstep(.35,.52,rough);
 fade=max(fade,smoothstep(4.25,6.5,distance(p,cameraPosition)));
 if(fade>=1.||textureSize(roomDistance,0).x<2||p.z>-.04||p.z< -8.4||p.x<0.||p.x>9.)return box;
 float end=distance(box,p),best=end;
 // Integrate the chances of a nearby hit front-to-back. The gradient
 // must turn down before accepting a hit. That avoids reflecting the
 // same surface when the eye turns almost parallel to it.
 bool parquet=abs(vKind-1.)<.5&&abs(p.y-.0091)<.002&&vN.y>.8;
 float t=.10,clearance=0.,remaining=1.;
 for(int i=0;i<8;i++){
  if(t>=end||remaining<=0.)break;
  vec3 point=(p+t*ray)/vec3(9.,6.5,-8.4);
  float d=2.55*textureLod(roomDistance,point,0.).r;
  // The footprint of an oiled board broadens along a reflected ray.
  // Bound partial hits where the cone grazes a distant occluder.
  float width=parquet?.014+.05*max(0.,t-.42):.014;
  float edge=.038+(parquet?.018:.012)*(t-.10);
  float hit=smoothstep(0.,width,clearance-d)*(1.-smoothstep(parquet?.019:.023,edge,d));
  float weight=remaining*hit;
  best-=(end-t)*weight;
  remaining-=weight;
  clearance=max(clearance,d);
  t+=max(.10,.62*d);
 }
 float support=(1.-fade)*smoothstep(.0,.065,end-best);
 if(parquet){
  // Mix in inverse range. A linear blend in metres pulls a nearby
  // reflection toward the wall. Include the 1.465 m probe elevation
  // when estimating the ranges from the capture to the two hits.
  support*=(end+1.465)/(1.465+mix(best,end,support));
 }
 return mix(box,p+ray*best,support);
}
#endif
vec3 reflected(vec3 r,float rough){
 float lod=clamp((rough-.045)/.135,0.,1.)+clamp((rough-.18)/.13,0.,1.)
    +clamp((rough-.31)/.145,0.,1.)+clamp((rough-.455)/.185,0.,1.)+clamp((rough-.64)/.22,0.,1.);
 int l=min(int(lod),4);float f=lod-float(l);vec4 a=ggxRegion(l),b=ggxRegion(l+1);
 vec3 p=vP;
 float vestibule=smoothstep(-.24,.39,p.z)*(1.-smoothstep(1.32,1.75,abs(p.x-4.925)))*(1.-smoothstep(2.8,3.12,p.y));
 float porch=smoothstep(2.54,3.23,p.z);
 vec3 e=vec3(0.);
 if(vestibule<1.&&porch<1.){
  vec3 hit=reflectBox(p,r,vec3(.25,.02,-8.415),vec3(9.015,6.24,-.04));
  #if defined(ROOM_DISTANCE) && !defined(WINDOW_PANE)
   hit=roomParallax(p,r,hit,rough);
  #endif
  float high=smoothstep(2.64,3.98,p.y);
  if(high<1.)e=volumeLight(p,hit,false,f,a,b);
  if(high>0.)e=mix(e,volumeLight(p,hit,true,f,a,b),high);
 }
 if(vestibule>0.&&porch<1.){
  vec3 hit=reflectBox(p,r,vec3(3.55,0.,0.),vec3(6.30,3.,2.85));
  e=mix(e,measured(hit,vec3(4.925,1.51,1.34),18.,f,a,b),vestibule);
 }
 if(porch>0.)e=mix(e,measured(vec3(4.925,1.54,4.74)+r,vec3(4.925,1.54,4.74),19.,f,a,b),porch);
 return e;
}`;
