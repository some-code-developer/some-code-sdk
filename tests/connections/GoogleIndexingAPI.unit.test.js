describe("GoogleIndexingAPI", () => {
  const suiteFixture = require("../helpers/connection_validation_fixtures");
  const { fixture, execute, ERROR, SUCCESS } = suiteFixture;

  describe.each(["GoogleIndexingAPI"])("%s validator", (name) => {
    test.each([false, true])("returns a structured result: failed=%s", async (failed) => {
      const { parameters, modules } = fixture(name, {
        failed,
      });
      const result = await execute(name, parameters, modules);
      expect(result.status).toBe(failed ? ERROR : SUCCESS);
      expect(typeof result.message).toBe("string");
    });
  });
  test("Google validation uses object credentials", async () => {
    const f = fixture("GoogleIndexingAPI");
    f.parameters.password = "line1\\nline2";
    await execute("GoogleIndexingAPI", f.parameters, f.modules);
    expect(f.captured.config).toEqual({
      email: "service@example.test",
      key: "line1\nline2",
      scopes: ["https://www.googleapis.com/auth/indexing"],
    });
  });
});
