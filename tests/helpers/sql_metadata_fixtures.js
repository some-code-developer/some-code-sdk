const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const Database = require("better-sqlite3");
const utils = require("../../utils/utils");
const actions = ["sql_tables", "sql_table_fields"];
let directory;
beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "sql-metadata-"));
});
afterEach(() =>
  fs.rmSync(directory, {
    recursive: true,
    force: true,
  }),
);
async function execute(action, overrides = {}, options = {}) {
  const parameters = {
    connection: {
      type: "mysql",
    },
    table: "example",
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
      return options.rows || [];
    }),
    destroy: jest.fn(async () => {
      if (options.cleanupError) throw new Error("Cleanup failed");
      dataSource.isInitialized = false;
    }),
  };
  const DataSource = jest.fn(() => dataSource);
  const source = fs.readFileSync(path.resolve(__dirname, "../../actions", action, "actionScript.js"), "utf8");
  const context = {
    require(id) {
      if (id === "./utils") return utils;
      if (id === "typeorm" && !options.realSqlite)
        return {
          DataSource,
        };
      return require(id);
    },
    actionParameters: parameters,
    stepExecutionInfo: {},
    SUCCESS: "SUCCESS",
    ERROR: "ERROR",
    logger: {
      error() {},
    },
  };
  const result = await vm.runInNewContext(`(async () => { ${source} })()`, context);
  const declared = new Set(require(`../../actions/${action}/properties.json`).map((property) => property.name));
  for (const [, name] of source.matchAll(/actionParameters\.(\w+)/g)) expect(declared.has(name)).toBe(true);
  return {
    result,
    parameters,
    dataSource,
    DataSource,
    stepExecutionInfo: context.stepExecutionInfo,
  };
}

module.exports = {
  fs,
  os,
  path,
  vm,
  Database,
  utils,
  actions,
  get directory() {
    return directory;
  },
  execute,
};
