const amqp = require("amqp");
const process = require("node:process");

actionParameters.ExecutionResult = SUCCESS;
let client;
try {
  const connection = actionParameters.connection;
  client = amqp.createConnection(
    {
      host: connection.host,
      port: Number(connection.port),
      login: connection.user,
      password: connection.password,
      authMechanism: "AMQPLAIN",
      vhost: connection.vhost,
      ssl: {
        enabled: [true, "true", 1, "1"].includes(connection.sslEnabled),
        keyFile: connection.keyFile,
        certFile: connection.certFile,
        caFile: connection.caFile,
        rejectUnauthorized: true,
      },
      clientProperties: { applicationName: "Some Code RabbitMQ Action", platform: process.version },
    },
    { reconnect: false },
  );
  await new Promise((resolve, reject) => {
    client.on("error", reject);
    client.once("end", () => reject(new Error("RabbitMQ connection ended before publication was confirmed")));
    client.once("close", () => reject(new Error("RabbitMQ connection closed before publication was confirmed")));
    client.once("ready", () => {
      try {
        const exchange = client.exchange("", { confirm: true });
        exchange.on("error", reject);
        exchange.once("open", () => {
          try {
            exchange.publish(actionParameters.routingKey, actionParameters.message, {}, (failed, error) => {
              if (failed) reject(error instanceof Error ? error : new Error("RabbitMQ publication was rejected"));
              else resolve();
            });
          } catch (error) {
            reject(error);
          }
        });
      } catch (error) {
        reject(error);
      }
    });
  });
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
} finally {
  if (client) client.disconnect();
}
return actionParameters.ExecutionResult;
