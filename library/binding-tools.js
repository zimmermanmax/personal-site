import { stampLight, finishLighting } from './book-light.js';
// The shelf and the reader share these physical dimensions. Metres, with the
// head at +Y and printed surface facing +Z in the unrolled press frame.
import * as THREE from 'three';
import { PROFILES } from './binding-index.js';

export const wrap=.00038;
// Match the inner edge of every packed case. The cut block tucks into
// this lining, leaving the headbands and the small adhesive seam exposed.
export const liningDepth=.005;
export const profile=s=>PROFILES[s.print.spine];
const openSide=[-1,-.12];
const gauss=x=>Math.exp(-x*x);
const hour={value:0};
export function setDusk(t){hour.value=THREE.MathUtils.clamp(t,0,1);}

// Each contact ends at the actual height and penetration of the adjoining book.
// Removing one copy uncovers the neighbouring boards without moving their owners.
export function orderShelves(items){
  warmGrain();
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
    const side=front==null?0:(front?1:-1)*(stamp?2:1);
    dims.set([s.print.finish,side,front==null?s.width:s.depth,s.access==='desk'?-s.height:s.height],4*j);
    new THREE.Color(s.print.color).toArray(dye,j*3);
    contacts.setXYZW(j,...s.blocks);s.shadeRefs.push([contacts,j]);
  });
  g.setAttribute('bindingSize',new THREE.InstancedBufferAttribute(dims,4));
  g.setAttribute('bindingDye',new THREE.InstancedBufferAttribute(dye,3));
  g.setAttribute('bindingContact',contacts);
}

// A 28.8 mm repeat at 150 microns per texel. The red channel is height,
// green controls local polish. All four stocks share a physical scale on the
// shelf and in the reader. Generate each tile once and mipmap before use.
const cloth=new Map(),tile=192;
function stockTexture(data){
  const texture=new THREE.DataTexture(data,tile,tile);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.generateMipmaps=true;
  texture.minFilter=THREE.LinearMipmapLinearFilter;texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;return texture;
}
export function grain(type){
  if(cloth.has(type))return cloth.get(type);
  let seed=1457+type;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296-.5;};
  const n=tile,data=new Uint8ClampedArray(n*n*4),tau=2*Math.PI;
  function noise(w,h){
    const a=Float32Array.from({length:w*h},rand);
    return (u,v)=>{
      const x=u*w,y=v*h,i=Math.floor(x),j=Math.floor(y);
      const p=j*w,q=((j+1)%h)*w,k=(i+1)%w;
      return (a[p+i]*(1-x+i)+a[p+k]*(x-i))*(1-y+j)+(a[q+i]*(1-x+i)+a[q+k]*(x-i))*(y-j);
    };
  }
  const broad=noise(7,8),nap=noise(27,80),thread=noise(99,19);
  const nodes=18,dx=Float32Array.from({length:nodes*nodes},rand),dy=Float32Array.from({length:nodes*nodes},rand);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=(y*n+x)*4,u=x/n,v=y/n;
    const wash=broad(u,v),grainX=nap(u,v),grainY=thread(u,v);
    let relief;
    if(type===2){
      // Over-under linen weave. Thread spacing drifts with the yarn tension.
      const a=tau*22*u+.31*wash+.08*grainX,b=tau*24*v-.26*wash+.09*grainY;
      const cross=.5+.5*Math.cos(a)*Math.cos(b);
      relief=.68*(cross*Math.cos(2*a)+(1-cross)*Math.cos(2*b))+.23*wash+.16*grainY;
    }else if(type===3){
      // The hide has soft grain around irregular cells. Recesses keep a
      // little more tooth than the hand-burnished tops.
      const a=u*nodes+.34*wash,b=v*nodes+.16*grainX;
      let first=9,second=9;
      for(let k=Math.floor(b)-1;k<=Math.floor(b)+1;k++)for(let j=Math.floor(a)-1;j<=Math.floor(a)+1;j++){
        const at=((k+nodes)%nodes)*nodes+(j+nodes)%nodes;
        const x0=j+.5+.91*dx[at]-a,y0=k+.5+.91*dy[at]-b;
        const d=x0*x0+y0*y0;
        if(d<first){second=first;first=d;}else if(d<second)second=d;
      }
      const crease=Math.max(0,1-(Math.sqrt(second)-Math.sqrt(first))/.23);
      relief=.24-.66*crease+.32*wash+.19*grainY+.15*grainX;
    }else if(type===1){
      relief=.48*grainX+.25*grainY+.38*wash+.25*rand();
    }else{
      relief=.16*grainY+.42*wash+.22*rand();
    }
    data[i]=128+112*relief;
    data[i+1]=226-23*relief+9*wash;
    data[i+3]=255;
  }
  const texture=stockTexture(new Uint8Array(data.buffer));
  cloth.set(type,texture);return texture;
}
// A row mixes finishes in one draw. Pack their four heights into one texture
// so changing stock costs neither another sampler nor another texture lookup.
function rowGrain(){
  if(!cloth.has('row')){
    const data=new Uint8Array(tile*tile*4);
    for(let t=0;t<4;t++){
      const source=grain(t).image.data;
      for(let i=0;i<data.length;i+=4)data[i+t]=source[i];
    }
    cloth.set('row',stockTexture(data));
  }
  return cloth.get('row');
}

// Prepare one stock per idle period while the room is loading. The same
// lazy path remains available on a quick pickup or without idle callbacks.
let warming=false;
function warmGrain(){
  if(warming||typeof requestIdleCallback!=='function')return;
  warming=true;
  let stock=0;
  const next=deadline=>{
    if(cloth.has('row'))return;
    if(deadline.timeRemaining()>=7){
      if(stock===4){rowGrain();return;}
      grain(stock++);
    }
    requestIdleCallback(next);
  };
  requestIdleCallback(next);
}

// Three measured print regions per panel. Decode only while a volume is in
// hand. Columns hold the title, subtitle and byline. The 18 earlier ornaments
// keep their own registration. The actual sampled pigment makes the strokes.
let foldedLetters;
function plateType(held,side){
  const {fore,rear}=held.print;
  if(fore<0||!side||side<0&&(rear<0||held.book?.description?.text))return null;
  if(!foldedLetters)foldedLetters=atob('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');
  const index=18*(side>0?fore:470+rear);
  const field=k=>new THREE.Vector3(...[0,6,12].map(j=>foldedLetters.charCodeAt(index+j+k)/255));
  const plain=field(4),printed=field(5);
  const span=printed.sub(plain);
  return [field(0),field(1),field(2),field(3),plain,new THREE.Vector3(1,1,1).divide(span)];
}

const inkFields=`
  uniform vec3 panelLeft, panelBase, panelRight, panelTop, panelPaper, panelRange;
  float typeCoverage(vec2 at,float lightness) {
    vec3 u=min(at.x-panelLeft,panelRight-at.x);
    vec3 v=min(at.y-panelBase,panelTop-at.y);
    vec3 zone=smoothstep(vec3(0.),vec3(.0035),min(u,v));
    vec3 marks=smoothstep(vec3(.085),vec3(.875),(lightness-panelPaper)*panelRange);
    return dot(zone*marks,vec3(1.,.62,.82));
  }
`;

// Lighting at the hinge and inside the joint depends on physical overhang.
// Ink and the case stock have different roughness. Metallic glints are confined
// to the warm, contrasting tooling on sewn bindings, never the recovered art.
export function enrich(mat,{spine=false,near=false,held=null,side=0,plate=false}={}){
  const parent=mat.onBeforeCompile,baseKey=mat.customProgramCacheKey();
  const kind=held?'hand':near?'near':plate?'plate':'room';
  const type=held&&!spine&&plateType(held,side);
  const ornament=held&&!spine&&!type&&side<0&&held.print.rear>=0;
  if(near||plate){mat.bumpMap=rowGrain();mat.bumpScale=.00032;}
  const close=!!(near||held||plate);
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
        // Centre the grain on the trim, at its physical size. Vary the
        // start of the repeat with each copy, independently of atlas UVs.
        vec2 offsetStock=fract(bindingDye.rg*vec2(9.4,17.8)+abs(bindingSize.zw)*vec2(281.,183.));
        vBumpMapUv=(vCaseUV-.5)*abs(bindingSize.zw)/.0288+offsetStock;
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv=vBumpMapUv;
        #endif
      #endif
    `);
    shader.fragmentShader=vary+'uniform float pressDusk;\n'+shader.fragmentShader;
    if(type){
      for(const [j,label] of ['Left','Base','Right','Top','Paper','Range'].entries())
        shader.uniforms['panel'+label]={value:type[j]};
      shader.fragmentShader=inkFields+shader.fragmentShader;
    }
    if(near||plate){
      const packed=THREE.ShaderChunk.bumpmap_pars_fragment.replace(
        /(texture2D\(\s*bumpMap[^)]*\))\.x/g,'$1[int(floor(vBindingSize.x+.5))]');
      shader.fragmentShader=shader.fragmentShader.replace('#include <bumpmap_pars_fragment>',packed);
    }
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      float coverKind=vBindingSize.x;
      float bindingSide=vBindingSize.y;
      ${close?`
        vec3 pressPigment=diffuseColor.rgb;
        float pressValue=dot(pressPigment,vec3(.2126,.7152,.0722));
        float printReady=1.;
        #ifdef USE_MAP
          ${held&&!spine?'printReady=smoothstep(12.,280.,float(textureSize(map,0).y));':''}
        #endif`:''}
      vec2 unrolled=vCaseUV;
      float nearHinge=bindingSide<0.?1.-unrolled.x:unrolled.x;
      vec2 caseEdges=min(unrolled,1.-unrolled);
      ${held&&!spine?`
        vec2 printEdge=(.5-abs(vMapUv-.5))*vBindingSize.zw;
        float plateCut=min(printEdge.x,printEdge.y);
        printReady*=smoothstep(.0,.00068,plateCut);
        float feather=clamp(.52*fwidth(plateCut),.000024,.00048);
        diffuseColor.rgb=mix(vBindingDye,diffuseColor.rgb,smoothstep(-feather,feather,plateCut));`:''}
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
        ${held?`
          // A faint diagonal crease where the folded flaps meet. Suppress
          // subpixel joins as soon as the book turns away from the viewer.
          vec2 rim=caseEdges*vBindingSize.zw;
          float diagonal=abs(rim.x-rim.y);
          float tip=(1.-smoothstep(-.00032,.00032,turn))*(1.-smoothstep(.00009,.00039,diagonal));
          joint+=.14*tip*(1.-smoothstep(.00031,.0011,fwidth(diagonal)));`:''}
        ${tooled?'':held?'foil=0.;':'foil*=step(1.5,abs(bindingSide));'}`}
      ${held?'occlusion=0.;':`
        float shelfSeat=1.-smoothstep(.0,.037,unrolled.y);
        if(vBindingSize.w>0.)occlusion+=.22*shelfSeat+.07*smoothstep(.87,1.,unrolled.y);
        diffuseColor.rgb*=mix(vec3(1.),vec3(1.035,.977,.915),pressDusk*(.29+.7*occlusion));`}
      ${near||held||plate?`
      #ifdef USE_BUMPMAP
       // The film also picks up uneven dye absorption. Sample physical
       // stock at two pitches, using the same filtered map as the relief.
       // Keep it out of fine print and off the protected plate edges.
       vec2 stock53=vBumpMapUv;
       vec2 wide53=mat2(.390,-.081,.081,.390)*stock53;
       vec2 tooth53=mat2(.91,.524,-.524,.91)*stock53;
       vec4 cloud53=texture2D(bumpMap,wide53);
       vec4 pulp53=texture2D(bumpMap,tooth53);
       int ply53=${held?'0':'int(floor(coverKind+.5))'};
       float tilt53=clamp(.89*(cloud53[ply53]-.502)+.43*(pulp53[ply53]-.502),-.255,.255);
       float weave53=1.-step(.5,abs(coverKind-2.));
       float wash53=tilt53*0.93*(1.-.51*weave53)*${spine?'1.':'.19'};
       float spread53=max(length(dFdx(stock53)),length(dFdy(stock53)))*.0288;
       wash53*=(1.-smoothstep(.00088,.0039,spread53))*(1.-.56*ink);
       diffuseColor.rgb*=1.+wash53*vec3(.936,1.,1.064);
      #endif`:''}
      diffuseColor.rgb*=max(.27,1.-joint-occlusion);
    `);
    // Some room materials already amend this chunk to select the book finish.
    // Install after that decision so the relief always uses the final roughness.
    shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>',`
      ${close?`
        // The deposited film follows the existing pigment. A supplied image
        // gets only a shallow ink film and dielectric reflection. A registered
        // type area on an illustrated board can be stamped into sewn stock.
        float dieWeight=${type?'min(1.,typeCoverage(unrolled,pressValue))*printReady':spine||ornament?'ink':'0.'};
        float dyeLayer=(1.-sqrt(clamp(pressValue,0.,1.)))*${spine||ornament?'0.':'printReady'};
        float sewn=step(1.5,coverKind);
        foil*=dieWeight;
        ${type?`foil=dieWeight*sewn*smoothstep(.08,.37,pressPigment.r-pressPigment.b)
          *smoothstep(.09,.33,pressPigment.g);`:spine||ornament?'':'foil=0.;'}
        // Fade below resolvable print scale. Metres follow the trim, not the
        // image size, containing atlas or a particular inspection camera.
        vec2 pressMetres=vCaseUV*abs(vBindingSize.zw);
        vec2 pressStep=vec2(length(dFdx(pressMetres)),length(dFdy(pressMetres)));
        float pixelSpan=max(pressStep.x,pressStep.y);
        float pressDetail=1.-smoothstep(.00043,.00182,pixelSpan);
        float jacket=1.-step(.5,coverKind);
        float linen=1.-step(.5,abs(coverKind-2.));
        float sealed=${spine||type||ornament?'jacket':'step(.5,bindingSide)*(.34+.66*jacket)'};
        ${near?'roughnessFactor-=.12*smoothstep(.40,.82,dot(diffuseColor.rgb,vec3(.213,.715,.072)));':''}
        float smoothStock=coverKind<.5?.443:coverKind<1.5?.60:coverKind<2.5?.695:.475;
        // The fingers burnish the fore-edge and the rolled spine. Let the
        // scuff die away on the flat board, preserving the illustrated trim.
        vec2 trimM=caseEdges*abs(vBindingSize.zw);
        float lipM=${spine?'min(trimM.x,trimM.y)':'min((1.-nearHinge)*vBindingSize.z,trimM.y)'};
        float burnish=(1.-smoothstep(.00028,.00265,abs(lipM)))*(.026+.014*sewn);
        float finish43=clamp(smoothStock-.021*dyeLayer-(.068+.064*sewn)*dieWeight
          -.092*foil+.055*joint-burnish,.322,.915);
        float base43=clamp(roughnessFactor-.062*ink-.21*foil+.085*joint,.32,.96);
        roughnessFactor=mix(base43,finish43,pressDetail);
        // Thin films sit slightly proud on paper. The stamping die presses
        // into cloth or leather. Retained photographs never become tooling.
        float printDepth=coverKind<.5?.000009:coverKind<1.5?.0000065:coverKind<2.5?-.000036:-.000047;
        float inkZ=printDepth*dieWeight+.000004*dyeLayer;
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
          float clothDetail=1.-smoothstep(.00019,.00065,pixelSpan);
          vec2 raised=dHdxy_fwd()*(.144+.113*linen-.052*sealed)*clothDetail;
          vec2 impression=vec2(dFdx(inkZ),dFdy(inkZ));
          vec2 slope=(raised+impression)*pressDetail/max(pressStep,vec2(.00019));
          slope*=inversesqrt(1.+82.*dot(slope,slope));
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
  mat.customProgramCacheKey=()=>baseKey+'-bindery43-'+kind+(spine?'-spine':type?'-type':ornament?'-ornament':tooled?'-stamp':'-wrap');
  return held?handLight(mat,true,held.frame):shelfLight(mat,true);
}

// Turn the sheet around the board and just under the pastedown. UVs keep
// increasing along the bent sheet to retain a tangent frame at the edges.
// The ink stops at the trim. The adjoining millimetres carry the case dye.
function turnIn(pos,uv,faces,cols,rows,width,height,board){
  const rim=[];
  for(let x=0;x<cols;x++)rim.push(x);
  for(let y=1;y<rows;y++)rim.push(y*cols+cols-1);
  for(let x=cols-2;x>=0;x--)rim.push((rows-1)*cols+x);
  for(let y=rows-2;y>0;y--)rim.push(y*cols);
  // Keep a small overlap with the pastedown, including on the tallest and
  // widest formats. This affects only the last ring on the inside board.
  const tuck=Math.max(.00167,.005*height+.00005,.007*width+.00005);
  let previous=rim;
  for(const [lip,drop,path] of [
    [.000046,.000369,.000101],[.000068,.000505,.000239],
    [.000068,board-.00018,board-.00045],[.000046,board-.000053,board-.00032],
    [0,board+.000023,board-.00023],[-.000139,board+.000052,board-.000088],
    [-tuck,board+.000026,board+tuck-.00023]
  ]){
    const next=rim.map(k=>{
      const x=uv[2*k]-.5,y=uv[2*k+1]-.5;
      const i=pos.length/3;
      pos.push(x*(1+2*lip/width),y*(1+2*lip/height),-drop);
      uv.push(.5+x*(1+2*path/width),.5+y*(1+2*path/height));
      return i;
    });
    for(let i=0;i<rim.length;i++){
      const j=(i+1)%rim.length;
      faces.push(previous[i],next[i],next[j],previous[i],next[j],previous[j]);
    }
    previous=next;
  }
}
export function jacketGeometry(fine=false,width=.175,height=.27,board=.0025){
  const xs=fine?[0,.00075,.0018,.0031,.005,.016,.026,.032,.036,.039,.043,.047,.05,.055,.061,.075,.11,.27,.48,.72,.86,.994,.997,.999,1]:
    [0,.004,.028,.043,.06,.995,1];
  const ys=fine?[0,.00052,.0014,.0022,.004,.043,.19,.38,.62,.81,.957,.996,.9978,.9986,.99948,1]:[0,.003,.997,1];
  const pos=[],uv=[],faces=[];
  for(const v of ys)for(const u of xs){
    const edge=Math.min(u*width,(1-u)*width,v*height,(1-v)*height);
    const roll=Math.sqrt(Math.max(0,1-Math.pow(Math.max(0,1-edge/.00059),2)));
    const joint=.000256*gauss((u-.043)/.0088)-.000027*gauss((u-.055)/.0058);
    const swell=fine?.000072*Math.sin(u*3.14)*Math.sin(v*3.14):0;
    const k=pos.length/3;
    pos.push(u-.5,v-.5,-(1-roll)*(fine?.00028:wrap+.000075)+roll*(swell-joint));
    uv.push(u,v);
    const c=xs.length;
    // Join each coarse corner directly to the first interior sample.
    // Otherwise one triangle of the print drops behind the chamfer.
    if(!fine&&((u===xs[1]&&v===1)||(u===1&&v===ys[1])))
      faces.push(k-c-1,k-c,k-1,k-c,k,k-1);
    else if(u&&v)faces.push(k-c-1,k-c,k,k-c-1,k,k-1);
  }
  if(fine)turnIn(pos,uv,faces,xs.length,ys.length,width,height,board);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(faces);g.computeVertexNormals();return g;
}

// Same folded cross section and sample positions as the Blender press.
// The centre is at the centre of the slot. X increases along printed U,
// Y is upward, Z points towards the viewer at the spine.
// Fold the otherwise exposed clearance back into the binding. The original
// printed vertices, normals, ink coordinates and triangulation are untouched.
// Coordinates are read from the four real corners, including packet quantization.
export function foldReturns(g,native=false){
  const a=g.attributes,p=a.position,uv=a.uv;
  const corners=Array(4);
  for(let i=0;i<p.count;i++){
    const u=uv.getX(i),v=uv.getY(i);
    if((u===0||u===1)&&(v===0||v===1))corners[v===0?u:3-u]=i;
  }
  if(corners.includes(undefined))throw new Error('Missing fold corners');
  const pos=Array.from(p.array),normal=Array.from(a.normal.array),st=Array.from(uv.array);
  const colors=Array.from(a.color.array),indices=Array.from(g.index.array);
  const edge=j=>new THREE.Vector3().fromBufferAttribute(p,corners[j]);
  function inside(q){
    const v=q.clone();
    if(native){v.x+=.00054;v.z-=Math.sign(v.z)*.00059;}
    else{v.z-=.00054;v.x-=Math.sign(v.x)*.00059;}
    v.y-=Math.sign(v.y)*.00049;
    return v;
  }
  for(let j=0;j<4;j++){
    const k=(j+1)%4,base=pos.length/3;
    const left=edge(j),right=edge(k),lo=inside(left),hi=inside(right);
    const n=lo.clone().sub(left).cross(right.clone().sub(left)).normalize();
    for(const [vertex,corner,inset]of [[left,j,false],[lo,j,true],[hi,k,true],[right,k,false]]){
      pos.push(vertex.x,vertex.y,vertex.z);normal.push(n.x,n.y,n.z);
      const point=corners[corner],u=uv.getX(point),v=uv.getY(point);
      // Stay in the boundary texel and preserve a usable texture tangent.
      st.push(inset?u+(.5-u)*.00016:u,inset?v+(.5-v)*.00016:v);
      const strength=inset?.51:.91;
      colors.push(a.color.getX(point)*strength,a.color.getY(point)*strength,a.color.getZ(point)*strength);
    }
    indices.push(base,base+1,base+2,base,base+2,base+3);
  }
  for(const [name,v,size]of [['position',pos,3],['normal',normal,3],['uv',st,2],['color',colors,3]])
    g.setAttribute(name,new THREE.Float32BufferAttribute(v,size));
  g.setIndex(indices);
  return g;
}

export function nativeFold(s){
  const {width:w,height:h,depth:d,print}=s;
  // Upstairs the roll clears an existing bevel. Match the positive
  // clearance on the Blender binding through every side and end.
  const gallery=s.wall==='South'&&s.case!==0;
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
      pos.push((u-.5)*(w-.00017),(v-.5)*(h-.000055),d*.5+(gallery?Math.max(.000018,-.000205+roll*height):-.000205+roll*height));
      colors.push(strength*(1+age),strength*(1+age*.5),strength);
      uv.push(u,v);
      if(u&&y)faces.push(n-row-1,n-row,n,n-row-1,n,n-1);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(faces);g.computeVertexNormals();return gallery?foldReturns(g):g;
}

// A short-radius board softened according to its cover stock. The same
// per-volume dimensions are used by the shelf, hand and editable master.
export function boardRadius(s){
  const variation=(Number(s.bookId)%83)/82;
  return ([245,276,311,345][s.print.finish]+Math.round(32*(variation-.5)))*1e-6;
}

// One closed body before and after the rolled print arrives. X is the
// fore-edge axis, Y is up, Z is the paper thickness in the inspection view.
export function roundedCase(s){
  const {width:w,height:h,depth:d}=s,b=Math.min(.0025,.08*w);
  const vertices=[],normals=[],indices=[];
  const radius=boardRadius(s),signs=[-1,1],samples=3;
  const position=i=>new THREE.Vector3().fromArray(vertices,3*i);
  function triangle(i,j,k){
    const a=position(i),normal=position(j).sub(a).cross(position(k).sub(a));
    if(normal.dot(new THREE.Vector3().fromArray(normals,3*i))<0)indices.push(i,k,j);
    else indices.push(i,j,k);
  }
  function quad(i,j,k,l){triangle(i,j,k);triangle(i,k,l);}
  for(const side of signs){
    const lookup=new Map(),center=(w-b-wrap)*.5*side;
    const half=[.5*d,.5*h,.5*(b-wrap)];
    function point(sign,weights){
      const tag=sign.join('/')+'|'+weights.join('/');
      if(lookup.has(tag))return lookup.get(tag);
      const index=vertices.length/3,length=Math.hypot(...weights);
      lookup.set(tag,index);
      for(let j=0;j<3;j++){
        const n=sign[j]*weights[j]/length;
        vertices.push(sign[j]*(half[j]-radius)+radius*n+(j===2?center:0));
        normals.push(n);
      }
      return index;
    }
    for(const x of signs)for(const y of signs)for(const z of signs){
      const get=(u,v)=>point([x,y,z],[u,v,samples-u-v]);
      for(let u=0;u<samples;u++)for(let v=0;v<samples-u;v++){
        triangle(get(u,v),get(u+1,v),get(u,v+1));
        if(u+v<samples-1)triangle(get(u+1,v),get(u+1,v+1),get(u,v+1));
      }
    }
    for(let axis=0;axis<3;axis++){
      const b=(axis+1)%3,c=(axis+2)%3;
      for(const sign of signs){
        const at=(a,q,j)=>{
          const where=[],weights=[0,0,0];
          where[axis]=sign;where[b]=a;where[c]=q;
          weights[axis]=samples-j;weights[b]=j;
          return point(where,weights);
        };
        quad(at(-1,-1,0),at(1,-1,0),at(1,1,0),at(-1,1,0));
        for(const t of signs)for(let j=0;j<samples;j++)
          quad(at(t,-1,j),at(t,1,j),at(t,1,j+1),at(t,-1,j+1));
      }
    }
  }
  // The core keeps a flat contact plane against the lining.
  const core=new THREE.BoxGeometry(liningDepth,h,w-2*b).translate(-(d-liningDepth)/2,0,0);
  const offset=vertices.length/3;
  vertices.push(...core.attributes.position.array);normals.push(...core.attributes.normal.array);
  for(const i of core.index.array)indices.push(offset+i);
  core.dispose();
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  g.setIndex(indices);return g;
}

// All copies use the same local paper axes. u spans the thickness, v the height
// and z runs from the spine to the fore-edge. All physical distances are metres.
export function paperCut(s){
  const w=s.width-2*Math.min(.0025,s.width*.08),h=s.height-.01,d=s.depth-.012;
  let key=0;
  for(const c of String(s.bookId))key=(Math.imul(key,31)+c.charCodeAt(0))>>>0;
  const grain=(key&1023)/1024,seed=((key>>>10)&2047)/2048,phase=grain+(d*5.178)%1;
  const sections=Math.max(1,Math.round(w/(.00213+seed*.00132)));
  const hollow=.00061+.00044*seed+.00032*(s.print?.finish>=2);
  // The recorded pagination may describe another printing. Retain the
  // measured width and let pagination adjust the average pitch by at most 12%.
  const guess=w/(.000103+.000043*grain);
  const sheets=(s.book?.pages||0)/2;
  const cue=sheets>0?Math.max(.88,Math.min(1.12,Math.sqrt(sheets/guess))):1;
  const marks=Math.round(guess*cue);
  return {w,h,d,grain,seed,phase,sections,hollow,marks};
}
export function leafRelief(p,x,v){
  const q=2*x,q2=q*q,e=q2*q2*q2*q2,f=(x+.5)*p.sections;
  const wave=Math.sin(Math.PI*f)**2;
  const point=.000019*Math.sin(f*3.91+p.grain*6.28)+.000013*Math.sin(f*7.54+p.seed*8);
  const angle=(p.grain-.5)*.000104,skew=(p.seed-.5)*.000071;
  const cut=wave*(.000138+.000032*p.seed)+point;
  const end=.83*cut-.00010*e+angle*q;
  const twist=skew*q;
  const ahead=-(1-q2)*p.hollow+cut-.000122*e+
    q*(angle+(v-.5)*.000080)+.000033*Math.sin(6.283185*v+f*.27+p.grain*6.28);
  return [end,twist,ahead];
}
export function cutLeaves(s=null){
  const p=s?paperCut(s):null;
  const steps=s?p.sections*6:4;
  // Keep the same two meshes and index budgets. The five shelf stations
  // follow the broad bend in the vertex shader. Each gathering resolves
  // into six physical intervals in the inspection camera.
  const rim=s?[[0,0],[0,.994],[.00047,.997],[.0016,.9992],[.0033,1],
    [.28,1],[.54,1],[.78,1],[.9967,1],[.9984,.9992],[.99953,.997],[1,.994],[1,0]]:
    [[0,0],[0,.995],[.0034,1],[.9966,1],[1,.995],[1,0]];
  const positions=[],faces=[],coord=[],details=[],grain=[];
  for(let j=0;j<=steps;j++){
    const x=j/steps-.5;
    for(const [i,[v,z]]of rim.entries()){
      const k=positions.length/3,l=rim.length,around=v<.5?z:2-z;
      if(s){
        const [end,twist,fore]=leafRelief(p,x,v);
        // A constant, hidden 120 micrometre lap under the measured spine.
        positions.push(x*p.w,(v-.5)*p.h+(v<.5?-end:end)+twist,
                       (z-.5)*p.d+(z>.5?fore:-.00112));
        coord.push((v*p.h+around*p.d)/.12+p.phase,x*p.w/.064+p.seed);
        details.push(p.seed,x,p.sections,v);grain.push(p.grain,p.marks);
      }else{
        positions.push(x,v-.5,z-.5);
        coord.push(v,around);
      }
      if(i&&j)faces.push(k-l-1,k-1,k,k-l-1,k,k-l);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(coord,2));
  if(s){
    g.setAttribute('paperDetail',new THREE.Float32BufferAttribute(details,4));
    g.setAttribute('paperGrain',new THREE.Float32BufferAttribute(grain,2));
  }
  g.setIndex(faces);g.computeVertexNormals();
  if(s)g.rotateY(Math.PI/2);
  return g;
}

// Board paper follows the cloth dye. Stock and paper grain set registration,
// with a narrow pressed rule on some of the sewn and raised bindings.
function pastedown(s){
  const {seed,grain}=paperCut(s),k=s.print.finish;
  const cloth=new THREE.Color(s.print.color);
  const hue=new THREE.Color(.802-.091*seed,.743-.115*seed,.634-.152*seed);
  hue.lerp(cloth,[.075,.191,.397,.508][k]+grain*[.077,.148,.212,.196][k]);
  hue.multiplyScalar(1.-k*.045);
  const head=.00106+grain*.000274,fore=.00109+seed*.000266;
  const throat=.00442+.00026*(1-grain);
  const height=s.height-2*head,depth=s.depth-fore-throat;
  return {head,fore,throat,height,depth,hue,grain,ruled:k===3||k===2&&grain>.615};
}

// A continuous U folds along the head, fore-edge and tail. The outer lip
// slips under the turned jacket. The inner end is concealed by the leaves.
function endpaperGeometry(stock=null){
  const pts=[],color=[],uv=[],index=[];
  const runs=stock?[
    [0,0,.000031,.49],[.000095,.000091,.000098,.793],
    [.00030,.00032,.000131,1],[.00056,.00059,.000114,.988],
    ...(stock.ruled?[
      [.000737,.00078,.000111,.97],[.000813,.00086,.000084,.51],
      [.000887,.000936,.000085,.56],[.000963,.001014,.000109,.968]
    ]:[]),
    [.00249,.00327,.000104,.89],
    [.00447-stock.head,.00533-stock.fore,.000092,.683],
    [.00508-stock.head,.00607-stock.fore,.000078,.327],
    [.00699-stock.head,.00918-stock.fore,.000054,.205]
  ]:[
    [0,0,.000031,.49],[.00096,.00129,.000127,1],[.0222,.052,.000054,.119]
  ];
  for(const [head,fore,lift,value]of runs){
    const y=.5-head/(stock?stock.height:1),z=.5-fore/(stock?stock.depth:1),base=pts.length/3;
    for(const [u,v]of [[-y,-.5],[-y,z],[y,z],[y,-.5]]){
      pts.push(lift,u,v);uv.push(v,u);
      color.push(value,value*(.977+.023*value),value*(.92+.08*value));
    }
    if(base)for(let j=base;j<base+3;j++)index.push(j-4,j,j+1,j-4,j+1,j-3);
  }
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
// Physical pitch, winding start, drift and cotton tone vary by binding.
// Keep the original axial and angular UVs, including all seam corrections.
export function threadStock(s,shelf=false){
  if(!s||s.print.finish<2)return [0,0,0,0];
  let key=Number(s.bookId)%2147483647;
  const draw=()=>((key=(key*48271+1234567)%2147483647)/2147483647);
  draw();draw();
  const gallery=s.wall==='South'&&s.case!==0;
  const turns=(s.width-(gallery?.00505:.00474))/(.00193+.00051*draw());
  return [shelf?turns:turns/threadPitch(s),draw(),.031+.046*draw(),draw()];
}
function threadMaterial(instanced,held=null){
  const m=new THREE.MeshStandardMaterial({roughness:.74});
  const batched=instanced||!held;
  m.onBeforeCompile=shader=>{
    if(!batched)shader.uniforms.yarn={value:new THREE.Vector4(...threadStock(held))};
    const vary='varying vec2 vCoil; varying vec4 vThread;\n';
    shader.vertexShader=(batched?'attribute':'uniform')+' vec4 yarn;\n'+vary+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vCoil=vec2(uv.x,uv.y*yarn.x);
      vThread=yarn;`);
    shader.fragmentShader=vary+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 threadAxial=vec2(dFdx(vCoil.y),dFdy(vCoil.y));
      vec2 threadGrad=threadAxial+vec2(dFdx(vCoil.x),dFdy(vCoil.x));
      float threadSlope=0.;
      if(vThread.x>0.){
        vec3 cotton=mix(vec3(.506,.372,.216),vec3(.82,.701,.514),vThread.w);
        vec3 threadDye=diffuseColor.rgb;
        diffuseColor.rgb=.465*(threadDye+cotton);
        // Bound the winding drift as well as the base frequency. Each ply
        // fades independently before its own half-cycle per pixel.
        float axialSpan=dot(abs(threadAxial),vec2(1.));
        float w=dot(abs(threadGrad),vec2(1.))+2.*vThread.z*axialSpan;
        if(w<.47){
          float offset=6.2831853*vThread.y;
          vec2 wave=vec2(1.13097336,2.63893783)*vCoil.y+vec2(offset,-offset);
          vec2 drift=sin(wave);
          float a=6.2831853*(vCoil.x+vCoil.y+vThread.y+vThread.z*dot(drift,vec2(1.,.32)));
          float fibre=6.*a+offset+.94*drift.x;
          float hair=12.*a-offset+.76*drift.y;
          vec4 cottonPass=1.-smoothstep(vec4(.14),vec4(.47),
            vec4(w,2.*w,6.*w+.17*axialSpan,12.*w+.32*axialSpan));
          float band=cos(a);
          float threadMix=.5+cottonPass.x*mix(.5*band,smoothstep(-.48,.48,band)-.5,1.-smoothstep(.033,.146,w));
          vec3 folds=vec3(2.*a,fibre,hair);
          float threadShade=.93+dot(cos(folds)*cottonPass.yzw,vec3(.052,.024,.011));
          diffuseColor.rgb=mix(threadDye,cotton,threadMix)*threadShade;
          threadSlope=dot(sin(folds)*cottonPass.yzw,vec3(.067,.028,.008));
          threadGrad+=threadAxial*(vThread.z*dot(cos(wave),vec2(1.13097336,.84446011)));
        }
      }`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      vec3 yarnX=dFdx(-vViewPosition),yarnY=dFdy(-vViewPosition);
      if(abs(threadSlope)>1e-6){
        vec3 ridge=threadGrad.x*cross(yarnY,normal)+threadGrad.y*cross(normal,yarnX);
        normal=normalize(normal+ridge*(threadSlope*inversesqrt(max(1e-23,dot(ridge,ridge)))));
      }`);
  };
  m.customProgramCacheKey=()=>batched?'row-cotton-40':'held-cotton-40';
  return m;
}
export function cordDye(s){
  return s.print.finish>=2?new THREE.Color(s.print.color).multiplyScalar(.33).addScalar(.022):new THREE.Color(.291,.165,.076);
}
export function threadPitch(s){
  return s.print.finish>=2?Math.round((s.width-.005)/.0022):0;
}
export function nativeCordMaterial(s){
  const m=threadMaterial(false,s);
  if(s)m.color.copy(cordDye(s));
  else m.vertexColors=true; // the desk uses a single mesh for several copies
  return m;
}
function cases(s,emit,withCord){
  const w=s.width,h=s.height,d=s.depth;
  const q=new THREE.Quaternion(),p=new THREE.Vector3(),scale=new THREE.Vector3(),m=new THREE.Matrix4();
  const liner=pastedown(s);
  const sewn=s.print.finish>=2;
  const cotton=cordDye(s);
  const gallery=sewn&&s.wall==='South'&&s.case!==0;
  const r=sewn?profile(s)[4]*1e-6:.00046;
  // The six-sided and ten-sided native bands have different profiles.
  // Seven- and fourteen-sided cylinders share a peak at sin(4π/7).
  const peak=sewn?r*(gallery?Math.sin(2*Math.PI/5):Math.sin(Math.PI/3))/Math.sin(4*Math.PI/7):r;
  const drop=gallery?.00484-r:sewn?.00488:.00509;
  const depth=gallery?.00519+r:sewn?.00569:.00568;
  const span=w-(gallery?.005:.00474);
  for(const sign of [-1,1]){
    p.set(sign*(w*.5-.0025),0,(liner.throat-liner.fore)*.5);
    q.setFromAxisAngle(new THREE.Vector3(0,0,1),sign===1?Math.PI:0);
    emit('paper',m.compose(p,q,scale.set(1,liner.height,liner.depth)),liner.hue,0);
    if(!withCord)continue;
    p.set(0,sign*(h*.5-drop),-d*.5+depth);
    emit('cord',m.compose(p,q.identity(),scale.set(span,peak,r)),cotton,threadPitch(s));
  }
}
export function handDetails(binding,s){
  const toHeld=new THREE.Matrix4().makeRotationY(Math.PI/2);
  const papers=endpaperGeometry(pastedown(s)),cord=cordGeometry(14),mounted=[];
  const paperMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.91});
  const cordMat=threadMaterial(false,s);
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
    const replacement=nativeCordMaterial(s);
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
    if(cord)g.setAttribute('yarn',new THREE.InstancedBufferAttribute(new Float32Array(records.flatMap(r=>threadStock(r.s,true))),4));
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
export function handLight(m,pressed=false,frame=null){
  if(shaded.has(m))return m;
  shaded.add(m);
  const previous=m.onBeforeCompile,key=m.customProgramCacheKey();
  m.onBeforeCompile=(shader,renderer)=>{
    previous.call(m,shader,renderer);
    finishLighting(shader,hour,true,pressed,frame);
  };
  m.customProgramCacheKey=()=>key+'-hand-33-'+pressed;return m;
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
