const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { Writable } = require("node:stream");
const Database = require("better-sqlite3");
const source = fs.readFileSync(path.resolve(__dirname, "../../actions/sql_export/actionScript.js"), "utf8");
const properties = require("../../actions/sql_export/properties.json");
let directory;
beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "sql-export-"));
});
afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

async function execute(overrides = {}, options = {}) {
  const parameters = {
    connection: { type: "mysql" },
    sql: "SELECT * FROM example",
    file: "export.txt",
    format: "json",
    append: "false",
    ...overrides,
  };
  const dataSource = {
    isInitialized: false,
    initialize: jest.fn(async () => {
      if (options.connectError) throw new Error("Connection failed");
      dataSource.isInitialized = true;
    }),
    query: jest.fn(async () => {
      if (options.queryError) throw new Error("Query failed");
      return options.rows ?? [{ id: 1, name: "first" }];
    }),
    destroy: jest.fn(async () => {
      dataSource.isInitialized = false;
    }),
  };
  const DataSource = jest.fn(() => dataSource);
  const context = {
    require(id) {
      if (id === "./utils") return { cleanPath: (file) => path.join(directory, file) };
      if (id === "typeorm" && !options.realSqlite) return { DataSource };
      if (id === "node:fs" && options.streamError)
        return {
          ...fs,
          createWriteStream: () =>
            new Writable({
              write(chunk, encoding, callback) {
                callback(new Error("Write failed"));
              },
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
    logger: { error() {} },
  };
  const result = await vm.runInNewContext(`(async () => { ${source} })()`, context);
  return { result, parameters, dataSource, DataSource, file: path.join(directory, parameters.file || "export.txt") };
}

test.each(["json", "delimited"])("exports %s from a real SQLite database", async (format) => {
  const database = path.join(directory, "database.db");
  const db = new Database(database);
  db.exec("CREATE TABLE example (id INTEGER, name TEXT)");
  db.prepare("INSERT INTO example VALUES (?, ?)").run(1, 'hello, "world"\n🌍');
  db.close();
  const { result, file } = await execute({ connection: { type: "sqlite", database }, format }, { realSqlite: true });
  expect(result).toBe("SUCCESS");
  const contents = fs.readFileSync(file, "utf8");
  if (format === "json") expect(JSON.parse(contents)).toEqual([{ id: 1, name: 'hello, "world"\n🌍' }]);
  else expect(contents).toBe('id,name\n1,"hello, ""world""\n🌍"\n');
});

test("overwrites existing CSV files and writes the header again", async () => {
  fs.writeFileSync(path.join(directory, "export.txt"), "stale data");
  const { result, file } = await execute({ format: "delimited", append: "false" });
  expect(result).toBe("SUCCESS");
  expect(fs.readFileSync(file, "utf8")).toBe("id,name\n1,first\n");
});

test.each(["", "id,name\n0,existing\n", "id,name\n0,existing"])("appends CSV correctly to existing content %p", async (contents) => {
  fs.writeFileSync(path.join(directory, "export.txt"), contents);
  const { result, file } = await execute({ format: "delimited", append: true });
  expect(result).toBe("SUCCESS");
  const expected = contents ? contents.replace(/\n?$/, "\n") + "1,first\n" : "id,name\n1,first\n";
  expect(fs.readFileSync(file, "utf8")).toBe(expected);
});

test("escapes header names and preserves column order, nulls, booleans, and dates", async () => {
  const rows = [
    { "a;b": 'quote"', nullable: null, flag: false, date: new Date("2026-11-25T09:00:00Z") },
    { date: new Date("2026-11-26T09:00:00Z"), flag: true, nullable: 0, "a;b": "line\r\nbreak" },
  ];
  const { result, file } = await execute({ format: "delimited", delimiter: ";" }, { rows });
  expect(result).toBe("SUCCESS");
  expect(fs.readFileSync(file, "utf8")).toBe(
    '"a;b";nullable;flag;date\n"quote""";;false;2026-11-25T09:00:00.000Z\n"line\r\nbreak";0;true;2026-11-26T09:00:00.000Z\n',
  );
});

test.each(["[]", '[{"id":0,"name":"existing"}]', ""])("JSON append keeps one valid array: %p", async (contents) => {
  fs.writeFileSync(path.join(directory, "export.txt"), contents);
  const { result, file } = await execute({ append: "true" });
  expect(result).toBe("SUCCESS");
  expect(JSON.parse(fs.readFileSync(file, "utf8"))).toEqual([...(contents ? JSON.parse(contents) : []), { id: 1, name: "first" }]);
});

test.each(["invalid JSON", "{}"])("rejects invalid existing JSON without overwriting it: %p", async (contents) => {
  fs.writeFileSync(path.join(directory, "export.txt"), contents);
  const { result, file } = await execute({ append: "true" });
  expect(result).toBe("ERROR");
  expect(fs.readFileSync(file, "utf8")).toBe(contents);
});

test.each(["json", "delimited"])("exports empty %s results", async (format) => {
  const { result, file } = await execute({ format }, { rows: [] });
  expect(result).toBe("SUCCESS");
  expect(fs.readFileSync(file, "utf8")).toBe(format === "json" ? "[]" : "");
});

test.each([true, "true", "1", false, "false", "0"])("normalizes replaceVariables checkbox %p", async (replaceVariables) => {
  const { result, dataSource } = await execute({ sql: "SELECT #value#", replaceVariables }, { variables: { "#value#": 0 } });
  expect(result).toBe("SUCCESS");
  expect(dataSource.query).toHaveBeenCalledWith([true, "true", "1"].includes(replaceVariables) ? "SELECT 0" : "SELECT #value#");
});

test("replaces overlapping tokens and global values correctly", async () => {
  const { result, dataSource } = await execute(
    { sql: "SELECT $abc, $a, #global#", replaceVariables: true },
    {
      variables: { $a: 1, $abc: 2 },
      globals: { "#global#": 3 },
    },
  );
  expect(result).toBe("SUCCESS");
  expect(dataSource.query).toHaveBeenCalledWith("SELECT 2, 1, 3");
});

test("closes connections on query failures", async () => {
  const { result, parameters, dataSource } = await execute({}, { queryError: true });
  expect(result).toBe("ERROR");
  expect(parameters.ExecutionMessage).toBe("Query failed");
  expect(dataSource.destroy).toHaveBeenCalledTimes(1);
});

test("does not destroy a connection that failed to initialize", async () => {
  const { result, dataSource } = await execute({}, { connectError: true });
  expect(result).toBe("ERROR");
  expect(dataSource.destroy).not.toHaveBeenCalled();
});

test.each(["json", "delimited"])("reports %s file-open errors after releasing the database", async (format) => {
  const { result, parameters, dataSource } = await execute({ format, file: "missing/export.txt" });
  expect(result).toBe("ERROR");
  expect(parameters.ExecutionMessage).toMatch(/ENOENT/);
  expect(dataSource.destroy).toHaveBeenCalledTimes(1);
});

test("awaits stream write failures", async () => {
  const { result, parameters } = await execute({ format: "delimited" }, { streamError: true });
  expect(result).toBe("ERROR");
  expect(parameters.ExecutionMessage).toBe("Write failed");
});

test.each([{ sql: "" }, { connection: undefined }, { file: undefined }, { format: "unknown" }, { format: "delimited", delimiter: "" }])(
  "rejects invalid inputs %p before connecting",
  async (overrides) => {
    const { result, DataSource } = await execute(overrides);
    expect(result).toBe("ERROR");
    expect(DataSource).not.toHaveBeenCalled();
  },
);

test("uses only declared properties", () => {
  const declared = new Set(properties.map((property) => property.name));
  for (const [, name] of source.matchAll(/actionParameters\.(\w+)/g)) expect(declared.has(name)).toBe(true);
});
