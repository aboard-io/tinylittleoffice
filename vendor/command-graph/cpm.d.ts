export type DepKind = 'FS' | 'SS' | 'FF' | 'SF';

export interface CpmTask {
  id: string;
  duration: number;
}

export interface CpmDep {
  from: string;
  to: string;
  kind?: DepKind;
  lag?: number;
}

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
