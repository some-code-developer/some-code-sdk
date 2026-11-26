const nodemailer = require("nodemailer");

const result = { status: SUCCESS, message: "Success" };
let client;
try {
  if (!connectionParameters.host) throw new Error("Missing SMTP host");
  const port = Number(connectionParameters.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid SMTP port");
  client = nodemailer.createTransport({
    host: connectionParameters.host,
    port,
    secure: [true, "true", 1, "1"].includes(connectionParameters.usetls),
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000,
    auth: { user: connectionParameters.user, pass: connectionParameters.password },
  });
  await client.verify();
} catch (error) {
  result.status = ERROR;
  result.message = error.message;
} finally {
  try {
    if (client) client.close();
  } catch (error) {
    if (result.status === SUCCESS) {
      result.status = ERROR;
      result.message = error.message;
    }
  }
}
return result;
