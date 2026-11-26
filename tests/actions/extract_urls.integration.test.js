const { execute, SUCCESS } = require("../helpers/integration");
test("executes extract_urls with real dependencies and propagates outputs", async () => {
  const parameters = { html: '<a href="/a">a</a><a href="/a">duplicate</a><a href="mailto:a@b.com">mail</a>', baseUrl: "https://example.test/base" };
  const variables = {};
  expect(await execute("extract_urls", parameters, variables)).toBe(SUCCESS);
  expect(parameters.urls).toEqual(["https://example.test/a"]);
});
