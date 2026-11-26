const { execute, SUCCESS } = require("../helpers/integration");
test("executes guid with real dependencies and propagates outputs", async () => {
  const parameters = {};
  const variables = {};
  expect(await execute("guid", parameters, variables)).toBe(SUCCESS);
  expect(parameters.guid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
