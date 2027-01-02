/** How two tasks are tied: finish to start, start to start, finish to finish, start to finish. */
export type DepKind = 'FS' | 'SS' | 'FF' | 'SF';

/** A task and how long it takes. */
export interface CpmTask {
  id: string;
  duration: number;
}

/** One task waits for another, by `kind`, with `lag` between them. */
export interface CpmDep {
  from: string;
  to: string;
  kind?: DepKind;
  lag?: number;
}

/** A task with its earliest and latest times. */
export interface ScheduledTask {
  id: string;
  duration: number;
  es: number;
  ef: number;
  ls: number;
  lf: number;
  totalFloat: number;
  freeFloat: number;
  critical: boolean;
}

/** The schedule, or why there is none. */
export type CpmResult =
  | {
      ok: true;
      duration: number;
      tasks: Record<string, ScheduledTask>;
      order: string[];
      criticalPath: string[];
    }
  | {
      ok: false;
      cycle: string[];
      error: string;
    };

export function schedule(
  tasks: readonly CpmTask[],
  deps?: readonly CpmDep[],
  opts?: { epsilon?: number },
): CpmResult;
