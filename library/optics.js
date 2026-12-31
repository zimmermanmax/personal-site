import {display} from './develop.js';
import {winterLens53} from './snow-material.js';
import * as THREE from 'three';

// One linear scene render. Shelf, fire, furniture and trees share depth and
// exposure. The book in hand and the interface stay sharp above the room.
const vertex=`
varying vec2 at;
void main(){at=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`;
// Native history is centred on the display. Move just the current
// sample back by the optical shift before reading its linear colour.
const trackingVertex=`
uniform vec2 exposureShift;
varying vec2 at;
void main(){at=position.xy*.5+.5-exposureShift;gl_Position=vec4(position.xy,0.,1.);}`;
const cameraSpace=`
varying vec2 at;
uniform vec2 px,plane,lens,shift;
#ifdef HANDHELD
 const vec2 quality=vec2(0.,1.);
#else
 uniform vec2 quality;
#endif
uniform sampler2D depthMap;
vec2 centre(vec2 u){return min((floor(u/px+.0002)+.5)*px,1.-.5*px);}
float distanceAt(vec2 u){
 float d=texture2D(depthMap,u).r;
 return plane.x/(1.-d+d*(plane.x/plane.y));
}
vec3 point(vec2 u){return vec3((2.*u-1.+shift)*lens,-1.)*distanceAt(u);}
`;
const contactKernel=`
vec3 closest(vec3 a,vec3 b){return abs(a.z)<abs(b.z)?a:b;}
vec4 shadeContact(vec2 p,vec3 c){
 float z=-c.z;
 if(z>13.)return vec4(1.,z,0.,1.);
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
 int taps=quality.y<1.5?11:16;
 for(int i=0;i<16;i++){
  if(i>=taps)break;
  float t=(float(i)+offset)/float(taps);
  vec2 v=p+round((1.25+t*t*span)*d)*px;
  vec3 a=point(v)-c;
  float r2=dot(a,a);
  float h=dot(a,n)-.0006-.24*metres;
  float w=max(0.,1.-r2/(radius*radius));
  shade+=clamp(h*inversesqrt(max(1.e-9,r2))-.048,0.,1.)*w;
  d=mat2(-.73737,.67549,-.67549,-.73737)*d;
 }
 float visibility=exp(-shade*(3.04/float(taps))*(1.-smoothstep(7.,13.,z)));
 return vec4(visibility,z,0.,1.);
}`;
const contact=cameraSpace+contactKernel+`
void main(){vec2 p=centre(at);gl_FragColor=shadeContact(p,point(p));}`;
const glare=`
varying vec2 at;
uniform vec2 px;
uniform sampler2D lightMap;
vec3 source(vec2 u){
 vec3 c=max(vec3(0.),textureLod(lightMap,u,0.).rgb);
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
// Only the measured top faces receive the second bounce. For instance,
// the rugs start 10–13 mm above the boards, and the gallery runner 8 mm
// above the landing. Test again at full resolution before upsampling.
const surfaces=`
uniform mat3 axes;
uniform vec3 eye;

vec3 unproject(vec2 uv,float z){
 return vec3((uv*2.-1.+shift)*lens,-1.)*z;
}
// x is the weight of the finish and y the radius of its reflection cone.
vec2 polish(vec3 w,float z){
 float e=.00043+.00012*z;
 // Only the visible finish of each case, including the sports shelf.
 // Pegs, rugs, and vertical grain receive their original probe response.
 if(w.x>.004&&w.x<.378&&w.y>.206&&w.y<3.&&
    ((w.z<-.50&&w.z>-2.901)||(w.z<-5.604&&w.z>-8.001))){
  float h=.2375+.39*round((w.y-.2375)/.39);
  if(abs(w.y-h)<e)return vec2(.71,.173);
 }
 if(abs(w.y-.0091)<e){
  if(w.x>.01&&w.x<8.99&&w.z<0.&&w.z>-8.4)
   return w.x<.84&&abs(w.z+4.275)<1.16?vec2(.87,.212):vec2(1.,.168);
  if(abs(w.x-4.925)<1.36&&abs(w.z-1.5)<1.21)return vec2(.81,.137);
 }
 if(abs(w.y-3.2)<e&&w.z<0.&&w.z>-2.99&&w.x>0.&&w.x<9.)return vec2(.88,.184);
 if(abs(w.y-.5975)<e&&abs(w.x-8.05)<.302&&abs(w.z+7.455)<.253)return vec2(.95,.152);
 if(abs(w.y-.7969)<e&&abs(w.x-3.36)<.344&&abs(w.z+4.03)<.151)return vec2(1.,.143);
 if(abs(w.y-.77)<e&&abs(w.x-4.)<1.2&&abs(w.z+4.)<.55)return vec2(1.04,.129);
 if(abs(w.y-.7505)<e+.0005&&abs(w.x-2.65)<.45&&abs(w.z+6.95)<.45)return vec2(1.26,.105);
 if(abs(w.y-.6393)<e&&distance(w.xz,vec2(3.078,-3.065))<.24)return vec2(.86,.164);
 if(abs(w.x-6.35)<.69&&abs(w.z+6.15)<.395){
  if(abs(w.y-.475)<e)return vec2(.96,.154);
  if(abs(w.y-.49)<e)return vec2(.42,.226); // the tray has a leather lining
  if(abs(w.y-.547)<e+.0004&&distance(w.xz,vec2(6.4794,-6.1886))<.04)return vec2(.75,.045);
 }
 return vec2(0.);
}`;
// Each half-resolution sample traces a subcone. The ray handles
// occlusion. Its footprint on the reflecting object determines the
// linear radiance filter before glare, exposure and tone mapping.
const reflectionKernel=`
uniform sampler2D lightMap;
float sceneZ(vec2 u){
 float d=textureLod(depthMap,u,0.).r;
 return plane.x/(1.-d+d*(plane.x/plane.y));
}
float separation(vec2 u,float rz,vec3 up,vec3 p){
 // At a grazing angle the first few steps can land on the same plank
 // texel. Reject it by height at the actual depth sample's pixel centre.
 vec2 q=centre(u);
 float z=sceneZ(q);
 if(dot(up,unproject(q,z)-p)<.00056+.00012*z)return -1.;
 return rz-z;
}
vec4 traceReflection(vec2 uv,float z){
 if(z>11.)return vec4(0.);
 vec3 p=unproject(uv,z),w=eye+axes*p;
 vec2 finish=polish(w,z);
 if(finish.x==0.)return vec4(0.);
 vec3 up=vec3(axes[0].y,axes[1].y,axes[2].y);
 vec3 incident=normalize(p);
 float facing=-dot(up,incident);
 if(facing<.085)return vec4(0.);
 vec3 ray=reflect(incident,up);
 // A walk follows the physical centre of the lobe. The four still
 // exposures also integrate the small aperture at contact. A phase
 // tied to the walking pixel grid would steer a glint during a pan.
 float turn=.5;
 if(quality.x>=0.){
  vec3 side=normalize(cross(up,ray)+vec3(.000001,0.,0.));
  // Project most of the material lobe into the source mip. Integrate
  // a much smaller aperture at the receiver to retain occlusion. Pair
  // opposite rays at each of the four phases and allow only a smooth
  // world-space rotation, so camera travel cannot reroll the pattern.
  vec2 parity=mod(floor(gl_FragCoord.xy),2.);
  float quarter=2.*parity.x+parity.y+quality.x;
  turn=.125+.25*mod(quarter,4.);
  float phase=1.570796327*quarter+.57*sin(dot(w.xz,vec2(2.57,1.856)));
  vec3 arc=cos(phase)*side+sin(phase)*cross(side,ray);
  ray=normalize(ray+.098*finish.y*arc);
 }
 vec3 d=axes*ray;
 if(d.y<.039)return vec4(0.);
 // Exact perspective projection as a function of metres along the ray.
 // Restrict it to the visible frustum before taking any depth samples.
 vec2 slope=(ray.xy+ray.z*p.xy/z)/(2.*lens);
 vec2 margin=mix(uv,1.-uv,step(vec2(0.),slope));
 // A ray hits the near plane at (z-near)/ray.z. The projected
 // screen edge instead uses z, since the division is by camera
 // depth. Mixing the two clips a close glint before its edge fade.
 vec2 rate=abs(slope)/max(margin-.5*px,.5*px);
 float screenEnd=z/max(.0001,ray.z+max(rate.x,rate.y));
 float lensEnd=ray.z>0.?(z-plane.x)/ray.z:9.6;
 float limit=min(9.6,min(screenEnd,lensEnd));
 bool aperture=false;
 // The glass is transparent and has no depth of its own. At a window,
 // sample the visible trees or sky at the pane if no solid came first.
 vec2 walls=vec2(9.015-w.x,8.415+w.z)/max(vec2(.0001),vec2(d.x,-d.z));
 float pane=min(walls.x,walls.y);
 if(pane>0.&&pane<limit){
  vec3 window=w+d*pane;
  float along=walls.x<walls.y?-window.z:window.x;
  if(window.y>.18&&window.y<6.24&&along>.06&&along<(walls.x<walls.y?8.34:8.94)){
   limit=pane;aperture=true;
  }
 }
 // The animated fire also has no opaque depth. Use its actual coverage
 // in the hearth opening, never a painted secondary flame on the floor.
 if(d.x<-.05&&w.x>.32){
  float gas=(.312-w.x)/d.x;
  vec3 hearth=w+d*gas;
  if(gas<limit&&abs(hearth.z+4.275)<.415&&hearth.y>.104&&hearth.y<1.07){
   vec2 flame=uv+slope*gas/(z-ray.z*gas);
   if(textureLod(lightMap,flame,0.).a<.996){limit=gas;aperture=true;}
  }
 }
 float metres=2.*lens.y*px.y*z;
 float start=.00043+.56*metres;
 if(limit<start)return vec4(0.);
 // Preserve the same ray, lobe, origin, range, and energy at every
 // tier. Only the number of depth evaluations tracks GPU headroom.
 // Keep cubic sample distances fixed during a walk. Clip at the
 // measured endpoint so the ray keeps sampling the same surfaces
 // as a lamp or a book crosses the edge of the image.
 bool fixedRange=quality.x<0.;
 int steps=quality.y>2.5?31:(quality.y>1.5?(fixedRange?29:21):(fixedRange?17:12));
 float reach=fixedRange?9.6:limit;
 float lo=0.,hi=0.,beforeGap=-1.;
 bool solid=false;
 for(int i=0;i<32;i++){
  if(i>=steps||hi>=limit)break;
  // A cubic distribution resolves the contact end of the ray first.
  float f=i+1==steps?1.:(float(i)+.34+.52*turn)/float(steps);
  hi=min(limit,mix(start,reach,f*f*f));
  float rz=z-ray.z*hi;
  vec2 atRay=uv+slope*hi/rz;
  float gapAtStep=separation(atRay,rz,up,p);
  if(gapAtStep>.00024+.12*metres){solid=true;break;}
  lo=hi;beforeGap=gapAtStep;
 }
 float confidence=1.;
 if(solid){
  for(int j=0;j<5;j++){
   if(quality.y<1.5&&j==4)break;
   float t=.5*(lo+hi),rz=z-ray.z*t;
   float gapAtStep=separation(uv+slope*t/rz,rz,up,p);
   if(gapAtStep>0.)hi=t;
   else {lo=t;beforeGap=gapAtStep;}
  }
  // A large residual is a foreground silhouette, not the far side of
  // the object. Keep the captured room reflection there.
  float rz=z-ray.z*hi;
  float surfaceDepth=sceneZ(uv+slope*hi/rz);
  float gap=abs(rz-surfaceDepth);
  float thick=.0038+2.4*metres+.004*hi+(hi-lo)*abs(ray.z);
  confidence=1.-smoothstep(.48*thick,thick,gap);
  // For a planar hit the ray depth divided by sampled surface
  // depth minus one is affine in ray distance. Fit its zero inside
  // the final bracket. Keep the original test at foreground edges.
  if(beforeGap<0.&&beforeGap> -min(.99,thick)&&rz>surfaceDepth){
   float a=-beforeGap/max(plane.x,z-ray.z*lo-beforeGap);
   float b=gap/max(plane.x,surfaceDepth);
   float clean=confidence*(1.-smoothstep(.48*thick,thick,-beforeGap));
   hi-=(hi-lo)*clean*b/max(.0000001,a+b);
  }
 }else if(!aperture)return vec4(0.);
 vec2 hit=uv+slope*hi/(z-ray.z*hi);
 vec2 edge=min(hit,1.-hit);
 float trust=confidence*smoothstep(.005,.077,min(edge.x,edge.y))*(1.-smoothstep(5.,9.6,hi));
 // Near the contact the receiver sees a sharp edge. Further away
 // the roughness cone covers a growing area of the source. Integrate
 // at that footprint instead of flickering between point samples.
 float hitZ=max(plane.x,z-ray.z*hi);
 float projected=hi*finish.y/max(.00002,2.*lens.y*px.y*hitZ);
 float level=clamp(log2(max(1.,projected*.872)),0.,4.35);
 // Restrict the contribution from the edge of a foreground silhouette.
 vec3 incoming=max(textureLod(lightMap,hit,level).rgb,vec3(0.));
 // A finite highlight rolloff prevents a single hot spark dominating
 // the surrounding rough surface. Keep the ratios in linear colour.
 incoming/=1.+.173*max(incoming.r,max(incoming.g,incoming.b));
 // A small, smoother fraction of the finish returns the real moving
 // source. Use the same accepted depth hit. A log or foot in front
 // stays in front. Only the source mip radius narrows on the clear oil.
 if(w.x>.388&&w.x<3.55&&abs(w.z+4.275)<1.49&&abs(w.y-.0091)<.00043+.00012*z&&d.x<-.05){
  vec3 hearth53=w+hi*d;
  float fuel53=(1.-smoothstep(.315,.43,abs(hearth53.z+4.275)))*smoothstep(.068,.175,hearth53.y)*(1.-smoothstep(.73,1.07,hearth53.y));
  fuel53*=smoothstep(.012,.163,hearth53.x)*(1.-smoothstep(.395,.505,hearth53.x));
  if(fuel53>.0001){
   bool slate53=w.x<.84&&abs(w.z+4.275)<1.16;
   float detail53=max(.0,level-(slate53?.715:1.158));
   vec4 print53=textureLod(lightMap,hit,detail53);
   float amount53=clamp(1.23-1.18*print53.a,0.,1.);
   vec3 fine53=max(vec3(0.),print53.rgb);
   fine53/=1.+.146*max(fine53.r,max(fine53.g,fine53.b));
   float fade53=fuel53*(slate53?.351:.667);
   incoming=mix(incoming,fine53,fade53*(.671+.329*amount53));
  }
 }
 float fresnel=.039+.174*pow(1.-clamp(facing,0.,1.),3.5);
 return vec4(incoming,1.)*(trust*fresnel*finish.x);
}`;
const reflection=cameraSpace+surfaces+reflectionKernel+`
void main(){vec2 uv=centre(at);gl_FragColor=traceReflection(uv,sceneZ(uv));}`;
// On phones both fields use the same pixel centres, unmipped depth and
// fixed tap counts. Write the original RG16F and RGBA16F results together
// so the tile needs one draw and one centre depth read for both fields.
const handheld='#define HANDHELD\n';
const pairedFields=handheld+cameraSpace+surfaces+contactKernel+reflectionKernel+`
layout(location=1) out highp vec4 reflectedLight;
void main(){
 vec2 uv=centre(at);
 vec3 c=point(uv);
 gl_FragColor=shadeContact(uv,c);
 reflectedLight=traceReflection(uv,-c.z);
}`;
const northPane72=`float pane68(vec2 uv,float z){
 if(z<=1.5||worldEye.z<=-8.409||worldEye.z>=2.89)return 0.;
 vec3 path=worldAxes*vec3((2.*uv-1.+shift)*lens,-1.)*z;
 float beyond=-8.409-worldEye.z-path.z;
 if(beyond<=.20)return 0.;
 // The segment must actually cross the glazed opening.
 vec2 atPane=worldEye.xy+path.xy*((-8.409-worldEye.z)/path.z);
 float edge=min(min(atPane.x,9.-atPane.x),min(atPane.y-.74,6.32-atPane.y));
 return smoothstep(.02,.24,edge)*smoothstep(.20,.93,beyond);
}
`;
const develop=cameraSpace+`
uniform sampler2D lightMap,shadeMap,bloomMap;
uniform vec3 worldEye;
uniform mat3 worldAxes;
uniform vec2 small;
// Top outlines of the 144 original oak boards. The staggered end joints
// were measured from the mesh at the same height as the reflective finish.
const vec4 boardEnds[30]=vec4[30](
 vec4(-7.65089,-5.8392,-3.89728,-2.29641),
 vec4(-8.33075,-6.85218,-4.43555,-1.77553),
 vec4(-7.26117,-4.72856,-2.60049,100.0),
 vec4(-7.99479,-5.83136,-3.83098,-1.47101),
 vec4(-8.05305,-6.36363,-3.91179,-1.74109),
 vec4(-7.77486,-6.17508,-3.59271,-2.134),
 vec4(-8.23251,-6.20005,-4.44391,-1.91135),
 vec4(-8.2666,-6.24028,-4.42388,-2.61924),
 vec4(-7.46847,-5.43258,-3.85594,-1.54662),
 vec4(-7.43097,-4.87711,-3.21319,-1.66897),
 vec4(-8.22144,-5.99546,-4.5345,-2.54845),
 vec4(-7.61772,-5.77092,-4.05764,-2.16193),
 vec4(-7.70991,-5.25469,-3.63485,-1.53018),
 vec4(-6.21955,-4.05804,-2.25122,100.0),
 vec4(-8.02628,-6.25061,-4.15944,-1.64303),
 vec4(-6.53226,-3.86857,-1.86201,100.0),
 vec4(-6.98907,-5.08023,-3.51313,-2.01219),
 vec4(-6.97698,-5.31996,-3.38013,-1.8197),
 vec4(-6.62231,-4.27748,-2.09301,100.0),
 vec4(-8.12233,-6.31093,-4.62195,-2.1273),
 vec4(-7.92551,-5.55191,-3.37851,-1.54022),
 vec4(-7.89716,-6.37255,-4.2286,-1.62197),
 vec4(-8.25888,-5.62702,-3.82585,-2.21841),
 vec4(-7.48562,-5.51439,-3.7597,-1.48307),
 vec4(-7.54533,-5.5468,-3.98933,-1.64524),
 vec4(-7.76329,-5.81719,-4.16249,-2.37312),
 vec4(-8.01053,-5.39431,-3.6082,-1.62441),
 vec4(-6.63296,-5.03105,-2.41753,100.0),
 vec4(-7.25272,-4.77831,-2.11768,100.0),
 vec4(-7.53077,-4.92058,-3.40101,-1.80157)
);
#ifndef STORED
// Full-height oak and plaster returns. At a right angle both planes
// can have the same depth at the contact but very different radiance.
// Integrate the two visible faces over the actual sensor footprint.
vec3 ray46(vec2 uv){return worldAxes*vec3((2.*uv-1.+shift)*lens,-1.);}
bool face46(vec2 cell,vec2 joint,vec2 inward,bool xFace){
 vec2 uv=cell*px;
 if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return false;
 float z=distanceAt(uv);
 vec3 hit=worldEye+ray46(uv)*z;
 vec2 gap=(hit.xz-joint)*inward;
 float limit=.000065+.000005*z*z;

 // Exclude the lower rail, gallery rim and crown where a second
 // wood cap can share the wall plane. The open spans end below them.
 bool openPost=(hit.y>.170&&hit.y<2.999)||(hit.y>3.270&&hit.y<6.089);
 return openPost&&max(gap.x,gap.y)<.041&&min(gap.x,gap.y)>=-limit
     &&abs(xFace?gap.x:gap.y)<limit;
}
vec3 joinLight46(vec4 frame,float z){
 vec2 point=worldEye.xz+ray46(centre(at)).xz*z;
 vec2 north=point-vec2(0.,-8.4),east=point-vec2(8.97,.027);
 if(min(dot(north,north),dot(east,east))>.011||frame.a<.995)return frame.rgb;
 // The four contacts are the measured intersections of the wall
 // planes and both returns of each corner post, in metres.
 vec2 joint,inward;
 if(dot(north,north)<dot(east,east)){
  if(point.y< -8.4){joint=vec2(0.,-8.454879);inward=vec2(1.,-1.);}
  else{joint=vec2(0.,-8.344835);inward=vec2(1.);}
 }else{
  if(point.x>8.972&&point.y>.027){joint=vec2(8.999771,.055151);inward=vec2(1.);}
  else{joint=vec2(8.944839,-.000278);inward=vec2(-1.);}
 }
 vec2 direction=joint-worldEye.xz;
 if(any(greaterThanEqual(direction*inward,vec2(0.))))return frame.rgb;
 vec2 normal=vec2(direction.y,-direction.x)*(inward.x*inward.y);
 // The signed line function is affine in both image coordinates.
 // Its positive side sees the x-normal face first.
 float d=dot(normal,ray46(at).xz);
 vec2 slope=2.*px*lens*vec2(dot(normal,worldAxes[0].xz),dot(normal,worldAxes[1].xz));
 vec2 width=abs(slope);
 float major=max(width.x,width.y),minor=min(width.x,width.y);
 if(major<1.e-9||abs(d)>=major+minor)return frame.rgb;
 // Exact integral of a half-plane over a rectangular pixel. The
 // area is linear in the middle and quadratic at either corner.
 float b=minor/major,s=d/major;
 float tail=max(0.,.5*(1.+b)-abs(s));
 float area=abs(s)<=.5*(1.-b)?.5+s:.5+sign(s)*(.5-.5*tail*tail/max(b,1.e-7));
 vec2 pos=at/px,part=fract(pos-.5),lo=pos-part;
 float base=d-dot(part,slope);
 vec4 sides=step(vec4(0.),base+vec4(0.,slope.x,slope.y,slope.x+slope.y));
 float weight=mix(mix(sides.x,sides.y,part.x),mix(sides.z,sides.w,part.x),part.y);
 float change=area-weight;
 if(abs(change)<.0001)return frame.rgb;
 // All four rays must still land on the intended planes. A lamp,
 // close book or real opening in front retains its original samples.
 if(!face46(lo,joint,inward,sides.x>.5)
  ||!face46(lo+vec2(1.,0.),joint,inward,sides.y>.5)
  ||!face46(lo+vec2(0.,1.),joint,inward,sides.z>.5)
  ||!face46(lo+vec2(1.),joint,inward,sides.w>.5))return frame.rgb;
 // Replace just the excess coverage with light from the opposing
 // face in this same exposure. Choose the closest supporting texel.
 bool xFace=change>0.;
 vec2 cell=floor(pos)+.5;
 float wanted=xFace?1.:-1.;
 float residual=wanted*(d+dot(cell-pos,slope));
 if(residual<=0.){
  vec2 axis=width.x>=width.y?vec2(sign(slope.x),0.):vec2(0.,sign(slope.y));
  cell+=wanted*axis*(floor(-residual/major)+1.);
 }
 if(!face46(cell,joint,inward,xFace))return frame.rgb;
 vec4 support=textureLod(lightMap,cell*px,0.);
 if(support.a<.995)return frame.rgb;
 float replace=abs(change)/(xFace?1.-weight:weight);
 return mix(frame.rgb,support.rgb,clamp(replace,0.,1.));
}
#endif
#ifdef MOVING
// The south casements have 4 and 5 mm bevels. Their silhouette is
// the angular support of the measured section, not its bounding box.
vec3 paneRay46(vec2 uv){return worldAxes*vec3((2.*uv-1.+shift)*lens,-1.);}
bool paneFace46(vec2 cell,vec2 anchor,vec2 member,bool upright){
 vec2 uv=cell*px;
 if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return false;
 vec3 ray=paneRay46(uv);
 float depth=distanceAt(uv);
 vec3 hit=worldEye+depth*ray;
 bool jamb=abs(member.x-7.225)>.75;
 float tolerance=.000145+.000005*depth*depth;
 // Require the unobstructed vertical span. Keep rails and sill caps.
 float halfHeight=jamb?1.143:1.059;
 vec2 along=anchor-worldEye.xz;
 float section=dot(along,ray.xz)/max(.000001,dot(ray.xz,ray.xz));
 if(abs(worldEye.y+section*ray.y-4.7)>halfHeight)return false;
 if(upright){
  vec2 q=abs(hit.xz-member)-(jamb?vec2(.037507,.181502):vec2(.031996,.171518));
  float shell=max(q.x,q.y)+.414213562*max(0.,min(q.x,q.y))-(jamb?.005:.004);
  return abs(shell)<tolerance&&abs(hit.y-4.7)<halfHeight;
 }
 // The end jamb can overlap the plaster. Through a pane the other
 // sample has to be beyond the back of the frame, in the courtyard.
 bool reveal=jamb&&abs(hit.z+.000278)<tolerance&&(hit.x<5.84986||hit.x>8.60013)
             &&abs(hit.y-4.7)<1.15;
 return reveal||hit.z>.365;
}
vec3 casement46(vec4 frame,float z){
 if(frame.a<.995||worldEye.z>=-.018)return frame.rgb;
 vec3 ray=paneRay46(at);
 if(ray.z<=.0001||worldEye.z+ray.z*z<-.045)return frame.rgb;
 // Intersect the finite window slab before testing individual sections.
 vec2 rake=ray.xy/ray.z;
 vec2 p=worldEye.xy+(.168-worldEye.z)*rake-vec2(7.225,4.7);
 if(any(greaterThan(abs(p),vec2(1.39,1.16)+.19*abs(rake))))return frame.rgb;
 vec2 transverse=vec2(ray.z,-ray.x),a=abs(transverse);
 // An octagonal corner uses the larger support of its axial and
 // diagonal vertices. The two pairs of legs have distinct offsets.
 vec2 leg=a.x>.414213562*a.y?(a.y>.414213562*a.x?vec2(.707106781):vec2(1.,0.)):vec2(0.,1.);
 vec2 wide=vec2(.037507,.181502)+.005*leg;
 vec2 thin=vec2(.031996,.171518)+.004*leg;
 vec4 x=vec4(5.892481,6.766685,7.683328,8.557511);
 vec4 z0=vec4(.168491,.167505,.167505,.168520);
 vec4 side=(x-worldEye.x)*transverse.x+(z0-worldEye.z)*transverse.y;
 vec2 h=vec2(dot(wide,a),dot(thin,a));
 vec4 gaps=abs(abs(side)-h.xyyx);
 int k=gaps.x<gaps.y?0:1;
 if(gaps.z<gaps[k])k=2;
 if(gaps.w<gaps[k])k=3;
 vec2 member=vec2(x[k],z0[k]);
 vec2 reach=k==0||k==3?wide:thin;
 // The tangent point selects the boundary's affine line. Its
 // positive half-plane belongs to the wood, including the bevel.
 float order=sign(side[k]);
 vec2 anchor=member-order*sign(transverse)*reach;
 vec2 offset=anchor-worldEye.xz;
 vec2 normal=vec2(offset.y,-offset.x)*order;
 // The signed line function is affine in both image coordinates.
 // Its positive side sees the timber section.
 float d=dot(normal,ray.xz);
 vec2 slope=2.*px*lens*vec2(dot(normal,worldAxes[0].xz),dot(normal,worldAxes[1].xz));
 vec2 width=abs(slope);
 float major=max(width.x,width.y),minor=min(width.x,width.y);
 if(major<1.e-9||abs(d)>=major+minor)return frame.rgb;
 // Exact integral of a half-plane over a rectangular pixel. The
 // area is linear in the middle and quadratic at either corner.
 float b=minor/major,s=d/major;
 float tail=max(0.,.5*(1.+b)-abs(s));
 float area=abs(s)<=.5*(1.-b)?.5+s:.5+sign(s)*(.5-.5*tail*tail/max(b,1.e-7));
 vec2 pos=at/px,part=fract(pos-.5),lo=pos-part;
 float base=d-dot(part,slope);
 vec4 sides=step(vec4(0.),base+vec4(0.,slope.x,slope.y,slope.x+slope.y));
 float weight=mix(mix(sides.x,sides.y,part.x),mix(sides.z,sides.w,part.x),part.y);
 float change=area-weight;
 if(abs(change)<.0001)return frame.rgb;
 // All four rays must still land on the intended planes. A lamp,
 // close book or real opening in front retains its original samples.
 if(!paneFace46(lo,anchor,member,sides.x>.5)
  ||!paneFace46(lo+vec2(1.,0.),anchor,member,sides.y>.5)
  ||!paneFace46(lo+vec2(0.,1.),anchor,member,sides.z>.5)
  ||!paneFace46(lo+vec2(1.),anchor,member,sides.w>.5))return frame.rgb;
 // Replace just the excess coverage with light from the opposing
 // face in this same exposure. Choose the closest supporting texel.
 bool wood=change>0.;
 vec2 cell=floor(pos)+.5;
 float wanted=wood?1.:-1.;
 float residual=wanted*(d+dot(cell-pos,slope));
 if(residual<=0.){
  vec2 axis=width.x>=width.y?vec2(sign(slope.x),0.):vec2(0.,sign(slope.y));
  cell+=wanted*axis*(floor(-residual/major)+1.);
 }
 if(!paneFace46(cell,anchor,member,wood))return frame.rgb;
 vec4 support=textureLod(lightMap,cell*px,0.);
 if(support.a<.995)return frame.rgb;
 float replace=abs(change)/(wood?1.-weight:weight);
 // A tap behind both glazed interfaces mixes reflected and transmitted
 // light. Limit the inferred coverage correction at rear tangencies.
 if(anchor.y>.139)replace*=0.55;
 return mix(frame.rgb,support.rgb,clamp(replace,0.,1.));
}
#define MAGNIFIER56
#define BARREL56
#define FRAME56
// Recover geometric coverage only at a verified opaque silhouette. All
// supporting light belongs to this exposure. No samples cross a raised band.
bool owns56(vec2 cell,mat3 basis,vec3 eye,vec4 profile,vec2 along,bool inside){
 vec2 uv=cell*px;
 if(any(lessThanEqual(uv,vec2(0.)))||any(greaterThanEqual(uv,vec2(1.))))return false;
 float depth=distanceAt(uv);
 vec3 ray=basis*paneRay46(uv);
 vec3 hit=eye+ray*depth;
 vec2 radial=hit.xy-profile.xy;
 bool round56=profile.w==0.;
 float tolerance=.000117+.000005*depth*depth;
 if(inside){
  if(hit.z<along.x||hit.z>along.y)return false;
  if(round56)return abs(length(radial)-profile.z)<tolerance;
  float bevel=profile.z>.06?.008:.006;
  vec2 rim=abs(radial)-profile.zw+bevel;
  float contour=max(rim.x,rim.y)+.414213562*max(0.,min(rim.x,rim.y))-bevel;
  return abs(contour)<tolerance+.00084;
 }
 float projected=dot(profile.xy-eye.xy,ray.xy)/max(.000001,dot(ray.xy,ray.xy));
 float axial=eye.z+ray.z*projected;
 if(axial<along.x||axial>along.y)return false;
 return round56?depth>projected+.011:hit.y>profile.y+.082;
}
vec3 rim56(vec4 frame,mat3 basis,vec3 eye,vec3 ray,vec4 profile,vec2 along,vec2 inward){
 float d=dot(inward,ray.xy);
 vec2 slope=2.*px*lens*vec2(dot(inward,(basis*worldAxes[0]).xy),dot(inward,(basis*worldAxes[1]).xy));
 vec2 w=abs(slope);
 float major=max(w.x,w.y),minor=min(w.x,w.y);
 if(major<1.e-9||abs(d)>=major+minor)return frame.rgb;
 float b=minor/major,s=d/major;
 float tail=max(0.,.5*(1.+b)-abs(s));
 float area=abs(s)<=.5*(1.-b)?.5+s:.5+sign(s)*(.5-.5*tail*tail/max(b,1.e-7));
 vec2 pos=at/px,part=fract(pos-.5),lo=pos-part;
 float base=d-dot(part,slope);
 vec4 sides=step(vec4(0.),base+vec4(0.,slope.x,slope.y,slope.x+slope.y));
 float weight=mix(mix(sides.x,sides.y,part.x),mix(sides.z,sides.w,part.x),part.y);
 float change=area-weight;
 if(abs(change)<.0001)return frame.rgb;
 if(!owns56(lo,basis,eye,profile,along,sides.x>.5)
  ||!owns56(lo+vec2(1.,0.),basis,eye,profile,along,sides.y>.5)
  ||!owns56(lo+vec2(0.,1.),basis,eye,profile,along,sides.z>.5)
  ||!owns56(lo+vec2(1.),basis,eye,profile,along,sides.w>.5))return frame.rgb;
 bool wood=change>0.;
 vec2 cell=floor(pos)+.5;
 float wanted=wood?1.:-1.;
 float residual=wanted*(d+dot(cell-pos,slope));
 if(residual<=0.){
  vec2 step56=w.x>=w.y?vec2(sign(slope.x),0.):vec2(0.,sign(slope.y));
  cell+=wanted*step56*(floor(-residual/major)+1.);
 }
 if(!owns56(cell,basis,eye,profile,along,wood))return frame.rgb;
 vec4 support=textureLod(lightMap,cell*px,0.);
 if(support.a<.995)return frame.rgb;
 float replacement=abs(change)/(wood?1.-weight:weight);
 // The curve is a polygonal light boundary. When the measured
 // worst-case contour difference spans part of a pixel, retain the
 // matching fraction of the rasterized outline to avoid overshoot.
 float section56=dot(profile.xy-eye.xy,ray.xy)/max(.00001,dot(ray.xy,ray.xy));
 float footprint56=major*section56/max(.00001,length(inward));
 bool curved56=profile.w==0.;
 float error56=curved56?.000068:.000568;
 float limit56=1.-smoothstep(.074,.252,error56/max(footprint56,.00001));
 if(!curved56){
  // The light transmitted at the rear arris has passed both pane
  // interfaces. Its silhouette has less contrast at grazing incidence.
  vec2 axis56=vec2(ray.y,-ray.x);
  float side56=sign(dot(profile.xy-eye.xy,axis56));
  bool behind56=side56*axis56.y<0.;
  float cosine56=abs(ray.y)*inversesqrt(dot(ray,ray));
  limit56*=mix(.42,1.,cosine56)*(behind56?.55:1.);
 }
 return mix(frame.rgb,support.rgb,clamp(replacement,0.,1.)*limit56);
}
vec3 edge56(vec4 frame,float z){
 if(frame.a<.995)return frame.rgb;
 vec3 r=paneRay46(at);
 mat3 basis=mat3(1.);
 vec3 eye=vec3(0.),ray=vec3(0.);
 vec4 profile=vec4(0.);
 vec2 inward=vec2(0.),along=vec2(0.);
 bool selected56=false;
#ifdef MAGNIFIER56
 // Circular sections surveyed on the tilted finderscope and main barrel.
 vec3 o=worldEye-vec3(5.18,4.57,-2.39);
 vec3 close56=o+r*clamp(-dot(o,r)/dot(r,r),0.,z);
 if(dot(close56,close56)<.262144){
  basis=mat3(1.,0.,0.,0.,.906307787,.422618262,0.,.422618262,-.906307787);
  eye=basis*worldEye;ray=basis*r;
  float q=dot(ray.xy,ray.xy);
  if(q>.0001){
   vec2 target=vec2(5.116,3.19869)-eye.xy;
   float t=dot(target,ray.xy)/q;
   float section=eye.z+t*ray.z;
   float delta=abs(length(target-t*ray.xy)-.014);
   if(t>.022&&t<z+.025&&section>3.906&&section<4.190&&delta<.012*t){
    profile=vec4(5.116,3.19869,.014,0.);
    along=vec2(3.906,4.190);
    selected56=true;
   }
#ifdef BARREL56
   if(!selected56){
    target=vec2(5.18,3.13614)-eye.xy;
    t=dot(target,ray.xy)/q;
    section=eye.z+t*ray.z;
    bool brass56=section>4.2118;
    float radius=brass56?.057:.055;
    delta=abs(length(target-t*ray.xy)-radius);
    if(t>.022&&t<z+.064&&section>3.874&&section<4.443&&delta<.012*t){
     // The collars really do eclipse the tube at close range.
     // Exclude their end faces, joins and independent highlights.
     along=brass56?vec2(4.2118,4.443):section<4.035?vec2(3.874,4.029):
           section<4.15?vec2(4.044,4.143):vec2(4.158,4.197);
     profile=vec4(5.18,3.13614,radius,0.);
     selected56=section>along.x&&section<along.y;
    }
   }
#endif
   if(selected56){
    float ds=dot(target,target),rr=profile.z*profile.z;
    if(ds<=rr)return frame.rgb;
    float side=sign(target.x*ray.y-target.y*ray.x);
    inward=(target*profile.z+vec2(target.y,-target.x)*(side*sqrt(ds-rr)))/ds;
   }
  }
 }
#endif
#ifdef FRAME56
 // First unobstructed opening in the two glass walls. Each finite
 // section is trimmed at the sill, transom and neighbouring shoulders.
 if(!selected56&&worldEye.x<8.94&&worldEye.z> -8.34){
  float north=r.z<-.001?(-8.4-worldEye.z)/r.z:1.e5;
  float east=r.x>.001?(9.-worldEye.x)/r.x:1.e5;
  float t=min(north,east);
  if(t>z+.32||t<.01)return frame.rgb;
  bool front=north<east;
  basis=front?mat3(1.,0.,0.,0.,0.,1.,0.,-1.,0.):mat3(0.,1.,0.,0.,0.,1.,-1.,0.,0.);
  eye=basis*worldEye;ray=basis*r;
  vec3 surface=eye+ray*t;
  float pitch=front?1.8:2.1;
  if(surface.z<.025||surface.z>6.093||surface.x<.011||surface.x>(front?8.99:8.39))return frame.rgb;
  float post=pitch*floor(surface.x/pitch+.5);
  float postGap=abs(surface.x-post);
  float rail=surface.z<1.65?.1:3.2;
  float railGap=abs(surface.z-rail);
  bool horizontal=railGap<postGap;
  if(horizontal){
   float start56=pitch*floor(surface.x/pitch);
   along=vec2(start56+.061,start56+pitch-.061);
   profile=vec4(rail,front?8.39986:9.,.06994,front?.05991:.06019);
   basis=mat3(basis[0].zyx,basis[1].zyx,basis[2].zyx);
   eye=eye.zyx;ray=ray.zyx;
  }else{
   along=surface.z<3.2?vec2(.173,3.126):vec2(3.274,6.086);
   profile=vec4(post,front?8.39986:9.,.055,front?.05502:.05516);
  }
  vec2 tangent=vec2(ray.y,-ray.x),a=abs(tangent);
  vec2 leg=a.x>.414213562*a.y?(a.y>.414213562*a.x?vec2(.707106781):vec2(1.,0.)):vec2(0.,1.);
  vec2 shape=profile.zw-(horizontal?.008:.006)*(1.-leg);
  float direction=sign(dot(profile.xy-eye.xy,tangent));
  vec2 anchor=profile.xy-direction*sign(tangent)*shape;
  vec2 offset=anchor-eye.xy;
  inward=vec2(offset.y,-offset.x)*direction;
  selected56=true;
 }
#endif
 return selected56?rim56(frame,basis,eye,ray,profile,along,inward):frame.rgb;
}

#endif
vec3 plankLight(vec3 c,vec3 direct,float depth){
 vec3 eyeRay=worldAxes*vec3((2.*centre(at)-1.+shift)*lens,-1.);
 float y=worldEye.y+depth*eyeRay.y;
 if(y<-.0015||y>.00955||eyeRay.y>-.046||worldEye.y<.04)return c;
 float t=(.009-worldEye.y)/eyeRay.y;
 vec2 surface=worldEye.xz+t*eyeRay.xz;
 if(surface.x<.011||surface.y< -8.388||surface.x>8.989||surface.y>-.011)return c;
 // The solid slate is 0.3 mm proud of the parquet. Its upper face
 // must not inherit the obscured boards' joint coverage.
 // Length of the camera footprint across a longitudinal or end joint.
 vec2 rake=vec2(worldAxes[0].y,worldAxes[1].y)/eyeRay.y;
 vec2 across=2.*t*lens*px*(vec2(worldAxes[0].x,worldAxes[1].x)-rake*eyeRay.x);
 vec2 along=2.*t*lens*px*(vec2(worldAxes[0].z,worldAxes[1].z)-rake*eyeRay.z);
 // Integrate the 180-micron bevel only when it cannot be resolved.
 // At 9.28 mm the slab is 0.28 mm above the level used for the oak.
 if(surface.x<.895&&abs(surface.y+4.275)<1.161){
  float delta53=surface.x-.84+.00028*eyeRay.x/eyeRay.y;
  float major53=max(abs(across.x),abs(across.y));
  float minor53=min(abs(across.x),abs(across.y));
  float band53=.5*(major53+minor53);
  float d53=abs(delta53);
  if(y>.00804&&major53>.00081&&major53<.028&&d53<band53+.00064){
   // The integral of a square pixel along a diagonal cut is trapezoidal.
   float tail53=max(.0,band53-d53);
   float fraction53=d53<.5*(major53-minor53)?.5-d53/major53:
       .5*tail53*tail53/max(.0000000001,major53*minor53);
   float oak53=delta53>.0?1.-fraction53:fraction53;
   vec2 pos53=centre(at);
   vec2 axis53=across/max(.0001,length(across));
   vec2 stride53=px*axis53*(1.66+.00049/major53);
   vec2 l53=centre(pos53-stride53),r53=centre(pos53+stride53);
   if(min(min(l53.x,l53.y),min(r53.x,r53.y))>.0&&max(max(l53.x,l53.y),max(r53.x,r53.y))<1.){
    vec3 pa53=worldEye+worldAxes*point(l53);
    vec3 pb53=worldEye+worldAxes*point(r53);
    // Accept only a real slate sample and its immediately adjacent board.
    if(abs(pa53.y-.00928)<.00036&&abs(pb53.y-.009)<.00047&&pa53.x<.8396&&pb53.x>.8404&&abs(pa53.z+4.275)<1.159){
     vec3 a53=textureLod(lightMap,l53,0.).rgb;
     vec3 b53=textureLod(lightMap,r53,0.).rgb;
     float weight53=smoothstep(.00081,.00286,major53)*(1.-smoothstep(.014,.028,major53));
     weight53*=1.-smoothstep(.64*band53,band53+.00064,d53);
     vec3 joined53=mix(a53,b53,oak53);
     return max(vec3(.0),c+weight53*(joined53-direct));
    }
   }
  }
  if(surface.x<.841)return c;
 }
 vec4 ends=abs(surface.y-boardEnds[int(floor(surface.x/.3))]);
 vec2 nearJoint=vec2(abs(fract(surface.x/.3+.5)-.5)*.3,min(min(ends.x,ends.y),min(ends.z,ends.w)));
 bool side=nearJoint.x<nearJoint.y;
 float offset=side?nearJoint.x:nearJoint.y;
 vec2 tangent=side?across:along;
 float span=length(tangent);
 if(span<.00255||offset>.0033+span*.76)return c;
 // The board gap covers only part of this pixel. Evaluate both edges
 // of the stripe, then integrate it over the projected pixel footprint.
 float halfWidth=.00315;
 float fraction=clamp((min(offset+.5*span,halfWidth)-max(offset-.5*span,-halfWidth))/span,0.,1.);
 vec2 pos=centre(at);
 vec2 reach=tangent*px*(1.18+.0043/span)/span;
 vec3 p=textureLod(lightMap,pos-reach,0.).rgb;
 vec3 q=textureLod(lightMap,pos+reach,0.).rgb;
 float aperture=smoothstep(.00255,.0085,span);
 vec3 oak=.5*(p+q);
 // Do not draw a bright table leg or rug across a board boundary.
 float rise=max(abs(worldEye.y+distanceAt(pos-reach)*(eyeRay.y-dot(reach,2.*lens*vec2(worldAxes[0].y,worldAxes[1].y))) - .009),
                abs(worldEye.y+distanceAt(pos+reach)*(eyeRay.y+dot(reach,2.*lens*vec2(worldAxes[0].y,worldAxes[1].y))) - .009));
 aperture*=1.-smoothstep(.010,.042,rise);
 vec3 incident=mix(direct,oak,1.-smoothstep(.0029,.0038,offset));
 vec3 replacement=incident*(1.-0.65*fraction);
 return max(vec3(0.),c+aperture*(replacement-direct));
}
#ifdef TRACING
 ${surfaces}
 uniform sampler2D reflectionMap;
#endif
#ifdef MOVING
 ${northPane72} uniform sampler2D previousMap;
 uniform mat4 reproject;
 uniform vec3 history;
 uniform vec2 previousJitter;
 uniform vec3 crystal61;
 const float limit61=0.06500;
 // One ray sees the same mountainside on a turn. Keep the moving flake
 // on this exposure and remove its prior contribution from the background.
 // A walk, near edge, opaque flake or unregistered tap starts fresh.
 bool backing61(inout vec4 prior61,float current61,vec2 uv61,float previous61,float depth61){
  bool canRead61=true;
  if(length((at-uv61)/px)>26.)return false;
  ivec2 dimensions61=textureSize(previousMap,0);
  vec2 cell61=(uv61+previousJitter)*vec2(dimensions61)-.5;
  ivec2 base61=ivec2(floor(cell61));
  if(any(lessThan(base61,ivec2(0)))||any(greaterThanEqual(base61+ivec2(1),dimensions61)))return false;
  vec2 t61=fract(cell61);
  vec3 v61=worldAxes*unproject(at,depth61)/previous61;
  vec3 clear61=vec3(0.);
  float total61=0.;
  bool priorSnow61=false;
  for(int i61=0;i61<4;i61++){
   ivec2 offset61=ivec2(i61%2,i61/2);
   vec2 weights61=mix(1.-t61,t61,vec2(offset61));
   float share61=weights61.x*weights61.y;
   if(share61<.00004)continue;
   ivec2 tap61=base61+offset61;
   vec4 sample61=texelFetch(previousMap,tap61,0);
   if(sample61.a<0.){
    float amount61=-16.*sample61.a;
    if(!canRead61||amount61>limit61+.0001)return false;
    vec2 r61=(vec2(tap61)+.5)/vec2(dimensions61)-previousJitter-.5;
    vec3 snow61=crystal61*(1.-.355*dot(r61,r61));
    sample61.rgb=max(vec3(0.),sample61.rgb-snow61*amount61)/(1.-amount61);
    priorSnow61=true;
   }else{
    if(sample61.a<2.5)return false;
    vec3 world61=worldEye+v61*sample61.a;
    if(world61.z>=-8.47&&world61.z<=2.89&&world61.x>=-.13&&world61.x<=9.08)return false;
   }
   clear61+=sample61.rgb*share61;total61+=share61;
  }
  if(total61<.999)return false;
  prior61.rgb=mix(clear61/total61,crystal61*(1.-.355*dot(at-.5,at-.5)),current61);
  if(priorSnow61)prior61.a=previous61;
  return true;
 }

 // On a translated view a sill can still cover the central sample
 // even while the four neighbouring rays straddle the snow outside.
 // Estimate the silhouette's coverage on the previous depth lattice.
 // Colour the edge using this exposure's two surfaces exclusively.
 vec3 reveal44(vec3 c,vec4 frame,float z,vec2 uv,float previousDepth,float pastDepth,vec3 previousLight){
  if(history.x<.9999||history.y>.5||z<.82||pastDepth<1.055*previousDepth)return c;
  vec2 here=at/px-.5;
  ivec2 cell=ivec2(floor(here)),size=textureSize(lightMap,0);
  if(any(lessThan(cell,ivec2(0)))||any(greaterThanEqual(cell+ivec2(1),size)))return c;
  vec2 t=(uv+previousJitter)*vec2(textureSize(previousMap,0))-.5;
  ivec2 back=ivec2(floor(t));
  vec4 prior=vec4(texelFetch(previousMap,back,0).a,
      texelFetch(previousMap,back+ivec2(1,0),0).a,
      texelFetch(previousMap,back+ivec2(0,1),0).a,
      texelFetch(previousMap,back+ivec2(1,1),0).a);
  // Reject foreground intrusions, moving coverage and any case where
  // a new face is closer than the previous central ray.
  float tolerance=.004+.016*previousDepth;
  if(any(lessThan(prior,vec4(previousDepth-tolerance))))return c;
  vec2 f=fract(t),p=fract(here);
  vec4 bw=vec4(1.-f.x,f.x,1.-f.x,f.x)*vec4(1.-f.y,1.-f.y,f.y,f.y);
  vec4 nw=vec4(1.-p.x,p.x,1.-p.x,p.x)*vec4(1.-p.y,1.-p.y,p.y,p.y);
  vec4 registered=1.-smoothstep(vec4(.47*tolerance),vec4(tolerance),abs(prior-previousDepth));
  float was=dot(registered,bw);
  if(was<=.49||registered[(f.x>.5?1:0)+(f.y>.5?2:0)]<.995)return c;
  vec4 raw=vec4(texelFetch(depthMap,cell,0).r,
      texelFetch(depthMap,cell+ivec2(1,0),0).r,
      texelFetch(depthMap,cell+ivec2(0,1),0).r,
      texelFetch(depthMap,cell+ivec2(1,1),0).r);
  vec4 ranges=plane.x/(1.-raw+raw*(plane.x/plane.y));
  float farthest=max(max(ranges.x,ranges.y),max(ranges.z,ranges.w));
  if(farthest<max(6.,1.22*z)||any(lessThan(ranges,vec4(.983*z))))return c;
  // A window must actually look outside. Keep the room's lit paper,
  // artwork and metal highlights on their original path.
  vec3 endRay=worldEye+worldAxes*unproject(at,farthest);
  float exterior=max(max(-endRay.x,endRay.x-9.),max(-endRay.z-8.4,endRay.z-4.55));
  if(exterior<.08)return c;
  vec4 nearFace=1.-step(vec4(1.018*z),ranges);
  if(any(lessThan(nearFace+step(vec4(1.19*z),ranges),vec4(.5))))return c;
  vec4 nearW=nw*nearFace;
  float hereFraction=dot(nearW,vec4(1.));
  if(hereFraction<=.29||hereFraction>=.9995)return c;
  vec4 r0=texelFetch(lightMap,cell,0),r1=texelFetch(lightMap,cell+ivec2(1,0),0);
  vec4 r2=texelFetch(lightMap,cell+ivec2(0,1),0),r3=texelFetch(lightMap,cell+ivec2(1,1),0);
  if(min(min(r0.a,r1.a),min(r2.a,r3.a))<.995)return c;
  vec3 front=(nearW.x*r0.rgb+nearW.y*r1.rgb+nearW.z*r2.rgb+nearW.w*r3.rgb)/hereFraction;
  vec4 farW=nw-nearW;
  vec3 beyond=(farW.x*r0.rgb+farW.y*r1.rgb+farW.z*r2.rgb+farW.w*r3.rgb)/(1.-hereFraction);
  const vec3 y=vec3(.2126,.7152,.0722);
  float base=dot(front,y),rise=dot(beyond-front,y);
  if(rise<.11+1.65*base)return c;
  float signal=clamp((.006+dot(c,y))/(.006+dot(frame.rgb,y)),.38,1.18);
  vec3 axis=(beyond-front)*signal;
  float distancePx=length((at-uv)/px);
  float trust=smoothstep(.08,.43,exterior)*smoothstep(.49,.68,was);
  trust*=smoothstep(.11,.45,rise-1.65*base)*(1.-smoothstep(16.,52.,distancePx));
  float correction=hereFraction-was;
  // Use both the geometric area estimate and the observed contrast
  // along the present foreground-to-snow axis to reject unstable shifts.
  float seen=dot(previousLight-c,y)/max(.01,signal*rise);
  correction=mix(correction,seen,.43);
  correction=clamp(correction,min(0.,seen),max(0.,seen));
  // Preserve both local end points and bound any change in coverage.
  float lift=clamp(correction,-min(.265,.80*(1.-hereFraction)),min(.265,.65*hereFraction));
  return clamp(c+axis*(.64*trust*lift),vec3(0.),vec3(48.));
 }
 // Reproject a static world point into the preceding jittered view.
 // The fourth channel carries linear depth on stationary surfaces.
 // Moving coverage is nonpositive. A negative value identifies the
 // recoverable weak snow term, never an accepted geometric depth.
 vec3 historyResolve(vec3 c,vec4 frame,float z,bool woodland,vec4 diagLow48,vec3 diagHigh48,float veil61){
  if(history.x<=0.||(frame.a<.995&&veil61<=0.))return c;
  vec4 prev=reproject*vec4(unproject(at,z),1.);
  if(prev.w<plane.x)return c;
  vec2 uv=.5+.5*prev.xy/prev.w;
  vec2 edge=min(uv,1.-uv);
  if(min(edge.x,edge.y)<max(px.x,px.y)){
   // A static exterior ray uses only the registered history tap. Its
   // sampled footprint is in full-resolution output pixels on both axes.
   if(!woodland||history.y<.5||history.x<.9999)return c;
   vec2 priorCell48=uv+previousJitter;
   vec2 half48=.5/vec2(textureSize(previousMap,0));
   if(any(lessThan(min(priorCell48,1.-priorCell48),half48)))return c;
  }
  vec4 past=textureLod(previousMap,uv+previousJitter,0.);
  if(veil61>0.||past.a<0.){
   if(history.x<.9999||history.y<.5||!woodland||z<2.5||prev.w<2.5)return c;
   if(!backing61(past,veil61,uv,prev.w,z))return c;
  }
  float dz=abs(prev.w-past.a);
  float threshold=.0016+.006*prev.w;
  if(past.a<.01)return c;
  float depthWeight=1.-smoothstep(.16*threshold,threshold,dz);
  // At an interpolated history coordinate, repeated bilinear reads
  // can wash out the paper edge. Prefer a well-centred fresh sample
  // when history spans several output texels.
  float trust=1.;
  if(!woodland){
   vec2 phase=abs(fract((uv+previousJitter)*vec2(textureSize(previousMap,0)))-.5);
   float spread=smoothstep(.02,.46,dot(phase,1.-phase));
   trust=1.-.48*spread;
   depthWeight*=1.-.068*spread;
  }
  // A fixed eye maps each ray to one previous position at every depth.
  // Preserve static edge coverage during a turn, even where the closest
  // texel and the interpolated prior sample straddle a silhouette.
  if(!woodland&&depthWeight<.91){
   depthWeight=max(depthWeight,.91*history.y*trust);
   // At nearby depths a translation can move the two points along
   // this ray by very different amounts. Bound that separation in
   // source pixels and reject distant layers before relaxing the test.
   if(depthWeight<.78&&dz<threshold){
    vec4 origin=reproject[3];
    vec2 turn=.5+.5*(prev.xy-origin.xy)/max(.001,prev.w-origin.w);
    vec2 separation=(uv-turn)/px*(dz/past.a);
    float close=1.-smoothstep(.64*threshold,threshold,dz);
    float together=1.-smoothstep(.0016,.0576,dot(separation,separation));
    depthWeight=max(depthWeight,.72*close*together*trust);
   }
   if(depthWeight<=0.)return reveal44(c,frame,z,uv,prev.w,past.a,past.rgb);
  }
  vec2 delta=(at-uv)/px;
  float motion=length(delta);
  float uncertain=0.;
  float travelShift44=0.;
  float keep=depthWeight*history.x;
  // Prefer the exposure closest to a real geometry sample. Screen
  // reuse stays depth-tested, so an uncovered edge starts fresh.
  vec2 relativePixel=fract(at/px)-.5;
  float offCentre=dot(relativePixel,relativePixel);
  // A pan across a pine can exchange a branch and the snowy
  // background in one sample. Only camera translation gives those two
  // depths different motion. Test the difference in screen pixels.
  if(woodland&&past.a>1.5){
   vec4 origin=reproject[3];
   vec2 turn=.5+.5*(prev.xy-origin.xy)/max(.001,prev.w-origin.w);
   travelShift44=length((uv-turn)/px);
   float sweep=travelShift44*abs(1.-prev.w/past.a);
   float sameRay=1.-smoothstep(.64,3.21,sweep);
   float nearGap=abs(past.a-prev.w)/max(1.,min(past.a,prev.w));
   float farField=smoothstep(2.,8.,min(past.a,prev.w));
   float adjacent=1.-smoothstep(.12,.46,nearGap);
   uncertain=(1.-sameRay)*(1.-adjacent);
   // Share a distant, almost parallel pan. As the camera translates,
   // preserve a fresh outline when a near bough pulls away from its background.

   float coverage=max(adjacent,mix(.42*farField,.91+.09*farField,sameRay));
   keep=max(keep,coverage*.997*history.x*(1.-smoothstep(12.,42.,motion)));
  }
  // Clip in linear colour against the current footprint, including its
  // occlusion and exposure. The small allowance preserves penumbras.
  vec4 samplea44=textureLod(lightMap,at+vec2(px.x,0.),0.);vec3 a=samplea44.rgb;
  vec4 sampleb44=textureLod(lightMap,at-vec2(px.x,0.),0.);vec3 b=sampleb44.rgb;
  vec4 sampled44=textureLod(lightMap,at+vec2(0.,px.y),0.);vec3 d=sampled44.rgb;
  vec4 samplee44=textureLod(lightMap,at-vec2(0.,px.y),0.);vec3 e=samplee44.rgb;
  vec3 gain=woodland?vec3(1.-.355*dot(at-.5,at-.5)):clamp((c+.006)/(frame.rgb+.006),vec3(.54),vec3(1.42));
  vec3 lo=min(c,min(min(a,b),min(d,e))*gain),hi=max(c,max(max(a,b),max(d,e))*gain);
  vec3 pad=.045*c+.0025;
  // The axial neighbours can miss a very fine branch. Allow it
  // to contribute a fraction of the measured contrast near an edge.
  if(woodland){
   float backing=(1.-uncertain)*smoothstep(2.7,9.,prev.w);
   pad+=min((hi-lo)*(.16+.098*backing),vec3(.057+.026*backing));
  }
  vec3 relative=abs(c-past.rgb)/(.029+c+abs(past.rgb));
  float shiftLight=max(relative.r,max(relative.g,relative.b));
  vec3 needleDelta44=vec3(0.);
  vec3 restore=past.rgb;
  if(woodland&&history.y<.5){
   // The bilinear reprojection removes more contrast on a half-texel
   // shift than an integral one. Restore part of the lost curvature
   // along each axis. Clamp the result to both the previous and the
   // new local exposure, so a dark bough never leaves a white halo.
   vec2 t=uv+previousJitter;
   vec2 dp=1./vec2(textureSize(previousMap,0));
   vec2 f=fract(t/dp-.5);
   vec2 variance=f*(1.-f);
   vec3 l=textureLod(previousMap,t-vec2(dp.x,0.),0.).rgb;
   vec3 r=textureLod(previousMap,t+vec2(dp.x,0.),0.).rgb;
   vec3 u=textureLod(previousMap,t-vec2(0.,dp.y),0.).rgb;
   vec3 v=textureLod(previousMap,t+vec2(0.,dp.y),0.).rgb;
   vec3 yy=variance.x*(past.rgb-.5*(l+r))+variance.y*(past.rgb-.5*(u+v));
   vec3 lower=min(past.rgb,min(min(l,r),min(u,v)));
   vec3 upper=max(past.rgb,max(max(l,r),max(u,v)));
   float calm=(1.-.71*uncertain)*(1.-smoothstep(25.,55.,motion));
   restore=clamp(past.rgb+0.48*calm*yy,lower,upper);
   // Through the north glass the same projected tree can cover both
   // the bright sky and an image of the room. Recover the interpolation
   // loss only where both exposures support one edge direction.
   if(history.x>=.9999&&motion<32.&&uncertain<.77&&veil61<=0.&&
      min(min(samplea44.a,sampleb44.a),min(sampled44.a,samplee44.a))>.998&&diagLow48.a>.998&&frame.a>.998){
    vec3 aim65=worldAxes*unproject(at,z);
    vec3 hit65=worldEye+aim65;
    float cast65=smoothstep(.45,1.46,-8.42-hit65.z)*smoothstep(.02,.23,-aim65.z/max(.001,z));
    if(cast65>.001&&worldEye.z> -8.42&&worldEye.z<2.90){
     float s65=(-8.409-worldEye.z)/min(-.0001,aim65.z);
     vec3 pane65=worldEye+s65*aim65;
     float band65=smoothstep(.05,.29,min(pane65.x,9.-pane65.x))*smoothstep(.86,1.49,pane65.y)*(1.-smoothstep(5.95,6.27,pane65.y));
     float mask65=cast65*band65*smoothstep(1.5,3.75,min(z,min(prev.w,past.a)));
     // Gradients in both exposures have the same orientation for a
     // branch edge or the reflection of a book. Occlusion, flickering
     // highlights and a moving flake will typically disagree.
     vec3 Y65=vec3(.2126,.7152,.0722);
     vec2 g65=vec2(dot(a-b,Y65),dot(d-e,Y65))*gain.x;
     vec2 p65=vec2(dot(r-l,Y65),dot(u-v,Y65));
     float mag65=length(g65)*length(p65);
     float signed65=dot(g65,p65)/(.00008+mag65);
     float energy65=mag65/(.0025+pow(dot(Y65,c+past.rgb),2.));
     float agree65=smoothstep(.41,.91,signed65)*smoothstep(.012,.060,energy65);
     float trust65=(1.-smoothstep(.34,.75,shiftLight))*(1.-smoothstep(.22,.81,uncertain));
     float aperture65=mask65*trust65*agree65*(1.-smoothstep(17.,32.,motion));
     // Only compensate the lost MTF between the sensor and the last
     // sample. Bilinear interpolation has unit DC gain and variance f(1-f).
     // Bound all components by the previous local envelope.
     vec3 rebuilt65=clamp(restore+1.04*yy,lower,upper);
     restore=mix(restore,rebuilt65,aperture65);
     // Give a translated, well-centred fresh exposure a little more
     // weight on the supported edge. The original depth tests still win.
     keep*=1.-.097*aperture65*(1.-smoothstep(.013,.25,offCentre));
    }
   }
   // A subpixel twig can miss the whole current footprint even when
   // the reprojected snow behind it is still visible. Preserve a small
   // part of that fractional coverage only on a stable, distant layer.
   float depth44=min(z,min(prev.w,past.a));
   float static44=min(min(samplea44.a,sampleb44.a),min(sampled44.a,samplee44.a));
   if(history.x>=.9999&&depth44>6.&&static44>=.995&&shiftLight<.55&&motion<41.){
    vec3 limited44=clamp(restore,lo-pad,hi+pad);
    vec3 shape44=clamp(past.rgb+(.48+.187)*calm*yy,lower,upper);
    vec3 bound44=min(.42*(upper-lower)+.06*(hi-lo),.113*(c+.07));
    vec3 request44=clamp(.69*(shape44-limited44),-bound44,bound44);
    float peak44=max(max(abs(request44.x),abs(request44.y)),abs(request44.z));
    float gap44=dz/depth44;
    if(peak44>.0005&&gap44<.07){
     vec3 point44=worldEye+worldAxes*unproject(at,z);
     float outside44=max(max(-point44.x,point44.x-9.),max(-point44.z-8.4,point44.z-4.55));
     float accept44=smoothstep(.06,.47,outside44)*smoothstep(6.,12.,depth44);
     accept44*=1.-smoothstep(.012,.07,gap44);
     accept44*=1.-smoothstep(.21,.58,travelShift44*dz/past.a);
     accept44*=1.-smoothstep(.31,.55,shiftLight);
     accept44*=1.-smoothstep(16.,41.,motion);
     accept44*=smoothstep(.0005,.002,peak44);
     // Test each member of the bilinear footprint. A depth of zero
     // means moving coverage and cannot represent a stationary bough.
     ivec2 cell44=ivec2(floor(t/dp-.5));
     vec4 depths44=vec4(texelFetch(previousMap,cell44,0).a,
          texelFetch(previousMap,cell44+ivec2(1,0),0).a,
          texelFetch(previousMap,cell44+ivec2(0,1),0).a,
          texelFetch(previousMap,cell44+ivec2(1,1),0).a);
     float near44=min(min(depths44.x,depths44.y),min(depths44.z,depths44.w));
     float far44=max(max(depths44.x,depths44.y),max(depths44.z,depths44.w));
     float spread44=travelShift44*max(abs(1.-prev.w/max(1.,near44)),abs(1.-prev.w/max(1.,far44)));
     vec4 bilinear44=vec4(1.-f.x,f.x,1.-f.x,f.x)*vec4(1.-f.y,1.-f.y,f.y,f.y);
     vec4 mask44=1.-smoothstep(vec4(threshold),vec4(2.7*threshold),abs(depths44-prev.w));
     accept44*=smoothstep(.752,.946,dot(mask44,bilinear44));
     accept44*=smoothstep(6.,11.,near44)*(1.-smoothstep(.18,.75,spread44));
     // Keep the first exterior texel beside a nearer window frame or
     // foreground branch on the original reconstruction too.
     float surround44=min(min(distanceAt(at+vec2(px.x,0.)),distanceAt(at-vec2(px.x,0.))),
                          min(distanceAt(at+vec2(0.,px.y)),distanceAt(at-vec2(0.,px.y))));
     accept44*=smoothstep(4.5,8.5,surround44);
     needleDelta44=request44*accept44;
    }
   }
  }
  vec3 old=clamp(restore,lo-pad,hi+pad)+needleDelta44;
  // Shiny objects and transparent layers can have independent optical
  // flow. A changing highlight has a shorter memory than flat paint.
  if(woodland && shiftLight>.59)keep*=1.-.14*uncertain;
  float opticalChange=woodland?.072+.062*uncertain:.72;
  if(!woodland&&shiftLight>.13){
   // Turning in place does not change a world point's reflection ray.
   // Compare the depth-tested point with the same direction at infinity.
   // Allow a bright, spatially resolved glint a longer memory only when
   // the change in direction is smaller than a source pixel.
   vec4 origin=reproject[3];
   vec2 turn=.5+.5*(prev.xy-origin.xy)/max(.001,prev.w-origin.w);
   vec2 parallax=(uv-turn)/px;
   float overlap=1.-smoothstep(.04,1.,dot(parallax,parallax));
   float range=dot(hi-lo,vec3(.2126,.7152,.0722));
   opticalChange-=.43*overlap*smoothstep(.048,.241,range);
  }
  keep*=1.-opticalChange*smoothstep(.13,.65,shiftLight);
  keep*=woodland?mix(.911,.495,smoothstep(10.,50.,motion)):mix(.742,.373,smoothstep(1.,54.,motion));
  keep=min(woodland?.932:.86,keep*(.974+.42*offCentre));
  keep*=(1.-.08*uncertain)*(1.-smoothstep(64.,145.,motion));
  // With a fixed eye, neighbouring layers have exactly the same
  // motion. Resolve a narrow edge of reflected sky, wood or lettering
  // against its earlier coverage, with no further samples on a walk.
  if(history.y>.5&&!woodland){
   const vec3 Y=vec3(.2126,.7152,.0722);
   float contrast=dot(hi-lo,Y);
   float transition=smoothstep(.038,.36,contrast/(.025+dot(hi+lo,Y)));
   vec2 t=uv+previousJitter;
   vec2 dp=1./vec2(textureSize(previousMap,0));
   vec2 f=fract(t/dp-.5);
   vec2 variance=f*(1.-f);
   float across=dot(variance,vec2(1.));
   float reserve=1.-smoothstep(17.,62.,motion);
   float span=transition*reserve;

   float steady=0.853*history.x*(1.-0.317*across);
   keep=mix(keep,max(keep,steady),span);
   vec3 threadTap48=past.rgb;
   if(span>.02&&across>.012){
    vec3 l=textureLod(previousMap,t-vec2(dp.x,0.),0.).rgb;
    vec3 r=textureLod(previousMap,t+vec2(dp.x,0.),0.).rgb;
    vec3 b0=textureLod(previousMap,t-vec2(0.,dp.y),0.).rgb;
    vec3 a0=textureLod(previousMap,t+vec2(0.,dp.y),0.).rgb;
    vec3 bend=variance.x*(past.rgb-.5*(l+r))+variance.y*(past.rgb-.5*(b0+a0));
    vec3 low=min(past.rgb,min(min(l,r),min(b0,a0)));
    vec3 high=max(past.rgb,max(max(l,r),max(b0,a0)));
    threadTap48=clamp(past.rgb+1.31*span*bend,low,high);
    old=clamp(threadTap48,lo-pad,hi+pad);
   }
   // On the seat roll the throw's two stitched ends have pale cords
   // against a dark stripe. Test both samples against the measured
   // curved shell before integrating coverage of an unresolved strand.
   if(history.x>=.9999&&motion<26.&&z>.30&&min(min(samplea44.a,sampleb44.a),min(sampled44.a,samplee44.a))>=.995){
    vec3 reachThread48=worldAxes*unproject(at,z);
    vec3 roll48=worldEye+reachThread48-vec3(5.295,.676,-7.289);
    float band48=abs(abs(roll48.z)-.166);
    if(roll48.y>-.007&&band48<.075&&abs(roll48.x)<.2&&roll48.y<.20){
     vec3 deltaThread48=reachThread48*(past.a/prev.w-1.);
     vec3 other48=roll48+deltaThread48;
     float errors48=max(abs(length(roll48.xy)-.169),abs(length(other48.xy)-.169));
     float both48=max(band48,abs(abs(other48.z)-.166));
     float shell48=(1.-smoothstep(.017,.031,errors48))*(1.-smoothstep(.055,.075,both48));
     shell48*=1.-smoothstep(.036,.068,length(deltaThread48));
     float pitch48=2.*z*px.y*lens.y;
     float cord48=smoothstep(.00092,.0025,pitch48);
     // Retain the existing curvature estimate on the thread too.
     // A half-texel shift has no support at the finest frequency.
     vec2 cordBand48=max(vec2(0.),1.-4.*(variance));
     float cordPower48=cordBand48.x*cordBand48.y;
     float cordTransfer48=cordPower48;
     float confidence48=shell48*cord48*cordTransfer48*(1.-smoothstep(11.,26.,motion));
     old=mix(old,threadTap48,0.840*confidence48);
     keep=mix(keep,max(keep,0.918),confidence48);
    }
   }
  }
  // A fixed eye keeps the same ray even when the registered pixel
  // switches between a needle and distant snow. Only extend support
  // under a stable sky and with clear coverage around this sample.
  if(woodland&&history.y>.5&&history.x>.999&&past.a>1.5&&motion<34.){
   float openSky=min(min(samplea44.a,sampleb44.a),min(sampled44.a,samplee44.a));
   vec3 Y=vec3(.2126,.7152,.0722);
   float hit=smoothstep(.995,.9995,openSky)*smoothstep(2.,7.,min(past.a,prev.w));
   float contrast=dot(hi-lo,Y)/(.027+dot(hi+lo,Y));
   float crossing=smoothstep(.04,.38,contrast);
   float coverage=hit*crossing*(1.-smoothstep(15.,34.,motion));
   float tolerance=1.-smoothstep(.48,.80,shiftLight);
   vec3 border=min(0.1180*(c+.059),0.3900*(hi-lo));
   old+=coverage*tolerance*clamp(past.rgb-old,-border,border);
   float memory=mix(0.9190,0.9710,smoothstep(.08,.53,shiftLight));
   keep=mix(keep,max(keep,memory),coverage*mix(0.9200,1.,tolerance));
   // Only a fixed eye shares a direction across separated surfaces.
   // The prior sample is already centred on the output lattice.
   float gap48=abs(prev.w-past.a)/max(1.,min(prev.w,past.a));
   float layers48=smoothstep(.025,.24,gap48);
   float fixed48=hit*(1.-smoothstep(10.,24.,motion));
   vec2 phase48=fract((uv+previousJitter)*vec2(textureSize(previousMap,0))-.5);
   // Linear interpolation by f retains (1-2f)^2 of the power at
   // Nyquist. Use the separable response to limit how far a fine
   // silhouette can relax the current exposure's bounds.
   vec2 branchBand48=max(vec2(0.),1.-4.*(phase48*(1.-phase48)));
   float branchPower48=branchBand48.x*branchBand48.y;
   float branchTransfer48=branchPower48;
   fixed48*=branchTransfer48;

   vec3 initial48=old;
   vec3 bottom48=min(lo,diagLow48.rgb*gain);
   vec3 top48=max(hi,diagHigh48*gain);
   float edge48=dot(top48-bottom48,Y)/(.027+dot(top48+bottom48,Y));
   float mask48=smoothstep(.995,.9995,diagLow48.a);
   float support48=mask48*fixed48*smoothstep(.065,.36,edge48);
   vec3 seen48=clamp(past.rgb,bottom48-pad,top48+pad);
   vec3 limit48=min(.75*(top48-bottom48),.47*(c+.18));
   // Only recover a previous colour actually present in this footprint.
   vec3 delta48=clamp(seen48-old,-limit48,limit48);
   vec3 toward48=past.rgb-old;
   delta48=clamp(delta48,min(vec3(0.),toward48),max(vec3(0.),toward48));
   old+=support48*(.68+.19*layers48)*delta48;

   // A branch and its backdrop can exchange the centre sample.
   // Bound the unseen portion separately from observed colour.
   vec3 lost48=clamp(past.rgb-old,-.38*(c+.10),.38*(c+.10));
   old+=.76*mask48*fixed48*layers48*lost48;
   // A linearly sampled history depth alone cannot identify a flake
   // under one corner of its footprint. Reject any moving or foreground
   // tap before accepting a fractional correction. Near exact centres
   // only the previously tested centre can materially contribute.
   // A fixed eye sees the same room reflection and the same forest
   // ray at every depth. The north glass display correction increases
   // the response to changes in the centre sample by up to 0.51.
   // Balance part of that gain with the registered observation, only
   // while its footprint still carries the fine band of the edge.
   float balance72=0.;
   if(history.z<.5&&history.x>=.9999&&openSky>.999&&diagLow48.a>.999&&
      frame.a>.999&&veil61<=0.&&depthWeight>.5&&fixed48>.01&&shiftLight<.35){
    float window72=pane68(at,z);
    if(window72>0.){
     // The projected grate has a moving flame even on a pure turn.
     vec3 ray72=normalize(worldAxes*unproject(at,z));
     vec3 stove72=vec3(.411,.408,-12.473)-worldEye;
     vec3 miss72=stove72-max(0.,dot(ray72,stove72))*ray72;
     float stable72=smoothstep(.22,.65,dot(miss72,miss72));
     vec2 slope72=vec2(dot(a-b,Y),dot(d-e,Y))*gain.x;
     float power72=dot(slope72,slope72);
     float scale72=.013+dot(c,Y);
     float support72=power72/(power72+.02*scale72*scale72);
     float agree72=smoothstep(.5,.99,depthWeight)*(1.-smoothstep(.10,.35,shiftLight));
     balance72=.24*window72*fixed48*stable72*support72*agree72;
    }
   }
   vec3 effect48=abs(old-initial48);
   bool altered72=max(max(effect48.x,effect48.y),effect48.z)>.00001;
   if((altered72||balance72>0.)&&dot(phase48,1.-phase48)>.0002){
    ivec2 dims48=textureSize(previousMap,0);
    ivec2 base48=ivec2(floor((uv+previousJitter)*vec2(dims48)-.5));
    if(any(lessThan(base48,ivec2(0)))||any(greaterThanEqual(base48+ivec2(1),dims48))){
     if(altered72)old=initial48;
     balance72=0.;
    }
    else{
     float n048=texelFetch(previousMap,base48,0).a;
     float n148=texelFetch(previousMap,base48+ivec2(1,0),0).a;
     float n248=texelFetch(previousMap,base48+ivec2(0,1),0).a;
     float n348=texelFetch(previousMap,base48+ivec2(1,1),0).a;
     float near48=min(min(n048,n148),min(n248,n348));
     if(altered72)old=mix(initial48,old,smoothstep(2.,5.,near48));
     balance72*=smoothstep(2.,5.,near48);
    }
   }
   // Keep the original clamps. A unit input still has unit gain.
   keep+=(1.-keep)*balance72/(1.+balance72);


   // An axial neighbour one source pixel away also needs the
   // adjacent half-texel. At the end of the sensor that sample
   // repeats the border colour. A fixed eye can restore the missing
   // support only when the same ray previously had a complete footprint.
   vec2 reach48=min(at,1.-at)/px;
   float spanEdge48=min(reach48.x,reach48.y);
   if(spanEdge48<1.5&&diagLow48.a>=.995&&openSky>=.995&&history.x>=.9999){
    vec2 source48=min(uv,1.-uv)/px;
    float complete48=smoothstep(.5,1.5,min(source48.x,source48.y));
    float repeat48=1.-smoothstep(.42,1.5,spanEdge48);
    // A forward depth shortens toward the periphery even for the
    // same object distance. Only when the two measured depths agree,
    // evaluate the separation from foreground in radial metres.
    float grazing48=length(unproject(at,z))*min(1.,past.a/prev.w);
    float coherent48=1.-smoothstep(.012,.055,gap48);
    float extent48=mix(hit,max(hit,smoothstep(.995,.9995,openSky)*smoothstep(2.,7.,grazing48)),coherent48);
    float stationary48=extent48*complete48*repeat48*(1.-smoothstep(12.,27.,motion));
    ivec2 sizeEdge48=textureSize(previousMap,0);
    vec2 gridEdge48=(uv+previousJitter)*vec2(sizeEdge48)-.5;
    ivec2 ij48=ivec2(floor(gridEdge48));
    if(any(lessThan(ij48,ivec2(0)))||any(greaterThanEqual(ij48+ivec2(1),sizeEdge48)))stationary48=0.;
    else{
     float a48=texelFetch(previousMap,ij48,0).a;
     float b48=texelFetch(previousMap,ij48+ivec2(1,0),0).a;
     float c48=texelFetch(previousMap,ij48+ivec2(0,1),0).a;
     float d48=texelFetch(previousMap,ij48+ivec2(1,1),0).a;
     stationary48*=smoothstep(1.5,4.,min(min(a48,b48),min(c48,d48)));
    }
    old=mix(old,past.rgb,0.9000*stationary48);
   }
   // The eye and projection are stationary for the few frames between
   // walking and the native lens samples. Only jitter moves a branch
   // across the sensor. Integrate the two estimates of this exact ray.
   if(history.z>.5&&history.x>=.9999&&mask48>.999&&openSky>.999&&frame.a>.999){
    vec2 heldPx53=(uv+previousJitter)*vec2(textureSize(previousMap,0))-gl_FragCoord.xy;
    if(dot(heldPx53,heldPx53)<.000016){
     vec3 resolved53=mix(c,old,keep);
     float a53=dot(resolved53,Y),b53=dot(past.rgb,Y);
     float contrast53=abs(a53-b53)/(.055+a53+b53);
     float hold53=smoothstep(.17,.56,contrast53)*smoothstep(1.5,4.,min(z,past.a));
     return mix(resolved53,past.rgb,.68*hold53);
    }
   }
  }
  // The centre ray, its bilinear footprint and the axial neighbours
  // need 1.5 source texels of headroom. At the sensor rim a clamped
  // texel can repeat one side of a bright edge into the other side.
  // A turn can give that same ray an earlier complete observation.
  vec3 resolve64=mix(c,old,keep);
  vec2 rim64=min(at,1.-at)/px;
  float here64=min(rim64.x,rim64.y);
  if(here64<1.5&&history.y>.5&&history.x>=.9999&&history.z<.5&&motion<26.
     &&frame.a>.999&&veil61<=0.&&(!woodland||diagLow48.a>.999)
     &&min(min(samplea44.a,sampleb44.a),min(sampled44.a,samplee44.a))>.999){
   vec2 earlier64=min(uv,1.-uv)/px;
   float there64=min(earlier64.x,earlier64.y);
   if(there64>max(.55,here64)&&min(past.a,prev.w)>.4){
    ivec2 shape64=textureSize(previousMap,0);
    vec2 addr64=(uv+previousJitter)*vec2(shape64)-.5;
    ivec2 start64=ivec2(floor(addr64));
    if(all(greaterThanEqual(start64,ivec2(0)))&&all(lessThan(start64+ivec2(1),shape64))){
     // Reject unresolved foreground samples, moving tags, large depth
     // changes and positions where interpolation lost the fine band.
     vec4 prior64=vec4(texelFetch(previousMap,start64,0).a,
       texelFetch(previousMap,start64+ivec2(1,0),0).a,
       texelFetch(previousMap,start64+ivec2(0,1),0).a,
       texelFetch(previousMap,start64+ivec2(1),0).a);
     vec4 dz64=abs(prior64-prev.w)/prev.w;
     float spread64=max(max(dz64.x,dz64.y),max(dz64.z,dz64.w));
     vec2 t64=fract(addr64);
     vec2 response64=max(vec2(0.),1.-4.*t64*(1.-t64));
     float trust64=response64.x*response64.y*(1.-smoothstep(.013,.036,spread64));
     float missed64=1.-smoothstep(.34,1.5,here64);
     float complete64=smoothstep(max(.55,here64),1.5,there64);
     float share64=trust64*missed64*complete64*(1.-smoothstep(12.,26.,motion));
     return mix(resolve64,past.rgb,.84*share64);
    }
   }
  }
  return resolve64;
 }
#endif
void main(){
 float z=distanceAt(at);
 vec2 q=at/small-.5;
 #ifdef MOVING
  vec2 cell=(floor(q)+.5)*small, f=fract(q);
  const int begin=0;
 #else
  vec2 cell=(floor(q+.5)+.5)*small, f=fract(q+.5)-.5;
  const int begin=-1;
 #endif
 float total=.055,visible=.055;
 #ifdef TRACING
  vec4 bounce=vec4(0.);
  // The depth texture selects a geometry sample, whereas a moving
  // exposure can land between samples. Evaluate the receiver at
  // that texel's true centre. A subpixel offset otherwise causes
  // wood and brass to fall outside their own height tolerance.
  vec3 w0=eye+axes*unproject(centre(at),z);
  bool receiver=z<11.&&quality.y>.5&&polish(w0,z).x>0.;
  float received=.047;
 #endif
 for(int j=begin;j<=1;j++)for(int i=begin;i<=1;i++){
  vec2 o=vec2(float(i),float(j));
  vec2 t=texture2D(shadeMap,cell+o*small).rg;
  #ifdef MOVING
   vec2 dist=abs(o-f);
   float base=(1.-.82*dist.x)*(1.-.82*dist.y)*2.5;
  #else
   float base=1./(1.+dot(o-f,o-f)*1.32);
  #endif
  float w=base;
  float jump=abs(z-t.y)/(.004+.0095*min(6.,z));
  w/=1.+jump*jump;
  total+=w;visible+=t.x*w;
  #ifdef TRACING
   if(receiver){
    // A centimetre in camera depth can be a fraction of a millimetre
    // in height on a plank. Reject the feet of chairs and raised books.
    vec2 tap=clamp(cell+o*small,small*.5,1.-small*.5);
    vec3 up=vec3(axes[0].y,axes[1].y,axes[2].y);
    float h=abs(dot(up,unproject(centre(tap),t.y))+(eye.y-w0.y));
    float r=(1.-smoothstep(.00055+.00036*z,.00125+.00068*z,h))*base;
    received+=r;bounce+=r*textureLod(reflectionMap,tap,0.);
   }
  #endif
 }
 vec4 frame=textureLod(lightMap,at,0.);
 #ifdef MOVING
  if(history.x>=.9999&&history.y<.5)frame.rgb=joinLight46(frame,z);
 #endif

 #ifdef MOVING
  if(history.x>=.9999&&history.y<.5)frame.rgb=casement46(frame,z);
  if(history.x>=.9999&&history.y<.5&&history.z<.5)frame.rgb=edge56(frame,z);
 #endif
 vec3 c=frame.rgb;
 #ifdef TRACING
  // The existing bilateral weights reject colour across depth breaks.
  // Hits replace a small amount of the baked response, misses leave it intact.
  c+=(bounce.rgb-bounce.a*c)/received;
 #endif
 c=plankLight(c,frame.rgb,z);
 #ifndef STORED
  vec3 outdoors=worldEye+worldAxes*vec3((2.*at-1.+shift)*lens,-1.)*z;
  bool woodland=outdoors.z< -8.47||outdoors.z>2.89||outdoors.x>9.08||outdoors.x<-.13;
  #ifdef MOVING
   float opacity61=0.;
   vec4 diagLow48=vec4(0.);
   vec3 diagHigh48=vec3(0.);
  #endif
  if(woodland){
   // Filter unresolved contrast, especially needles against snow,
   // in local exposure space. Never put moving snow in the history.
   vec2 d=px*.62;
   #ifdef MOVING
    // Begin with a narrower local filter when a new surface comes into
    // view and the same ray traverses more than one layer of foliage.
    d*=mix(0.89,1.,history.y);
   #endif
   vec4 diag0=textureLod(lightMap,at+d,0.); vec3 c0=diag0.rgb;
   vec4 diag1=textureLod(lightMap,at-d,0.); vec3 c1=diag1.rgb;
   vec4 diag2=textureLod(lightMap,at+vec2(-d.x,d.y),0.); vec3 c2=diag2.rgb;
   vec4 diag3=textureLod(lightMap,at+vec2(d.x,-d.y),0.); vec3 c3=diag3.rgb;
   #ifdef MOVING
    // These four pre-existing taps bracket fine oblique highlights
    // and needles that can miss both axial pairs. Preserve their mask.
    diagLow48=min(min(diag0,diag1),min(diag2,diag3));
    diagHigh48=max(max(c0,c1),max(c2,c3));
   #endif
   vec3 tones=vec3(.22,.68,.1);
   vec3 mean=.25*(c0+c1+c2+c3);
   float variation=dot(max(max(c0,c1),max(c2,c3))-min(min(c0,c1),min(c2,c3)),tones);
   float detail=max(variation,abs(dot(c-mean,tones)));
   float amount=smoothstep(.022,.239,detail/(.065+dot(c+mean,tones)*.5));
   // Merge only the unresolved edge in local exposure space. A thin
   // opening onto sunlit snow must not light the full width of the branch.
   vec3 shoulder=mean*(c+.015)/(frame.rgb+.015);
   float weight=amount*.635;
   #ifdef MOVING
    weight=amount*.716;
    vec3 extremes=max(max(c0,c1),max(c2,c3))-min(min(c0,c1),min(c2,c3));
    float point=abs(dot(c-mean,tones));
    float unstable=smoothstep(.22,.69,(point+.15*dot(extremes,tones))/(.039+dot(tones,(mean+c)*.5)));
    weight=mix(weight,.94,unstable);
    // Suppress a bright pixel on a dark spray, or a dark pixel
    // surrounded by snow. A continuous edge keeps its full width.
    float side=dot(mean-c,tones);
    float span=max(.008,dot(extremes,tones));
    float outlier=smoothstep(.15,.56,abs(side)/span);
    weight=mix(weight,.944,max(outlier*amount,0.));
    // The opposite tips of two needles can land in the middle of
    // four diagonal samples. Include a very small axial contribution.
    vec4 axial=.25*(textureLod(lightMap,at+vec2(px.x,0.),0.)+
     textureLod(lightMap,at-vec2(px.x,0.),0.)+
     textureLod(lightMap,at+vec2(0.,px.y),0.)+
     textureLod(lightMap,at-vec2(0.,px.y),0.));
    shoulder=mix(shoulder,axial.rgb,.31*amount);
    // Bright branches backed by a reflected shelf can be much thinner
    // than their pitch. A lone tap has no directional support. Paired
    // samples on a common edge do. Compare the two independent diagonals
    // with the centre before changing its footprint.
    if(history.y<.5&&history.x>.9999&&frame.a>.999&&diagLow48.a>.999&&axial.a>.999
        &&outdoors.z< -8.90&&worldEye.z> -8.41&&worldEye.z<2.90){
     vec3 along65=outdoors-worldEye;
     float ratio65=(-8.409-worldEye.z)/min(-.001,along65.z);
     vec3 wall65=worldEye+ratio65*along65;
     float panel65=smoothstep(.05,.31,min(wall65.x,9.-wall65.x))*smoothstep(.90,1.50,wall65.y)*(1.-smoothstep(5.98,6.27,wall65.y));
     vec4 readings65=vec4(dot(c0,tones),dot(c1,tones),dot(c2,tones),dot(c3,tones));
     float center65=dot(c,tones),mid65=dot(mean,tones);
     vec2 grad65=readings65.xz-readings65.yw;
     float ridge65=abs((readings65.x+readings65.y)-(readings65.z+readings65.w));
     float power65=length(grad65);
     float resolved65=smoothstep(.36,.86,power65/(.002+ridge65+1.5*point));
     float stable65=panel65*resolved65*smoothstep(.12,.53,power65/(.055+mid65+center65));
     weight*=1.-.33*stable65;
    }
   #endif
   float exposure=.42+dot(c,tones);
   float backdrop=.42+dot(shoulder,tones);
   float fraction61=weight*exposure/mix(backdrop,exposure,weight);
   #ifdef MOVING
    // Use the existing optical footprint. A moving crystal has a
    // central, four diagonal and four axial contributions to the ray.
    if(frame.a<.995&&frame.a>1.-limit61&&diagLow48.a>.86&&z>=2.5&&history.y>.5&&history.x>=.9999){
     float centre61=.25*(diag0.a+diag1.a+diag2.a+diag3.a);
     float moving61=1.-mix(frame.a,mix(centre61,axial.a,.31*amount),fraction61);
     if(moving61>.00075&&moving61<limit61)opacity61=moving61;
    }
   #endif
   c=mix(c,shoulder,fraction61);
  }
 #endif
 float lum=dot(c,vec3(.2126,.7152,.0722));
 float shade61=mix(visible/total,1.,smoothstep(.51,1.28,lum));
 c*=shade61;
 c+=texture2D(bloomMap,at).rgb*.099;
 // Smooth optical falloff. Never darken the separate inspection view.
 vec2 r=at-.5;c*=1.-.355*dot(r,r);
 #ifdef MOVING
  c=clamp(c,vec3(0.),vec3(48.));
  if(shade61<.84)opacity61=0.;
  opacity61*=shade61;
  float tag61=frame.a<.995?-.0625*opacity61:z;
  gl_FragColor=vec4(historyResolve(c,frame,z,woodland,diagLow48,diagHigh48,opacity61),tag61);
 #elif defined(STORED)
  // Compress linear values into four small sample buffers. Keep the
  // highlight range for the common tone mapper after reconstruction.
  c=clamp(c,vec3(0.),vec3(48.));
  gl_FragColor=vec4(sqrt(c/(1.+c)),frame.a);
 #else
  gl_FragColor=vec4(max(c,vec3(0.)),1.);
 #endif
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
// Four complementary subpixel locations. At rest every displayed frame
// integrates the same set. No history from another camera can be shown.
// The flame and flake shaders mark moving coverage in the alpha channel.
const offsets=[[-.375,-.125],[.375,.125],[.125,-.375],[-.125,.375]];
// The native four-exposure image has a much narrower aperture than
// a reprojected view of the same branches. Repair the walking image
// only on display. It never supplies sharpened pixels to later walks.
const canopy68=`
${northPane72}vec3 branch68(sampler2D plate,vec2 uv,vec3 original,vec3 displayed,float mask){
 if(mask<=0.)return displayed;
 // Integer spacing on the output lattice keeps a negative snow tag
 // from being interpolated together with a positive surface depth.
 vec2 step68=2./vec2(textureSize(plate,0));
 vec4 a=textureLod(plate,uv+vec2(step68.x,0.),0.);
 vec4 b=textureLod(plate,uv-vec2(step68.x,0.),0.);
 vec4 d=textureLod(plate,uv+vec2(0.,step68.y),0.);
 vec4 e=textureLod(plate,uv-vec2(0.,step68.y),0.);
 if(min(min(a.a,b.a),min(d.a,e.a))<=1.5)return displayed;
 const vec3 Y=vec3(.2126,.7152,.0722);
 vec4 light=vec4(dot(a.rgb,Y),dot(b.rgb,Y),dot(d.rgb,Y),dot(e.rgb,Y));
 float center=dot(original,Y);
 // Across a resolved edge the first derivative identifies the normal.
 // The second difference along that normal estimates aperture loss.
 // Opposite equal neighbours contribute no evidence for an isolated
 // glint or a one-pixel checkerboard. A constant or linear ramp is exact.
 vec2 slope=light.xz-light.yw;
 vec2 bend=center-.5*(light.xz+light.yw);
 vec2 power=slope*slope;
 float noise=.02*(.013+center)*(.013+center);
 float detail=dot(power,bend)/(power.x+power.y+noise);
 float gain=1.+clamp(.51*detail/max(.003,center),-.24,.24);
 vec3 lo=min(original,min(min(a.rgb,b.rgb),min(d.rgb,e.rgb)));
 vec3 hi=max(original,max(max(a.rgb,b.rgb),max(d.rgb,e.rgb)));
 return mix(displayed,clamp(original*gain,lo,hi),mask);
}
`;
const reconstruct=`
varying vec2 at;
uniform sampler2D a,b,c,d;
uniform float count;
uniform sampler2D walking;
uniform vec2 walkJitter,px,lens,shift;
uniform vec2 planeOffset[4];
uniform vec3 worldEye;
uniform mat3 worldAxes;
uniform float linger;
${canopy68}
vec3 radiance(vec4 p){
 vec3 q=p.rgb*p.rgb;
 return q/max(vec3(.017),1.-q);
}
void main(){
 // Reconstruct the four lens positions with a narrow tent. The first
 // exposure now has the same optical centre as the final image, including
 // book edges and branches seen through glass. No depth blur on the reader.
 vec4 u=texture2D(a,at-planeOffset[0]*px);
 vec4 v=texture2D(b,at-planeOffset[1]*px);
 vec4 w=texture2D(c,at-planeOffset[2]*px);
 vec4 x=texture2D(d,at-planeOffset[3]*px);
 vec3 now=radiance(u);
 vec3 sum=now+radiance(v)*step(2.,count)+radiance(w)*step(3.,count)+radiance(x)*step(4.,count);
 float stable=min(min(u.a,v.a),min(w.a,x.a));
 float old=smoothstep(.73,.997,stable);
 vec3 c=mix(now,sum/count,old);
 // Normalised linear colour at the same eye pose is already available
 // when the walker pauses. Let the first three finer samples replace it
 // progressively. The fourth and all subsequent sets stand alone.
 if(linger>0.&&old>.996){
  vec4 prior=texture2D(walking,at-walkJitter);
  // Carry the displayed branch estimate at this exact pose. Preserve
  // the original treatment of the moving mask and all four full samples.
  float glass68=stable>.999?pane68(at,prior.a):0.;
  if(glass68>0.)prior.rgb=branch68(walking,at-walkJitter,prior.rgb,prior.rgb,glass68);
  // The final walking image and the four new samples share an eye.
  // A dark sample can be the shadowed side of a bright narrow edge.
  // Bound a large outlier without clipping the rest of that edge away.
  vec3 entering=min(prior.rgb,c*2.8+.107);
  vec3 point=worldEye+worldAxes*vec3((2.*at-1.+shift)*lens,-1.)*prior.a;
  if(prior.a>1.5&&(point.z< -8.47||point.z>2.89||point.x>9.08||point.x<-.13)){
   // Reduce the old contribution as the native-resolution samples
   // converge. Bound bright glints before blending across dark needles.
   // Spend the first exposure on continuity, then return to
   // the four independent samples. No carried pixels on the fourth.
   float hold=min(.87,linger*(.691+.104*(4.-count)));
   // Give each remaining exposure a quarter of the walking estimate.
   // This avoids spending most of its weight on the first two steps.
   hold=mix(hold,min(.75,linger*(.25/.241)),glass68);
   vec3 carried=min(prior.rgb,c*2.5+.12);
   // The same radiance step has a very different visible effect
   // on black bark and snow. Interpolate near a photographic midpoint.
   vec3 y=vec3(.22,.68,.1);
   // Keep a narrow sunlit rim from dropping straight to black bark
   // on the first dark sample. Bound in the same square-root light
   // space as the exposure blend and scale RGB together.
   if(stable>.999){
    float newY53=dot(c,y),prevY53=dot(prior.rgb,y);
    float jump53=(prevY53-newY53)/(.07+newY53+prevY53);
    float bright53=smoothstep(.60,.75,jump53);
    if(count<2.5&&bright53>0.){
     float ratio53=1.92-.18*(count-1.);
     float limit53=ratio53*ratio53*(newY53+.07)-.07;
     vec3 cap53=prior.rgb*min(1.,limit53/max(.001,prevY53));
     carried=mix(carried,max(carried,cap53),bright53);
    }
   }
   float fresh=sqrt(.07+dot(c,y)),fromWalk=sqrt(.07+dot(carried,y));
   c=mix(c,carried,hold*fresh/mix(fromWalk,fresh,hold));
  }else if(prior.a>0.){
   vec3 y=vec3(.22,.68,.1);
   float fresh=sqrt(.044+dot(c,y)),previous=sqrt(.044+dot(entering,y));
   c=mix(c,entering,linger*fresh/mix(previous,fresh,linger));
  }
 }
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
const present=`
varying vec2 at;
uniform sampler2D image;
uniform vec2 px;
uniform float crisp;
uniform vec2 jitterUV;
uniform vec2 lens,shift;
uniform vec3 worldEye;
uniform mat3 worldAxes;
${canopy68}
void main(){
 vec2 uv=at-jitterUV;
 vec4 source68=texture2D(image,uv);
 vec3 c=source68.rgb;
 if(crisp>0.){
  vec3 a=texture2D(image,uv+vec2(px.x,0.)).rgb;
  vec3 b=texture2D(image,uv-vec2(px.x,0.)).rgb;
  vec3 d=texture2D(image,uv+vec2(0.,px.y)).rgb;
  vec3 e=texture2D(image,uv-vec2(0.,px.y)).rgb;
  vec3 lo=min(c,min(min(a,b),min(d,e))),hi=max(c,max(max(a,b),max(d,e)));
  c=clamp(c+crisp*(c-.25*(a+b+d+e)),lo,hi);
 }
 c=branch68(image,uv,source68.rgb,c,pane68(uv,source68.a));
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
// A tab switch can leave the same view and a short delay. Never
// mistake that pause for a late image in an uninterrupted camera turn.
let interruption68=0;
if(typeof window!=='undefined'&&window.addEventListener){
 const interrupt=()=>{interruption68++;};
 for(const type of ['blur','focus','resize','pagehide','pageshow'])
  window.addEventListener(type,interrupt);
 for(const type of ['visibilitychange','webglcontextlost','webglcontextrestored'])
  document.addEventListener(type,interrupt,true);
}

// With the same eye, all depths on a ray have one previous screen
// coordinate. Check the two most recent displacements of that ray at
// the centre and all four corners, in full output pixels. These are
// the unjittered camera matrices, independent of the current phase.
function smallPan68(camera,last,older,w,h){
 const p=camera.projectionMatrix.elements;
 const a=new THREE.Matrix4().multiplyMatrices(last,camera.matrixWorld).elements;
 const b=new THREE.Matrix4().multiplyMatrices(older,camera.matrixWorld).elements;
 for(let i=0;i<5;i++){
  const u=i===4?0:i&1?1:-1,v=i===4?0:i&2?1:-1;
  const x=(u+p[8])/p[0],y=(v+p[9])/p[5];
  const z=a[3]*x+a[7]*y-a[11],t=b[3]*x+b[7]*y-b[11];
  if(!(z>.9&&t>.9))return false;
  const ax=(a[0]*x+a[4]*y-a[8])/z,ay=(a[1]*x+a[5]*y-a[9])/z;
  const bx=(b[0]*x+b[4]*y-b[8])/t,by=(b[1]*x+b[5]*y-b[9])/t;
  const dx=(ax-u)*.5*w,dy=(ay-v)*.5*h;
  const ex=(bx-ax)*.5*w,ey=(by-ay)*.5*h;
  const d=dx*dx+dy*dy,e=ex*ex+ey*ey;
  if(!(d>=.04&&e>=.04&&d<=144&&e<=144&&d<=9*e&&e<=9*d
    &&dx*ex+dy*ey>.7*Math.sqrt(d*e)))return false;
 }
 return true;
}
function trackPan68(renderer,stop){
 const last=new THREE.Matrix4(),older=new THREE.Matrix4(),lens=new THREE.Matrix4();
 const eye=new THREE.Vector3(),size=new THREE.Vector2();
 let subject,viewpoint,epoch,level,resolution,steps=0;
 return (scene,camera,view,dt,live,quality,scale)=>{
  const m=camera.matrixWorld.elements,p=camera.projectionMatrix.elements;
  let continuous=live&&camera.isPerspectiveCamera&&scene===subject&&camera===viewpoint
    &&quality===level&&scale===resolution&&epoch===interruption68&&!last.equals(view)
    &&eye.x===m[12]&&eye.y===m[13]&&eye.z===m[14];
  // Only the lens shift can vary. A zoom or clip-plane edit is a cut.
  if(continuous)for(let i=0;i<16;i++){
   if(i!==8&&i!==9&&Math.abs(p[i]-lens.elements[i])>1e-12){continuous=false;break;}
  }
  let keep=false;
  if(continuous&&steps>=2&&dt>200&&dt<=275&&(typeof document==='undefined'||!document.hidden)){
   renderer.getDrawingBufferSize(size);
   keep=size.x===stop.width&&size.y===stop.height&&smallPan68(camera,last,older,size.x,size.y);
  }
  steps=continuous&&dt>0&&dt<165?Math.min(2,steps+1):0;
  subject=scene;viewpoint=camera;epoch=interruption68;level=quality;resolution=scale;
  eye.setFromMatrixPosition(camera.matrixWorld);lens.copy(camera.projectionMatrix);
  older.copy(last);last.copy(view);
  return keep;
 };
}
export function createOptics(renderer){
 const direct={hdr:false,moving:false,count:0,scale:1,quality:0,
   render(scene,camera){renderer.render(scene,camera);}};
 if(!renderer.extensions.has('EXT_color_buffer_float'))return direct;
 const low=navigator.deviceMemory<=4;
 const lean=matchMedia('(pointer: coarse), (max-width: 760px)').matches||low;
 // Keep the same two full output-resolution history surfaces while
 // shading at the selected walk resolution. A previous subpixel
 // sample can now land between this frame's source texels. Keep the
 // projection and jitter with that full-size sample. Switching the
 // shading resolution alone leaves its address and depth unchanged.
 const motion=lean?null:[0,1].map(()=>new THREE.WebGLRenderTarget(1,1,{
   type:THREE.HalfFloatType,depthBuffer:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter}));
 // Build on first draw, after asynchronous resources have arrived.
 let sharp;
 // Two reduced budgets for sustained load. Never shift between them
 // during one walk, even when a window camera needs to refresh.
 let walkScale=lean?.86:.815;
 const stop={image:null,shift:new THREE.Vector2(),weight:0,
  live:false,next:0,jitter:new THREE.Vector2(),clip:new THREE.Matrix4()};
 const pan68=motion&&trackPan68(renderer,stop);
 let following=false,walkPace=20,recent=0;
 let pressure=0,headroom=0,wasWalking=false;
 let travelling,slow=false,first=0,previous,pace=18,settle=0;
 let held,ladder,samples=0,tier=2,weight=1,quality=0,scale=1,lastDusk=0;
 const view=new THREE.Matrix4(),last=new THREE.Matrix4();
 return {hdr:true,get moving(){return performance.now()<settle;},get count(){return samples;},
 get scale(){return scale;},get quality(){return quality;},
 render(scene,camera,active,selected,rungs,dusk=0){
  const now=performance.now(),dt=now-previous;
  const light=Math.abs(dusk-lastDusk);
  const reset=previous==null||dt>200||active||held!==selected||ladder!==rungs||light>.24;
  const live68=stop.live&&stop.weight===1&&!active&&selected==null&&held===selected&&ladder===rungs&&light===0;
  previous=now;lastDusk=dusk;held=selected;ladder=rungs;
  view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const samePose53=!reset&&last.equals(view);
  if(!samePose53){last.copy(view);settle=now+113;}
  const moving=now<settle;
  // On touch screens, use the existing 86% walk buffer earlier when
  // several consecutive camera frames miss their budget. Ignore loading,
  // teleports and the first sample after a pause or a resize. Never let
  // a slow book inspection or an idle animation reduce the walk quality.
  if(lean){
   const walking=!reset&&!samePose53&&selected==null;
   if(reset||dt>=165||selected!=null){
    pressure=headroom=0;
   }else if(dt>4&&scale===1){
    if(walking&&wasWalking){
     pressure=Math.max(0,pressure+(dt>=40?3:dt>=27?2:dt>=22?1:-1));
     if(pressure>=12)slow=true;
    }else if(!moving)pressure=0;
    // Stay at one resolution throughout a sustained walk. Test recovery
    // only on sharp frames, without allocating a string of new targets.
    if(!moving&&slow){
     headroom=dt<22?headroom+dt:Math.max(0,headroom-2*dt);
     if(headroom>650){slow=false;headroom=0;}
    }else headroom=0;
   }
   wasWalking=walking;
  }else if(dt>4&&dt<165&&scale===1&&selected==null){
   pace=pace*.91+dt*.09;
   // Track sustained walking cost separately from the full-resolution
   // samples taken while at rest. Exclude arrivals, dropped tabs, and
   // the first warm-up draw when the resolution can be changing.
   if(following&&moving&&!reset){
    walkPace+=.14*(Math.min(dt,walkPace+23.)-walkPace);
    recent++;
   }
   if(++first>26&&pace>31.4&&(pace>43||recent>=9&&walkPace>29.6))slow=true;
   else if(first>48&&pace<22.9)slow=false;
   if(pace>51)tier=1;
   else if(pace<22)tier=3;
   else if((tier===3&&pace>30)||(tier===1&&pace<38))tier=2;
  }
  following=moving&&scale===1&&selected==null&&!reset;
  if(!lean&&slow&&!travelling)walkScale=pace>43?.716:.815;
  if(reset||light>.008){stop.image=null;stop.weight=0;}
  const next=slow&&moving&&(!lean||selected==null&&!reset&&(scale!==1||!samePose53))?walkScale:1;
  const restart=reset||next!==scale;
  weight=reset?0:Math.max(0,1.-light*12);
  scale=next;
  quality=low?0:lean?1:moving?Math.max(1,tier-1):tier;
  // Keep the existing reset for settling and frame pacing. Recover only
  // the previous motion texture, with the usual per-pixel rejection.
  if(pan68&&pan68(scene,camera,view,dt,live68&&moving,quality,scale))weight=1;
  const draw=scale===1?(sharp??=pipeline(renderer,1,!lean,!low,motion,stop)):(travelling??=pipeline(renderer,walkScale,false,!low,motion,stop));
  samples=draw(scene,camera,!moving&&!lean,restart||samples===0,quality,weight,samePose53,dusk);
 }};
}
function pipeline(renderer,scale,refine,traceable,motion,stop){
 const depth=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);
 const color=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthTexture:depth,samples:0,generateMipmaps:traceable,minFilter:traceable?THREE.LinearMipmapLinearFilter:THREE.LinearFilter});
 const buffer=(settings={})=>new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false,...settings});
 const nearest={minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter};
 const paired=!motion&&traceable;
 const shade=buffer({format:THREE.RGFormat,count:paired?2:1,...nearest});
 if(paired)shade.textures[1].format=THREE.RGBAFormat;
 const bloom=buffer(),blur=buffer();
 const triangle=new THREE.BufferGeometry();
 triangle.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
 const screen=new THREE.Camera(),mesh=new THREE.Mesh(triangle,null);
 mesh.frustumCulled=false;
 const pair=()=>new THREE.Vector2();
 const px=pair(),small=pair(),plane=pair(),lens=pair(),across=pair(),up=pair(),shift=pair();
 const shared={px,plane,lens,shift,quality:pair(),depthMap:depth,lightMap:color.texture};
 function pass(fragmentShader,params,toneMapped=false){
  const uniforms=Object.fromEntries(Object.entries(params).map(([name,value])=>[name,{value}]));
  if(toneMapped)fragmentShader=display(fragmentShader,uniforms);
  const mat=new THREE.ShaderMaterial({uniforms,vertexShader:params.exposureShift?trackingVertex:vertex,fragmentShader,depthTest:false,depthWrite:false,toneMapped});
  const draw=target=>{mesh.material=mat;renderer.setRenderTarget(target);renderer.render(mesh,screen);};
  draw.uniforms=uniforms;
  return draw;
 }
 const hot=pass(glare,shared);
 const horizontal=pass(soften,{sourceMap:bloom.texture,stepUV:across}),vertical=pass(soften,{sourceMap:blur.texture,stepUV:up});
 const sheen=traceable&&!paired&&buffer(nearest);
 const surface={axes:new THREE.Matrix3(),eye:new THREE.Vector3(),quality:shared.quality};
 // The low-memory path still omits reflections and uses the same 11
 // contact taps as other phones. Keep desktop tiers and phases dynamic.
 const horizon=paired?pass(pairedFields,{...shared,...surface}):pass(motion?contact:handheld+contact,shared);
 const trace=sheen&&pass(reflection,{...shared,...surface});
 const expose={...shared,...surface,worldEye:surface.eye,worldAxes:surface.axes,small,shadeMap:shade.texture,bloomMap:bloom.texture,
   reflectionMap:paired?shade.textures[1]:sheen?sheen.texture:null};
 const finish=!motion&&pass((traceable?'#define TRACING\n':'')+develop,expose,true);
 const record=refine&&pass('#define TRACING\n#define STORED\n'+develop,expose);
 const previousClip=stop.clip,reproject=new THREE.Matrix4(),history=new THREE.Vector3();
 const follow=motion&&pass('#define TRACING\n#define MOVING\n'+develop,{...expose,previousMap:null,crystal61:new THREE.Vector3(),reproject,history,exposureShift:pair(),previousJitter:pair()});
 const show=motion&&pass(present,{image:null,px,jitterUV:pair(),crisp:scale<1?.105:0,
  lens,shift,worldEye:surface.eye,worldAxes:surface.axes},true);
 const plates=refine?offsets.map(()=>buffer({type:THREE.UnsignedByteType,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter})):[];
 const mix=refine&&pass(reconstruct,{a:null,b:null,c:null,d:null,count:4,walking:null,walkJitter:stop.shift,linger:0,
  px,lens,shift,worldEye:surface.eye,worldAxes:surface.axes,planeOffset:offsets.map(()=>pair())},true);
 let n=0,k=0,phase=0,front=0,valid=false;
 function resolve(){
  const u=mix.uniforms;
  u.a.value=plates[k].texture;
  u.b.value=n>1?plates[(k+3)%4].texture:u.a.value;
  u.c.value=n>2?plates[(k+2)%4].texture:u.b.value;
  u.d.value=n>3?plates[(k+1)%4].texture:u.a.value;
  u.walking.value=stop.image;
  u.linger.value=stop.image?stop.weight*(4-n)*.241:0;
  // Keep the first moment centred even when only three of the four
  // subpixel phases have arrived. Give an unused duplicate texture
  // the same mask coordinates as the plate it repeats.
  const partial=n===3?offsets[(k+1)%4]:null;
  for(let i=0;i<4;i++){
   const back=i<n?i:i===2?n-1:0;
   const o=offsets[(k-back+4)%4],offset=u.planeOffset.value[i];
   offset.set(o[0],o[1]).multiplyScalar(n===1?1:.60);
   if(partial){offset.x-=partial[0]*(.4/3);offset.y-=partial[1]*(.4/3);}
  }
  u.count.value=n;mix(null);
  k=(k+1)%4;
 }
 const size=pair();
 function resize(){
  renderer.getDrawingBufferSize(size);
  const w=Math.max(1,Math.round(size.x*scale)),h=Math.max(1,Math.round(size.y*scale));
  if(w===color.width&&h===color.height&&px.x!==0)return;
  if(stop.width!==size.x||stop.height!==size.y){stop.image=null;stop.live=false;}
  n=k=0;valid=false;
  for(const plate of plates)plate.setSize(w,h);
  color.setSize(w,h);shade.setSize(Math.ceil(w/2),Math.ceil(h/2));
  if(sheen)sheen.setSize(shade.width,shade.height);
  for(const target of [bloom,blur])target.setSize(Math.ceil(w/4),Math.ceil(h/4));
  px.set(1/w,1/h);small.set(1/shade.width,1/shade.height);
  across.set(1.38*scale/bloom.width,0);up.set(0,1.38*scale/bloom.height);
 }
 renderer.info.autoReset=false;
 return (scene,camera,still,restart,detail,weight,samePose53,dusk61=0)=>{
  resize();plane.set(camera.near,camera.far);
  const p=camera.projectionMatrix.elements;
  lens.set(1/p[0],1/p[5]);
  if(!still||restart)n=k=0;
  renderer.info.reset();renderer.setRenderTarget(color);
  const x=p[8],y=p[9],offset=offsets[still?k:phase];
  // Smaller excursions under motion keep thin book lettering legible.
  const jitter=still?2:motion?1.16:0;
  if(jitter){
   p[8]+=offset[0]*jitter*px.x;p[9]+=offset[1]*jitter*px.y;
   camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  shift.set(p[8],p[9]);surface.quality.set(still?k:motion?-1:0,detail);
  if(motion&&!still){
   // A still frame ends the sequence, even if the next walk happens
   // to use the same buffer. The output pair always ping-pongs.
   front=stop.next;valid=stop.live&&weight>0.;
   for(const f of motion)if(f.width!==size.x||f.height!==size.y){
    f.setSize(size.x,size.y);valid=false;
   }
   reproject.multiplyMatrices(previousClip,camera.matrixWorld);
   previousClip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
   history.x=valid?weight:0;
   history.z=samePose53?1:0;
   // The projected current eye has x=y=w=0 for a pure turn or a lens
   // shift. Test once per frame in double precision, before GLSL.
   const projected=reproject.elements;
   history.y=Math.max(Math.abs(projected[12]),Math.abs(projected[13]),Math.abs(projected[15]))<1e-7?1:0;
   // Match the linear albedo used by the snowfall material.
   follow.uniforms.crystal61.value.set(1.14-.911*dusk61,1.28-.933*dusk61,1.46-.922*dusk61);
   follow.uniforms.previousJitter.value.copy(stop.jitter);
   follow.uniforms.exposureShift.value.set(.5*(p[8]-x),.5*(p[9]-y));
  }else stop.live=valid=false;
  const previousLens53=winterLens53.value;
  winterLens53.value=motion&&!still?1:0;
  try{renderer.render(scene,camera);}
  finally{
   winterLens53.value=previousLens53;
   if(jitter){
   p[8]=x;p[9]=y;
   camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }}
  surface.axes.setFromMatrix4(camera.matrixWorld);
  surface.eye.setFromMatrixPosition(camera.matrixWorld);
  horizon(shade);hot(bloom);horizontal(blur);vertical(bloom);
  if(trace)trace(sheen);
  if(still){
   record(plates[k]);n=Math.min(n+1,4);resolve();
  }else if(motion){
   follow.uniforms.previousMap.value=valid?motion[1-front].texture:null;
   follow(motion[front]);show.uniforms.image.value=motion[front].texture;show(null);
   stop.image=motion[front].texture;stop.shift.copy(show.uniforms.jitterUV.value);
   stop.weight=valid?weight:0;stop.width=size.x;stop.height=size.y;
   stop.jitter.copy(follow.uniforms.exposureShift.value);
   stop.live=true;stop.next=1-front;phase=(phase+1)%4;
  }else finish(null);
  return n;
 };
}
