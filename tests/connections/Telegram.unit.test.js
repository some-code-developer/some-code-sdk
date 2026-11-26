describe("Telegram", () => {
  const suiteFixture = require("../helpers/connection_validation_fixtures");
  const { fixture, execute, ERROR, SUCCESS, Response } = suiteFixture;

  describe.each(["Telegram"])("%s validator", (name) => {
    test.each([false, true])("returns a structured result: failed=%s", async (failed) => {
      const { parameters, modules } = fixture(name, {
        failed,
      });
      const result = await execute(name, parameters, modules);
      expect(result.status).toBe(failed ? ERROR : SUCCESS);
      expect(typeof result.message).toBe("string");
    });
  });
  test("Telegram validation calls getMe and never sends messages", async () => {
    const f = fixture("Telegram");
    await execute("Telegram", f.parameters, f.modules);
    expect(f.captured.url).toBe("https://api.telegram.org/botsecret/getMe");
    expect(f.modules["node-fetch"]).toHaveBeenCalledTimes(1);
  });
  test.each(["Telegram"])("%s handles invalid API results and network failures", async (name) => {
    for (const mode of ["api", "json", "network"]) {
      const f = fixture(name);
      f.modules["node-fetch"] = async () => {
        if (mode === "network") throw new Error("Network unavailable");
        if (mode === "json") return new Response("invalid JSON");
        return new Response(
          JSON.stringify(
            name === "Telegram"
              ? {
                  ok: false,
                  description: "Token rejected",
                }
              : {
                  access_token: "",
                },
          ),
        );
      };
      const result = await execute(name, f.parameters, f.modules);
      expect(result.status).toBe(ERROR);
      expect(result.message).toBeTruthy();
      if (mode === "network") expect(result.message).toBe("Network unavailable");
    }
  });
});
