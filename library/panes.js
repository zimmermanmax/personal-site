import * as THREE from 'three';

// Each row stores one observation of each of the four glazing planes. Keep
// the previous one just long enough to cross a disocclusion or a light change.
// RGBA16F and depth16 share one scissored target, 13.3 MB total and two samplers.
const width=1536,height=432;
const planes=[
 ['northLight',[9,0,-8.409],[0,0,1],9,6.32,0,624,432],
 ['eastLight',[9.009,0,0],[-1,0,0],8.4,6.32,624,576,432],
 ['southLight',[5.84,0,.139],[0,0,-1],3,6.32,1200,208,432],
 ['doorLight',[3.68,0,2.843],[0,0,-1],2.48,2.6,1408,128,144]
];
const vectors=()=>({value:planes.map(()=>new THREE.Vector4(0,0,0,0))});
export const paneData={
 paneLightMap:{value:null},paneDepthMap:{value:null},
 paneRegion:vectors(),panePose:vectors(),paneOldPose:vectors(),paneBlend:vectors(),
 paneFade:{value:new THREE.Vector4(0,0,0,0)}
};
// Retain a per-window readiness flag for the room tests.
for(const [name] of planes)paneData[name]={value:null};

export const panesGLSL=`
#ifdef WINDOW_PANE
uniform sampler2D paneLightMap,paneDepthMap;
uniform vec4 paneRegion[4],panePose[4],paneOldPose[4],paneBlend[4],paneFade;
const vec2 panePx=1./vec2(${width}.,${2*height}.);

// In a reflected camera at distance D from the pane, a point Z metres
// into the room has parallax fraction t = Z/(D+Z). Perspective depth is
// affine in t, even for a window seen from a very oblique angle.
float paneDepth(vec2 uv,vec4 bounds,vec2 law){
 float z=textureLod(paneDepthMap,clamp(uv,bounds.xy,bounds.zw),0.).r;
 return mix(law.x,law.y,z);
}
// The fire's two spherical lights illuminate the room but have no mesh.
// Evaluate their finite reflected solid angles on the actual glass ray.
// The first opaque depth in that capture blocks the lights behind rails,
// books or a fold of the iron basket. Keep the captured moving flames.
// Test each emitter's own parallax against the four surrounding depth
// values. Comparing first preserves separation between rails and flames.
// Never interpolate the room depth itself across an occlusion boundary.
float visible66(float front66,vec4 chart66,vec4 depth66,vec4 bounds66){
 float z66=front66*depth66.w;
 vec2 uv66=chart66.xy+chart66.zw*(z66/(depth66.z+z66));
 vec2 pixel66=uv66/panePx-.5;
 vec2 sub66=fract(pixel66);
 vec2 at66=(floor(pixel66)+.5)*panePx;
 vec4 t66=vec4(paneDepth(at66,bounds66,depth66.xy),
               paneDepth(at66+vec2(panePx.x,0.),bounds66,depth66.xy),
               paneDepth(at66+vec2(0.,panePx.y),bounds66,depth66.xy),
               paneDepth(at66+panePx,bounds66,depth66.xy));
 vec4 first66=depth66.z*t66/(1.-t66);
 vec4 access66=smoothstep(vec4(-.008),vec4(.022),(first66-z66)/depth66.w);
 vec2 line66=mix(access66.xz,access66.yw,sub66.x);
 return mix(line66.x,line66.y,sub66.y);
}
float sphere66(vec3 offset66,float radius66,vec3 unit66,vec4 chart66,vec4 depth66,vec4 bounds66,float slope66){
 float axial66=dot(offset66,unit66);
 if(axial66<=0.)return 0.;
 vec3 shoulder66=offset66-axial66*unit66;
 float miss66=dot(shoulder66,shoulder66);
 float spread66=clamp((.00245+1.25*slope66)*axial66,.006,.049);
 float high66=radius66+spread66;
 if(miss66>=high66*high66)return 0.;
 float front66=axial66-sqrt(max(0.,radius66*radius66-miss66));
 float clear66=visible66(front66,chart66,depth66,bounds66);
 // A soft projected limb with the same integrated solid angle. The
 // smoothstep radius distribution adds spread squared over five to
 // mean squared radius. The following two factors restore both energy
 // and a gentle, centred variation through the luminous volume.
 float r266=radius66*radius66;
 float w266=spread66*spread66;
 float mass66=r266+.2*w266;
 float twiceMoment66=(r266*r266+1.2*r266*w266+.085714286*w266*w266)/mass66;
 float chord66=1.+.115*(1.-2.*miss66/twiceMoment66);
 float area66=r266/mass66;
 return clear66*area66*chord66*(1.-smoothstep(radius66-spread66,high66,sqrt(miss66)));
}
vec3 grate66(vec3 unit66,vec4 chart66,vec4 depth66,vec4 bounds66,float slope66,float valid66,vec3 live66){
 vec3 centre66=vec3(.411,.408,-4.345)-vP;
 float t66=dot(centre66,unit66);
 vec3 delta66=centre66-unit66*t66;
 if(t66<0.||dot(delta66,delta66)>.165||valid66<=.35)return vec3(0.);
 float spill66=sphere66(centre66,.179,unit66,chart66,depth66,bounds66,slope66);
 float heart66=sphere66(vec3(.268,.372,-4.206)-vP,.119,unit66,chart66,depth66,bounds66,slope66);
 // A uniform sphere emits P/(4 pi^2 r^2) per projected unit area
 // and steradian. Power, colour and radii follow the native lights.
 vec3 light66=vec3(1.,.295,.077)*mix(13.43950,13.38637,dusk)*spill66
             +vec3(1.,.233,.040)*mix(19.67610,19.94566,dusk)*heart66;
 // The recorded plume folds are already located by this mirror.
 // Give the hottest part of that same field a share of the return
 // without introducing another animation clock or a new image.
 float gas66=max(0.,live66.r-1.42*live66.g);
 float core66=smoothstep(.21,3.98,gas66);
 float folds66=.938+.302*core66;
 return light66*folds66*smoothstep(.35,.95,valid66)*clamp(pulse,.84,1.16);
}
// Integrate the two returns from a 12 mm glass plate. Use the ratio
// between front and internal Fresnel returns, since the parent material
// already sets the total reflected fraction and transmitted daylight.
vec3 plate66(vec4 front66,vec2 coord66,vec4 bounds66,vec4 tile66,vec3 unit66,vec3 hit66,float distance66,float eye66){
 if(front66.a<.93)return front66.rgb;
 bool north66=vP.z< -8.35;
 float mu66=abs(north66?unit66.z:unit66.x);
 float ct66=sqrt(1.316484+mu66*mu66);
 vec2 x66=vec2(mu66,2.316484*mu66);
 vec2 f66=(x66-ct66)/(x66+ct66);
 vec2 r66=f66*f66;
 vec2 pair66=r66/(1.+r66);
 float rear66=1.-.5*(r66.x+r66.y)/max(.0001,pair66.x+pair66.y);
 // Refraction displaces the exit point along the tangent by twice
 // thickness times tan(theta in glass). Project the same reflected
 // point at the observed depth into the actual stored camera.
 vec2 tangent66=vec2(north66?-unit66.x:-unit66.z,unit66.y);
 vec2 step66=.024*tangent66/ct66*tile66.zw/vec2(north66?9.:8.4,6.32);
 vec2 back66=coord66+step66*(eye66/(eye66+distance66));
 vec4 second66=textureLod(paneLightMap,clamp(back66,bounds66.xy,bounds66.zw),0.);
 float overlap66=smoothstep(.93,1.,min(front66.a,second66.a));
 // Opposite casework has the longest return through the slightly
 // absorbing pane. Keep the front reflection and all outdoor light.
 float west66=(1.-smoothstep(.35,.52,hit66.x))*smoothstep(.28,.67,hit66.y);
 float south66=smoothstep(-.54,-.33,hit66.z)*smoothstep(.28,.67,hit66.y);
 float case66=max(west66,south66)*(1.-smoothstep(.39,.77,mu66));
 vec3 tint66=mix(vec3(1.),vec3(.84,.79,.61),case66);
 // The last two west bays are set back behind their end stile.
 // Treat the occupied return at the mirror's first hit separately
 // from the clear opening. Feather over the width of the trim.
 float shade70=0.;
 if(north66&&mu66<.419&&west66>0.&&hit66.z< -6.78){
  float opening70=1.-smoothstep(.518,.65,abs(hit66.z+7.44));
  float up70=smoothstep(.60,.96,hit66.y)*(1.-smoothstep(5.48,5.79,hit66.y));
  float skim70=1.-smoothstep(.248,.419,mu66);
  shade70=west66*opening70*up70*skim70*(1.-dusk);
 }
 vec3 sum66=mix(front66.rgb,second66.rgb*tint66,rear66*overlap66);
 // Reduce the broad fill on the dark west cabinet. Keep the
 // occupied returns at their Fresnel ratio and preserve the narrow
 // highlights. The falloff is in scene-linear light, before exposure.
 float panel70=max(sum66.r,max(sum66.g,sum66.b));
 float fill70=.082/(.082+max(0.,panel70));
 sum66*=vec3(1.)-shade70*overlap66*fill70*vec3(.58,.63,.68);
 // Linen has a gentler shoulder at oblique viewing angles. Keep the
 // moving direction, hem and projected location of the reflected lamps.
 bool writing66=hit66.x>4.;
 vec3 local66=hit66-(writing66?vec3(4.73,1.308,-4.12):vec3(3.151,1.1153,-3.022));
 float linen66=(1.-smoothstep(.108,.144,abs(local66.y)))*
  (1.-smoothstep(.19,.228,length(local66.xz)));
 float shoulder66=smoothstep(.22,.81,sum66.r);
 vec3 cloth66=writing66?vec3(.88,.91,.96):vec3(.665,.724,.832);
 return sum66*mix(vec3(1.),cloth66,linen66*shoulder66);
}
vec4 readPane(vec2 uv,vec4 tile,vec4 pose,vec3 ray,float oldPulse,out vec3 hit49){
 vec2 at=tile.xy+tile.zw*uv;
 vec4 bounds=vec4(tile.xy+.5*panePx,tile.xy+tile.zw-.5*panePx);
 vec2 delta=tile.zw*(pose.xy+uv*pose.z);
 float pixels=length(delta/panePx);
 vec2 law=vec2(.026/(pose.w+.026),21./(pose.w+21.));
 float t=paneDepth(at,bounds,law),weight=1.;
 if(pixels>.15){
  // The reflected ray becomes a line in the old view. Solve against
  // the captured depth using the local slope, exact on flat surfaces.
  float a=paneDepth(at+delta*t,bounds,law);
  float slope=clamp((a-t)/max(.002,t),-.46,.46);
  float b=mix(t/(1.-slope),a,smoothstep(.06,.16,abs(t-a)));
  float c=paneDepth(at+delta*b,bounds,law);
  // Depth jumps reveal surfaces which were hidden from the old eye.
  // Reject inconsistent samples rather than dragging those edges along.
  float residual=abs(c-b)*pixels;
  weight=1.-smoothstep(.95,4.,residual);
  t=mix(b,c,.5);
  at+=delta*t;
  vec2 pad=min(at-bounds.xy,bounds.zw-at)/panePx;
  weight*=smoothstep(-.5,1.25,min(pad.x,pad.y));
 }
 // A ray through another opening has no reflected room geometry.
 // Filter its coverage together with linear colour. The missing part
 // will receive the directional room probe already sampled by the glass.
 vec4 sampleLight=textureLod(paneLightMap,clamp(at,bounds.xy,bounds.zw),0.);
 vec3 rgb=sampleLight.rgb;
 // Resolve the hearth light between captures. Restrict the change to
 // reflected points by the hearth so that tungsten fixtures stay steady.
 hit49=vec3(pose.w*t/max(.001,1.-t),pixels,sampleLight.a);
 vec3 hit=vP+ray*hit49.x;
 vec3 dir66=normalize(ray);
 bool tall66=vP.z< -8.35||vP.x>8.98;
 float slope66=max(length(dFdx(dir66)),length(dFdy(dir66)));
 if(tall66)rgb=plate66(sampleLight,at,bounds,tile,dir66,hit,hit49.x,pose.w);
 float range=length((hit-vec3(.36,.45,-4.275))*vec3(.68,1.16,1.));
 rgb*=1.+2.15*(pulse-oldPulse)*(1.-smoothstep(.5,1.92,range));
 if(tall66)rgb+=grate66(dir66,vec4(tile.xy+tile.zw*uv,delta),
         vec4(law,pose.w,max(.003,abs(vP.z< -8.35?dir66.z:dir66.x))),bounds,slope66,sampleLight.a,rgb);
 return vec4(rgb,sampleLight.a)*weight;
}
// Two hits imply two possible projections in each capture. Compare
// their separation in atlas texels. If both captures could have
// switched surfaces, the old crossfade is safer than an early handoff.
float handoff49(vec3 latest,vec3 oldHit,vec2 distances,vec2 support,float current,float past){
 if(current<=.0001||current+past<=.85||min(latest.z,oldHit.z)<=.96)return 0.;
 float gap=abs(latest.x-oldHit.x);
 vec2 pixels=vec2(latest.y,oldHit.y);
 vec2 separation=pixels*distances*gap/((distances+latest.x)*(distances+oldHit.x));
 vec2 confidence=smoothstep(vec2(.96),vec2(.999),support);
 float raw=smoothstep(.96,.999,min(latest.z,oldHit.z));
 float useNew=0.;
 if(latest.y<oldHit.y&&support.x>.96){
  float distinct=smoothstep(.02,.09,gap/(.65+min(latest.x,oldHit.x)));
  float priority=1.-smoothstep(.58,1.,latest.y/max(.001,oldHit.y));
  float exposure=1.-smoothstep(.62,2.35,separation.x);
  useNew=smoothstep(1.,3.5,separation.y)*distinct*priority*exposure*confidence.y;
  // The rear observation has room coverage but failed the geometric
  // warp. The current sample has to be supported in its own capture.
  float rejected49=(1.-smoothstep(.50,.97,support.y))*priority;
  useNew=max(useNew,rejected49*exposure);
 }
 float delta=past*useNew*confidence.x*(.67*sqrt(current)*(1.-current));
 // Retain part of a supported earlier observation when the current
 // warp failed, never beyond the original overlap or through open sky.
 if(support.y>.96&&support.x<.96){
  float continuity49=1.-smoothstep(.55,1.9,separation.y);
  float closer49=1.-smoothstep(.62,1.,oldHit.y/max(.001,latest.y));
  float useOld=max(continuity49,closer49)*(1.-smoothstep(.5,.96,support.x))*confidence.y;
  delta-=current*useOld*(.58*sqrt(past)*(1.-past));
 }
 return delta*raw*smoothstep(.85,.99,current+past);
}
vec3 glassView(vec3 e,vec3 p){
 int i;
 vec2 uv;
 vec3 n;
 if(p.z< -8.35){i=0;uv=vec2(1.-p.x/9.,p.y/6.32);n=vec3(0.,0.,1.);}
 else if(p.x>8.98){i=1;uv=vec2(-p.z/8.4,p.y/6.32);n=vec3(-1.,0.,0.);}
 else if(p.z>2.8){i=3;uv=vec2((p.x-3.68)/2.48,p.y/2.6);n=vec3(0.,0.,-1.);}
 else if(p.z>.1&&p.x>5.84){i=2;uv=vec2((p.x-5.84)/3.,p.y/6.32);n=vec3(0.,0.,-1.);}
 else return e;
 vec4 blend=paneBlend[i];
 float fresh=paneFade[i],prior=blend.y;
 if(fresh+prior<.0001)return e;
 vec3 ray=reflect(p-cameraPosition,n)/max(.04,dot(cameraPosition-p,n));
 vec4 tile=paneRegion[i];tile.y=blend.x;
 vec3 recent49,previous49;
 vec4 a=readPane(uv,tile,panePose[i],ray,blend.z,recent49);
 vec3 rgb=e+(a.rgb-e*a.a)*fresh;
 if(prior>.0001){
  tile.y=.5-tile.y;
  vec4 b=readPane(uv,tile,paneOldPose[i],ray,blend.w,previous49);
  rgb+=(b.rgb-e*b.a)*prior;
  float move49=handoff49(recent49,previous49,vec2(panePose[i].w,paneOldPose[i].w),vec2(a.a,b.a),fresh,prior);
  rgb+=move49*((a.rgb-e*a.a)-(b.rgb-e*b.a));
 }
 return rgb;
}
#endif
`;

const smooth=THREE.MathUtils.smoothstep;
function makePanel([name,lo,n,w,h,x,nx,ny],index){
 const base=new THREE.Vector3(...lo),normal=new THREE.Vector3(...n),right=normal.clone().cross(new THREE.Vector3(0,1,0));
 const hi=base.clone().addScaledVector(right,w);hi.y=h;
 const bounds=new THREE.Box3().setFromPoints([base,hi]).expandByScalar(.015);
 const shot=()=>({eye:new THREE.Vector3(),time:-Infinity});
 const cam=new THREE.PerspectiveCamera();
 cam.userData.pane=true;
 paneData.paneRegion.value[index].set(x/width,0,nx/width,ny/(2*height));
 return {index,name,base,normal,right,w,h,x,nx,ny,bounds,cam,front:shot(),back:shot(),row:1};
}

// In pane coordinates, the difference between the two projections of the
// same point is t * ((oldEye - k * newEye) + (k-1) * uv), k = oldD/newD.
// A pure head turn leaves this zero. No render is required for that case.
function project(q,shot,out){
 const k=shot.d/q.d;
 out.set(shot.u-k*q.u,shot.v-k*q.v,k-1,shot.d);
}

function confidence(shot,eye,dusk){
 if(!Number.isFinite(shot.time))return 0;
 return (1-smooth(eye.distanceTo(shot.eye),.85,1.88))*(1-smooth(Math.abs(shot.dusk-dusk),.18,.54));
}

export function createPanes(renderer,scene,room,crop,weather,optics){
 const uniforms=paneData;
 uniforms.paneFade.value.set(0,0,0,0);
 for(const v of uniforms.paneBlend.value)v.set(0,0,0,0);
 if(!optics.hdr||matchMedia('(max-width:760px), (pointer:coarse)').matches||navigator.deviceMemory<=4)return ()=>{};
 const panels=planes.map(makePanel);
 // Reserve the atlas alpha channel for scene coverage. In the primary
 // camera the same effects record motion instead. Scope the alternate
 // alpha blend to this capture, keeping all RGB blend factors intact.
 const effects=new Set(),clearColor=new THREE.Color();
 scene.traverse(o=>{
  const m=o.material;
  if(!m?.transparent||m.blending!==THREE.CustomBlending||m.blendSrcAlpha!==THREE.ZeroFactor)return;
  if(m.blendDst===THREE.OneMinusSrcAlphaFactor||m.blendDst===THREE.OneFactor)effects.add(m);
 });
 const glass=[];
 let pulse;
 room.traverse(o=>{
  const m=Array.isArray(o.material)?o.material[0]:o.material;
  if(o.isMesh&&m?.defines?.WINDOW_PANE){glass.push(o);pulse=m.uniforms?.pulse;}
 });
 const view=new THREE.Frustum(),proj=new THREE.Matrix4(),v=new THREE.Vector3(),dest=new THREE.Vector3();
 const previous=new THREE.Vector3(),forward=new THREE.Vector3();
 const atlas=new THREE.WebGLRenderTarget(width,2*height,{type:THREE.HalfFloatType,
  depthTexture:new THREE.DepthTexture(width,2*height,THREE.UnsignedShortType),
  minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
 atlas.scissorTest=true;
 let last=-Infinity,stationary=0,previousTime=0,pace=30,start;

 function capture(q,camera,now,dusk,key){
  const eye=camera.position;
  const {normal,cam,d,w,h}=q;
  const left=-q.u*w,bottom=-q.v*h;
  cam.position.copy(eye).addScaledVector(normal,-2*d);
  cam.lookAt(dest.copy(cam.position).add(normal));cam.updateMatrixWorld();
  cam.near=d+.026;cam.far=d+21;
  const s=cam.near/d;
  cam.projectionMatrix.makePerspective(left*s,(left+w)*s,(bottom+h)*s,bottom*s,cam.near,cam.far);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  const oldTarget=renderer.getRenderTarget(),outside=weather.exterior.visible,visible=glass.map(o=>o.visible);
  const row=1-q.row,sky=scene.background,clearAlpha=renderer.getClearAlpha?.();
  const autoClear=renderer.autoClear;
  renderer.getClearColor?.(clearColor);
  const blends=[];
  atlas.viewport.set(q.x,row*height,q.nx,q.ny);
  atlas.scissor.copy(atlas.viewport);
  try{
   crop(cam);weather.exterior.visible=false;glass.forEach(o=>o.visible=false);
   for(const m of effects){
    blends.push([m,m.blendSrcAlpha,m.blendDstAlpha]);
    if(m.blendDst===THREE.OneFactor)m.blendDstAlpha=THREE.OneFactor;
    else {m.blendSrcAlpha=THREE.OneFactor;m.blendDstAlpha=THREE.OneMinusSrcAlphaFactor;}
   }
   scene.background=null;renderer.autoClear=true;
   renderer.setRenderTarget(atlas);renderer.setClearColor?.(0,0);renderer.render(scene,cam);
  }finally{
   scene.background=sky;renderer.autoClear=autoClear;
   for(const [m,src,dst]of blends){m.blendSrcAlpha=src;m.blendDstAlpha=dst;}
   renderer.setRenderTarget(oldTarget);renderer.setClearColor?.(clearColor,clearAlpha);
   glass.forEach((o,i)=>o.visible=visible[i]);
   crop(camera);weather.exterior.visible=outside;
  }
  uniforms.paneLightMap.value=uniforms[q.name].value=atlas.texture;
  uniforms.paneDepthMap.value=atlas.depthTexture;
  q.row=row;
  const shot=q.back;q.back=q.front;q.front=shot;
  shot.eye.copy(eye);shot.d=d;shot.u=q.u;shot.v=q.v;
  shot.key=key;shot.dusk=dusk;shot.pulse=pulse?.value??1;
  shot.time=last=now;
 }

 return function reflect(camera,now,dusk,selected,ladder,mechanisms,active){
  const eye=camera.position,dt=now-previousTime;
  if(dt>4&&dt<120&&previousTime!==last)pace=.9*pace+.1*dt;
  start??=now;previousTime=now;
  if(previous.distanceToSquared(eye)>1e-7||active){stationary=now;previous.copy(eye);}
  view.setFromProjectionMatrix(proj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  camera.getWorldDirection(forward);
  const key=[selected,ladder,mechanisms.foyer,mechanisms.television].join('/');
  // At most one mirrored draw in an interval, across the whole room. Only
  // visibility, translation, changed light or moved objects can request one.
  const travelling=now-stationary<116;
  const interval=THREE.MathUtils.clamp((travelling?4.1:2.7)*pace,116,290);
  let next=null,priority=-Infinity;
  for(const q of panels){
   q.d=v.subVectors(eye,q.base).dot(q.normal);
   q.on=q.d>.04&&eye.z<2.8&&view.intersectsBox(q.bounds);
   if(!q.on)continue;
   q.u=v.dot(q.right)/q.w;q.v=eye.y/q.h;
   if(now-start<96||now-last<interval)continue;
   const old=q.front,err=eye.distanceTo(old.eye),age=now-old.time;
   const lamp=Math.abs(dusk-old.dusk);
   const moved=err>(travelling?Math.min(.31,.108+.052*q.d):.008);
   const stale=age>1900;
   const dirty=old.key!==key||moved||lamp>(travelling?.095:.025);
   if(!(stale||dirty))continue;
   const facing=Math.max(0,-q.normal.dot(forward));
   const rank=(dirty?10000:0)+Math.min(1100,age)+235*facing+Math.min(err,1.15)*180-q.d*24;
   if(rank>priority){priority=rank;next=q;}
  }
  if(next)capture(next,camera,now,dusk,key);
  for(const q of panels){
   const i=q.index,blend=uniforms.paneBlend.value[i];
   const recent=q.front,prior=q.back;
   if(!q.on||!Number.isFinite(recent.time)){
    uniforms.paneFade.value.setComponent(i,0);blend.y=0;continue;
   }
   project(q,recent,uniforms.panePose.value[i]);
   const change=smooth(now-recent.time,0,106);
   const old=change<1?(1-change)*confidence(prior,eye,dusk):0;
   if(old>0)project(q,prior,uniforms.paneOldPose.value[i]);
   const edge=smooth(q.d,.04,.145);
   uniforms.paneFade.value.setComponent(i,edge*change*confidence(recent,eye,dusk));
   blend.set(q.row*.5,edge*old,recent.pulse,prior.pulse??1);
  }
 };
}
