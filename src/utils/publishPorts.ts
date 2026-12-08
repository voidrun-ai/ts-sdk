import type { SandboxOptions } from '../types.js';

/** Ports accepted on create: ints, or the legacy `{protocol,port}` shape. */
export type PortsInput =
  | SandboxOptions['publishPorts']
  | SandboxOptions['ports'];

/**
 * Coerce any accepted create-time ports input to the wire shape
 * `publishPorts: number[]`.
 *
 * The API contract is a plain int list; the legacy object shape is accepted for
 * compatibility and its `protocol` is dropped (the gateway publishes each port
 * over both HTTP and HTTPS, so protocol was never honoured).
 */
export function normalizePublishPorts(
  input?: PortsInput,
): number[] | undefined {
  if (input === undefined || input === null) return undefined;
  if (!Array.isArray(input)) {
    throw new TypeError('publishPorts must be an array');
  }
  const out: number[] = [];
  for (const raw of input) {
    const port =
      typeof raw === 'object' && raw !== null
        ? (raw as { port?: unknown }).port
        : raw;
    const n =
      typeof port === 'number' ? port : Number.parseInt(String(port ?? ''), 10);
    if (!Number.isInteger(n)) {
      throw new TypeError(`invalid publish port: ${String(port)}`);
    }
    if (n < 1 || n > 65535) {
      throw new RangeError(`publish port out of range 1-65535: ${n}`);
    }
    if (!out.includes(n)) out.push(n);
  }
  return out;
}
