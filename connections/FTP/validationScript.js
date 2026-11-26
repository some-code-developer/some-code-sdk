const ftp = require("basic-ftp");

const result = { status: SUCCESS, message: "Success" };
let client;
try {
  if (!connectionParameters.host) throw new Error("Missing FTP host");
  const port = Number(connectionParameters.port == null || connectionParameters.port === "" ? 21 : connectionParameters.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid FTP port");
  client = new ftp.Client(10000);
  await client.access({
    host: connectionParameters.host,
    port,
    user: connectionParameters.user,
    password: connectionParameters.password,
    secure: [true, "true", 1, "1"].includes(connectionParameters.secure),
  });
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
