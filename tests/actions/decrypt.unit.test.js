describe("decrypt", () => {
  const suiteFixture = require("../helpers/local_action_fixtures");
  const { fs, file, run } = suiteFixture;

  test.each(["password", "ciphertext", "salt", "iv", "tag"])("rejects modified %s without overwriting the target", async (field) => {
    fs.writeFileSync(file("source"), "secret");
    const parameters = {
      source: file("source"),
      target: file("encrypted"),
      password: "correct",
    };
    await run("encrypt", parameters);
    if (field !== "password") {
      const encrypted = JSON.parse(fs.readFileSync(file("encrypted"), "utf8"));
      encrypted[field] = (encrypted[field][0] === "a" ? "b" : "a") + encrypted[field].slice(1);
      fs.writeFileSync(file("encrypted"), JSON.stringify(encrypted));
    }
    fs.writeFileSync(file("decoded"), "keep");
    const result = await run("decrypt", {
      source: file("encrypted"),
      target: file("decoded"),
      password: field === "password" ? "wrong" : "correct",
    });
    expect(result.result).toBe("ERROR");
    expect(fs.readFileSync(file("decoded"), "utf8")).toBe("keep");
  });
});
