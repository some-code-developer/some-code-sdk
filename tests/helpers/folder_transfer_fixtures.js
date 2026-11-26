const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
let directory;
beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "folder-transfer-"));
  fs.mkdirSync(path.join(directory, "source/nested/empty"), {
    recursive: true,
  });
  fs.writeFileSync(path.join(directory, "source/file.txt"), "original");
  fs.writeFileSync(path.join(directory, "source/nested/binary"), Buffer.from([0, 128, 255]));
});
afterEach(() =>
  fs.rmSync(directory, {
    recursive: true,
    force: true,
  }),
);
async function execute(action, overrides = {}, options = {}) {
  const parameters = {
    source: "source",
    target: "target",
    ...overrides,
  };
  const source = fs.readFileSync(path.resolve(__dirname, "../../actions", action, "actionScript.js"), "utf8");
  const remove = jest.fn(async () => {
    throw new Error("Delete failed");
  });
  const context = {
    require(id) {
      if (id === "./utils")
        return {
          cleanPath: (file) => path.resolve(directory, file),
        };
      if (id === "node:fs" && (options.copyError || options.deleteError))
        return {
          ...fs,
          promises: {
            ...fs.promises,
            cp: options.copyError
              ? jest.fn(async () => {
                  throw new Error("Copy failed");
                })
              : fs.promises.cp,
            rm: remove,
          },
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
    remove,
  };
}

module.exports = {
  fs,
  os,
  path,
  vm,
  get directory() {
    return directory;
  },
  execute,
};
