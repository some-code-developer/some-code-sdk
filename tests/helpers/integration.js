const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const executeAction = require("../../utils/action_execute");
const { SUCCESS, ERROR, LOOP_END } = require("../../utils/consts");

const execute = (name, parameters, variables = {}) => executeAction(name, parameters, variables, "info");
function temporaryDirectory() {
  let directory;
  beforeEach(async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), "sdk-integration-"));
  });
  afterEach(async () => {
    if (directory) await fs.rm(directory, { recursive: true, force: true });
  });
  return {
    get directory() {
      return directory;
    },
  };
}
module.exports = { execute, temporaryDirectory, fs, path, SUCCESS, ERROR, LOOP_END };
