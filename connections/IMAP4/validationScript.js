const Imap = require("node-imap");

const result = { status: SUCCESS, message: "Success" };
let client;
try {
  if (!connectionParameters.host) throw new Error("Missing IMAP host");
  const port = Number(connectionParameters.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid IMAP port");
  client = new Imap({
    user: connectionParameters.user,
    password: connectionParameters.password,
    host: connectionParameters.host,
    port,
    tls: [true, "true", 1, "1"].includes(connectionParameters.usetls),
    autotls: "always",
    authTimeout: 5000,
    connTimeout: 10000,
  });
  await new Promise((resolve, reject) => {
    client.on("error", reject);
    client.once("end", () => reject(new Error("IMAP connection ended before authentication")));
    client.once("close", () => reject(new Error("IMAP connection closed before authentication")));
    client.once("ready", resolve);
    client.connect();
  });
} catch (error) {
  result.status = ERROR;
  result.message = error.message;
} finally {
  try {
    if (client) client.end();
  } catch (error) {
    if (result.status === SUCCESS) {
      result.status = ERROR;
      result.message = error.message;
    }
  }
}
return result;
