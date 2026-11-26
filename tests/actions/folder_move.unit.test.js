describe("folder_move", () => {
  const suiteFixture = require("../helpers/folder_transfer_fixtures");
  const { execute, fs, path } = suiteFixture;

  describe.each(["folder_move"])("%s", (action) => {
    test("transfers nested directories, binary files, and empty directories", async () => {
      const { result } = await execute(action, {
        target: "new-parent/target",
      });
      expect(result).toBe("SUCCESS");
      expect(fs.readFileSync(path.join(suiteFixture.directory, "new-parent/target/file.txt"), "utf8")).toBe("original");
      expect(fs.readFileSync(path.join(suiteFixture.directory, "new-parent/target/nested/binary"))).toEqual(Buffer.from([0, 128, 255]));
      expect(fs.statSync(path.join(suiteFixture.directory, "new-parent/target/nested/empty")).isDirectory()).toBe(true);
      expect(fs.existsSync(path.join(suiteFixture.directory, "source"))).toBe(action === "folder_copy");
    });
    test("merges existing folders, overwriting matching files and retaining unrelated files", async () => {
      fs.mkdirSync(path.join(suiteFixture.directory, "target"));
      fs.writeFileSync(path.join(suiteFixture.directory, "target/file.txt"), "old");
      fs.writeFileSync(path.join(suiteFixture.directory, "target/unrelated.txt"), "keep");
      expect((await execute(action)).result).toBe("SUCCESS");
      expect(fs.readFileSync(path.join(suiteFixture.directory, "target/file.txt"), "utf8")).toBe("original");
      expect(fs.readFileSync(path.join(suiteFixture.directory, "target/unrelated.txt"), "utf8")).toBe("keep");
    });
    test.each(["source", "source/./", "source/new/nested", "."])("rejects overlapping target %p without deleting source data", async (target) => {
      const { result, parameters } = await execute(action, {
        target,
      });
      expect(result).toBe("ERROR");
      expect(parameters.ExecutionMessage).toMatch(/overlap/);
      expect(fs.readFileSync(path.join(suiteFixture.directory, "source/file.txt"), "utf8")).toBe("original");
      expect(fs.existsSync(path.join(suiteFixture.directory, "source/new"))).toBe(false);
    });
    test("allows sibling folders with a common name prefix", async () => {
      expect(
        (
          await execute(action, {
            target: "source-other",
          })
        ).result,
      ).toBe("SUCCESS");
      expect(fs.readFileSync(path.join(suiteFixture.directory, "source-other/file.txt"), "utf8")).toBe("original");
    });
    test("preserves relative, broken, and cyclic symbolic links", async () => {
      fs.symlinkSync("file.txt", path.join(suiteFixture.directory, "source/file-link"));
      fs.symlinkSync("missing", path.join(suiteFixture.directory, "source/broken-link"));
      fs.symlinkSync(".", path.join(suiteFixture.directory, "source/cycle"), "dir");
      expect((await execute(action)).result).toBe("SUCCESS");
      expect(fs.readlinkSync(path.join(suiteFixture.directory, "target/file-link"))).toBe("file.txt");
      expect(fs.readlinkSync(path.join(suiteFixture.directory, "target/broken-link"))).toBe("missing");
      expect(fs.readlinkSync(path.join(suiteFixture.directory, "target/cycle"))).toBe(".");
      expect(fs.readFileSync(path.join(suiteFixture.directory, "target/file-link"), "utf8")).toBe("original");
    });
    test("detects target descendants through symbolic-link ancestors", async () => {
      fs.symlinkSync(path.join(suiteFixture.directory, "source"), path.join(suiteFixture.directory, "alias"), "dir");
      const { result, parameters } = await execute(action, {
        target: "alias/new/nested",
      });
      expect(result).toBe("ERROR");
      expect(parameters.ExecutionMessage).toMatch(/overlap/);
      expect(fs.existsSync(path.join(suiteFixture.directory, "source/new"))).toBe(false);
    });
    test("detects aliases of the source parent", async () => {
      fs.symlinkSync(suiteFixture.directory, path.join(suiteFixture.directory, "parent-alias"), "dir");
      const { result, parameters } = await execute(action, {
        source: "parent-alias/source",
        target: "source/child",
      });
      expect(result).toBe("ERROR");
      expect(parameters.ExecutionMessage).toMatch(/overlap/);
    });
    test("rejects a source folder that is itself a symbolic link", async () => {
      fs.symlinkSync("source", path.join(suiteFixture.directory, "alias"), "dir");
      expect(
        (
          await execute(action, {
            source: "alias",
          })
        ).result,
      ).toBe("ERROR");
      expect(fs.readFileSync(path.join(suiteFixture.directory, "source/file.txt"), "utf8")).toBe("original");
    });
    test("rejects a target folder that is itself a symbolic link", async () => {
      fs.mkdirSync(path.join(suiteFixture.directory, "other"));
      fs.symlinkSync("other", path.join(suiteFixture.directory, "target"), "dir");
      expect((await execute(action)).result).toBe("ERROR");
      expect(fs.readdirSync(path.join(suiteFixture.directory, "other"))).toEqual([]);
      expect(fs.existsSync(path.join(suiteFixture.directory, "source/file.txt"))).toBe(true);
    });
    test("never follows destination file symlinks while overwriting", async () => {
      fs.mkdirSync(path.join(suiteFixture.directory, "target"));
      fs.writeFileSync(path.join(suiteFixture.directory, "outside"), "keep");
      fs.symlinkSync("../outside", path.join(suiteFixture.directory, "target/file.txt"));
      expect((await execute(action)).result).toBe("SUCCESS");
      expect(fs.readFileSync(path.join(suiteFixture.directory, "outside"), "utf8")).toBe("keep");
      expect(fs.readFileSync(path.join(suiteFixture.directory, "target/file.txt"), "utf8")).toBe("original");
    });
    test.each([
      {
        source: undefined,
      },
      {
        target: undefined,
      },
      {
        source: "",
      },
      {
        target: " ",
      },
      {
        source: "missing",
      },
      {
        source: "source/file.txt",
      },
      {
        target: "source/file.txt",
      },
    ])("rejects invalid folders %p", async (overrides) => {
      expect((await execute(action, overrides)).result).toBe("ERROR");
      expect(fs.readFileSync(path.join(suiteFixture.directory, "source/file.txt"), "utf8")).toBe("original");
    });
    test("retains the source after copy failures", async () => {
      const { result, parameters, remove } = await execute(
        action,
        {},
        {
          copyError: true,
        },
      );
      expect(result).toBe("ERROR");
      expect(parameters.ExecutionMessage).toBe("Copy failed");
      expect(fs.readFileSync(path.join(suiteFixture.directory, "source/file.txt"), "utf8")).toBe("original");
      expect(remove).not.toHaveBeenCalled();
    });
  });
  test("folder_move reports source cleanup failures", async () => {
    const { result, parameters } = await execute(
      "folder_move",
      {},
      {
        deleteError: true,
      },
    );
    expect(result).toBe("ERROR");
    expect(parameters.ExecutionMessage).toBe("Delete failed");
    expect(fs.readFileSync(path.join(suiteFixture.directory, "source/file.txt"), "utf8")).toBe("original");
    expect(fs.readFileSync(path.join(suiteFixture.directory, "target/file.txt"), "utf8")).toBe("original");
  });
});
