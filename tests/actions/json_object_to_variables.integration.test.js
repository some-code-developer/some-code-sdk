const { execute, SUCCESS } = require("../helpers/integration");
test("executes json_object_to_variables with real dependencies and propagates outputs", async () => {
  const parameters = { json: '{"count": 0, "enabled": false, "nested": {"name": "caf\\u00e9"}}' };
  const variables = {};
  expect(await execute("json_object_to_variables", parameters, variables)).toBe(SUCCESS);
  expect(variables).toEqual({ count: 0, enabled: false, nested: { name: "café" } });
});
