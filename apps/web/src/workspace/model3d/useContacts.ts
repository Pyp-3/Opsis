import { useEffect, useRef, useState } from 'react';
import type { Result } from './collision.worker';
import type { Contacts, Scan } from './collision';
import type { Solid } from './geometry';

// One immutable geometry snapshot per worker. Keep only the newest requested
// pose while busy, and never present a result from an older pose or assembly.
export function useContacts(solids: Solid[], seconds: number, enabled: boolean) {
  const [frame, setFrame] = useState<{ solids: Solid[]; seconds: number; contacts: Contacts }>();
  const [scan, setScan] = useState<{ solids: Solid[]; result?: Scan }>();
  const [failure, fail] = useState<Solid[]>();
  const controller = useRef<{
    pose: (time: number) => void;
    scan: (duration: number) => void;
  } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let worker: Worker;
    try {
      worker = new Worker(new URL('./collision.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      queueMicrotask(() => fail(solids));
      return;
    }
    let busy = false,
      latest: number;
    function pose(time: number) {
      latest = time;
      if (busy) return;
      busy = true;
      worker.postMessage({ seconds: time });
    }
    worker.onmessage = ({ data }: MessageEvent<Result>) => {
      fail(undefined);
      if ('scan' in data) setScan({ solids, result: data.scan });
      else {
        busy = false;
        if (latest === data.seconds) setFrame({ solids, ...data });
        else pose(latest);
      }
    };
    worker.onerror = () => fail(solids);
    worker.postMessage({ solids });
    controller.current = {
      pose,
      scan: (duration) => {
        setScan({ solids });
        worker.postMessage({ duration });
      },
    };
    return () => {
      controller.current = null;
      worker.terminate();
      setScan((current) => (current?.result ? current : undefined));
    };
  }, [enabled, solids]);
  useEffect(() => controller.current?.pose(seconds), [solids, seconds, enabled]);

  return {
    contacts:
      enabled && frame?.solids === solids && frame.seconds === seconds ? frame.contacts : undefined,
    failed: failure === solids,
    scan: scan?.solids === solids ? scan.result : undefined,
    scanning: scan?.solids === solids && !scan.result,
    start: (duration: number) => controller.current?.scan(duration),
  };
}
