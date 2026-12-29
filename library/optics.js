import * as THREE from 'three';

// One linear scene render. Shelf, fire, furniture and trees share depth and
// exposure. The book in hand and the interface stay sharp above the room.
const vertex=`
varying vec2 at;
void main(){at=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`;
const cameraSpace=`
varying vec2 at;
uniform vec2 px,plane,lens;
uniform sampler2D depthMap;
float distanceAt(vec2 u){
 float d=texture2D(depthMap,u).r;
 return plane.x*plane.y/(plane.y-d*(plane.y-plane.x));
}
vec3 point(vec2 u){return vec3((2.*u-1.)*lens,-1.)*distanceAt(u);}
`;
const contact=cameraSpace+`
vec3 closest(vec3 a,vec3 b){return abs(a.z)<abs(b.z)?a:b;}
void main(){
 vec2 p=(floor(at/px)+.5)*px;
 vec3 c=point(p);
 float z=-c.z;
 if(z>13.){gl_FragColor=vec4(1.,z,0.,1.);return;}
 // Choose the same side of a depth break for each tangent. This keeps a
 // dark outline from appearing on foreground spines and window bars.
 vec3 dx=closest(point(p+vec2(px.x,0.))-c,c-point(p-vec2(px.x,0.)));
 vec3 dy=closest(point(p+vec2(0.,px.y))-c,c-point(p-vec2(0.,px.y)));
 vec3 n=normalize(cross(dx,dy)+vec3(0.,0.,1.e-12));
 float metres=2.*px.y*lens.y*z;
 float radius=clamp(.092+.044*z,.096,.32);
 float span=min(79.,radius/metres);
 float offset=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 vec2 d=vec2(cos(6.28318*offset),sin(6.28318*offset));
 float shade=0.;
 for(int i=0;i<16;i++){
  float t=(float(i)+offset)*.0625;
  vec2 v=p+round((1.25+t*t*span)*d)*px;
  vec3 a=point(v)-c;
  float r2=dot(a,a);
  float h=dot(a,n)-.0006-.24*metres;
  float w=max(0.,1.-r2/(radius*radius));
  shade+=clamp(h*inversesqrt(max(1.e-9,r2))-.048,0.,1.)*w;
  d=mat2(-.73737,.67549,-.67549,-.73737)*d;
 }
 float visibility=exp(-shade*.19*(1.-smoothstep(7.,13.,z)));
 gl_FragColor=vec4(visibility,z,0.,1.);
}`;
const glare=`
varying vec2 at;
uniform vec2 px;
uniform sampler2D lightMap;
vec3 source(vec2 u){
 vec3 c=max(vec3(0.),texture2D(lightMap,u).rgb);
 float y=max(c.r,max(c.g,c.b));
 return min(c,vec3(9.))*smoothstep(1.12,3.6,y);
}
void main(){
 vec2 o=px*1.05;
 gl_FragColor=vec4(.25*(source(at+o)+source(at-o)+source(at+vec2(-o.x,o.y))+source(at+vec2(o.x,-o.y))),1.);
}`;
const soften=`
varying vec2 at;
uniform sampler2D sourceMap;
uniform vec2 stepUV;
void main(){
 vec3 c=texture2D(sourceMap,at).rgb*.196;
 for(int i=0;i<4;i++){
  vec2 delta=stepUV*(1.38+float(i)*2.);
  float w=i==0?.256:(i==1?.109:(i==2?.031:.006));
  c+=w*(texture2D(sourceMap,at-delta).rgb+texture2D(sourceMap,at+delta).rgb);
 }
 gl_FragColor=vec4(c,1.);
}`;
const develop=cameraSpace+`
uniform sampler2D lightMap,shadeMap,bloomMap;
uniform vec2 small;
void main(){
 float z=distanceAt(at);
 vec2 q=at/small-.5, cell=(floor(q+.5)+.5)*small, f=fract(q+.5)-.5;
 float total=.055,visible=.055;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
  vec2 o=vec2(float(i),float(j));
  vec2 t=texture2D(shadeMap,cell+o*small).rg;
  float w=1./(1.+dot(o-f,o-f)*1.32);
  float jump=abs(z-t.y)/(.004+.0095*min(6.,z));
  w/=1.+jump*jump;
  total+=w;visible+=t.x*w;
 }
 vec3 c=texture2D(lightMap,at).rgb;
 float lum=dot(c,vec3(.2126,.7152,.0722));
 c*=mix(visible/total,1.,smoothstep(.51,1.28,lum));
 c+=texture2D(bloomMap,at).rgb*.099;
 // Smooth optical falloff. Never darken the separate inspection view.
 vec2 r=at-.5;c*=1.-.355*dot(r,r);
 gl_FragColor=vec4(max(c,vec3(0.)),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
export function createOptics(renderer){
 const gl=renderer.getContext();
 const enabled=renderer.extensions.has('EXT_color_buffer_float');
 const direct={hdr:false,render(scene,camera){renderer.render(scene,camera);}};
 if(!enabled)return direct;
 const lean=matchMedia('(pointer: coarse), (max-width: 760px)').matches||navigator.deviceMemory<=4;
 const supports=gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES);
 const samples=lean?0:Array.from(supports||[]).filter(s=>s>0&&s<=4).sort((a,b)=>a-b)[0]||0;
 // Keep the same camera response and scene in both paths. A GPU that
 // misses frames while turning can trade supersampling for lower latency.
 // The sharp pass resumes at rest. Both targets remain resident so walking
 // never allocates a new render buffer at each footstep.
 const sharp=pipeline(renderer,samples,1);
 let travelling,slow=false,first=0,previous=0,average=16,settle=0;
 const last=new THREE.Matrix4();
 return {hdr:true,get moving(){return slow&&performance.now()<settle;},render(scene,camera){
  const now=performance.now(),elapsed=now-previous;previous=now;
  if(!last.equals(camera.matrixWorld)){
   last.copy(camera.matrixWorld);settle=now+235;
  }
  if(elapsed>4&&elapsed<110&&!(slow&&now<settle)){
   average=average*.92+elapsed*.08;
   if(++first>22&&average>23.8)slow=true;
   else if(first>90&&average<17.5)slow=false;
  }
  if(slow&&now<settle){
   travelling??=pipeline(renderer,0,lean?.83:.762);
   travelling(scene,camera);
  }else sharp(scene,camera);
 }};
}
function pipeline(renderer,samples,scale){
 const depth=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);
 const color=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthTexture:depth,samples});
 const buffer=(settings={})=>new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false,...settings});
 const shade=buffer({format:THREE.RGFormat,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
 const bloom=buffer(),blur=buffer();
 const triangle=new THREE.BufferGeometry();
 triangle.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
 const screen=new THREE.Camera(),mesh=new THREE.Mesh(triangle,null);
 mesh.frustumCulled=false;
 const pair=()=>new THREE.Vector2();
 const px=pair(),small=pair(),plane=pair(),lens=pair(),across=pair(),up=pair();
 const shared={px,plane,lens,depthMap:depth,lightMap:color.texture};
 function pass(fragmentShader,params,toneMapped=false){
  const uniforms=Object.fromEntries(Object.entries(params).map(([name,value])=>[name,{value}]));
  const mat=new THREE.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader,depthTest:false,depthWrite:false,toneMapped});
  return target=>{mesh.material=mat;renderer.setRenderTarget(target);renderer.render(mesh,screen);};
 }
 const horizon=pass(contact,shared),hot=pass(glare,shared);
 const horizontal=pass(soften,{sourceMap:bloom.texture,stepUV:across}),vertical=pass(soften,{sourceMap:blur.texture,stepUV:up});
 const finish=pass(develop,{...shared,small,shadeMap:shade.texture,bloomMap:bloom.texture},true);
 const size=pair();
 function resize(){
  renderer.getDrawingBufferSize(size);
  const w=Math.max(1,Math.round(size.x*scale)),h=Math.max(1,Math.round(size.y*scale));
  if(w===color.width&&h===color.height)return;
  color.setSize(w,h);shade.setSize(Math.ceil(w/2),Math.ceil(h/2));
  for(const target of [bloom,blur])target.setSize(Math.ceil(w/4),Math.ceil(h/4));
  px.set(1/w,1/h);small.set(1/shade.width,1/shade.height);
  across.set(1.38/bloom.width,0);up.set(0,1.38/bloom.height);
 }
 renderer.info.autoReset=false;
 return (scene,camera)=>{
  resize();plane.set(camera.near,camera.far);
  lens.set(1/camera.projectionMatrix.elements[0],1/camera.projectionMatrix.elements[5]);
  renderer.info.reset();renderer.setRenderTarget(color);renderer.render(scene,camera);
  horizon(shade);hot(bloom);horizontal(blur);vertical(bloom);finish(null);
 };
}
