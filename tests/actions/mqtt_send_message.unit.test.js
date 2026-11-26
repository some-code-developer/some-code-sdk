describe("mqtt_send_message", () => {
  const suiteFixture = require("../helpers/service_action_fixtures");
  const { EventEmitter, run, deferred } = suiteFixture;

  test.each([false, true])("MQTT authenticates, awaits publication, and cleans up: failed=%s", async (failed) => {
    const clients = [];
    const configs = [];
    const mqtt = {
      connect(url, config) {
        configs.push(config);
        const client = new EventEmitter();
        client.publishAsync = jest.fn(async () => {
          if (failed) throw new Error("Publish failed");
        });
        client.end = jest.fn();
        clients.push(client);
        setImmediate(() => client.emit("connect"));
        return client;
      },
    };
    for (let i = 0; i < 2; i++) {
      const { result } = await run(
        "mqtt_send_message",
        {
          connection: {
            protocol: "mqtt://",
            host: "test",
            port: 1883,
            user: "username",
            password: "password",
          },
          topic: "topic",
          message: "message",
        },
        {
          modules: {
            mqtt,
          },
        },
      );
      expect(result).toBe(failed ? "ERROR" : "SUCCESS");
      expect(clients[i].end).toHaveBeenCalled();
      expect(clients[i].publishAsync).toHaveBeenCalledWith("topic", "message", {
        qos: 1,
        retain: false,
      });
    }
    expect(configs[0].username).toBe("username");
    expect(configs[0].clientId).not.toBe(configs[1].clientId);
  });
  test.each(["mqtt_send_message"])("%s reports premature disconnection", async (action) => {
    const client = new EventEmitter();
    client.end = jest.fn();
    client.disconnect = jest.fn();
    const connect = () => {
      setImmediate(() => client.emit("close"));
      return client;
    };
    const modules =
      action === "mqtt_send_message"
        ? {
            mqtt: {
              connect,
            },
          }
        : {
            amqp: {
              createConnection: connect,
            },
          };
    expect(
      (
        await run(
          action,
          {
            connection: {},
          },
          {
            modules,
          },
        )
      ).result,
    ).toBe("ERROR");
  });
  test("MQTT does not complete or disconnect before publication is acknowledged", async () => {
    const publishing = deferred();
    const started = deferred();
    const client = new EventEmitter();
    client.publishAsync = jest.fn(() => {
      started.resolve();
      return publishing.promise;
    });
    client.end = jest.fn();
    const mqtt = {
      connect() {
        setImmediate(() => client.emit("connect"));
        return client;
      },
    };
    let settled = false;
    const execution = run(
      "mqtt_send_message",
      {
        connection: {
          protocol: "mqtt://",
          host: "broker.test",
          port: 1883,
          user: "user",
          password: "secret",
        },
        topic: "topic",
        message: "message",
      },
      {
        modules: {
          mqtt,
        },
      },
    ).then((value) => {
      settled = true;
      return value;
    });
    await started.promise;
    await new Promise((resolve) => setImmediate(resolve));
    expect(settled).toBe(false);
    expect(client.end).not.toHaveBeenCalled();
    publishing.resolve();
    expect((await execution).result).toBe("SUCCESS");
    expect(client.end).toHaveBeenCalledTimes(1);
  });
});
