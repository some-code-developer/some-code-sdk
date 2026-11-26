const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { Readable, Writable } = require("node:stream");
const Database = require("better-sqlite3");
const actualSql = require("mssql");
const utils = require("../../utils/utils");
const source = fs.readFileSync(path.resolve(__dirname, "../../actions/sql_import/actionScript.js"), "utf8");
const properties = require("../../actions/sql_import/properties.json");
let directory;

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "sql-import-"));
});
afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

const singleMapping = { fieldNames: ["name"], mapping: [{ mappingType: "1", fieldName: "name" }] };

async function execute(overrides = {}, options = {}) {
  const file = path.join(directory, "source.csv");
  fs.writeFileSync(file, options.content ?? "first\nsecond\n");
  const parameters = {
    sourceFile: file,
    sourceFormat: "Delimited",
    sourceDelimiter: ",",
    sourceQuote: '"',
    linesToSkip: 0,
    maxLinesToRead: 0,
    targetTable: "target",
    targetConnection: { type: "mysql" },
    mapping: singleMapping,
    ...overrides,
  };
  const captured = { rows: [], copy: [], fields: options.fields || [{ field: "name", data_type: "NVARCHAR", field_length: 500 }] };
  const dataSource = {
    isInitialized: false,
    initialize: jest.fn(async () => {
      if (options.connectError) throw new Error("Connect failed");
      dataSource.isInitialized = true;
    }),
    query: jest.fn(async (query, values) => {
      if (!values) {
        if (options.schemaError) throw new Error("Schema failed");
        return captured.fields;
      }
      if (options.insertError) throw new Error("Insert failed");
      captured.insert = query;
      captured.rows.push([...values]);
    }),
    destroy: jest.fn(async () => {
      dataSource.isInitialized = false;
    }),
  };
  const copy = new Writable({
    highWaterMark: 1,
    write(chunk, encoding, callback) {
      captured.copy.push(chunk.toString());
      setImmediate(() => callback(options.copyError ? new Error("COPY failed") : undefined));
    },
  });
  const pgClient = {
    query: jest.fn((query) => {
      if (typeof query !== "string") {
        captured.copySql = query.text;
        return copy;
      }
      if (options.schemaError) return Promise.reject(new Error("Schema failed"));
      return Promise.resolve({ rows: captured.fields });
    }),
    release: jest.fn(),
  };
  const pgPool = {
    connect: jest.fn(async () => {
      if (options.connectError) throw new Error("Connect failed");
      return pgClient;
    }),
    end: jest.fn(async () => {}),
  };
  const request = {
    query: jest.fn(async () => {
      if (options.schemaError) throw new Error("Schema failed");
      return { recordset: captured.fields };
    }),
    bulk: jest.fn(async (table) => {
      if (options.insertError) throw new Error("Insert failed");
      captured.columns = table.columns;
      captured.rows.push(...table.rows.map((row) => [...row]));
      return { rowsAffected: table.rows.length };
    }),
  };
  const sqlPool = {
    connect: jest.fn(async () => {
      if (options.connectError) throw new Error("Connect failed");
    }),
    request: () => request,
    close: jest.fn(async () => {}),
  };
  const context = {
    require(id) {
      if (id === "node:fs" && options.readError)
        return {
          ...fs,
          createReadStream: () =>
            new Readable({
              read() {
                this.destroy(new Error("Read failed"));
              },
            }),
        };
      if (id === "./utils") return utils;
      if (id === "typeorm" && !options.realSqlite) return { DataSource: jest.fn(() => dataSource) };
      if (id === "pg") return { Pool: jest.fn(() => pgPool) };
      if (id === "mssql")
        return {
          ...actualSql,
          ConnectionPool: jest.fn((config) => {
            captured.sqlConfig = config;
            return sqlPool;
          }),
        };
      return require(id);
    },
    actionParameters: parameters,
    workflowVariables: options.variables || {},
    workflowParameters: options.globals || {},
    stepExecutionInfo: {},
    SUCCESS: "SUCCESS",
    ERROR: "ERROR",
    logger: { debug() {}, error() {} },
  };
  const result = await vm.runInNewContext(`(async () => { "use strict"; ${source} })()`, context);
  return { result, parameters, captured, dataSource, pgPool, pgClient, sqlPool, request };
}

test("imports into a real SQLite database, preserving defaults and falsy variables", async () => {
  const database = path.join(directory, "target.db");
  let db = new Database(database);
  db.exec(
    "CREATE TABLE target (ignored TEXT DEFAULT 'default', name TEXT, created TEXT, zero INTEGER, flag INTEGER, empty TEXT, row_no INTEGER, guid TEXT)",
  );
  db.close();
  const mapping = {
    fieldNames: ["name", "date"],
    mapping: [
      { mappingType: "0" },
      { mappingType: "1", fieldName: "name" },
      { mappingType: "1", fieldName: "date", dateFormat: "DD/MM/YYYY" },
      { mappingType: "2", variable: "zero" },
      { mappingType: "2", variable: "flag" },
      { mappingType: "2", variable: "empty" },
      { mappingType: "3" },
      { mappingType: "4" },
    ],
  };
  const { result, parameters } = await execute(
    { targetConnection: { type: "sqlite", database }, mapping: JSON.stringify(mapping), linesToSkip: 1 },
    {
      realSqlite: true,
      content: 'name,date\n"quoted ""name"",\t",25/11/2026\n"line\nbreak",26/11/2026\n',
      variables: { zero: 0, flag: false, empty: "" },
      globals: { zero: 99, flag: true, empty: "wrong" },
    },
  );
  expect(result).toBe("SUCCESS");
  expect(parameters.recordsImported).toBe(2);
  db = new Database(database);
  try {
    const rows = db.prepare("SELECT * FROM target ORDER BY row_no").all();
    expect(rows[0]).toMatchObject({
      ignored: "default",
      name: 'quoted "name",\t',
      created: "2026-11-25 00:00:00.000",
      zero: 0,
      flag: 0,
      empty: "",
      row_no: 2,
    });
    expect(rows[1].name).toBe("line\nbreak");
    expect(rows[0].guid).toMatch(/^[\da-f-]{36}$/);
    expect(rows[1].guid).not.toBe(rows[0].guid);
  } finally {
    db.close();
  }
});

test("PostgreSQL COPY escapes quotes, tabs, and newlines and distinguishes empty strings from NULL", async () => {
  const mapping = {
    fieldNames: ["name"],
    mapping: [singleMapping.mapping[0], { mappingType: "2", variable: "empty" }, { mappingType: "2", variable: "nil" }],
  };
  const fields = [{ field: "name" }, { field: "empty" }, { field: "nil" }];
  const { result, parameters, captured, pgClient, pgPool } = await execute(
    { targetConnection: { type: "postgres" }, targetTable: "public.target", mapping },
    {
      fields,
      content: '"a\t""b""\nc"\n',
      variables: { empty: "", nil: null },
    },
  );
  expect(result).toBe("SUCCESS");
  expect(parameters.recordsImported).toBe(1);
  expect(captured.copy.join("")).toBe('"a\t""b""\nc"\t""\t\n');
  expect(captured.copySql).toContain('COPY "public"."target"');
  expect(pgClient.release).toHaveBeenCalledTimes(1);
  expect(pgPool.end).toHaveBeenCalledTimes(1);
});

test("SQL Server uses mapped columns, metadata types, lengths, and a local connection pool", async () => {
  const fields = [
    { field: "ignored", data_type: "INT" },
    { field: "name", data_type: "VARCHAR", field_length: 500 },
    { field: "amount", data_type: "DECIMAL", field_length: 12, field_scale: 2 },
    { field: "flag", data_type: "BIT" },
  ];
  const mapping = {
    fieldNames: ["name", "amount"],
    mapping: [{ mappingType: "0" }, singleMapping.mapping[0], { mappingType: "1", fieldName: "amount" }, { mappingType: "2", variable: "flag" }],
  };
  const { result, captured, parameters, sqlPool } = await execute(
    { targetConnection: { type: "mssql", host: "host", port: "1434" }, mapping },
    {
      fields,
      content: "value,12.50\n",
      variables: { flag: false },
    },
  );
  expect(result).toBe("SUCCESS");
  expect(parameters.recordsImported).toBe(1);
  expect(captured.rows).toEqual([["value", 12.5, false]]);
  expect(captured.columns.map((column) => column.name)).toEqual(["name", "amount", "flag"]);
  expect(captured.columns[0].type).toBe(actualSql.VarChar);
  expect(captured.columns[0].length).toBe(500);
  expect(captured.columns[1].precision).toBe(12);
  expect(captured.columns[1].scale).toBe(2);
  expect(captured.sqlConfig.port).toBe(1434);
  expect(sqlPool.close).toHaveBeenCalledTimes(1);
});

test.each(["mysql", "postgres", "mssql"])("%s propagates import and metadata errors and closes connections", async (type) => {
  for (const failure of ["schemaError", type === "postgres" ? "copyError" : "insertError"]) {
    const { result, parameters, dataSource, pgClient, pgPool, sqlPool } = await execute({ targetConnection: { type } }, { [failure]: true });
    expect(result).toBe("ERROR");
    expect(parameters.recordsImported).toBe(0);
    if (type === "mysql") expect(dataSource.destroy).toHaveBeenCalledTimes(1);
    if (type === "postgres") {
      expect(pgClient.release).toHaveBeenCalledTimes(1);
      expect(pgPool.end).toHaveBeenCalledTimes(1);
    }
    if (type === "mssql") expect(sqlPool.close).toHaveBeenCalledTimes(1);
  }
});

test.each(["postgres", "mssql"])("%s closes its pool when connection fails", async (type) => {
  const { result, pgPool, sqlPool } = await execute({ targetConnection: { type } }, { connectError: true });
  expect(result).toBe("ERROR");
  expect(type === "postgres" ? pgPool.end : sqlPool.close).toHaveBeenCalledTimes(1);
});

test.each(["mysql", "postgres", "mssql"])("%s enforces skip and record limits", async (type) => {
  const { result, parameters } = await execute(
    { targetConnection: { type }, linesToSkip: "1", maxLinesToRead: "1", sourceQuote: "" },
    { content: "skip\nfirst\nsecond\n" },
  );
  expect(result).toBe("SUCCESS");
  expect(parameters.recordsImported).toBe(1);
});

test("parses JSON fixed-width mappings before building the splitter", async () => {
  const mapping = { ...singleMapping, fieldWidths: ["3"] };
  const { result, captured } = await execute({ mapping: JSON.stringify(mapping), sourceFormat: "Fixed" }, { content: "abcunused\n" });
  expect(result).toBe("SUCCESS");
  expect(captured.rows).toEqual([["abc"]]);
});

test("preserves Oracle bind syntax and corrects metadata alias", async () => {
  const { result, captured, dataSource } = await execute({ targetConnection: { type: "oracle" } });
  expect(result).toBe("SUCCESS");
  expect(captured.insert).toContain("VALUES (:1)");
  expect(dataSource.query.mock.calls[0][0]).toContain('as "db_default"');
});

test.each([
  { mapping: undefined },
  { mapping: "{invalid" },
  { mapping: {} },
  { linesToSkip: -1 },
  { maxLinesToRead: 1.5 },
  { sourceFormat: "invalid" },
  { sourceDelimiter: "" },
  { sourceQuote: "xx" },
  { sourceFormat: "Fixed", mapping: { ...singleMapping, fieldWidths: [0] } },
  { targetConnection: { type: "invalid" } },
  { targetTable: "" },
])("reports invalid configuration %p through action outputs", async (overrides) => {
  const { result, parameters } = await execute(overrides);
  expect(result).toBe("ERROR");
  expect(parameters.ExecutionMessage).toBeTruthy();
});

test.each(["mysql", "postgres", "mssql"])("%s rejects invalid dates and malformed source rows", async (type) => {
  const mapping = { fieldNames: ["date"], mapping: [{ mappingType: "1", fieldName: "date", dateFormat: "DD/MM/YYYY" }] };
  const { result, parameters } = await execute({ targetConnection: { type }, mapping }, { content: "31/02/2026\n" });
  expect(result).toBe("ERROR");
  expect(parameters.ExecutionMessage).toMatch(/Invalid date/);
});

test("rejects missing mapped fields and unterminated quoted records", async () => {
  const missing = await execute({ mapping: { ...singleMapping, fieldNames: [] } });
  expect(missing.result).toBe("ERROR");
  const quoted = await execute({}, { content: '"unterminated\n' });
  expect(quoted.result).toBe("ERROR");
  expect(quoted.parameters.ExecutionMessage).toMatch(/Unterminated/);
});

test("supports mappings containing only variables, row numbers, and GUIDs", async () => {
  const { result, captured } = await execute(
    { mapping: { fieldNames: [], mapping: [{ mappingType: "2", variable: "flag" }] }, targetConnection: { type: "mssql" } },
    { variables: { flag: "" } },
  );
  expect(result).toBe("SUCCESS");
  expect(captured.rows).toEqual([[""], [""]]);
});

test("uses only declared action properties", () => {
  const declared = new Set(properties.map((property) => property.name));
  for (const [, name] of source.matchAll(/actionParameters\.(\w+)/g)) expect(declared.has(name)).toBe(true);
});

test("flushes SQL Server bulk batches without duplicating rows", async () => {
  const content = Array.from({ length: 10001 }, (_, index) => `row${index}`).join("\n");
  const { result, parameters, request, captured } = await execute({ targetConnection: { type: "mssql" } }, { content });
  expect(result).toBe("SUCCESS");
  expect(parameters.recordsImported).toBe(10001);
  expect(request.bulk).toHaveBeenCalledTimes(2);
  expect(captured.rows[9999]).toEqual(["row9999"]);
  expect(captured.rows[10000]).toEqual(["row10000"]);
});

test.each(["mysql", "postgres", "mssql"])("%s handles empty input and input stream errors", async (type) => {
  const empty = await execute({ targetConnection: { type } }, { content: "" });
  expect(empty.result).toBe("SUCCESS");
  expect(empty.parameters.recordsImported).toBe(0);
  const failed = await execute({ targetConnection: { type } }, { readError: true });
  expect(failed.result).toBe("ERROR");
  expect(failed.parameters.ExecutionMessage).toBe("Read failed");
});

test("reports a later SQLite insert failure and the already imported row count", async () => {
  const database = path.join(directory, "partial.db");
  let db = new Database(database);
  db.exec("CREATE TABLE target (name TEXT UNIQUE)");
  db.close();
  const { result, parameters } = await execute(
    { targetConnection: { type: "sqlite", database } },
    { realSqlite: true, content: "duplicate\nduplicate\n" },
  );
  expect(result).toBe("ERROR");
  expect(parameters.recordsImported).toBe(1);
  db = new Database(database);
  try {
    expect(db.prepare("SELECT count(*) AS count FROM target").get().count).toBe(1);
  } finally {
    db.close();
  }
});

test("rejects fractional SQL Server integers instead of truncating them", async () => {
  const { result, parameters } = await execute(
    { targetConnection: { type: "mssql" } },
    { fields: [{ field: "name", data_type: "INT" }], content: "1.5\n" },
  );
  expect(result).toBe("ERROR");
  expect(parameters.ExecutionMessage).toMatch(/Invalid integer/);
});

test.each(["9007199254740993", "123456789012345.67"])("rejects SQL Server decimals that would lose precision: %s", async (content) => {
  const { result, parameters } = await execute(
    { targetConnection: { type: "mssql" } },
    {
      fields: [{ field: "name", data_type: "DECIMAL", field_length: 20, field_scale: 2 }],
      content: content + "\n",
    },
  );
  expect(result).toBe("ERROR");
  expect(parameters.ExecutionMessage).toMatch(/precision/);
  expect(parameters.recordsImported).toBe(0);
});

test("rejects decimal scale rounding that differs from exact decimal arithmetic", async () => {
  const { result, parameters } = await execute(
    { targetConnection: { type: "mssql" } },
    {
      fields: [{ field: "name", data_type: "DECIMAL", field_length: 5, field_scale: 2 }],
      content: "1.005\n",
    },
  );
  expect(result).toBe("ERROR");
  expect(parameters.ExecutionMessage).toMatch(/precision/);
});
