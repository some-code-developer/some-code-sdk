const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { Request, Response } = require("node-fetch");
const actions = [
  ["audio", "sendAudio", "audio"],
  ["file", "sendDocument", "document"],
  ["photo", "sendPhoto", "photo"],
  ["video", "sendVideo", "video"],
  ["message", "sendMessage", null],
];
const contents = Buffer.from([0, 128, 255, 10]);
let directory;
beforeAll(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "telegram-send-"));
  fs.writeFileSync(path.join(directory, "upload.bin"), contents);
});
afterAll(() =>
  fs.rmSync(directory, {
    recursive: true,
    force: true,
  }),
);
async function execute(kind, fetchMock, overrides = {}) {
  const action = `telegram_send_${kind}`;
  const source = fs.readFileSync(path.resolve(__dirname, "../../actions", action, "actionScript.js"), "utf8");
  const parameters = {
    connection: {
      password: "test-token",
    },
    chatId: 123,
    file: "upload.bin",
    message: "Hello 🌍",
    ...overrides,
  };
  const context = {
    require(id) {
      if (id === "node-fetch") return fetchMock;
      if (id === "./utils")
        return {
          cleanPath: (file) => path.join(directory, file),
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
    stepExecutionInfo: context.stepExecutionInfo,
  };
}

module.exports = {
  fs,
  os,
  path,
  vm,
  Request,
  Response,
  actions,
  contents,
  get directory() {
    return directory;
  },
  execute,
};
