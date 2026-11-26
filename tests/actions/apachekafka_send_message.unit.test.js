describe("apachekafka_send_message", () => {
  const suiteFixture = require("../helpers/service_action_fixtures");
  const { run } = suiteFixture;

  test("Kafka disconnects after a failed send", async () => {
    const producer = {
      connect: async () => {},
      send: async () => {
        throw new Error("Send failed");
      },
      disconnect: jest.fn(async () => {}),
    };
    const Kafka = function () {
      this.producer = () => producer;
    };
    const { result } = await run(
      "apachekafka_send_message",
      {
        connection: {
          host: "test",
          port: 9092,
        },
        topic: "topic",
        message: "body",
      },
      {
        modules: {
          kafkajs: {
            Kafka,
            logLevel: {
              NOTHING: 0,
            },
          },
        },
      },
    );
    expect(result).toBe("ERROR");
    expect(producer.disconnect).toHaveBeenCalledTimes(1);
  });
});
