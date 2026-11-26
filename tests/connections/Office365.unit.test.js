describe("Office365", () => {
  const suiteFixture = require("../helpers/connection_validation_fixtures");
  const { fixture, execute, ERROR, SUCCESS, Response } = suiteFixture;

  describe.each(["Office365"])("%s validator", (name) => {
    test.each([false, true])("returns a structured result: failed=%s", async (failed) => {
      const { parameters, modules } = fixture(name, {
        failed,
      });
      const result = await execute(name, parameters, modules);
      expect(result.status).toBe(failed ? ERROR : SUCCESS);
      expect(typeof result.message).toBe("string");
    });
  });
  test("Office365 authenticates application credentials without accessing a mailbox", async () => {
    const f = fixture("Office365");
    const result = await execute("Office365", f.parameters, f.modules);
    expect(f.captured.url).toBe("https://login.microsoftonline.com/tenant-id/oauth2/v2.0/token");
    expect(f.captured.request.method).toBe("POST");
    expect(f.captured.request.body.get("grant_type")).toBe("client_credentials");
    expect(f.captured.request.body.get("client_secret")).toBe("client-secret");
    expect(result.message).toMatch(/mailbox permissions were not tested/);
  });
  test.each(["Office365"])("%s handles invalid API results and network failures", async (name) => {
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
