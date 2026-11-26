describe("rabbbitmq_send_message", () => {
  const suiteFixture = require("../helpers/service_action_fixtures");
  const { EventEmitter, run, deferred } = suiteFixture;

  test.each([false, true])("RabbitMQ awaits confirms and cleans up: failed=%s", async (failed) => {
    const client = new EventEmitter();
    client.disconnect = jest.fn();
    const exchange = new EventEmitter();
    exchange.publish = jest.fn((key, body, options, callback) => setImmediate(() => callback(failed, failed ? new Error("Nack") : undefined)));
    client.exchange = jest.fn((name, options) => {
      setImmediate(() => exchange.emit("open"));
      return exchange;
    });
    const amqp = {
      createConnection() {
        setImmediate(() => client.emit("ready"));
        return client;
      },
    };
    const { result } = await run(
      "rabbbitmq_send_message",
      {
        connection: {},
        routingKey: "queue",
        message: "message",
      },
      {
        modules: {
          amqp,
        },
      },
    );
    expect(result).toBe(failed ? "ERROR" : "SUCCESS");
    expect(client.exchange).toHaveBeenCalledWith("", {
      confirm: true,
    });
    expect(exchange.publish.mock.calls[0][2]).toEqual({});
    expect(client.disconnect).toHaveBeenCalledTimes(1);
  });
  test.each(["rabbbitmq_send_message"])("%s reports premature disconnection", async (action) => {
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
  test.each([false, true])("RabbitMQ waits for broker confirmation before completing: rejected=%s", async (rejected) => {
    const started = deferred();
    const client = new EventEmitter();
    const exchange = new EventEmitter();
    let confirm;
    client.disconnect = jest.fn();
    exchange.publish = jest.fn((key, message, options, callback) => {
      confirm = callback;
      started.resolve();
    });
    client.exchange = () => {
      setImmediate(() => exchange.emit("open"));
      return exchange;
    };
    const amqp = {
      createConnection() {
        setImmediate(() => client.emit("ready"));
        return client;
      },
    };
    let settled = false;
    const execution = run(
      "rabbbitmq_send_message",
      {
        connection: {
          host: "broker.test",
          port: 5672,
          user: "user",
          password: "secret",
          vhost: "/",
        },
        routingKey: "queue",
        message: "message",
      },
      {
        modules: {
          amqp,
        },
      },
    ).then((value) => {
      settled = true;
      return value;
    });
    await started.promise;
    await new Promise((resolve) => setImmediate(resolve));
    expect(settled).toBe(false);
    expect(client.disconnect).not.toHaveBeenCalled();
    confirm(rejected, rejected ? new Error("Broker rejected publication") : undefined);
    const { result, parameters } = await execution;
    expect(result).toBe(rejected ? "ERROR" : "SUCCESS");
    if (rejected) expect(parameters.ExecutionMessage).toMatch(/rejected/i);
    expect(client.disconnect).toHaveBeenCalledTimes(1);
  });
});
