const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
let directory;
beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "file-actions-"));
  fs.mkdirSync(path.join(directory, "source/directory.txt"), {
    recursive: true,
  });
  fs.writeFileSync(path.join(directory, "source/first.txt"), "first");
  fs.writeFileSync(path.join(directory, "source/second.txt"), "second");
  fs.writeFileSync(path.join(directory, "source/keep.bin"), Buffer.from([0, 128, 255]));
});
afterEach(() =>
  fs.rmSync(directory, {
    recursive: true,
    force: true,
  }),
);
async function execute(action, overrides = {}, options = {}) {
  const parameters = {
    file: "source/*.txt",
    folder: "target",
    ...overrides,
  };
  const unlink = jest.fn(async (file) => {
    if (options.unlinkError) throw new Error("Delete failed");
    return fs.promises.unlink(file);
  });
  const rename = jest.fn(async (from, to) => {
    if (options.renameError) throw new Error("Rename failed");
    if (options.crossDevice)
      throw Object.assign(new Error("Cross-device move"), {
        code: "EXDEV",
      });
    return fs.promises.rename(from, to);
  });
  const copy = jest.fn(async (from, to, copyOptions) => {
    if (options.copyError) throw new Error("Copy failed");
    return fs.promises.cp(from, to, copyOptions);
  });
  const source = fs.readFileSync(path.resolve(__dirname, "../../actions", action, "actionScript.js"), "utf8");
  const context = {
    require(id) {
      if (id === "./utils")
        return {
          cleanPath: (file) => path.resolve(directory, file),
        };
      if (id === "node:fs")
        return {
          ...fs,
          promises: {
            ...fs.promises,
            rename,
            cp: copy,
            unlink,
          },
        };
      return require(id);
    },
    actionParameters: parameters,
    stepExecutionInfo: {},
    SUCCESS: "SUCCESS",
    ERROR: "ERROR",
    logger: {
      debug: jest.fn(),
      error() {},
    },
  };
  const result = await vm.runInNewContext(`(async () => { ${source} })()`, context);
  const declared = new Set(require(`../../actions/${action}/properties.json`).map((property) => property.name));
  for (const [, name] of source.matchAll(/actionParameters\.(\w+)/g)) expect(declared.has(name)).toBe(true);
  return {
    result,
    parameters,
    unlink,
    rename,
    copy,
    logger: context.logger,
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
