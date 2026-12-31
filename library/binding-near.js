const resetRows=new Set(["south-case-00-row-0","south-case-00-row-1","south-case-00-row-2","south-case-00-row-3","south-case-00-row-4","south-case-00-row-5","south-case-10-row-0","south-case-10-row-1","south-case-10-row-2","south-case-10-row-3","south-case-10-row-4","south-case-10-row-5","south-case-16-row-0","south-case-16-row-1","south-case-16-row-2","south-case-16-row-3","west-case-00-row-2","west-case-00-row-3","west-case-00-row-4","west-case-00-row-5","west-case-00-row-infill_lower","west-case-01-row-1","west-case-01-row-2","west-case-01-row-3","west-case-01-row-4","west-case-01-row-5","west-case-01-row-infill_lower","west-case-01-row-infill_upper","west-case-04-row-1","west-case-04-row-2","west-case-04-row-5","west-case-04-row-infill_lower","west-case-04-row-infill_upper","west-case-05-row-1","west-case-05-row-3","west-case-05-row-4","west-case-05-row-5","west-case-05-row-infill_upper","west-case-10-row-0","west-case-10-row-1","west-case-10-row-3","west-case-10-row-4","west-case-10-row-5","west-case-11-row-0","west-case-11-row-1","west-case-11-row-2","west-case-11-row-3","west-case-11-row-4","west-case-14-row-0","west-case-14-row-2","west-case-14-row-3","west-case-14-row-4","west-case-14-row-5","west-case-15-row-0","west-case-15-row-1","west-case-15-row-2","west-case-15-row-5"]);
const correctedRows=new Set(["south-case-10-row-0","south-case-10-row-1","south-case-10-row-2","south-case-10-row-5","south-case-16-row-0","south-case-16-row-2","west-case-01-row-1","west-case-01-row-2","west-case-04-row-2","west-case-04-row-5","west-case-04-row-infill_lower","west-case-04-row-infill_upper","west-case-05-row-2","west-case-05-row-4","west-case-05-row-infill_lower","west-case-05-row-infill_upper","west-case-10-row-0","west-case-10-row-1","west-case-10-row-2","west-case-10-row-3","west-case-10-row-4","west-case-11-row-0","west-case-11-row-1","west-case-11-row-2","west-case-11-row-3","west-case-11-row-4","west-case-11-row-5","west-case-14-row-0","west-case-14-row-1","west-case-14-row-2","west-case-14-row-3","west-case-14-row-4","west-case-14-row-5","west-case-15-row-0","west-case-15-row-1","west-case-15-row-2","west-case-15-row-3","west-case-15-row-4","west-case-15-row-5"]);
import { stampLight } from './book-light.js';
// Nearby shelves exchange their distant folded strips for the detailed press.
// At most three local sheets are resident. One batch covers an entire row,
// with every volume still independently removable, including on the door.
import * as THREE from 'three';
import { nativeFold, exposed, enrich, mark56, nearMarks56 } from './binding-tools.js';
import { closeJacket } from './shelf-press.js';

// Catalog ID, sheet dimensions and the padded front's inner rectangle.
// Extra artwork travels in the same request as its nearby spines.
const closePlates={
  "south-case-00-row-3":["190372",1744,704,1464,8,272,383],
  "south-case-16-row-1":["36426705",2176,704,1912,8,256,461],
  "south-case-16-row-2":["35414997",2000,704,1688,8,304,471],
  "south-case-16-row-3":["18007564",1744,704,1576,8,160,243],
  "west-case-00-row-2":["25499718",1728,704,1464,8,256,394],
  "west-case-01-row-3":["15868343",1984,704,1688,8,288,462],
  "west-case-01-row-infill_lower":["11006684",1680,704,1464,8,208,319],
  "west-case-01-row-infill_upper":["226573163",1728,704,1464,8,256,389],
  "west-case-04-row-1":["61714633",1744,704,1576,8,160,243],
  "west-case-04-row-4":["51187948",1760,704,1464,8,288,444],
  "west-case-05-row-1":["422007",1856,704,1688,8,160,256],
  "west-case-05-row-4":["22478",1888,704,1576,8,304,473],
  "west-case-05-row-5":["6779",2016,704,1800,8,208,317],
  "west-case-10-row-3":["36197082",2000,704,1688,8,304,456],
  "west-case-10-row-5":["477",1824,704,1688,8,128,181],
  "west-case-11-row-3":["50748232",1728,704,1464,8,256,386],
  "west-case-14-row-3":["183954",1952,704,1688,8,256,388],
  "west-case-14-row-4":["1377703",1952,704,1688,8,256,385],
};

const up=new THREE.Vector3(0,1,0);
const flip=new THREE.Quaternion().setFromAxisAngle(up,Math.PI);
const loader=new THREE.TextureLoader();
const baseline=new THREE.Matrix4();

function rowMaterial(texture,marked){
  const material=new THREE.MeshStandardMaterial({map:texture,vertexColors:true,roughness:.64});
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=coverKind<.5?.60:coverKind<1.5?.72:coverKind<2.5?.83:.555;`);
  };
  material.customProgramCacheKey=()=> 'close-spine';
  enrich(material,{spine:true,near:true,marked});
  return material;
}
function printRow(run,texture){
  const marked=nearMarks56(texture,run);
  const p=[],n=[],uv=[],local=[],color=[],indices=[],cases=[],dye=[],shadow=[];
  const ranges=[],t=new THREE.Vector3(),q=new THREE.Quaternion(),center=new THREE.Vector3();
  for(const [col,s] of run.entries()){
    const g=nativeFold(s),a=g.attributes,count=a.position.count,start=indices.length,base=p.length/3;
    const ink=new THREE.Color(s.print.color),seal=marked?mark56(s):0;
    q.copy(s.pose).multiply(flip);center.fromArray(s.p);
    for(let j=0;j<count;j++){
      t.fromBufferAttribute(a.position,j).applyQuaternion(q).add(center);p.push(t.x,t.y,t.z);
      t.fromBufferAttribute(a.normal,j).applyQuaternion(q);n.push(t.x,t.y,t.z);
      const u=a.uv.getX(j),v=a.uv.getY(j);
      uv.push((112*col+4+u*104)/texture.image.width,(4+696*v)/704);
      local.push(u,v);
      color.push(a.color.getX(j),a.color.getY(j),a.color.getZ(j));
      dye.push(ink.r,ink.g,ink.b);
      cases.push(s.print.finish,seal,s.width,s.height);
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
  const material=rowMaterial(texture,marked);
  const mesh=new THREE.Mesh(geometry,material);
  mesh.receiveShadow=true;mesh.name='Close bindings | '+run[0].shelfId;
  mesh.matrixAutoUpdate=false;
  const all=geometry.index.array.slice();
  const first=run[0],plate=closePlates[first.shelfId];
  let jacket=null;
  if(plate&&plate[0]===first.bookId&&texture.image.width===plate[1]&&texture.image.height===plate[2]){
    const [,W,H,x,y,w,h]=plate;
    jacket=closeJacket(first,texture,[x/W,1-(y+h)/H,w/W,h/H]);
    if(jacket)mesh.add(jacket.mesh);
  }
  return {mesh,run,jacket,update(held){
    jacket?.update(held,exposed(first,held));
    const contact=geometry.attributes.bindingContact,index=geometry.index;
    index.array.set(all);
    for(const r of ranges){
      if(r.s.index===held)index.array.fill(r.base,r.start,r.end);
      const v=exposed(r.s,held);
      for(let k=r.base;k<r.base+r.count;k++)contact.setXYZW(k,...v);
    }
    contact.needsUpdate=true;index.needsUpdate=true;
  },dispose(){
    jacket?.dispose();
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
  // Spines do not move relative to their shelf. Cache their centres and
  // outward axes once, then test a whole run before scoring its copies.
  // Include the exposed end jacket and the widest retention radius.
  const rows=[];
  for(const [key,run] of shelves){
    const first=run[0],bounds=new THREE.Box3();
    const spines=run.map(s=>{
      const point=new THREE.Vector3(0,0,-s.depth*.5).applyQuaternion(s.pose);
      const normal=point.clone().normalize();
      point.x+=s.p[0];point.y+=s.p[1];point.z+=s.p[2];
      bounds.expandByPoint(point);
      return {s,point,normal};
    });
    const jacket=closePlates[key]?.[0]===first.bookId;
    if(jacket){
      axis.set(-1,0,0).applyQuaternion(first.pose);
      bounds.expandByPoint(surface.fromArray(first.p).addScaledVector(axis,.5*first.width));
    }
    const reach=Math.max(room*Math.sqrt(1.29),jacket?(compact?1.38:1.46)*1.06:0);
    rows.push({key,first,spines,bounds:bounds.expandByScalar(reach+.001),moving:false});
  }
  let wanted=[],held=null,dead=false,dirty=true;
  function cover(run,close){
    for(const s of run)sign.setX(s.index,(close?-1:1)*Math.abs(sign.getX(s.index)));
    sign.needsUpdate=true;
  }
  function align(item){
    item.mesh.matrix.copy(doors.has(item.run[0].bookId)?doorDelta:baseline);
    item.mesh.matrixWorldNeedsUpdate=true;
    item.jacket?.align(item.mesh.matrix);
  }
  function load(){
    if(dead)return;
    for(const key of wanted){
      if(loading.size>=(compact?1:2))return;
      if(active.has(key)||loading.has(key)||failed.has(key))continue;
      loading.add(key);
      const plate=closePlates[key];
      const expanded=plate?.[0]===shelves.get(key)[0].bookId&&!globalThis.navigator?.connection?.saveData;
      const regular='./assets/bindings-v29/'+key+'.webp?v='+(key==='south-case-00-row-0'?48:resetRows.has(key)?36:correctedRows.has(key)?35:29);
      const sheet=expanded?loader.loadAsync('./assets/bindings-v36/'+key+'.webp?v=36').then(t=>{
        if(t.image.width===plate[1]&&t.image.height===plate[2])return t;
        t.dispose();throw Error('Unexpected jacket plate dimensions');
      }).catch(()=>dead||!wanted.includes(key)?null:loader.loadAsync(regular)):loader.loadAsync(regular);
      const task=sheet.then(texture=>{
        if(!texture)return;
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
    for(const row of rows){
      if(!row.moving&&!row.bounds.containsPoint(eye))continue;
      const {key,first}=row;
      if(failed.has(key))continue;
      let best=Infinity;
      for(const {s,point,normal} of row.spines){
        if(held===s.index)continue;
        surface.copy(point);axis.copy(normal);
        if(row.moving&&doors.has(s.bookId)){surface.applyMatrix4(doorDelta);axis.transformDirection(doorDelta);}
        view.subVectors(surface,eye);
        const d=view.lengthSq();
        if(d>room*room*(active.has(key)?1.29:1)||view.dot(axis)>.012)continue;
        const cosine=view.dot(forward)/Math.max(.01,Math.sqrt(d));
        if(cosine<.58)continue;
        best=Math.min(best,d*(1+2.5*(1-cosine)));
      }
      // At the end of a run a jacket can face the reader almost
      // directly, even though a neighbouring spine is nearer. Score
      // its projected centre within the same two or three row budget.
      if(closePlates[key]?.[0]===first.bookId && first.index!==held &&
         !globalThis.navigator?.connection?.saveData){
        axis.set(-1,0,0).applyQuaternion(first.pose);
        surface.fromArray(first.p).addScaledVector(axis,.5*first.width);
        if(doors.has(first.bookId)){surface.applyMatrix4(doorDelta);axis.transformDirection(doorDelta);}
        view.subVectors(surface,eye);
        const range=view.length(),projected=Math.max(.001,range);
        const facing=-view.dot(axis)/projected,focus=view.dot(forward)/projected;
        const retained=active.has(key);
        if(facing>.085 && focus>(retained?.963:.982) && range<(compact?1.38:1.46)*(retained?1.06:1)){
          const coverScore=range*range*(.165+20.*(1.-focus));
          best=Math.min(best,coverScore);
        }
      }
      if(best<Infinity)choices.push([key,best*(active.has(key)?.83:1)]);
    }
    choices.sort((a,b)=>a[1]-b[1]);wanted=choices.slice(0,limit).map(c=>c[0]);
    for(const [key,item]of active)if(!wanted.includes(key)){
      active.delete(key);cover(item.run,false);item.dispose();
    }
    load();
  }
  // Keep a program reference when the last close row leaves the
  // view. Preparing needs no network requests or full jacket sheets.
  const finishes=[];
  return {updateView,
    prepare(renderer,scene,camera){
      if(dead||finishes.length)return;
      const geometry=new THREE.BufferGeometry();
      const pending=[];
      for(const marked of [false,true]){
        const texture=new THREE.Texture();
        texture.colorSpace=THREE.SRGBColorSpace;
        const material=rowMaterial(texture,marked);
        finishes.push(material);
        pending.push(renderer.compileAsync(new THREE.Mesh(geometry,material),camera,scene));
      }
      geometry.dispose();
      return Promise.all(pending);
    },
    move(delta,ids){
      doorDelta.copy(delta);doors.clear();for(const id of ids)doors.add(id);
      for(const row of rows)row.moving=row.spines.some(({s})=>doors.has(s.bookId));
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
      for(const m of finishes){m.map.dispose();m.dispose();}
      finishes.length=0;
    }
  };
}
