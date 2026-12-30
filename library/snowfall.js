import * as THREE from 'three';
import {createHeightSampler} from './height-sampler.js';
import {winterLens53} from './snow-material.js';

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
  // Camera-facing quads keep subpixel centres across browsers. World-space
  // positions and velocities are shared by all four corners of each flake.
  const geometry=new THREE.InstancedBufferGeometry();
  geometry.instanceCount=count;
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([
    -1,-1,0, 1,-1,0, -1,1,0, 1,1,0
  ],3));
  geometry.setIndex([0,1,2,2,1,3]);
  const centres=new THREE.InstancedBufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage);
  const flow=new THREE.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('centre',centres);
  geometry.setAttribute('flow',flow);
  geometry.setAttribute('flake',new THREE.InstancedBufferAttribute(seeds,1));
  const observer67={value:new THREE.Vector4()};
  const dusk={value:0},viewport={value:new THREE.Vector4()};
  const material=new THREE.ShaderMaterial({
    name:'Snowfall · drifting crystals',transparent:true,depthWrite:false,
    // Keep the same colour blend while recording flake coverage in alpha.
    blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneMinusSrcAlphaFactor,
    uniforms:{dusk,viewport,observer67,inFlight61:{value:0},shutter65:{value:.013}},
    vertexShader: /* glsl */`
      uniform vec4 viewport,observer67;
      varying vec3 mass63;
      uniform float inFlight61,shutter65;
      attribute float flake;
      attribute vec3 centre;
      attribute vec4 flow;
      varying float opacity;
      varying vec2 xy;
      varying float lateral61;
      void main(){
        lateral61=0.;
        mass63=vec3(1.,0.,0.);
        vec4 eye=modelViewMatrix*vec4(centre,1.);
        float d=length(eye.xyz),depth=max(.38,-eye.z);
        if(eye.z>=-.25||d>=23.||flow.w<=0.){
          xy=vec2(0.);opacity=0.;gl_Position=vec4(2.,2.,2.,1.);return;
        }
        float pixels=.5*viewport.w*projectionMatrix[1][1]/depth;
        // Remove the eye's translation from the crystal's velocity.
        // Head rotation and sample jitter are common to the scene and
        // flake. Neither belongs in this relative path.
        vec3 v=mat3(modelViewMatrix)*flow.xyz;
        bool walking67=observer67.w>0.;
        if(walking67){
          // The translation shared by the snowfield and the crystal
          // tends to one near the ground. Above the eye the horizon
          // supplies the reference instead.
          float fraction67=clamp((centre.y+.18)/max(.4,cameraPosition.y+.18),0.,1.);
          v-=fraction67*(mat3(viewMatrix)*observer67.xyz);
        }
        vec2 motion=pixels*(v.xy+v.z*eye.xy/depth);
        float speed=length(motion);
        vec2 axis=speed>.001?motion/speed:vec2(0.,1.);
        // The projected area stays the same when walking resolution or
        // zoom changes. Integrate the pixel and a short daylight exposure
        // along the projected fall direction, conserving total light.
        float diameter=pixels*(.0107+.0121*flake);
        float width2=10.8+diameter*diameter;
        // Continuous motion of the pupil broadens a small, bright flake.
        // Combine its variance with the reconstruction filter in screen
        // space. Let this term approach zero continuously at either stop.
        // The integrated area remains the projected area of the crystal.
        if(walking67){
          float travel67=length(observer67.xyz);
          float pupil67=smoothstep(.05,1.43,travel67);
          float close67=min(100.,diameter*diameter);
          width2+=pupil67*(6.72+0.19*close67);
        }
        float trail=shutter65*speed;
        // Limit very close trails in projected crystal widths. A rapid
        // walk can otherwise pull one crystal across many diameters.
        if(walking67)trail=min(observer67.w*speed,1.80*sqrt(width2));
        vec2 extent=sqrt(vec2(width2+trail*trail,width2));
        float energy=diameter*diameter/(extent.x*extent.y);
        // The symmetric shutter positions preserve the centre of mass.
        // Include their whole Gaussian support in the sprite bounds.
        if(inFlight61>.5){
          lateral61=trail/extent.y;
          // Carry the whole bounded support of the outermost time sample.
          float edge67=lateral61>.60?.604119898:.516397779;
          if(walking67&&lateral61>1.)edge67=lateral61>1.35?.645440161:.632738609;
          extent.x=extent.y+edge67*trail;
          energy=diameter*diameter/width2;
          // The projected second moment of a round tumbling ice plate is
          // diameter squared over 24 along each axis. Keep the aperture
          // fixed and redistribute exactly the same integrated radiance.
          float slope63=.277234664*energy;
          // The second basis term fits the projected plate convolved
          // with the sensor response. Its mass and variance are zero.
          float bend63=energy*(.008459+energy*(-.102339+energy*(-.121436+energy*.202414)));
          mass63=vec3(1.-.991435196*slope63+1.757850364*bend63,
            slope63-3.717312505*bend63,bend63);
        }
        opacity=(.48+.23*flake)*energy*(1.-smoothstep(11.,23.,d))*
          smoothstep(.35,1.14,d)*smoothstep(.25,.58,-eye.z)*flow.w;
        // Include the Gaussian tail. Clipping the sprite around its
        // bright core makes total light fluctuate across pixel centres.
        xy=position.xy*1.5;
        vec2 offset=mat2(axis,vec2(-axis.y,axis.x))*(extent*xy);
        if(inFlight61>.5)xy.x*=extent.x/extent.y;
        gl_Position=projectionMatrix*eye;
        gl_Position.xy+=gl_Position.w*offset/viewport.zw;
      }`,
    fragmentShader: /* glsl */`
      uniform vec4 observer67;
      uniform float dusk;
      varying vec3 mass63;
      float point61(vec2 uv){
        float r2=dot(uv,uv);
        float t63=3.76*r2;
        float gain63=mass63.x+t63*(mass63.y+t63*mass63.z);
        return gain63*exp(-t63)*(1.-smoothstep(1.40,2.25,r2));
      }
      varying float opacity;
      varying vec2 xy;
      varying float lateral61;
      void main(){
        // Gauss-Legendre integration along the projected velocity.
        // The longest walking paths need more nodes to avoid separating
        // into dots. Each symmetric rule has unit mass and zero offset.
        float cover=point61(xy);
        bool walking67=observer67.w>0.;
        if(walking67&&lateral61>1.35){
          vec2 p67=vec2(.324253423*lateral61,0.);
          vec2 q67=vec2(.613371433*lateral61,0.);
          vec2 r67=vec2(.836031107*lateral61,0.);
          vec2 s67=vec2(.968160240*lateral61,0.);
          cover=.165119677*cover
             +.156173539*(point61(xy+p67)+point61(xy-p67))
             +.130305348*(point61(xy+q67)+point61(xy-q67))
             +.090324080*(point61(xy+r67)+point61(xy-r67))
             +.040637194*(point61(xy+s67)+point61(xy-s67));
        }else if(walking67&&lateral61>1.){
          vec2 p67=vec2(.405845151*lateral61,0.);
          vec2 q67=vec2(.741531186*lateral61,0.);
          vec2 r67=vec2(.949107912*lateral61,0.);
          cover=.208979592*cover
             +.190915025*(point61(xy+p67)+point61(xy-p67))
             +.139852696*(point61(xy+q67)+point61(xy-q67))
             +.064742483*(point61(xy+r67)+point61(xy-r67));
        }else if(lateral61>.60){
          vec2 a65=vec2(.538469310*lateral61,0.);
          vec2 b65=vec2(.906179846*lateral61,0.);
          cover=.284444444*cover
             +.239314335*(point61(xy+a65)+point61(xy-a65))
             +.118463443*(point61(xy+b65)+point61(xy-b65));
        }else if(lateral61>0.){
          vec2 delta61=vec2(.774596669*lateral61,0.);
          cover=(8.*cover+5.*(point61(xy+delta61)+point61(xy-delta61)))*(1./18.);
        }
        vec3 albedo=mix(vec3(1.14,1.28,1.46),vec3(.229,.347,.538),dusk);
        gl_FragColor=vec4(albedo,cover*opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const snow=new THREE.Mesh(geometry,material);
  const observations67=new WeakMap();
  let tick67=0,step67=0;
  snow.onBeforeRender=(renderer,scene,camera)=>{
    renderer.getCurrentViewport(viewport.value);
    // A mirror capture owns a different alpha channel and its own camera.
    if(material.blendSrcAlpha!==THREE.ZeroFactor){
      observer67.value.set(0,0,0,0);return;
    }
    let prior=observations67.get(camera);
    if(!prior){
      prior={tick:-2,x:0,y:0,z:0,motion:new THREE.Vector4()};
      observations67.set(camera,prior);
    }
    if(prior.tick!==tick67){
      const m=camera.matrixWorld.elements;
      const dx=m[12]-prior.x,dy=m[13]-prior.y,dz=m[14]-prior.z;
      // Skip a cut, a missed exposure or a pause. Walking, including a
      // turn, advances the eye by only a few centimetres per update.
      const continuous=prior.tick+1===tick67&&step67>0&&step67<=.067
        &&dx*dx+dy*dy+dz*dz<(3.6*step67)**2;
      const rate=continuous?1/Math.max(.013,step67):0;
      prior.motion.set(dx*rate,dy*rate,dz*rate,0);
      if(rate&&dx*dx+dy*dy+dz*dz>1e-14)prior.motion.w=Math.max(.013,cadence67);
      prior.pivot73=continuous&&prior.motion.w===0;
      prior.x=m[12];prior.y=m[13];prior.z=m[14];prior.tick=tick67;
    }
    observer67.value.copy(prior.motion);
    // A turn uses one exposure of the falling crystal. Below 40 Hz the
    // shorter shutter can leave part of its trajectory unsampled. Use
    // the walking interval (up to 1/30 s) with zero eye velocity. This
    // preserves the radial profile and adds no rotational streak.
    if(prior.pivot73&&winterLens53.value>.5&&cadence67>cadence65+.000001){
      observer67.value.set(0,0,0,Math.max(.013,cadence67));
    }
  };
  snow.name='Quiet snowfall';snow.frustumCulled=false;snow.raycast=()=>{};scene.add(snow);
  let cadence65=0,cadence67=0;
  const weather={
    groundHeight,
    setDusk(t){dusk.value=t;},
    update(dt,time) {
      // Reduced motion leaves the snow fixed. Let those flakes be
      // integrated like all other static points in the four exposures.
      material.uniforms.inFlight61.value=dt>0?1:0;
      tick67++;step67=dt;
      // Keep enough of the path at irregular display intervals.
      const interval67=Math.min(1/30,dt);
      cadence67=dt<=0?0:cadence67>0
        ?cadence67+(interval67-cadence67)*(-Math.expm1(-10*interval67)):interval67;
      // A fixed 13 ms shutter can skip much of a falling crystal's path
      // on slower displays. Open it toward one frame, up to 25 ms.
      // Smooth cadence changes and ignore long stalls. The resting image
      // and reduced motion retain the original shape and exposure.
      const interval65=Math.min(.025,dt);
      cadence65=dt<=0?0:cadence65>0
        ?cadence65+(interval65-cadence65)*(-Math.expm1(-10*interval65)):interval65;
      material.uniforms.shutter65.value=Math.max(.013,1*cadence65);
      material.blendDstAlpha=dt>0?THREE.OneMinusSrcAlphaFactor:THREE.OneFactor;
      const breeze=.086+.052*Math.sin(time*.41);
      for(let i=0;i<count;i++) {
        const k=i*3,s=seeds[i],phase=s*731+time*(.64+s);
        const vx=breeze+.086*Math.sin(phase),vy=-(.39+s*.53),vz=.041+.083*Math.cos(phase*.76);
        const x=positions[k]+=vx*dt,y=-(positions[k+2]+=vz*dt),h=positions[k+1]+=vy*dt;
        // Ease onto the actual roof or snow surface, never the broad grid.
        const clearance=h<=nearSurface(x,y)?h-surfaceAt(x,y)-.02:1;
        if(x>28||x< -14||y>29||y< -44||h<-.43||clearance<=0){
          reset(i,true);flow.setXYZW(i,vx,vy,vz,0);
        }else{
          flow.setXYZW(i,vx,vy,vz,Math.min(1,clearance/.12,Math.max(0,16.6-h)/.35));
        }
      }
      centres.needsUpdate=flow.needsUpdate=true;
    }
  };
  weather.update(0,0);
  return weather;
}
