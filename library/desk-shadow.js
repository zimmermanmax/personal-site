// One set of live footprints shared by the desk material and the books.
// The long axis follows the true head-to-tail direction of each case. The
// other axis includes the rolled spine. All dimensions are in room metres.
import * as THREE from 'three';

const count=7;
const vectors=()=>({value:Array.from({length:count},()=>new THREE.Vector4(0,0,0,0))});
const uniforms={deskPlan:vectors(),deskFrame:vectors()};

export function trackDesk(items,pages){
  const indices=[];
  const axis=new THREE.Vector3(),short=new THREE.Vector3();
  uniforms.deskPlan.value.forEach(p=>p.set(0,0,0,0));
  uniforms.deskFrame.value.forEach(p=>p.set(0,0,0,0));
  items.forEach((s,i)=>{
    if(s.access!=='desk'||indices.length>=count)return;
    const n=indices.length;
    axis.set(0,1,0).applyQuaternion(s.pose);
    short.set(0,0,1).applyQuaternion(s.pose);
    const ridge=(s.print.rise+(s.print.finish>=2?.00107:.00056))*.5;
    uniforms.deskPlan.value[n].set(s.p[0]-short.x*ridge,s.p[2]-short.z*ridge,s.height*.5,s.depth*.5+ridge);
    uniforms.deskFrame.value[n].set(axis.x,axis.z,0,0);
    indices.push(i);
  });
  // Read the same matrices used by the paper geometry. This covers removal,
  // settling of the remaining stack and restoration without separate physics.
  function sync(){
    const matrix=pages.instanceMatrix.array;
    for(const [slot,i] of indices.entries()){
      const y=matrix[16*i+13],radius=items[i].width*.5;
      const frame=uniforms.deskFrame.value[slot];
      frame.z=y-radius;frame.w=y+radius;
    }
  }
  sync();return sync;
}

const glsl=`
uniform vec4 deskPlan[7],deskFrame[7];

// Separating axes of a ray segment and an oriented rectangular section.
// The area source grows softer with the distance of the obstructing edge.
float deskBeam(vec2 q,vec2 extent,vec2 slope,float gap,float thickness,float source){
  vec2 halfRay=.5*thickness*slope;
  vec2 mid=q+gap*slope+halfRay;
  vec2 margin=abs(mid)-extent-abs(halfRay);
  vec2 across=vec2(-halfRay.y,halfRay.x);
  float invLength=inversesqrt(max(dot(across,across),1.e-9));
  float crossGap=(abs(dot(across,mid))-dot(abs(across),extent))*invLength;
  // Straight up on a glossy cover there is no third separating axis.
  if(dot(across,across)<1.e-9)crossGap=-1.;
  float sep=max(max(margin.x,margin.y),crossGap);
  float blur=.0022+source*(gap+.58*thickness);
  return 1.-smoothstep(-blur,blur,sep);
}

// One visibility factor for ambient contact and one for each broad source.
// Returned order: ambient, glazing, writing light, brass reading light.
vec4 deskBookVisibility(vec3 p,vec3 ray,float roughCone,out float reflectedView){
  reflectedView=1.;
  vec2 slope=ray.xz/max(.08,ray.y);
  vec4 shadow=vec4(0.);
  vec2 study=(vec2(4.73,-4.12)-p.xz)/max(.24,1.282-p.y);
  vec2 reading=(vec2(3.151,-3.022)-p.xz)/max(.18,1.110-p.y);
  study*=min(1.,3.1*inversesqrt(max(.0001,dot(study,study))));
  reading*=min(1.,3.1*inversesqrt(max(.0001,dot(reading,reading))));
  for(int i=0;i<7;i++){
    vec4 frame=deskFrame[i],plan=deskPlan[i];
    float top=frame.w-p.y;
    vec2 delta=p.xz-plan.xy;
    // Skip removed books, the receiver itself, and distant piles.
    if(top<.001||frame.z<p.y-.00027||dot(delta,delta)>.81)continue;
    float gap=max(0.,frame.z-p.y);
    float thickness=top-gap;
    mat2 basis=mat2(frame.x,-frame.y,frame.y,frame.x);
    vec2 q=basis*delta,extent=plan.zw;
    vec2 d=abs(q)-extent+.0011;
    float edge=length(max(d,vec2(0.)))+min(0.,max(d.x,d.y))-.0011;
    float closeEdge=(1.-smoothstep(-.0018,.014+.46*gap,edge))/(1.+58.*gap);
    float softEdge=(1.-smoothstep(-.002,.063+.61*gap,edge))/(1.+17.*gap);
    float seat=.535*closeEdge+.242*softEdge;
    vec3 beams=vec3(
      deskBeam(q,extent,basis*vec2(.48,-1.03),gap,thickness,.81),
      deskBeam(q,extent,basis*study,gap,thickness,.385),
      deskBeam(q,extent,basis*reading,gap,thickness,.48));
    // A reflected line can disappear under an overhanging case. Its
    // penumbra widens with the lobe of the finish, even for a moving eye.
    if(ray.y>.015){
      float spread=.065+.76*roughCone/max(.25,ray.y);
      float blocked=deskBeam(q,extent,basis*slope,gap,thickness,spread);
      reflectedView=min(reflectedView,1.-.91*smoothstep(.015,.12,ray.y)*blocked);
    }
    // Coincident shadows of stacked volumes share the same emitter.
    shadow=max(shadow,vec4(seat,beams));
  }
  return 1.-shadow;
}

vec4 deskBookVisibility(vec3 p){
  float unused;
  return deskBookVisibility(p,vec3(0.,-1.,0.),0.,unused);
}

vec3 deskShadow(vec3 p,float timeOfDay){
  if(p.x<2.77||p.x>5.23||p.z< -4.59||p.z> -3.40||abs(p.y-.77)>.005)return vec3(1.);
  vec4 v=deskBookVisibility(p);
  vec2 d=p.xz-vec2(4.73,-4.12),r=p.xz-vec2(3.151,-3.022);
  float sky=(1.-v.y)*mix(.32,.11,timeOfDay);
  float lamp=(1.-v.z)*.34/(1.+2.2*dot(d,d))+(1.-v.w)*.39/(1.+2.6*dot(r,r));
  vec3 light=1.-sky*vec3(.89,.98,1.11)-lamp*mix(1.,1.42,timeOfDay)*vec3(1.13,.95,.73);
  return max(vec3(.105,.085,.071),light*mix(vec3(1.),vec3(1.02,.999,.962),1.-v.x)*v.x);
}
`;
export function deskShadow(){return {glsl,uniforms};}
