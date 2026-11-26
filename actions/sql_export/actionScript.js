const typeorm = require("typeorm");
const fs = require("node:fs");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { cleanPath } = require("./utils");

actionParameters.ExecutionResult = SUCCESS;

function isChecked(value) {
  return value === true || value === "true" || value === 1 || value === "1";
}

function delimitedValue(value, delimiter) {
  if (value == null) return "";
  const text =
    Object.prototype.toString.call(value) === "[object Date]"
      ? value.toISOString()
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);
  return text.includes(delimiter) || /["\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

async function fileStats(file) {
  try {
    return await fs.promises.stat(file);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

async function exportRows(data, file, format, append, delimiter) {
  const stats = append ? await fileStats(file) : null;
  if (format === "json") {
    let previous = [];
    if (stats?.size) {
      const contents = await fs.promises.readFile(file, "utf8");
      if (contents.trim()) previous = JSON.parse(contents);
      if (!Array.isArray(previous)) throw new Error("Existing JSON export must contain an array");
    }
    await fs.promises.writeFile(file, JSON.stringify([...previous, ...data], null, 4), "utf8");
    return;
  }

  const columns = data.length ? Object.keys(data[0]) : [];
  const createHeader = !append || !stats?.size;
  let prefix = "";
  if (stats?.size && data.length) {
    const handle = await fs.promises.open(file, "r");
    try {
      const { buffer } = await handle.read({ length: 1, position: stats.size - 1 });
      if (buffer[0] !== 10 && buffer[0] !== 13) prefix = "\n";
    } finally {
      await handle.close();
    }
  }
  function* lines() {
    if (prefix) yield prefix;
    if (createHeader && columns.length) yield columns.map((column) => delimitedValue(column, delimiter)).join(delimiter) + "\n";
    for (const row of data) yield columns.map((column) => delimitedValue(row[column], delimiter)).join(delimiter) + "\n";
  }
  await pipeline(Readable.from(lines()), fs.createWriteStream(file, { flags: append ? "a" : "w" }));
}

try {
  if (typeof actionParameters.sql !== "string" || !actionParameters.sql.trim()) throw new Error("Missing SQL");
  if (typeof actionParameters.file !== "string" || !actionParameters.file.trim()) throw new Error("Missing file");
  const type = actionParameters.connection?.type;
  if (!["sqlite", "mysql", "postgres", "mssql", "oracle"].includes(type)) throw new Error("Invalid connection type");
  const format = actionParameters.format ?? "json";
  if (!["json", "delimited"].includes(format)) throw new Error("Invalid export format");
  const delimiter = actionParameters.delimiter ?? ",";
  if (format === "delimited" && (typeof delimiter !== "string" || !delimiter.length || /["\r\n]/.test(delimiter)))
    throw new Error("Invalid delimiter");
  const file = cleanPath(actionParameters.file);
  const connection = {
    name: "sql_export",
    type: type === "sqlite" ? "better-sqlite3" : type,
    host: actionParameters.connection.host,
    port: Number(actionParameters.connection.port) || undefined,
    username: actionParameters.connection.username,
    password: actionParameters.connection.password,
    database: actionParameters.connection.database,
    options: { instanceName: actionParameters.connection.instanceName, encrypt: false },
  };
  const dataSource = new typeorm.DataSource(connection);
  let data;
  try {
    await dataSource.initialize();
    let query = actionParameters.sql;
    if (isChecked(actionParameters.replaceVariables)) {
      for (const values of [workflowVariables, workflowParameters])
        for (const key of Object.keys(values).sort((left, right) => right.length - left.length))
          if (key) query = query.split(key).join(String(values[key]));
    }
    data = await dataSource.query(query);
    if (!Array.isArray(data)) throw new Error("SQL export requires a query that returns rows");
  } finally {
    if (dataSource.isInitialized) await dataSource.destroy();
  }
  await exportRows(data, file, format, isChecked(actionParameters.append), delimiter);
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}

return actionParameters.ExecutionResult;
