import './headless-canvas.mjs';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { terrainHeight } from '../src/world/terrain.ts';
import { kerbAt, kerbHeight } from '../src/world/kerbStones.ts';
const { world } = quietly(() => buildHeadlessPark()); const {physics}=world; physics.flush();
const {paths,near}=world.garden as any;import {Vector3 as V,Raycaster} from 'three';import {groundUnder} from '../src/world/building/ground.ts';const r=new Raycaster();
for(const [x,z] of [[75.9,-59.5],[-53.5,7.8],[98.1,45.4],[-70.9,-6.6],[-67.8,33.5],[-76.2,-11.5]]){
 for(let i=0;i<60;i++)near.update(new V(x,0,z));near.group.updateWorldMatrix(true,true); let best:any={d:9};for(const run of paths.runs)for(let s=0;s<run.long;s+=.05){const a=kerbAt(run,s);const d=Math.hypot(a.x+a.outX*.45-x,a.z+a.outZ*.45-z);if(d<best.d)best={d,run,s}}
 const {run,s}=best;const a=kerbAt(run,s);const w=Math.hypot(a.outX,a.outZ);
 console.log(`(${x},${z}) run ${run.long.toFixed(1)} s ${s.toFixed(1)} wide ${w.toFixed(2)} tall ${kerbHeight(run,s).toFixed(3)} feet`,[-.3,-.1,0,.1,.2,.3,.4,.5,.6].map(o=>{const [px,pz]=[a.x+a.outX/w*o,a.z+a.outZ/w*o];const g=groundUnder(physics,px,pz,terrainHeight(px,pz)+.5);const st=[...near.group.children].map((m:any)=>{r.set(new V(px,terrainHeight(px,pz)+1,pz),new V(0,-1,0));return r.intersectObject(m)[0]?.point.y??-1e9}).reduce((a:any,b:any)=>Math.max(a,b),-1e9);return `${o}:${((g-terrainHeight(px,pz))*100).toFixed(1)}/${((st-terrainHeight(px,pz))*100).toFixed(1)}`}).join(' '),'terrain',[-.3,0,.3,.6].map(o=>terrainHeight(a.x+a.outX/w*o,a.z+a.outZ/w*o).toFixed(2)).join(' '));}
process.exit(0)
