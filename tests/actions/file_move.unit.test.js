describe("file_move", () => {
  const suiteFixture = require("../helpers/file_move_delete_fixtures");
  const { execute, fs, path } = suiteFixture;

  describe.each(["file_move"])("%s", (action) => {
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
  test("file_move rejects its own directory, including symbolic-link aliases", async () => {
    fs.symlinkSync("source", path.join(suiteFixture.directory, "alias"), "dir");
    for (const folder of ["source", "alias"]) {
      const { result, parameters } = await execute("file_move", {
        folder,
      });
      expect(result).toBe("ERROR");
      expect(parameters.ExecutionMessage).toMatch(/same/);
      expect(fs.readFileSync(path.join(suiteFixture.directory, "source/first.txt"), "utf8")).toBe("first");
    }
  });
  test("file_move rejects identical hard-linked files before any moves", async () => {
    fs.mkdirSync(path.join(suiteFixture.directory, "target"));
    fs.linkSync(path.join(suiteFixture.directory, "source/second.txt"), path.join(suiteFixture.directory, "target/second.txt"));
    const { result, rename } = await execute("file_move");
    expect(result).toBe("ERROR");
    expect(rename).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(suiteFixture.directory, "source/first.txt"))).toBe(true);
  });
  test("file_move checks destination directory conflicts before any moves", async () => {
    fs.mkdirSync(path.join(suiteFixture.directory, "target/second.txt"), {
      recursive: true,
    });
    const { result, rename } = await execute("file_move");
    expect(result).toBe("ERROR");
    expect(rename).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(suiteFixture.directory, "source/first.txt"))).toBe(true);
  });
  test.each([false, true])("file_move overwrites destination links safely: crossDevice=%s", async (crossDevice) => {
    fs.mkdirSync(path.join(suiteFixture.directory, "target"));
    fs.writeFileSync(path.join(suiteFixture.directory, "outside"), "untouched");
    fs.symlinkSync("../outside", path.join(suiteFixture.directory, "target/first.txt"));
    const { result, logger } = await execute(
      "file_move",
      {
        file: "source/first.txt",
      },
      {
        crossDevice,
      },
    );
    expect(result).toBe("SUCCESS");
    expect(fs.readFileSync(path.join(suiteFixture.directory, "target/first.txt"), "utf8")).toBe("first");
    expect(fs.readFileSync(path.join(suiteFixture.directory, "outside"), "utf8")).toBe("untouched");
    expect(logger.debug.mock.calls[0][0]).toContain(path.join(suiteFixture.directory, "target/first.txt"));
  });
  test("file_move uses copy-then-delete only for cross-device moves", async () => {
    const { result, copy, unlink } = await execute(
      "file_move",
      {
        file: "source/keep.bin",
        folder: "nested/target",
      },
      {
        crossDevice: true,
      },
    );
    expect(result).toBe("SUCCESS");
    expect(copy).toHaveBeenCalledTimes(1);
    expect(unlink).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync(path.join(suiteFixture.directory, "nested/target/keep.bin"))).toEqual(Buffer.from([0, 128, 255]));
  });
  test("file_move preserves source files when cross-device copying fails", async () => {
    const { result, parameters, unlink } = await execute(
      "file_move",
      {},
      {
        crossDevice: true,
        copyError: true,
      },
    );
    expect(result).toBe("ERROR");
    expect(parameters.ExecutionMessage).toBe("Copy failed");
    expect(unlink).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(suiteFixture.directory, "source/first.txt"))).toBe(true);
  });
  test("file_move reports rename failures without attempting a fallback copy", async () => {
    const { result, copy } = await execute(
      "file_move",
      {},
      {
        renameError: true,
      },
    );
    expect(result).toBe("ERROR");
    expect(copy).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(suiteFixture.directory, "source/first.txt"))).toBe(true);
  });
  test("file_move reports deletion failures after a cross-device copy", async () => {
    const { result, parameters } = await execute(
      "file_move",
      {
        file: "source/first.txt",
      },
      {
        crossDevice: true,
        unlinkError: true,
      },
    );
    expect(result).toBe("ERROR");
    expect(parameters.ExecutionMessage).toBe("Delete failed");
    expect(fs.existsSync(path.join(suiteFixture.directory, "source/first.txt"))).toBe(true);
    expect(fs.readFileSync(path.join(suiteFixture.directory, "target/first.txt"), "utf8")).toBe("first");
  });
  test.each([undefined, "", "source/first.txt"])("file_move rejects invalid destination %p", async (folder) => {
    expect(
      (
        await execute("file_move", {
          folder,
        })
      ).result,
    ).toBe("ERROR");
    expect(fs.readFileSync(path.join(suiteFixture.directory, "source/first.txt"), "utf8")).toBe("first");
  });
});
