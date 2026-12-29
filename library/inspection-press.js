// Held books use physical metres below one common camera scale. The native
// Blender meshes use X for the stack, Y toward the spine and Z toward the head.
// In the reader the front faces the camera and the spine sits on its left.
import * as THREE from 'three';
import { paintBookBack, createShelfPaperMaterial } from './book-finish.js';
import { stock, finishRoughness, signatures, boardGeometry, foldedSpine, crownHeight, detailTile } from './shelf-press.js';

const loader=new THREE.TextureLoader(),grainMaps=new Map();
let leafTemplate;
function hash(id){
  let n=0;
  for(const c of id)n=(Math.imul(n,31)+c.charCodeAt(0))>>>0;
  return n;
}
function grain(type){
  if(grainMaps.has(type))return grainMaps.get(type);
  const n=128,pixels=new Uint8Array(n*n*4);
  let seed=3427+type;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    const noise=(seed/4294967296-.5);
    const weave=type===2?Math.sin(x*Math.PI*.5)*Math.sin(y*Math.PI*.5)*.41:0;
    const i=4*(x+y*n);
    pixels[i]=128+80*(noise+weave);pixels[i+1]=231-33*(noise+weave);
    pixels[i+2]=0;pixels[i+3]=255;
  }
  const t=new THREE.DataTexture(pixels,n,n);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(3,5);
  t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.needsUpdate=true;
  grainMaps.set(type,t);return t;
}
function stockMaterial(){
  if(!leafTemplate)leafTemplate=createShelfPaperMaterial(new THREE.BufferGeometry(),[]);
  // Reuse the shelf paper maps, including their GPU allocations.
  const {map,roughnessMap,normalMap}=leafTemplate;
  return signatures(new THREE.MeshStandardMaterial({map,roughnessMap,normalMap,roughness:.96,
    normalScale:new THREE.Vector2(.62,.62)}),true);
}
function leafUV(g,id,w){
  const {position:p,normal:n}=g.attributes,k=hash(id),a=(k&1023)/1024,b=((k>>>10)&2047)/2048;
  const uv=[],detail=[];
  for(let i=0;i<p.count;i++){
    const across=Math.abs(n.getY(i))>.5?p.getX(i):p.getY(i);
    uv.push(across/.12+a,-p.getZ(i)/.064+b);detail.push(b,p.getZ(i)/w);
  }
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute('paperDetail',new THREE.Float32BufferAttribute(detail,2));
  return g;
}
function boardUV(g){
  const p=g.attributes.position,uv=[];
  for(let i=0;i<p.count;i++)uv.push(p.getX(i)*6,p.getY(i)*3.6);
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));return g;
}
function cordUV(g){
  const {position:p}=g.attributes,color=[],uv=[];
  for(let i=0;i<p.count;i++){
    const band=Math.floor((p.getZ(i)+.3)*1280)%4;
    color.push(...(band===0||band===3?[.13,.052,.029]:[.78,.549,.287]));uv.push(p.getX(i),p.getY(i));
  }
  g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));return g;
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
  const scale=.76/h,board=Math.min(.0025,w*.08);
  const group=new THREE.Group(),binding=new THREE.Group(),body=new THREE.Group();
  group.rotation.set(-.055,.48,0);group.add(binding);binding.scale.setScalar(scale);binding.add(body);
  binding.name='Held binding | '+id;
  const materials=new Set(),textures=new Set(),jobs=[];
  let disposed=false;
  const material=options=>{const m=new THREE.MeshStandardMaterial(options);materials.add(m);return m;};
  const attach=(parent,g,m,name)=>{
    const o=new THREE.Mesh(g,m);o.name=name+' | '+id;parent.add(o);return o;
  };
  const removeBody=()=>{
    for(const o of [...body.children]){o.geometry.dispose();o.removeFromParent();}
  };
  const roughness=finishRoughness(finish);
  const surface={roughness,bumpMap:grain(finish),bumpScale:[.00017,.00021,.00039,.00031][finish],roughnessMap:grain(finish)};
  const leather=material({...surface,color}),paper=stockMaterial();
  materials.add(paper);
  const cords=material({vertexColors:true,roughness:.87});
  const spineTexture=canvasTexture(swatch(color));textures.add(spineTexture);
  const spine=material({...surface,vertexColors:true,map:spineTexture});
  const names=['Held boards','Held paper','Held spine','Held endbands'],mats=[leather,paper,spine,cords];
  const piece=(g,part)=>{
    if(part===0)boardUV(g);
    if(part===1)leafUV(g,id,w-2*board);
    if(part===3)cordUV(g);
    return attach(body,g,mats[part],names[part]);
  };
  // Immediate physical model also serves the two cases outside the v27 pass.
  for(const sign of [-1,1]){
    const g=boardGeometry();
    g.scale(board,h,d);g.rotateY(-Math.PI/2);g.translate(0,0,sign*(w-board)/2);
    piece(g,0);
  }
  piece(new THREE.BoxGeometry(.005,h,w-2*board).translate(-(d-.005)/2,0,0),0);
  piece(new THREE.BoxGeometry(d-.012,h-.01,w-2*board),1);
  const rolled=foldedSpine(true);
  rolled.scale(w-.00017,h-.000055,crownHeight(print));
  rolled.rotateY(-Math.PI/2);rolled.translate(-d/2+.000205,0,0);piece(rolled,2);
  if(finish>=2)for(const sign of [-1,1]){
    const g=new THREE.CylinderGeometry(.001,.001,w-.0048,8,44,true);
    g.rotateX(Math.PI/2);g.translate(-d/2+.00586,sign*(h/2-.00488),0);piece(g,3);
  }
  // While an individual high-resolution sheet decodes, the user can already
  // examine the identically designed room copy.
  function titlePlate(role,index,texture){
    let refined=false;
    const layer=async high=>{
      const image=await detailTile(role,index,high);
      if(disposed||(!high&&refined))return;
      refined=high;texture.image=image;texture.needsUpdate=true;
    };
    jobs.push(Promise.allSettled([layer(false),layer(true)]));
  }
  if(slot?.access==='desk')jobs.push(detailTile('spines',print.spine,false).then(c=>{
    if(!disposed){spineTexture.image=c;spineTexture.needsUpdate=true;}
  }));
  else titlePlate('spines',print.spine,spineTexture);
  function plate(front,map,width,height,mark=false){
    textures.add(map);
    const mat=material({...surface,roughness:mark?roughness:.80,map,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    const o=attach(binding,new THREE.PlaneGeometry(width,height),mat,front?'Held front artwork':'Held back artwork');
    o.position.z=(front?1:-1)*(w/2+.000065);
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
    const t=canvasTexture(swatch(color));plate(true,t,d-.0011,h-.0011,true);titlePlate('covers',print.fore,t);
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
    jobs.push(detailTile('stamps',print.rear,false).then(c=>{
      if(disposed)return;
      const side=.026/d*backCanvas.width;
      backCanvas.getContext('2d').drawImage(c,(backCanvas.width-side)/2,.795*backCanvas.height-side/2,side,side);
      backTexture.needsUpdate=true;
    }));
  }
  if(slot&&(slot.wall==='West'||slot.wall==='Desk'||(slot.wall==='South'&&slot.case===0))){
    jobs.push(fetch('./fireside/files/volumes/'+encodeURIComponent(id)+'.json').then(r=>{
      if(!r.ok)throw new Error('Binding packet unavailable');
      return r.json();
    }).then(async packet=>{
      if(disposed)return;
      const geometry=nativeParts(packet);
      removeBody();geometry.forEach((g,i)=>{if(g)piece(g,i);});
      body.userData.nativeBinding=true;
      // The packed back is the saved library description, not a scanned cover.
      if(packet.back==='files/back/'+id+'.png'&&book.description?.reviewStatus==='reviewed'){
        const image=await new THREE.ImageLoader().loadAsync('./fireside/'+packet.back);
        if(!disposed){backTexture.image=image;backTexture.needsUpdate=true;}
      }
    }));
  }
  return {
    group,backCanvas,dimensions:{width:d*scale,height:h*scale,depth:w*scale},
    ready:Promise.allSettled(jobs),
    dispose(){
      if(disposed)return;
      disposed=true;group.removeFromParent();
      binding.traverse(o=>o.geometry?.dispose());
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
        color.push(...v.fromBufferAttribute(a.color,k));
        if(part===2)uv.push(rect.getX(index)+rect.getZ(index)*a.uv.getX(k),rect.getY(index)+rect.getW(index)*a.uv.getY(k));
      }
      for(const k of g.index.array)indices.push(base+k);
      ranges.push({index,base,count:a.position.count});
    }
    if(!position.length)continue;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
    if(part===2)g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setIndex(indices);
    const mat=new THREE.MeshStandardMaterial({map:part===2?map:null,vertexColors:true,roughness:part===2?.67:.82});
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
