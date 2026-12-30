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

// Four independent sprays share a mipmapped RGBA texture. A winding
// central rib supports staggered fans of needles. The spaces between
// fans remain large enough to survive the mip levels used on a walk.
function balsam(){
  const n=256,bytes=new Uint8Array(n*n*4),random=generator(61);
  for(let channel=0;channel<4;channel++){
    function stroke(x,y,X,Y,r,tip,tint){
      const v=X-x,w=Y-y,len=v*v+w*w||1;
      const x0=Math.max(0,Math.floor(Math.min(x,X)-r-1));
      const y0=Math.max(0,Math.floor(Math.min(y,Y)-r-1));
      const x1=Math.min(n,Math.max(x,X)+r+1);
      const y1=Math.min(n,Math.max(y,Y)+r+1);
      for(let j=y0;j<y1;j++)for(let i=x0;i<x1;i++){
        const t=Math.max(0,Math.min(1,((i-x)*v+(j-y)*w)/len));
        const d=Math.sqrt((i-x-t*v)**2+(j-y-t*w)**2);
        const strength=tint*Math.min(1,r+(tip-r)*t+.5-d);
        const k=(i+n*j)*4+channel;
        if(strength>bytes[k])bytes[k]=strength;
      }
    }
    const bend=6+12*random(),phase=6*random();
    const axis=y=>128+bend*Math.sin(y*.032+phase)*(1-y/n);
    for(let y=0;y<248;y+=8){
      const r=5.5-y*.017;
      stroke(axis(y),y,axis(y+8),y+8,r,r-.16,250);
    }
    for(const sign of [-1,1]){
      let y=8+21*random();
      while(y<231){
        const x=axis(y),scale=1-y/n;
        const height=(.17+.29*random())*scale*110+5;
        const Y=y+height,X=axis(Y)+sign*(.67+.31*random())*(1-Y/n)*124;
        const dx=X-x;
        // Taper each bough in two arcs and fan the needles out from
        // both sides of its centre line, with a slight forward sweep.
        const cx=x+dx*.51,cy=y+height*.34;
        stroke(x,y,cx,cy,3.2,2.3,234);
        stroke(cx,cy,X,Y,2.3,.66,224);
        const count=Math.floor(14+scale*25);
        for(let j=0;j<count;j++){
          const t=(j+.5)/count;
          const xx=x+t*dx,yy=y+height*(t*.68+.32*t*t);
          const side=j%2?1:-1;
          const len=(.72+.47*random())*(.45+.66*scale)*(20.-7*t);
          const up=side*(.58+.3*random())+.33;
          stroke(xx,yy,xx+sign*(.61-.28*side)*len,yy+up*len,
                 1.63+random()*.92,.32+random()*.44,171+random()*83);
        }
        y+=18+scale*(21+20*random());
      }
    }
  }
  const map=new THREE.DataTexture(bytes,n,n,THREE.RGBAFormat);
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

function prepareSprays(g,seed,foliage){
  const p=g.attributes.position.array,parts=g.attributes.sourcePart?.array;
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
    const l=tip===a?b:tip===b?c:a,r=tip===a?c:tip===b?a:b;
    if(foliage&&(!parts||(parts[a/3]>=2&&parts[a/3]<=4))){
      // Give the fronds a little room to fork beyond the original
      // straight sides. The base remains centred on the supporting twig.
      const spread=1.39+key*.00052;
      const lean=(key%19-9)*.083,reach=.86+(key%29)*.014;
      for(let j=0;j<3;j++){
        const u=p[l+j],v=p[r+j],mid=.5*(u+v),w=.5*(v-u);
        const stem=p[tip+j]-mid;
        p[l+j]=mid-spread*w-.055*stem;
        p[r+j]=mid+spread*w-.055*stem;
        p[tip+j]=mid+reach*stem+lean*w;
      }
    }
    place(tip,128,255,key);place(l,0,0,key);place(r,255,0,key);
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
      prepareSprays(node.geometry,1042+i*13,types[i]==='EVERGREEN');
      // Blend cut edges over the sky and opaque terrain, before falling snow.
      // Fractional-coverage needles still write depth. A tie is broken
      // by the material ID, which follows texture delivery order. Draw
      // each native batch in a fixed order, below its frosting.
      node.renderOrder=types[i]==='BOUGH_SNOW'?902:901+i/32;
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
    // Thin twigs resolve over the sky and ground, before pine sprays.
    // The dusted and bare limbs have different textures. Their
    // decoding order must never decide which branch receives partial
    // edge coverage on top of the winter sky.
    if(types[i]==='BARK')node.renderOrder=i===6?900.25:900.375;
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
  winterCanopy(exterior,uniforms,snowfall.groundHeight,generator(7828),specimens,prepareSprays);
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
