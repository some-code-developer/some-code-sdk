const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.resolve(__dirname, "../../actions/chatgpt/actionScript.js"), "utf8");
const properties = require("../../actions/chatgpt/properties.json");

async function execute(create) {
  const parameters = { connection: { password: "test-key" }, model: properties.find((p) => p.name === "model").default, prompt: "Hello" };
  const OpenAI = jest.fn().mockImplementation(() => ({ chat: { completions: { create } } }));
  const context = {
    require: () => ({ OpenAI }),
    actionParameters: parameters,
    SUCCESS: "SUCCESS",
    ERROR: "ERROR",
    stepExecutionInfo: {},
    logger: { error() {} },
  };
  const result = await vm.runInNewContext(`(async () => { ${source} })()`, context);
  return { parameters, result, OpenAI, stepExecutionInfo: context.stepExecutionInfo };
}

test("returns text in the Completion output declared by properties.json", async () => {
  const create = jest.fn().mockResolvedValue({ choices: [{ message: { content: "Hello back" } }] });
  const { parameters, result, OpenAI } = await execute(create);
  expect(result).toBe("SUCCESS");
  expect(parameters.Completion).toBe("Hello back");
  expect(parameters).not.toHaveProperty("completion");
  expect(OpenAI).toHaveBeenCalledWith({ apiKey: "test-key" });
  expect(create).toHaveBeenCalledWith({ model: parameters.model, messages: [{ role: "user", content: "Hello" }] });
  const declared = new Set(properties.map((property) => property.name));
  for (const [, name] of source.matchAll(/actionParameters\.(\w+)/g)) expect(declared.has(name)).toBe(true);
});

test.each([{ choices: [] }, { choices: [{ message: { content: null } }] }, {}])("reports missing text for %p", async (response) => {
  const { parameters, result } = await execute(jest.fn().mockResolvedValue(response));
  expect(result).toBe("ERROR");
  expect(parameters.ExecutionMessage).toBe("No text completion returned");
});

test("reports refusals", async () => {
  const { parameters, result } = await execute(
    jest.fn().mockResolvedValue({ choices: [{ message: { content: null, refusal: "Request refused" } }] }),
  );
  expect(result).toBe("ERROR");
  expect(parameters.ExecutionMessage).toBe("Request refused");
});

test("reports API failures", async () => {
  const { parameters, result, stepExecutionInfo } = await execute(jest.fn().mockRejectedValue(new Error("API unavailable")));
  expect(result).toBe("ERROR");
  expect(parameters.ExecutionMessage).toBe("API unavailable");
  expect(stepExecutionInfo.message).toBe("API unavailable");
});
