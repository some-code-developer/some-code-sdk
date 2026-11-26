describe("FTP", () => {
  const suiteFixture = require("../helpers/connection_validation_fixtures");
  const { fixture, execute, ERROR, SUCCESS } = suiteFixture;

  describe.each(["FTP"])("%s validator", (name) => {
    test.each([false, true])("returns a structured result: failed=%s", async (failed) => {
      const { parameters, modules } = fixture(name, {
        failed,
      });
      const result = await execute(name, parameters, modules);
      expect(result.status).toBe(failed ? ERROR : SUCCESS);
      expect(typeof result.message).toBe("string");
    });
  });
  test.each(["FTP"])("%s normalizes string and boolean TLS settings", async (name) => {
    for (const value of [true, "true", false, "false"]) {
      const f = fixture(name);
      f.parameters[name === "FTP" ? "secure" : "usetls"] = value;
      expect((await execute(name, f.parameters, f.modules)).status).toBe(SUCCESS);
      expect(f.captured.config.secure).toBe(value === true || value === "true");
      expect(f.client.close).toHaveBeenCalledTimes(1);
    }
  });
  test.each(["FTP"])("%s rejects invalid ports before connecting", async (name) => {
    const f = fixture(name);
    f.parameters.port = 0;
    expect((await execute(name, f.parameters, f.modules)).status).toBe(ERROR);
    expect(f.captured.config).toBeUndefined();
  });
  test("FTP cleanup failure does not replace the original authentication failure", async () => {
    const f = fixture("FTP", {
      failed: true,
    });
    f.client.close = jest.fn(() => {
      throw new Error("Close failed");
    });
    const result = await execute("FTP", f.parameters, f.modules);
    expect(result.status).toBe(ERROR);
    expect(result.message).toBe("Authentication failed");
  });
  test.each(["FTP"])("%s cleans up after authentication failure", async (name) => {
    const f = fixture(name, {
      failed: true,
    });
    const result = await execute(name, f.parameters, f.modules);
    expect(result.status).toBe(ERROR);
    expect(result.message).toBe("Authentication failed");
    const cleanup = {
      FTP: f.client.close,
      SMTP: f.client.close,
      IMAP4: f.client.end,
      MQTT: f.client.endAsync,
      KAFKA: f.client.disconnect,
      RabbitMQ: f.client.socket?.destroy,
    }[name];
    expect(cleanup).toHaveBeenCalledTimes(1);
  });
});
