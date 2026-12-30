import * as THREE from 'three';
import {createHeightSampler} from './height-sampler.js';

// A broad height test skips exact triangle lookups until a flake comes
// within reach of the snow, pond or roof. It never replaces those surfaces.
function shelterGrid(roofs,terrain){
  const w=64,limits=new Float32Array(w*88).fill(-5);
  for(const group of [roofs,terrain])for(const [a,b,c] of group){
    const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0])+22));
    const x1=Math.min(w-1,Math.floor(Math.max(a[0],b[0],c[0])+22));
    const y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1])+47));
    const y1=Math.min(87,Math.floor(Math.max(a[1],b[1],c[1])+47));
    const z=Math.max(a[2],b[2],c[2])+.14;
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const k=y*w+x;
      limits[k]=Math.max(limits[k],z);
    }
  }
  return (x,y)=>limits[Math.floor(y+47)*w+Math.floor(x+22)];
}

export function createSnowfall(scene, roofTriangles, terrainTriangles) {
  const roofHeight=createHeightSampler(roofTriangles),groundHeight=createHeightSampler(terrainTriangles);
  const nearSurface=shelterGrid(roofTriangles,terrainTriangles);
  const count=4120, positions=new Float32Array(count*3), seeds=new Float32Array(count);
  let seed=151509;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const surfaceAt=(x,y)=>Math.max(roofHeight(x,y)??-5,groundHeight(x,y)??-5);
  function reset(i,top=false) {
    const x=-14+random()*42,y=-44+random()*73,k=i*3;
    positions[k]=x;positions[k+2]=-y;
    const h=random()*16.6;
    const blocked=top||(h<=nearSurface(x,y)&&h<=surfaceAt(x,y)+.12);
    positions[k+1]=blocked?16.6:h;
  }
  for(let i=0;i<count;i++){seeds[i]=random();reset(i);}
  const geometry=new THREE.BufferGeometry();
  const attribute=new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position',attribute);
  geometry.setAttribute('flake',new THREE.BufferAttribute(seeds,1));
  const dusk={value:0};
  const material=new THREE.ShaderMaterial({
    name:'Snowfall · drifting crystals',transparent:true,depthWrite:false,
    // Keep the same colour blend while recording flake coverage in alpha.
    blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneMinusSrcAlphaFactor,
    uniforms:{ dusk },
    vertexShader: /* glsl */`
      attribute float flake;
      varying float opacity;
      void main(){
        vec4 eye=modelViewMatrix*vec4(position,1.);
        float d=length(eye.xyz);
        // A distant flake contributes its projected area to a
        // smoothly filtered footprint instead of blinking between pixels.
        float diameter=(7.3+8.3*flake)/max(.32,d);
        float extent=clamp(sqrt(5.76+diameter*diameter),2.4,14.);
        float energy=min(1.,diameter*diameter/(extent*extent));
        opacity=(.48+.23*flake)*energy*(1.-smoothstep(11.,23.,d))*smoothstep(.29,1.14,d);
        gl_PointSize=extent;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: /* glsl */`
      uniform float dusk;
      varying float opacity;
      void main(){
        vec2 xy=gl_PointCoord*2.-1.;
        float cover=exp(-3.76*dot(xy,xy))*(1.-smoothstep(.61,1.,dot(xy,xy)));
        vec3 albedo=mix(vec3(1.14,1.28,1.46),vec3(.229,.347,.538),dusk);
        gl_FragColor=vec4(albedo,cover*opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const snow=new THREE.Points(geometry,material);
  snow.name='Quiet snowfall';snow.frustumCulled=false;snow.raycast=()=>{};scene.add(snow);
  return {
    groundHeight,
    setDusk(t){dusk.value=t;},
    update(dt,time) {
      const breeze=.086+.052*Math.sin(time*.41);
      for(let i=0;i<count;i++) {
        const k=i*3,s=seeds[i],phase=s*731+time*(.64+s);
        const x=positions[k]+=(breeze+.086*Math.sin(phase))*dt;
        const y=-(positions[k+2]+=(.041+.083*Math.cos(phase*.76))*dt);
        const h=positions[k+1]-=(.39+s*.53)*dt;
        // Preserve the actual roof outline, including the notched porch.
        if(x>28||x< -14||y>29||y< -44||h<-.43||
          (h<=nearSurface(x,y)&&h<=surfaceAt(x,y)+.12))reset(i,true);
      }
      attribute.needsUpdate=true;
    }
  };
}
