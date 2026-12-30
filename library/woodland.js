import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {applySnowMaterial,winterSky} from './snow-material.js';
import {winterCanopy} from './winter-canopy.js';
import {createSnowfall} from './snowfall.js';

const read=async url=>{const r=await fetch(url);if(!r.ok)throw new Error(`Landscape asset unavailable: ${r.status}`);return r.json();};
const nativePoint=([x,y,z])=>[x,-z,y];

function generator(state){
  return ()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
}
function weatherNoise(){
  const random=generator(38241),data=new Uint8Array(256*256*4);
  for(let i=0;i<data.length;i++)data[i]=random()*256;
  const map=new THREE.DataTexture(data,256,256);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}

// A prefiltered coverage mask for the triangular shoots on the retained
// trees. Stems fork into two ranks of branchlets with combs of side needles.
// The mask follows each shoot's own plane and never rotates to the viewer.
function balsam(){
  const n=256,bytes=new Uint8Array(n*n),random=generator(61);
  function stroke(x,y,X,Y,r,tip,tint){
    const v=X-x,w=Y-y,len=v*v+w*w;
    const x0=Math.max(0,Math.floor(Math.min(x,X)-r-1));
    const y0=Math.max(0,Math.floor(Math.min(y,Y)-r-1));
    const x1=Math.min(n,Math.max(x,X)+r+1);
    const y1=Math.min(n,Math.max(y,Y)+r+1);
    for(let j=y0;j<y1;j++)for(let i=x0;i<x1;i++){
      const t=Math.max(0,Math.min(1,((i-x)*v+(j-y)*w)/len));
      const d=Math.sqrt((i-x-t*v)**2+(j-y-t*w)**2);
      const strength=tint*Math.min(1,r+(tip-r)*t+.5-d);
      const k=i+n*j;
      if(strength>bytes[k])bytes[k]=strength;
    }
  }
  stroke(127,-4,128,253,5.4,.75,203);
  for(const sign of [-1,1])for(let k=0;k<11;k++){
    const y=2+k*20+random()*8;
    const spread=(1-y/282)*(.78+random()*.22);
    const x=128+sign*102*spread,Y=y+43*spread;
    stroke(128,y,x,Y,2.34,.67,226);
    for(let j=0;j<36;j++){
      const t=j/37,xx=128+(x-128)*t,yy=y+(Y-y)*t;
      const s=j%2?1:-1,len=(.81+.37*random())*(15-5*t);
      stroke(xx,yy,xx+sign*(.53-s*.32)*len,yy+(s+.42)*len,
        1.38+random()*.91,.39,158+random()*97);
    }
  }
  const map=new THREE.DataTexture(bytes,n,n,THREE.RedFormat);
  map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}

// Twenty-six sky directions and fourteen finite-disk sunlight directions
// were projected through the original grove, retaining the exact glTF vertex
// order. A separate high resolution field captures shadows on the ground.
const total=1569324, pixels=1536*2048, volume=240*240*96;
const types=['TERRAIN GRAVEL','PAVING','STONE','STONE','STONE','BARK','BARK',
  'EVERGREEN','EVERGREEN','EVERGREEN','BOUGH_SNOW','EVERGREEN','EVERGREEN','EVERGREEN',
  'BIRCH','EVERGREEN','EVERGREEN','EVERGREEN','TERRAIN','STONE','STONE','STONE','TERRAIN BANK','WATER'];
async function readDaylight(){
  const r=await fetch('./assets/walk28/grove-W28.bin');
  if(!r.ok)throw Error('Woodland lighting unavailable');
  const packet=await r.arrayBuffer();
  if(typeof DecompressionStream==='undefined'&&new Uint8Array(packet)[0]===31)return null;
  const data=new Uint8Array(new Uint8Array(packet)[0]===31?
    await new Response(new Blob([packet]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():packet);
  if(data.length!==total+pixels*4+volume+85)throw Error('Incomplete woodland lighting');
  return data;
}

function makeLight(data){
  const surface=total+pixels*4;
  const floor=data?new THREE.DataTexture(data.subarray(total,surface),1536,2048):
                   new THREE.DataTexture(new Uint8Array([152,204,252,216]),1,1);
  const trees=data?new THREE.Data3DTexture(data.subarray(surface,surface+volume),240,240,96):
                   new THREE.Data3DTexture(new Uint8Array([0]),1,1,1);
  trees.format=THREE.RedFormat;
  for(const tex of [floor,trees]){
    tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;
    tex.generateMipmaps=true;tex.needsUpdate=true;
  }
  return {woodlandFloor:{value:floor},reflectionVolume:{value:trees},
          shootMask:{value:balsam()},weatherNoise:{value:weatherNoise()},weatherTime:{value:0},dusk:{value:0}};
}

function prepareSprays(g,seed){
  const p=g.attributes.position.array;
  const uv=new Uint8Array(p.length),random=generator(seed);
  function span(a,b){
    const x=p[a]-p[b],y=p[a+1]-p[b+1],z=p[a+2]-p[b+2];
    return x*x+y*y+z*z;
  }
  function place(i,x,y,key){uv[i]=x;uv[i+1]=y;uv[i+2]=key;}
  // Branch sprays are triangular fans without UVs. Set the widest two sides
  // on either side of the stem. The base spans the shortest of three edges.
  for(let a=0;a<p.length;a+=9){
    const b=a+3,c=a+6;
    const ab=span(a,b),bc=span(b,c),ca=span(c,a),key=random()*256;
    const tip=ab<bc&&ab<ca?c:bc<ca?a:b;
    place(tip,128,255,key);
    place(tip===a?b:tip===b?c:a,0,0,key);
    place(tip===a?c:tip===b?a:b,255,0,key);
  }
  g.setAttribute('sprig',new THREE.BufferAttribute(uv,3,true));
}

function illuminate(exterior,data,uniforms){
  let offset=0,rock=total+pixels*4+volume;
  for(let i=0;i<types.length;i++){
    const node=exterior.getObjectByName('CARRIAGE_LANDSCAPE_BATCH_'+String(i).padStart(3,'0'));
    if(!node?.isMesh)throw Error('Woodland geometry changed at batch '+i);
    const g=node.geometry, n=g.attributes.position.count;
    const lightSamples=data?data.subarray(offset,offset+n):new Uint8Array(n).fill(0xba);
    g.setAttribute('lightSample',new THREE.BufferAttribute(lightSamples,1));
    if(types[i]==='EVERGREEN'||types[i]==='BOUGH_SNOW'){
      // The original pine sprays share some corners. Expand after attaching
      // the bake so each triangle keeps its own stem, tip and random key.
      node.geometry=g.index?g.toNonIndexed():g;
      prepareSprays(node.geometry,1042+i*13);
      // Blend cut edges over the sky and opaque terrain, before falling snow.
      node.renderOrder=types[i]==='BOUGH_SNOW'?902:901;
    }
    if(data&&i>=19&&i<=21){
      // The native 21-vertex bank stones need a little seat in the snow.
      const p=g.attributes.position.array;
      for(let k=0;k<n;k+=21){
        const seat=data[rock++]*.001;
        for(let j=k;j<k+21;j++)p[j*3+1]-=seat;
      }
      g.computeBoundingSphere();
    }
    applySnowMaterial(node.material,uniforms,types[i]);
    offset+=n;
  }
  if(offset!==total)throw Error('Unexpected woodland vertex count');
}

export async function createWoodland(scene,release,roomBase){
  const base='./assets/carriage-v18/landscape/';
  const [environment,roomEnvironment,surfaces,gltf,data,specimens]=await Promise.all([
    read(base+'environment-manifest-v15.json'),read(roomBase+'environment-manifest-v15.json'),
    read(base+'runtime-surfaces-v15.json'),loadGrove(base),
    readDaylight().catch(e=>{console.warn('Using diffuse winter sky.',e);return null;}),
    fetch('./assets/walk28/grove-Wtrees.bin').then(r=>r.ok?r.arrayBuffer():null).catch(()=>null)
  ]);
  if(surfaces.sourceSha256!==release.landscapeSourceSha256)throw new Error('Landscape source does not match the room release');
  const exterior=gltf.scene;
  const uniforms=makeLight(data);
  illuminate(exterior,data,uniforms);
  exterior.add(winterSky(uniforms));
  scene.add(exterior);
  const fog=environment.fogSuggestion;
  scene.background=new THREE.Color(fog?.color||0xa8b4bc);
  scene.fog=new THREE.Fog(fog?.color||0xa8b4bc,fog?.near??14,fog?.far??65);
  const roofs=roomEnvironment.roofShelter.groups.flatMap(group=>group.parts.flatMap(part=>part.upwardTrianglesGltf.map(t=>t.map(nativePoint))));
  const terrain=[];
  for(const surface of Object.values(surfaces.surfaces)){
    const vertices=surface.verticesGltf.map(nativePoint);
    for(const indices of surface.triangles)terrain.push(indices.map(i=>vertices[i]));
  }
  const snowfall=createSnowfall(scene,roofs,terrain);
  winterCanopy(exterior,uniforms,snowfall.groundHeight,generator(7828),specimens);
  return {
    surfaces,exterior,
    setDusk(t){uniforms.dusk.value=t;snowfall.setDusk?.(t);},
    update(dt,time){snowfall.update(dt,time);uniforms.weatherTime.value=time;}
  };
}
// Rebuild compact outdoor geometry in memory. The native index order and
// embedded foliage textures stay intact. Position error is below 0.25 mm/axis.
async function loadGrove(base){
  const url=base+'carriage-landscape-v15.gltf';
  if(typeof DecompressionStream==='undefined')return new GLTFLoader().loadAsync(url);
  const source=await read(url),roles={};
  for(const mesh of source.meshes)for(const part of mesh.primitives)
    for(const [type,k] of Object.entries(part.attributes))roles[source.accessors[k].bufferView]=type;
  const urls=[];
  try{
    await Promise.all(source.buffers.map(async (buf,i)=>{
      const result=await fetch('./assets/walk28/grove-'+i+'.bin');
      if(!result.ok)throw Error('Missing woodland geometry');
      const packet=await result.arrayBuffer();
      const packed=new Uint8Array(packet)[0]===31;
      const unpacked=packed?await new Response(new Blob([packet]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():packet;
      if(unpacked.byteLength!==buf.byteLength)throw Error('Incomplete woodland buffer');
      const bytes=new Uint8Array(unpacked),data=bytes.slice();
      for(const a of source.accessors){
        const view=source.bufferViews[a.bufferView];
        if(view.buffer!==i)continue;
        const start=view.byteOffset,n=a.count,width=view.byteLength/n;
        for(let j=0;j<width;j++)for(let k=0;k<n;k++)data[start+k*width+j]=bytes[start+j*n+k];
        if(a.type==='SCALAR'){
          const ix=width===2?new Uint16Array(data.buffer,start,n):new Uint32Array(data.buffer,start,n);
          for(let k=1;k<n;k++)ix[k]+=ix[k-1];
        }else{
          const role=roles[a.bufferView],scale=role==='POSITION'?2048:role==='TEXCOORD_0'?4096:256;
          const dims=width/4,delta=new Int32Array(data.buffer,start,n*dims),q=new Float32Array(data.buffer,start,n*dims);
          for(let j=0;j<dims;j++){
            let v=0;
            for(let k=j;k<delta.length;k+=dims){v+=delta[k];q[k]=v/scale;}
          }
        }
      }
      buf.uri=URL.createObjectURL(new Blob([data]));urls.push(buf.uri);
    }));
    return await new GLTFLoader().parseAsync(source,'');
  }catch(error){
    console.warn('Using original woodland mesh.',error);
    return new GLTFLoader().loadAsync(url);
  }finally{for(const uri of urls)URL.revokeObjectURL(uri);}
}
