import * as THREE from 'three';

// Each window is the near plane of an asymmetric reflected camera. Cached
// frames remain correct when a reader looks around without moving their head.
export const paneData={
 northLight:{value:null},eastLight:{value:null},southLight:{value:null},doorLight:{value:null},
 paneFade:{value:new THREE.Vector4()}
};
export const panesGLSL=`
#ifdef WINDOW_PANE
uniform sampler2D northLight,eastLight,southLight,doorLight;
uniform vec4 paneFade;
vec3 glassView(vec3 e,vec3 p){
 if(p.z< -8.35)return mix(e,texture2D(northLight,vec2(1.-p.x/9.,p.y/6.32)).rgb,paneFade.x);
 if(p.x>8.98)return mix(e,texture2D(eastLight,vec2(-p.z/8.4,p.y/6.32)).rgb,paneFade.y);
 if(p.z>2.8)return mix(e,texture2D(doorLight,vec2((p.x-3.68)/2.48,p.y/2.6)).rgb,paneFade.w);
 if(p.z>.1&&p.x>5.84)return mix(e,texture2D(southLight,vec2((p.x-5.84)/3.,p.y/6.32)).rgb,paneFade.z);
 return e;
}
#endif
`;
export function createPanes(renderer,scene,room,crop,weather,optics){
 if(!optics.hdr||matchMedia('(max-width:760px), (pointer:coarse)').matches||navigator.deviceMemory<=4)return ()=>{};
 const panels=[
  ['northLight',[9,0,-8.409],[0,0,1],9,6.32,704,496],
  ['eastLight',[9.009,0,0],[-1,0,0],8.4,6.32,656,496],
  ['southLight',[5.84,0,.139],[0,0,-1],3,6.32,256,512],
  ['doorLight',[3.68,0,2.843],[0,0,-1],2.48,2.6,256,256]
 ].map(([name,lo,n,w,h,x,y],idx)=>{
  const base=new THREE.Vector3(...lo),normal=new THREE.Vector3(...n),right=normal.clone().cross(new THREE.Vector3(0,1,0));
  const hi=base.clone().addScaledVector(right,w);hi.y=h;
  const bounds=new THREE.Box3().setFromPoints([lo,hi].map(p=>p.isVector3?p:base)).expandByScalar(.015);
  return {idx,base,normal,right,w,h,x,y,name,bounds,cam:new THREE.PerspectiveCamera(),eye:new THREE.Vector3(1e3,0,0),time:-1e5,key:'',alpha:0};
 });
 const glass=[];
 room.traverse(o=>{
  if(o.isMesh&&(Array.isArray(o.material)?o.material[0]:o.material)?.defines?.WINDOW_PANE)glass.push(o);
 });
 const view=new THREE.Frustum(),proj=new THREE.Matrix4(),v=new THREE.Vector3(),dest=new THREE.Vector3();
 let last=-1e3,stationary=0;
 const previous=new THREE.Vector3();
 return function reflect(camera,now,dusk,selected,ladder,mechanisms,active){
  const eye=camera.position;
  if(previous.distanceToSquared(eye)>1e-7||active){stationary=now;previous.copy(eye);}
  view.setFromProjectionMatrix(proj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const key=[selected,ladder,mechanisms.foyer,mechanisms.television].join('/');
  let next=null,priority=-1;
  for(const q of panels){
   const d=v.subVectors(eye,q.base).dot(q.normal);
   const on=d>.05&&eye.z<2.8&&view.intersectsBox(q.bounds);
   const err=eye.distanceTo(q.eye),amount=q.key===key?1-THREE.MathUtils.smoothstep(err,.012,.43):0;
   const light=1-THREE.MathUtils.smoothstep(Math.abs(dusk-(q.dusk??-10)),.015,.38);
   q.alpha=Math.min(q.alpha+.115,amount*light);
   paneData.paneFade.value.setComponent(q.idx,on?q.alpha:0);
   if(!on||now-stationary<135||now-last<95||selected!=null||optics.moving)continue;
   const dirty=err>.009||q.key!==key||Math.abs(dusk-q.dusk)>.01;
   const age=now-q.time;
   if(!dirty&&age<1650)continue;
   const urgency=(dirty?1e6:0)+Math.min(1e5,age)-d*60;
   if(urgency>priority){priority=urgency;next=q;}
  }
  if(!next)return;
  const q=next,{normal,base,right,w,h,cam}=q;
  const d=v.subVectors(eye,base).dot(normal),left=-v.dot(right),bottom=-eye.y;
  cam.userData.pane=true;cam.position.copy(eye).addScaledVector(normal,-2*d);
  cam.lookAt(dest.copy(cam.position).add(normal));cam.updateMatrixWorld();
  cam.near=d+.026;cam.far=d+21;
  const s=cam.near/d;
  cam.projectionMatrix.makePerspective(left*s,(left+w)*s,(bottom+h)*s,bottom*s,cam.near,cam.far);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  q.rt??=new THREE.WebGLRenderTarget(q.x,q.y,{type:THREE.HalfFloatType,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
  const oldTarget=renderer.getRenderTarget(),outside=weather.exterior.visible,visible=glass.map(o=>o.visible);
  try{
   crop(cam);weather.exterior.visible=false;glass.forEach(o=>o.visible=false);
   renderer.setRenderTarget(q.rt);renderer.render(scene,cam);
  }finally{
   renderer.setRenderTarget(oldTarget);glass.forEach((o,i)=>o.visible=visible[i]);
   weather.exterior.visible=outside;crop(camera);
  }
  paneData[q.name].value=q.rt.texture;q.eye.copy(eye);q.dusk=dusk;q.key=key;q.time=last=now;
 };
}
