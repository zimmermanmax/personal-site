// A shared room frame for the shelf and the inspection camera. Linear lighting
// stays below the colour and tone-mapping stages of the standard material.
import * as THREE from 'three';
import { deskShadow } from './desk-shadow.js';
import { BOOK_BOUNCE, BOOK_INCIDENCE, BOOK_FILL } from './book-bounce.js';
import { reflectedLight } from './probe.js';

const rows=new Map(Object.keys(BOOK_BOUNCE).map((id,i)=>[id,i]));
// The first seven texels hold the original four direct emitters. The
// other two sets of seven store a diffuse exposure field in stops.
// Interleave in the same linear texture so far and near meshes cannot
// disagree, and so no extra texture unit or network request is needed.
const rays=Uint8Array.from(atob(BOOK_INCIDENCE),c=>c.charCodeAt(0));
const fill=atob(BOOK_FILL);
// One stock coefficient per binding. Both exposures use the same
// material. Store it in the otherwise empty alpha of the diffuse slots.
const nap55=atob('0dHRU1PR0VPR0dHR0dHR0dHR0dHR0dHRhtHR0dHR0dHR0YbR0dHR0dHR0dHR0dFT0dHR0dE6U9HRhjrR0dFT0dHR0dFTOtHR0dE6OtHROtHR0dHR0YbRU9HRU9HRU9HR0dHR0dHR0TrR0dHR0YbRhtGG0dHROtHR0dHR0VM60dHR0dHR0VPR0dHRhtHR0dHR0dHR0dHR0dHR0dHR0dE6U9HR0YbR0dHR0TrR0TrR0dHR0TrR0dHROtFT0VPR0dHR0TrR0dFT0dHR0YbR0dHR0dHR0dHRhtHR0VPR0dE60TrRU4bR0dHR0dHR0dHRhtE60dHR0dHR0dHR0dHR0dHR0dE60dHR0dHROtE60dHR0dHR0dHR0dE6OtHR0dE60dE6OobR0dHROjrRU9GGhtHR0dHR0dHR0dGG0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dFT0dHR0dE60TrR0dHR0dHROtHR0TpTOtHR0dFT0dHR0TrRU9HR0dHR0dHR0dHR0dHR0dHR0dHR0dE60dE60dHR0dHR0dHR0dHROlPR0dHR0dHRUzrR0dHR0dHR0To60dHR0dHR0dHR0dFT0dHR0dHR0dHR0dHROtHROjrR0TrR0dHR0dHR0VNT0dHR0dHR0VPR0dHR0dHR0dHR0dHR0dHR0dHR0dFT0dHR0dHROtHR0VM60dHR0dHR0dHR0dHR0dHR0dFT0dHR0dHR0dGGhtHRU9HROtHR0dHR0dHR0dHR0dFT0dHROtHRU4ZT0dHR0dE60dHR0dHR0dHRU9HR0dHR0dHR0dHROtHR0dHR0dHROobR0dHR0TrR0dHR0dHR0dHR0VPR0VPROtHR0dHRU9FT0dHR0dHR0dHR0dHR0dHRU1PR0dHR0YY60dHR0dHR0dHR0dHR0dE60dHR0VPR0dHR0dHR0dHR0dHR0dGG0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dFT0dE6htHRU9HR0dHR0dHR0dHR0dHR0VPR0TrROtHR0YbR0dHRU9HR0dHR0dHR0dHR0dHR0dHR0dE60dHR0dHR0TrR0dFT0dHR0dFT0dGG0VPRU9E60dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dE60dHR0dHR0dHR0dHRU1M60dHR0dHRU9HR0VPR0dHRU9HR0dHR0dHR0dHR0dHRUzrR0dHR0dHR0dHR0dHRU9HR0YbR0TrR0dHR0dHR0VNT0dHR0dHR0dHR0dHR0TrR0dE60VNT0dHR0VM6OtHR0VPR0YbR0dHR0VPROg==');
const bytes=new Uint8Array(rows.size*21*4);
for(let i=0,n=0;i<rows.size;i++){
  let start=i*84;
  bytes.set(rays.subarray(i*28,i*28+28),start);
  for(let j=start+28;j<start+84;j+=4){
    bytes[j]=fill.charCodeAt(n++);bytes[j+1]=fill.charCodeAt(n++);bytes[j+2]=fill.charCodeAt(n++);bytes[j+3]=nap55.charCodeAt(i);
  }
}
const field=new THREE.DataTexture(bytes,21,rows.size);
field.minFilter=field.magFilter=THREE.LinearFilter;
field.needsUpdate=true;
const roomRadiance={value:null},ready={value:false};
let flame={value:1},rail65={value:7.60};
// Reuse the room's filtered panorama array and its hearth oscillator. The
// book renderer never starts a second image load, even during inspection.
export function connectBookLight(map,pulse,rail){
  if(rail)rail65=rail;
  roomRadiance.value=map;ready.value=!!map;
  if(pulse)flame=pulse;
}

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
    // All sixteen vertex inputs are already allocated on the room spine.
    // Put the field row in the integer bits, with the low-amplitude hearth
    // transport in the fractional bits. Decode before interpolation.
    const rayAddress=(rows.get(s.bookId)??0)+64*f;
    const start=merged?record.base:i,n=merged?record.count:1;
    for(let j=start;j<start+n;j++){
      sky.setXYZW(j,r,b,c,rayAddress);warm.setXYZW(j,x,y,z,bottom);
    }
  });
  g.setAttribute('bookSky',sky);g.setAttribute('bookLamp',warm);
}

const desk=deskShadow();
const optics=`
uniform float bindingHour,bookPulse;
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
  float cosine=dot(d,n)*inv;
  return vec2(max(0.,cosine)/(.088+d2),lobe*smoothstep(-.12,.12,cosine));
}
`;

// The broad emitter is blocked at the shelf lips. Its reflection can also
// disappear behind a taller neighbour if the neighbouring case projects
// beyond this one. Angles here are evaluated from the actual folding.
const sideMask=`
  if(abs(bindingSide)<.5){
    float lateral=west?axis.z:axis.x;
    float front=max(.02,outward);
    vec2 sideRay=vec2(lateral,-lateral);
    vec2 separation=vec2(unrolled.x,1.-unrolled.x)*vBindingSize.z;
    vec2 overlap=max(vBindingContact.yw,vec2(0.));
    vec2 overhang=(vBindingContact.xz-unrolled.y)*abs(vBindingSize.w);
    vec2 span=.00082+(.12+.65*alpha)*(separation+overlap);
    vec2 sideEntry=smoothstep(-span,span,overlap*sideRay-separation*front);
    vec2 below=smoothstep(-span,span,overhang*max(sideRay,.002)-axis.y*separation);
    vec2 blocked=sideEntry*below*smoothstep(.0003,.003,overlap)*smoothstep(.0,.13,sideRay);
    lip*=1.-.86*max(blocked.x,blocked.y);
  }
`;

// A finite reflection of each of the three brass shelf lights. Reflection
// broadening is set by the binding roughness and distance to the light.
const shelfLightCode=`
vec2 stripBinding(vec3 d,vec3 n,vec3 axis,float alpha){
  d.z-=clamp(d.z,-.088,.088);
  float r2=dot(d,d);
  float beam=smoothstep(-.014,.064,d.y)/(1.+29.*r2);
  float cosine=dot(d,n)*inversesqrt(.0001+r2);
  float edge=max(0.,dot(d,axis));
  float miss=max(0.,r2-edge*edge);
  float radius=.021+edge*alpha*.76;
  float lobe=1./(1.+miss/(radius*radius));
  return beam*vec2(.19+.81*max(0.,cosine),lobe*lobe*smoothstep(-.06,.12,cosine));
}

// The brass reflectors are 40 mm deep. Integrate a horizontal strip
// over its apparent angle. Separate the receiver normal and the cosine
// at the emitter so shadows do not climb onto the shelf above it.
float stripIrradiance(vec3 L, vec3 N, vec2 aim, float span){
  float r2=.0026+dot(L.yz,L.yz);
  float e=L.x-span, f=L.x+span;
  float arc=f*inversesqrt(f*f+r2)-e*inversesqrt(e*e+r2);
  L.x-=clamp(L.x,-span,span);
  float inv=inversesqrt(.001+dot(L,L));
  float receive=.13+.87*max(0.,dot(L,N)*inv);
  float beam=max(0.,dot(L.yz,aim)*inv);
  return receive*beam*arc/(.028+r2);
}
uniform sampler2D bindingDirect;
uniform float bindingRail65;
vec4 bindingFill(float ordinate,float hour){
  vec2 dayCoord=vec2((ordinate+7.5)/21.,vBookPoint.w);
  vec2 darkCoord=vec2((ordinate+14.5)/21.,vBookPoint.w);
  vec4 fill;
  if(hour<.0001)fill=texture2D(bindingDirect,dayCoord);
  else if(hour>.9999)fill=texture2D(bindingDirect,darkCoord);
  else fill=mix(texture2D(bindingDirect,dayCoord),texture2D(bindingDirect,darkCoord),hour);
  return vec4(exp2((fill.rgb-128./255.)*(255./82.)),fill.a);
}
`;

export function finishLighting(shader,hour,held,pressed,frame){
  shader.uniforms.bindingHour=hour;
  shader.uniforms.bookPulse=flame;
  const varying='varying vec4 vBookPoint; varying vec4 vBookLight;\n';
  if(held){
    shader.uniforms.bindingRoom=orientation;
    shader.uniforms.bindingReach=reach;
    // The dialog moves and resizes the whole book to keep it clear of the
    // controls. Undo only that translation and scale. Keep each board,
    // endband and page in its rotated position, in real metres.
    shader.uniforms.bindingFrame={value:frame||new THREE.Matrix4()};
    shader.vertexShader='uniform mat4 bindingFrame; varying vec3 vHandOffset;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vec3 bookCentre=(viewMatrix*bindingFrame[3]).xyz;
      vHandOffset=(mvPosition.xyz-bookCentre)/max(.00001,length(bindingFrame[0].xyz));`);
  }else{
    shader.uniforms.bindingRail65=rail65;
    shader.uniforms.bindingDirect={value:field};
    Object.assign(shader.uniforms,desk.uniforms);
    shader.vertexShader=varying+'attribute vec4 bookSky,bookLamp; uniform float bookPulse;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
      vBookPoint=vec4(shelfPoint,(floor(bookSky.w)+.5)/${rows.size}.);
      vec3 bookFlux=bookSky.rgb*mix(vec3(1.),vec3(.0975,.114,.158),bindingHour)
         +bookLamp.rgb*(.825+.53*bindingHour)
         +fract(bookSky.w)*(1./64.)*vec3(1.,.19,.028)*(1.+.38*bindingHour)*max(.25,1.+2.65*(bookPulse-1.));
      vBookLight=vec4(bookFlux,bookLamp.w);
      #include <project_vertex>`);
  }
  const probe=pressed?'uniform highp sampler2DArray reflectionMap; uniform bool bookProbes;\n'+
    reflectedLight.replace(/\bvP\b/g,held?'(bindingReach+bindingRoom*vHandOffset)':'vBookPoint.xyz').replace(/\bdusk\b/g,'bindingHour'):'';
  if(pressed){
    shader.uniforms.reflectionMap=roomRadiance;
    shader.uniforms.bookProbes=ready;
  }
  shader.fragmentShader=(held?'uniform mat3 bindingRoom; uniform vec3 bindingReach; varying vec3 vHandOffset;\n':varying+desk.glsl+shelfLightCode)+optics+probe+'\n'+shader.fragmentShader;

  const printed66=!held&&pressed&&shader.fragmentShader.includes('vec2 distEdge=');
  if(printed66){
    // Separate dye absorption from the specular and metallic print masks.
    // Use the plate's own physical axes in either level of detail.
    const lightStock66=`
      vec2 size66=abs(vBindingSize.zw);
      vec2 ax66=dFdx(vCaseUV),ay66=dFdy(vCaseUV);
      vec2 px66=max(abs(ax66)+abs(ay66),vec2(.00001));
      vec2 margin66=min(vCaseUV,1.-vCaseUV)/px66;
      float guard66=smoothstep(.50,1.74,min(margin66.x,margin66.y))*step(0.,vBindingSize.w);
      vec2 h66=ax66*size66, v66=ay66*size66;
      float pitch66=max(length(h66),length(v66));
      float distant66=guard66*smoothstep(.00046,.00218,pitch66);
      float narrow66=1.-smoothstep(.041,.072,size66.x);
      float area66=abs(h66.x*v66.y-h66.y*v66.x);
      float tilt66=smoothstep(1.025,1.30,(dot(h66,h66)+dot(v66,v66))/max(2.*area66,1.e-9));
      vec3 lum66=vec3(.2126,.7152,.0722);
      // For pale printing on a dark ground the opaque ink sits on top
      // of the cloth. Dark ink sinks into lighter stock. Preserve that
      // original imprint, transitioning smoothly through middle grey.
      float dye66=dot(lum66,vBindingDye);
      float ground66=1.-smoothstep(.158,.292,dye66);
      float reverse66=ground66*distant66;
      float spread66=.074+.104*narrow66+.158*tilt66;
      float step66=1.+spread66*reverse66;
      vec4 sampledDiffuseColor=textureGrad(map,vMapUv,step66*dFdx(vMapUv),step66*dFdy(vMapUv));
      float ink66=dot(lum66,sampledDiffuseColor.rgb);
      float delta66=(ink66-dye66)/(.030+ink66+dye66);
      float press66=mix(.193,.124,smoothstep(-.23,.28,delta66));
      float shoulder66=.016*(1.-smoothstep(.03,.19,dye66))*(1.-smoothstep(.0,.5,delta66));
      fibre66+=reverse66*(shoulder66-press66*delta66);
    `;
    const map66=THREE.ShaderChunk.map_fragment.replace(
      'vec4 sampledDiffuseColor = texture2D( map, vMapUv );',lightStock66);
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','float fibre66=1.;\n'+map66);
  }
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
  {
    ${held?`
      vec3 loc=bindingReach+bindingRoom*vHandOffset;
      vec3 viewRay=bindingRoom*normalize(vec3(0.,0.,.43)-vHandOffset);
      vec3 bookN=normalize(bindingRoom*normal);`:`
      vec3 loc=vBookPoint.xyz;
      vec3 viewRay=normalize(cameraPosition-loc);
      vec3 bookN=inverseTransformDirection(normal,viewMatrix);`}
    vec3 axis=reflect(-viewRay,bookN);
    float visibility=${pressed?'max(.16,1.-occlusion-.8*joint)':'1.'};
    float alpha=material.roughness*material.roughness;
    float daylightGain=1.-.85*bindingHour;
    float lamps=.825+.53*bindingHour;
    float flicker=max(.25,1.+2.65*(bookPulse-1.));
    vec3 tungsten=vec3(1.,.564,.278);
    float roomWindow=bookGlass(loc,axis,alpha);
    vec4 transmission=vec4(1.);
    float lip=1.;
    vec3 gain=vec3(0.);
    vec3 envelope=vec3(1.),exposure=vec3(1.);
    float wash=0.,ember=0.,gallerySpec=0.;
    vec3 galleryDiffuse=vec3(0.);
    bool stacked=false;
    ${held?`
      // A soft inspection key keeps both the front and reverse legible.
      outgoingLight*=mix(vec3(.98,.982,.995),vec3(1.,.953,.886),bindingHour);`:`
      vec3 stripReturn66=vec3(0.);
      vec3 uncovered65=vec3(1.);
      stacked=abs(vBookLight.w)<.05;
      if(stacked){
        transmission=deskBookVisibility(loc,axis,alpha,lip);
        // Warm reflected light from the writing surface under its lamp.
        vec2 pool=loc.xz-vec2(4.47,-4.28);
        envelope+=vec3(.216,.277,.264)*(1.-smoothstep(.015,.685,dot(pool,pool)));
        float skyMask=1.-(1.-transmission.y)*mix(.54,.16,bindingHour);
        outgoingLight*=.86*skyMask*transmission.x;
        gain=.74*vBookLight.rgb;
        exposure=bindingFill(0.,bindingHour).rgb;
      }else{
        bool west=vBookLight.w>0.;
        float base=abs(vBookLight.w);
        float rise=loc.y-base;
        float shelfHeight=base>2.9&&base<3.1?.425:.355;
        float recess=clamp(.36-(west?loc.x:-loc.z),0.,.29);
        float outward=west?axis.x:-axis.z;
        float travel=recess/max(.002,outward);
        float clearance=rise+travel*axis.y;
        float soft=.004+travel*(.04+.63*alpha);
        lip=smoothstep(-soft,soft,min(clearance,shelfHeight-clearance))*smoothstep(-.15,.13,outward);
        ${pressed?sideMask:''}
        float reveal=1.-smoothstep(.022,.218,recess);
        float cap=smoothstep(.0,.13,shelfHeight-rise-.38*recess);
        float headLight=.86+.14*cap;
        float toe=1.-smoothstep(.0,.041,rise);
        float facing=max(0.,west?bookN.x:-bookN.z);
        // Seven traced points along the spine interpolate in physical metres.
        // R and G record separate visible sky integrals, B includes traced
        // warm sources, and A tracks the real fire oscillator independently.
        float ordinate=clamp((rise-.007)/.052,0.,6.);
        vec4 direct=texture2D(bindingDirect,vec2((ordinate+.5)/21.,vBookPoint.w))*vec4(1.10,.32,.36,.07);
        // Both diffuse returns and practical lights cross the shelf lip.
        // Foil glints and parallax-correct room reflections remain independent.
        vec4 measured55=bindingFill(ordinate,bindingHour);
        exposure=mix(vec3(1.),measured55.rgb,.58+.42*facing);
        // The shared shelf survey already saw the ladder in both parking positions.
        // Remove that fixed diffuse occlusion before projecting the moving one.
        // Positions are in metres. The rail leans from the wheels towards the case.
        if(west&&(-loc.z>4.84||abs(loc.z+bindingRail65)<1.25)){
          float setback65=clamp(1.5765-.1644*loc.y-loc.x,.18,1.26);
          float high65=1.-smoothstep(.274,.782,setback65);
          vec3 rail65=vec3(7.60,6.10,bindingRail65);
          // Near the north glass the finite aperture shifts the penumbra.
          vec3 end65=1.-smoothstep(.65,1.98,8.415-rail65);
          vec3 off65=abs(-loc.z-rail65+.061+.316*setback65-.144*end65);
          vec3 radius65=.463+.046*setback65+.124*end65;
          float pen65=.067+.142*setback65;
          vec3 shade65=1.-smoothstep(radius65-pen65,radius65+pen65,off65);
          vec2 prior65=vec2(.90-.30*high65-.16*bindingHour,.39-.08*high65+.055*bindingHour);
          if(loc.z< -5.12){
            // A stringer blocked part of the original survey. Estimate its footprint
            // from the fixed sight lines and the 64 mm width, with a soft reserve.
            float loft65=smoothstep(2.87,3.43,loc.y);
            float span65=mix(2.73,2.47,loft65)-loc.x;
            float step65=mix(1.927,4.545,loft65)-loc.y;
            float t65=setback65/(span65+.1644*step65);
            float cross65=mix(-loc.z,mix(6.88,6.82,loft65),t65);
            vec2 seam65=abs(cross65-vec2(7.255,6.445));
            vec2 blind65=1.-smoothstep(.012,.063,seam65);
            prior65*=1.-vec2(.69,.81)*blind65;
          }
          float delta65=(dot(prior65,shade65.xy)-shade65.z)*(.37+.22*high65+.027*bindingHour);
          // Cool window light accounts for more of the loss than room bounce.
          vec3 sky65=mix(vec3(.92,1.,1.045),vec3(.805,1.025,1.095),bindingHour);
          vec3 shift65=exp2(1.0*delta65*sky65);
          exposure*=shift65;
          // The brass strips and the flame sit on the shelf side of both uprights.
          // Cancel this transfer only for their direct light. Bounce stays shared.
          uncovered65=1./shift65;
        }
        // On paper and cloth a portion of the window light spreads
        // along the fibres. Divert it from the broad face to the fold.
        float eye53=clamp(dot(bookN,viewRay),0.,1.);
        float angle53=1.-smoothstep(.27,.817,eye53);
        float nap53=smoothstep(.24,.9,material.roughness);
        float shoulder53=angle53*(.41+.59*reveal)*(.52+.48*nap53);
        float haze53=(measured55.a*.255)*shoulder53*(1.-bindingHour);
        float face53=mix(.037,.019,bindingHour)*smoothstep(.65,.965,eye53);
        float body53=clamp(.9*visibility,0.,1.)*facing;
        exposure*=1.+1.0*body53*(vec3(.862,.985,1.08)*haze53-vec3(face53));

        float sidelight=west?-bookN.z:bookN.x;
        float sunlight=direct.x+direct.y+.262*sidelight*(west?direct.x:direct.y);
        float openEnd=smoothstep(.30,.98,sunlight);
        vec3 skylight=mix(vec3(.68,.84,1.015),vec3(.045,.096,.191),bindingHour);
        float diffuseSky=sunlight*(1.-.215*openEnd);
        float shadow=(.52+.48*reveal)*headLight*(.955-.105*toe);
        float shoulder=.63+.37*facing;
        // Preserve a small directional component on rolled corners and paper.
        // The existing low-order hemisphere alone cannot see shelf overhangs.
        float baseStrength=mix(.20,.146,bindingHour);
        outgoingLight*=shadow*baseStrength*vec3(.91,1.,1.17);
        vec3 daylight=skylight*diffuseSky;
        vec3 practical=vec3(1.,.69,.415)*direct.b*mix(.64,.51,bindingHour);
        vec3 fireLight=vec3(1.,.238,.039)*direct.a*flicker*(.76+.56*bindingHour)*uncovered65;
        gain=(daylight+practical+fireLight)*shoulder;
        gain+=vBookLight.rgb*(1.+.28*toe+.125*max(0.,-bookN.y));
        // Soft bounce of the illuminated adjacent panel, including underneath
        // the overhang where a vertical case cannot face its own strip.
        if(west && loc.z> -2.72 && loc.y<2.35){
          vec2 strips=vec2(0.);
          if(base>1.3&&base<1.5)strips=stripBinding(vec3(.317,1.7515,-.655)-loc,bookN,axis,alpha);
          if(base>1.7&&base<1.9){
            strips=stripBinding(vec3(.337,2.1415,-1.445)-loc,bookN,axis,alpha)
                 +stripBinding(vec3(.317,2.1415,-1.958)-loc,bookN,axis,alpha);
          }
          gain+=vec3(1.,.74,.48)*strips.x*.234*lamps*uncovered65;
          wash=strips.y;
        }
        // The wide reading lamp opposite projects onto the lower courses.
        float sconce=1.-smoothstep(.11,1.52,abs(loc.z+2.905));
        gain+=vec3(.096,.076,.056)*sconce*(1.-smoothstep(1.85,3.20,loc.y))*mix(1.,.205,bindingHour);
        gain*=shadow${printed66?'*fibre66':''};
        if(west){
          // Broad indirect return from the pale chimney and the floor.
          // The gallery screens the first bay. The opposite pilaster and
          // the cornice damp the return near the glazed wall and ceiling.
          float chimney=smoothstep(1.51,2.23,-loc.z)*(1.-smoothstep(6.34,6.99,-loc.z));
          float gallery=(1.-smoothstep(1.34,1.85,-loc.z))*(1.-smoothstep(2.65,3.42,loc.y));
          float floorFill=1.-smoothstep(.83,.995,loc.y);
          float jamb=smoothstep(6.83,8.02,-loc.z);
          float cornice=smoothstep(4.22,5.49,loc.y);
          vec3 returnLight=vec3(.31,.254,.218)+vec3(0.,.033,.074)*step(4.,-loc.z);
          vec3 day=1.+returnLight*chimney*(1.-.83*cornice)+.32*floorFill;
          day*=(1.-.286*gallery)*(1.-jamb*(.19+.26*cornice));
          vec3 evening=mix(vec3(.886,1.06,1.097),vec3(.729,.983,1.12),smoothstep(4.,6.,-loc.z));
          evening*=.845+.275*smoothstep(1.51,2.02,loc.y)-.31*jamb;
          envelope=mix(day,evening,bindingHour);${printed66?`
          // In the short run above the helmet the broad diffuse field
          // includes the return from exposed jacket sides. Restrict
          // the excess on the upright face, keeping the diffuse gain
          // nearer the seven traced light measurements.
          bool strip71=base>1.7&&base<1.9&&-loc.z<1.666;
          // On the lower two bays beside the north opening, retain
          // the separate moving occlusion from the ladder and rail.
          bool glazed71=base<3.1&&-loc.z>5.50&&-loc.z<8.10;
          if((strip71||glazed71)&&vBindingSize.w>0.){
            float field71=dot(measured55.rgb,vec3(.2126,.7152,.0722));
            float excess71=1.-1.045/max(1.045,field71);
            float face71=smoothstep(.643,.946,facing);
            float heel71=.57+.43*smoothstep(.010,.068,rise);
            float transfer71=-.748*excess71;
            if(glazed71)transfer71=.222*max(.0,.86-field71)-.195*excess71;
            // One factor for all wavelengths. Keep the existing
            // impression, fibre, foil and room reflections separate.
            exposure*=1.+transfer71*face71*heel71*(1.-bindingHour);
          }`:''}
        }
        visibility*=.57+.43*min(reveal,headLight);
        roomWindow*=.38+.62*openEnd;
      }

      // The upper south case terminates at a brass picture light.
      // Use its actual reflector for both the diffuse pool and glints
      // on the letterpress. Neither should be cast onto lower shelves.
      if(loc.y>5.415 && abs(loc.x-4.925)<.643 && loc.z>-.585 && loc.z<0.){
        vec3 lampVector=vec3(4.925,5.8,-.54)-loc;
        float falloff=smoothstep(5.415,5.47,loc.y);
        float flux=stripIrradiance(lampVector,bookN,vec2(.97318,-.23003),.25)*falloff;
        // The shade masks the strip at the ends. Its polished reflector
        // concentrates light on the narrow band under its centre.
        float centreOfBeam=1.-smoothstep(.184,.447,abs(lampVector.x));
        galleryDiffuse=vec3(1.,.775,.563)*flux*mix(.378,.078,bindingHour)*(1.+1.78*centreOfBeam);

        // A finite close strip illuminates rough stock outside the sharp
        // lobe. Keep the restrained dielectric return separate from foil.
        // The 500 mm reflector has a 40 mm breadth and faces down the case.
        float near66=1.-smoothstep(.045,.230,lampVector.y);
        float foot66=smoothstep(.269,.335,lampVector.y);
        float wash66=.118+.489*near66+.206*foot66;
        vec3 broad66=min(material.specularColor,vec3(.053))*wash66;
        // Keep the 40 mm soft centre and roll off toward the strip ends.
        float centre66=1.-smoothstep(.020,.25,abs(lampVector.x));
        float emitter66=flux*.378*mix(1.,3.96/18.,bindingHour)*(1.+1.78*centreOfBeam);
        stripReturn66=vec3(1.,.82,.60)*emitter66*broad66*visibility*(.68+.95*centre66);
        lampVector.x-=clamp(lampVector.x,-.25,.25);
        gallerySpec=falloff*bookShade(lampVector,bookN,axis,alpha,.035).y;
      }
`}
    vec2 deskLamp=bookShade(vec3(4.73,1.282,-4.12)-loc,bookN,axis,alpha,.164)*transmission.z;
    vec2 armchair=bookShade(vec3(3.151,1.110,-3.022)-loc,bookN,axis,alpha,.137)*transmission.w;
    vec2 chandelier=bookShade(vec3(4.,4.,-4.)-loc,bookN,axis,alpha,.41);
    float underShade=1.-.74*smoothstep(1.12,1.57,loc.y);
    float bulb=(.105*deskLamp.x+.142*armchair.x)*underShade;
    gain+=tungsten*lamps*bulb*${held?'.39':'(stacked?1.:.17)'};
    if(loc.x<3.2 && loc.y<2.4){
      vec2 fire=bookShade(vec3(.495,.427,-4.275)-loc,bookN,axis,alpha,.255);
      gain+=vec3(1.,.23,.043)*fire.x*.029*lamps*flicker${held?'':'*uncovered65'};
      ember=fire.y*flicker;
    }
    float grazing=1.-clamp(dot(bookN,viewRay),0.,1.);
    float polish=clamp((1.-material.roughness)*1.32,0.,.96);
    vec3 fresnel=mix(material.specularColor,vec3(.246),grazing*grazing*grazing*grazing);
    float bulbs=2.64*deskLamp.y+2.28*armchair.y+1.49*chandelier.y;
    vec3 spec=vec3(.65,.816,1.)*roomWindow*daylightGain*transmission.y*.37;
    spec+=(tungsten*bulbs+vec3(1.,.22,.038)*ember+vec3(2.43,1.93,1.36)*wash)*lamps;
    ${pressed?`
      // Restrict measured radiance to the reflecting jacket, type and
      // tooling. The same world-space direction works in the hand and on
      // the shelf. Filter by the final subpixel microfacet footprint.
      float weight=smoothstep(.17,.53,polish)*lip;
      if(bookProbes&&weight>.001){
        vec3 radiance=reflected(axis,max(.205,material.roughness));
        spec+=radiance/(1.+.32*radiance)*weight*(1.32+.58*foil);
      }`:''}
    outgoingLight+=material.diffuseColor*gain*transmission.x;
    outgoingLight*=exposure;
    outgoingLight+=galleryDiffuse*material.diffuseColor${held?'':'+stripReturn66'};
    spec+=vec3(1.,.775,.563)*gallerySpec*mix(2.56,.602,bindingHour);
    outgoingLight+=spec*fresnel*polish*visibility*transmission.x*lip;
    outgoingLight*=envelope;
    if(stacked){
      outgoingLight*=mix(vec3(1.,1.06,1.13),vec3(.493,.584,.646),bindingHour);
      // The reading shade screens the sky on the uprights. Its warm
      // field follows the live desk shadow as other books are lifted.
      vec2 lamp71=loc.xz-vec2(3.151,-3.022);
      float readPool71=1.-smoothstep(.49,.58,dot(lamp71,lamp71));
      float side71=1.-smoothstep(.14,.68,abs(bookN.y));
      float receive71=side71*smoothstep(.83,1.66,armchair.x);
      float direct71=smoothstep(1.79,2.30,armchair.x);
      vec3 night71=vec3(.35,.105,-.135)-direct71*vec3(.105,.238,.347);
      vec3 sky71=vec3(-.023,-.174,-.37)-direct71*vec3(.421,.372,.302);
      // On the flat upper boards, the same centre estimate overstates
      // the warm return from the wood. Retain their open sky light.
      float up71=smoothstep(.64,.98,bookN.y)*smoothstep(.817,.895,loc.y);
      vec3 board71=vec3(-.174,-.035,.161)*(bindingHour*up71);
      outgoingLight*=1.+readPool71*(receive71*mix(sky71,night71,bindingHour)+board71);
    }
  }
  #include <opaque_fragment>`);
}
