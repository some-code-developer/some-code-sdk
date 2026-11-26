const typeorm = require("typeorm");

const result = { status: SUCCESS, message: "Success" };
let client;
try {
  const type = connectionParameters.type;
  if (!["sqlite", "mssql", "postgres", "mysql", "oracle"].includes(type)) throw new Error("Invalid database type");
  client = new typeorm.DataSource({
    name: "validation",
    type: type === "sqlite" ? "better-sqlite3" : type,
    host: connectionParameters.host,
    port: Number(connectionParameters.port) || undefined,
    username: connectionParameters.username,
    password: connectionParameters.password,
    database: connectionParameters.database,
    options: { instanceName: connectionParameters.instanceName, encrypt: false },
  });
  await client.initialize();
} catch (error) {
  result.status = ERROR;
  result.message = error.message;
} finally {
  try {
    if (client?.isInitialized) await client.destroy();
  } catch (error) {
    if (result.status === SUCCESS) {
      result.status = ERROR;
      result.message = error.message;
    }
  }
}
return result;
