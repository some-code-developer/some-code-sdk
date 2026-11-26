const typeorm = require("typeorm");
const { getTablesSql } = require("./utils");

actionParameters.ExecutionResult = SUCCESS;
actionParameters.tables = [];

try {
  const type = actionParameters.connection?.type;
  const query = getTablesSql(type);
  if (!query) throw new Error(`Unsupported database type: ${type}`);
  const connection = {
    name: "sql_tables",
    type: type === "sqlite" ? "better-sqlite3" : type,
    host: actionParameters.connection.host,
    port: Number(actionParameters.connection.port) || undefined,
    username: actionParameters.connection.username,
    password: actionParameters.connection.password,
    database: actionParameters.connection.database,
    options: {
      instanceName: actionParameters.connection.instanceName,
      encrypt: false,
    },
  };
  const dataSource = new typeorm.DataSource(connection);
  try {
    await dataSource.initialize();
    const rows = await dataSource.query(query);
    actionParameters.tables = rows.map((row) => row.table_name);
  } finally {
    if (dataSource.isInitialized) await dataSource.destroy();
  }
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}

return actionParameters.ExecutionResult;
