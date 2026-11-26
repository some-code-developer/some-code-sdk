const { fs, path } = require("./integration");
// Preserve any saved SDK loop progress, including after a failed assertion.
function isolateLoopState(action) {
  const directory = path.resolve("executions", action, "actions-execution-info");
  const file = path.join(directory, `${action}_loop.json`);
  let previous;
  const created = [];
  beforeEach(async () => {
    let current = directory;
    while (true) {
      try {
        await fs.access(current);
        break;
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        created.push(current);
        current = path.dirname(current);
      }
    }
    try {
      previous = await fs.readFile(file);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    await fs.rm(file, { force: true });
  });
  afterEach(async () => {
    if (previous) await fs.writeFile(file, previous);
    else await fs.rm(file, { force: true });
    for (const folder of created) {
      try {
        await fs.rmdir(folder);
      } catch (error) {
        if (!["ENOENT", "ENOTEMPTY"].includes(error.code)) throw error;
      }
    }
    created.length = 0;
    previous = undefined;
  });
}
module.exports = { isolateLoopState };
