import { stampLight } from './book-light.js';
// Held books use physical metres below one common camera scale. The native
// Blender meshes use X for the stack, Y toward the spine and Z toward the head.
// In the reader the front faces the camera and the spine sits on its left.
import * as THREE from 'three';
import { credit } from './contributors.js';
import { paintBookBack, createShelfPaperMaterial } from './book-finish.js';
import { tailpiece62, enrich, grain, nativeFold, foldReturns, roundedCase, handDetails, nativeCordMaterial, cordDye, threadPitch, threadStock, liningDepth, jacketGeometry, cutLeaves, wrap, shelfLight, handLight } from './binding-tools.js';
import { stock, finishRoughness, signatures, detailTile, jacketPreview61 } from './shelf-press.js';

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
// The packed native bands run along Z. Read each cross-section separately
// so an arched band and a straight band wind like the matching shelf yarn.
// Only the angular seam and the cut ends need separate texture coordinates.
function cordUV(g,s){
  const {position:p,normal:n}=g.attributes,indices=g.index.array;
  const pos=Array.from(p.array),norm=Array.from(n.array),uv=[],rings=new Map(),seam=new Map(),caps=new Map();
  let lo=Infinity,hi=-Infinity;
  const ringAt=i=>rings.get(Math.sign(p.getY(i))*(1+p.getZ(i)));
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),key=Math.sign(y)*(1+z);
    lo=Math.min(lo,z);hi=Math.max(hi,z);
    if(!rings.has(key))rings.set(key,{x:0,y:0,points:new Set()});
    const ring=rings.get(key),point=x+','+y;
    if(!ring.points.has(point)){ring.x+=x;ring.y+=y;ring.points.add(point);}
  }
  for(const r of rings.values()){r.x/=r.points.size;r.y/=r.points.size;}
  const pitch=threadPitch(s);
  for(let i=0;i<p.count;i++){
    const r=ringAt(i);
    let u=Math.atan2(p.getY(i)-r.y,p.getX(i)-r.x)/(2*Math.PI);
    if(Math.abs(u)<.003)u=0;
    uv.push(u<0?u+1:u,pitch*(p.getZ(i)-lo)/(hi-lo));
  }
  const alias=(map,i,u,v)=>{
    if(map.has(i))return map.get(i);
    const j=pos.length/3;map.set(i,j);
    pos.push(p.getX(i),p.getY(i),p.getZ(i));
    norm.push(n.getX(i),n.getY(i),n.getZ(i));uv.push(u,v);
    return j;
  };
  for(let k=0;k<indices.length;k+=3){
    const a=indices[k],b=indices[k+1],c=indices[k+2];
    const cap=p.getZ(a)===p.getZ(b)&&p.getZ(a)===p.getZ(c);
    const x=uv[2*a],y=uv[2*b],z=uv[2*c];
    if(!cap&&Math.max(x,y,z)-Math.min(x,y,z)<.5)continue;
    for(let j=k;j<k+3;j++){
      const i=indices[j],r=ringAt(i);
      if(cap)indices[j]=alias(caps,i,(p.getX(i)-r.x)/.0022,(p.getY(i)-r.y)/.0022);
      else if(uv[2*i]<.5)indices[j]=alias(seam,i,uv[2*i]+1,uv[2*i+1]);
    }
  }
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(norm,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  return g;
}
function unpack(value){
  const binary=atob(value),data=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)data[i]=binary.charCodeAt(i);
  return new DataView(data.buffer);
}
// Preserve each selected model's original rolled caps, folds, vertex patina,
// bevelled page block and binding threads. UVs are remapped from its large
// production sheet to the one selected print. Face artwork is loaded separately.
function nativeParts(packet,s=null){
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
    if(part===2&&s?.wall==='South'&&s.case!==0)foldReturns(g,true);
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
// One filtered lookup of the original jacket. A mild positive-weight
// interpolation only when magnifying. Texel centres and the original mip
// gradients stay fixed. Turn it off at oblique or extreme enlargements.
function underGlass61(mat){
  const prior=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  const source=THREE.ShaderChunk.map_fragment;
  if(!source.includes('texture2D( map, vMapUv )'))return;
  const sample=source.replace('vec4 sampledDiffuseColor = texture2D( map, vMapUv );',`
    vec2 extent61=vec2(textureSize(map,0));
    vec2 dx61=dFdx(vMapUv),dy61=dFdy(vMapUv);
    vec2 a61=dx61*extent61,b61=dy61*extent61;
    float x61=dot(a61,a61),y61=dot(b61,b61),z61=dot(a61,b61);
    vec2 eig61=vec2(.5*(x61+y61),length(vec2(.5*(x61-y61),z61)));
    float gate61=(1.-smoothstep(.24,.71,eig61.x+eig61.y))*smoothstep(.038,.135,eig61.x-eig61.y);
    vec2 f61=fract(vMapUv*extent61-.5);
    vec2 shift61=(smoothstep(vec2(0.),vec2(1.),f61)-f61)*(.32*gate61);
    vec4 sampledDiffuseColor=textureGrad(map,vMapUv+shift61/extent61,dx61,dy61);`);
  mat.onBeforeCompile=(shader,renderer)=>{
    prior.call(mat,shader,renderer);
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',sample);
  };
  mat.customProgramCacheKey=()=>key+'-retained61';
}
export function heldBook(book,slot){
  const id=book.id,print=stock(id),{color,finish}=print;
  const h=slot?.height||.27,w=slot?.width||.052,d=slot?.depth||.18;
  const copy={...slot,book,print,width:w,height:h,depth:d,bookId:id};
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
      if(o.material===paper||o===caseMesh)continue;
      o.geometry.dispose();o.removeFromParent();
    }
  };
  const roughness=finishRoughness(finish);
  const surface={roughness,bumpMap:grain(finish),bumpScale:[.00017,.00021,.00039,.00031][finish],roughnessMap:grain(finish)};
  const leather=material({...surface,color}),paper=stockMaterial();
  materials.add(paper);
  const cords=nativeCordMaterial(copy);materials.add(cords);
  const fittings=handDetails(binding,copy);
  for(const mat of [leather,paper,cords])handLight(mat,false,copy.frame);
  binding.traverse(obj=>{if(obj.isMesh)handLight(obj.material,false,copy.frame);});
  const spineTexture=canvasTexture(swatch(color));textures.add(spineTexture);
  const spine=enrich(material({...surface,vertexColors:true,map:spineTexture}),{spine:true,held:copy});
  const names=['Held boards','Held paper','Held spine','Held endbands'],mats=[leather,paper,spine,cords];
  const piece=(g,part)=>{
    if(part===0)boardUV(g);
    if(part===3)cordUV(g,copy);
    return attach(body,g,mats[part],names[part]);
  };
  const caseMesh=piece(roundedCase(copy),0);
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
    if(front&&book.cover&&!mark)underGlass61(mat);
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
    // Keep the visible shelf print in place through a slow or failed decode.
    // Only the new tile belongs to this book. The shared sheet keeps serving
    // its shelf. The original pixels replace the preview without a reprint.
    const preview61=jacketPreview61(book);
    const face61=preview61?plate(true,canvasTexture(preview61),d,h):null;
    jobs.push(loader.loadAsync(book.cover).then(t=>{
      if(disposed){t.dispose();return;}
      t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;
      const aspect=t.image.width/t.image.height,H=Math.min(h,d/aspect);
      if(!face61){plate(true,t,H*aspect,H);return;}
      const map=face61.material.map;
      map.repeat.set(d/(H*aspect),h/H);
      map.offset.set(.5-.5*map.repeat.x,.5-.5*map.repeat.y);
      installPrint(map,t.image);
      t.dispose();
    }));
  }else if(print.fore>=0){
    const t=canvasTexture(swatch(color));plate(true,t,d,h,true);titlePlate('covers',print.fore,t);
  }
  const backCanvas=document.createElement('canvas');
  let creditLines71=null;
  if(book.description?.reviewStatus==='reviewed'&&book.description.text){
    const full=credit(book);
    if(full&&full!==book.author&&book.description.bookId===id&&(!slot||slot.bookId===id)){
      // Fit long credits between whole names or roles. Use the approved
      // string itself, without maintaining a second copy of the wording.
      const cut=({16248652:43,17397466:29,28375091:47,28820024:35,
                  337517:26,62961070:46,79766:57})[id];
      creditLines71=cut&&full[cut]===' '?[full.slice(0,cut),full.slice(cut+1)]:[full];
    }
    // The saved library descriptions used the catalog paper and light
    // footer ink. The gallery has always used the live press palette.
    const saved71=creditLines71&&slot&&!(slot.wall==='South'&&slot.case!==0)&&/^#[a-f0-9]{6}$/i.test(book.color);
    paintBookBack(backCanvas,book,saved71?book.color:color,d/h,creditLines71);
    tailpiece62(backCanvas,copy,false,saved71?backCanvas:null);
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
        if(high)tailpiece62(c,copy,true);
        backCanvas.getContext('2d').drawImage(c,0,0,backCanvas.width,backCanvas.height);
        backTexture.needsUpdate=true;
      };
      jobs.push(Promise.allSettled([printReverse(false),printReverse(true)]).then(results=>{
        if(!disposed&&results.every(r=>r.status==='rejected'))return originalMark();
      }));
    }else jobs.push(originalMark());
  }
  if(slot){
    const base=slot.wall==='South'&&slot.case!==0?'./assets/gallery34/':'./fireside/files/volumes/';
    jobs.push(fetch(base+encodeURIComponent(id)+'.json').then(r=>{
      if(!r.ok)throw new Error('Binding packet unavailable');
      return r.json();
    }).then(async packet=>{
      if(disposed)return;
      const geometry=nativeParts(packet,copy);
      // Retain the measured case and cut leaves. Only swap the printed
      // spine and wound bands when the packed native model arrives.
      replaceCase();geometry.forEach((g,i)=>{
        if(!g)return;
        if(i<2)g.dispose();else piece(g,i);
      });
      if(geometry[3])fittings.native();
      body.userData.nativeBinding=true;
      // The packed back is the saved library description, not a scanned cover.
      // Keep the corrected description in place when the native mesh arrives.
      if(!creditLines71&&packet.back==='files/back/'+id+'.png'&&book.description?.reviewStatus==='reviewed'){
        const image=await new THREE.ImageLoader().loadAsync('./fireside/'+packet.back+(id==='12589218'?'?v=48':''));
        if(!disposed){
          if(tailpiece62(backCanvas,copy,false,image))backTexture.needsUpdate=true;
          else installPrint(backTexture,image);
        }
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
    const position=[],normal=[],uv=[],color=[],yarn=[],indices=[],ranges=[];
    const v=new THREE.Vector3();
    for(const [j,{s,index}] of desk.entries()){
      const g=parts[j][part];
      if(!g)continue;
      if(part===3)cordUV(g,s);
      const cotton=part===3?cordDye(s):null,stock=cotton&&threadStock(s);
      const a=g.attributes,base=position.length/3;
      const q=s.pose.clone().multiply(unframe),center=new THREE.Vector3().fromArray(s.p);
      for(let k=0;k<a.position.count;k++){
        position.push(...v.fromBufferAttribute(a.position,k).applyQuaternion(q).add(center));
        normal.push(...v.fromBufferAttribute(a.normal,k).applyQuaternion(q).normalize());
        if(part===2)color.push(...v.fromBufferAttribute(a.color,k));
        else {yarn.push(...stock);color.push(cotton.r,cotton.g,cotton.b);uv.push(a.uv.getX(k),a.uv.getY(k));}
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
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setIndex(indices);
    if(part===3)g.setAttribute('yarn',new THREE.Float32BufferAttribute(yarn,4));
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
