import { rememberView,stampLight } from './book-light.js';
import { trackDesk } from './desk-shadow.js';
import * as THREE from 'three';
import { orderShelves, updateContact, shelfDetails, cutLeaves, shelfLight, boardRadius, wrap, liningDepth, setDusk } from './binding-tools.js';
import { nearPress } from './binding-near.js';
import { createShelfPaperMaterial } from './book-finish.js';
import { shelfItem, createSpines, createFaces, signatures, boardGeometry, lowMemory } from './shelf-press.js';
import { heldBook, deskPress } from './inspection-press.js';

export function createBooks(scene,records,layout){
  const byId=new Map(records.map(b=>[b.id,b]));
  const items=layout.map(s=>shelfItem(s,byId.get(s.bookId))),count=items.length;
  const shelves=orderShelves(items);
  const cube=new THREE.BoxGeometry(1,1,1),cloth=shelfLight(new THREE.MeshStandardMaterial({roughness:.76}));
  const volumes=new THREE.InstancedMesh(cube,new THREE.MeshBasicMaterial({visible:false}),count);
  const edges=boardGeometry(),radii=new THREE.InstancedBufferAttribute(new Uint16Array(count*6),3,true);
  edges.setAttribute('caseRoll',radii);
  const surface=new THREE.MeshStandardMaterial({roughness:.76});
  surface.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec3 caseRoll;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      transformed=sign(position)*(.5-(1.-abs(normal))*caseRoll);`);
  };
  surface.customProgramCacheKey=()=>'rolled-board-38';
  const boards=new THREE.InstancedMesh(edges,shelfLight(surface),count*2);
  const backs=new THREE.InstancedMesh(cube,cloth,count);
  const paperGeometry=cutLeaves();
  const pages=new THREE.InstancedMesh(paperGeometry,shelfLight(signatures(createShelfPaperMaterial(paperGeometry,items,true))),count);
  const {spines,ready}=createSpines(items);
  const m=new THREE.Matrix4(),p=new THREE.Vector3(),d=new THREE.Vector3(),rest=new THREE.Quaternion();
  volumes.name='Catalogue hit volumes';boards.name='Chamfered book boards';backs.name='Spine cores';pages.name='Cut paper and signatures';
  items.forEach((s,i)=>{
    const {width:w,height:h,depth,pose,print}=s;
    const center=new THREE.Vector3().fromArray(s.p),color=new THREE.Color(print.color);
    // All visible pieces share the book frame. Hit boxes retain the layout axes.
    const rotation=s.access==='desk'?pose:rest;
    volumes.setMatrixAt(i,m.compose(center,rotation,d.fromArray(s.d)));
    const board=Math.min(.0025,w*.08);
    pages.setMatrixAt(i,m.compose(center,pose,d.set(w-2*board,h-.01,depth-.012)));
    for(let j=0;j<2;j++){
      p.set((j-.5)*(w-board-wrap),0,0).applyQuaternion(pose).add(center);
      boards.setMatrixAt(2*i+j,m.compose(p,pose,d.set(board-wrap,h,depth)));
      boards.setColorAt(2*i+j,color);
      const r=boardRadius(s);
      radii.setXYZ(2*i+j,r/(board-wrap),r/h,r/depth);
    }
    p.set(0,0,-(depth-liningDepth)/2).applyQuaternion(pose).add(center);
    backs.setMatrixAt(i,m.compose(p,pose,d.set(w-2*board,h,liningDepth)));
    backs.setColorAt(i,color);
  });
  stampLight(boards.geometry,items.flatMap(s=>[s,s]));
  stampLight(backs.geometry,items);
  stampLight(pages.geometry,items);
  const syncDesk=trackDesk(items,pages);
  // These five instance channels and their order also drive the moving case.
  for(const mesh of [volumes,spines,boards,backs,pages]){
    mesh.receiveShadow=true;mesh.computeBoundingSphere();scene.add(mesh);
  }
  const highlight=new THREE.Box3Helper(new THREE.Box3(),0xdfcca5);
  highlight.visible=false;scene.add(highlight);
  let deskDetails=[];
  const nativeDesk=deskPress(scene,items,spines,ready).then(meshes=>{deskDetails=meshes||[];}).catch(error=>console.warn('Using the standard desk bindings.',error));
  const artwork=createFaces(scene,items,Promise.all([ready,nativeDesk]));
  const fittings=shelfDetails(scene,items);
  const near=nearPress(scene,shelves,spines,lowMemory);
  const moveFaces=artwork.update;
  artwork.update=(delta,ids)=>{
    moveFaces(delta,ids);fittings.move(delta,ids);near.move(delta,ids);
  };
  // Picking up a volume leaves a gap. Retain the exact transforms for
  // returning it, including the exposed printed faces and sewn desk spines.
  const putBack=[],deskIndex=items.flatMap((s,i)=>s.access==='desk'?[i]:[]);
  const facesById=new Map();
  artwork.ready.then(()=>{
    for(const {mesh,rest} of artwork.batches)for(const r of rest){
      if(!facesById.has(r.bookId))facesById.set(r.bookId,[]);
      facesById.get(r.bookId).push([mesh,r.index]);
    }
  });
  function shift(i,dy){
    const channels=[[spines,i],[pages,i],[boards,2*i],[boards,2*i+1],[backs,i],...fittings.refs[i],...(facesById.get(items[i].bookId)||[])];
    for(const [mesh,idx]of channels){
      const m=new THREE.Matrix4();mesh.getMatrixAt(idx,m);
      putBack.push(()=>{mesh.setMatrixAt(idx,m);mesh.instanceMatrix.needsUpdate=true;});
      const moved=m.clone();moved.elements[13]+=dy;mesh.setMatrixAt(idx,moved);mesh.instanceMatrix.needsUpdate=true;
    }
    if(items[i].access==='desk')for(const mesh of deskDetails){
      const r=mesh.userData.deskRanges.find(v=>v.index===i);if(!r)continue;
      const attr=mesh.geometry.attributes.position,lo=3*r.base,hi=lo+3*r.count;
      const original=attr.array.slice(lo,hi);
      putBack.push(()=>{attr.array.set(original,lo);attr.needsUpdate=true;});
      for(let j=lo+1;j<hi;j+=3)attr.array[j]+=dy;
      attr.needsUpdate=true;
    }
  }
  return {items,volumes,spines,boards,backs,pages,highlight,artwork,fittings,near,updateView(camera){rememberView(camera);near.updateView(camera);},setDusk,held:null,hold(index){
    for(const restore of putBack)restore();putBack.length=0;
    updateContact(items,this.held,index);near.hold(index);this.held=index;
    if(index===null){syncDesk();return;}
    highlight.visible=false;
    shift(index,-200);
    const b=items[index];
    if(b.access==='desk')for(const i of deskIndex){
      const s=items[i];
      if(s.p[1]>b.p[1]&&Math.hypot(s.p[0]-b.p[0],s.p[2]-b.p[2])<.085)shift(i,-b.width);
    }
    syncDesk();
  },select(index){
    if(index===null){highlight.visible=false;return;}
    const s=items[index],c=new THREE.Vector3().fromArray(s.p),half=new THREE.Vector3().fromArray(s.d).multiplyScalar(.55);
    highlight.box.set(c.clone().sub(half),c.clone().add(half));
    highlight.quaternion.copy(s.access==='desk'?s.pose:rest);
    highlight.visible=true;
  }};
}
export function createInspection(book,slot){return heldBook(book,slot);}
