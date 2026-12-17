export interface Config {
  port: number;
  host: string;
  krokiUrl: string;
}

/** Lê a configuração do ambiente; KROKI_URL só vem daqui, nunca da requisição. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const port = Number(env.PORT ?? 8088);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`PORT inválida: ${env.PORT}`);
  return { port, host: env.HOST ?? '127.0.0.1', krokiUrl: env.KROKI_URL ?? 'http://kroki:8000' };
}
