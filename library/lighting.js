import * as THREE from 'three';

// The room evaluates window and lamp visibility per surface. These lights
// extend the same change of hour to the books, snow and woodland.
export function createLighting(scene,bookScene){
  const dusk={value:0},pulse={value:1};
  const sky=new THREE.HemisphereLight(0xf5f4fc,0xd6ab86,1.51);
  const sun=new THREE.DirectionalLight(0xfff4e2,1.51);
  sun.position.set(9,14,-9);
  const shade=new THREE.PointLight(0xffc28c,10,7,1.85);
  shade.position.set(3.28,3.88,-4.0);
  const inspection=new THREE.PointLight(0xffecd3,1.29,2.3,1.35);
  inspection.position.set(-.27,.55,-.27);inspection.visible=false;
  const fill=new THREE.HemisphereLight(0xfff8f1,0xffe7ce,1.92);
  const rim=new THREE.DirectionalLight(0xf7f2e8,1.68);
  rim.position.set(-4,5,5);
  bookScene.add(inspection,fill,rim);scene.add(sky,sun,shade);
  const noon=new THREE.Color(0xbdd2da),night=new THREE.Color(0x475271);
  const dim=new THREE.Color(0x869ed5),cloud=new THREE.Color(0xfff7ef);
  function setDusk(t){
    dusk.value=t;
    sun.intensity=1.49*(1-.935*t);
    sky.intensity=1.54-.98*t;
    sky.color.lerpColors(cloud,dim,t);
    shade.intensity=10+4*t;
    inspection.intensity=1.17+.15*t;fill.intensity=1.92-.22*t;
    scene.background.lerpColors(noon,night,t);scene.fog.color.copy(scene.background);
  }
  return {setDusk,inspection,dusk,pulse};
}
