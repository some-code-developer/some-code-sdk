describe("file_delete", () => {
  const suiteFixture = require("../helpers/file_move_delete_fixtures");
  const { execute, fs, path } = suiteFixture;

  describe.each(["file_delete"])("%s", (action) => {
    test("processes matching files, skips directories, and leaves unmatched files", async () => {
      const { result } = await execute(action);
      expect(result).toBe("SUCCESS");
      expect(fs.existsSync(path.join(suiteFixture.directory, "source/first.txt"))).toBe(false);
      expect(fs.existsSync(path.join(suiteFixture.directory, "source/second.txt"))).toBe(false);
      expect(fs.statSync(path.join(suiteFixture.directory, "source/directory.txt")).isDirectory()).toBe(true);
      expect(fs.existsSync(path.join(suiteFixture.directory, "source/keep.bin"))).toBe(true);
      if (action === "file_move") expect(fs.readFileSync(path.join(suiteFixture.directory, "target/first.txt"), "utf8")).toBe("first");
    });
    test("reports unmatched paths without an undefined-variable error", async () => {
      const { result, parameters } = await execute(action, {
        file: "source/missing*.txt",
      });
      expect(result).toBe("ERROR");
      expect(parameters.ExecutionMessage).toContain("No files match:");
      expect(parameters.ExecutionMessage).toContain("missing*.txt");
      expect(parameters.ExecutionMessage).not.toContain("not defined");
    });
    test.each([undefined, "", " ", 12])("rejects invalid file %p", async (file) => {
      expect(
        (
          await execute(action, {
            file,
          })
        ).result,
      ).toBe("ERROR");
      expect(fs.readFileSync(path.join(suiteFixture.directory, "source/first.txt"), "utf8")).toBe("first");
    });
    test("does not treat a directory as a matching file", async () => {
      const { result } = await execute(action, {
        file: "source/directory.txt",
      });
      expect(result).toBe("ERROR");
      expect(fs.statSync(path.join(suiteFixture.directory, "source/directory.txt")).isDirectory()).toBe(true);
    });
    test("processes symlinks without modifying their targets", async () => {
      fs.writeFileSync(path.join(suiteFixture.directory, "outside"), "untouched");
      fs.symlinkSync(path.join(suiteFixture.directory, "outside"), path.join(suiteFixture.directory, "source/link.txt"));
      fs.symlinkSync("missing", path.join(suiteFixture.directory, "source/broken.txt"));
      expect((await execute(action)).result).toBe("SUCCESS");
      expect(fs.readFileSync(path.join(suiteFixture.directory, "outside"), "utf8")).toBe("untouched");
      if (action === "file_move") {
        expect(fs.readlinkSync(path.join(suiteFixture.directory, "target/link.txt"))).toBe(path.join(suiteFixture.directory, "outside"));
        expect(fs.readlinkSync(path.join(suiteFixture.directory, "target/broken.txt"))).toBe("missing");
      }
    });
  });
  test("file_delete reports unlink failures without removing source data", async () => {
    const { result, parameters } = await execute(
      "file_delete",
      {},
      {
        unlinkError: true,
      },
    );
    expect(result).toBe("ERROR");
    expect(parameters.ExecutionMessage).toBe("Delete failed");
    expect(fs.existsSync(path.join(suiteFixture.directory, "source/first.txt"))).toBe(true);
  });
});
