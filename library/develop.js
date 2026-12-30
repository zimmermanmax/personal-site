import * as THREE from 'three';

// 33³ display swatches from the finished Blender scene. The logarithmic
// input has finely spaced knots near black and extends to 64 in scene light.
// The output already includes the display transfer function.
const order=33;
export const grade={value:null};
export async function readGrade(){
 try{
  const response=await fetch('./assets/light31/agx.bin');
  if(!response.ok)throw Error('No viewing transform');
  const bytes=new Uint8Array(await response.arrayBuffer());
  const raw=bytes[0]===31&&bytes[1]===139?new Uint8Array(await new Response(
    new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()):bytes;
  if(raw.length!==order**3*3)throw Error('Incomplete viewing transform');
  const data=new Uint8Array(order**3*4);
  for(let i=0,j=0;i<data.length;i+=4){
    data[i]=raw[j++];data[i+1]=raw[j++];data[i+2]=raw[j++];data[i+3]=255;
  }
  const cube=new THREE.Data3DTexture(data,order,order,order);
  cube.magFilter=cube.minFilter=THREE.LinearFilter;
  cube.generateMipmaps=false;cube.needsUpdate=true;
  grade.value=cube;
 }catch{ /* Use the renderer's built-in view transform. */ }
}

export function display(source,uniforms){
 uniforms.sceneGrade=grade;
 // Resolve only the last full-screen pass. Keep all material samples,
 // transmission, reflections and history in the original linear space.
 if(!grade.value)return source;
 const start=source.lastIndexOf('#include <tonemapping_fragment>');
 const end=source.lastIndexOf('#include <colorspace_fragment>');
 if(start<0||end<start)return source;
 return 'uniform highp sampler3D sceneGrade;\n'+source.slice(0,start)+`
  vec3 radiance=max(gl_FragColor.rgb,vec3(0.));
  vec3 uvw=(log2(1.+radiance*1.22*2048.)*(32./17.)+.5)/33.;
  gl_FragColor.rgb=texture(sceneGrade,uvw).rgb;
 `+source.slice(end+'#include <colorspace_fragment>'.length);
}
