describe("IMAP4", () => {
  const suiteFixture = require("../helpers/connection_validation_fixtures");
  const { fixture, execute, ERROR, SUCCESS } = suiteFixture;

  describe.each(["IMAP4"])("%s validator", (name) => {
    test.each([false, true])("returns a structured result: failed=%s", async (failed) => {
      const { parameters, modules } = fixture(name, {
        failed,
      });
      const result = await execute(name, parameters, modules);
      expect(result.status).toBe(failed ? ERROR : SUCCESS);
      expect(typeof result.message).toBe("string");
    });
  });
  test("IMAP verifies certificates and closes after errors or premature disconnection", async () => {
    for (const options of [
      {},
      {
        failed: true,
      },
      {
        closed: true,
      },
    ]) {
      const f = fixture("IMAP4", options);
      const result = await execute("IMAP4", f.parameters, f.modules);
      expect(result.status).toBe(options.failed || options.closed ? ERROR : SUCCESS);
      expect(f.captured.config.tls).toBe(false);
      expect(f.captured.config.tlsOptions?.rejectUnauthorized).not.toBe(false);
      expect(f.client.end).toHaveBeenCalledTimes(1);
    }
  });
  test.each(["IMAP4"])("%s rejects invalid ports before connecting", async (name) => {
    const f = fixture(name);
    f.parameters.port = 0;
    expect((await execute(name, f.parameters, f.modules)).status).toBe(ERROR);
    expect(f.captured.config).toBeUndefined();
  });
  test.each(["IMAP4"])("%s cleans up after authentication failure", async (name) => {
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
