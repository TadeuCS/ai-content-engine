import type { AddressInfo } from 'node:net';
import { createStubServer } from '../src/server.ts';

export async function startServer(options: Parameters<typeof createStubServer>[0] = {}) {
  const stub = createStubServer(options);
  await new Promise<void>((resolve) => stub.server.listen(0, '127.0.0.1', resolve));
  const { port } = stub.server.address() as AddressInfo;
  return {
    stub,
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => stub.server.close(() => resolve())),
  };
}

export const jsonHeaders = { 'content-type': 'application/json' };
