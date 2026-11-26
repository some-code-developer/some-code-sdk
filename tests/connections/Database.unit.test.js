describe("Database", () => {
  const suiteFixture = require("../helpers/connection_validation_fixtures");
  const { fixture, execute, ERROR, SUCCESS } = suiteFixture;

  describe.each(["Database"])("%s validator", (name) => {
    test.each([false, true])("returns a structured result: failed=%s", async (failed) => {
      const { parameters, modules } = fixture(name, {
        failed,
      });
      const result = await execute(name, parameters, modules);
      expect(result.status).toBe(failed ? ERROR : SUCCESS);
      expect(typeof result.message).toBe("string");
    });
  });
  test("database validation uses the installed SQLite driver", async () => {
    expect(
      (
        await execute("Database", {
          type: "sqlite",
          database: ":memory:",
        })
      ).status,
    ).toBe(SUCCESS);
  });
});
