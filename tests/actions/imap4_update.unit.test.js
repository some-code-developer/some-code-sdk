describe("imap4_update", () => {
  const suiteFixture = require("../helpers/service_action_fixtures");
  const { imap } = suiteFixture;

  test.each(["imap4_update"])("%s handles callback errors and disconnects", async (action) => {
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
  test.each([false, true])("IMAP update expunges only selected UIDs when supported: UIDPLUS=%s", async (uidplus) => {
    const { result, client } = await imap(
      "imap4_update",
      {
        uidplus,
      },
      {
        action: "DM",
      },
    );
    expect(result).toBe("SUCCESS");
    expect(client.operations).toEqual([
      {
        uid: 42,
        flags: ["\\Deleted"],
      },
      ...(uidplus
        ? [
            {
              expunge: 42,
            },
          ]
        : []),
    ]);
  });
  test("IMAP update validates action and UID before connecting", async () => {
    expect(
      (
        await imap(
          "imap4_update",
          {},
          {
            action: "invalid",
          },
        )
      ).result,
    ).toBe("ERROR");
    expect(
      (
        await imap(
          "imap4_update",
          {},
          {
            uid: "",
          },
        )
      ).result,
    ).toBe("ERROR");
  });
});
