const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Response } = require("node-fetch");
const { Readable } = require("node:stream");
const vm = require("node:vm");

const source = fs.readFileSync(path.resolve(__dirname, "../../actions/http_request/actionScript.js"), "utf8");
const binary = Buffer.from([0, 128, 255, 10]);
let fetchMock;
let baseUrl;
let directory;

async function execute(parameters) {
  const context = {
    require: (id) => {
      if (id === "./utils") return { cleanPath: (file) => path.join(directory, file) };
      if (id === "node-fetch") return fetchMock;
      return require(id);
    },
    actionParameters: parameters,
    stepExecutionInfo: {},
    SUCCESS: "SUCCESS",
    ERROR: "ERROR",
    logger: { error() {} },
  };
  return vm.runInNewContext(`(async () => { ${source} })()`, context);
}

beforeAll(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "http-request-"));
  baseUrl = "http://example.test";
  fetchMock = async (input, options) => {
    const url = new URL(input);
    const headers = { "X-Test": "present" };
    if (url.pathname === "/binary") return new Response(Readable.from([binary]), { headers });
    if (url.pathname === "/text") return new Response("héllo 🌍\n", { headers });
    if (url.pathname === "/invalid-json") return new Response("not JSON", { headers });
    if (url.pathname === "/missing") return new Response("missing", { status: 404, statusText: "Not Found", headers });
    if (url.pathname === "/empty") return new Response(null, { status: 204, headers });
    return new Response(
      JSON.stringify({
        url: url.pathname + url.search,
        header: options.headers && options.headers["X-Custom"],
        body: options.body || "",
      }),
      { status: 201, headers },
    );
  };
});

afterAll(() => {
  if (directory) fs.rmSync(directory, { recursive: true, force: true });
});

test.each([{ "X-Custom": "sent" }, JSON.stringify({ "X-Custom": "sent" })])(
  "sends headers, body, and additional query parameters: %p",
  async (header) => {
    const parameters = {
      url: `${baseUrl}/json?existing=1#fragment`,
      method: "POST",
      addHeader: "true",
      header,
      addQuery: "true",
      query: "?added=two%20words",
      addBody: "true",
      body: "payload",
      responseType: "JSON",
    };
    expect(await execute(parameters)).toBe("SUCCESS");
    expect(JSON.parse(parameters.responseBody)).toEqual({ url: "/json?existing=1&added=two%20words", header: "sent", body: "payload" });
    expect(parameters.responseStatus).toBe(201);
    expect(JSON.parse(parameters.responseHeader)["x-test"]).toBe("present");
  },
);

test.each(["JSON", "TEXT", "BINARY"])("reads %s responses into memory and files", async (responseType) => {
  const endpoint = { JSON: "/json", TEXT: "/text", BINARY: "/binary" }[responseType];
  const parameters = { url: baseUrl + endpoint, responseType };
  expect(await execute(parameters)).toBe("SUCCESS");
  const expected = responseType === "BINARY" ? binary : Buffer.from(parameters.responseBody);
  if (responseType === "JSON") expect(JSON.parse(parameters.responseBody)).toEqual({ url: "/json", body: "" });
  if (responseType === "TEXT") expect(parameters.responseBody).toBe("héllo 🌍\n");
  if (responseType === "BINARY") expect(parameters.responseBody).toEqual(binary);
  parameters.responseFileSave = "true";
  parameters.responseFile = responseType;
  expect(await execute(parameters)).toBe("SUCCESS");
  expect(fs.readFileSync(path.join(directory, responseType))).toEqual(expected);
});

test("accepts an empty 204 text response", async () => {
  const parameters = { url: baseUrl + "/empty", responseType: "TEXT" };
  expect(await execute(parameters)).toBe("SUCCESS");
  expect(parameters.responseBody).toBe("");
});

test.each(["/missing", "/invalid-json"])("reports response errors for %s", async (endpoint) => {
  const parameters = { url: baseUrl + endpoint, responseType: "JSON" };
  expect(await execute(parameters)).toBe("ERROR");
  expect(parameters.ExecutionMessage).toBeTruthy();
});

test("reports file write failures", async () => {
  const parameters = { url: baseUrl + "/binary", responseType: "BINARY", responseFileSave: "true", responseFile: "missing/output" };
  expect(await execute(parameters)).toBe("ERROR");
  expect(parameters.ExecutionMessage).toMatch(/ENOENT/);
});

describe("http_request", () => {
  const suiteFixture = require("../helpers/local_action_fixtures");
  const { run, file, Response, fs } = suiteFixture;

  test("http_request accepts boolean checkboxes and awaits file saving", async () => {
    let request;
    const { result } = await run(
      "http_request",
      {
        url: "https://example.test/path?old=1",
        method: "POST",
        addQuery: true,
        query: "new=2",
        addHeader: true,
        header: '{"X-Test":"yes"}',
        addBody: true,
        body: "payload",
        responseFileSave: true,
        responseFile: file("response"),
        responseType: "TEXT",
      },
      {
        modules: {
          "node-fetch": async (url, options) => {
            request = {
              url,
              ...options,
            };
            return new Response("response text");
          },
        },
      },
    );
    expect(result).toBe("SUCCESS");
    expect(request.url).toBe("https://example.test/path?old=1&new=2");
    expect(request.headers["X-Test"]).toBe("yes");
    expect(request.body).toBe("payload");
    expect(fs.readFileSync(file("response"), "utf8")).toBe("response text");
  });
});
