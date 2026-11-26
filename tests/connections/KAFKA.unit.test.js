describe("KAFKA", () => {
  const suiteFixture = require("../helpers/connection_validation_fixtures");
  const { fixture, execute, ERROR, SUCCESS } = suiteFixture;

  describe.each(["KAFKA"])("%s validator", (name) => {
    test.each([false, true])("returns a structured result: failed=%s", async (failed) => {
      const { parameters, modules } = fixture(name, {
        failed,
      });
      const result = await execute(name, parameters, modules);
      expect(result.status).toBe(failed ? ERROR : SUCCESS);
      expect(typeof result.message).toBe("string");
    });
  });
  test.each(["KAFKA"])("%s rejects invalid ports before connecting", async (name) => {
    const f = fixture(name);
    f.parameters.port = 0;
    expect((await execute(name, f.parameters, f.modules)).status).toBe(ERROR);
    expect(f.captured.config).toBeUndefined();
  });
  test.each(["KAFKA"])("%s cleans up after authentication failure", async (name) => {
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
