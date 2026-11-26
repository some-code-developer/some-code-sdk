describe("extract_urls", () => {
  const suiteFixture = require("../helpers/local_action_fixtures");
  const { run } = suiteFixture;

  test("extract_urls resolves relative links and filters invalid or non-web URLs", async () => {
    const html =
      '<a href="page.html">a</a><a href="/root">b</a><a href="//cdn.test/a">c</a><a href="page.html">duplicate</a><a href="mailto:a@test">mail</a><a href="javascript:void(0)">js</a>';
    const { result, parameters } = await run("extract_urls", {
      html,
      baseUrl: "https://example.test/dir/",
    });
    expect(result).toBe("SUCCESS");
    expect(parameters.urls).toEqual(["https://example.test/dir/page.html", "https://example.test/root", "https://cdn.test/a"]);
  });
});
