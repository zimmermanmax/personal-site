import * as THREE from 'three';

// Sample the actual ship, pages, or tabletop through the curved glass.
// Copy only the patch under the projected outline, after opaque objects
// have written color and depth. Keep transmission entirely in linear light.
export function transmission(mesh){
 const {uniforms}=mesh.material;
 const range=mesh.geometry.boundingBox,p=new THREE.Vector3(),corner=new THREE.Vector2(),tv=new THREE.Matrix4();
 const targets=new WeakMap();
 mesh.renderOrder=3;
 mesh.onBeforeRender=(renderer,scene,camera)=>{
  const crop=uniforms.backplateRect.value;
  crop.set(0,0,0,0);
  const rt=renderer.getRenderTarget();
  mesh.material.uniformsNeedUpdate=true;
  if(!rt||rt.texture.type!==THREE.HalfFloatType||camera.userData.pane)return;
  const width=rt.width,height=rt.height;
  tv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
  let left=width,right=0,top=0,bottom=height;
  for(let j=0;j<8;j++){
   p.set((j&1?range.max:range.min).x,(j&2?range.max:range.min).y,(j&4?range.max:range.min).z).applyMatrix4(tv);
   const x=(p.x*.5+.5)*width,y=(p.y*.5+.5)*height;
   left=Math.min(left,x);right=Math.max(right,x);bottom=Math.min(bottom,y);top=Math.max(top,y);
  }
  if(Math.min(width,right)-Math.max(left,0)<25||Math.min(height,top)-Math.max(0,bottom)<9)return;
  const needX=Math.min(width,Math.ceil((right-left+54)/128)*128);
  const needY=Math.min(height,Math.ceil((top-bottom+54)/128)*128);
  let tex=targets.get(rt);
  if(!tex||tex.image.width<needX||tex.image.height<needY||tex.image.width>width||tex.image.height>height){
   tex?.dispose();
   tex=new THREE.FramebufferTexture(needX,needY);tex.type=THREE.HalfFloatType;
   tex.minFilter=tex.magFilter=THREE.LinearFilter;tex.needsUpdate=true;
   targets.set(rt,tex);
  }
  const w=tex.image.width,h=tex.image.height;
  corner.set(Math.max(0,Math.min(width-w,Math.floor((left+right-w)*.5))),Math.max(0,Math.min(height-h,Math.floor((top+bottom-h)*.5))));
  renderer.copyFramebufferToTexture(tex,corner);
  uniforms.backplate.value=tex;
  crop.set(corner.x,corner.y,w,h);
  uniforms.focalPixels.value=.5*height*camera.projectionMatrix.elements[5];
 };
}
export const lensCode=`
#ifdef CURVED_GLASS
uniform sampler2D backplate;
uniform vec4 backplateRect;
uniform float focalPixels;
vec3 transmit(vec3 p,vec3 V,vec3 N,vec3 reflectedColor,float fresnel){
 bool lens=p.y<.74;
 float incidence=max(0.,dot(V,N));
 vec3 bend=refract(-V,N,1./1.513);
 vec2 shift=(mat3(viewMatrix)*(bend+V)).xy;
 // A lightly curved air-filled vessel. Most of the deflection cancels
 // out again at the inside wall. At grazing angles the glass path grows.
 float depth=lens?.003:.008+.016*pow(1.-incidence,1.65);
 float scale=focalPixels/max(.092,distance(p,cameraPosition));
 vec2 delta=shift*depth*scale;
 vec2 uv=clamp((gl_FragCoord.xy-backplateRect.xy+delta)/backplateRect.zw,.002,.998);
 vec3 through=texture2D(backplate,uv).rgb;
 float path=1.-incidence;
 through*=exp(-vec3(.135,.095,.076)*(1.+2.4*path*path)*(lens?.23:1.));
 vec3 ray=reflect(-V,N),deskLamp=normalize(vec3(4.73,1.18,-4.12)-p),sideLamp=normalize(vec3(3.15,1.056,-3.021)-p);
 float flash=pow(max(0.,dot(ray,deskLamp)),165.)+pow(max(0.,dot(ray,sideLamp)),88.);
 reflectedColor+=vec3(1.,.655,.285)*flash*6.;
 return mix(through,reflectedColor,clamp(fresnel,.035,.965));
}
#endif
`;
