describe("imap4_mailboxes", () => {
  const suiteFixture = require("../helpers/service_action_fixtures");
  const { imap } = suiteFixture;

  test("mailbox listing handles selectable parents and NoSelect flags", async () => {
    const { result, parameters, client } = await imap("imap4_mailboxes");
    expect(result).toBe("SUCCESS");
    expect(parameters.boxes).toEqual(["Parent", "Parent/Child", "Hidden/Nested"]);
    expect(client.config.tls).toBe(false);
    expect(client.config.tlsOptions?.rejectUnauthorized).not.toBe(false);
    expect(client.end).toHaveBeenCalledTimes(1);
  });
  test.each(["imap4_mailboxes"])("%s handles callback errors and disconnects", async (action) => {
    for (const scenario of [
      {
        error: true,
      },
      {
        disconnected: true,
      },
    ]) {
      const { result, client } = await imap(action, scenario);
      expect(result).toBe("ERROR");
      expect(client.end).toHaveBeenCalledTimes(1);
    }
  });
});
