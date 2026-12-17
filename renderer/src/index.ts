import { loadConfig } from './config.ts';
import { createServer } from './server.ts';

const { port, host, krokiUrl } = loadConfig(process.env);
createServer({ krokiUrl }).listen(port, host, () => {
  console.log(`renderer ouvindo em ${host}:${port} (kroki: ${krokiUrl})`);
});
