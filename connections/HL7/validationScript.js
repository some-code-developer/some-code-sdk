const net = require("node:net");

const result = { status: SUCCESS, message: "Success" };
let client;
try {
  const port = Number(connectionParameters.port == null || connectionParameters.port === "" ? 7777 : connectionParameters.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid HL7 port");
  client = net.createServer();
  await new Promise((resolve, reject) => {
    client.on("error", reject);
    client.once("listening", resolve);
    client.listen({ port, host: "0.0.0.0", exclusive: true });
  });
  result.message = "HL7 listener port is available";
} catch (error) {
  result.status = ERROR;
  result.message = error.message;
} finally {
  try {
    if (client?.listening) await new Promise((resolve, reject) => client.close((error) => (error ? reject(error) : resolve())));
  } catch (error) {
    if (result.status === SUCCESS) {
      result.status = ERROR;
      result.message = error.message;
    }
  }
}
return result;
