const typeorm = require("typeorm");
const sql = require("mssql");
const pg = require("pg");
const { from } = require("pg-copy-streams");
const fs = require("node:fs");
const crypto = require("node:crypto");
const readline = require("node:readline");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const dayjs = require("dayjs");
const customParseFormat = require("dayjs/plugin/customParseFormat");
const { cleanPath, secondsToHMS, getFieldsSql, getSplitStringFunction } = require("./utils");
dayjs.extend(customParseFormat);
const DATE_FORMAT = "YYYY-MM-DD HH:mm:ss.SSS";

actionParameters.ExecutionResult = SUCCESS;
actionParameters.recordsImported = 0;
const startDate = new Date();
let sourceFile;
let sourceMapping;
let splitFunction;
let linesToSkip;
let maxLinesToRead;
let linesRead = 0;

function getTableColumns(fields) {
  const columns = fields
    .map((field, index) => {
      const mapping = sourceMapping.mapping[index] || {};
      const mappingType = String(mapping.mappingType ?? "0");
      if (!["0", "1", "2", "3", "4"].includes(mappingType)) throw new Error(`Invalid mapping for ${field.field}`);
      const column = { ...field, ...mapping, mappingType };
      if (mappingType === "1") {
        column.sourceFieldId = sourceMapping.fieldNames.indexOf(mapping.fieldName);
        if (column.sourceFieldId < 0) throw new Error(`Source field is missing: ${mapping.fieldName}`);
      }
      return column;
    })
    .filter((column) => column.mappingType !== "0");
  if (!columns.length) throw new Error("No mapped target fields");
  return columns;
}

function mapRow(columns, data) {
  return columns.map((column) => {
    let value;
    if (column.mappingType === "1") {
      if (column.sourceFieldId >= data.length) throw new Error(`Source field ${column.fieldName} is missing at line ${linesRead}`);
      value = data[column.sourceFieldId];
    } else if (column.mappingType === "2") {
      value = Object.prototype.hasOwnProperty.call(workflowVariables, column.variable)
        ? workflowVariables[column.variable]
        : workflowParameters[column.variable];
    } else if (column.mappingType === "3") value = linesRead;
    else if (column.mappingType === "4") value = crypto.randomUUID();
    if (value === undefined) value = null;
    if (column.dateFormat && value != null && value !== "") {
      const date = dayjs(value, column.dateFormat, true);
      if (!date.isValid()) throw new Error(`Invalid date for ${column.field} at line ${linesRead}`);
      value = date.format(DATE_FORMAT);
    }
    return value;
  });
}

async function* readRows(columns) {
  const input = fs.createReadStream(sourceFile);
  const reader = readline.createInterface({ input, crlfDelay: Infinity });
  let record = "";
  let inQuote = false;
  let continued = false;
  let rowsRead = 0;
  try {
    for await (const line of reader) {
      linesRead++;
      if (linesRead <= linesToSkip) continue;
      record += (continued ? "\n" : "") + line;
      if (actionParameters.sourceFormat === "Delimited" && actionParameters.sourceQuote) {
        for (let index = 0; index < line.length; index++) {
          if (line[index] !== actionParameters.sourceQuote) continue;
          if (inQuote && line[index + 1] === actionParameters.sourceQuote) index++;
          else inQuote = !inQuote;
        }
      }
      if (inQuote) {
        continued = true;
        continue;
      }
      const values = mapRow(columns, splitFunction(record));
      record = "";
      continued = false;
      yield values;
      rowsRead++;
      if (maxLinesToRead && rowsRead >= maxLinesToRead) break;
    }
    if (inQuote) throw new Error(`Unterminated quoted field at line ${linesRead}`);
  } finally {
    reader.close();
    input.destroy();
  }
}

function quoteIdentifier(name, type) {
  const value = String(name);
  if (type === "mysql") return "`" + value.replace(/`/g, "``") + "`";
  return '"' + value.replace(/"/g, '""') + '"';
}

function quoteTable(type) {
  return actionParameters.targetTable
    .split(".")
    .map((part) => {
      // Table selectors may already quote each component.
      if ((part.startsWith('"') && part.endsWith('"')) || (part.startsWith("`") && part.endsWith("`")))
        part = part.slice(1, -1).replace(/""/g, '"').replace(/``/g, "`");
      if (!part) throw new Error("Invalid target table");
      return quoteIdentifier(part, type);
    })
    .join(".");
}

function fieldsSql(type) {
  // The metadata helper embeds the selected table in a SQL string literal.
  const query = getFieldsSql(type, actionParameters.targetTable.replace(/'/g, "''"));
  if (!query) throw new Error(`Unsupported database type: ${type}`);
  return query;
}

function csvValue(value) {
  if (value == null) return "";
  // Quoting even empty strings distinguishes them from PostgreSQL CSV NULLs.
  return '"' + String(value).replace(/"/g, '""') + '"';
}

async function importPostgres() {
  const connection = actionParameters.targetConnection;
  const pool = new pg.Pool({
    host: connection.host,
    port: Number(connection.port) || undefined,
    user: connection.username,
    password: connection.password,
    database: connection.database,
  });
  let client;
  try {
    client = await pool.connect();
    const fields = await client.query(fieldsSql("postgres"));
    const columns = getTableColumns(fields.rows);
    const names = columns.map((column) => quoteIdentifier(column.field, "postgres")).join(",");
    const copy = client.query(from(`COPY ${quoteTable("postgres")} (${names}) FROM STDIN WITH (FORMAT csv, DELIMITER E'\\t')`));
    let submitted = 0;
    async function* csvRows() {
      for await (const values of readRows(columns)) {
        yield values.map(csvValue).join("\t") + "\n";
        submitted++;
      }
    }
    // pipeline handles backpressure, stream errors, and COPY cancellation.
    await pipeline(Readable.from(csvRows()), copy);
    actionParameters.recordsImported = submitted;
  } finally {
    try {
      if (client) client.release();
    } finally {
      await pool.end();
    }
  }
}

async function importTypeORM() {
  const connection = actionParameters.targetConnection;
  const dataSource = new typeorm.DataSource({
    name: "sql_import",
    type: connection.type === "sqlite" ? "better-sqlite3" : connection.type,
    host: connection.host,
    port: Number(connection.port) || undefined,
    username: connection.username,
    password: connection.password,
    database: connection.database,
  });
  try {
    await dataSource.initialize();
    const fields = await dataSource.query(fieldsSql(connection.type));
    const columns = getTableColumns(fields);
    const names = columns.map((column) => quoteIdentifier(column.field, connection.type));
    const placeholders = columns.map((column, index) => (connection.type === "oracle" ? `:${index + 1}` : "?"));
    const insert = `INSERT INTO ${quoteTable(connection.type)} (${names.join(",")}) VALUES (${placeholders.join(",")})`;
    for await (const values of readRows(columns)) {
      const parameters = connection.type === "sqlite" ? values.map((value) => (typeof value === "boolean" ? Number(value) : value)) : values;
      await dataSource.query(insert, parameters);
      actionParameters.recordsImported++;
    }
  } finally {
    if (dataSource.isInitialized) await dataSource.destroy();
  }
}

function getSqlType(column) {
  const type = String(column.data_type).toUpperCase();
  const types = {
    INT: sql.Int,
    BIGINT: sql.BigInt,
    SMALLINT: sql.SmallInt,
    TINYINT: sql.TinyInt,
    BIT: sql.Bit,
    FLOAT: sql.Float,
    REAL: sql.Real,
    MONEY: sql.Money,
    SMALLMONEY: sql.SmallMoney,
    DATE: sql.Date,
    DATETIME: sql.DateTime,
    SMALLDATETIME: sql.SmallDateTime,
    UNIQUEIDENTIFIER: sql.UniqueIdentifier,
    XML: sql.Xml,
    TEXT: sql.Text,
    NTEXT: sql.NText,
    IMAGE: sql.Image,
  };
  const lengthTypes = {
    VARCHAR: sql.VarChar,
    NVARCHAR: sql.NVarChar,
    CHAR: sql.Char,
    NCHAR: sql.NChar,
    BINARY: sql.Binary,
    VARBINARY: sql.VarBinary,
  };
  if (lengthTypes[type]) return lengthTypes[type](Number(column.field_length) > 0 ? Number(column.field_length) : sql.MAX);
  if (["DECIMAL", "NUMERIC"].includes(type)) return sql.Decimal(Number(column.field_length) || 18, Number(column.field_scale) || 0);
  const timeTypes = { TIME: sql.Time, DATETIME2: sql.DateTime2, DATETIMEOFFSET: sql.DateTimeOffset };
  if (timeTypes[type]) return timeTypes[type](Number(column.field_scale ?? column.field_length ?? 7));
  if (!types[type]) throw new Error(`Unsupported SQL Server data type: ${type}`);
  return types[type];
}

function sqlServerValue(value, column) {
  if (value == null) return null;
  const type = String(column.data_type).toUpperCase();
  if (type === "BIT") {
    if ([true, 1, "1", "true"].includes(value)) return true;
    if ([false, 0, "0", "false"].includes(value)) return false;
    throw new Error(`Invalid bit value for ${column.field} at line ${linesRead}`);
  }
  if (["INT", "SMALLINT", "TINYINT", "FLOAT", "REAL", "MONEY", "SMALLMONEY", "DECIMAL", "NUMERIC"].includes(type)) {
    const number = Number(value);
    if (String(value).trim() === "" || !Number.isFinite(number)) throw new Error(`Invalid number for ${column.field} at line ${linesRead}`);
    if (["INT", "SMALLINT", "TINYINT"].includes(type) && !Number.isInteger(number))
      throw new Error(`Invalid integer for ${column.field} at line ${linesRead}`);
    const significant = String(value)
      .replace(/^[+-]/, "")
      .split(/[eE]/)[0]
      .replace(".", "")
      .replace(/^0+|0+$/g, "").length;
    if (
      ["DECIMAL", "NUMERIC", "MONEY", "SMALLMONEY"].includes(type) &&
      (significant > 15 || (Number.isInteger(number) && !Number.isSafeInteger(number)))
    )
      throw new Error(`Numeric precision exceeds the supported exact import range for ${column.field} at line ${linesRead}`);
    if (["DECIMAL", "NUMERIC", "MONEY", "SMALLMONEY"].includes(type)) {
      const parts = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(String(value).trim());
      if (!parts || !(parts[2] || parts[3])) throw new Error(`Invalid decimal for ${column.field} at line ${linesRead}`);
      const scale = ["MONEY", "SMALLMONEY"].includes(type) ? 4 : Number(column.field_scale) || 0;
      const shift = scale + Number(parts[4] || 0) - (parts[3] || "").length;
      if (Math.abs(shift) > 1000) throw new Error(`Unsupported decimal exponent for ${column.field}`);
      const magnitude = BigInt(parts[2] + (parts[3] || "") || "0");
      const factor = 10n ** BigInt(Math.abs(shift));
      const exact = shift >= 0 ? magnitude * factor : (magnitude + factor / 2n) / factor;
      const scaled = Math.abs(number * 10 ** scale);
      const encoded = ["MONEY", "SMALLMONEY"].includes(type) ? Math.trunc(scaled) : Math.round(scaled);
      if (!Number.isSafeInteger(encoded) || BigInt(encoded) !== exact)
        throw new Error(`Numeric precision would be lost for ${column.field} at line ${linesRead}`);
    }
    return number;
  }
  if (type === "BIGINT") {
    if (!/^[+-]?\d+$/.test(String(value))) throw new Error(`Invalid integer for ${column.field} at line ${linesRead}`);
    return BigInt(value);
  }
  if (["DATE", "DATETIME", "SMALLDATETIME", "DATETIME2", "DATETIMEOFFSET", "TIME"].includes(type)) {
    const date = new Date(type === "TIME" && typeof value === "string" ? `1970-01-01T${value}` : value);
    if (!Number.isFinite(date.getTime())) throw new Error(`Invalid date for ${column.field} at line ${linesRead}`);
    return date;
  }
  return value;
}

async function importSQLServer() {
  const connection = actionParameters.targetConnection;
  const pool = new sql.ConnectionPool({
    user: connection.username,
    password: connection.password,
    server: connection.host,
    database: connection.database,
    port: Number(connection.port) || undefined,
    options: { encrypt: false, ...(connection.instanceName ? { instanceName: connection.instanceName } : {}) },
    pool: { max: 1, min: 0 },
  });
  try {
    await pool.connect();
    const request = pool.request();
    const fields = await request.query(fieldsSql("mssql"));
    const columns = getTableColumns(fields.recordset);
    const table = new sql.Table(actionParameters.targetTable);
    for (const column of columns) table.columns.add(column.field, getSqlType(column), { nullable: column.not_null !== "Yes" });
    async function flush() {
      const count = table.rows.length;
      await request.bulk(table);
      actionParameters.recordsImported += count;
      table.rows.length = 0;
    }
    for await (const values of readRows(columns)) {
      table.rows.add(...values.map((value, index) => sqlServerValue(value, columns[index])));
      if (table.rows.length >= 10000) await flush();
    }
    if (table.rows.length) await flush();
  } finally {
    await pool.close();
  }
}

try {
  if (!actionParameters.mapping) throw new Error("Missing Mapping");
  sourceMapping = typeof actionParameters.mapping === "string" ? JSON.parse(actionParameters.mapping) : actionParameters.mapping;
  if (!sourceMapping || !Array.isArray(sourceMapping.mapping) || !Array.isArray(sourceMapping.fieldNames)) throw new Error("Invalid Mapping");
  if (!["Delimited", "Fixed"].includes(actionParameters.sourceFormat)) throw new Error("Invalid source file format");
  if (actionParameters.sourceFormat === "Delimited") {
    if (typeof actionParameters.sourceDelimiter !== "string" || actionParameters.sourceDelimiter.length !== 1)
      throw new Error("Delimiter must be one character");
    if (actionParameters.sourceQuote && (typeof actionParameters.sourceQuote !== "string" || actionParameters.sourceQuote.length !== 1))
      throw new Error("Quote must be one character");
  } else if (
    !Array.isArray(sourceMapping.fieldWidths) ||
    !sourceMapping.fieldWidths.length ||
    sourceMapping.fieldWidths.some((width) => !Number.isSafeInteger(Number(width)) || Number(width) < 1)
  )
    throw new Error("Invalid fixed field widths");
  linesToSkip = Number(actionParameters.linesToSkip ?? 0);
  maxLinesToRead = Number(actionParameters.maxLinesToRead ?? 0);
  if (![linesToSkip, maxLinesToRead].every((value) => Number.isSafeInteger(value) && value >= 0))
    throw new Error("Line limits must be non-negative integers");
  if (!["sqlite", "mysql", "postgres", "mssql", "oracle"].includes(actionParameters.targetConnection?.type))
    throw new Error("Invalid target connection type");
  if (typeof actionParameters.targetTable !== "string" || !actionParameters.targetTable.trim()) throw new Error("Missing target table");
  sourceFile = cleanPath(actionParameters.sourceFile);
  if (!fs.statSync(sourceFile).isFile()) throw new Error("Source must be a file");
  splitFunction = getSplitStringFunction(
    actionParameters.sourceFormat === "Delimited",
    actionParameters.sourceDelimiter,
    actionParameters.sourceQuote,
    sourceMapping.fieldWidths?.map(Number),
  );
  if (actionParameters.targetConnection.type === "postgres") await importPostgres();
  else if (actionParameters.targetConnection.type === "mssql") await importSQLServer();
  else await importTypeORM();
  logger.debug(`Import completed: ${actionParameters.recordsImported} records in ${secondsToHMS((Date.now() - startDate.getTime()) / 1000)}`);
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
