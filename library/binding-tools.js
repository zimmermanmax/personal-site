import { stampLight, finishLighting } from './book-light.js';
// The shelf and the reader share these physical dimensions. Metres, with the
// head at +Y and printed surface facing +Z in the unrolled press frame.
import * as THREE from 'three';
import { PROFILES } from './binding-index.js';

export const wrap=.00038;
export const profile=s=>PROFILES[s.print.spine];
const openSide=[-1,-.12];
const gauss=x=>Math.exp(-x*x);
const hour={value:0};
export function setDusk(t){hour.value=THREE.MathUtils.clamp(t,0,1);}

// Each contact ends at the actual height and penetration of the adjoining book.
// Removing one copy uncovers the neighbouring boards without moving their owners.
export function orderShelves(items){
  const shelves=new Map();
  items.forEach((s,i)=>{
    s.index=i;s.blocks=[...openSide,...openSide];s.neighbours=[null,null];s.shadeRefs=[];
    if(s.access==='desk')return;
    if(!shelves.has(s.shelfId))shelves.set(s.shelfId,[]);
    shelves.get(s.shelfId).push(s);
  });
  const outward=s=>(s.wall==='West'?s.p[0]:-s.p[2])+s.depth/2;
  for(const run of shelves.values()){
    const axis=run[0].wall==='West'?2:0;
    run.sort((a,b)=>a.p[axis]-b.p[axis]);
    for(const [i,s] of run.entries()){
      for(const [side,n] of [run[i+1],run[i-1]].entries()){
        if(!n||Math.abs(n.p[axis]-s.p[axis])>(s.width+n.width)*.5+.001)continue;
        const top=(n.p[1]+n.height/2-s.p[1]+s.height/2)/s.height;
        s.neighbours[side]=n.index;
        s.blocks[2*side]=top;s.blocks[2*side+1]=outward(n)-outward(s);
      }
    }
  }
  return shelves;
}
export function exposed(s,held){
  const [a,b,c,d]=s.blocks;
  if(held!=null){
    if(s.neighbours[0]===held)return [-1,-.12,c,d];
    if(s.neighbours[1]===held)return [a,b,-1,-.12];
  }
  return s.blocks;
}
export function updateContact(items,old,held){
  for(const i of [old,held]){
    if(i==null)continue;
    for(const j of items[i].neighbours){
      if(j==null)continue;
      const s=items[j],v=exposed(s,held);
      for(const [a,k] of s.shadeRefs){a.setXYZW(k,...v);a.needsUpdate=true;}
    }
  }
}
export function caseAttributes(g,records){
  stampLight(g,records);
  const dims=new Float32Array(4*records.length),dye=new Float32Array(3*records.length);
  const contacts=new THREE.InstancedBufferAttribute(new Float32Array(records.length*4),4);
  records.forEach(({s,front,stamp},j)=>{
    const side=front==null?0:front?1:stamp?-2:-1;
    dims.set([s.print.finish,side,front==null?s.width:s.depth,s.access==='desk'?-s.height:s.height],4*j);
    new THREE.Color(s.print.color).toArray(dye,j*3);
    contacts.setXYZW(j,...s.blocks);s.shadeRefs.push([contacts,j]);
  });
  g.setAttribute('bindingSize',new THREE.InstancedBufferAttribute(dims,4));
  g.setAttribute('bindingDye',new THREE.InstancedBufferAttribute(dye,3));
  g.setAttribute('bindingContact',contacts);
}

// A small seamless fibre map. Thread ridges run across the short grain, with
// broad undulations underneath. No external texture or per-copy allocation.
const cloth=new Map();
export function grain(type){
  if(cloth.has(type))return cloth.get(type);
  const n=128,data=new Uint8Array(n*n*4);
  let seed=1457+type;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296-.5;};
  const standard=type===2;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=(y*n+x)*4,u=x*Math.PI/64,v=y*Math.PI/64;
    const weave=Math.sin(u*32+.45*Math.sin(v*2))*Math.cos(v*32+.3*Math.sin(u*3));
    const hide=Math.sin(u*9+Math.sin(v*3))*Math.sin(v*15+Math.sin(u*8));
    const mottling=Math.sin(u*4+2*Math.cos(v*5))*Math.cos(v*7);
    const fibre=(standard?.42:.11)*weave+(type===3?.21:.08)*hide+.13*mottling+.58*rand();
    data[i]=128+111*fibre;data[i+1]=224-24*fibre;data[i+2]=0;data[i+3]=255;
  }
  const texture=new THREE.DataTexture(data,n,n);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.repeat.set(3,5);texture.generateMipmaps=true;
  texture.minFilter=THREE.LinearMipmapLinearFilter;texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;cloth.set(type,texture);return texture;
}

// Lighting at the hinge and inside the joint depends on physical overhang.
// Ink and the case stock have different roughness. Metallic glints are confined
// to the warm, contrasting tooling on sewn bindings, never the recovered art.
export function enrich(mat,{spine=false,near=false,held=null,side=0}={}){
  const parent=mat.onBeforeCompile,baseKey=mat.customProgramCacheKey();
  const kind=held?'hand':near?'near':'room';
  if(near){mat.bumpMap=grain(2);mat.bumpScale=.00023;}
  const close=!!(near||held);
  const tooled=spine||!!(held&&(side>0?held.print.fore:held.print.rear)>=0);
  // Only close surfaces use the anisotropic branch of Three's GGX model.
  // The existing map, material and direct lights still render in one pass.
  if(close)mat.defines={...mat.defines,USE_ANISOTROPY:''};
  mat.onBeforeCompile=(shader,renderer)=>{
    parent.call(mat,shader,renderer);
    shader.uniforms.pressDusk=hour;
    if(close)shader.uniforms.anisotropyVector={value:new THREE.Vector2(1,0)};
    const qualifiers=held?'uniform':'attribute';
    if(held){
      shader.uniforms.bindingSize={value:new THREE.Vector4(held.print.finish,side,spine?held.width:held.depth,held.height)};
      shader.uniforms.bindingDye={value:new THREE.Color(held.print.color)};
      shader.uniforms.bindingContact={value:new THREE.Vector4(-1,-.12,-1,-.12)};
    }
    const vary='varying vec4 vBindingSize; varying vec4 vBindingContact; varying vec3 vBindingDye; varying vec2 vCaseUV;\n';
    shader.vertexShader=vary+qualifiers+' vec4 bindingSize; '+qualifiers+' vec4 bindingContact; '+qualifiers+' vec3 bindingDye;\n'+
      (near?'attribute vec2 localPrint;\n':'')+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vBindingSize=bindingSize; vBindingDye=bindingDye; vBindingContact=bindingContact;
      vCaseUV=${near?'localPrint':!held&&!spine?'bindingSize.y<0.?vec2(1.)-uv:uv':'uv'};
      ${!held&&!spine?`
        vec2 pressUV=vCaseUV;
        if(bindingSize.y< -1.5)pressUV=(vCaseUV-vec2(.5,.205))*abs(bindingSize.zw)/.026+.5;
        vMapUv=pressRect.xy+pressUV*pressRect.zw;`:''}
      #ifdef USE_ANISOTROPY
        // Local print axes, independent of the containing atlas or shelf pose.
        vUv=vCaseUV;
      #endif
      #ifdef USE_BUMPMAP
        vBumpMapUv=vCaseUV*vec2(${spine?'1.16':'3.28'},5.32);
      #endif
    `);
    shader.fragmentShader=vary+'uniform float pressDusk;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      float coverKind=vBindingSize.x;
      float bindingSide=vBindingSize.y;
      vec2 unrolled=vCaseUV;
      float nearHinge=bindingSide<0.?1.-unrolled.x:unrolled.x;
      vec2 caseEdges=min(unrolled,1.-unrolled);
      ${!held&&!spine?`
        if(bindingSide< -1.5){
          vec2 at=abs(unrolled-vec2(.5,.205))*abs(vBindingSize.zw);
          float mask=1.-smoothstep(.0121,.013,max(at.x,at.y));
          diffuseColor.rgb=mix(vBindingDye,diffuseColor.rgb,mask);
        }`:''}
      float ink=smoothstep(.075,.32,length(diffuseColor.rgb-vBindingDye));
      float foil=ink*smoothstep(.08,.37,diffuseColor.r-diffuseColor.b)*smoothstep(.09,.33,diffuseColor.g)*step(1.5,coverKind);
      float joint=0.,occlusion=0.;
      ${spine?`
        // Side distances and projecting neighbours are measured in metres.
        // At high angles a ray can clear the head before it meets the side.
        vec2 distEdge=vec2(unrolled.x,1.-unrolled.x)*vBindingSize.z;
        vec2 relief=max(vec2(0.),vBindingContact.yw);
        vec2 higher=(vBindingContact.xz-unrolled.y)*abs(vBindingSize.w);
        vec2 wrapShade=smoothstep(vec2(-.006),vec2(.009),higher);
        vec2 pen=.0028+.50*relief;
        vec2 reach=relief*${held?'vec2(.6)':'(vBookLight.w<0.?vec2(1.12,.39):vec2(.39,1.12))'};
        vec2 lipShade=(1.-smoothstep(reach-pen,reach+pen,distEdge))*smoothstep(vec2(.0003),vec2(.007),relief);
        lipShade*=smoothstep(vec2(-.005),vec2(.013),higher-.48*distEdge);
        vec2 contact=(1.-smoothstep(vec2(.0002),.006+.32*relief,distEdge))*wrapShade;
        contact*=.085+.25*smoothstep(vec2(-.005),vec2(.023),vBindingContact.yw);
        vec2 shade=contact+lipShade*mix(.26,.16,pressDusk);
        occlusion=min(.62,shade.x+shade.y);
        joint=.16*(1.-smoothstep(0.,.019,abs(caseEdges.x-.047)));`:`
        vec2 neighbour=bindingSide>0.?vBindingContact.zw:vBindingContact.xy;
        float rise=(unrolled.y-neighbour.x)*abs(vBindingSize.w);
        float inset=neighbour.y+nearHinge*vBindingSize.z;
        float sideShade=(1.-smoothstep(-.010,.021,rise))*smoothstep(-.013,.009,inset);
        occlusion=.57*sideShade;
        joint=.19*(1.-smoothstep(.001,.012,abs(nearHinge-.043)));
        float turn=min(caseEdges.x*vBindingSize.z,caseEdges.y*abs(vBindingSize.w));
        joint+=.15*(1.-smoothstep(.0002,.0016,turn));
        ${tooled?'':'foil=0.;'}`}
      ${held?'occlusion=0.;':`
        float shelfSeat=1.-smoothstep(.0,.037,unrolled.y);
        if(vBindingSize.w>0.)occlusion+=.22*shelfSeat+.07*smoothstep(.87,1.,unrolled.y);
        diffuseColor.rgb*=mix(vec3(1.),vec3(1.035,.977,.915),pressDusk*(.29+.7*occlusion));`}
      diffuseColor.rgb*=max(.27,1.-joint-occlusion);
    `);
    // Some room materials already amend this chunk to select the book finish.
    // Install after that decision so the relief always uses the final roughness.
    shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>',`
      ${close?`
        // Fade pressed relief and directional polish where the print is
        // smaller than a pixel. All dimensions below are in metres.
        vec2 pressMetres=vCaseUV*vec2(vBindingSize.z,abs(vBindingSize.w));
        vec2 pressStep=vec2(length(dFdx(pressMetres)),length(dFdy(pressMetres)));
        float pressDetail=1.-smoothstep(.00055,.00195,max(pressStep.x,pressStep.y));
        float jacket=1.-step(.5,coverKind);
        float linen=1.-step(.5,abs(coverKind-2.));
        float printed=${tooled?'ink':'0.'};
        float sealed=${tooled?'jacket':'step(.5,bindingSide)*(.34+.66*jacket)'};
        // Match the pale lettering of the distant strip at the instant
        // the resolved jacket replaces it, before applying fine relief.
        ${near?'roughnessFactor-=.12*smoothstep(.40,.82,dot(diffuseColor.rgb,vec3(.213,.715,.072)));':''}
        float polish=.069*sealed+.026*printed+.093*foil;
        roughnessFactor=clamp(roughnessFactor-.062*ink-.21*foil+.085*joint-polish*pressDetail,
          mix(.36,.315,foil),.96);
      `:'roughnessFactor=clamp(roughnessFactor-.062*ink-.21*foil+.085*joint,.305,.96);'}
      #include <metalnessmap_fragment>
      metalnessFactor=max(metalnessFactor,.38*foil);
    `);
    if(close){
      shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
        #if defined(USE_BUMPMAP) && !defined(USE_NORMALMAP)
          // Reuse the existing three bump samples. Fold the shallow impression
          // into the surface gradient so it turns with the book, with a bound
          // on the slope at grazing angles and at the edges of fine letters.
          vec2 raised=dHdxy_fwd()*(.16+.21*linen-.077*sealed);
          vec2 impression=vec2(dFdx(printed),dFdy(printed))*(.000012+.000012*foil);
          vec2 slope=(raised-impression)*pressDetail/max(pressStep,vec2(.00028));
          slope*=inversesqrt(1.+170.*dot(slope,slope));
          normal=perturbNormalArb(-vViewPosition,normal,slope,faceDirection);
        #else
          #include <normal_fragment_maps>
        #endif`);
      shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_fragment>',`
        #include <lights_physical_fragment>
        #ifdef USE_ANISOTROPY
          // Normalise the print direction separately. A long, narrow spine
          // and a broad cover have different UV scales on the same stock.
          vec3 across=tbn[0]-normal*dot(tbn[0],normal);
          across*=inversesqrt(max(dot(across,across),1.e-10));
          float stretch=pressDetail*(.10+.16*sealed+.054*linen+.23*foil);
          material.anisotropyT=across;
          material.anisotropyB=cross(normal,across);
          material.anisotropy=stretch;
          material.alphaT=mix(material.roughness*material.roughness,1.,stretch*stretch);
        #endif`);
    }
  };
  mat.customProgramCacheKey=()=>baseKey+'-bindery30-'+kind+(spine?'-spine':tooled?'-stamp':'-wrap');
  return held?handLight(mat,true):shelfLight(mat,true);
}

// A turned jacket with a recessed joint. Its artwork is printed on the shaped
// surface all the way around the shoulder, including the return at each edge.
export function jacketGeometry(fine=false){
  const xs=fine?[0,.00075,.0018,.0031,.005,.016,.026,.032,.036,.039,.043,.047,.05,.055,.061,.075,.11,.86,.994,.997,.999,1]:
    [0,.004,.028,.043,.06,.995,1];
  const ys=fine?[0,.00052,.0014,.0022,.004,.996,.9978,.9986,.99948,1]:[0,.003,.997,1];
  const pos=[],uv=[],faces=[];
  for(const v of ys)for(const u of xs){
    const edge=Math.min(u*175,(1-u)*175,v*270,(1-v)*270);
    const roll=Math.sqrt(Math.max(0,1-Math.pow(Math.max(0,1-edge/.59),2)));
    const joint=(.000256*gauss((u-.043)/.0088)-.000027*gauss((u-.055)/.0058));
    const k=pos.length/3;
    pos.push(u-.5,v-.5,-(1-roll)*(wrap+.000075)-roll*joint);
    uv.push(u,v);
    const c=xs.length;
    if(u&&v)faces.push(k-c-1,k-c,k,k-c-1,k,k-1);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(faces);g.computeVertexNormals();return g;
}

// Same folded cross section and sample positions as the Blender press.
// The centre is at the centre of the slot. X increases along printed U,
// Y is upward, Z points towards the viewer at the spine.
export function nativeFold(s){
  const {width:w,height:h,depth:d,print}=s;
  const [edgeAge,shift,groove,turn]=profile(s);
  const calf=print.finish===3,sewn=print.finish>=2,hero=s.case===1||s.case===4;
  const shoulder=hero?[0,.008,.019,.036,.047,.063,.094,.15,.237,.36]:[0,.013,.034,.048,.069,.13,.225,.355];
  const us=[...shoulder,.5,...shoulder.slice().reverse().map(u=>1-u)];
  const cap=sewn?[0,.000172,.000411,.00085,.00143,.00218,.00332,.0061]:[0,.00021,.00062,.0011,.00235,.0049];
  if(calf)cap.push(.0089,.0106,.0125);else if(sewn&&hero)cap.push(.0091);
  const cuts=[...cap,.31*h,.55*h,.76*h,...cap.slice().reverse().map(y=>h-y)];
  const pos=[],uv=[],colors=[],faces=[];
  for(const y of cuts){
    const end=Math.min(y,h-y),v=y/h;
    const k=Math.min(1,end/(sewn?.00121:.00082)),roll=Math.sqrt(Math.max(0,1-(1-k)**2));
    let ridge=sewn?.000322*gauss((end-.00143)/.00054)-.00013*gauss((end-.00218)/.00048):0;
    if(calf)ridge+=.000458*gauss((end-.0106)/.00125);
    for(const u of us){
      const side=Math.min(u,1-u);
      const arch=Math.pow(Math.max(0,1-(1-2*u)**2),sewn?.747:.95);
      const shoulder=Math.sqrt(Math.max(0,1-Math.max(0,1-side/.06)**2)),crease=gauss((side-.047)/.0126);
      const flank=.254+.746*Math.pow(Math.min(1,side/(sewn?.116:.087)),.585);
      const strength=(.48+.52*Math.min(1,end/.0038))*(1-.24*crease)*flank;
      const age=edgeAge*.001*(1-Math.min(1,end/.006))*Math.max(0,v-.4);
      const height=arch*(print.rise+shift*.000001*Math.sin(v*Math.PI))+shoulder*(turn*.000001+ridge)-groove*.000001*crease;
      const row=us.length,n=pos.length/3;
      pos.push((u-.5)*(w-.00017),(v-.5)*(h-.000055),d*.5-.000205+roll*height);
      colors.push(strength*(1+age),strength*(1+age*.5),strength);
      uv.push(u,v);
      if(u&&y)faces.push(n-row-1,n-row,n,n-row-1,n,n-1);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(faces);g.computeVertexNormals();return g;
}

// A continuous paper block across the spine, head, fore-edge and tail. The
// reader also resolves the individual gatherings and their folded centres.
export function cutLeaves(s=null){
  const fine=!!s,w=fine?s.width-.005:.05,h=fine?s.height-.01:.25,d=fine?s.depth-.012:.16;
  const seed=fine?(Number(s.bookId)%997)/997:.5;
  const sections=Math.round(w/(.00213+seed*.00132));
  const xSteps=fine?sections*6:4;
  const rim=fine?[[0,0],[0,.994],[.00047,.997],[.0016,.9992],[.0033,1],[.9967,1],[.9984,.9992],[.99953,.997],[1,.994],[1,0]]:
    [[0,0],[0,.995],[.0034,1],[.9966,1],[1,.995],[1,0]];
  const positions=[],faces=[],coord=[];
  for(let j=0;j<=xSteps;j++){
    const u=j/xSteps,x=u-.5;
    const fold=fine?Math.sin(j*Math.PI/6)**2:0;
    const wander=fine?.00015*Math.sin(.173*j+seed*5)+.000068*Math.sin(.57*j+seed*9):0;
    const edge=fine?.00026*Math.exp(-Math.min(j,xSteps-j)/1.4):0;
    const head=(fold*.000115+wander*.58-edge)/h;
    const fore=(-.00109*(1-4*x*x)+fold*.00017+wander-edge)/d;
    for(const [i,[v,z]]of rim.entries()){
      const k=positions.length/3,l=rim.length;
      // Continue a little under the spine lining, so the gap between
      // the old five-millimetre core and the six-millimetre inset is closed.
      const recess=z>.5?fore:-.0108;
      positions.push(x,v-.5+(v<.5?-head:head),z-.5+recess);
      coord.push(z,u);
      if(i&&j)faces.push(k-l-1,k-1,k,k-l-1,k,k-l);
    }
  }
  // Both short ends finish against the inside faces of the boards.
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(coord,2));
  g.setIndex(faces);g.computeVertexNormals();
  if(fine){g.scale(w,h,d);g.rotateY(Math.PI/2);}
  return g;
}

// Inside the case, a U-shaped pastedown slips under the cut leaves. The
// corner mitres and the thin outer roll catch light even at a grazing angle.
function endpaperGeometry(){
  const pts=[],color=[],uv=[],index=[];
  function facet(a,b,c,d){
    const j=pts.length/3;
    for(const [u,v,z]of[a,b,c,d]){
      pts.push(.000046+z*.000088,u,v);
      color.push(.55+z*.45,.50+z*.48,.44+z*.48);uv.push(v,u);
    }
    const sign=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);
    if(sign>0)index.push(j,j+1,j+2,j,j+2,j+3);else index.push(j,j+2,j+1,j,j+3,j+2);
  }
  for(const side of [-1,1]){
    facet([.495*side,-.47,0],[.495*side,.493,0],[.493*side,.490,1],[.493*side,-.47,1]);
    facet([.493*side,-.47,1],[.493*side,.490,1],[.473*side,.454,.29],[.473*side,-.47,.29]);
  }
  facet([-.495,.493,0],[.495,.493,0],[.493,.490,1],[-.493,.490,1]);
  facet([-.493,.490,1],[.493,.490,1],[.473,.454,.29],[-.473,.454,.29]);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  g.setIndex(index);g.computeVertexNormals();return g;
}
function cordGeometry(segments=7){
  const g=new THREE.CylinderGeometry(1,1,1,segments,1,true);
  g.rotateZ(Math.PI/2);
  return g;
}
function threadMaterial(instanced,pitch=0){
  const m=new THREE.MeshStandardMaterial({roughness:.74});
  m.onBeforeCompile=shader=>{
    shader.uniforms.twist={value:pitch};
    shader.vertexShader=(instanced?'attribute float yarn;':'uniform float twist;')+'varying vec3 vYarn;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vYarn=vec3(uv,${instanced?'yarn':'twist'});`);
    shader.fragmentShader='varying vec3 vYarn;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float spiral=vYarn.y*vYarn.z+vYarn.x;
      float close=1.-smoothstep(.21,.78,fwidth(spiral));
      float dark=.5+(smoothstep(-.35,.35,cos(spiral*6.283185))-.5)*close;
      vec3 braid=mix(diffuseColor.rgb,vec3(.77,.554,.298),dark);
      float twistCut=.93+.07*cos(spiral*18.84956)*close;
      diffuseColor.rgb=mix(diffuseColor.rgb,braid*twistCut,step(.1,vYarn.z));`);
  };
  m.customProgramCacheKey=()=>instanced?'shelf-thread-29':'held-thread-29';
  return m;
}
export function nativeCordMaterial(){
  const m=threadMaterial(false,1);
  m.color.setRGB(.128,.042,.021);return m;
}
function cases(s,emit,withCord){
  const w=s.width,h=s.height,d=s.depth;
  const q=new THREE.Quaternion(),p=new THREE.Vector3(),scale=new THREE.Vector3(),m=new THREE.Matrix4();
  const tone=(Number(s.bookId)%73)/73;
  const paper=new THREE.Color(.64+.14*tone,.54+.10*tone,.392+.102*tone);
  const sewn=s.print.finish>=2;
  const cotton=sewn?new THREE.Color(s.print.color).multiplyScalar(.33).addScalar(.022):new THREE.Color(.291,.165,.076);
  for(const sign of [-1,1]){
    p.set(sign*(w*.5-.0025),0,0);
    q.setFromAxisAngle(new THREE.Vector3(0,0,1),sign===1?Math.PI:0);
    emit('paper',m.compose(p,q,scale.set(1,h,d)),paper,0);
    if(!withCord)continue;
    const r=sewn?profile(s)[4]*1e-6:.00046;
    p.set(0,sign*(h*.5-(sewn?.00488:.00509)),-d*.5+.00568);
    emit('cord',m.compose(p,q.identity(),scale.set(w-.00474,r,r)),cotton,sewn?Math.round((w-.005)/.0022):0);
  }
}
export function handDetails(binding,s){
  const toHeld=new THREE.Matrix4().makeRotationY(Math.PI/2);
  const papers=endpaperGeometry(),cord=cordGeometry(14),mounted=[];
  const paperMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.91});
  const cordMat=threadMaterial(false);
  cases(s,(kind,m,color,pitch)=>{
    const band=kind==='cord',mat=band?cordMat:paperMat;
    mat.color.copy(color);
    const obj=new THREE.Mesh(band?cord:papers,mat);
    obj.name=(band?'Head or tail band | ':'Inside pastedown | ')+s.bookId;
    obj.matrixAutoUpdate=false;obj.matrix.multiplyMatrices(toHeld,m);
    if(band)mounted.push(obj);
    binding.add(obj);
    if(band&&pitch){
      const uv=cord.attributes.uv;
      if(mounted.length===1)for(let j=0;j<uv.count;j++)uv.setY(j,uv.getY(j)*pitch);
    }
  },true);
  const woven=s.print.finish>=2;
  if(woven){
    const replacement=nativeCordMaterial();replacement.color.copy(cordMat.color);
    mounted.forEach(m=>m.material=replacement);cordMat.dispose();
  }
  return {native(){if(woven)mounted.forEach(m=>m.visible=false);},
    dispose(){paperMat.dispose();mounted[0].material.dispose();papers.dispose();cord.dispose();}};
}
export function shelfDetails(scene,items){
  const entries={paper:[],cord:[]},refs=items.map(()=>[]);
  for(const s of items){
    const frame=new THREE.Matrix4().compose(new THREE.Vector3().fromArray(s.p),s.pose,new THREE.Vector3(1,1,1));
    cases(s,(kind,m,color,pitch)=>{
      entries[kind].push({s,matrix:m.clone().premultiply(frame),color,pitch});
    },s.access!=='desk'||s.print.finish<2);
  }
  const batches=[];
  for(const [kind,records]of Object.entries(entries)){
    const cord=kind==='cord';
    const g=cord?cordGeometry():endpaperGeometry();
    if(cord)g.setAttribute('yarn',new THREE.InstancedBufferAttribute(new Float32Array(records.map(r=>r.pitch)),1));
    const mat=cord?threadMaterial(true):new THREE.MeshStandardMaterial({vertexColors:true,roughness:.89});
    stampLight(g,records);
    const mesh=new THREE.InstancedMesh(g,shelfLight(mat),records.length);
    mesh.name=cord?'Woven headbands and adhesive beads':'Mitered pastedowns';mesh.receiveShadow=true;
    for(const [index,r] of records.entries()){
      mesh.setMatrixAt(index,r.matrix);mesh.setColorAt(index,r.color);refs[r.s.index].push([mesh,index]);
    }
    mesh.computeBoundingSphere();scene.add(mesh);batches.push({mesh,records});
  }
  return {refs,batches,move(delta,ids){
    const m=new THREE.Matrix4();
    for(const {mesh,records} of batches){
      for(const [index,r] of records.entries())if(ids.has(r.s.bookId))mesh.setMatrixAt(index,m.multiplyMatrices(delta,r.matrix));
      mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
    }
  }};
}

// Broad, world-space exposure from the window end of the room. The reveal
// behind the gallery and the lowest shelves see less sky. Evaluate before
// tone mapping on every room surface, preserving the independent reader lights.
const shaded=new WeakSet();
export function handLight(m,pressed=false){
  if(shaded.has(m))return m;
  shaded.add(m);
  const previous=m.onBeforeCompile,key=m.customProgramCacheKey();
  m.onBeforeCompile=(shader,renderer)=>{
    previous.call(m,shader,renderer);
    finishLighting(shader,hour,true,pressed);
  };
  m.customProgramCacheKey=()=>key+'-hand-30-'+pressed;return m;
}
export function shelfLight(m,pressed=false){
  if(shaded.has(m))return m;
  shaded.add(m);
  const previous=m.onBeforeCompile,key=m.customProgramCacheKey();
  m.onBeforeCompile=(shader,renderer)=>{
    previous.call(m,shader,renderer);
    shader.uniforms.bindingHour=hour;
    shader.vertexShader='varying vec3 vShelfLight; uniform float bindingHour;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
      vec4 bookWorld=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        bookWorld=instanceMatrix*bookWorld;
      #endif
      vec3 shelfPoint=(modelMatrix*bookWorld).xyz;
      float daylight=smoothstep(.50,7.26,-shelfPoint.z);
      float upper=smoothstep(3.32,3.96,shelfPoint.y);
      float low=smoothstep(.47,1.82,shelfPoint.y);
      float gallery=(1.-smoothstep(1.29,2.63,-shelfPoint.z))*smoothstep(1.38,2.81,shelfPoint.y)*(1.-upper);
      float base=mix(.285,1.09,daylight)*mix(.70,1.,low)*(1.-.42*gallery);
      float bounce=exp(-abs(shelfPoint.y-1.41)*3.)*(1.-smoothstep(.19,.77,abs(shelfPoint.z+1.03)));
      base+=.105*bounce+.135*upper*(1.-daylight);
      float quality=smoothstep(.45,2.25,shelfPoint.x);
      float roomGain=mix(base,.96,quality);
      float lampGain=mix(.66+.16*daylight+.1*bounce,1.,quality);
      float lowerSouth=(1.-smoothstep(1.55,2.91,-shelfPoint.z))*(1.-quality);
      lowerSouth*=smoothstep(.48,.71,shelfPoint.y)*(1.-smoothstep(2.20,2.73,shelfPoint.y));
      float lightLevel=mix(roomGain,lampGain,bindingHour)*(1.+.15*lowerSouth);
      vShelfLight=vec3(lightLevel)*mix(vec3(1.07,.975,.89),vec3(1.),max(daylight,quality));
      #include <project_vertex>`);
    shader.fragmentShader='varying vec3 vShelfLight;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`outgoingLight*=vShelfLight;
      #include <opaque_fragment>`);
    finishLighting(shader,hour,false,pressed);
  };
  m.customProgramCacheKey=()=>key+'-shelf-window-30-'+pressed;return m;
}
