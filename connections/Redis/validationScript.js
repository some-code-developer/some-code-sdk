const { createClient } = require("redis");

const result = { status: SUCCESS, message: "Success" };
let client;
try {
  const port = Number(connectionParameters.port == null || connectionParameters.port === "" ? 6379 : connectionParameters.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid Redis port");
  client = createClient({
    socket: { host: connectionParameters.host || "127.0.0.1", port, reconnectStrategy: false, connectTimeout: 5000 },
    username: connectionParameters.username || undefined,
    password: connectionParameters.password || undefined,
  });
  client.on("error", () => {});
  await client.connect();
  await client.ping();
} catch (error) {
  result.status = ERROR;
  result.message = error.message;
} finally {
  try {
    if (client?.isOpen) {
      if (result.status === SUCCESS) {
        try {
          await client.close();
        } finally {
          if (client.isOpen) client.destroy();
        }
      } else client.destroy();
    }
  } catch (error) {
    if (result.status === SUCCESS) {
      result.status = ERROR;
      result.message = error.message;
    }
  }
}
return result;
