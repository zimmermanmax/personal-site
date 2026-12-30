const press55=new Set(["covers","f19","f21","f22","f25","f28","f31","f33","f37","f4","f42","f46","f48","f56","f57","f65","f67","f7","f70","f71","f73","f74","f76","f9","r0","r1","r10","r11","r12","r14","r16","r17","r19","r21","r28","r30","r31","r33","r36","r37","r4","r40","r41","r42","r43","r5","r6","reverse"]);
const press48=new Set(["covers","f0","f1","f10","f11","f12","f13","f14","f15","f16","f17","f18","f2","f20","f21","f23","f24","f25","f26","f27","f28","f29","f3","f30","f31","f32","f33","f34","f35","f36","f38","f39","f4","f40","f41","f42","f43","f45","f46","f47","f48","f49","f5","f50","f51","f52","f53","f54","f55","f56","f57","f59","f6","f60","f62","f63","f64","f65","f66","f67","f68","f69","f7","f70","f71","f72","f73","f76","f77","f8","f9","r0","r1","r10","r11","r12","r14","r15","r16","r17","r18","r20","r21","r22","r23","r24","r25","r26","r27","r28","r29","r3","r30","r31","r32","r35","r36","r37","r38","r39","r41","r5","r6","r7","r8","r9","reverse"]);
const press43=new Set(["covers","f16","f21","f23","f24","f27","f32","f33","f37","f39","f4","f40","f42","f45","f47","f5","f50","f52","f53","f57","f59","f60","f62","f64","f66","f67","f68","f69","f7","f70","f71","f72","f73","f75","f76","f9","r17","r19","r21","r24","r26","r27","r3","r32","r33","r34","r35","r37","r6","r8","r9","reverse"]);
const newEditions=new Set(["covers","f0","f1","f10","f12","f13","f14","f15","f16","f17","f18","f19","f2","f20","f21","f22","f23","f24","f26","f27","f28","f29","f3","f31","f32","f34","f35","f36","f37","f38","f39","f4","f40","f41","f43","f44","f45","f46","f48","f49","f5","f50","f52","f54","f55","f58","f59","f6","f61","f62","f63","f64","f65","f66","f69","f7","f70","f71","f72","f73","f74","f75","f76","f77","f78","f8","f9","r0","r1","r10","r11","r13","r14","r15","r16","r17","r2","r20","r21","r22","r23","r24","r25","r26","r29","r3","r30","r31","r32","r35","r36","r37","r38","r39","r4","r40","r41","r42","r43","r5","r6","r7","r8","r9","reverse"]);
const reissuedJackets=new Set(["covers","f10","f13","f14","f15","f19","f20","f22","f24","f25","f29","f3","f30","f31","f33","f35","f36","f38","f39","f4","f41","f43","f45","f46","f47","f48","f49","f51","f53","f55","f56","f57","f58","f6","f60","f61","f62","f63","f64","f7","f73","f76","f77","r1","r10","r12","r13","r14","r16","r18","r19","r2","r23","r25","r26","r27","r28","r30","r34","r35","r36","r37","r39","r4","r7","r9","reverse"]);
const engravedPrints=new Set(["covers","f0","f11","f12","f13","f19","f2","f32","f5","f51","f58","f67","f68","f69","f7","f70","f71","f74","f75","f78","r18","r26","r29","r33","r4","r40","r42","r43","r44","reverse"]);
const resetSpines=new Set(["s0","s1","s10","s12","s13","s14","s15","s16","s17","s18","s19","s2","s20","s21","s22","s23","s24","s25","s27","s28","s29","s3","s30","s31","s32","s33","s34","s35","s36","s37","s38","s39","s4","s5","s6","s7","s8","s9","spines"]);
// The catalogue stays untouched. Measured poses and the set-back of every piece
// come from the held library scene. Paint is indexed by ID, never by title.
import * as THREE from 'three';
import { enrich, caseAttributes, jacketGeometry, profile, roomMarks56, heldMark56 } from './binding-tools.js';
import { PRESS, DESK_UV } from './binding-index.js';

const ASSETS='./assets/bindings-v28/';
const ORIGINAL='./assets/book-realism-v25/shelf/';
const LOADER=new THREE.TextureLoader();
const loaded=new Map();
export const lowMemory=typeof matchMedia==='function' && (matchMedia('(max-width: 760px)').matches || navigator.deviceMemory<=4);
const up=new THREE.Vector3(0,1,0);
const west=new THREE.Quaternion().setFromAxisAngle(up,-Math.PI/2);
const identity=new THREE.Quaternion();
const white=new THREE.Color(1,1,1);
// A title shares its sheet with five neighbours. Refresh only
// the sheets whose lettering changed with the contributor audit.
const updatedPress=new Set(["covers","f1","f12","f13","f16","f20","f22","f26","f27","f3","f30","f32","f33","f35","f36","f37","f39","f40","f41","f43","f44","f46","f48","f49","f51","f54","f55","f56","f57","f58","f59","f6","f60","f61","f62","f63","f65","f71","f74","f77","f9","r0","r1","r11","r13","r16","r19","r2","r20","r21","r23","r24","r25","r29","r3","r30","r31","r32","r34","r36","r42","r6","r9","reverse"]);
const correctedJackets=new Set(["covers","f11","f24","f26","f36","f37","f4","f40","f41","f45","f49","f5","f50","f52","f56","f6","f63","f73","r1","r10","r16","r19","r22","r27","r29","r35","r6","r7","reverse"]);
const correctedSpines=new Set(["s0","s11","s12","s14","s16","s17","s18","s19","s2","s20","s21","s22","s23","s24","s25","s26","s27","s28","s29","s3","s30","s35","s36","s37","s38","s39","s4","s5","s6","s7","s8","spines"]);
export const printVersion=name=>press55.has(name)?55:press48.has(name)?48:press43.has(name)?43:newEditions.has(name)?40:reissuedJackets.has(name)?38:engravedPrints.has(name)?37:correctedJackets.has(name)?35:updatedPress.has(name)?34:33;
function pressURL(name){
  if(name==='reverse'||/^r[0-9]+$/.test(name))return './assets/reverses-v33/'+name+'.webp?v='+printVersion(name);
  if(name==='covers'||/^f[0-9]+$/.test(name))return './assets/bindings-v33/'+name+'.webp?v='+printVersion(name);
  if(name==='desk')return './assets/bindings-v29/desk.webp?v=29';
  return ASSETS+name+'.webp?v='+(name==='s32'||name==='spines'?48:resetSpines.has(name)?36:correctedSpines.has(name)?35:name==='stamps'?'28b':28);
}

export function stock(id){
  const [hex,rise,setback,finish,spine,fore,rear]=PRESS[id];
  return {color:'#'+hex,rise:rise*.000001,setback:setback*.000001,finish,spine,fore,rear};
}
export function shelfItem(s,book){
  const print=stock(s.bookId),p=s.p.slice();
  if(s.wall==='West')p[0]+=print.setback;
  if(s.wall==='South')p[2]-=print.setback;
  const pose=s.access==='desk'?new THREE.Quaternion().fromArray(s.rotationGltf).normalize():s.wall==='West'?west:identity;
  return {...s,book,print,pose,p};
}
function loadSheet(name,fallback){
  if(loaded.has(name))return loaded.get(name);
  const request=LOADER.loadAsync(pressURL(name)).catch(error=>{
    if(fallback)return LOADER.loadAsync(fallback);
    throw error;
  }).then(t=>{
    if(lowMemory&&name!=='art2'){
      const c=document.createElement('canvas');
      c.width=Math.ceil(t.image.width/2);c.height=Math.ceil(t.image.height/2);
      const ctx=c.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(t.image,0,0,c.width,c.height);
      t.image=c;t.needsUpdate=true;
    }
    if(name==='spines')roomMarks56(t,lowMemory);
    t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=lowMemory?4:8;
    return t;
  });
  loaded.set(name,request);
  return request;
}
function rect(x,y,w,h,g,W,H){return [(x+g)/W,1-(y+h-g)/H,(w-g*2)/W,(h-g*2)/H];}
function preview(role,n){
  if(role==='reverse'||role==='priorMark')return rect(n%16*84,Math.floor(n/16)*118,84,role==='reverse'?118:84,3,1344,2006);
  if(role==='spines'){
    if(n<960)return rect(n%60*60,Math.floor(n/60)*256,60,256,3,4080,4096);
    n-=960;return rect(3600+n%4*120,Math.floor(n/4)*1024,120,1024,4,4080,4096);
  }
  if(role==='covers')return rect(n%24*80,Math.floor(n/24)*115,80,115,3,1920,2304);
  return rect(n%16*84,Math.floor(n/16)*84,84,84,3,1344,1428);
}
// Small sheets are available as soon as the room is ready. Only the current
// title needs the larger plate. Crop to the requested tile before GPU upload.
export async function detailTile(role,index,high){
  let image,box;
  if(high&&role==='reverse'){
    const sheet=Math.floor(index/6),cell=index%6;
    image=await new THREE.ImageLoader().loadAsync(pressURL('r'+sheet));
    box=[cell%3*680+4,Math.floor(cell/3)*982+4,672,974];
  }else if(high&&role!=='stamps'){
    const spine=role==='spines',count=spine?24:6,cols=spine?12:3,w=spine?106:680,h=spine?658:982;
    const sheet=Math.floor(index/count),cell=index%count,g=spine?3:4;
    image=await new THREE.ImageLoader().loadAsync(pressURL((spine?'s':'f')+sheet));
    box=[cell%cols*w+g,Math.floor(cell/cols)*h+g,w-2*g,h-2*g];
  }else{
    image=(await loadSheet(role)).image;
    const [u,v,w,h]=preview(role,index);
    box=[u*image.width,(1-v-h)*image.height,w*image.width,h*image.height];
  }
  const canvas=document.createElement('canvas');
  canvas.width=Math.round(box[2]);canvas.height=Math.round(box[3]);
  canvas.getContext('2d').drawImage(image,...box,0,0,canvas.width,canvas.height);
  if(high&&role==='spines')heldMark56(canvas,index);
  return canvas;
}
function pressMaterial(map,spine,plate=false){
  const mat=new THREE.MeshStandardMaterial({map,roughness:spine?.72:.8,vertexColors:spine,
    polygonOffset:!spine,polygonOffsetFactor:spine?0:-1,polygonOffsetUnits:spine?0:-1});
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec4 pressRect; attribute float pressFinish; varying float vFinish;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
      vFinish=abs(pressFinish);
      #ifdef USE_MAP
        vMapUv=pressRect.xy+uv*pressRect.zw;
      #endif`);
    if(spine)shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      if(pressFinish<0.) transformed=vec3(0.);`);
    shader.fragmentShader='varying float vFinish;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=vFinish;
      // Fine pale lettering takes the light differently from the case cloth.
      roughnessFactor-=.12*smoothstep(.40,.82,dot(diffuseColor.rgb,vec3(.213,.715,.072))); `);
  };
  mat.customProgramCacheKey=()=>spine?'folded-press-28':'board-press-28';
  return enrich(mat,{spine,plate});
}
export function finishRoughness(finish){return [.6,.72,.83,.555][finish];}
function instancePrint(g,records){
  const uv=new Float32Array(records.length*4),rough=new Float32Array(records.length);
  records.forEach(({rect,finish},i)=>{uv.set(rect,i*4);rough[i]=finishRoughness(finish);});
  caseAttributes(g,records);
  g.setAttribute('pressRect',new THREE.InstancedBufferAttribute(uv,4));
  g.setAttribute('pressFinish',new THREE.InstancedBufferAttribute(rough,1));
}
// Normalized spine, +Z facing outward. The two steep lateral folds and the
// rolled head and tail terminate inside the original case. One geometry serves
// the full catalogue with a different rise and printed surface for each copy.
export function foldedSpine(fine=false){
  const xs=fine?[0,.008,.019,.036,.047,.063,.094,.15,.237,.36]:[0,.024,.05,.105,.27];
  const ys=fine?[0,.0007,.0016,.003,.0055,.0085,.013,.024,.04,.13]:[0,.004,.016];
  const us=[...xs,.5,...xs.slice().reverse().map(x=>1-x)];
  const vs=[...ys,...ys.slice().reverse().map(y=>1-y)];
  const positions=[],colors=[],faces=[],uv=[];
  for(const v of vs)for(const u of us){
    const s=Math.min(u,1-u),e=Math.min(v,1-v);
    const arch=Math.pow(Math.max(0,4*u*(1-u)),.81);
    const turn=Math.sqrt(Math.max(0,1-Math.pow(Math.max(0,1-s/.06),2)));
    const roll=Math.sqrt(Math.max(0,1-Math.pow(Math.max(0,1-e/.004),2)));
    const groove=Math.exp(-Math.pow((s-.05)/.016,2));
    const lip=.088*Math.exp(-Math.pow((e-.005)/.002,2));
    const crown=roll*(.655*arch+turn*(.345+lip)-.123*groove);
    const fall=(.48+.52*Math.min(1,e/.014))*(1-.16*groove)*(.27+.73*Math.pow(Math.min(1,s/.105),.58));
    const n=positions.length/3;
    positions.push(u-.5,v-.5,crown);uv.push(u,v);colors.push(fall,fall,fall);
    if(u>0&&v>0)faces.push(n-us.length-1,n-us.length,n,n-us.length-1,n,n-1);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(faces);g.computeVertexNormals();return g;
}
export function crownHeight(print){return print.rise+[.00068,.00091,.00124,.00134][print.finish];}
export function createSpines(items){
  const g=foldedSpine(),spec=items.map(s=>({s,rect:preview('spines',s.print.spine),finish:s.print.finish}));
  instancePrint(g,spec);
  const material=pressMaterial(null,true),spines=new THREE.InstancedMesh(g,material,items.length);
  spines.name='Individual pressed spines';
  const m=new THREE.Matrix4(),normal=new THREE.Quaternion().setFromAxisAngle(up,Math.PI);
  const p=new THREE.Vector3(),scale=new THREE.Vector3(),q=new THREE.Quaternion();
  items.forEach((s,i)=>{
    q.copy(s.pose).multiply(normal);
    p.set(0,0,-s.depth/2+.000205).applyQuaternion(s.pose).add(new THREE.Vector3().fromArray(s.p));
    scale.set(s.width-.00017,s.height-.000055,s.print.rise+(profile(s)[1]+profile(s)[3])*.000001);
    spines.setMatrixAt(i,m.compose(p,q,scale));spines.setColorAt(i,new THREE.Color(s.print.color));
  });
  const ready=loadSheet('spines').then(map=>{
    material.map=map;material.needsUpdate=true;
    for(let i=0;i<items.length;i++)spines.setColorAt(i,white);
    spines.instanceColor.needsUpdate=true;
  }).catch(error=>console.warn('Spine print unavailable. Binding colours retained.',error));
  return {spines,ready};
}
// Only exposed ends have enlarged front art. The near row already owns the
// texture. Keep the exact board transform and room shader through the swap.
const retainedFronts=new WeakMap();
export function closeJacket(s,plate,rect){
  const old=retainedFronts.get(s);
  if(!old)return null;
  const g=jacketGeometry();
  // The temporary board updates its own contact. Never add references to
  // a permanent book slot when its close row may be removed at any time.
  instancePrint(g,[{s:{...s,shadeRefs:[]},front:true,stamp:false,rect,finish:s.print.finish}]);
  const mesh=new THREE.InstancedMesh(g,pressMaterial(plate,false,true),1);
  mesh.name='Close jacket | '+s.bookId;mesh.receiveShadow=true;
  mesh.setMatrixAt(0,old.matrix);mesh.computeBoundingSphere();mesh.visible=false;
  const home=new THREE.Matrix4(),m=new THREE.Matrix4();
  function placeOriginal(park){
    m.copy(home);
    if(park)m.elements[13]-=200;
    old.mesh.setMatrixAt(old.index,m);old.mesh.instanceMatrix.needsUpdate=true;
  }
  return {mesh,align(delta){
    home.multiplyMatrices(delta,old.matrix);
    if(mesh.visible)placeOriginal(true);
  },update(held,contact){
    const show=held!==s.index;
    // hold() restores its previous transforms before invoking this method,
    // then snapshots the new selection. It must see the regular board there.
    if(show!==mesh.visible){placeOriginal(show);mesh.visible=show;}
    g.attributes.bindingContact.setXYZW(0,...contact);
    g.attributes.bindingContact.needsUpdate=true;
  },dispose(){
    if(mesh.visible)placeOriginal(false);
    mesh.removeFromParent();g.dispose();mesh.material.dispose();mesh.dispose();
  }};
}

export function createFaces(scene,items,spineReady){
  const batches=[],byId=new Map(items.map(s=>[s.bookId,s]));
  function batch(name,map,records){
    if(!records.length)return;
    const g=jacketGeometry(),rest=[],material=pressMaterial(map,false,records.every(({s})=>s.access==='desk'));
    instancePrint(g,records);
    const mesh=new THREE.InstancedMesh(g,material,records.length);
    mesh.name=name;mesh.receiveShadow=true;
    const board=new THREE.Object3D(),rotate=new THREE.Quaternion();
    records.forEach(({s,front,stamp},index)=>{
      const sign=front?-1:1;
      // Three local X is the stack, Y the head, -Z the spine.
      board.position.set(sign*(s.width/2-.000014),0,0).applyQuaternion(s.pose);
      board.position.add(new THREE.Vector3().fromArray(s.p));
      board.quaternion.copy(s.pose).multiply(rotate.setFromAxisAngle(up,sign*Math.PI/2));
      if(!front)board.rotateZ(Math.PI);
      board.scale.set(s.depth,s.height,1);
      board.updateMatrix();mesh.setMatrixAt(index,board.matrix);
      const matrix=board.matrix.clone();
      rest.push({bookId:s.bookId,index,matrix});
      if(front&&!stamp&&s.access!=='desk')retainedFronts.set(s,{mesh,index,matrix});
    });
    mesh.computeBoundingSphere();scene.add(mesh);batches.push({mesh,rest});
  }
  const originals=fetch(ORIGINAL+'manifest.json').then(r=>{
    if(!r.ok)throw new Error('Original face manifest unavailable');
    return r.json();
  }).then(manifest=>Promise.all(manifest.pages.map(async(page,j)=>{
    const pageFaces=manifest.faces.filter(f=>f.page===j&&byId.has(f.bookId));
    let largeDesk=null;
    if(!lowMemory&&page.scope==='desk'&&pageFaces.every(f=>DESK_UV[f.bookId+'/'+f.role])){
      largeDesk=await loadSheet('desk').catch(()=>null);
    }
    const records=pageFaces.map(f=>{
      const s=byId.get(f.bookId);
      return {s,rect:largeDesk?DESK_UV[f.bookId+'/'+f.role]:f.uv,front:f.role==='front',finish:s.print.finish,stamp:false};
    });
    batch('Book front and back faces '+j,largeDesk||await loadSheet('art'+j,ORIGINAL+page.file),records);
  })));
  async function decorative(front){
    // The reverse sheet includes untouched thumbnail slots for the 18 older
    // marks. The existing stamps sheet remains a fallback if this request fails.
    if(!front){
      const reverse=await loadSheet('reverse').catch(()=>null);
      if(reverse){
        const records=items.filter(s=>s.print.rear>=0).map(s=>({
          // The existing ornaments occupy 26 mm. The illustrated reverses
          // use the entire back, including the foot and ISBN block.
          s,rect:preview(s.print.fore>=0?'reverse':'priorMark',s.print.rear),front,finish:s.print.finish,stamp:s.print.fore<0
        }));
        batch('Illustrative rear ornaments',reverse,records);
        return;
      }
    }
    const key=front?'fore':'rear',role=front?'covers':'stamps';
    const records=items.filter(s=>s.print[key]>=0).map(s=>({s,rect:preview(role,s.print[key]),front,finish:s.print.finish,stamp:true}));
    batch(front?'Illustrative title boards':'Illustrative rear ornaments',await loadSheet(role),records);
  }
  const ready=Promise.allSettled([spineReady,originals,decorative(true),decorative(false)]).then(results=>{
    for(const r of results)if(r.status==='rejected')console.warn('Some book faces could not be loaded.',r.reason);
  });
  return {ready,batches,update(delta,ids){
    const transform=new THREE.Matrix4();
    for(const {mesh,rest} of batches){
      let changed=false;
      for(const r of rest)if(ids.has(r.bookId)){
        mesh.setMatrixAt(r.index,transform.multiplyMatrices(delta,r.matrix));changed=true;
      }
      if(changed){mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();}
    }
  }};
}

// On the shelf and in the hand, a line of paper grain continues around both
// corners. Use the same gathering count as the held mesh, then fade the
// seams by projected size before they can break up into moving bands.
export function signatures(material,held=false){
  const base=material.onBeforeCompile;
  material.onBeforeCompile=(shader,renderer)=>{
    if(!held)base.call(material,shader,renderer);
    const pass='varying vec4 vLeaf; varying vec2 vCut;\n';
    shader.vertexShader=pass+shader.vertexShader;
    if(held)shader.vertexShader='attribute vec4 paperDetail; attribute vec2 paperGrain;\n'+shader.vertexShader;
    if(!held)shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
      // The shelf retains its original primitive count. The local derivative
      // adjusts the normal before the non-uniform book dimensions are applied.
      float bookQ=2.*position.x,bookQ2=bookQ*bookQ,bookQ4=bookQ2*bookQ2;
      float edge8=bookQ4*bookQ4;
      float trimLean=(paperPhase.x-.5)*.000104;
      float trimSkew=(paperPhase.y-.5)*.000071;
      float trimLift=.000069+.000016*paperPhase.y;
      float edgeSign=sign(position.y);
      float slopeY=(edgeSign*(trimLean-.00080*bookQ4*bookQ2*bookQ)+trimSkew)*2.;
      float slopeZ=(2.*bookQ*paperPhase.z-.000976*bookQ4*bookQ2*bookQ+trimLean+uv.x*.000080-.000040)*2.;
      objectNormal.x-=objectNormal.y*slopeY/paperSpec.y+objectNormal.z*slopeZ/paperSpec.z;`);
    const insert=held?'vLeaf=paperDetail; vCut=paperGrain;':`
      float trimY=edgeSign*(.83*trimLift-.000100*edge8+trimLean*bookQ)+trimSkew*bookQ;
      float trimZ=-(1.-bookQ2)*paperPhase.z+trimLift-.000122*edge8+bookQ*(trimLean+(uv.x-.5)*.000080);
      transformed.y+=trimY/paperSpec.y;
      transformed.z+=(position.z>0.?trimZ:-.00112)/paperSpec.z;
      vec2 trim=paperSpec.xz;
      float gatherings=max(1.,floor(.5+trim.x/(.00213+paperPhase.y*.00132)));
      float leafStack=position.x;
      vLeaf=vec4(paperPhase.y,leafStack,gatherings,uv.x);
      vCut=paperPhase.xw;
      vec2 pathUV=vec2(dot(uv,vec2(paperSpec.y,trim.y))/.12,leafStack*trim.x/.064)+paperPhase.xy;
      pathUV.x+=fract(trim.y*5.178);
      #ifdef USE_MAP
        vMapUv=pathUV;
      #endif
      #ifdef USE_NORMALMAP
        vNormalMapUv=pathUV;
      #endif
      #ifdef USE_ROUGHNESSMAP
        vRoughnessMapUv=pathUV;
      #endif`;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+insert);
    shader.fragmentShader=pass+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      // Paper frequencies are evaluated in their original sheet space.
      // Fade a signal before the pixel footprint reaches half a period.
      float leafX=vLeaf.y+.5;
      float foldTravel=leafX*vLeaf.z;
      float footprint=fwidth(foldTravel);
      float foldStrength=1.-smoothstep(.125,.5,footprint);
      float halfStep=min(.22,.5*footprint);
      float pathOffset=6.283185*vLeaf.x;
      #ifdef USE_MAP
        pathOffset+=vMapUv.x*.97;
      #endif
      float driftCut=sin(3.097*foldTravel+pathOffset);
      float gathering=abs(fract(foldTravel+.075*driftCut+.5)-.5);
      float crease=(1.-smoothstep(.008,.092+halfStep,gathering))*foldStrength*.14/(.14+halfStep);
      float swell=cos(6.283185*foldTravel)*foldStrength;
      float leafTravel=leafX*vCut.y+.185*sin(4.71239*foldTravel+vCut.x*6.283185);
      float fibres=1.-smoothstep(.11,.48,fwidth(leafTravel));
      float fineCut=cos(6.283185*leafTravel)*fibres;
      float layers=.228218*leafTravel+.21327*sin(1.74*foldTravel+pathOffset)+.42813*driftCut;
      float edgeClarity=1.-smoothstep(.095,.43,max(fwidth(leafTravel)*.228218,fwidth(layers)));
      float leafLight=.5+.5*cos(6.283185*layers);
      float bundles=(leafLight*leafLight-.375)*edgeClarity;
      float fibreVariation=clamp((diffuseColor.g-.730)*4.,-.39,.39);
      float contact=smoothstep(.39,.50,abs(vLeaf.y));
      float topDust=smoothstep(.9968,1.,vLeaf.w)*(.35+.65*vLeaf.x);
      float faded=clamp(.72*vLeaf.x+.28*vCut.x,0.,1.);
      float leafBody=sin(2.31*foldTravel+5.*vCut.x)*(1.-smoothstep(.27,1.,footprint));
      diffuseColor.rgb*=mix(vec3(1.012,1.,.981),vec3(.926,.814,.675),faded);
      diffuseColor.rgb*=1.-vec3(.038,.067,.102)*topDust;
      diffuseColor.rgb*=1.-.124*crease-.021*swell-.26*contact-.088*fineCut+.018*leafBody;
      diffuseColor.rgb*=1.-.178*bundles*(1.+.80*fibreVariation)+.26*fibreVariation*foldStrength;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      #ifdef USE_NORMALMAP_TANGENTSPACE
        // The paper texture's second tangent follows the thickness axis.
        float foldSlope=sin(6.283185*foldTravel)*foldStrength*${held?'.018':'.118'};
        float cutSlope=.063*sin(6.283185*leafTravel)*fibres+.038*sin(6.283185*layers)*edgeClarity;
        normal=normalize(normal-tbn[1]*(foldSlope+cutSlope));
      #endif`);
  };
  material.customProgramCacheKey=()=>held?'gatherings-held-37':'gatherings-shelf-37';
  return material;
}

// Chamfered board with broad flat faces and a fine edge to catch the shelf light.
// Unit axes are board thickness, height and cover width respectively.
export function boardGeometry(smooth=true){
  const verts=[],points={},g=new THREE.BufferGeometry(),sign=[-1,1],bevel=[.16,.00144,.0022];
  const vertex=(s,i)=>points[s.join(',')+'/'+i];
  function polygon(a,b,c,d){
    const n=new THREE.Vector3().crossVectors(b.clone().sub(a),c.clone().sub(a));
    if(n.dot(a)<0){if(d)[b,d]=[d,b];else [b,c]=[c,b];}
    // Face winding is outward on both halves of each mirrored bevel.
    verts.push(...a,...b,...c);if(d)verts.push(...a,...c,...d);
  }
  for(const x of sign)for(const y of sign)for(const z of sign){
    const s=[x,y,z];
    for(let i=0;i<3;i++)points[s.join(',')+'/'+i]=new THREE.Vector3(...s.map((v,j)=>v*(.5-(j===i?0:bevel[j]))));
    polygon(vertex(s,0),vertex(s,1),vertex(s,2));
  }
  for(let a=0;a<3;a++){
    const b=(a+1)%3,c=(a+2)%3;
    const point=(i,j,k,t)=>{const s=[];s[a]=i;s[b]=j;s[c]=k;return vertex(s,t);};
    for(const i of sign){
      polygon(point(i,-1,-1,a),point(i,1,-1,a),point(i,1,1,a),point(i,-1,1,a));
      for(const j of sign)polygon(point(i,j,-1,a),point(i,j,1,a),point(i,j,1,b),point(i,j,-1,b));
    }
  }
  if(smooth){
    // The chamfer meets a flat panel at every sample. Keep the original
    // winding and interpolate those tangent normals from 24 shared points.
    const pos=[],normal=[],idx=[],seen=new Map();
    for(let j=0;j<verts.length;j+=3){
      const xyz=verts.slice(j,j+3),key=xyz.join(',');
      if(!seen.has(key)){
        seen.set(key,pos.length/3);pos.push(...xyz);
        normal.push(...xyz.map(x=>Math.abs(x)===.5?Math.sign(x):0));
      }
      idx.push(seen.get(key));
    }
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));
    g.setIndex(idx);
  }else{
    g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));g.computeVertexNormals();
  }
  return g;
}
