import { buildApp } from "./app.js";
import { env } from "./config/env.js";

async function main() {
  const app = await buildApp();

  // Tratamento de encerramento gracioso (Graceful Shutdown)
  const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];
  for (const signal of signals) {
    process.on(signal, async () => {
      app.log.info(`Recebido sinal ${signal}. Encerrando servidor graciosamente...`);
      try {
        await app.close();
        process.exit(0);
      } catch (err) {
        app.log.error({ err }, "Erro durante encerramento do servidor");
        process.exit(1);
      }
    });
  }

  try {
    const address = await app.listen({ port: env.PORT, host: env.HOST });
    app.log.info(`VIAGEM SEGURA API executando em: ${address}`);
  } catch (error) {
    app.log.fatal({ error }, "Falha crítica ao iniciar o servidor Fastify");
    process.exit(1);
  }
}

main();
