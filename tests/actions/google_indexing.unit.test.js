describe("google_indexing", () => {
  const suiteFixture = require("../helpers/service_action_fixtures");
  const { Response, run } = suiteFixture;

  test("Google JWT uses the installed library's object constructor", async () => {
    const authorize = jest.fn(async () => ({
      access_token: "token",
    }));
    const JWT = jest.fn(function () {
      return {
        authorize,
      };
    });
    const fetch = jest.fn(async () => new Response('{"urlNotificationMetadata":{}}'));
    const { result } = await run(
      "google_indexing",
      {
        connection: {
          email: "service@test",
          password: "line1\\nline2",
        },
        url: "https://example.test",
        type: "URL_UPDATED",
      },
      {
        modules: {
          googleapis: {
            google: {
              auth: {
                JWT,
              },
            },
          },
          "node-fetch": fetch,
        },
      },
    );
    expect(result).toBe("SUCCESS");
    expect(JWT).toHaveBeenCalledWith({
      email: "service@test",
      key: "line1\nline2",
      scopes: ["https://www.googleapis.com/auth/indexing"],
    });
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe("Bearer token");
  });
});
