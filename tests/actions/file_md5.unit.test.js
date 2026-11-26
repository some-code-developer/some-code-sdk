const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { createHash } = require("node:crypto");
const { Readable } = require("node:stream");
const source = fs.readFileSync(path.resolve(__dirname, "../../actions/file_md5/actionScript.js"), "utf8");
const properties = require("../../actions/file_md5/properties.json");
let directory;
beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "file-md5-"));
});
afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

async function execute(parameters, stream) {
  const context = {
    require(id) {
      if (id === "./utils") return { cleanPath: (file) => path.join(directory, file) };
      if (id === "fs" && stream) return { ...fs, createReadStream: () => stream };
      return require(id);
    },
    actionParameters: parameters,
    stepExecutionInfo: {},
    SUCCESS: "SUCCESS",
    ERROR: "ERROR",
    logger: { error() {} },
  };
  const result = await vm.runInNewContext(`(async () => { ${source} })()`, context);
  return { result, stepExecutionInfo: context.stepExecutionInfo };
}

test.each([
  ["", "d41d8cd98f00b204e9800998ecf8427e"],
  ["abc", "900150983cd24fb0d6963f7d28e17f72"],
])("returns the known hash of %p in actionParameters.md5", async (contents, expected) => {
  fs.writeFileSync(path.join(directory, "input"), contents);
  const parameters = { file: "input" };
  const { result, stepExecutionInfo } = await execute(parameters);
  expect(result).toBe("SUCCESS");
  expect(parameters.md5).toBe(expected);
  expect(stepExecutionInfo).not.toHaveProperty("md5");
});

test("hashes binary files across multiple read chunks", async () => {
  const contents = Buffer.alloc(200000);
  for (let index = 0; index < contents.length; index++) contents[index] = index % 256;
  fs.writeFileSync(path.join(directory, "input"), contents);
  const parameters = { file: "input" };
  expect((await execute(parameters)).result).toBe("SUCCESS");
  expect(parameters.md5).toBe(createHash("md5").update(contents).digest("hex"));
});

test.each([{ file: "missing", md5: "stale" }, {}, { file: "." }])("reports invalid input %p without a stale hash", async (parameters) => {
  const { result, stepExecutionInfo } = await execute(parameters);
  expect(result).toBe("ERROR");
  expect(parameters.md5).toBe("");
  expect(parameters.ExecutionMessage).toBeTruthy();
  expect(stepExecutionInfo.message).toBe(parameters.ExecutionMessage);
});

test.each([true, false])("rejects incomplete reads: explicitError=%s", async (explicitError) => {
  fs.writeFileSync(path.join(directory, "input"), "abc");
  const stream = new Readable({
    read() {
      this.push(Buffer.from("a"));
      this.destroy(explicitError ? new Error("Read failed") : undefined);
    },
  });
  const parameters = { file: "input" };
  expect((await execute(parameters, stream)).result).toBe("ERROR");
  expect(parameters.md5).toBe("");
  expect(parameters.ExecutionMessage).toMatch(explicitError ? /Read failed/ : /Premature close/);
});

test("uses only properties declared by properties.json", () => {
  const declared = new Set(properties.map((property) => property.name));
  for (const [, name] of source.matchAll(/actionParameters\.(\w+)/g)) expect(declared.has(name)).toBe(true);
});
