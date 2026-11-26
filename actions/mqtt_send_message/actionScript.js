const mqtt = require("mqtt");
const { randomUUID } = require("node:crypto");

actionParameters.ExecutionResult = SUCCESS;
let client;
try {
  const connection = actionParameters.connection;
  client = mqtt.connect(`${connection.protocol}${connection.host}:${connection.port}`, {
    username: connection.user,
    password: connection.password,
    clientId: `some-code-${randomUUID()}`,
    reconnectPeriod: 0,
    connectTimeout: 10000,
  });
  await new Promise((resolve, reject) => {
    client.on("error", reject);
    client.once("close", () => reject(new Error("MQTT connection closed before publication completed")));
    client.once("connect", () => {
      client.publishAsync(actionParameters.topic, actionParameters.message, { qos: 1, retain: false }).then(resolve, reject);
    });
  });
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
} finally {
  if (client) client.end(true);
}
return actionParameters.ExecutionResult;
