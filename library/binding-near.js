const correctedRows=new Set(["south-case-10-row-0","south-case-10-row-1","south-case-10-row-2","south-case-10-row-5","south-case-16-row-0","south-case-16-row-2","west-case-01-row-1","west-case-01-row-2","west-case-04-row-2","west-case-04-row-5","west-case-04-row-infill_lower","west-case-04-row-infill_upper","west-case-05-row-2","west-case-05-row-4","west-case-05-row-infill_lower","west-case-05-row-infill_upper","west-case-10-row-0","west-case-10-row-1","west-case-10-row-2","west-case-10-row-3","west-case-10-row-4","west-case-11-row-0","west-case-11-row-1","west-case-11-row-2","west-case-11-row-3","west-case-11-row-4","west-case-11-row-5","west-case-14-row-0","west-case-14-row-1","west-case-14-row-2","west-case-14-row-3","west-case-14-row-4","west-case-14-row-5","west-case-15-row-0","west-case-15-row-1","west-case-15-row-2","west-case-15-row-3","west-case-15-row-4","west-case-15-row-5"]);
import { stampLight } from './book-light.js';
// Nearby shelves exchange their distant folded strips for the detailed press.
// At most three local sheets are resident. One batch covers an entire row,
// with every volume still independently removable, including on the door.
import * as THREE from 'three';
import { nativeFold, exposed, enrich } from './binding-tools.js';

const up=new THREE.Vector3(0,1,0);
const flip=new THREE.Quaternion().setFromAxisAngle(up,Math.PI);
const loader=new THREE.TextureLoader();
const baseline=new THREE.Matrix4();

function printRow(run,texture){
  const p=[],n=[],uv=[],local=[],color=[],indices=[],cases=[],dye=[],shadow=[];
  const ranges=[],t=new THREE.Vector3(),q=new THREE.Quaternion(),center=new THREE.Vector3();
  for(const [col,s] of run.entries()){
    const g=nativeFold(s),a=g.attributes,count=a.position.count,start=indices.length,base=p.length/3;
    const ink=new THREE.Color(s.print.color);
    q.copy(s.pose).multiply(flip);center.fromArray(s.p);
    for(let j=0;j<count;j++){
      t.fromBufferAttribute(a.position,j).applyQuaternion(q).add(center);p.push(t.x,t.y,t.z);
      t.fromBufferAttribute(a.normal,j).applyQuaternion(q);n.push(t.x,t.y,t.z);
      const u=a.uv.getX(j),v=a.uv.getY(j);
      uv.push((112*col+4+u*104)/(112*run.length),(4+696*v)/704);
      local.push(u,v);
      color.push(a.color.getX(j),a.color.getY(j),a.color.getZ(j));
      dye.push(ink.r,ink.g,ink.b);
      cases.push(s.print.finish,0,s.width,s.height);
      shadow.push(...s.blocks);
    }
    for(const k of g.index.array)indices.push(base+k);
    ranges.push({s,base,count,start,end:indices.length});
    g.dispose();
  }
  const geometry=new THREE.BufferGeometry();
  for(const [k,size,values]of [
    ['position',3,p],['normal',3,n],['uv',2,uv],['localPrint',2,local],['color',3,color],
    ['bindingSize',4,cases],['bindingDye',3,dye],['bindingContact',4,shadow]
  ])geometry.setAttribute(k,new THREE.Float32BufferAttribute(values,size));
  stampLight(geometry,ranges);
  geometry.setIndex(indices);geometry.computeBoundingSphere();
  const material=new THREE.MeshStandardMaterial({map:texture,vertexColors:true,roughness:.64});
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=coverKind<.5?.60:coverKind<1.5?.72:coverKind<2.5?.83:.555;`);
  };
  material.customProgramCacheKey=()=> 'close-spine';
  enrich(material,{spine:true,near:true});
  const mesh=new THREE.Mesh(geometry,material);
  mesh.receiveShadow=true;mesh.name='Close bindings | '+run[0].shelfId;
  mesh.matrixAutoUpdate=false;
  const all=geometry.index.array.slice();
  return {mesh,run,update(held){
    const contact=geometry.attributes.bindingContact,index=geometry.index;
    index.array.set(all);
    for(const r of ranges){
      if(r.s.index===held)index.array.fill(r.base,r.start,r.end);
      const v=exposed(r.s,held);
      for(let k=r.base;k<r.base+r.count;k++)contact.setXYZW(k,...v);
    }
    contact.needsUpdate=true;index.needsUpdate=true;
  },dispose(){
    mesh.removeFromParent();geometry.dispose();material.dispose();texture.dispose();
  }};
}

export function nearPress(scene,shelves,spines,compact){
  const active=new Map(),loading=new Set(),failed=new Set(),doorDelta=new THREE.Matrix4();
  const limit=compact?2:3,room=compact?1.06:1.35;
  const sign=spines.geometry.attributes.pressFinish;
  const eye=new THREE.Vector3(),forward=new THREE.Vector3(),previous=new THREE.Vector3(Infinity,0,0),direction=new THREE.Vector3();
  const surface=new THREE.Vector3(),axis=new THREE.Vector3(),view=new THREE.Vector3();
  const doors=new Set(),inflight=new Set();
  let wanted=[],held=null,dead=false,dirty=true;
  function cover(run,close){
    for(const s of run)sign.setX(s.index,(close?-1:1)*Math.abs(sign.getX(s.index)));
    sign.needsUpdate=true;
  }
  function align(item){
    item.mesh.matrix.copy(doors.has(item.run[0].bookId)?doorDelta:baseline);
    item.mesh.matrixWorldNeedsUpdate=true;
  }
  function load(){
    if(dead)return;
    for(const key of wanted){
      if(loading.size>=(compact?1:2))return;
      if(active.has(key)||loading.has(key)||failed.has(key))continue;
      loading.add(key);
      const task=loader.loadAsync('./assets/bindings-v29/'+key+'.webp?v='+(correctedRows.has(key)?35:29)).then(texture=>{
        if(dead||!wanted.includes(key)){texture.dispose();return;}
        texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=compact?4:8;
        const item=printRow(shelves.get(key),texture);
        align(item);item.update(held);cover(item.run,true);active.set(key,item);scene.add(item.mesh);
      }).catch(error=>{
        failed.add(key);console.warn('Using the room print for '+key,error);
      }).finally(()=>{loading.delete(key);inflight.delete(task);load();});
      inflight.add(task);
    }
  }
  function updateView(camera){
    if(dead||!camera)return;
    camera.getWorldPosition(eye);camera.getWorldDirection(forward);
    if(!dirty&&eye.distanceToSquared(previous)<.0016&&direction.dot(forward)>.997)return;
    previous.copy(eye);direction.copy(forward);dirty=false;
    const choices=[];
    for(const [key,run] of shelves){
      if(failed.has(key))continue;
      let best=Infinity;
      for(const s of run){
        if(held===s.index)continue;
        surface.set(0,0,-s.depth*.5).applyQuaternion(s.pose);
        axis.copy(surface).normalize();
        surface.x+=s.p[0];surface.y+=s.p[1];surface.z+=s.p[2];
        if(doors.has(s.bookId)){surface.applyMatrix4(doorDelta);axis.transformDirection(doorDelta);}
        view.subVectors(surface,eye);
        const d=view.lengthSq();
        if(d>room*room*(active.has(key)?1.29:1)||view.dot(axis)>.012)continue;
        const cosine=view.dot(forward)/Math.max(.01,Math.sqrt(d));
        if(cosine<.58)continue;
        best=Math.min(best,d*(1+2.5*(1-cosine)));
      }
      if(best<Infinity)choices.push([key,best*(active.has(key)?.83:1)]);
    }
    choices.sort((a,b)=>a[1]-b[1]);wanted=choices.slice(0,limit).map(c=>c[0]);
    for(const [key,item]of active)if(!wanted.includes(key)){
      active.delete(key);cover(item.run,false);item.dispose();
    }
    load();
  }
  return {updateView,
    move(delta,ids){
      doorDelta.copy(delta);doors.clear();for(const id of ids)doors.add(id);
      for(const item of active.values())align(item);
      dirty=true;
    },
    hold(i){
      if(i===held)return;
      const old=held;held=i;
      for(const item of active.values())if(item.run.some(s=>s.index===old||s.index===held))item.update(i);
      dirty=true;
    },
    async ready(){while(inflight.size)await Promise.all([...inflight]);},
    dispose(){
      dead=true;wanted=[];
      for(const item of active.values()){cover(item.run,false);item.dispose();}
      active.clear();
    }
  };
}
