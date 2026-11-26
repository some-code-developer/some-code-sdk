const typeorm = require("typeorm");
actionParameters.ExecutionResult = SUCCESS;
try {
  if (typeof actionParameters.sql !== "string" || !actionParameters.sql.trim()) throw new Error("Missing SQL");
  const type = actionParameters.connection?.type;
  if (!["sqlite", "mysql", "postgres", "mssql", "oracle"].includes(type)) throw new Error("Invalid connection type");
  const dataSource = new typeorm.DataSource({
    name: "sql_check",
    type: type === "sqlite" ? "better-sqlite3" : type,
    host: actionParameters.connection.host,
    port: Number(actionParameters.connection.port) || undefined,
    username: actionParameters.connection.username,
    password: actionParameters.connection.password,
    database: actionParameters.connection.database,
    options: { instanceName: actionParameters.connection.instanceName, encrypt: false },
  });
  let rows;
  let query = actionParameters.sql;
  try {
    await dataSource.initialize();
    if ([true, "true", 1, "1"].includes(actionParameters.replaceVariables)) {
      for (const values of [workflowVariables, workflowParameters])
        for (const key of Object.keys(values).sort((a, b) => b.length - a.length)) if (key) query = query.split(key).join(String(values[key]));
    }
    rows = await dataSource.query(query);
  } finally {
    if (dataSource.isInitialized) await dataSource.destroy();
  }
  if (!Array.isArray(rows)) throw new Error("SQL must return rows");
  const row = rows[0];
  const count = row ? row[Object.keys(row)[0]] : 0;
  actionParameters.ExecutionResult = count > 0 ? SUCCESS : ERROR;
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
