import { stampLight } from './book-light.js';
// Held books use physical metres below one common camera scale. The native
// Blender meshes use X for the stack, Y toward the spine and Z toward the head.
// In the reader the front faces the camera and the spine sits on its left.
import * as THREE from 'three';
import { paintBookBack, createShelfPaperMaterial } from './book-finish.js';
import { enrich, grain, nativeFold, handDetails, nativeCordMaterial, jacketGeometry, cutLeaves, wrap, shelfLight, handLight } from './binding-tools.js';
import { stock, finishRoughness, signatures, boardGeometry, detailTile } from './shelf-press.js';

const loader=new THREE.TextureLoader();
let leafTemplate;
function stockMaterial(){
  if(!leafTemplate)leafTemplate=createShelfPaperMaterial(new THREE.BufferGeometry(),[]);
  // Reuse the shelf paper maps, including their GPU allocations.
  const {map,roughnessMap,normalMap}=leafTemplate;
  return signatures(new THREE.MeshStandardMaterial({map,roughnessMap,normalMap,roughness:.96,
    normalScale:new THREE.Vector2(.62,.62)}),true);
}
function boardUV(g){
  const {position:p,normal:n}=g.attributes,uv=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const nx=Math.abs(n.getX(i)),ny=Math.abs(n.getY(i)),nz=Math.abs(n.getZ(i));
    if(nx>ny&&nx>nz)uv.push(z/.0288,y/.0288);
    else if(ny>nz)uv.push(x/.0288,z/.0288);
    else uv.push(x/.0288,y/.0288);
  }
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));return g;
}
function cordUV(g){
  const {position:p}=g.attributes,uv=[];
  for(let i=0;i<p.count;i++){
    const u=(p.getZ(i)+.3)/.0022;
    uv.push(.13*p.getY(i),u);
  }
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));return g;
}
function unpack(value){
  const binary=atob(value),data=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)data[i]=binary.charCodeAt(i);
  return new DataView(data.buffer);
}
// Preserve each selected model's original rolled caps, folds, vertex patina,
// bevelled page block and binding threads. UVs are remapped from its large
// production sheet to the one selected print. Face artwork is loaded separately.
function nativeParts(packet){
  const vertex=unpack(packet.mesh),indices=unpack(packet.indices),sets=Array.from({length:4},()=>({
    pos:[],normal:[],color:[],uv:[],faces:[],byIndex:new Map()
  }));
  if(vertex.byteLength%20||indices.byteLength%6)throw new Error('Invalid binding data');
  for(let k=0;k<indices.byteLength;k+=2){
    const v=indices.getUint16(k,true),offset=v*20,part=vertex.getUint8(offset+19);
    if(part>3)continue;
    const set=sets[part];
    if(!set.byIndex.has(v)){
      set.byIndex.set(v,set.pos.length/3);
      const coord=j=>vertex.getInt16(offset+j,true)/32767;
      set.pos.push(-coord(2)/4,coord(4)/4,-coord(0)/4);
      set.normal.push(-coord(8),coord(10),-coord(6));
      if(part===2){
        set.color.push(...[16,17,18].map(j=>vertex.getUint8(offset+j)/255));
        set.uv.push(vertex.getUint16(offset+12,true),vertex.getUint16(offset+14,true));
      }
    }
    set.faces.push(set.byIndex.get(v));
  }
  if(!sets.slice(0,3).every(t=>t.faces.length>0))throw new Error('Incomplete binding');
  return sets.map(({pos,normal,color,uv,faces},part)=>{
    if(!faces.length)return null;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));
    g.setIndex(faces);
    if(part===2){
      const us=uv.filter((x,i)=>i%2===0),vs=uv.filter((x,i)=>i%2===1);
      const lo=[Math.min(...us),Math.min(...vs)],hi=[Math.max(...us),Math.max(...vs)];
      g.setAttribute('uv',new THREE.Float32BufferAttribute(uv.map((x,i)=>(x-lo[i%2])/(hi[i%2]-lo[i%2])),2));
      g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
    }
    return g;
  });
}
function canvasTexture(canvas){
  const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;
}
// WebGL2 allocates immutable texture storage. Release the previous size
// before replacing a preview, even if that first upload was a single frame.
function installPrint(texture,image){
  if(texture.image.width!==image.width||texture.image.height!==image.height){
    texture.dispose();
    texture.source=new THREE.Source(image);
  }else texture.image=image;
  texture.needsUpdate=true;
}
function swatch(color){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=8;
  const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,8,8);return canvas;
}
function blankReverse(canvas,id,color,aspect){
  canvas.width=900;canvas.height=Math.round(900/aspect);
  const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,canvas.width,canvas.height);
  canvas.dataset.bookId=id;canvas.dataset.descriptionWords='0';canvas.dataset.bodyFont='0';
}
export function heldBook(book,slot){
  const id=book.id,print=stock(id),{color,finish}=print;
  const h=slot?.height||.27,w=slot?.width||.052,d=slot?.depth||.18;
  const copy={...slot,print,width:w,height:h,depth:d,bookId:id};
  const scale=.76/h,board=Math.min(.0025,w*.08);
  const group=new THREE.Group(),binding=new THREE.Group(),body=new THREE.Group();
  group.rotation.set(-.055,.48,0);group.add(binding);binding.scale.setScalar(scale);binding.add(body);
  copy.frame=binding.matrixWorld;
  binding.name='Held binding | '+id;
  const materials=new Set(),textures=new Set(),jobs=[];
  let disposed=false;
  const material=options=>{const m=new THREE.MeshStandardMaterial(options);materials.add(m);return m;};
  const attach=(parent,g,m,name)=>{
    const o=new THREE.Mesh(g,m);o.name=name+' | '+id;parent.add(o);return o;
  };
  const replaceCase=()=>{
    for(const o of [...body.children]){
      if(o.material===paper)continue;
      o.geometry.dispose();o.removeFromParent();
    }
  };
  const roughness=finishRoughness(finish);
  const surface={roughness,bumpMap:grain(finish),bumpScale:[.00017,.00021,.00039,.00031][finish],roughnessMap:grain(finish)};
  const leather=material({...surface,color}),paper=stockMaterial();
  materials.add(paper);
  const cords=nativeCordMaterial();materials.add(cords);
  const fittings=handDetails(binding,copy);
  for(const mat of [leather,paper,cords])handLight(mat,false,copy.frame);
  binding.traverse(obj=>{if(obj.isMesh)handLight(obj.material,false,copy.frame);});
  const spineTexture=canvasTexture(swatch(color));textures.add(spineTexture);
  const spine=enrich(material({...surface,vertexColors:true,map:spineTexture}),{spine:true,held:copy});
  const names=['Held boards','Held paper','Held spine','Held endbands'],mats=[leather,paper,spine,cords];
  const piece=(g,part)=>{
    if(part===0){
      const p=g.attributes.position;
      for(let i=0;i<p.count;i++){
        const z=p.getZ(i),coat=THREE.MathUtils.clamp((Math.abs(z)-w*.5+board)/board,0,1);
        p.setZ(i,z-Math.sign(z)*wrap*coat);
      }
      boardUV(g);
    }
    if(part===3)cordUV(g);
    return attach(body,g,mats[part],names[part]);
  };
  // Immediate physical model also serves the two cases outside the v27 pass.
  for(const sign of [-1,1]){
    const g=boardGeometry(false);
    g.scale(board,h,d);g.rotateY(-Math.PI/2);g.translate(0,0,sign*(w-board)/2);
    piece(g,0);
  }
  piece(new THREE.BoxGeometry(.00628,h,w-2*board).translate(-(d-.00628)/2,0,0),0);
  piece(cutLeaves(copy),1);
  const rolled=nativeFold(copy);
  rolled.rotateY(-Math.PI/2);piece(rolled,2);
  // While an individual high-resolution sheet decodes, the user can already
  // examine the identically designed room copy.
  function titlePlate(role,index,texture){
    let refined=false;
    const layer=async high=>{
      const image=await detailTile(role,index,high);
      if(disposed||(!high&&refined))return;
      refined=high;installPrint(texture,image);
    };
    jobs.push(Promise.allSettled([layer(false),layer(true)]));
  }
  if(slot?.access==='desk')jobs.push(detailTile('spines',print.spine,false).then(c=>{
    if(!disposed){installPrint(spineTexture,c);}
  }));
  else titlePlate('spines',print.spine,spineTexture);
  function plate(front,map,width,height,mark=false){
    textures.add(map);
    // Centre an unusual print within the actual trim. A square source or a
    // narrow jacket does not move the physical joint in toward the title.
    map.repeat.set(d/width,h/height);
    map.offset.set(.5-.5*d/width,.5-.5*h/height);
    const coat=mark?roughness:front?Math.min(.723,roughness+.047):.8;
    const mat=enrich(material({...surface,roughness:coat,map,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}),{held:copy,side:front?1:-1});
    const face=jacketGeometry(true,d,h,board);
    if(!front){
      face.rotateZ(Math.PI);
      const uv=face.attributes.uv;
      for(let j=0;j<uv.count;j++)uv.setXY(j,1-uv.getX(j),1-uv.getY(j));
    }
    face.scale(d,h,1);
    const o=attach(binding,face,mat,front?'Held front artwork':'Held back artwork');
    o.position.z=(front?1:-1)*(w/2-.000014);
    if(!front)o.rotation.y=Math.PI;
    o.userData.illustrativeStamp=mark;return o;
  }
  if(book.cover){
    jobs.push(loader.loadAsync(book.cover).then(t=>{
      if(disposed){t.dispose();return;}
      t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;
      const aspect=t.image.width/t.image.height,H=Math.min(h,d/aspect);
      plate(true,t,H*aspect,H);
    }));
  }else if(print.fore>=0){
    const t=canvasTexture(swatch(color));plate(true,t,d,h,true);titlePlate('covers',print.fore,t);
  }
  const backCanvas=document.createElement('canvas');
  if(book.description?.reviewStatus==='reviewed'&&book.description.text){
    paintBookBack(backCanvas,book,color,d/h);
  }else{
    blankReverse(backCanvas,id,color,d/h);
  }
  const backTexture=canvasTexture(backCanvas);
  plate(false,backTexture,d,h,print.rear>=0);
  if(print.rear>=0){
    const originalMark=async()=>{
      const c=await detailTile('stamps',print.rear,false);
      if(disposed)return;
      const side=.026/d*backCanvas.width;
      backCanvas.getContext('2d').drawImage(c,(backCanvas.width-side)/2,.795*backCanvas.height-side/2,side,side);
      backTexture.needsUpdate=true;
    };
    if(print.fore>=0&&!book.description?.text){
      let refined=false;
      const printReverse=async high=>{
        const c=await detailTile('reverse',print.rear,high);
        if(disposed||(refined&&!high))return;
        refined=high;
        backCanvas.getContext('2d').drawImage(c,0,0,backCanvas.width,backCanvas.height);
        backTexture.needsUpdate=true;
      };
      jobs.push(Promise.allSettled([printReverse(false),printReverse(true)]).then(results=>{
        if(!disposed&&results.every(r=>r.status==='rejected'))return originalMark();
      }));
    }else jobs.push(originalMark());
  }
  if(slot&&(slot.wall==='West'||slot.wall==='Desk'||(slot.wall==='South'&&slot.case===0))){
    jobs.push(fetch('./fireside/files/volumes/'+encodeURIComponent(id)+'.json').then(r=>{
      if(!r.ok)throw new Error('Binding packet unavailable');
      return r.json();
    }).then(async packet=>{
      if(disposed)return;
      const geometry=nativeParts(packet);
      // Keep the native case and rolled binding. The cut block below it
      // resolves its recessed fore-edge and individual gatherings.
      replaceCase();geometry.forEach((g,i)=>{
        if(!g)return;
        if(i===1)g.dispose();else piece(g,i);
      });
      if(geometry[3])fittings.native();
      body.userData.nativeBinding=true;
      // The packed back is the saved library description, not a scanned cover.
      if(packet.back==='files/back/'+id+'.png'&&book.description?.reviewStatus==='reviewed'){
        const image=await new THREE.ImageLoader().loadAsync('./fireside/'+packet.back);
        if(!disposed){installPrint(backTexture,image);}
      }
    }));
  }
  return {
    group,backCanvas,dimensions:{width:d*scale,height:h*scale,depth:w*scale},
    ready:Promise.allSettled(jobs),
    dispose(){
      if(disposed)return;
      disposed=true;group.removeFromParent();
      fittings.dispose();
      binding.traverse(o=>{if(o.parent!==binding||o.userData.illustrativeStamp!==undefined)o.geometry?.dispose();});
      materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());
    }
  };
}

// Seven face-up volumes lie on the desk at reading distance. Batch their
// original rolled spines and sewn endbands in two draws. Conversion here
// inverts the reader frame before applying the exact catalogue quaternion.
export async function deskPress(scene,items,spines,spineReady){
  const desk=items.flatMap((s,index)=>s.access==='desk'?[{s,index}]:[]);
  if(!desk.length)return;
  const parts=await Promise.all(desk.map(async({s})=>{
    const response=await fetch('./fireside/files/volumes/'+encodeURIComponent(s.bookId)+'.json');
    if(!response.ok)throw new Error('Desk print data unavailable');
    return nativeParts(await response.json());
  }));
  await spineReady;
  const map=spines.material.map;
  if(!map)return;
  const unframe=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),-Math.PI/2);
  const out=[],rect=spines.geometry.attributes.pressRect;
  for(const part of [2,3]){
    const position=[],normal=[],uv=[],color=[],indices=[],ranges=[];
    const v=new THREE.Vector3();
    for(const [j,{s,index}] of desk.entries()){
      const g=parts[j][part];
      if(!g)continue;
      if(part===3)cordUV(g);
      const a=g.attributes,base=position.length/3;
      const q=s.pose.clone().multiply(unframe),center=new THREE.Vector3().fromArray(s.p);
      for(let k=0;k<a.position.count;k++){
        position.push(...v.fromBufferAttribute(a.position,k).applyQuaternion(q).add(center));
        normal.push(...v.fromBufferAttribute(a.normal,k).applyQuaternion(q).normalize());
        if(part===2)color.push(...v.fromBufferAttribute(a.color,k));
        else uv.push(a.uv.getX(k),a.uv.getY(k));
        if(part===2)uv.push(rect.getX(index)+rect.getZ(index)*a.uv.getX(k),rect.getY(index)+rect.getW(index)*a.uv.getY(k));
      }
      for(const k of g.index.array)indices.push(base+k);
      ranges.push({index,base,count:a.position.count});
    }
    if(!position.length)continue;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));
    if(part===2)g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setIndex(indices);
    stampLight(g,ranges,items);
    const mat=shelfLight(part===2?new THREE.MeshStandardMaterial({map,vertexColors:true,roughness:.64}):nativeCordMaterial());
    const mesh=new THREE.Mesh(g,mat);
    mesh.name=part===2?'Desk · native rolled spines':'Desk · native woven endbands';
    mesh.userData.deskRanges=ranges;mesh.receiveShadow=true;out.push(mesh);
  }
  for(const set of parts)for(const g of set)g?.dispose();
  // Keep all instance matrices available for targeting, but don't draw the
  // seven simplified surfaces under their full-resolution replacements.
  const finish=spines.geometry.attributes.pressFinish;
  for(const {index} of desk)finish.setX(index,-Math.abs(finish.getX(index)));
  finish.needsUpdate=true;scene.add(...out);return out;
}
