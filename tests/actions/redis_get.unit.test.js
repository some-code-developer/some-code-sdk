describe("redis_get", () => {
  const suiteFixture = require("../helpers/service_action_fixtures");
  const { EventEmitter, run } = suiteFixture;

  test.each(["redis_get"])("%s passes credentials without URL interpolation and closes clients", async (action) => {
    for (const failed of [false, true]) {
      const client = new EventEmitter();
      client.isOpen = false;
      client.connect = async () => {
        client.isOpen = true;
      };
      client.get = async () => {
        if (failed) throw new Error("Redis failed");
        return "value";
      };
      client.set = async () => {
        if (failed) throw new Error("Redis failed");
      };
      client.destroy = jest.fn(() => {
        client.isOpen = false;
      });
      const createClient = jest.fn(() => client);
      const { result, parameters } = await run(
        action,
        {
          connection: {
            host: "test",
            username: "user",
            password: "p@ss/#word",
          },
          key: "key",
          value: "value",
        },
        {
          modules: {
            redis: {
              createClient,
            },
          },
        },
      );
      expect(result).toBe(failed ? "ERROR" : "SUCCESS");
      expect(createClient.mock.calls[0][0]).toMatchObject({
        username: "user",
        password: "p@ss/#word",
        socket: {
          port: 6379,
          reconnectStrategy: false,
        },
      });
      expect(client.destroy).toHaveBeenCalledTimes(1);
      if (!failed && action === "redis_get") expect(parameters.value).toBe("value");
    }
  });
});
