const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Database = require("better-sqlite3");
const run = require("../helpers/run_action");
let directory;
beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "sql-core-"));
});
afterEach(() =>
  fs.rmSync(directory, {
    recursive: true,
    force: true,
  }),
);

module.exports = {
  fs,
  os,
  path,
  Database,
  run,
  get directory() {
    return directory;
  },
};
