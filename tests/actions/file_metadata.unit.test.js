describe("file_metadata", () => {
  const suiteFixture = require("../helpers/local_action_fixtures");
  const { fs, file, run } = suiteFixture;

  test("file_metadata identifies a symbolic link", async () => {
    fs.writeFileSync(file("source"), "data");
    fs.symlinkSync("source", file("link"));
    const { parameters } = await run("file_metadata", {
      file: file("link"),
    });
    expect(parameters.metaData.isSymbolicLink).toBe(true);
  });
});
