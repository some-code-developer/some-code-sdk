const { Kafka, logLevel } = require("kafkajs");

const result = { status: SUCCESS, message: "Success" };
let client;
try {
  if (!connectionParameters.host) throw new Error("Missing Kafka host");
  const port = Number(connectionParameters.port == null || connectionParameters.port === "" ? 9092 : connectionParameters.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid Kafka port");
  const kafka = new Kafka({
    clientId: "some-code-validation",
    brokers: [`${connectionParameters.host}:${port}`],
    connectionTimeout: 5000,
    requestTimeout: 10000,
    retry: { retries: 0 },
    logLevel: logLevel.NOTHING,
  });
  client = kafka.admin();
  await client.connect();
} catch (error) {
  result.status = ERROR;
  result.message = error.message;
} finally {
  try {
    if (client) await client.disconnect();
  } catch (error) {
    if (result.status === SUCCESS) {
      result.status = ERROR;
      result.message = error.message;
    }
  }
}
return result;
