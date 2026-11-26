describe("telegram_send_file", () => {
  const suiteFixture = require("../helpers/telegram_send_fixtures");
  const { Request, contents, Response, execute } = suiteFixture;

  describe.each([["file", "sendDocument", "document"]])("telegram_send_%s", (kind, method, field) => {
    test("sends the correct request and file bytes", async () => {
      const fetchMock = jest.fn(async (url, options) => {
        expect(url).toBe(`https://api.telegram.org/bottest-token/${method}`);
        expect(options.method).toBe("POST");
        const request = new Request(url, options);
        if (field) {
          const contentType = request.headers.get("content-type");
          expect(contentType).toMatch(/^multipart\/form-data; boundary=/);
          const chunks = [];
          const body = await new Promise((resolve, reject) => {
            request.body.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
            request.body.on("error", reject);
            request.body.on("end", () => resolve(Buffer.concat(chunks)));
            request.body.resume();
          });
          expect(body.includes(contents)).toBe(true);
          expect(body.toString()).toContain(`name="${field}"; filename="upload.bin"`);
          expect(body.toString()).toContain('name="chat_id"\r\n\r\n123');
          expect(body.toString()).toContain("--" + contentType.split("boundary=")[1]);
        } else {
          expect(JSON.parse(await request.text())).toEqual({
            chat_id: 123,
            text: "Hello 🌍",
          });
        }
        return new Response(
          JSON.stringify({
            ok: true,
            result: {},
          }),
        );
      });
      expect((await execute(kind, fetchMock)).result).toBe("SUCCESS");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    test.each([200, 400])("reports Telegram errors with HTTP status %s", async (status) => {
      const fetchMock = jest.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: false,
            description: "Chat not found",
          }),
          {
            status,
          },
        ),
      );
      const { result, parameters } = await execute(kind, fetchMock);
      expect(result).toBe("ERROR");
      expect(parameters.ExecutionMessage).toBe("Chat not found");
    });
    test("reports network errors", async () => {
      const { result, parameters } = await execute(kind, jest.fn().mockRejectedValue(new Error("Network unavailable")));
      expect(result).toBe("ERROR");
      expect(parameters.ExecutionMessage).toBe("Network unavailable");
    });
    test("reports missing connections through action error outputs", async () => {
      const fetchMock = jest.fn();
      expect(
        (
          await execute(kind, fetchMock, {
            connection: undefined,
          })
        ).result,
      ).toBe("ERROR");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
  test.each([["file", "sendDocument", "document"]])("telegram_send_%s reports missing files before sending", async (kind) => {
    const fetchMock = jest.fn();
    const { result, parameters } = await execute(kind, fetchMock, {
      file: "missing.bin",
    });
    expect(result).toBe("ERROR");
    expect(parameters.ExecutionMessage).toMatch(/ENOENT/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
