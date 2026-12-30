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
 float radius=lens?.18:mix(.0403,.1411,barrel);
 float path=(lens?.00285:.00132)/max(.55,-dot(bend,N));
 vec3 tangent=bend-N*dot(bend,N);
 float cylinder=smoothstep(.033,.070,axial)*(1.-smoothstep(.462,.513,axial))+smoothstep(.603,.622,axial);
 if(!lens)tangent-=cylinder*axis*dot(axis,tangent);
 vec3 exitN=normalize(N+(lens?-1.:1.)*path*tangent/radius);
 vec3 outRay=refract(bend,exitN,1.513);
 float internal=1.-smoothstep(.002,.04,dot(outRay,outRay));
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
 // Aged glass loses more blue light. Keep the reading lenses clear.
 // A clear broadside view crosses thin walls. Along the long axis the
 // rays also traverse the heel and shoulder. At dusk, compensate for
 // indirect fill already included in both the scene and reflection field.
 vec3 density=lens?vec3(.042,.034,.031):mix(vec3(.304,.349,.437),vec3(.72,.781,.758),dusk);
 if(!lens)reflectedColor*=1.-.14*dusk;
 through*=exp(-density*thickness);
 vec3 ray=reflect(-V,N);
 vec3 desk=normalize(vec3(4.73,1.24,-4.12)-p),side=normalize(vec3(3.15,1.10,-3.021)-p);
 float flash=pow(max(0.,dot(ray,desk)),239.)+pow(max(0.,dot(ray,side)),174.);
 reflectedColor+=vec3(1.,.622,.278)*flash*5.4;
 float reflectance=clamp(fresnel+.024*rim*rim,.041,.98);
 reflectance=mix(reflectance,.96,internal);
 return mix(through,reflectedColor,reflectance);
}
#endif
`;
