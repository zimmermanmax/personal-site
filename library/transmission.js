import * as THREE from 'three';

// Copy the finished scene only under the glass. The ship, books and
// grains of the desk behind it share the exact same camera and exposure.
export function transmission(mesh){
 const material=mesh.material,{uniforms}=material,range=mesh.geometry.boundingBox;
 const p=new THREE.Vector4(),corner=new THREE.Vector2(),tv=new THREE.Matrix4();
 const targets=new WeakMap();
 mesh.renderOrder=3;
 mesh.onBeforeRender=(renderer,scene,camera)=>{
  const crop=uniforms.backplateRect.value;
  crop.set(0,0,0,0);
  material.uniformsNeedUpdate=true;material.depthWrite=false;
  const rt=renderer.getRenderTarget();
  if(!rt||rt.texture.type!==THREE.HalfFloatType||camera.userData.pane)return;
  const width=rt.width,height=rt.height;
  tv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
  let left=width,right=0,top=0,bottom=height,front=0;
  for(let j=0;j<8;j++){
   p.set((j&1?range.max:range.min).x,(j&2?range.max:range.min).y,(j&4?range.max:range.min).z,1).applyMatrix4(tv);
   if(p.w<=camera.near)continue;
   front++;
   const x=(.5*p.x/p.w+.5)*width,y=(.5*p.y/p.w+.5)*height;
   left=Math.min(left,x);right=Math.max(right,x);bottom=Math.min(bottom,y);top=Math.max(top,y);
  }
  // A near-plane crossing can place a corner behind the viewer. Copy
  // the clipped region conservatively instead of mirroring that point.
  if(!front)return;
  if(front<8){left=bottom=0;top=height;right=width;}
  left=Math.max(0,left);bottom=Math.max(0,bottom);
  right=Math.min(width,right);top=Math.min(height,top);
  if(right-left<2||top-bottom<2)return;
  const needX=Math.min(width,Math.ceil((right-left+64)/128)*128);
  const needY=Math.min(height,Math.ceil((top-bottom+64)/128)*128);
  let tex=targets.get(rt);
  if(!tex||tex.image.width<needX||tex.image.height<needY||tex.image.width>width||tex.image.height>height){
   const nextX=Math.min(width,Math.max(needX,tex?.image.width||0)),nextY=Math.min(height,Math.max(needY,tex?.image.height||0));
   tex?.dispose();
   tex=new THREE.FramebufferTexture(nextX,nextY);tex.type=THREE.HalfFloatType;
   tex.minFilter=tex.magFilter=THREE.LinearFilter;tex.needsUpdate=true;
   targets.set(rt,tex);
  }
  const w=tex.image.width,h=tex.image.height;
  corner.set(Math.max(0,Math.min(width-w,Math.floor((left+right-w)*.5))),Math.max(0,Math.min(height-h,Math.floor((top+bottom-h)*.5))));
  renderer.copyFramebufferToTexture(tex,corner);
  uniforms.backplate.value=tex;
  crop.set(corner.x,corner.y,w,h);
  uniforms.focalPixels.value=.5*height*camera.projectionMatrix.elements[5];
  // The inner hull is also front-facing on the far side. Once the
  // background is available, keep the closest wall and its real depth
  // for the reflection rays and for reprojection of the next frame.
  material.depthWrite=true;
 };
}
export const lensCode=`
#ifdef CURVED_GLASS
uniform sampler2D backplate;
uniform vec4 backplateRect;
uniform float focalPixels;
vec3 transmit(vec3 p,vec3 V,vec3 N,vec3 reflectedColor,float fresnel){
 bool lens=p.y<.74;
 float incidence=clamp(dot(V,N),0.,1.);
 vec3 bend=refract(-V,N,1./1.513);
 // The vessel turns 8 degrees on its plinth. The measured barrel has a
 // 141 mm outer radius, a 1.3 mm wall and a 40 mm neck. Bend through
 // both interfaces, using the local curvature at the second surface.
 vec3 axis=vec3(.990268,0.,.139173);
 float axial=dot(p-vec3(3.02727,.959282,-4.076762),axis);
 float barrel=1.-smoothstep(.475,.611,axial);
 float radius=lens?.18:mix(.04032,.14112,barrel);
 float path=(lens?.00285:.001344)/max(.55,-dot(bend,N));
 vec3 tangent=bend-N*dot(bend,N);
 float cylinder=smoothstep(.033,.070,axial)*(1.-smoothstep(.462,.513,axial))+smoothstep(.603,.622,axial);
 if(!lens)tangent-=cylinder*axis*dot(axis,tangent);
 vec3 exitN=normalize(N+(lens?-1.:1.)*path*tangent/radius);
 // The cylindrical barrel and the rolled end have different principal
 // curvatures. Only the final roll turns as tightly as a 9 mm radius.
 vec3 across63=cross(axis,N);
 across63*=inversesqrt(max(.00001,dot(across63,across63)));
 vec3 turn63=cross(N,across63);
 float heel63=1.-smoothstep(.014,.058,axial);
 float roll63=smoothstep(.681,.696,axial);
 float shoulder63=smoothstep(.467,.536,axial)*(1.-smoothstep(.555,.600,axial));
 float arc63=109.*roll63+8.9*shoulder63+12.8*heel63;
 float side63=length(cross(axis,N))/max(.035,radius);
 vec3 slope63=turn63*(arc63*dot(turn63,bend))+across63*(side63*dot(across63,bend));
 if(!lens)exitN=normalize(N+path*slope63);
 vec3 outRay=refract(bend,exitN,1.513);
 float internal=1.-smoothstep(.002,.04,dot(outRay,outRay));
 // Snell's discriminant goes through zero continuously while the GLSL
 // transmitted vector switches between zero and unit length. Integrate
 // that boundary over the pixel before displacing the existing copy.
 float d63=dot(bend,exitN);
 float discriminant63=1.-(1.513*1.513)*(1.-d63*d63);
 float spread63=clamp(.015+.63*fwidth(discriminant63),.015,.164);
 if(!lens){
  float leave63=smoothstep(.0,spread63,discriminant63);
  internal=1.-leave63;
  outRay=mix(-V,outRay,leave63);
 }
 float beyond=lens?.008:radius*mix(.48,1.06,incidence);
 vec3 travel=bend*path+outRay*beyond;
 vec3 dp=mat3(viewMatrix)*travel,v=mat3(viewMatrix)*(-V);
 vec2 slope=v.xy/max(.12,-v.z);
 float range=max(.06,-v.z*distance(p,cameraPosition)-dp.z);
 vec2 delta=(dp.xy+slope*dp.z)*(focalPixels/range);
 // Limit the separation at glancing angles. Near the viewport edge
 // ease into the local reflection rather than smearing the last column.
 delta*=min(1.,27./max(.001,length(delta)));
 vec2 local=gl_FragCoord.xy-backplateRect.xy;
 vec2 edge=min(local+delta,backplateRect.zw-local-delta);
 float valid=smoothstep(-1.,2.,min(edge.x,edge.y));
 vec2 uv=(local+delta*valid)/backplateRect.zw;
 vec2 dispersal=delta*.013*valid/backplateRect.zw;
 vec3 through=vec3(textureLod(backplate,uv-dispersal,0.).r,textureLod(backplate,uv,0.).g,textureLod(backplate,uv+dispersal,0.).b);
 float rim=1.-incidence;
 float alignment=abs(dot(V,axis));
 float thickness=1.+.81*alignment*alignment*alignment+.69*rim*rim;
 // A thin, near-neutral wall. Visibility through this glass does not
 // switch to an opaque dark tint at dusk. Retain the heavier heel, the
 // curved shoulder and a longer path when viewed along the bottle axis.
 float edge57=1.-smoothstep(.04,.42,incidence);
 float heel57=1.-smoothstep(.016,.071,axial);
 float mouth57=smoothstep(.659,.693,axial);
 float weight57=1.+.63*edge57+.23*heel57+.48*mouth57;
 vec3 density=lens?vec3(.042,.034,.031):vec3(.124,.144,.189)*weight57;
 if(!lens)reflectedColor*=mix(.93,.739,dusk)*(1.-.279*edge57);
 if(!lens)density*=1.-.21*dusk*barrel;
 through*=exp(-density*thickness);
 if(!lens){
  // Loss on the return path through the second wall. Keep the direct
  // picture-light and fire highlights on the first surface.
  float skim63=1.-smoothstep(.064,.431,incidence);
  float view63=.16+.84*(1.-dusk);
  float wall63=smoothstep(.036,.078,axial);
  float edge63=skim63*wall63;
  through*=1.-edge63*vec3(.122,.152,.197)*(.50+.50*view63);
  reflectedColor*=1.-(.171*edge63+.205*internal*wall63)*(.43+.57*view63);
  // Slightly stronger colour separation in the second glass wall
  // on the north side. The heavy, dark heel keeps its original tint.
  float sky63=smoothstep(.18,.88,-outRay.z)*barrel*wall63*(1.-dusk);
  through*=vec3(1.)-sky63*vec3(.018,.049,.093);
  if(axial>.673){
   // Test the refracted segment against the measured cork. It enters
   // at 688.8 mm and flares under the rolled lip, with a 38.1 mm radius.
   vec3 at63=p-vec3(3.02727,.959282,-4.076762)+path*bend;
   float s63=dot(at63,axis);
   vec3 q63=at63-axis*s63;
   float along63=dot(outRay,axis);
   vec3 r63=outRay-axis*along63;
   float axis63=along63<0.?min(-.001,along63):max(.001,along63);
   vec2 ends63=(vec2(.6888,.7549)-s63)/axis63;
   float a63=max(0.,min(ends63.x,ends63.y));
   float b63=max(a63,max(ends63.x,ends63.y));
   float nearest63=clamp(-dot(q63,r63)/max(.00001,dot(r63,r63)),a63,b63);
   float bore63=length(q63+nearest63*r63);
   float cork63=(1.-smoothstep(.0351,.0406,bore63))*(1.-smoothstep(.091,.144,nearest63));
   float pressure63=smoothstep(.687,.703,axial);
   float seat63=pressure63*(.462+.183*cork63+.135*alignment);
   float rollLoss63=seat63*mix(.973,.826,dusk);
   through*=vec3(1.)-vec3(1.,.947,.842)*rollLoss63;
   reflectedColor*=1.-.443*seat63;
  }
 }
 vec3 ray=reflect(-V,N);
 vec3 desk=normalize(vec3(4.73,1.24,-4.12)-p),side=normalize(vec3(3.15,1.10,-3.021)-p);
 float flash=pow(max(0.,dot(ray,desk)),239.)+pow(max(0.,dot(ray,side)),174.);
 if(lens){
  reflectedColor+=vec3(1.,.622,.278)*flash*5.4;
 }else{
  // The two fabric diffusers spread their light over a much larger
  // angle than the bare bulb. Only the lower opening returns a glint.
  float rim57=1.-smoothstep(.43,.88,incidence);
  vec2 lamp57=max(vec2(0.),vec2(dot(ray,desk),dot(ray,side)));
  vec2 soft57=pow(lamp57,vec2(103.,70.));
  float direct57=dot(soft57,vec2(.235,.142))+flash*.18;
  reflectedColor+=vec3(1.,.58,.236)*direct57*(1.-.43*rim57);
  // Project the reflected ray onto the real 750 mm picture-light
  // strip. Integrate across the pixel to preserve a stable narrow line.
  vec3 source57=vec3(.530,3.30452,-4.275)-p;
  float cross57=length(ray.xy);
  float depth57=dot(ray.xy,source57.xy)/max(.05,cross57*cross57);
  float along57=source57.z-depth57*ray.z;
  float offset57=dot(source57.xy,vec2(-ray.y,ray.x))/max(.21,cross57);
  float width57=.00682;
  float focus57=length(vec2(width57,.372*fwidth(offset57)));
  float ends57=.013+.48*min(.44,fwidth(along57));
  float cut57=1.-smoothstep(.294-ends57,.294+ends57,abs(along57));
  float reed57=exp(-pow(abs(offset57)/focus57,2.))*cut57*width57/focus57;
  float head57=smoothstep(.19,.67,cross57)*smoothstep(.04,.75,depth57);
  reflectedColor+=vec3(1.,.815,.646)*reed57*head57*48.;
  // A second glint travels over the rounded heel when it faces the
  // hearth. Its projection moves with the normal, including at the neck.
  vec3 log57=vec3(.406,.404,-4.275)-p;
  float reach57=dot(log57,ray);
  vec3 miss57=log57-ray*reach57;
  vec2 size57=vec2(.074,.157);
  vec2 span57=.46*fwidth(miss57.yz);
  vec2 softH57=sqrt(size57*size57+span57*span57);
  vec2 tap57=miss57.yz/softH57;
  float spark57=exp(-dot(tap57,tap57))*smoothstep(.7,2.,reach57);
  float fire57=spark57*(size57.x*size57.y)/(softH57.x*softH57.y);
  reflectedColor+=vec3(1.,.357,.098)*fire57*(19.+27.*rim57)*clamp(pulse,.68,1.43);
 }
 float reflectance=clamp(fresnel+.024*rim*rim,.041,.98);
 reflectance=mix(reflectance,.96,internal);
 return mix(through,reflectedColor,reflectance);
}
#endif
`;
