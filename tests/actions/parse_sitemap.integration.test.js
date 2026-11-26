const { execute, SUCCESS } = require("../helpers/integration");
test("executes parse_sitemap with real dependencies and propagates outputs", async () => {
  const parameters = {
    sitemap:
      "<urlset><url><loc>https://example.test/a</loc></url><url><loc>https://example.test/a</loc></url><url><loc>https://example.test/b</loc></url></urlset>",
  };
  const variables = {};
  expect(await execute("parse_sitemap", parameters, variables)).toBe(SUCCESS);
  expect(parameters.urls).toEqual(["https://example.test/a", "https://example.test/b"]);
});
