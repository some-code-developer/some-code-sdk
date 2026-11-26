const { createClient } = require("redis");

actionParameters.ExecutionResult = SUCCESS;
let client;
try {
  const connection = actionParameters.connection;
  client = createClient({
    socket: { host: connection.host, port: Number(connection.port) || 6379, reconnectStrategy: false },
    username: connection.username || undefined,
    password: connection.password || undefined,
  });
  client.on("error", (error) => logger.error(error.message));
  await client.connect();
  actionParameters.value = await client.get(actionParameters.key);
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
} finally {
  if (client?.isOpen) client.destroy();
}
return actionParameters.ExecutionResult;
