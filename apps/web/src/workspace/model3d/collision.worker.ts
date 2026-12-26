/// <reference lib="webworker" />
import { contactsAt, scanMotion, type Contacts, type Scan } from './collision';
import type { Solid } from './geometry';

type Request = { solids: Solid[] } | { seconds: number } | { duration: number };
export type Result = { seconds: number; contacts: Contacts } | { scan: Scan };
const worker = self as unknown as DedicatedWorkerGlobalScope;
let geometry: Solid[] = [];
worker.onmessage = ({ data }: MessageEvent<Request>) => {
  if ('solids' in data) geometry = data.solids;
  else if ('duration' in data) worker.postMessage({ scan: scanMotion(geometry, data.duration) });
  else worker.postMessage({ seconds: data.seconds, contacts: contactsAt(geometry, data.seconds) });
};
