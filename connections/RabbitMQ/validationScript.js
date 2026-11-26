const amqp = require("amqp");

const result = { status: SUCCESS, message: "Success" };
let client;
try {
  if (!connectionParameters.host) throw new Error("Missing RabbitMQ host");
  const port = Number(connectionParameters.port == null || connectionParameters.port === "" ? 5672 : connectionParameters.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid RabbitMQ port");
  client = amqp.createConnection(
    {
      host: connectionParameters.host,
      port,
      login: connectionParameters.user,
      password: connectionParameters.password,
      vhost: connectionParameters.vhost || "/",
      connectionTimeout: 10000,
      ssl: {
        enabled: [true, "true", 1, "1"].includes(connectionParameters.enableSSL),
        keyFile: connectionParameters.keyFile,
        certFile: connectionParameters.certFile,
        caFile: connectionParameters.caFile,
        rejectUnauthorized: true,
      },
    },
    { reconnect: false },
  );
  await new Promise((resolve, reject) => {
    client.on("error", reject);
    client.once("close", () => reject(new Error("RabbitMQ connection closed before authentication")));
    client.once("end", () => reject(new Error("RabbitMQ connection ended before authentication")));
    client.once("ready", resolve);
  });
} catch (error) {
  result.status = ERROR;
  result.message = error.message;
} finally {
  try {
    if (client?.socket && result.status === ERROR) client.socket.destroy();
    else if (client) client.disconnect();
  } catch (error) {
    if (result.status === SUCCESS) {
      result.status = ERROR;
      result.message = error.message;
    }
  }
}
return result;
