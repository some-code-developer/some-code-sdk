describe("MQTT", () => {
  const suiteFixture = require("../helpers/connection_validation_fixtures");
  const { fixture, execute, ERROR, SUCCESS } = suiteFixture;

  describe.each(["MQTT"])("%s validator", (name) => {
    test.each([false, true])("returns a structured result: failed=%s", async (failed) => {
      const { parameters, modules } = fixture(name, {
        failed,
      });
      const result = await execute(name, parameters, modules);
      expect(result.status).toBe(failed ? ERROR : SUCCESS);
      expect(typeof result.message).toBe("string");
    });
  });
  test.each(["MQTT"])("%s validates authentication without publishing", async (name) => {
    const f = fixture(name);
    await execute(name, f.parameters, f.modules);
    if (name === "MQTT") {
      expect(f.captured.config.username).toBe("user");
      expect(f.captured.config.reconnectPeriod).toBe(0);
      expect(f.client.publish).not.toHaveBeenCalled();
      expect(f.client.endAsync).toHaveBeenCalledWith(true);
    } else {
      expect(f.captured.config.ssl.enabled).toBe(true);
      expect(f.client.exchange).not.toHaveBeenCalled();
      expect(f.client.disconnect).toHaveBeenCalledTimes(1);
    }
  });
  test.each(["MQTT"])("%s reports premature closure", async (name) => {
    const f = fixture(name, {
      closed: true,
    });
    expect((await execute(name, f.parameters, f.modules)).status).toBe(ERROR);
  });
  test.each(["MQTT"])("%s rejects invalid ports before connecting", async (name) => {
    const f = fixture(name);
    f.parameters.port = 0;
    expect((await execute(name, f.parameters, f.modules)).status).toBe(ERROR);
    expect(f.captured.config).toBeUndefined();
  });
  test.each(["MQTT"])("%s cleans up after authentication failure", async (name) => {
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
  test("MQTT validation awaits asynchronous cleanup", async () => {
    const f = fixture("MQTT");
    let complete;
    let started;
    const closing = new Promise((resolve) => {
      complete = resolve;
    });
    const entered = new Promise((resolve) => {
      started = resolve;
    });
    f.client.endAsync = jest.fn(() => {
      started();
      return closing;
    });
    let settled = false;
    const validation = execute("MQTT", f.parameters, f.modules).then((value) => {
      settled = true;
      return value;
    });
    await entered;
    await new Promise((resolve) => setImmediate(resolve));
    expect(settled).toBe(false);
    complete();
    expect((await validation).status).toBe(SUCCESS);
  });
});
