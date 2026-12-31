import * as THREE from 'three';

const box=(...p)=>new THREE.Box3(new THREE.Vector3(p[0],p[1],p[2]),new THREE.Vector3(p[3],p[4],p[5]));
const apertures=[
  box(-.04,0,-8.56,9.04,6.38,-8.24),box(8.84,0,-8.58,9.15,6.38,.08),
  box(5.84,3.35,-.06,8.76,5.95,.29),box(7.3,.65,-.06,8.76,2.9,.29),
  box(4.19,-.1,-.42,5.63,2.88,.59)
];

// A grove batch can span the entire property. Test contiguous ranges
// after the spray expansion and preserve their exact order. The material
// writes depth and blends the fractional needle coverage over the snow.
function groveVisibility(exterior){
  const view=new THREE.Frustum(),projection=new THREE.Matrix4();
  const previous=new THREE.Matrix4(),updates=[];
  // Non-indexed spray triangles share the same sequential source.
  let linear;
  function linearOrder(n){
    if(!linear||linear.length<n){
      linear=new Uint32Array(2**Math.ceil(Math.log2(n)));
      for(let i=0;i<linear.length;i++)linear[i]=i;
    }
    return linear.subarray(0,n);
  }
  exterior.updateWorldMatrix(true,true);
  exterior.traverse(o=>{
    if(!o.isMesh||!o.visible||Array.isArray(o.material)||o.material.transparent)return;
    const g=o.geometry,point=g.attributes.position;
    if(!point||point.itemSize!==3||point.isInterleavedBufferAttribute)return;
    if(o.isInstancedMesh){
      if(!g.attributes.sourcePart||!g.attributes.sprig||o.instanceColor)return;
      // Only the immutable tree specimens share this batch. Keep the
      // complete sphere for Three's sort and frustum check at every eye.
      o.computeBoundingSphere();g.computeBoundingBox();
      const a=o.instanceMatrix,source=a.array.slice(),m=new THREE.Matrix4();
      a.setUsage(THREE.DynamicDrawUsage);
      const boxes=Array.from({length:o.count},(_,i)=>{
        m.fromArray(source,16*i).premultiply(o.matrixWorld);
        return g.boundingBox.clone().applyMatrix4(m).expandByScalar(.014);
      });
      const kept=new Uint32Array(o.count);kept.fill(0xffffffff);
      updates.push(()=>{
        let n=0,changed=false;
        for(let i=0;i<boxes.length;i++)if(view.intersectsBox(boxes[i])){
          if(kept[n]!==i){
            kept[n]=i;changed=true;
            a.array.set(source.subarray(i*16,i*16+16),16*n);
          }
          n++;
        }
        if(changed)a.needsUpdate=true;
        o.count=n;o.visible=n>0;
      });
      return;
    }
    const index=g.index?.array,n=index?index.length:point.count;
    if(n<60000||!g.attributes.lightSample||!/^CARRIAGE_LANDSCAPE_BATCH_[0-9]+$/.test(o.name))return;
    if(g.groups.length||g.drawRange.start!==0||g.drawRange.count<n)return;
    const p=point.array,boxes=[],step=3*128;
    for(let i=0;i<n;i+=step){
      let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
      for(let j=i,end=Math.min(i+step,n);j<end;j++){
        const k=3*(index?index[j]:j),x=p[k],y=p[k+1],z=p[k+2];
        x0=Math.min(x0,x);x1=Math.max(x1,x);
        y0=Math.min(y0,y);y1=Math.max(y1,y);
        z0=Math.min(z0,z);z1=Math.max(z1,z);
      }
      boxes.push(box(x0,y0,z0,x1,y1,z1).applyMatrix4(o.matrixWorld).expandByScalar(.014));
    }
    o.material=[o.material];
    // The visible triangles still appear in source order. Pack their
    // original indices instead of redrawing short gaps between ranges.
    if(!index&&g.attributes.sprig){
      const order=linearOrder(n);
      const stream=new THREE.BufferAttribute(new order.constructor(n),1);
      stream.setUsage(THREE.DynamicDrawUsage);
      stream.onUpload(function(){this.clearUpdateRanges();});
      g.setIndex(stream);
      const kept=new Uint32Array(boxes.length);
      const spans=boxes.map((_,i)=>order.subarray(i*step,(i+1)*step));
      updates.push(()=>{
        let slot=0,count=0,first=n,end=0;
        for(let i=0;i<boxes.length;i++)if(view.intersectsBox(boxes[i])){
          const span=spans[i];
          if(kept[slot]!==i+1){
            kept[slot]=i+1;
            stream.array.set(span,count);
            first=Math.min(first,count);end=count+span.length;
          }
          count+=span.length;slot++;
        }
        if(first<end){
          // A coarse object rejection can postpone the last upload.
          // Include its outstanding range if this camera moves again.
          for(const r of stream.updateRanges){
            first=Math.min(first,r.start);end=Math.max(end,r.start+r.count);
          }
          stream.clearUpdateRanges();stream.addUpdateRange(first,end-first);
          stream.needsUpdate=true;
        }
        o.visible=count>0;
        if(!count)g.clearGroups();
        else if(g.groups.length)g.groups[0].count=count;
        else g.addGroup(0,count,0);
      });
      return;
    }
    updates.push(()=>{
      // Bridge short gaps. This submits a little harmless offscreen
      // geometry in exchange for substantially fewer driver calls.
      let start=-1,last=-1;
      g.clearGroups();
      for(let i=0;i<boxes.length;i++)if(view.intersectsBox(boxes[i])){
        if(start<0)start=i;
        else if(i-last>21){
          g.addGroup(start*step,(last+1-start)*step,0);
          start=i;
        }
        last=i;
      }
      if(start>=0)g.addGroup(start*step,Math.min((last+1)*step,n)-start*step,0);
      o.visible=start>=0;
    });
  });
  return (camera,clip)=>{
    // Pane captures intentionally draw the room without the grove.
    if(!exterior.visible||camera.userData.pane||previous.equals(clip))return;
    previous.copy(clip);
    // Include the outer subpixel offsets of the changing walk lens
    // and the four still exposures, including portrait displays.
    projection.copy(clip);
    const e=projection.elements;
    for(let i=0;i<16;i+=4){e[i]/=1.01;e[i+1]/=1.01;}
    view.setFromProjectionMatrix(projection);
    for(const update of updates)update();
  };
}

// The full mesh stays in memory for selecting books. Reject only ranges
// that are entirely outside the view, including their outermost bevels.
export function createVisibility(room,exterior,books){
  const projection=new THREE.Matrix4(),view=new THREE.Frustum();
  // The smaller runs use a slightly wider cone too, so a jittered
  // walking or still exposure cannot see a newly trimmed edge.
  const guarded=new THREE.Frustum(),wide=new THREE.Matrix4();
  const clusters=[];
  room.traverse(o=>{
    const ranges=o.userData.ranges;
    if(!ranges)return;
    // Refine the shipping bounds after the old sports display and
    // redundant rug layers have been retired. Keep the original index
    // order for raycasts and fold adjacent spans back into single draws.
    // Keep the original 384-triangle blocks, reject eight at a time,
    // and store small end runs as unpadded source floats (~2.4 MiB).
    const g=o.geometry,stride=3*384,step=3*32;
    const idx=g.index.array,p=g.attributes.position.array;
    const blocks=[],clustersOfEight=[],edges=new Float32Array(Math.ceil(idx.length/step)*6);
    const scratch=new THREE.Box3();
    for(let i=0,k=0;i<idx.length;i+=step,k+=6){
      const end=Math.min(i+step,idx.length);
      let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
      for(let j=i;j<end;j++){
        const v=idx[j]*3;
        if(v===0&&idx[j-j%3]===0&&idx[j-j%3+1]===0&&idx[j-j%3+2]===0)continue;
        const x=p[v],y=p[v+1],z=p[v+2];
        if(x<x0)x0=x;if(x>x1)x1=x;
        if(y<y0)y0=y;if(y>y1)y1=y;
        if(z<z0)z0=z;if(z>z1)z1=z;
      }
      edges[k]=x0;edges[k+1]=y0;edges[k+2]=z0;
      edges[k+3]=x1;edges[k+4]=y1;edges[k+5]=z1;
      if(i%stride===0)blocks.push(new THREE.Box3());
      if(i%(8*stride)===0)clustersOfEight.push(new THREE.Box3());
      if(x0>x1)continue;
      scratch.min.set(x0,y0,z0);scratch.max.set(x1,y1,z1);
      scratch.expandByScalar(.014);
      blocks[blocks.length-1].union(scratch);
      clustersOfEight[clustersOfEight.length-1].union(scratch);
    }
    function touches(i){
      const k=6*i;
      if(edges[k]>edges[k+3])return false;
      scratch.min.fromArray(edges,k);scratch.max.fromArray(edges,k+3);
      return guarded.intersectsBox(scratch.expandByScalar(.014));
    }
    // Tighten only the ends of existing draws. Trim whole triangle
    // runs beyond the padded frustum without increasing the group
    // count, changing the source index, or touching pane captures.
    function submit(first,last,bridge){
      let a=first*(stride/step),b=Math.min((last+1)*(stride/step),edges.length/6);
      if(bridge>1){
        while(a<b&&!touches(a))a++;
        while(a<b&&!touches(b-1))b--;
      }
      if(a<b)g.addGroup(a*step,Math.min(b*step,idx.length)-a*step,0);
    }
    o.material=[o.material];o.frustumCulled=false;
    clusters.push(bridge=>{
      let first=-1,last=-1;
      g.clearGroups();
      for(let h=0;h<clustersOfEight.length;h++){
        const parent=clustersOfEight[h];
        if(parent.isEmpty()||!view.intersectsBox(parent))continue;
        for(let i=h*8,end=Math.min(i+8,blocks.length);i<end;i++){
          if(blocks[i].isEmpty()||!view.intersectsBox(blocks[i]))continue;
          if(first<0)first=i;
          else if(i-last>bridge){
            submit(first,last,bridge);
            first=i;
          }
          last=i;
        }
      }
      if(first>=0)submit(first,last,bridge);
      o.visible=g.groups.length>0;
    });
  });
  // Draw opaque interior walls before the expensive foliage and water.
  exterior.traverse(node=>{
    if(node.isMesh&&!node.material.transparent&&node.renderOrder===0)node.renderOrder=60;
    if(node.isGroup)node.renderOrder=2;
  });
  const grove=groveVisibility(exterior);
  const previous=new THREE.Matrix4();
  return visibleBindings67(camera=>{
    camera.updateMatrixWorld();
    projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(previous.equals(projection))return;
    previous.copy(projection);view.setFromProjectionMatrix(projection);
    // Save driver calls by bridging at most four short gaps. Preserve
    // the exact original submission ranges for reflection captures.
    const bridge=camera.userData.pane?1:5;
    if(bridge>1){
      const e=wide.copy(projection).elements;
      for(let i=0;i<16;i+=4){e[i]/=1.012;e[i+1]/=1.012;}
      guarded.setFromProjectionMatrix(wide);
    }
    for(const crop of clusters)crop(bridge);
    const p=camera.position;
    exterior.visible=p.z>-.25||p.x<.24||p.x>8.78||p.z< -8.14||apertures.some(b=>view.intersectsBox(b));
    grove(camera,projection);
  },books);
}

// Keep the complete indexed catalog for picking, door travel, holding,
// desk stacks and detailed press transfers. The renderer sees a compact
// view of those same streams, in their original order. No book changes
// resolution here. The mirror reuses this path with its own projection.
function visibleBindings67(crop,books){
  if(!books)return crop;
  const {volumes,items,spines,boards,backs,pages,artwork,fittings}=books;
  const root=volumes.parent;
  const view=new THREE.Frustum(),clip=new THREE.Matrix4(),last=new THREE.Matrix4();
  const box=new THREE.Box3(),rows=new Map(items.map((s,i)=>[s.bookId,i]));
  const live=new Uint8Array(items.length),streams=[];
  const seq=items.map((s,i)=>i);
  function stream(owner,indices){
    if(!owner?.isInstancedMesh||owner.parent!==root||owner.count!==indices.length||
       owner.count<32||indices.some(i=>!Number.isInteger(i)||i<0||i>=items.length))return;
    const source=owner.geometry;
    const g=new THREE.BufferGeometry();
    if(source.index)g.setIndex(source.index);
    const pairs=[];
    function pair(attribute){
      const copy=attribute.clone();
      copy.setUsage(THREE.DynamicDrawUsage);
      pairs.push([attribute,copy,attribute.version]);
      return copy;
    }
    for(const [k,a] of Object.entries(source.attributes))g.setAttribute(k,a.isInstancedBufferAttribute?pair(a):a);
    const visible=new THREE.InstancedMesh(g,owner.material,owner.count);
    visible.instanceMatrix=pair(owner.instanceMatrix);
    if(owner.instanceColor)visible.instanceColor=pair(owner.instanceColor);
    visible.receiveShadow=owner.receiveShadow;
    visible.frustumCulled=owner.frustumCulled;visible.boundingSphere=owner.boundingSphere;
    visible.name=owner.name;
    visible.renderOrder=owner.renderOrder;
    // Each original mesh is rooted in the untransformed scene. All motion
    // is in its instance matrices. Keep its channels as the canonical copy.
    root.remove(owner);root.add(visible);
    const retained=new Uint32Array(owner.count);
    for(let i=0;i<retained.length;i++)retained[i]=i;
    streams.push(changed=>{
      visible.visible=owner.visible;
      // Keep the common prefix and suffix of the two ordered lists.
      // On growth, restore all newly visible rows even if an old key remains.
      let n=visible.count,first=n,end=0;
      if(changed){
        n=0;
        for(let i=0;i<indices.length;i++)if(live[indices[i]]){
          if(retained[n]!==i){
            retained[n]=i;
            if(n<first)first=n;
            end=n+1;
          }
          n++;
        }
        if(n>visible.count)end=n;
        visible.count=n;
      }
      for(const p of pairs){
        const a=p[0],b=p[1];
        const edited=p[2]!==a.version;
        const lo=edited?0:first,hi=edited?n:end;
        p[2]=a.version;
        if(hi<=lo)continue;
        const v=a.array,d=b.array,w=a.itemSize;
        for(let i=lo,j=lo*w;i<hi;i++){
          const start=retained[i]*w;
          for(let k=0;k<w;k++)d[j++]=v[start+k];
        }
        // A pane, a pick or a culled draw may precede the upload. Merge
        // with any pending interval. Discard its hidden tail, which is
        // always restored on growth. Three clears the range on upload.
        const pending=b.updateRanges[0];
        if(pending){
          const stop=Math.min(n*w,Math.max(pending.start+pending.count,hi*w));
          pending.start=Math.min(pending.start,lo*w);
          pending.count=stop-pending.start;
        }else b.addUpdateRange(lo*w,(hi-lo)*w);
        b.needsUpdate=true;
      }
    });
  }
  for(const m of [spines,pages,backs])stream(m,seq);
  stream(boards,seq.flatMap(i=>[i,i]));
  for(const {mesh,records}of fittings.batches)stream(mesh,records.map(r=>r.s.index));
  for(const {mesh,rest}of artwork.batches)stream(mesh,rest.map(r=>rows.get(r.bookId)));
  let version=-1;
  return camera=>{
    crop(camera);
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    let membershipChanged=false;
    const changed=version!==volumes.instanceMatrix.version||!last.equals(clip);
    if(changed){
      last.copy(clip);version=volumes.instanceMatrix.version;
      const p=clip.elements;
      // Allow for the outermost jitter sample at narrow phone resolutions.
      for(let i=0;i<16;i+=4){p[i]/=1.018;p[i+1]/=1.018;}
      view.setFromProjectionMatrix(clip);
      const a=volumes.instanceMatrix.array;
      for(let i=0,j=0;i<items.length;i++,j+=16){
        // Stack order can change during inspection. All desk copies stay
        // enabled. A rotated door contributes its full projected extent.
        if(items[i].access==='desk'){if(!live[i])membershipChanged=true;live[i]=1;continue;}
        const x=a[j+12],y=a[j+13],z=a[j+14];
        const ex=.5*(Math.abs(a[j])+Math.abs(a[j+4])+Math.abs(a[j+8]))+.016;
        const ey=.5*(Math.abs(a[j+1])+Math.abs(a[j+5])+Math.abs(a[j+9]))+.016;
        const ez=.5*(Math.abs(a[j+2])+Math.abs(a[j+6])+Math.abs(a[j+10]))+.016;
        box.min.set(x-ex,y-ey,z-ez);box.max.set(x+ex,y+ey,z+ez);
        const bit=view.intersectsBox(box)?1:0;
        if(live[i]!==bit){live[i]=bit;membershipChanged=true;}
      }
    }
    for(const update of streams)update(membershipChanged);
  };
}
