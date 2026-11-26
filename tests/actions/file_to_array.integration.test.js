const { execute, temporaryDirectory, fs, path, SUCCESS, ERROR } = require("../helpers/integration");
const fixture = temporaryDirectory();
test("reads actual UTF-8 lines through the SDK runner", async () => {
  const file = path.join(fixture.directory, "lines.txt");
  await fs.writeFile(file, "first\r\n\r\ncafé\nlast");
  const parameters = { file };
  expect(await execute("file_to_array", parameters)).toBe(SUCCESS);
  expect(parameters.data).toEqual(["first", "", "café", "last"]);
});
test("reports missing files through the SDK runner", async () => {
  const parameters = { file: path.join(fixture.directory, "missing") };
  expect(await execute("file_to_array", parameters)).toBe(ERROR);
  expect(parameters.ExecutionMessage).toMatch(/ENOENT/);
});
