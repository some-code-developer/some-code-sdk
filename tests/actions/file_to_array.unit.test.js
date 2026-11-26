const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Readable } = require("node:stream");
const run = require("../helpers/run_action");

let directory;
beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "file-to-array-"));
});
afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

test.each([
  ["", []],
  ["first\nsecond\n", ["first", "second"]],
  ["first\r\n\r\nlast", ["first", "", "last"]],
  ["\n\n", ["", ""]],
  ["héllo 🌍\n最後の行", ["héllo 🌍", "最後の行"]],
])("reads lines from a file containing %p", async (contents, expected) => {
  const file = path.join(directory, "input.txt");
  fs.writeFileSync(file, contents);
  const { result, parameters } = await run("file_to_array", { file });
  expect(result).toBe("SUCCESS");
  expect(parameters.data).toEqual(expected);
});

test("uses the path returned by cleanPath", async () => {
  const file = path.join(directory, "input.txt");
  fs.writeFileSync(file, "first\nsecond");
  const cleanPath = jest.fn(() => file);
  const { result, parameters } = await run("file_to_array", { file: "logical-file.txt" }, { modules: { "./utils": { cleanPath } } });
  expect(result).toBe("SUCCESS");
  expect(cleanPath).toHaveBeenCalledWith("logical-file.txt");
  expect(parameters.data).toEqual(["first", "second"]);
});

test("preserves Unicode characters split across read chunks", async () => {
  const first = "x" + "🌍".repeat(20000);
  const file = path.join(directory, "large.txt");
  fs.writeFileSync(file, first + "\r\nlast");
  const { result, parameters } = await run("file_to_array", { file });
  expect(result).toBe("SUCCESS");
  expect(parameters.data).toEqual([first, "last"]);
});

test.each([undefined, "missing.txt"])("reports missing file %p through action error outputs", async (filename) => {
  const file = filename === undefined ? undefined : path.join(directory, filename);
  const { result, parameters, context } = await run("file_to_array", { file });
  expect(result).toBe("ERROR");
  expect(parameters.ExecutionMessage).toBeTruthy();
  expect(context.stepExecutionInfo.message).toBe(parameters.ExecutionMessage);
});

test("handles asynchronous read errors without reporting success", async () => {
  const createReadStream = jest.fn(
    () =>
      new Readable({
        read() {
          this.destroy(new Error("Read denied"));
        },
      }),
  );
  const { result, parameters, context } = await run("file_to_array", { file: "mock" }, { modules: { fs: { createReadStream } } });
  expect(result).toBe("ERROR");
  expect(parameters.ExecutionMessage).toBe("Read denied");
  expect(context.stepExecutionInfo.message).toBe("Read denied");
});
