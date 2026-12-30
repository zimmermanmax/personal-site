import * as THREE from 'three';

// The scene renderer sets this only for a single-exposure walk.
// Still samples, reflection cameras and direct fallbacks keep their own optics.
export const winterLens53={value:0};

// One sky model for the horizon, air between the trees and mirrored light on
// the pond. Outdoor lighting is independent of spotlights and lamps indoors.
const atmosphere = /* glsl */`
  uniform float dusk, weatherTime;
  uniform sampler2D weatherNoise;
  const vec3 sunDir = vec3(.475,.740,-.475);
  vec3 grain(vec2 p) {return texture2D(weatherNoise,p/256.).rgb;}
  float haze(vec2 p) {
    return dot(grain(p),vec3(.58,.31,.11));
  }
  // Match the cooler winter light in the native interior views. The
  // exposure opens continuously as the visitor walks out onto the porch.
  float windowLight(){
    float distanceFromDoor=cameraPosition.z;
    float daylight=1.-smoothstep(.01,1.,dusk);
    return daylight*(1.-smoothstep(1.72,4.64,distanceFromDoor));
  }
  vec3 horizon(vec3 dir) {
    float rim=pow(max(0.,dot(dir,normalize(vec3(1.,.03,-1.)))),6.);
    return mix(vec3(.94,1.055,1.15)+vec3(.55,.36,.19)*rim,
               vec3(.101,.138,.209)+vec3(.22,.082,.046)*rim,dusk);
  }
  vec3 throughWindows(vec3 col,vec3 dir,float distanceToTree){
    float indoors=1.-smoothstep(1.65,4.57,cameraPosition.z);
    float canopy=smoothstep(4.,15.,distanceToTree)*smoothstep(-.84,-.18,dir.y);
    vec3 winter=mix(vec3(1.11,1.13,1.15),vec3(.393,.387,.389),canopy);
    vec3 night=mix(vec3(.225,.272,.389),vec3(.087,.146,.258),canopy);
    return col*mix(vec3(1.),mix(winter,night,dusk),indoors);
  }
  vec3 air(vec3 c, vec3 p) {
    vec3 path = p-cameraPosition;
    float dist = length(path);
    float mist = clamp(.91 - p.y*.042, .25, 1.0);
    float density = max(0.,dist-2.) * (.0072 + mist*.018);
    float extinction = min(.97, 1. - exp(-density*density));
    vec3 scatter = horizon(path / dist) * mix(.42,.84,extinction);
    float inside=1.-smoothstep(1.65,4.57,cameraPosition.z);
    scatter*=mix(1.,.37,inside);
    // At the north glazing a sheltered stand of spruce interrupts the
    // in-scattering from the sky. The sky itself keeps its luminance.
    float north64=smoothstep(.09,.61,-path.z/max(.1,dist));
    float stand64=windowLight()*north64*smoothstep(1.6,4.4,-p.z-8.4);
    float bank64=stand64*smoothstep(.15,.94,p.y);
    scatter*=1.-.82*bank64;
    #if defined(EVERGREEN) || defined(BARK) || defined(TRANSPLANT)
      c*=1.-.39*bank64;
    #endif
    return throughWindows(mix(c,scatter,extinction),path/max(dist,.001),dist);
  }
  vec3 sky(vec3 dir) {
    float h=max(dir.y,0.);
    vec2 uv=dir.xz/(h+.165);
    float n=haze(uv*2.35+vec2(weatherTime*.004,0.));
    float clouds=smoothstep(.23,.83,.68*n+.32*haze(uv*11.2));
    float f=smoothstep(-.03,.58,h);
    vec3 zenith=mix(vec3(.235,.475,.78),vec3(.013,.024,.060),dusk);
    vec3 diffuse=mix(horizon(dir),zenith,sqrt(f));
    vec3 overcast=mix(vec3(1.27,1.37,1.47),vec3(.109,.094,.129),dusk);
    float alignment=max(0.,dot(dir,sunDir));
    float sunGlow=pow(alignment,9.)*.65 + pow(alignment,132.)*2.5;
    return mix(diffuse,overcast,clouds*f*.81) +
           (1.-dusk)*sunGlow*vec3(1.,.89,.72)*(1.45-clouds);
  }
`;

export function winterSky(uniforms) {
  const mat=new THREE.ShaderMaterial({
    name:'Winter sky · scattered daylight', side:THREE.BackSide,
    depthWrite:false, uniforms,
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main(){
        vDir=position;
        vec4 q=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=q.xyww;
      }`,
    fragmentShader: atmosphere + /* glsl */`
      varying vec3 vDir;
      void main(){
        vec3 dir=normalize(vDir);
        gl_FragColor=vec4(throughWindows(sky(dir),dir,100.)*mix(1.,.48+.278*smoothstep(.09,.41,-dir.z),windowLight()),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(2,2,2),mat);
  mesh.frustumCulled=false;
  mesh.renderOrder=900;
  mesh.name='Winter sky';
  mesh.raycast=()=>{};
  return mesh;
}

const vertexShader = /* glsl */`
  attribute float lightSample;
  #if defined(REED64) && defined(RESOLVE_STEM_DEPTH)
    attribute vec4 stemBase64,stemTip64;
    uniform vec2 sensor64;
    varying vec2 side64,pitch64;
    vec2 screen64(vec4 q){return q.xy*(.5*sensor64/q.w);}
    vec2 transverse64(vec2 d){return vec2(-d.y,d.x)*inversesqrt(max(1.e-12,dot(d,d)));}
  #endif
  #ifdef TRANSPLANT
    attribute float sourcePart;
    varying float vRole;
  #endif
  varying vec2 vLight;
  varying vec3 vPoint, vNorm;
  #if defined(EVERGREEN) || defined(BOUGH_SNOW) || defined(TRANSPLANT)
    attribute vec3 sprig;
    varying vec3 vSprig;
  #endif
  #ifdef USE_NORMALMAP
    varying vec4 vWoodTangent;
    varying vec2 vCoordinates;
  #endif
  void main() {
    vPoint=(modelMatrix*vec4(position,1.)).xyz;
    vNorm=normal;
    #ifdef TRANSPLANT
      vNorm=mat3(instanceMatrix)*normal;
      vPoint=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
      vRole=sourcePart;
    #endif
    vLight=vec2(mod(lightSample,16.),floor(lightSample/16.))/15.;
    #if defined(EVERGREEN) || defined(BOUGH_SNOW) || defined(TRANSPLANT)
      vSprig=sprig;
    #endif
    #ifdef USE_NORMALMAP
      vWoodTangent=tangent;
      vCoordinates=uv;
    #endif
    gl_Position=projectionMatrix*viewMatrix*vec4(vPoint,1.);
    #if defined(REED64) && defined(RESOLVE_STEM_DEPTH)
      side64=pitch64=vec2(0.);
      if(sensor64.x>0.){
        // Project the two original sides. Add raster support only
        // across the stem, keeping both ends on the measured path.
        vec3 a64=stemBase64.xyz,b64=stemTip64.xyz;
        vec2 across64=transverse64(a64.xz-b64.xz);
        mat4 transform64=projectionMatrix*viewMatrix*modelMatrix;
        vec4 e64=transform64*vec4(across64.x,0.,across64.y,0.);
        vec4 root64=transform64*vec4(a64,1.),tip64=transform64*vec4(b64,1.);
        if(min(root64.w,tip64.w)>.04){
          vec2 a0=screen64(root64-e64*abs(stemBase64.w));
          vec2 a1=screen64(root64+e64*abs(stemBase64.w));
          vec2 b0=screen64(tip64-e64*stemTip64.w);
          vec2 b1=screen64(tip64+e64*stemTip64.w);
          vec2 along64=(b0-a0)+(b1-a1);
          vec2 n64=transverse64(along64);
          float inward64=sign(dot(n64,(a1-a0)+(b1-b0)));
          vec2 first64=inward64*transverse64(b0-a0);
          vec2 second64=-inward64*transverse64(b1-a1);
          if(dot(along64,along64)>.04&&inward64!=0.
              &&min(dot(first64,first64),dot(second64,second64))>.99){
            vec2 shift64=n64*(.72*inward64*sign(stemBase64.w));
            vec2 point64=screen64(gl_Position)+shift64;
            // Multiplying by w undoes perspective interpolation for
            // screen distances after multiplication by gl_FragCoord.w.
            side64=vec2(dot(point64-a0,first64),dot(point64-a1,second64))*gl_Position.w;
            pitch64=max(abs(vec2(first64.x,second64.x)),abs(vec2(first64.y,second64.y)));
            gl_Position.xy+=2.*shift64*gl_Position.w/sensor64;
          }
        }
      }
    #endif
  }
`;

// At grazing angles the pond sees more of the forest. March through the
// native trees' 20cm occupancy grid, with coarser samples in the distance.
// This gives real parallax without a second scene render or a static sky map.
const creek = /* glsl */`
  uniform highp sampler3D reflectionVolume;
  vec3 stream(vec3 p, vec3 eye, float exposed) {
    vec2 flow = weatherTime * vec2(.015,-.011);
    vec2 w = p.xz;
    vec2 slope = texture2D(normalMap,w*.53+flow).rg*2.-1.;
    slope += .42*(texture2D(normalMap,w.yx*.892-flow*.57).gr*2.-1.);
    vec2 eddy = grain(w*vec2(2.,11.)+flow*34.).rg-.5;
    vec3 n=normalize(vec3(.20*slope.x+.076*eddy.x,1.,.20*slope.y+.076*eddy.y));
    vec3 dir=reflect(-eye,n);
    dir.y=max(.016,dir.y);
    float transmission=1.;
    float start = .44 + grain(w*22.).b*.07;
    for(int i=0;i<44;i++){
      float stepLength=.19 + .014*float(i);
      vec3 pt = p + start*dir;
      vec3 coord=(pt.xzy+vec3(16.,35.,0.))*vec3(1./48.,1./48.,1./19.2);
      float occupied=textureLod(reflectionVolume,coord,max(0.,.025*float(i)-.3)).r;
      transmission *= 1.-min(.97,smoothstep(.026,.56,occupied)*stepLength*1.17);
      start+=stepLength;
    }
    float fresnel=.048+.952*pow(clamp(1.-dot(n,eye),0.,1.),4.2);
    vec3 trees=mix(vec3(.042,.068,.076),vec3(.008,.013,.024),dusk);
    vec3 mirrored=mix(trees,sky(dir),mix(.09,1.,transmission));
    vec3 deep=mix(vec3(.022,.051,.049),vec3(.006,.013,.021),dusk);
    float spark=pow(max(0.,dot(dir,sunDir)),340.);
    return deep*(.42+.38*exposed)*(1.-fresnel)+mirrored*fresnel+
           vec3(3.,2.46,1.85)*spark*(1.-dusk);
  }
`;

const parameters=/* glsl */`
  uniform vec3 diffuse;
  uniform sampler2D shootMask;
  uniform float winterLens53;
  #if defined(REED64) && defined(RESOLVE_STEM_DEPTH)
    varying vec2 side64,pitch64;
    // Exact fraction of a square sensor pixel on the positive side
    // of a straight line with a unit normal and major component a.
    float sideArea64(float d,float a){
      float b=sqrt(max(0.,1.-a*a));
      if(abs(d)<=.5*(a-b))return .5+d/a;
      float tail=max(0.,.5*(a+b)-abs(d));
      return .5+sign(d)*(.5-.5*tail*tail/max(1.e-7,a*b));
    }
  #endif
  #ifdef TRANSPLANT
    varying float vRole;
  #endif
  uniform sampler2D woodlandFloor;
  varying vec3 vPoint, vNorm;
  varying vec2 vLight;
  #if defined(EVERGREEN) || defined(BOUGH_SNOW) || defined(TRANSPLANT)
    varying vec3 vSprig;
  #endif
  #ifdef USE_NORMALMAP
    uniform sampler2D normalMap;
    varying vec4 vWoodTangent;
    varying vec2 vCoordinates;
  #endif
  #ifdef USE_MAP
    uniform sampler2D map;
  #endif
`;

const surface=/* glsl */`
  void main(){
    vec3 p=vPoint;
    vec3 eye=normalize(cameraPosition-p);
    vec3 n=normalize(vNorm);
    if(dot(eye,n)<0.) n=-n;
    vec3 albedo=diffuse;
    float snow=0., wrap=0., sheen=0.,alpha=1.;
    vec3 cover=vec3(.76,.811,.87);
    vec2 sunSky=vLight;
    #ifdef USE_MAP
      albedo *= texture2D(map,vCoordinates).rgb;
      vec3 normalData=texture2D(normalMap,vCoordinates).rgb*2.-1.;
      vec3 t=normalize(vWoodTangent.xyz), b=cross(n,t)*vWoodTangent.w;
      vec3 bump=normalize(n+.65*(t*normalData.x+b*normalData.y));
    #endif
    #if defined(TERRAIN) || defined(WATER) || defined(VERGE)
      vec2 uv=(p.xz+vec2(20.,46.))/vec2(64.,90.);
      vec4 ground=texture2D(woodlandFloor,uv,.24);
      sunSky=ground.rg;
    #endif
    #ifdef WATER
      vec3 radiance=stream(p,eye,sunSky.x);
    #else
      #ifdef TERRAIN
        vec3 rolling=grain(p.xz*1.63);
        vec2 span=max(abs(dFdx(p.xz)),abs(dFdy(p.xz)));
        float footprint=max(span.x,span.y);
        float flurry=1.-smoothstep(.004,.030,footprint);
        vec3 granular=mix(vec3(.5),grain(p.xz*41.),.61*flurry);
        float drift=.62*rolling.r+.26*rolling.g+.12*granular.r;
        float weathered = smoothstep(.013,.14,ground.b + (drift-.5)*.062);
        float beach=smoothstep(-.294,-.16,p.y + .042*(drift-.5));
        snow=.99 * max(weathered,beach);
        // Shallow wind ridges crossing the broader drifts. The slope
        // perturbs warm direct light and cool skylight together.
        vec2 wind=vec2(dot(p.xz,vec2(.82,.57)),dot(p.xz,vec2(-.57,.82)));
        float ripple=haze(wind*vec2(4.85,1.23))-.5;
        cover*=.878+.172*drift+.067*ripple+.07*(granular.r-.5);
        n=normalize(mix(n,vec3(0.,1.,0.),.49)+vec3(rolling.gb-.5,0.).xzy*.205+
                    vec3(granular.rg-.5,0.).xzy*.054+vec3(.163,0.,.113)*ripple);
        #ifdef GRAVEL
          // Stop resolving individual bits of gravel before they
          // cover less than a pixel, particularly at grazing angles.
          float grit=mix(.5,grain(p.xz*72.).r,.54*(1.-smoothstep(.002,.014,footprint)));
          float t=smoothstep(.015,.19,ground.a);
          float crust=smoothstep(.24,.79,drift+.19*(granular.r-.5));
          float tracks=1.-smoothstep(.055,.115,abs(ground.a-.29));
          snow=1.-t*clamp(.66-.63*crust+.18*tracks+.26*(grit-.5),.03,.98);
          albedo*=vec3(.55,.54,.52)*(.38+grit);
        #endif
        #ifdef BANK
          albedo*=.71;
          n=normalize(mix(bump,n,snow));
        #endif
        // A small amount of the neighbouring sun reaches shaded snow
        // through the surface. The original bake keeps the contact edge.
        vec2 nearby=textureLod(woodlandFloor,uv,2.35).rg;
        float grounded=smoothstep(.18,.69,sunSky.y);
        sunSky.x=mix(sunSky.x,nearby.x,.085*snow*grounded);
        // Snow within the first metres of the north wall is in soft
        // shade. Average incident radiance over the visible sky cone.
        // Keep unfiltered contact at the foot of trees.
        float side64=smoothstep(-1.81,.11,min(p.x,9.-p.x));
        float strip64=smoothstep(8.27,8.73,-p.z)*(1.-smoothstep(13.6,16.7,-p.z));
        float exposure64=windowLight()*side64*strip64*snow*grounded;
        vec2 soft64=textureLod(woodlandFloor,uv,4.17).rg;
        sunSky.x=mix(sunSky.x,soft64.x,.96*exposure64);
        sunSky.y=mix(sunSky.y,soft64.y,.662*exposure64);
        sunSky.y*=.64+.36*grounded;
        sunSky.x*=.24+.76*grounded;
        sheen=.023*snow;
      #endif
      #ifdef STONE
        vec3 grit=grain(p.xz*29.+vec2(p.y*14.,-p.y*26.));
        n=normalize(n+(grit-.5)*.26);
        albedo*=.65+.52*grit.r;
        snow=.98*smoothstep(.23,.69,n.y+(grit.g-.5)*.31)*smoothstep(-.237,-.106,p.y);
        sheen=.055*(1.-snow);
      #endif
      #ifdef PAVING
        vec3 grit=grain(p.xz*39.+p.y);
        albedo*=.78+.43*grit;
        snow=.175*step(.8,n.y)*smoothstep(.38,.57,grit.g);
      #endif
      #if defined(BARK) || defined(BIRCH)
        vec2 bark=vec2(.73*p.x+.67*p.z,p.y);
        float fleck=haze(bark*vec2(39.,5.));
        float moisture=haze(bark*1.35);
        #ifdef BIRCH
          float fluting=haze(bark*vec2(4.,103.));
          float scars=1.-.77*smoothstep(.64,.8,fluting+.12*(fleck-.5));
          albedo*=scars*(.63+moisture*.74);
        #else
          albedo*=vec3(1.14,1.16,1.23)*(.50+.89*fleck+.36*moisture);
          // The bark UV runs once around a stem. A large fraction of
          // a turn in one pixel marks an unresolved twig or grazing rim.
          // Keep some opacity even on the thinnest side of the cylinder.
          float turn=length(vec2(dFdx(vCoordinates.x),dFdy(vCoordinates.x)));
          // A turn around a cylindrical twig is pi projected diameters.
          // Integrate its width with a 0.60 pixel footprint in quadrature.
          // Keep the opaque interior and the smallest visible filaments.
          alpha=max(.47,inversesqrt(1.+3.5721*max(0.,turn*turn-.0025)));
          n=bump;
          #ifdef RESOLVE_STEM_DEPTH
          // A partially covered twig must blend its colour and write
          // the same geometric depth in fragment order. Earlier hidden
          // surfaces contribute through its uncovered area.
          gl_FragDepth=gl_FragCoord.z;
          #endif
        #endif
        float rim=smoothstep(.29,.77,normalize(vNorm).y+.39*(moisture-.5));
        snow=rim*smoothstep(.26,.65,.4*fleck+.6*moisture);
        snow=max(snow,(.24+.50*rim)*(1.-smoothstep(-.107,.115,p.y+.24*(moisture-.5))));
        albedo*=.73+.27*smoothstep(-.10,.69,p.y);
        wrap=.06;
      #endif
      #if defined(EVERGREEN) || defined(BOUGH_SNOW) || defined(TRANSPLANT)
        // Distances to the three sides of the spray in screen pixels.
        // Even a solid mip must keep the fractional silhouette of a twig.
        vec3 edge=vec3(vSprig.x-(128./255.)*vSprig.y,
                       1.-vSprig.x-(127./255.)*vSprig.y,vSprig.y);
        vec3 dx=dFdx(edge),dy=dFdy(edge);
        vec3 span=sqrt(dx*dx+dy*dy);
        vec3 fill=clamp(.615+edge/max(span,vec3(.00001)),0.,1.);
        // Retain the dark central rib in distant mips. A spray is a
        // cluster of overlapping needles, even along its outer edge.
        alpha=fill.x*fill.y*fill.z;
      #endif
      #if defined(EVERGREEN) || defined(TRANSPLANT)
        float y=vSprig.y;
        vec2 st=vec2(vSprig.z>.5?vSprig.x:1.-vSprig.x,y);
        st.y+=.027*(vSprig.z-.5);
        vec4 fans=texture2D(shootMask,st,.02);
        float mask=fans[int(fract(vSprig.z*1.976)*3.98)];
        float aa=smoothstep(.045,.28,max(span.z,.72*max(span.x,span.y)));
        float coverage=smoothstep(.22-.12*aa,.68-.29*aa,mask);
        // Keep the stem opaque. Integrate the tapered side needles over
        // a narrow interval around the original mask's clipping point.
        float mid=.321-.191*aa;
        alpha*=smoothstep(mid-mix(.216,.089,aa),mid+mix(.222,.119,aa),mask);
        // Integrate the tapered mask over one projected pixel. Evaluate
        // derivatives before any discard. The original test below owns
        // depth, so no sampled holes or surfaces are added or removed.
        float gradientNeedle53=fwidth(mask);
        float extent53=max(span.z,max(span.x,span.y));
        // Keep the mask integral on mid-sized sprays. Taper it from
        // sixteen to four pixels across the narrowest projected side.
        float gateNeedle53=smoothstep(.024,.16,gradientNeedle53)*(1.-smoothstep(.0625,.25,extent53));
        #ifdef TRANSPLANT
          if(vRole<1.5||vRole>4.5)gateNeedle53=0.;
        #endif

        // At distance the mip can collapse a whole cluster to one
        // shade. Use projected area to preserve the spaces between
        // needles. This determinant is the reciprocal of twice its
        // screen area in pixels, independent of the camera's roll.
        float invArea=abs(dx.x*dy.y-dx.y*dy.x);
        alpha*=1.+.59*(1.-alpha);
        alpha*=1.-.31*smoothstep(.010,.055,invArea);
        #ifdef TRANSPLANT
          if(vRole<1.5||vRole>5.5){
            // No bark UVs on these specimens. The rate of change of
            // the three edge coordinates bounds the narrowest altitude.
            float rate=max(span.z,max(span.x,span.y));
            // Here the measured width is already in screen pixels.
            alpha=max(.48,inversesqrt(1.+.3481*max(0.,rate*rate-.0256)));
          }
        #endif
        if(alpha<.15)discard;
        if(winterLens53>.5&&gateNeedle53>0.){
         float lo53=mid-mix(.216,.089,aa);
         float hi53=mid+mix(.222,.119,aa);
         // Match the variance of a pixel with the four walking offsets.
         float slope53=1.147*gradientNeedle53/(hi53-lo53);
         float u53=(mask-lo53)/(hi53-lo53);
         // The primitive of smoothstep is x^3(1-x/2) inside its
         // unit interval, then linear with slope one beyond it.
         vec2 q53=u53+vec2(-.5,.5)*slope53;
         vec2 p53=clamp(q53,0.,1.);
         vec2 i53=p53*p53*p53*(1.-.5*p53)+max(q53-1.,vec2(0.));
         float integrated53=clamp((i53.y-i53.x)/slope53,0.,1.)*fill.x*fill.y*fill.z;
         // Recover the mean overlap lost when integrating the needle
         // edges. The uncovered holes and opaque centres stay fixed.
         float overlap69=.59+.055*smoothstep(.024,.078,extent53);
         integrated53*=1.+overlap69*(1.-integrated53);
         integrated53*=1.-.31*smoothstep(.010,.055,invArea);
         alpha=mix(alpha,integrated53,gateNeedle53);
        }
        // A partly resolved spray writes depth before later needles.
        // Recover a fraction of the hidden needles in its thin edges,
        // preserving open gaps, solid stems and the close weave.
        float unresolved=smoothstep(.024,.18,max(span.z,.72*max(span.x,span.y)));
        #ifdef TRANSPLANT
          if(vRole>1.5&&vRole<4.5)
        #endif
          {
            // The depth pass hides a second needle behind the first.
            // Recover more of that overlap at the rib. Leave actual holes,
            // resolved needles and the settled snow on top untouched.
            float ribArea=smoothstep(.57,1.,fill.x*fill.y*fill.z);
            alpha+=(.25+.14*ribArea)*unresolved*(1.-alpha)*(1.-smoothstep(.15,.71,alpha));
          }
      #endif
      #ifdef EVERGREEN
        float tip=1.-smoothstep(.75,1.,y);
        float shade=.74+.58*vSprig.z;
        albedo*=shade*vec3(.92,1.09,1.06)*(.68+.565*coverage);
        float frost=haze(p.xz*4.1+vec2(.8,-.75)*p.y);
        float pockets=frost+.17*(vSprig.z-.5)+.13*abs(n.y);
        float distant=smoothstep(2.5,15.,length(p-cameraPosition));
        snow=(.69-.23*distant)*smoothstep(.644,.915,pockets)*(.61+.39*tip);
        wrap=.39;
      #endif
      #ifdef BOUGH_SNOW
        vec4 fans=texture2D(shootMask,vSprig.xy,.24);
        float mask=dot(fans,vec4(.25));
        alpha*=smoothstep(.074,.318,mask);
        if(alpha<.12)discard;
        alpha*=1.+.59*(1.-alpha);
        float crystal=haze(p.xz*10.+p.y);
        float distant=smoothstep(3.,23.,length(p-cameraPosition));
        snow=(.792+.143*crystal)*(1.-.319*distant);
        cover*=.68+.41*crystal;
        wrap=.32;
      #endif
      #ifdef VERGE
        wrap=.26;
        albedo*=.53+.65*haze(p.xz*4.+p.y);
      #endif
      #ifdef DISTANT
        albedo*=.72+.36*haze(p.xz*.74);
        wrap=.25;
      #endif
      #ifdef TRANSPLANT
        float branch=haze(p.xz*5.+p.y*1.8);
        wrap=.3;
        albedo=vec3(.083,.052,.031);
        if(vRole>1.5)albedo=vec3(.042,.075,.048)*(.46+vRole*.14)*(.74+.39*coverage);
        if(vRole>4.5)snow=.89-.34*smoothstep(4.,20.,length(p-cameraPosition));
        if(vRole>5.5){snow=0.;albedo=vec3(.315,.274,.208);}
        albedo*=.68+.65*branch;
      #endif
      #ifdef DRIFT
        snow=1.;
        cover*=.91+.11*grain(p.xz*8.).r;
        n=normalize(mix(normalize(vNorm),vec3(0.,1.,0.),.61));
      #endif
      albedo=mix(albedo,cover,snow);
      float exposed=sunSky.x;
      float visible=clamp(sunSky.y,0.,1.);
      float cosSun=max(0.,(dot(n,sunDir)+wrap)/(1.+wrap));
      float up=n.y*.5+.5;
      #if defined(EVERGREEN) || defined(TRANSPLANT)
        // Each spray describes a volume of thin, translucent needles.
        // Its back gains some diffuse light through the sunlit side.
        cosSun=mix(cosSun,.25+.58*abs(dot(n,sunDir)),.45);
        up=mix(up,.56,.36);
      #endif
      vec3 ambient=mix(vec3(.155,.146,.140),vec3(.325,.443,.633),up);
      vec3 cloudy=mix(vec3(.021,.026,.046),vec3(.088,.128,.208),up);
      vec3 bounce=mix(ambient,cloudy,dusk)*(.25+.75*visible);
      vec3 sunlight=vec3(1.25,1.092,.806)*exposed*cosSun;
      vec3 direct=mix(sunlight,sunlight*.013,dusk);
      #if defined(TERRAIN) || defined(DRIFT)
        // Fresh snow keeps the blue of open sky in shade. Sunlit facets
        // take their warmer colour directly from the same sun as the trees.
        bounce*=mix(vec3(1.),vec3(.88,.93,1.02),snow*(1.-dusk));
        direct*=mix(vec3(1.),vec3(1.08,1.046,1.01),snow*(1.-dusk));
      #endif
      float interior=windowLight();
      #if defined(BIRCH) || (defined(TERRAIN) && !defined(GRAVEL) && !defined(BANK))
        // Daylight returned by the snowy clearing under the two yellow
        // birches northwest of the house. Correct only the indoor grade.
        float clearing71=interior*smoothstep(9.9,12.,-p.z)*(1.-smoothstep(14.4,16.5,-p.z));
        clearing71*=smoothstep(-11.,-8.,p.x)*(1.-smoothstep(-2.,.25,p.x));
        #ifdef BIRCH
          // The lower hemisphere seen by a diffuse vertical stem is
          // half the sphere. The snow contributes less above the crown.
          float lower71=.5*(1.-clamp(n.y,-1.,1.));
          lower71*=1.-smoothstep(5.2,10.,p.y);
          bounce+=vec3(.276,.333,.325)*(lower71*clearing71);
        #else
          // Preserve trunk contacts and the shaded bank. Exposed snow
          // returns some skylight between neighbouring snow surfaces.
          float open71=smoothstep(.39,.64,visible)*snow*clearing71;
          bounce+=bounce*vec3(.31,.39,.25)*open71;
        #endif
      #endif
      vec3 radiance=albedo*(bounce*mix(1.,.51,interior)+direct*mix(1.,.213,interior));
      radiance+=vec3(.97,.91,.83)*sheen*exposed*pow(max(0.,dot(normalize(sunDir+eye),n)),12.);
    #endif

    #if defined(REED64) && defined(RESOLVE_STEM_DEPTH)
      if(pitch64.x>.5){
        vec2 dist64=side64*gl_FragCoord.w;
        alpha=clamp(sideArea64(dist64.x,pitch64.x)+sideArea64(dist64.y,pitch64.y)-1.,0.,1.);
        if(alpha<.001)discard;
      }
      gl_FragDepth=gl_FragCoord.z;
    #endif
    gl_FragColor=vec4(air(radiance,p)*mix(vec3(1.),vec3(.853,.896,.927),windowLight()),alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function applySnowMaterial(material, uniforms, type) {
  const features=type.split(' ').map(k=>'#define '+k+'\n').join('');
  const fragment=features+atmosphere+parameters+(type==='WATER'?creek:'')+surface;
  const reed64=type==='VERGE REED64';
  const aperture64=reed64?{value:new THREE.Vector2()}:null;
  material.alphaToCoverage=false;
  if(reed64||type==='BARK'||type==='EVERGREEN'||type==='BOUGH_SNOW'||type==='TRANSPLANT'){
    // Keep depth writes and opaque ordering. RGB gets fractional branch
    // coverage, while the history mask in alpha stays static.
    material.blending=THREE.CustomBlending;
    material.blendSrc=THREE.SrcAlphaFactor;
    material.blendDst=THREE.OneMinusSrcAlphaFactor;
    material.blendSrcAlpha=THREE.ZeroFactor;
    material.blendDstAlpha=THREE.OneFactor;
  }
  if(reed64||type==='BARK'){
    // Three keys its programs before onBeforeCompile. Choose the
    // define here so a warm-up or another render target cannot
    // leave the single-sample lens using a cached fallback shader.
    const before=material.onBeforeRender;
    material.onBeforeRender=function(renderer){
      before.apply(this,arguments);
      const target=renderer.getRenderTarget();
      const sensor=target?.samples===0&&target.depthTexture?.type===THREE.UnsignedIntType
        &&target.texture?.type===THREE.HalfFloatType&&renderer.extensions.has('EXT_color_buffer_float');
      if(reed64){
        if(sensor){
          // The four native phases sample x and y at ±1/8 and ±3/8.
          // Complete each marginal with its own quarter-pixel support.
          // A moving exposure has one sample over the full sensor cell.
          const grid64=winterLens53.value>.5?1:4;
          aperture64.value.set(target.width*grid64,target.height*grid64);
        }
        else aperture64.value.set(0,0);
      }
      if(!!this.defines?.RESOLVE_STEM_DEPTH===sensor)return;
      this.defines={...this.defines};
      if(sensor)this.defines.RESOLVE_STEM_DEPTH=1;
      else delete this.defines.RESOLVE_STEM_DEPTH;
      this.needsUpdate=true;
    };
  }
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.uniforms.winterLens53=winterLens53;
    if(reed64)shader.uniforms.sensor64=aperture64;
    shader.vertexShader=features+vertexShader;
    shader.fragmentShader=fragment;
  };
  material.customProgramCacheKey=()=> 'winter-woodland-v37-'+type;
  material.needsUpdate=true;
}
