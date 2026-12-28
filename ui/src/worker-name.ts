// What the page tells its Worker as it makes it, in the Worker's name: the one thing a Worker can read at once.

export interface WorkerSetup {
  /** The page times (?slidetiming). */
  timing: boolean;
  /** The saves' database (hub-profile.ts savesDatabase): the Worker cannot see whose game this is. */
  saves: string | null;
}

export const workerName = (setup: WorkerSetup): string => JSON.stringify(setup);

export const readWorkerName = (name: string): WorkerSetup => JSON.parse(name) as WorkerSetup;
