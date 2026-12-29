/**
 * What the worker storing a new build tells every open page
 * (`worker/sw.ts`), and what the update gate waits by and draws
 * (`updateGateSetup.ts`): how many of the files this device did not have have
 * now arrived. Said once as it starts, and again at each file.
 */
export interface UpdateProgress {
  readonly type: 'lgp-update-progress';
  readonly arrived: number;
  readonly of: number;
}

export function isUpdateProgress(data: unknown): data is UpdateProgress {
  return typeof data === 'object' && data !== null && (data as Partial<UpdateProgress>).type === 'lgp-update-progress';
}
