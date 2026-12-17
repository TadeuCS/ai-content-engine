import { CallLog } from './calls.ts';
import { createStubServer } from './server.ts';

export function readConfig(env: Record<string, string | undefined>) {
  const port = Number(env.PORT ?? 8099);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`PORT inválida: ${env.PORT}`);
  return { host: env.HOST ?? '127.0.0.1', port, dataDir: env.DATA_DIR };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const { host, port, dataDir } = readConfig(process.env);
  const { server } = createStubServer({ calls: new CallLog({ dataDir }) });
  server.listen(port, host, () => console.log(`stubs (FAKE) ouvindo em http://${host}:${port}`));
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.close(() => process.exit(0)));
}
