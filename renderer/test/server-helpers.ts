import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createServer, type ServerOptions } from '../src/server.ts';

export const KROKI_SVG = '<svg xmlns="http://www.w3.org/2000/svg"><g/></svg>';

export type FakeFetch = typeof fetch;

export async function startServer(options: ServerOptions): Promise<{ url: string; close: () => Promise<void> }> {
  const server: Server = createServer(options);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
