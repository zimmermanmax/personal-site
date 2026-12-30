// A shared room frame for the shelf and the inspection camera. Linear lighting
// stays below the colour and tone-mapping stages of the standard material.
import * as THREE from 'three';
import { deskShadow } from './desk-shadow.js';
import { BOOK_BOUNCE } from './book-bounce.js';

const orientation={value:new THREE.Matrix3()};
const reach={value:new THREE.Vector3(4,1.35,-3.2)};
const eye=new THREE.Vector3(),limits=new THREE.Box3(new THREE.Vector3(.43,.28,-8.24),new THREE.Vector3(8.76,6.05,-.43));
export function rememberView(camera){
  camera.getWorldPosition(eye);
  orientation.value.setFromMatrix4(camera.matrixWorld);
  reach.value.set(0,0,-.43).applyMatrix3(orientation.value).add(eye).clamp(limits.min,limits.max);
}

// The measured transport is sampled once per book. The last component
// distinguishes stacked books and records the shelf and its orientation.
export function stampLight(g,records,items){
  const merged=records[0]?.base!==undefined;
  const size=merged?g.attributes.position.count:records.length;
  const Attr=merged?THREE.BufferAttribute:THREE.InstancedBufferAttribute;
  const sky=new Attr(new Float32Array(4*size),4),warm=new Attr(new Float32Array(4*size),4);
  records.forEach((record,i)=>{
    const s=record.s||(items?items[record.index]:record);
    const [r,b,c,x,y,z,f]=BOOK_BOUNCE[s.bookId]||[0,0,0,0,0,0,0];
    const bottom=s.access==='desk'?0:(s.wall==='South'?-1:1)*(s.p[1]-s.height*.5);
    const start=merged?record.base:i,n=merged?record.count:1;
    for(let j=start;j<start+n;j++){
      sky.setXYZW(j,r,b,c,f);warm.setXYZW(j,x,y,z,bottom);
    }
  });
  g.setAttribute('bookSky',sky);g.setAttribute('bookLamp',warm);
}

const desk=deskShadow();
const optics=`
uniform float bindingHour;
// Trace a specular direction through the two glazed walls. Broaden both
// the aperture and its woodwork with the footprint of the GGX lobe.
float bookGlass(vec3 p,vec3 ray,float alpha){
  vec2 path=vec2(9.015-p.x,8.415+p.z)/max(vec2(.0001),vec2(ray.x,-ray.z));
  float t=min(path.x,path.y);
  if(t>13. || t<=0.)return 0.;
  bool east=path.x<path.y;
  vec3 hit=p+t*ray;
  float u=east?-hit.z:hit.x;
  float w=east?8.4:9.;
  float pitch=east?2.1:1.8;
  float blur=.019+t*(.015+.42*alpha);
  float edge=min(min(u-.065,w-u-.065),min(hit.y-.18,6.24-hit.y));
  float aperture=smoothstep(-blur,blur,edge);
  float mullion=abs(fract(u/pitch+.5)-.5)*pitch;
  float rail=abs(hit.y-3.2);
  float mullions=smoothstep(.069-blur,.069+blur,mullion);
  float crossbar=smoothstep(.101-blur,.101+blur,rail);
  float bars=mix(mullions*crossbar,.88,smoothstep(.031,.63,blur));
  return aperture*bars*(.70+.30*smoothstep(.25,3.9,hit.y));
}
// Finite luminous shades. The distance to the reflected line sets the
// highlight, independent of the diffuse cosine of the surface.
vec2 bookShade(vec3 d,vec3 n,vec3 ray,float alpha,float radius){
  float d2=dot(d,d);
  float inv=inversesqrt(.0002+d2);
  float projected=max(0.,dot(d,ray));
  float span=radius+.012+.64*alpha/inv;
  float miss=max(0.,d2-projected*projected);
  float profile=1./(1.+miss/(span*span));
  float lobe=profile*profile*radius*radius/(span*span);
  float cosine=max(0.,dot(d,n)*inv);
  return vec2(cosine/(.088+d2),lobe*smoothstep(-.12,.12,cosine));
}
`;

export function finishLighting(shader,hour,held,pressed){
  shader.uniforms.bindingHour=hour;
  const varying='varying vec3 vBookPoint; varying vec4 vBookLight;\n';
  if(held){
    shader.uniforms.bindingRoom=orientation;
    shader.uniforms.bindingReach=reach;
  }else{
    Object.assign(shader.uniforms,desk.uniforms);
    shader.vertexShader=varying+'attribute vec4 bookSky,bookLamp;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
      vBookPoint=shelfPoint;
      vec3 bookFlux=bookSky.rgb*(1.-.84*bindingHour)+bookLamp.rgb*(.825+.53*bindingHour)
         +bookSky.w*vec3(1.,.19,.028)*(1.+.38*bindingHour);
      vBookLight=vec4(bookFlux,bookLamp.w);
      #include <project_vertex>`);
  }
  shader.fragmentShader=(held?'uniform mat3 bindingRoom; uniform vec3 bindingReach;\n':varying+desk.glsl)+optics+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
  {
    ${held?`
      vec3 loc=bindingReach;
      vec3 viewRay=bindingRoom*normalize(vViewPosition);
      vec3 bookN=normalize(bindingRoom*normal);`:`
      vec3 loc=vBookPoint;
      vec3 viewRay=normalize(cameraPosition-loc);
      vec3 bookN=inverseTransformDirection(normal,viewMatrix);`}
    vec3 reflected=reflect(-viewRay,bookN);
    float visibility=${pressed?'max(.16,1.-occlusion-.8*joint)':'1.'};
    float alpha=material.roughness*material.roughness;
    float daylightGain=1.-.85*bindingHour;
    float lamps=.825+.53*bindingHour;
    vec3 tungsten=vec3(1.,.564,.278);
    float roomWindow=bookGlass(loc,reflected,alpha);
    vec4 transmission=vec4(1.);
    float lip=1.;
    vec3 gain=vec3(0.);
    float ember=0.;
    ${held?`
      // The reader has a dedicated soft key for legibility. The surrounding
      // sources still change with the visitor's position, view and time.
      outgoingLight*=mix(vec3(.98,.982,.995),vec3(1.,.953,.886),bindingHour);`:`
      if(abs(vBookLight.w)<.05){
        transmission=deskBookVisibility(loc);
        float skyMask=1.-(1.-transmission.y)*mix(.54,.16,bindingHour);
        outgoingLight*=.86*skyMask*transmission.x;
        gain=.74*vBookLight.rgb;
      }else{
        // A ray to a lamp or a pane must first clear the shelf above and
        // below. Matte surfaces see a softer rim than polished tooling.
        bool west=vBookLight.w>0.;
        float base=abs(vBookLight.w);
        float rise=loc.y-base;
        float shelfHeight=base>2.9&&base<3.1?.425:.355;
        float recess=clamp(.36-(west?loc.x:-loc.z),0.,.29);
        float outward=west?reflected.x:-reflected.z;
        float travel=recess/max(.002,outward);
        float clearance=rise+travel*reflected.y;
        float soft=.004+travel*(.04+.63*alpha);
        lip=smoothstep(-soft,soft,min(clearance,shelfHeight-clearance))*smoothstep(-.15,.13,outward);
        float reveal=1.-smoothstep(.022,.218,recess);
        float cap=smoothstep(.0,.13,shelfHeight-rise-.38*recess);
        float headLight=.86+.14*cap;
        float toe=1.-smoothstep(.0,.041,rise);
        outgoingLight*=(.86+.14*reveal)*headLight*(.925-.08*toe);
        gain=vBookLight.rgb*(.78+.43*toe+.125*max(0.,-bookN.y));
        gain+=vec3(.016,.0074,.0032)*toe*(1.-.32*bindingHour);
        // The nearest display lights sit above two south-end runs.
        if(west && loc.z> -2.72 && loc.y<2.35){
          vec3 spot=loc-vec3(.31,1.7515,-.655),golf=loc-vec3(.31,2.141,-1.958);
          float pool=.046/(1.+6.*dot(spot,spot))+.036/(1.+8.*dot(golf,golf));
          gain+=tungsten*pool*lamps;
        }
        visibility*=.57+.43*min(reveal,headLight);
      }`}
    vec2 deskLamp=bookShade(vec3(4.73,1.282,-4.12)-loc,bookN,reflected,alpha,.164)*transmission.z;
    vec2 armchair=bookShade(vec3(3.151,1.110,-3.022)-loc,bookN,reflected,alpha,.137)*transmission.w;
    vec2 chandelier=bookShade(vec3(4.,4.,-4.)-loc,bookN,reflected,alpha,.41);
    float underShade=1.-.74*smoothstep(1.12,1.57,loc.y);
    float bulb=(.105*deskLamp.x+.142*armchair.x)*underShade;
    gain+=tungsten*lamps*bulb*${held?'.39':'1.'};
    if(loc.x<3.2 && loc.y<2.4){
      vec2 fire=bookShade(vec3(.495,.427,-4.275)-loc,bookN,reflected,alpha,.255);
      gain+=vec3(1.,.23,.043)*fire.x*.039*lamps;
      ember=fire.y;
    }
    float grazing=1.-clamp(dot(bookN,viewRay),0.,1.);
    float polish=clamp((1.-material.roughness)*1.32,0.,.96);
    vec3 fresnel=mix(material.specularColor,vec3(.205),grazing*grazing*grazing*grazing);
    float bulbs=2.64*deskLamp.y+2.28*armchair.y+1.49*chandelier.y;
    vec3 spec=vec3(.65,.816,1.)*roomWindow*daylightGain*transmission.y*.68;
    spec+=(tungsten*bulbs+vec3(1.,.22,.038)*ember)*lamps;
    outgoingLight+=material.diffuseColor*gain*transmission.x;
    outgoingLight+=spec*fresnel*polish*visibility*transmission.x*lip;
  }
  #include <opaque_fragment>`);
}
