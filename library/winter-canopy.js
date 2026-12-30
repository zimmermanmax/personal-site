import * as THREE from 'three';
import {applySnowMaterial} from './snow-material.js';

// Ground cover follows the exported elevation and actual banks. Points and
// triangles are batched by material, with no separate objects per plant.
export function winterCanopy(exterior, uniforms, heightAt, random, specimens, prepareSprays){
  const floor=uniforms.woodlandFloor.value.image;
  if(floor.width!==1536||!specimens)return;
  const {width:w,height:h,data}=floor;
  const tau=Math.PI*2;
  function patch(name,rgb,type){
    const pos=[],idx=[],light=[];
    const reed64=type==='VERGE REED64',bases64=[],tips64=[];
    function stem64(a,b,r,s){
      if(!reed64)return;
      // One sign per side. Positions and widths remain in metres.
      for(const side of [-1,1,1,-1]){
        bases64.push(a[0],a[1],a[2],side*r);
        tips64.push(b[0],b[1],b[2],s);
      }
    }
    function point(x,y,z,illumination=0xbb){
      pos.push(x,y,z);
      light.push(illumination);
      return light.length-1;
    }
    function face(a,b,c){idx.push(a,b,c);}
    function finish(){
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
      geo.setAttribute('lightSample',new THREE.Uint8BufferAttribute(light,1));
      geo.setIndex(idx);geo.computeVertexNormals();
      if(reed64){
        geo.setAttribute('stemBase64',new THREE.Float32BufferAttribute(bases64,4));
        geo.setAttribute('stemTip64',new THREE.Float32BufferAttribute(tips64,4));
      }
      const mat=new THREE.MeshStandardMaterial({name,side:THREE.DoubleSide});
      mat.color.setRGB(...rgb);
      applySnowMaterial(mat,uniforms,type);
      const mesh=new THREE.Mesh(geo,mat);mesh.name=name;
      // The fractional edge requires its true backdrop first.
      if(reed64)mesh.renderOrder=902.5;
      mesh.raycast=()=>{};exterior.add(mesh);
    }
    return {point,face,finish,stem64};
  }
  const drift=patch('Stream · banks of windblown snow',[.65,.76,.88],'VERGE DRIFT');
  const reed=patch('Stream · golden sedges',[.248,.127,.052],'VERGE REED64');
  const twig=patch('Stream · winter twigs',[.094,.046,.025],'VERGE');
  const edge=patch('Woodland · snow beyond the drive',[.69,.75,.809],'DISTANT');
  const at=(x,z)=>4*(Math.floor((x+20)*w/64)+w*Math.floor((z+46)*h/90));
  // Contact and projected shade for growth outside the native light bake.
  function shadow(x,z,r,strength,height){
    const u=(x+20)*w/64,v=(z+46)*h/90;
    const radius=r*23.4, len=.64*height*23.4;
    const minX=Math.max(0,Math.floor(u-radius-len)),maxX=Math.min(w,Math.ceil(u+radius));
    const minZ=Math.max(0,Math.floor(v-radius)),maxZ=Math.min(h,Math.ceil(v+radius+len));
    const inv=1/(radius*radius);
    for(let j=minZ;j<maxZ;j++)for(let i=minX;i<maxX;i++){
      const dx=i+.5-u,dz=j+.5-v,ix=(i+j*w)*4;
      const reach=Math.max(0,Math.min(len,(dz-dx)*.5));
      const f=1-reach/(len*1.6+.1);
      const df=((dx+reach)**2+(dz-reach)**2)*inv;
      if(df<f){
        data[ix]*=1-strength*(1-df/f)**2*f;
        data[ix+1]*=1-.58*strength*Math.max(0,1-(dx*dx+dz*dz)*inv)**2;
      }
    }
  }
  // The lower ring sits below the actual snow line. The crown is a banked
  // half ellipsoid with a displaced crest rather than a flat snow decal.
  function mound(x,y,z,r,b){
    const height=r*b,angle=random()*tau,n=13,s=.59+.35*random();
    const top=drift.point(x+r*.06,y+height,z-r*.08);
    const a=Math.cos(angle),d=Math.sin(angle);
    for(let i=0;i<n;i++){
      const f=tau*i/n,dx=r*Math.cos(f),dz=r*s*Math.sin(f);
      const X=a*dx-d*dz,Z=d*dx+a*dz,j=.87+.23*random();
      drift.point(x+X*j,y-.29,z+Z*j);
      drift.point(x+X*j*.58,y+height*(.56+random()*.25),z+Z*j*.62);
    }
    for(let i=0;i<n;i++){
      const a=top+1+i*2,b=top+1+(i+1)%n*2;
      drift.face(a,a+1,b+1);drift.face(a,b+1,b);drift.face(a+1,top,b+1);
    }
  }
  function shoot(group,a,b,r,r2){
    group.stem64(a,b,r,r2);
    const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz)||1;
    const x=dz/len,z=-dx/len;
    const i=group.point(a[0]-r*x,a[1],a[2]-r*z);
    group.point(a[0]+r*x,a[1],a[2]+r*z);
    group.point(b[0]+r2*x,b[1],b[2]+r2*z);
    group.point(b[0]-r2*x,b[1],b[2]-r2*z);
    group.face(i,i+1,i+2);group.face(i,i+2,i+3);
  }
  function sedge(x,y,z,size,woody){
    const n=woody?5:10;
    for(let j=0;j<n;j++){
      const angle=tau*random(),d=size*(.16+.78*random()),dy=size*(.46+.56*random());
      const dx=Math.cos(angle)*d,dz=Math.sin(angle)*d;
      const root=[x+dx*.11,y-.042,z+dz*.13];
      const mid=[x+.37*dx,y+dy*.64,z+.37*dz];
      const top=[x+dx,y+dy*(woody?1:.48+random()*.43),z+dz];
      const radius=(woody ? .005 : .006)*(.66+random()*.6);
      const m=woody?twig:reed;
      shoot(m,root,mid,radius,radius*.56);
      shoot(m,mid,top,radius*.56,.0003);
      if(woody)shoot(m,mid,[mid[0]+dz*.25,top[1]-.05,mid[2]-dx*.25],radius*.48,.0003);
    }
    shadow(x,z,size*.62,.41,size*.73);
  }
  // Six real specimens from the original scene: white pine, hemlock,
  // northern white cedar, yellow birch and two understory saplings.
  const values=new Int16Array(specimens);
  const stock=[],matrix=new THREE.Matrix4();
  for(let offset=0;offset<values.length;){
    const count=values[offset++]*3,geometry=new THREE.BufferGeometry();
    const position=new Float32Array(count*3),role=new Uint8Array(count);
    const illumination=new Uint8Array(count);
    for(let j=0;j<count;j++){
      for(let c=0;c<3;c++)position[j*3+c]=values[offset++]/30000;
      role[j]=values[offset++];
      illumination[j]=0x74+Math.round(6*position[j*3+1])*17;
    }
    geometry.setAttribute('position',new THREE.BufferAttribute(position,3));
    geometry.setAttribute('sourcePart',new THREE.BufferAttribute(role,1));
    geometry.setAttribute('lightSample',new THREE.BufferAttribute(illumination,1));
    geometry.computeVertexNormals();
    // A single prepared spray attribute per specimen serves the entire
    // grove. Trunks and silver birch twigs keep their original outlines.
    prepareSprays(geometry,1384+stock.length*131,true);
    stock.push({geometry,instances:[]});
  }
  function fir(x,y,z,H,near=false){
    const species=near?4+Math.floor(random()*2):Math.floor(random()*4);
    const width=H*(.88+.49*random());
    matrix.makeRotationY(random()*tau);
    matrix.scale(new THREE.Vector3(width,H,width));
    matrix.setPosition(x,y-.064,z);
    stock[species].instances.push(matrix.clone());
    shadow(x,z,width*.188,.79,H*.8);
  }
  function plant(){
    const mat=new THREE.MeshStandardMaterial({name:'Winter · hemlock, cedar, birch and pine',side:THREE.DoubleSide});
    applySnowMaterial(mat,uniforms,'TRANSPLANT');
    for(const {geometry,instances} of stock){
      if(!instances.length)continue;
      const trees=new THREE.InstancedMesh(geometry,mat,instances.length);
      trees.name='Woodland · return of the distant trees';
      // These instanced trees share one material. Sorting by their
      // distant bounding spheres lets a head turn reverse the colour
      // blend of entire species. Composite the planting rings from
      // far to near around the house, independent of frustum culling.
      let distance=0;
      for(const {elements:e} of instances)distance+=Math.hypot(e[12]-4.5,e[14]+4.2);
      trees.renderOrder=900.5+.23/(1.+distance/(30.*instances.length));
      instances.forEach((m,i)=>trees.setMatrixAt(i,m));
      trees.raycast=()=>{};
      exterior.add(trees);
    }
  }
  function terrain(x,z){
    if(x<=-19.9||x>=43.9||z<=-45.9||z>=43.9)return null;
    if(x>-1&&x<10.1&&z> -9.23&&z<4.85)return null;
    const k=at(x,z);
    if(data[k+3]>0)return null;
    return heightAt(x,-z);
  }
  // Gather locations near the margin without putting stems in open water.
  const banks=[];
  for(let i=0;i<4700;i++){
    const x=-4+random()*22,z=-20+random()*21,k=at(x,z);
    if(data[k+2]===0||data[k+2]>91)continue;
    const y=terrain(x,z);
    if(y===null||y<-.263)continue;
    if(random()<.51)banks.push([x,y,z]);
    if(random()<.55)mound(x,y-.018,z,.15+.27*random(),.14+.20*random());
  }
  for(let i=0;i<banks.length;i++){
    const [x,y,z]=banks[i];
    if(i%4===0)sedge(x,y,z,.13+random()*.24,false);
    if(i%10===3)sedge(x,y,z,.31+random()*.54,true);
  }
  for(let i=0;i<165;i++){
    const x=random()*26-9,z=random()*31-19;
    const y=terrain(x,z);
    if(y===null||y<-.178||data[at(x,z)+2]<110)continue;
    const around=(z< -15||x< -4||x>14.7||z>7);
    if(around&&random()<.29)fir(x,y,z,.53+random()*1.65,true);
    else if(random()<.57)sedge(x,y,z,.08+.17*random(),false);
  }
  function ridge(x,z){
    return -.36+Math.max(0,Math.min(1,Math.max(z-43,x-18,-x-12)*.099))*
      (.69+.45*Math.sin(x*.21+z*.065)+.28*Math.cos(z*.306));
  }
  const count=37;
  for(let k=0;k<count;k++)for(let i=0;i<count;i++){
    const x=-46+i*3,z=12+k*1.97;
    let y=ridge(x,z);
    if(z<=16)y=-.37;
    const ix=edge.point(x,y,z,0x99);
    if(i>0&&k>0){edge.face(ix-1,ix,ix-count-1);edge.face(ix-count-1,ix,ix-count);}
  }
  for(let i=0;i<124;i++){
    const side=i%2?1:-1;
    const z=15+random()*41;
    const x=3.4+side*(5+random()*22);
    if(z<25&&Math.abs(x-4)<10)continue;
    const y=terrain(x,z);
    if(y===null&&x> -12&&x<18&&z<43)continue;
    if(z<42&&x> -1.45&&x<9.4)continue;
    fir(x,y??ridge(x,z)-.08,z,6.4+10.2*random());
  }
  // Recede behind the far turn in the drive, beyond the playable ground.
  for(let i=0;i<13;i++){
    const x=-6+i*1.53+random(),z=46+random()*7;
    fir(x,ridge(x,z)-.09,z,6.4+random()*9.2);
  }
  // Wind packs a low skirt against the root flares. These are centres
  // and radii from the original trunk meshes around the house and drive.
  const shoulders=[[1.3,-12.6,.49],[12.8,-8.8,.52],[-2,-12.4,.31],
    [-4.8,7,.39],[-8.8,-7.8,.47],[-2.6,12.3,.34],[12.1,18.5,.41],
    [10.1,11.2,.18],[-1.8,9.7,.14],[-1.38,5.8,.30],[-4.16,7.99,.36],
    [11.61,2.5,.54],[14.39,-2.8,.50],[-5.5,17.3,.17],[-3.4,22,.35],
    [-6.4,3.5,.15],[-6.4,-3.7,.10],[-3,-17,.10],[-7.7,-16.5,.27],
    [-9.23,7.79,.36],[-8.35,5.42,.16],[-9.3,2.7,.16],[-8.31,.28,.17],
    [-10.4,-1.5,.39],[-6.96,7.79,.12],[-6,15.1,.24],[-7.2,12.38,.15]];
  for(const [x,z,r] of shoulders){
    const y=terrain(x,z);
    if(y===null)continue;
    const skirt=.22+1.16*r;
    shadow(x,z,skirt*1.33,.79,.10);
    mound(x-.18*r,y-.019,z+.09*r,1.17*skirt,.185);
    mound(x+.38*r,y-.011,z-.56*r,skirt*.78,.178);
  }
  plant();
  for(const m of [drift,reed,twig,edge])m.finish();
  uniforms.woodlandFloor.value.needsUpdate=true;
}
