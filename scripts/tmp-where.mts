import { Box3, Mesh, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
const park = quietly(() => buildHeadlessPark());
park.scene.updateMatrixWorld(true);
park.scene.traverse((o) => { if (o instanceof Mesh && /:deck|stairs in|cs-deck|cs-stairs|rail-race-station-(platform$|bridge$|flight-1)|slide-steps-(platform|treads)|boundary-stone|rail-fence|fence|wooden/.test(o.name + '|' + (o.parent?.name ?? ''))) { const b = new Box3().setFromObject(o); const c = b.getCenter(new Vector3()), s = b.getSize(new Vector3()); console.log(o.name, o.parent?.name, c.toArray().map((n) => n.toFixed(1)).join(','), 'size', s.toArray().map((n) => n.toFixed(1)).join(','), !!o.geometry.getAttribute('uv')); } });
