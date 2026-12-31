import {byline,credit,contributorNote,contributorQuery} from './contributors.js';
import {PRESS} from './binding-index.js';
import {printVersion} from './shelf-press.js';
import {readGrade} from './develop.js';
import * as THREE from 'three';
import {readInterior,loadInterior} from './interior.js';
import { EYE, places, stepPosition, floorAt, shelfAccess, shelfView, ladderView, setLadderY, getLadderY, configureNavigation, refreshMechanisms, validStandpoint, mechanismClear, ladderClear } from './navigation.js';
import {createMechanisms, attachMovingBooks} from './mechanisms.js';
import {walkRoute,ladderStage,restAt,readingAngle} from './navigation.js';
import { createBooks, createInspection } from './books.js';
import { createWoodland } from './woodland.js';
import { createLighting } from './lighting.js';
import { visibleBookHit } from './selection.js';
import {createVisibility} from './visibility.js';
import {createOptics} from './optics.js';
import {createHearthFire} from './fire-glass.js';
import {createReviewDiagnostics} from './review-diagnostics.js';

const $=id=>document.getElementById(id),canvas=$('room');
const parameters=new URLSearchParams(location.search);
const review=createReviewDiagnostics(['127.0.0.1','localhost','[::1]'].includes(location.hostname)&&parameters.has('review'));
let trail=null, destination=parameters.get('place')||'entrance', hour=parameters.get('light')==='dusk'?1:0;
let stoodAt=null,bookScene,bookCamera;
const ROOM_BASE='./assets/carriage-v20/room/';
import {createPanes} from './panes.js';
let reflectWindows,lightingRig,crop,optics,hearthFire,mechanisms,movingBooks,curation={};
const shelfNames={'to-read':'Want to read','currently-reading':'Currently reading','read':'Read'};
let currentReads={links:{}},catalog=[],layout=[],books,room,renderer,scene,camera,weather,inspection;
let linkedCopy=window.self===window.top?parameters.get('book'):null;
let selected=null,activeShelf='all',yaw=0,pitch=0,feet={x:4.8,y:2.4,z:0},seated=false,ladderMode=false,ready=false;
let lastTime=0,time=0,hovered=null,hintUntil=0,drag=null,lastHover=0,returnView=null;
let hoverDirty=true,pointerHere=false,hoverHint=false;
const keys=new Map(),raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2(),lookEuler=new THREE.Euler(0,0,0,'YXZ');
// Independent ownership lets a second finger steer while the first walks.
// A keyboard press and a touch (or two touches) can hold the same direction.
const directions={w:1,arrowup:1,s:2,arrowdown:2,a:4,arrowleft:4,d:8,arrowright:8};
let walkClock=0,firstStep=false;
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const loadJSON=async url=>{const r=await fetch(url);if(!r.ok)throw new Error(`Could not load ${url}: ${r.status}`);return r.json();};
function toast(message,duration=3300){
  hoverHint=false;$('hint').textContent=message;hintUntil=performance.now()+duration;
}
function clearHover(forget=false){
  if(forget)pointerHere=false;
  if(hovered!==null){hovered=null;canvas.style.cursor='grab';}
  if(hoverHint){hoverHint=false;hintUntil=0;$('hint').textContent='';}
}
function pointAtRoom(e){
  if(e.pointerType==='touch'){clearHover(true);return;}
  pointerHere=true;hoverDirty=true;
  pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);
}
function updateHover(now){
  if(!pointerHere)return;
  // A camera move invalidates the old hit. Do not raycast through an
  // overlay or during a walk. Keep action and navigation hints intact.
  if(detailView||trail||keys.size||selected!==null||drag||$('search-dialog').open||$('help-dialog').open){
    clearHover();lastHover=now;hoverDirty=true;return;
  }
  if(!hoverDirty||now-lastHover<=130)return;
  lastHover=now;hoverDirty=false;
  const index=pickBook();
  if(index===hovered)return;
  clearHover();hovered=index;
  if(index===null)return;
  canvas.style.cursor='pointer';
  if(now<hintUntil)return;
  if(index===-1)toast('Climb the ladder',750);
  else if(index===-2||index===-3)toast(index===-2?'Look closer at the helmet':'Look closer at the signed basketball',950);
  else toast(`${books.items[index].book.title} · Select to pick up`,600);
  hoverHint=true;
}
function releaseMouse(){clearHover();trail=null;keys.clear();drag=null;}
function canWalk(){return ready&&selected===null&&!$('search-dialog').open&&!$('help-dialog').open&&!ladderMode&&!seated;}
let detailView=null,displayPieces,pieceMoved=false;
function seePiece(index){
  releaseMouse();
  const helmet=index===-2;
  const group=displayPieces.getObjectByName(helmet?'Field helmet':'Autographed ball');
  group.position.copy(group.userData.home).add(new THREE.Vector3(.405,.012,0));
  pieceMoved=true;
  detailView={helmet,group,old:camera.position.clone(),yaw,pitch,fov:camera.fov,
    center:group.position.toArray(),
    turn:helmet?.76:.058,tilt:helmet?.089:.051};
  framePiece(true);
  canvas.style.cursor='grab';
  toast(helmet?'2014 Michigan State · Drag to turn the helmet':'Wilson Solution · Drag to turn the signed ball',2150);
  review.event(helmet?'helmet':'basketball');
}
function framePiece(fit=false){
  if(!detailView)return;
  const {center:[x,h,z],turn,tilt,helmet}=detailView;
  const radius=.546,c=Math.cos(tilt)*radius;
  camera.position.set(x+c*Math.cos(turn),h+radius*Math.sin(tilt),z-c*Math.sin(turn));
  if(fit){
    const vertical=helmet?.345:.333,horizontal=helmet?.379:.344;
    camera.fov=Math.min(90,THREE.MathUtils.radToDeg(2*Math.atan(Math.max(vertical,horizontal/camera.aspect)/(2*radius))));
    camera.updateProjectionMatrix();
  }
  setLook([x,h,z]);
}
function stepBack(){
  if(!detailView)return;
  const {group}=detailView;
  group.position.copy(group.userData.home);group.quaternion.identity();pieceMoved=true;
  camera.position.copy(detailView.old);camera.fov=detailView.fov;camera.updateProjectionMatrix();
  yaw=detailView.yaw;pitch=detailView.pitch;detailView=null;
  hovered=null;drag=null;updateLook();$('hint').textContent='';
}
function walkBy(f,s,dt){
  const length=Math.hypot(f,s);if(!length||!canWalk())return;
  stepBack();clearHover();hoverDirty=true;f/=length;s/=length;
  feet=stepPosition(feet,(-Math.sin(yaw)*f+Math.cos(yaw)*s)*dt*1.65,(Math.cos(yaw)*f+Math.sin(yaw)*s)*dt*1.65);
  camera.position.x=feet.x;camera.position.z=-feet.y;camera.position.y=THREE.MathUtils.damp(camera.position.y,feet.z+EYE,18,dt);
}
// Integrate only the part of an interval for which each direction was
// actually held. Event timestamps and rAF share a clock in modern browsers.
// A frame delivered after an input can have an earlier timestamp.
function pressTime(e){
  const now=performance.now();
  return e.timeStamp>0&&e.timeStamp<=now+1?e.timeStamp:now;
}
function advanceWalk(now,minimum=0){
  if(!keys.size)return;
  const dt=Math.min(.104,Math.max(minimum,(now-walkClock)/1000));
  if(dt<=0)return;
  walkClock=Math.max(walkClock,now);firstStep=false;
  let mask=0;
  for(const direction of keys.values())mask|=direction;
  const f=Number(!!(mask&1))-Number(!!(mask&2));
  const s=Number(!!(mask&8))-Number(!!(mask&4));
  walkBy(f,s,dt);
}
function pressWalk(id,key,e){
  if(keys.has(id)||!ready||selected!==null)return;
  trail=null;
  if(seated)leaveSeat();
  if(!canWalk())return;
  const t=pressTime(e);
  if(keys.size)advanceWalk(t);
  else walkClock=t;
  firstStep=!keys.size;
  keys.set(id,directions[key]);
}
function releaseWalk(id,e){
  if(!keys.has(id))return;
  if(e.type==='keyup'||e.type==='pointerup'){
    // Retain the short keyboard nudge. A sub-frame touch gets at least
    // one 60 Hz step, even with a low-precision event clock.
    const tap=firstStep&&keys.size===1;
    advanceWalk(pressTime(e),tap?(e.type==='keyup'?.065:1/60):0);
  }
  keys.delete(id);
}
function setLook(target){camera.lookAt(...target);lookEuler.setFromQuaternion(camera.quaternion,'YXZ');yaw=lookEuler.y;pitch=lookEuler.x;hoverDirty=true;}
function updateLook(){pitch=THREE.MathUtils.clamp(pitch,-1.36,1.36);camera.quaternion.setFromEuler(lookEuler.set(pitch,yaw,0,'YXZ'));hoverDirty=true;}
function sizeRenderer(){
  // Bound GPU fill cost on large/retina displays while retaining source detail.
  const lean=matchMedia('(pointer: coarse), (max-width: 760px)').matches||navigator.deviceMemory<=4;
  const budget=lean?1024000:1680000;
  renderer.setPixelRatio(Math.min(devicePixelRatio,lean?1.25:1.75,Math.sqrt(budget/(innerWidth*innerHeight))));
  renderer.setSize(innerWidth,innerHeight);
}
function enterPlace(name){
  if(!ready||!Object.hasOwn(places,name))return false;
  stepBack();const place=places[name];camera.fov=64;camera.updateProjectionMatrix();
  const next={x:place.position[0],y:place.position[1],z:place.position[2]-(place.seated?1.17:EYE)};
  if(name==='sports'&&camera.aspect<1.15)
   next.x=Math.max(next.x,Math.min(2.72,.205+.968/camera.aspect));
  if(!place.seated){const h=floorAt(next.x,next.y,next.z,true);if(h===null){toast('This route is temporarily blocked.');return false;}next.z=h;}
  closeBook(false);releaseMouse();parkLadder(next);ladderMode=false;seated=!!place.seated;feet=next;
  camera.position.set(feet.x,feet.z+(seated?1.17:EYE),-feet.y);setLook([place.look[0],place.look[2],-place.look[1]]);
  if(name==='porch'){mechanisms.setTarget('foyer',true);syncMovingParts();}
  stoodAt=null;syncSeat();$('ladder').textContent='Ladder';toast(name==='sports'?'Select the helmet or basketball to look closer.':name==='porch'?'Walk through the entrance into the foyer.':seated?'Use Stand up or a movement key to leave the chair.':name==='arrival'?'Follow the path to the porch. Use Explore to open the entrance.':'Drag to look. Select a book on the shelf.');review.event(name);return true;
}
function parkLadder(stand=feet){
  const y=restAt(stand);
  $('ladder').textContent='Ladder';
  if(Math.abs(getLadderY()-y)<1e-5)return;
  setLadderY(y);mechanisms.setLadderY(y);
  refreshMechanisms();hoverDirty=true;
}
function syncSeat(){
  $('seat').textContent=seated?'Stand up':'Sit by fire';
  $('seat').setAttribute('aria-pressed',String(seated));
}
function leaveSeat(){
  if(!seated)return;
  const next=stoodAt||(feet.z>2?{x:2.2,y:1.05,z:3.2}:feet.y>5?{x:6.38,y:6.74,z:0}:{x:1.83,y:3.3,z:0});
  if(!validStandpoint(next)){enterPlace(next.z>2?'gallery':'fireside');return;}
  seated=false;feet=next;camera.position.set(feet.x,feet.z+EYE,-feet.y);
  stoodAt=null;syncSeat();hoverDirty=true;toast('Back on your feet.',1250);
}
function toggleSeat(){
  if(!ready)return;
  if(seated){leaveSeat();return;}
  const back=feet.z===0&&Math.hypot(feet.x-2.59,feet.y-2.49)<2.45?{...feet}:null;
  enterPlace('chair');stoodAt=back;
}
function facePoint(x,y,height,dt){
  const dx=feet.x-x,dy=y-feet.y;
  const turn=Math.atan2(dx,dy)-yaw;
  const t=1-Math.exp(-5.2*dt);
  yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*t;
  pitch+=(Math.atan2(height-camera.position.y,Math.hypot(dx,dy))-pitch)*t;
  updateLook();
}
function startRoute(){
  const [x,y]=places.fireside.position;
  trail=walkRoute(feet,{x,y,z:0});
  if(!trail){toast('Step clear of the furniture, then choose Fireside.');return;}
  toast('Walking to the fire · Drag or move to take over',2400);
  review.event('approach');
}
function approachFire(){linkedCopy=null;
  if(!ready){destination='fireside';$('loading-fire').lastChild.textContent='Starting at the fire…';return;}
  stepBack();closeBook();releaseMouse();
  if(reduced){enterPlace('fireside');return;}
  if(ladderMode)toggleLadder();
  if(seated)leaveSeat();
  parkLadder();
  if(feet.y< -2.62&&mechanisms.current.foyer<1){
    mechanisms.setTarget('foyer',true);syncMovingParts();
    trail='entry';toast('Opening the entrance door…');return;
  }
  startRoute();
}
function followTrail(dt){
  if(trail==='entry'){
    if(mechanisms.current.foyer===1)startRoute();
    return;
  }
  // A long frame can span a corner. Spend its remaining time on the
  // next segment, retaining each intermediate stair and collision test.
  let remaining=dt;
  while(trail&&remaining>1e-7){
    const p=trail[0],dx=p.x-feet.x,dy=p.y-feet.y,dist=Math.hypot(dx,dy);
    const stair=feet.z>.04||p.z>.04;
    const speed=stair?1.14:feet.y< -3?2.12:1.55;
    const rate=trail.length===1?Math.min(speed,.44+dist*2):speed;
    const step=Math.min(dist,remaining*rate),dt=step/rate;
    remaining-=dt;
    if(dist>0){
      const n=Math.max(1,Math.ceil(step/.018));
      const a=feet;
      for(let i=1;i<=n;i++){
        const x=a.x+dx*step/dist*i/n,y=a.y+dy*step/dist*i/n,z=floorAt(x,y,feet.z);
        if(z===null||Math.abs(z-feet.z)>.22){trail=null;toast('Walk clear of the obstruction to continue.');return;}
        feet={x,y,z};
      }
      camera.position.x=feet.x;camera.position.z=-feet.y;
      camera.position.y=THREE.MathUtils.damp(camera.position.y,EYE+feet.z,10,dt);
    }
    // Follow the stairs and door openings with a little look-ahead. On the
    // final approach, keep the fireplace in view while rounding the wing chair.
    if(!stair&&feet.y>=1.22&&feet.x<=5.18)facePoint(.22,4.275,.64,dt);
    else{
      let a=feet,budget=stair?.83:1.75;
      for(const node of trail){
        const l=Math.hypot(a.x-node.x,a.y-node.y);
        if(l>budget){a={x:a.x+(node.x-a.x)*budget/l,y:a.y+(node.y-a.y)*budget/l,z:a.z+(node.z-a.z)*budget/l};break;}
        budget-=l;a=node;
      }
      facePoint(a.x,a.y,a.z+(stair?1.25:1.38),dt);
    }
    if(step>=dist-.00001){
      trail.shift();
      if(!trail.length){trail=null;facePoint(.22,4.275,.64,1);toast('Sit by fire for the view from the reading chair.');review.event('fireside');}
    }else break;
  }
}
function quiet(){
  document.querySelector('.room-actions').open=false;
  const hidden=document.body.classList.toggle('quiet');
  $('quiet').setAttribute('aria-pressed',String(hidden));
  $('quiet').title=hidden?'Show controls (H)':'Hide controls (H)';
  $('quiet').setAttribute('aria-label',$('quiet').title);
}
function lightButton(){
  $('light').textContent=hour?'Afternoon':'Dusk';
  $('light').setAttribute('aria-pressed',String(!!hour));
}
$('light').onclick=()=>{hour=1-hour;lightButton();};
$('to-fire').onclick=approachFire;$('loading-fire').onclick=approachFire;
$('seat').onclick=toggleSeat;$('quiet').onclick=quiet;
function openSearch(){linkedCopy=null;document.querySelector('.room-actions').open=false;releaseMouse();if(!$('search-dialog').open)$('search-dialog').showModal();renderResults();$('query').focus();}
function filteredBooks(query=$('query').value,shelf=activeShelf){
 const match=contributorQuery(query);
 return catalog.filter(b=>(shelf==='all'||b.shelf===shelf)&&match(b,curation.sectionLabels?.[layout.find(s=>s.bookId===b.id)?.section]||''));
}
function textElement(tag,content,className){const e=document.createElement(tag);e.textContent=content;if(className)e.className=className;return e;}
// The catalogue keeps its own edition links. These designs exist only for missing jackets.
function libraryBoard(book,large=false){
  const n=PRESS[book.id]?.[5];
  if(!(n>=0))return large?textElement('div','Original cover unavailable.','missing-cover'):textElement('span',book.title.slice(0,1),'mini-cover');
  const cell=large?n%6:n;
  const [cols,cw,ch,g,W,H]=large?[3,680,982,4,2040,1964]:[24,80,115,3,1920,2304];
  const w=cw-2*g,h=ch-2*g,x=cell%cols*cw+g,y=Math.floor(cell/cols)*ch+g;
  const sheet=large?'f'+Math.floor(n/6):'covers';
  const tile=textElement('span','','mini-cover');
  tile.title='Original library illustration for '+book.title+'. Publisher cover unavailable.';
  tile.setAttribute('aria-hidden','true');
  Object.assign(tile.style,{border:'none',backgroundRepeat:'no-repeat',
    backgroundImage:'url("./assets/bindings-v33/'+sheet+'.webp?v='+printVersion(sheet)+'")',
    backgroundSize:(100*W/w)+'% '+(100*H/h)+'%',
    backgroundPosition:(100*x/(W-w))+'% '+(100*y/(H-h))+'%'});
  if(!large)return tile;
  Object.assign(tile.style,{width:'85px',height:'123px'});
  const figure=textElement('div','','library-binding');
  const caption=textElement('span','Library design','muted');
  Object.assign(caption.style,{display:'block',fontSize:'.69rem',marginTop:'6px',textAlign:'center'});
  figure.title=tile.title;figure.append(tile,caption);
  return figure;
}
function renderResults(){
  const result=filteredBooks();$('result-count').textContent=`${result.length.toLocaleString()} ${result.length===1?'book':'books'}`;const fragment=document.createDocumentFragment();
  if(!result.length)fragment.append(textElement('p','No books found. Try another title, author, or shelf.','muted'));
  for(const b of result){const button=document.createElement('button');button.className='result';button.setAttribute('aria-label',`${b.title}, ${byline(b)}. ${shelfNames[b.shelf]}. Inspect book.`);
    if(b.cover){const image=document.createElement('img');image.src=b.cover;image.alt='';image.loading='lazy';image.width=38;image.height=57;image.addEventListener('error',()=>image.replaceWith(textElement('span',b.title.slice(0,1),'mini-cover')),{once:true});button.append(image);}else button.append(libraryBoard(b));
    const text=document.createElement('span');text.append(textElement('span',b.title,'result-title'),textElement('span',credit(b),'result-author'));button.append(text,textElement('span',shelfNames[b.shelf],'result-shelf'));button.addEventListener('click',()=>selectBook(b.id));fragment.append(button);
  }$('results').replaceChildren(fragment);
}
function selectBook(id){linkedCopy=null;
  const b=catalog.find(x=>x.id===String(id));if(!b)throw new Error('Book not found.');
  stepBack();releaseMouse();$('search-dialog').close();if(selected===null&&camera)returnView={position:camera.position.clone(),yaw,pitch,feet:{...feet},seated,ladderMode};
  selected=b.id;inspection?.dispose();inspection=null;if(lightingRig)lightingRig.inspection.visible=true;
  $('book-title').textContent=b.title;$('book-author').textContent=byline(b);$('book-shelf').textContent=shelfNames[b.shelf]||b.shelf;
  $('book-rating').textContent=b.rating?'★'.repeat(Math.max(0,Math.min(5,Number(b.rating))))+'☆'.repeat(5-Math.max(0,Math.min(5,Number(b.rating)))):'Not yet rated';
  const cover=$('book-cover');cover.replaceChildren();if(b.cover){const img=document.createElement('img');img.src=b.cover;img.alt=`Cover of ${b.title}`;img.addEventListener('error',()=>img.replaceWith(textElement('span','Cover unavailable','missing-cover')),{once:true});cover.append(img);}else cover.append(libraryBoard(b,true));
  const facts=$('book-facts');facts.replaceChildren();for(const [name,value] of [['Contributor',contributorNote(b)],['Published',b.year],['Length',b.pages?`${b.pages} pages`:null],['Read',b.dateRead],['Added',b.dateAdded]]){if(value)facts.append(textElement('dt',name),textElement('dd',String(value)));}
  $('book-tags').textContent=b.tags?.length?b.tags.map(t=>t.replaceAll('_',' ')).join(' · '):'';
  const description=$('book-description');description.replaceChildren();if(b.description?.reviewStatus==='reviewed'){description.append(textElement('h3','About this book'),textElement('p',b.description.text));const sources=document.createElement('details');sources.append(textElement('summary',b.id==='51893'?'Synopsis sources · other editions':'Description sources'));for(const source of b.description.sources||[]){const a=textElement('a',source.title);a.href=source.url;a.target='_blank';a.rel='noopener noreferrer';sources.append(a);}description.append(sources);}
  const review=$('book-review');review.replaceChildren();if(b.review){if(b.spoiler){const button=textElement('button','Show review (contains spoilers)');button.onclick=()=>review.replaceChildren(textElement('p',b.review));review.append(button);}else review.append(textElement('p',b.review));}
  const slot=layout.find(x=>x.bookId===b.id);$('book-location').textContent=slot?`${curation.sectionLabels?.[slot.section]||'Classification pending'} · ${slot.access==='desk'?'Currently reading · Writing desk':slot.case===16&&slot.wall==='South'?'Upstairs favourites':slot.access==='gallery'?'Upper gallery':slot.access==='ladder'?'Ladder shelves':'Ground floor'}`:'Shelf location unavailable';
  const goodreads=$('goodreads-link');goodreads.href=`https://www.goodreads.com/book/show/${encodeURIComponent(b.id)}`;
  const readwise=$('readwise-link'),linked=currentReads.links?.[b.id];readwise.hidden=!linked;if(linked)readwise.href=linked.highlightsUrl;else readwise.removeAttribute('href');
  $('go-to-book').textContent=slot?.access==='desk'?'Take me to the desk':'Take me to its shelf';
  $('go-to-book').disabled=!ready;$('inspection-tip').textContent=ready?'Drag the book to turn it. Close to put it back.':'The collection is available here while the room loads.';
  if(ready){$('hint').textContent='';inspection=createInspection(b,slot);bookScene.add(inspection.group);inspection.group.rotation.y=innerWidth>700 ? .64 : .38;positionInspection();books.hold(books.items.findIndex(s=>s.bookId===b.id));}
  if(!$('book-dialog').open)$('book-dialog').show();document.body.classList.add('inspecting');$('book-view-controls').hidden=!ready;$('put-back').focus();return {id:b.id,title:b.title,author:credit(b),shelf:b.shelf};
}
function positionInspection(){
  if(!inspection)return;const mobile=innerWidth<=700,expanded=document.body.classList.contains('book-enlarged');
  const label=Math.cos(inspection.group.rotation.y)>=0?'Show back':'Show front';
  const action=$('turn-book');
  if(action.textContent!==label)action.textContent=label;
  const H=innerHeight,W=innerWidth;
  const {width,height,depth}=inspection.dimensions,extent=new THREE.Vector3(),corners61=[];
  for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){
    const v=new THREE.Vector3(x*width/2,y*height/2,z*depth/2).applyEuler(inspection.group.rotation);
    extent.max(new THREE.Vector3(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z)));
    // Bound the board turn-ins and the asymmetric rolled left edge.
    // Measured over 967 native cases and their initial shell meshes.
    const rim61=.00035*height;
    corners61.push(new THREE.Vector3(x*width/2+(x<0?-.0246*height:rim61),
      y*(height/2+rim61),z*(depth/2+rim61)).applyEuler(inspection.group.rotation));
  }
  // Screen-space margins are shared with the details sheet and its controls.
  const top=mobile?133:83,bottom=expanded?(mobile?23:90):(mobile?H*.42+26:92);
  const right=expanded||mobile?18:408,left=18;
  const visibleHeight=2*1.35*Math.tan(THREE.MathUtils.degToRad(bookCamera.fov/2));
  const unit=visibleHeight/H;
  const scaleLimit=Math.min(Math.max(70,H-top-bottom)*unit/(2*extent.y),Math.max(90,W-left-right)*unit/(2*extent.x));
  let scale=Math.min(expanded?2.1:(mobile?.92:1.34),scaleLimit/(1+scaleLimit*extent.z/1.35));
  // Off-centre books turn towards an edge of the frame. Project every
  // corner into the free rectangle, including its individual depth. Keep
  // the old scale and position wherever the current pose already fits.
  const centre61=(low,high,axis)=>{
    const a=(low-4)*unit,b=(high+4)*unit,mid=(a+b)/2;
    if(b<=a)return ()=>mid;
    let lo=0,hi=0;
    for(const v of corners61){
      lo=Math.max(lo,-v[axis]-a*v.z/1.35);
      hi=Math.max(hi, v[axis]+b*v.z/1.35);
    }
    scale=Math.min(scale,(b-a)/Math.max(1.e-8,lo+hi));
    return ()=>THREE.MathUtils.clamp(mid,a+scale*lo,b-scale*hi);
  };
  const x61=centre61(left-W/2,W/2-right,'x');
  const y61=centre61(bottom-H/2,H/2-top,'y');
  inspection.group.position.set(x61(),y61(),-1.35);
  bookCamera.aspect=W/H;bookCamera.updateProjectionMatrix();
  inspection.group.scale.setScalar(scale);
}
function validLadderPose(point){
  if(Math.abs(point.y-getLadderY())>.0001||point.z<.75||point.z>4.231)return false;
  const expected=ladderView(point.y,point.z+EYE);
  return Math.abs(point.x-expected.x)<.0001;
}
function boardLadder(destination,stage){
  // Named shelf navigation is instantaneous. Leave the ladder's travel lane
  // before relocating it, then board only after its new transform is applied.
  feet=stage;camera.position.set(stage.x,EYE,-stage.y);
  setLadderY(destination.y);mechanisms.setLadderY(getLadderY());refreshMechanisms();
  feet=destination;ladderMode=true;seated=false;syncSeat();
}
function closeBook(restore=true){
  if(selected===null)return;inspection?.dispose();inspection=null;selected=null;if(lightingRig)lightingRig.inspection.visible=false;books?.hold(null);$('book-dialog').close();document.body.classList.remove('inspecting','book-enlarged');$('book-view-controls').hidden=true;$('zoom-book').textContent='Enlarge book';
  if(restore&&returnView&&camera){if(returnView.seated||(returnView.ladderMode?validLadderPose(returnView.feet):validStandpoint(returnView.feet))){camera.position.copy(returnView.position);yaw=returnView.yaw;pitch=returnView.pitch;feet={...returnView.feet};seated=returnView.seated;ladderMode=returnView.ladderMode;updateLook();}else{feet={x:4.8,y:2.4,z:0};seated=false;ladderMode=false;parkLadder();camera.position.set(4.8,EYE,-2.4);setLook([3.8,2.5,-6.2]);}}returnView=null;canvas.focus({preventScroll:true});
}
function goToBook(){
  if(!ready||selected===null)return false;
  const index=books.items.findIndex(s=>s.bookId===selected),slot=layout.find(s=>s.bookId===selected);if(!slot)return false;
  let view=shelfView(slot);
  if(movingBooks.movingIds.has(slot.bookId)){
    const target=movingBooks.worldCenter(index,new THREE.Vector3());
    const normal=new THREE.Vector3(1,0,0).transformDirection(mechanisms.delta('SecretDoor_v11_Root'));
    const anchor=target.clone().addScaledVector(normal,1.2);
    // The former door is fixed; retain its native parent transform and aisle approach.
    view={feet:{x:anchor.x,y:shelfView(slot).feet.y,z:3.2},ladder:false};
  }
  if(!view.ladder&&!validStandpoint(view.feet,true)){
    const alternatives=slot.wall==='South'?[{...view.feet,y:view.feet.y+.8}]:[{...view.feet,x:1.98}];
    const safe=alternatives.find(p=>validStandpoint(p,true));
    if(!safe){toast('This shelf approach is blocked. Try another viewpoint.');return false;}view.feet=safe;
  }
  const stage=view.ladder?ladderStage(view.feet.y):null;
  if(view.ladder&&!stage){toast('The ladder approach is blocked. Choose another shelf.');return false;}
  closeBook(false);releaseMouse();camera.fov=60;camera.updateProjectionMatrix();seated=false;ladderMode=view.ladder;feet=view.feet;
  if(ladderMode)boardLadder(view.feet,stage);else parkLadder();
  const angle=readingAngle(slot,feet);
  camera.position.fromArray(angle.eye);setLook(angle.target);
  syncSeat();$('ladder').textContent=ladderMode?'Climb down':'Ladder';toast(ladderMode?'At the upper shelves · Choose Climb down to return.':slot.access==='desk'?'Your current read is on the desk. Select it to pick it up.':'Your book is here. Select its spine to pick it up.');review.event('book-shelf');return true;
}
function toggleLadder(){
  if(!ready)return;stepBack();closeBook(false);releaseMouse();
  if(ladderMode){
    const next=ladderStage(getLadderY());
    if(!next){toast('The ladder landing is blocked.');return;}
    ladderMode=false;seated=false;feet=next;parkLadder();
    camera.position.set(feet.x,EYE,-feet.y);setLook([.25,1.52,-feet.y]);
    toast('Back on the floor.');review.event('ladder-landing');
  }else{
    // Free climbing always starts north of the hearth. A catalogue request
    // can still bring the ladder to an individual upper book by the chair.
    const y=getLadderY();
    const stage=ladderStage(y);
    if(!stage){toast('The ladder approach is blocked.');return;}
    boardLadder(ladderView(y),stage);
    camera.position.set(feet.x,feet.z+EYE,-feet.y);setLook([.22,4.8,-feet.y]);
    $('ladder').textContent='Climb down';toast('On the library ladder · Select a book, or climb down.');review.event('ladder');
  }
}
function syncMovingParts(){
  if(!mechanisms)return;movingBooks?.update();refreshMechanisms();hoverDirty=true;
  for(const [id,key,label] of [['foyer-door','foyer','entrance door'],['television','television','television']]){
    const open=mechanisms.target[key]===1,button=$(id);
    if(button.getAttribute('aria-pressed')===String(open))continue;
    button.textContent=(key==='television'?(open?'Conceal ':'Reveal '):(open?'Close ':'Open '))+label;
    button.setAttribute('aria-pressed',String(open));
  }
}
function toggleMechanism(key){
  if(!ready)return;closeBook();releaseMouse();
  if(!mechanismClear(key,feet)){toast('Step clear of the moving doors first.');return;}
  mechanisms.setTarget(key,mechanisms.target[key]!==1);syncMovingParts();
}
function registerAgentTools(){
  const context=document.modelContext;if(!context?.registerTool)return;const lifecycle=new AbortController();window.addEventListener('pagehide',()=>lifecycle.abort(),{once:true});
  const tools=[
    {name:'search_library_books',description:'Search Max’s current library catalog by title, author or ISBN and Goodreads shelf.',inputSchema:{type:'object',properties:{query:{type:'string'},shelf:{type:'string',enum:['all','read','to-read','currently-reading']}},additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:true},execute(input){if(!input||typeof input!=='object'||(input.query!==undefined&&typeof input.query!=='string')||(input.shelf!==undefined&&!['all','read','to-read','currently-reading'].includes(input.shelf)))throw new Error('Invalid search.');const matches=filteredBooks(input.query||'',input.shelf||'all');return {total:matches.length,books:matches.slice(0,100).map(b=>({id:b.id,title:b.title,author:credit(b),shelf:b.shelf}))};}},
    {name:'inspect_library_book',description:'Open a book from the catalog in the visible book inspection panel.',inputSchema:{type:'object',properties:{bookId:{type:'string'}},required:['bookId'],additionalProperties:false},annotations:{readOnlyHint:false,untrustedContentHint:true},execute(input){if(typeof input?.bookId!=='string')throw new Error('A Goodreads book ID is required.');return selectBook(input.bookId);}},
    {name:'navigate_library_room',description:'Move the visible camera to a named place in the room.',inputSchema:{type:'object',properties:{place:{type:'string',enum:Object.keys(places)}},required:['place'],additionalProperties:false},annotations:{readOnlyHint:false,untrustedContentHint:false},execute(input){if(!Object.hasOwn(places,input?.place)||!ready||!enterPlace(input.place))throw new Error('Place unavailable.');return {place:input.place};}},
  ];for(const tool of tools){try{Promise.resolve(context.registerTool(tool,{signal:lifecycle.signal})).catch(()=>{});}catch{}}
}

$('foyer-door').onclick=()=>toggleMechanism('foyer');$('television').onclick=()=>toggleMechanism('television');
$('find').onclick=openSearch;$('loading-search').onclick=openSearch;$('query').addEventListener('input',renderResults);
document.querySelectorAll('[data-shelf]').forEach(b=>b.onclick=()=>{activeShelf=b.dataset.shelf;document.querySelectorAll('[data-shelf]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));renderResults();});
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());
document.querySelectorAll('[data-place]').forEach(b=>b.onclick=()=>{document.querySelector('.room-actions').open=false;enterPlace(b.dataset.place);});
$('help').onclick=()=>{releaseMouse();$('help-dialog').showModal();};$('put-back').onclick=()=>closeBook();$('go-to-book').onclick=goToBook;$('ladder').onclick=toggleLadder;
$('zoom-book').onclick=()=>{const expanded=document.body.classList.toggle('book-enlarged');$('zoom-book').textContent=expanded?'Return to details':'Enlarge book';positionInspection();};
$('close-book-view').onclick=()=>closeBook();
$('turn-book').onclick=()=>{if(!inspection)return;const back=Math.cos(inspection.group.rotation.y)>=0;inspection.group.rotation.set(-.035,back?Math.PI:0,0);positionInspection();};
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    if(!document.querySelector('.room-actions').open&&!$('help-dialog').open&&!$('search-dialog').open)stepBack();
    trail=null;closeBook();document.querySelector('.room-actions').open=false;keys.clear();return;
  }
  if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
  if(e.key==='/'){e.preventDefault();openSearch();return;}
  if($('search-dialog').open||$('help-dialog').open)return;
  const key=e.key.toLowerCase();
  if(!e.repeat&&key==='h'&&selected===null){quiet();return;}
  if(Object.hasOwn(directions,key)){e.preventDefault();pressWalk(key,key,e);}
});
window.addEventListener('keyup',e=>releaseWalk(e.key.toLowerCase(),e));
function clearInput(){clearHover(true);keys.clear();drag=null;}
window.addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',()=>{clearInput();lastTime=0;});
document.querySelectorAll('[data-move]').forEach(b=>{
  const key={forward:'w',left:'a',back:'s',right:'d'}[b.dataset.move];
  b.addEventListener('pointerdown',e=>{
    e.preventDefault();b.setPointerCapture(e.pointerId);pressWalk(e.pointerId,key,e);
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture']){
    b.addEventListener(event,e=>releaseWalk(e.pointerId,e));
  }
});
canvas.addEventListener('pointerenter',pointAtRoom);
canvas.addEventListener('pointerleave',()=>clearHover(true));
canvas.addEventListener('pointerdown',e=>{
  if(!ready||drag)return;
  clearHover(e.pointerType==='touch');trail=null;canvas.focus({preventScroll:true});
  drag={lastX:e.clientX,lastY:e.clientY,moved:0,id:e.pointerId};
  canvas.setPointerCapture(e.pointerId);
});
function movePointer(e){
  if(!ready||drag&&drag.id!==e.pointerId)return;
  pointAtRoom(e);
  if(!drag)return;
  const dx=e.clientX-drag.lastX,dy=e.clientY-drag.lastY;
  drag.lastX=e.clientX;drag.lastY=e.clientY;drag.moved+=Math.abs(dx)+Math.abs(dy);
  if(inspection){inspection.group.rotation.y+=dx*.008;inspection.group.rotation.x=THREE.MathUtils.clamp(inspection.group.rotation.x+dy*.008,-1.35,1.35);positionInspection();}
  else if(detailView){
    const d=detailView;
    const axis=new THREE.Vector3(0,1,0).applyQuaternion(camera.quaternion);
    d.group.rotateOnWorldAxis(axis,dx*.008);
    axis.set(1,0,0).applyQuaternion(camera.quaternion);
    d.group.rotateOnWorldAxis(axis,dy*.008);pieceMoved=true;
  }else{yaw+=dx*.003;pitch+=dy*.003;updateLook();}
}
canvas.addEventListener('pointermove',movePointer);
canvas.addEventListener('pointerup',e=>{
  if(!ready||drag?.id!==e.pointerId)return;
  // A fast swipe can finish between coalesced move events.
  if(drag.lastX!==e.clientX||drag.lastY!==e.clientY)movePointer(e);
  const tap=drag.moved<8;drag=null;
  if(tap&&selected===null){
    pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);
    const index=detailView?null:pickBook();
    if(index===-1)toggleLadder();
    else if(index===-2||index===-3)seePiece(index);
    else if(index!==null)selectBook(books.items[index].bookId);
  }
});
for(const event of ['pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{
  if(drag?.id===e.pointerId){clearHover(true);drag=null;}
});
function pickBook(){
  if(!books)return null;crop(camera);camera.updateWorldMatrix(true,false);room?.updateWorldMatrix(true,true);raycaster.setFromCamera(pointer,camera);
  const book=visibleBookHit(raycaster,books.volumes,room);
  if(book!==null||ladderMode)return book;
  const ladder=room.getObjectByName('WEB_MOVABLE_LADDER');
  const rung=ladder&&raycaster.intersectObject(ladder,true)[0];
  // Test the complete piece before looking along a ray for obstructions.
  const prop=!seated&&displayPieces&&raycaster.intersectObject(displayPieces,true)[0];
  const hit=prop&&(!rung||prop.distance<rung.distance)?prop:rung;
  if(!hit||hit.distance>10)return null;
  const far=raycaster.far;
  try{
    raycaster.far=hit.distance-.002;
    const blocked=raycaster.intersectObject(room,true).some(h=>{
      const material=Array.isArray(h.object.material)?h.object.material[h.face.materialIndex]:h.object.material;
      // A stroke of the signature is just above the leather cover.
      return !material.transparent&&!(hit===prop&&h.distance>hit.distance-.005);
    });
    return blocked?null:hit===rung?-1:hit.point.y<1.78?-2:-3;
  }finally{raycaster.far=far;}
}

// Compile in the same colour space as the scene. Preparing against
// the default canvas would create a different program for every light.
async function prepareWalk(){
  const linear=optics.hdr?new THREE.WebGLRenderTarget(1,1,{
    type:THREE.HalfFloatType,depthTexture:new THREE.DepthTexture(1,1,THREE.UnsignedIntType)
  }):null;
  let pending;
  try{
    if(linear)renderer.setRenderTarget(linear);
    // Reed and bark materials pick their depth variant at draw time.
    // Let them choose it before Three builds the program cache keys.
    weather.exterior.traverse(node=>{
      const m=node.material;
      if(m?.isMaterial&&Object.hasOwn(m,'onBeforeRender'))
        m.onBeforeRender(renderer,scene,camera,node.geometry,node,null);
    });
    pending=Promise.all([renderer.compileAsync(scene,camera),books.near.prepare(renderer,scene,camera)]);
  }finally{
    if(linear){renderer.setRenderTarget(null);linear.dispose();}
  }
  await pending;
  // Three r180 defers link diagnostics and location lookups until the
  // first draw. Resolve them before a turn can block on the GPU queue.
  if(!renderer.getContext().isContextLost()){
    for(const program of renderer.info.programs)program.getUniforms?.();
  }
}

async function initialize(){
  try{
    const enrichmentLoad=loadJSON('./data/book-enrichment.json').catch(error=>{console.warn('Book descriptions and additional covers could not load; the original collection remains available.',error);return {};});
    const [data,locations,sections,reading,enrichment]=await Promise.all([loadJSON('./data/books.json'),loadJSON('./data/layout-v25.json'),loadJSON('./data/curation-v15.json'),loadJSON('./data/current-reads.json'),enrichmentLoad]);catalog=data.books.map(b=>({...b,title:b.id==="1153633"?"The Mind of Napoleon: A Selection from His Written and Spoken Words":b.id==="136388457"?"Prompt Engineering: Writing Effective Prompts to Unlock AI Potentials: Prompts for ChatGPT (GPT-4), DALL-E, Midjourney & Stable Diffusion":b.id==="12589218"?"The Iliad and the Odyssey":b.id==="18915319"?"A Calendar of Wisdom: Daily Thoughts to Nourish the Soul, Written and Selected from the World’s Sacred Texts":b.title,description:enrichment.descriptions?.[b.id],...(enrichment.covers?.[b.id]?.reviewStatus==='reviewed'?{cover:enrichment.covers[b.id].path}: {}),...(enrichment.normalizedCovers?.[b.id]?{cover:enrichment.normalizedCovers[b.id].path}:{})}));layout=locations.books;curation=sections;currentReads=reading;const ids=new Set(catalog.map(b=>b.id));if(ids.size!==967||layout.length!==967||new Set(layout.map(s=>s.bookId)).size!==967||layout.some(s=>!ids.has(s.bookId)))throw new Error('Catalog and shelf assignment mismatch');
    $('collection-count').textContent=`${catalog.length.toLocaleString()} books · A woodland sanctuary`;$('loading-search').hidden=false;registerAgentTools();
  }catch(error){$('load-status').textContent='The collection could not load. Please refresh to try again.';console.error(error);return;}
  try{
    const [manifest,nativeMotion,instances,release]=await Promise.all([loadJSON(ROOM_BASE+'movement-manifest.json'),loadJSON(ROOM_BASE+'native-motion-samples.json'),loadJSON(ROOM_BASE+'catalog-instance-transforms-v15.json'),loadJSON('./data/release-v20.json')]);
    if(manifest.sourceSha256!==nativeMotion.sourceSha256||manifest.sourceSha256!==instances.sourceSha256||manifest.sourceSha256!==release.roomSourceSha256||instances.books.length!==967||manifest.associatedDoorBookIds.length!==93)throw new Error('The room asset bundle is inconsistent');
    renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});sizeRenderer();
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
    const gradeLoad=renderer.extensions.has('EXT_color_buffer_float')?readGrade():null;
    scene=new THREE.Scene();scene.background=new THREE.Color(0x8e9a91);scene.fog=new THREE.FogExp2(0x8e9a91,.014);
    camera=new THREE.PerspectiveCamera(64,innerWidth/innerHeight,.022,130);scene.add(camera);
    // Clear only depth before drawing the book in hand. A nearby shelf,
    // mantel or railing must never pass between the viewer and the cover.
    bookScene=new THREE.Scene();bookCamera=new THREE.PerspectiveCamera(64,innerWidth/innerHeight,.05,6);
    lightingRig=createLighting(scene,bookScene);
    $('load-status').textContent='Laying the fire and lighting the lamps…';
    $('load-progress').value=10;
    const outdoors=createWoodland(scene,release,ROOM_BASE);
    const interior=readInterior().then(meta=>loadInterior(meta,manifest,lightingRig,p=>{$('load-progress').value=12+64*p;}));
    books=createBooks(scene,catalog,layout);
    const [inside,landscape]=await Promise.all([interior,outdoors,books.artwork.ready,gradeLoad]);
    optics=createOptics(renderer);
    room=inside;displayPieces=room.getObjectByName('Signed basketball and Michigan State helmet');weather=landscape;scene.add(room);
    $('load-status').textContent='Settling the books on their shelves…';$('load-progress').value=92;
    hearthFire=createHearthFire(scene,room,{reducedMotion:reduced});hearthFire.light.castShadow=false;
    if(optics.hdr)hearthFire.group.traverse(m=>{
      if(!m.material?.isShaderMaterial)return;
      m.material.blendDst=THREE.OneFactor;
      // Reserve alpha for motion coverage. RGB stays additive in linear light.
      m.material.blendDstAlpha=THREE.OneMinusSrcAlphaFactor;
      m.material.defines={...m.material.defines,RADIANCE:1};
    });
    crop=createVisibility(room,weather.exterior,books);
    reflectWindows=createPanes(renderer,scene,room,crop,weather,optics);
    mechanisms=createMechanisms(room,manifest,nativeMotion,reduced);
    movingBooks=attachMovingBooks(books,manifest,mechanisms);
    configureNavigation(mechanisms,weather.surfaces);syncMovingParts();
    lightButton();setHour(hour);
    await prepareWalk().catch(error=>console.warn('Using on-demand material setup.',error));
    if(renderer.getContext().isContextLost())return;
    if(window.self!==window.top&&parameters.get('compare')==='1'){
      document.body.classList.add('quiet');
      $('quiet').style.display='none';
    }
    // A local comparison can link to an exact catalog copy. A newer
    // choice made during loading always wins over the initial link.
    const openBook=selected??(linkedCopy&&catalog.some(b=>b.id===linkedCopy)?linkedCopy:null);
    linkedCopy=null;ready=true;
    if(!enterPlace(destination))enterPlace('entrance');
    // The comparison viewer can request a fixed bookcase or alternate
    // angle. These positions are for the non-interactive frame only.
    // A normal visit still opens at the selected walkable location.
    if(window.self!==window.top&&parameters.get('compare')==='1'){
      const name=parameters.get('study');
      const studies={"western-walk":[[2.73,1.59,1.927],[0.3,1.59,1.927]],"western-bay":[[2.73,6.88,1.927],[0.3,6.88,1.927]],"gallery-walk":[[2.47,1.59,4.545],[0.31,1.59,4.545]],"gallery-bay":[[2.47,6.82,4.545],[0.31,6.82,4.545]],"south-walk":[[1.165,2.388,1.392],[1.072,0.3,1.392]],"south-east":[[1.953,2.47,4.57],[1.07,0.31,4.57]],"south-west":[[4.912,2.42,4.73],[4.912,0.36,4.73]],"stack":[[3.88,3.53,1.655],[3.815,4.11,0.798]],"rail-western-bay":[[2.73,6.88,1.927],[0.3,6.88,1.927]],"rail-gallery-bay":[[2.47,6.82,4.545],[0.31,6.82,4.545]],"study":[[4.02,2.61,1.57],[1.64,4.24,1.09]],"collectibles":[[1.26,0.744,1.72],[0.175,1.092,1.64]],"knight":[[3.337,6.361,1.381],[2.64,6.973,0.743]],"alcove":[[5.887,6.733,1.472],[3.14,6.358,1.211]],"dusk-folio":[[3.953,2.693,1.513],[4.224,4.16,0.936]],"dusk-grate":[[2.38,3.006,1.34],[0.359,4.306,0.809]]};
      if(Object.hasOwn(studies,name)){
        const [[x,y,z],[u,v,w]]=studies[name];
        setLadderY(name.startsWith('rail-')?6.1:7.6);
        mechanisms.setLadderY(getLadderY());refreshMechanisms();
        camera.position.set(x,z,-y);setLook([u,w,-v]);
        camera.updateMatrixWorld();
      }
    }
    review.ready(renderer,()=>({feet:{...feet},camera:camera.position.toArray(),seated,ladderMode,ladderY:getLadderY(),dynamicResolution:optics.moving,samples:optics.count,renderScale:optics.scale,traceQuality:optics.quality,mechanisms:{...mechanisms.current}}));
    $('load-progress').value=100;$('loading').hidden=true;
    if(openBook!==null)selectBook(openBook);requestAnimationFrame(frame);
  }catch(error){console.error(error);$('loading-fire').hidden=true;$('load-status').textContent='The 3D room could not open on this device. You can still browse every book.';$('loading-search').hidden=false;$('find').style.zIndex='10';}
}
function setHour(t){
  lightingRig.setDusk(t);hearthFire.setDusk(t);weather.setDusk(t);books.setDusk(t);
}
function frame(now){
  if(!ready)return;const dt=lastTime?Math.min((now-lastTime)/1000,.104):0;lastTime=now;time+=dt;
  if(!document.hidden){
    const mechanismMoved=mechanisms.update(dt,key=>mechanismClear(key,feet));
    if(mechanismMoved)syncMovingParts();
    if(trail&&canWalk())followTrail(dt);
    if(lightingRig.dusk.value!==hour){
      const t=reduced?hour:THREE.MathUtils.damp(lightingRig.dusk.value,hour,3,dt);
      setHour(Math.abs(t-hour)<.003?hour:t);
    }
    if(dt>0)advanceWalk(now);
    crop(camera);books.updateView(camera);
    if(!reduced)weather.update(dt,time);
    hearthFire.update(time);lightingRig.pulse.value=hearthFire.flicker.value;
    updateHover(now);
    reflectWindows(camera,now,lightingRig.dusk.value,selected,getLadderY(),mechanisms.current,mechanismMoved);
    syncContext();if(now>hintUntil&&hintUntil){$('hint').textContent='';hintUntil=0;}
    optics.render(scene,camera,mechanismMoved||pieceMoved,selected,getLadderY(),lightingRig.dusk.value);pieceMoved=false;
    if(inspection){
      renderer.autoClear=false;renderer.clearDepth();renderer.render(bookScene,bookCamera);renderer.autoClear=true;
    }
    review.frame(now);
  }requestAnimationFrame(frame);
}
window.addEventListener('resize',()=>{if(!renderer||!camera)return;hoverDirty=true;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();sizeRenderer();framePiece(true);positionInspection();});
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;releaseMouse();$('loading-fire').hidden=true;$('loading').hidden=false;$('load-status').textContent='The room paused. Refresh to reopen it, or browse the books below.';$('loading-search').hidden=false;});
initialize();
canvas.addEventListener('wheel',event=>{
  if(!ready||selected!==null)return;
  event.preventDefault();
  camera.fov=THREE.MathUtils.clamp(camera.fov+event.deltaY*(event.deltaMode ? .85 : .058),detailView?19:32,detailView?90:78);
  camera.updateProjectionMatrix();hoverDirty=true;
},{passive:false});
document.addEventListener('pointerdown',e=>{
  const panel=document.querySelector('.room-actions');
  if(!panel.contains(e.target))panel.open=false;
});

const routeMenu=document.querySelector('.room-actions'),quick=$('context');
function syncContext(){
  const label=detailView?'Put back':ladderMode?'Climb down':seated?'Stand up':!trail&&feet.z<.3&&Math.hypot(feet.x-1.67,feet.y-4.275)<1.16?'Sit by fire':'';
  if(quick.textContent!==label){quick.textContent=label;quick.hidden=!label;}
}
quick.onclick=()=>{
  if(detailView)stepBack();
  else if(ladderMode)toggleLadder();
  else toggleSeat();
  canvas.focus({preventScroll:true});
};
routeMenu.addEventListener('click',event=>{
  if(event.target.closest('button')){
    routeMenu.open=false;
    if(!$('help-dialog').open)routeMenu.querySelector('summary').focus({preventScroll:true});
  }
});
routeMenu.addEventListener('toggle',()=>{
  if(routeMenu.open)routeMenu.querySelector('.explore-body').scrollTop=0;
});
