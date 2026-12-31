import './headless-canvas.mjs';
import fs from 'node:fs';
const S=await import('../src/world/kerbStones.ts');const T=await import('../src/world/terrain.ts');
const { buildHeadlessPark, quietly } = await import('./park-harness.mts');
const { world } = quietly(() => buildHeadlessPark());
const out:number[]=[];for(const r of (world.garden as any).paths.runs)for(let s=0;s<r.long;s+=0.03){const k=S.kerbAt(r,s);for(let o=0;o<=1.001;o+=0.125){const x=k.x+k.outX*o,z=k.z+k.outZ*o;out.push(+x.toFixed(3),+(T.terrainHeight(x,z)+0.09).toFixed(3),+z.toFixed(3))}}
fs.writeFileSync('/tmp/ml/kerbpts.json',JSON.stringify(out));console.log(out.length/3);process.exit(0);
