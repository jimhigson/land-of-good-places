import { proveScatterDecoupled } from './scatterDecoupling.ts';

// Seed 15, plus the control that the digest can tell two parks apart — see
// `scatterDecoupling.ts` for why this seed and not seed 12, which it replaced.
await proveScatterDecoupled({ label: 'seed 15', env: { LGP_SEED: '15' } }, { control: true });
