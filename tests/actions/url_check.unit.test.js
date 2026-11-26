describe("url_check", () => {
  const suiteFixture = require("../helpers/local_action_fixtures");
  const { run, Response } = suiteFixture;

  test.each([200, 204, 299, 404])("url_check accepts all successful statuses: %s", async (status) => {
    const result = await run(
      "url_check",
      {
        url: "https://example.test",
      },
      {
        modules: {
          "node-fetch": async () =>
            new Response(null, {
              status,
            }),
        },
      },
    );
    expect(result.result).toBe(status < 300 ? "SUCCESS" : "ERROR");
    expect(result.parameters).not.toHaveProperty("responseHeaders");
  });
});
