const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const ExcelJS = require("exceljs");
const { Response } = require("node-fetch");
const run = require("../helpers/run_action");
let directory;
beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "review-local-"));
});
afterEach(() =>
  fs.rmSync(directory, {
    recursive: true,
    force: true,
  }),
);
const file = (name) => path.join(directory, name);

module.exports = {
  fs,
  os,
  path,
  ExcelJS,
  Response,
  run,
  get directory() {
    return directory;
  },
  file,
};
