describe("encrypt", () => {
  const suiteFixture = require("../helpers/local_action_fixtures");
  const { fs, file, run } = suiteFixture;

  test.each([Buffer.alloc(0), Buffer.from([0, 128, 255, 10]), Buffer.from("héllo 🌍")])("authenticated encryption round trip: %p", async (input) => {
    fs.writeFileSync(file("source"), input);
    const parameters = {
      source: file("source"),
      target: file("encrypted"),
      password: "test-password",
    };
    expect((await run("encrypt", parameters)).result).toBe("SUCCESS");
    const encrypted = JSON.parse(fs.readFileSync(file("encrypted"), "utf8"));
    expect(encrypted.version).toBe(2);
    expect(
      (
        await run("decrypt", {
          ...parameters,
          source: file("encrypted"),
          target: file("decoded"),
        })
      ).result,
    ).toBe("SUCCESS");
    expect(fs.readFileSync(file("decoded"))).toEqual(input);
  });
  test("new encryption uses a fresh salt and nonce and rejects legacy CTR", async () => {
    fs.writeFileSync(file("source"), "same data");
    for (const target of ["one", "two"])
      await run("encrypt", {
        source: file("source"),
        target: file(target),
        password: "password",
      });
    const one = JSON.parse(fs.readFileSync(file("one")));
    const two = JSON.parse(fs.readFileSync(file("two")));
    expect(one.salt).not.toBe(two.salt);
    expect(one.iv).not.toBe(two.iv);
    fs.writeFileSync(file("legacy"), "0".repeat(32) + ":abcd");
    const { result, parameters } = await run("decrypt", {
      source: file("legacy"),
      target: file("decoded"),
      password: "password",
    });
    expect(result).toBe("ERROR");
    expect(parameters.ExecutionMessage).toMatch(/Legacy CTR/);
    expect(fs.existsSync(file("decoded"))).toBe(false);
  });
});
