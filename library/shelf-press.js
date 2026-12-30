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
// The board under the reader already holds the approved artwork. Cache
// its placement against the actual catalogue object, never a similar title.
// Only an opened book copies a tile. The detail row may then be released.
const registered61=new WeakMap();
export function jacketPreview61(book){
  const r=registered61.get(book);
  if(!r||r.id!==book.id||r.source!==book.cover)return null;
  const {image,rect}=r.near||r;
  const W=image.naturalWidth||image.width,H=image.naturalHeight||image.height;
  const [u,v,a,b]=rect;
  const x=Math.round(W*u),y=Math.round(H*(1.-v-b)),w=Math.round(W*a),h=Math.round(H*b);
  if(!(w>0&&h>0&&x>=0&&y>=0&&x+w<=W&&y+h<=H))return null;
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d');
  if(!ctx)return null;
  ctx.drawImage(image,x,y,w,h,0,0,w,h);
  return canvas;
}
const retainedFronts=new WeakMap();
export function closeJacket(s,plate,rect){
  const old=retainedFronts.get(s);
  if(!old)return null;
  const registration=registered61.get(s.book);
  const detail={image:plate.image,rect};
  if(registration)registration.near=detail;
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
    if(registration?.near===detail)registration.near=null;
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
      if(front&&!stamp&&s.book?.cover&&s.book.id===s.bookId){
        registered61.set(s.book,{id:s.bookId,source:s.book.cover,image:map.image,rect:records[index].rect});
      }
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
    const pass='varying vec4 vLeaf; varying vec2 vCut;\n'+
      (held?'':'varying vec4 vPair61; varying vec3 vCase61;\n');
    if(!held)shader.vertexShader='attribute vec4 paperContact61;\n'+shader.vertexShader;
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
      vPair61=paperContact61;
      vCase61=vec3(paperSpec.x,.006+(2.-uv.y)*paperSpec.z,paperSpec.y+.01);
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
      float pathOffset=6.283185*vLeaf.x;
      float path61=0.;
      #ifdef USE_MAP
        path61=vMapUv.x;
        pathOffset+=path61*.97;
      #endif
      float driftCut=sin(3.097*foldTravel+pathOffset);
      float pocket61=foldTravel+.075*driftCut;
      float span61=max(.76*footprint,fwidth(pocket61));
      // The measured section crease tapers from .008 to .092 of a section.
      // Its mean width is .100. Resolve the four leading cosine components
      // independently, so their higher harmonics cannot shimmer at a turn.
      vec4 beats61=vec4(1.,2.,3.,4.);
      vec4 band61=1.-smoothstep(vec4(.235),vec4(.475),span61*beats61);
      vec4 walls61=vec4(.195360,.181938,.161157,.135157)*band61;
      float phase61=6.283185*pocket61;
      float c61=cos(phase61);
      float c261=2.*c61*c61-1.;
      vec4 ridge61=vec4(c61,c261,c61*(2.*c261-1.),2.*c261*c261-1.);
      float fine61=1.-smoothstep(.022,.074,span61);
      float gather61=abs(fract(pocket61+.5)-.5);
      float uncut61=1.-smoothstep(.008,.092,gather61);
      float crease=mix(.100*foldStrength+dot(ridge61,walls61),uncut61,fine61);
      float swell=cos(6.283185*foldTravel)*foldStrength;
      float leafTravel=leafX*vCut.y+.185*sin(4.71239*foldTravel+vCut.x*6.283185);
      float run61=max(fwidth(leafTravel),.92*fwidth(leafX)*vCut.y);
      float fibres=1.-smoothstep(.11,.48,run61);
      float fineCut=cos(6.283185*leafTravel)*fibres;
      float layers=.228218*leafTravel+.21327*sin(1.74*foldTravel+pathOffset)+.42813*driftCut;
      float layerWidth61=max(run61*.228218,fwidth(layers));
      float edgeClarity=1.-smoothstep(.095,.43,layerWidth61);
      float edgeSecond61=1.-smoothstep(.095,.43,2.*layerWidth61);
      float leafLight=cos(6.283185*layers);
      float bundles=.5*leafLight*edgeClarity+.125*(2.*leafLight*leafLight-1.)*edgeSecond61;
      // A blade through a sewn or glued block compresses packets of leaves.
      // The two irregular heights come from the same cut as the mesh. Follow
      // their run over the head and tail, without restarting at a corner.
      float blade61=3.91*foldTravel+6.28*vCut.x;
      float tooth61=7.54*foldTravel+8.*vLeaf.x;
      float stress61=.59*sin(blade61)+.41*sin(tooth61);
      float pull61=sin(13.7*path61+1.31*foldTravel+pathOffset);
      float packet61=foldTravel+.027*leafTravel+.69*(.189*stress61+.136*driftCut+.093*pull61);
      float packetSpan61=max(.90*(.027*run61+footprint),fwidth(packet61));
      float clarity61=1.-smoothstep(.277,.47,packetSpan61);
      float packetBand61=6.283185*packet61;
      float crush61=clarity61*(.042+.012*pull61);
      float landing61=(1.-smoothstep(.18,.47,1.22*footprint));
      float swellDye61=.026*stress61*landing61;
      float compression61=crush61*cos(packetBand61)+swellDye61;
      float fibreVariation=clamp((diffuseColor.g-.730)*4.,-.39,.39);
      float contact=smoothstep(.39,.50,abs(vLeaf.y));
      float topDust=smoothstep(.9968,1.,vLeaf.w)*(.35+.65*vLeaf.x);
      float faded=clamp(.72*vLeaf.x+.28*vCut.x,0.,1.);
      float leafBody=sin(2.31*foldTravel+5.*vCut.x)*(1.-smoothstep(.27,1.,footprint));
      diffuseColor.rgb*=mix(vec3(1.012,1.,.981),vec3(.926,.814,.675),faded);
      diffuseColor.rgb*=1.-vec3(.038,.067,.102)*topDust;
      diffuseColor.rgb*=1.-.124*crease-.021*swell-.26*contact-.088*fineCut+.018*leafBody-compression61;
      diffuseColor.rgb*=1.-.178*bundles*(1.+.80*fibreVariation)+.26*fibreVariation*foldStrength;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      #ifdef USE_NORMALMAP_TANGENTSPACE
        // The paper texture's second tangent follows the thickness axis.
        float cutSlope=.063*sin(6.283185*leafTravel)*fibres+.038*sin(6.283185*layers)*edgeClarity;
        // Half-wave heights of 138–170 micrometres. The held triangulation
        // supplies most of that slope. Add its unresolved part and the
        // smaller crease relief to the paper's thickness tangent.
        float pitch61=.00213+.00132*vLeaf.x;
        float peak61=(.000138+.000032*vLeaf.x)*3.141593/pitch61;
        float roll61=mix(1.,.83,smoothstep(.489,.499,abs(vLeaf.w-.5)));
        float foldSlope=sin(6.283185*foldTravel)*foldStrength*peak61*roll61*${held?'.17':'.91'};
        vec4 slopes61=sin(phase61)*vec4(1.,2.*c61,2.*c261+1.,4.*c61*c261);
        float furrow61=(.0001332/pitch61)*dot(walls61*beats61,slopes61);
        cutSlope+=furrow61+.72*crush61*sin(packetBand61);
        normal=normalize(normal-tbn[1]*(foldSlope+cutSlope));
      #endif`);
    if(!held)shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      // Only the exposed head and the folded radius beside it receive the
      // underside of the shelf. The wire and the title itself are separate.
      float head61=smoothstep(.99660,.99995,vLeaf.w);
      if(head61>.0001){
        float base61=abs(vBookLight.w);
        vec3 at61=vBookPoint.xyz;
        if(base61>.05){
          // Original measured courses. The southern bookcase under the
          // picture light is deeper than the cases along the gallery.
          bool west61=vBookLight.w>0.;
          bool tall61=!west61&&at61.x>4.0;
          float course61=base61>2.94&&base61<3.05?.425:
                       base61>2.55&&base61<2.65?.365:.355;
          if(tall61)course61=base61>5.4?.335:base61>4.45?.365:.385;
          float nose61=west61?.369:tall61?(base61>5.4?.442:.427):.360;
          float inset61=max(.0,nose61-(west61?at61.x:-at61.z));
          float room61=max(.003,course61-(at61.y-base61));
          // Normalized projected solid angle of a horizontal receiver below
          // an overhang. The diffuse component from the walnut survives even
          // when the sky and the upper part of the opening disappear.
          float arc61=1.-inset61*inversesqrt(inset61*inset61+room61*room61);
          float pass61=.112+.654*arc61/(arc61+.165);
          // The upper books face the ceiling and the lower south case
          // receives the open upper windows across the room.
          float loft61=smoothstep(3.14,3.51,base61);
          pass61*=mix(west61?1.:1.24,west61?.83:.766,loft61);
          // Contact is reissued on pickup. A lower neighbouring board or one
          // set back beyond this part of the cut leaves the side unobstructed.
          vec2 height61=max(vec2(0.),(vPair61.xz-1.)*vCase61.z+.005);
          vec2 reach61=vec2(vCase61.y)+vPair61.yw;
          vec2 lateral61=.0025+vCase61.x*vec2(.5-vLeaf.y,.5+vLeaf.y);
          vec2 wall61=height61*inversesqrt(lateral61*lateral61+height61*height61);
          wall61*=smoothstep(vec2(-.003),vec2(.019),reach61);
          // On the west wall, north is the negative stacking direction.
          // On the south wall the positive end faces the east windows.
          vec2 bias61=west61?vec2(.22,.78):vec2(.78,.22);
          float shade61=dot(wall61,mix(bias61,vec2(.5),.67*bindingHour));
          float hollow61=wall61.x*wall61.y;
          pass61*=1.055-.214*shade61-.235*hollow61;
          // A low overhang screens much of the broad sky. Reflected fill
          // persists between adjacent pale edges when there is room above.
          float loft62=smoothstep(2.35,2.88,base61);
          float clear62=smoothstep(.028,.134,room61);
          float grazing62=smoothstep(-.077,.111,room61-.58*inset61);
          float close62=1.-smoothstep(.021,.082,room61);
          float snowSky62=.332*clear62-.158-.287*close62+.38*.39*(grazing62-.5);
          snowSky62+=.50*((.0475*(wall61.x+wall61.y)+.2*hollow61)*clear62-.03);
          // The gallery shades the sports end. Across the chimney the
          // opening faces the long window. A deeper cornice caps the
          // upper southern case with the reading light above it.
          float high62=smoothstep(3.48,3.92,base61);
          float envelope62=0.;
          float reach62=1.-.42*loft62;
          if(west61){
            float window62=smoothstep(4.8,5.8,-at61.z);
            float ledge62=.13*smoothstep(.85,1.13,base61)*(1.-smoothstep(1.,2.9,-at61.z));
            float day62=mix(-.286+.082*bindingHour-ledge62,.073+.038*bindingHour,window62);
            float upper62=mix(.02,-.036,window62)-.18*high62;
            envelope62=mix(day62,upper62,loft62);
            reach62+=(1.-loft62)*mix(-.28,.22,window62);
          }else{
            float deep62=.058+.30*bindingHour+.238*smoothstep(3.75,4.17,base61);
            envelope62=mix(.279-.108*bindingHour,tall61?-deep62:-.125*bindingHour-.072*high62,loft62);
          }
          // On lower west shelves the bright side opening reaches the
          // front of each block. Both the lip and a book standing proud
          // of its neighbours shorten that strip of direct illumination.
          float local62=0.;
          if(west61&&base61<2.12){
            float falloff62=smoothstep(.052,.152,inset61);
            float cover62=smoothstep(.045,.56,.5*(wall61.x+wall61.y));
            float highWest62=smoothstep(.821,1.36,base61);
            float support62=(1.-smoothstep(1.46,2.12,base61))*(1.-smoothstep(4.8,5.8,-at61.z));
            float openWest62=(1.-falloff62)*(1.-.69*highWest62);
            float backWest62=falloff62*(.5+.5*highWest62);
            float wing62=highWest62*(.38-cover62);
            local62=support62*(.476*openWest62-.156*backWest62+.324*wing62)*(1.-.76*bindingHour);
          }
          pass61*=clamp(clamp(1.+.91*envelope62+.80*reach62*snowSky62,.29,1.79)+local62,.215,1.79);

          // The window lights the outer strip. Near the landing it is the
          // reflected light that an adjacent taller board screens most.
          // Recompute from the current neighbours after any pickup.
          if(west61){
            float front68=1.-smoothstep(.067,.201,inset61);
            float side68=smoothstep(.052,.82,dot(vec2(.225,1.),wall61));
            float open68=smoothstep(.05,.134,room61);
            float return68=.159-.975*side68-.11*open68+.22*(front68-.5);
            // The taller board toward +Z sees the north opening. Its
            // diffuse return falls away as the opposite book rises.
            // Keep the narrow contact shadow at the sewn edge.
            float board72=smoothstep(.016,.064,height61.x)*smoothstep(.72,.99,wall61.x);
            float open72=1.-smoothstep(.38,.84,wall61.y);
            float seam72=.74+.26*smoothstep(.0025,.010,lateral61.x);
            return68+=0.96*board72*open72*seam72*(1.-bindingHour);
            float skylight68=1.134*front68-.761+.461*(open68-.5)+.121*(wall61.x-.3);
            float landing68=(.32-.637*smoothstep(.69,2.82,-at61.z))*(1.-smoothstep(2.82,4.78,-at61.z));
            float top68=.085-.347*front68+.157*(wall61.x-.23)+landing68;
            float slice68=mix(return68,skylight68,smoothstep(4.8,5.8,-at61.z));
            float value68=mix(slice68,top68,loft62);
            pass61*=exp2(clamp(value68,-1.08,.59)*1.*(1.-.78*bindingHour));
          }
          diffuseColor.rgb*=mix(vec3(1.),vec3(1.016,1.,.977)*pass61,head61);
        }else{
          // Seven horizontal desk books. Their heads face away from the
          // shaded writing light. The page edge picks up a warm desk return.
          vec3 aim61=normalize(vec3(4.73,1.282,-4.12)-at61);
          vec3 face61=inverseTransformDirection(normal,viewMatrix);
          float turned61=1.-smoothstep(-.568,-.069,dot(face61,aim61));
          vec3 bounce61=mix(vec3(.574,.455,.372),vec3(.435,.335,.228),bindingHour);
          diffuseColor.rgb*=mix(vec3(1.),bounce61,head61*turned61);
        }
      }`);
  };
  material.customProgramCacheKey=()=>held?'gatherings-held-61-gather':'gatherings-shelf-62-bounce';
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
