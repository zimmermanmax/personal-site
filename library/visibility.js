import * as THREE from 'three';

const box=(...p)=>new THREE.Box3(new THREE.Vector3(p[0],p[1],p[2]),new THREE.Vector3(p[3],p[4],p[5]));
const apertures=[
  box(-.04,0,-8.56,9.04,6.38,-8.24),box(8.84,0,-8.58,9.15,6.38,.08),
  box(5.84,3.35,-.06,8.76,5.95,.29),box(7.3,.65,-.06,8.76,2.9,.29),
  box(4.19,-.1,-.42,5.63,2.88,.59)
];

// The full mesh stays in memory for selecting books. Reject only ranges
// that are entirely outside the view, including their outermost bevels.
export function createVisibility(room,exterior){
  const projection=new THREE.Matrix4(),view=new THREE.Frustum();
  const clusters=[];
  room.traverse(o=>{
    const ranges=o.userData.ranges;
    if(!ranges)return;
    // Refine the shipping bounds after the old sports display and
    // redundant rug layers have been retired. Keep the original index
    // order for raycasts and fold adjacent spans back into single draws.
    const g=o.geometry,stride=3*384;
    const idx=g.index.array,p=g.attributes.position.array,bounds=[];
    for(let i=0;i<idx.length;i+=stride){
      const end=Math.min(i+stride,idx.length);
      let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
      for(let j=i;j<end;j++){
        const k=idx[j]*3;
        if(k===0&&idx[j-j%3]===0&&idx[j-j%3+1]===0&&idx[j-j%3+2]===0)continue;
        const x=p[k],y=p[k+1],z=p[k+2];
        if(x<x0)x0=x;if(x>x1)x1=x;
        if(y<y0)y0=y;if(y>y1)y1=y;
        if(z<z0)z0=z;if(z>z1)z1=z;
      }
      bounds.push(x0<=x1?box(x0,y0,z0,x1,y1,z1).expandByScalar(.014):null);
    }
    o.material=[o.material];o.frustumCulled=false;
    clusters.push(()=>{
      let first=-1;
      g.clearGroups();
      for(let i=0;i<=bounds.length;++i){
        const inside=i!==bounds.length&&bounds[i]&&view.intersectsBox(bounds[i]);
        if(inside&&first===-1)first=i;
        else if(!inside&&first!==-1){
          const end=Math.min(i*stride,g.index.count);
          g.addGroup(first*stride,end-first*stride,0);first=-1;
        }
      }
      o.visible=g.groups.length!==0;
    });
  });
  // Draw opaque interior walls before the expensive foliage and water.
  exterior.traverse(node=>{
    if(node.isMesh&&!node.material.transparent&&node.renderOrder===0)node.renderOrder=60;
    if(node.isGroup)node.renderOrder=2;
  });
  const previous=new THREE.Matrix4();
  return camera=>{
    camera.updateMatrixWorld();
    projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(previous.equals(projection))return;
    previous.copy(projection);view.setFromProjectionMatrix(projection);
    for(const crop of clusters)crop();
    const p=camera.position;
    exterior.visible=p.z>-.25||p.x<.24||p.x>8.78||p.z< -8.14||apertures.some(b=>view.intersectsBox(b));
  };
}
