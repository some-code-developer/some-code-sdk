const mqtt = require("mqtt");
const { randomUUID } = require("node:crypto");

const result = { status: SUCCESS, message: "Success" };
let client;
try {
  if (!connectionParameters.host) throw new Error("Missing MQTT host");
  if (!["mqtt://", "mqtts://", "tcp://", "tls://", "ws://", "wss://"].includes(connectionParameters.protocol))
    throw new Error("Invalid MQTT protocol");
  const port = Number(connectionParameters.port == null || connectionParameters.port === "" ? 1883 : connectionParameters.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid MQTT port");
  client = mqtt.connect(`${connectionParameters.protocol}${connectionParameters.host}:${port}`, {
    username: connectionParameters.user,
    password: connectionParameters.password,
    clientId: `some-code-validation-${randomUUID()}`,
    reconnectPeriod: 0,
    connectTimeout: 5000,
  });
  await new Promise((resolve, reject) => {
    client.on("error", reject);
    client.once("close", () => reject(new Error("MQTT connection closed before authentication")));
    client.once("connect", resolve);
  });
} catch (error) {
  result.status = ERROR;
  result.message = error.message;
} finally {
  try {
    if (client) await client.endAsync(true);
  } catch (error) {
    if (result.status === SUCCESS) {
      result.status = ERROR;
      result.message = error.message;
    }
  }
}
return result;
