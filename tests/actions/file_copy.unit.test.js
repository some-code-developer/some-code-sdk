describe("file_copy", () => {
  const suiteFixture = require("../helpers/local_action_fixtures");
  const { fs, file, run } = suiteFixture;

  test("file_copy skips directories and replaces destination symlinks without following them", async () => {
    fs.mkdirSync(file("source/folder.txt"), {
      recursive: true,
    });
    fs.mkdirSync(file("target"));
    fs.writeFileSync(file("source/data.txt"), "data");
    fs.writeFileSync(file("outside"), "keep");
    fs.symlinkSync("../outside", file("target/data.txt"));
    const result = await run("file_copy", {
      source: file("source/*.txt"),
      target: file("target"),
    });
    expect(result.result).toBe("SUCCESS");
    expect(fs.readFileSync(file("target/data.txt"), "utf8")).toBe("data");
    expect(fs.readFileSync(file("outside"), "utf8")).toBe("keep");
    expect(fs.existsSync(file("source/data.txt"))).toBe(true);
    expect(
      (
        await run("file_copy", {
          source: file("source/*.txt"),
          target: file("source"),
        })
      ).result,
    ).toBe("ERROR");
  });
});
