describe("Redis", () => {
  const suiteFixture = require("../helpers/connection_validation_fixtures");
  const { fixture, execute, ERROR, SUCCESS } = suiteFixture;

  describe.each(["Redis"])("%s validator", (name) => {
    test.each([false, true])("returns a structured result: failed=%s", async (failed) => {
      const { parameters, modules } = fixture(name, {
        failed,
      });
      const result = await execute(name, parameters, modules);
      expect(result.status).toBe(failed ? ERROR : SUCCESS);
      expect(typeof result.message).toBe("string");
    });
  });
  test("Redis uses default connection options and does not request arbitrary keys", async () => {
    const f = fixture("Redis");
    delete f.parameters.host;
    delete f.parameters.port;
    f.parameters.password = "p@ss/#word";
    const result = await execute("Redis", f.parameters, f.modules);
    expect(result.status).toBe(SUCCESS);
    expect(f.captured.config).toMatchObject({
      password: "p@ss/#word",
      socket: {
        host: "127.0.0.1",
        port: 6379,
        reconnectStrategy: false,
      },
    });
    expect(f.client.get).not.toHaveBeenCalled();
    expect(f.client.close).toHaveBeenCalledTimes(1);
  });
  test("Redis preserves ping errors and forcibly closes the client", async () => {
    const f = fixture("Redis", {
      pingFailed: true,
    });
    const result = await execute("Redis", f.parameters, f.modules);
    expect(result.status).toBe(ERROR);
    expect(result.message).toBe("Ping failed");
    expect(f.client.destroy).toHaveBeenCalledTimes(1);
  });
  test.each(["Redis"])("%s rejects invalid ports before connecting", async (name) => {
    const f = fixture(name);
    f.parameters.port = 0;
    expect((await execute(name, f.parameters, f.modules)).status).toBe(ERROR);
    expect(f.captured.config).toBeUndefined();
  });
  test("Redis destroys a client if graceful cleanup fails", async () => {
    const f = fixture("Redis");
    f.client.close = jest.fn(async () => {
      throw new Error("Close failed");
    });
    const result = await execute("Redis", f.parameters, f.modules);
    expect(result.status).toBe(ERROR);
    expect(result.message).toBe("Close failed");
    expect(f.client.destroy).toHaveBeenCalledTimes(1);
  });
});
