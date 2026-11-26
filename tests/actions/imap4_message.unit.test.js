const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { EventEmitter } = require("node:events");
const { Readable } = require("node:stream");
const RealImap = require("node-imap");

const source = fs.readFileSync(path.resolve(__dirname, "../../actions/imap4_message/actionScript.js"), "utf8");
const properties = require("../../actions/imap4_message/properties.json");
const header = "From: sender@example.com\r\nTo: recipient@example.com\r\nSubject: Test\r\nDate: Wed, 25 Nov 2026 09:00:00 +0000\r\n\r\n";
const rawMessage = header + "Message content";
const attachmentBytes = Buffer.from([0, 128, 255, 10]);
let directory;

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "imap-message-"));
});
afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

async function execute(overrides = {}, scenario = {}) {
  let client;
  const fetches = [];
  const updates = [];
  const streams = [];
  const attachment = scenario.attachment || {
    partID: "2",
    encoding: "BASE64",
    disposition: { type: "ATTACHMENT", params: { filename: "data.bin" } },
  };
  const rows = scenario.rows || [{ uid: 42, struct: scenario.withAttachment ? [[attachment]] : undefined }];
  class Imap extends EventEmitter {
    static parseHeader = RealImap.parseHeader;
    constructor(options) {
      super();
      this.options = options;
      this.ended = false;
      client = this;
    }
    connect() {
      setImmediate(() => this.emit(scenario.connectError ? "error" : "ready", scenario.connectError));
    }
    end() {
      this.ended = true;
    }
    openBox(box, readOnly, callback) {
      callback(scenario.openError, {});
    }
    search(criteria, callback) {
      callback(scenario.searchError, scenario.empty ? [] : rows.map((row) => row.uid));
    }
    fetch(uids, options) {
      const request = new EventEmitter();
      const type = options.bodies[0].startsWith("HEADER") ? "header" : options.bodies[0] === "" ? "message" : "attachment";
      fetches.push({ type, uids });
      setImmediate(() => {
        if (scenario.disconnect) return this.emit("close");
        if (scenario.fetchError === type) return request.emit("error", new Error("Fetch failed"));
        if (scenario.noFetchMessages) return request.emit("end");
        const selected = Array.isArray(uids) ? rows.filter((row) => uids.includes(row.uid)) : rows.filter((row) => row.uid === uids);
        for (const [index, attrs] of selected.entries()) {
          const message = new EventEmitter();
          request.emit("message", message, index + 7);
          if (scenario.attributesFirst) message.emit("attributes", attrs);
          if (!scenario.noBody) {
            for (const section of options.bodies) {
              const content =
                type === "header"
                  ? section === "TEXT"
                    ? "Message content"
                    : scenario.header ?? header
                  : type === "message"
                    ? rawMessage
                    : scenario.encoded ?? attachmentBytes.toString("base64");
              const bytes = Buffer.from(content);
              const stream = Readable.from(
                (async function* () {
                  for (const byte of bytes) {
                    if (scenario.slow) await new Promise((resolve) => setImmediate(resolve));
                    if (scenario.streamError === type) throw new Error("Stream failed");
                    yield Buffer.from([byte]);
                  }
                })(),
              );
              streams.push(stream);
              message.emit("body", stream, { which: section });
            }
          }
          if (!scenario.attributesFirst && !scenario.noAttributes) message.emit("attributes", attrs);
          message.emit("end");
        }
        request.emit("end");
      });
      return request;
    }
    addFlags(uid, flags, callback) {
      if (scenario.onUpdate) scenario.onUpdate();
      setImmediate(() => {
        updates.push({ uid, flags });
        callback(scenario.updateError);
      });
    }
    move(uid, box, callback) {
      setImmediate(() => {
        updates.push({ uid, box });
        callback(scenario.updateError);
      });
    }
    serverSupports(capability) {
      return capability === "UIDPLUS" && scenario.uidplus === true;
    }
    expunge(uid, callback) {
      this.expunged = uid;
      callback();
    }
    closeBox(shouldExpunge, callback) {
      expect(shouldExpunge).toBe(false);
      this.closed = true;
      callback(scenario.closeError);
    }
  }
  const parameters = { connection: { user: "test", password: "secret", usetls: true }, box: "INBOX", what: "ALL", action: "DN", ...overrides };
  const context = {
    require(id) {
      if (id === "node-imap") return Imap;
      if (id === "./utils") return { cleanPath: (file) => path.join(directory, file) };
      return require(id);
    },
    actionParameters: parameters,
    stepExecutionInfo: {},
    SUCCESS: "SUCCESS",
    ERROR: "ERROR",
    logger: { error() {}, debug() {} },
  };
  const result = await vm.runInNewContext(`(async () => { ${source} })()`, context);
  return { result, parameters, client, fetches, updates, streams };
}

test.each([true, false])("handles attributesFirst=%s and late body completion", async (attributesFirst) => {
  const { result, parameters, client } = await execute({}, { attributesFirst, slow: true });
  expect(result).toBe("SUCCESS");
  expect(parameters.sender).toBe("sender@example.com");
  expect(parameters.subject).toBe("Test");
  expect(parameters.body).toBe("Message content");
  expect(parameters.uid).toBe(42);
  expect(parameters.seq).toBe(7);
  expect(client.closed).toBe(true);
  expect(client.ended).toBe(true);
  expect(client.options.tlsOptions?.rejectUnauthorized).not.toBe(false);
});

test("handles missing headers and structure", async () => {
  const { result, parameters } = await execute({}, { header: "\r\n" });
  expect(result).toBe("SUCCESS");
  expect(parameters.sender).toBe("");
  expect(parameters.recipient).toBe("");
  expect(parameters.subject).toBe("");
  expect(parameters.date).toBe("");
  expect(parameters.attachmentsCount).toBe(0);
});

test("saves full messages and decoded attachments before updating the message", async () => {
  const { result, parameters, updates } = await execute(
    {
      saveMessages: true,
      messageFolder: "messages/nested",
      saveAttachments: true,
      attachmentFolder: "attachments",
      action: "MAR",
    },
    {
      withAttachment: true,
      slow: true,
      onUpdate() {
        const messageFile = fs.readdirSync(path.join(directory, "messages/nested"))[0];
        expect(fs.readFileSync(path.join(directory, "messages/nested", messageFile), "utf8")).toBe(rawMessage);
        const id = fs.readdirSync(path.join(directory, "attachments"))[0];
        expect(fs.readFileSync(path.join(directory, "attachments", id, "data.bin"))).toEqual(attachmentBytes);
      },
    },
  );
  expect(result).toBe("SUCCESS");
  expect(parameters.attachmentsCount).toBe(1);
  expect(updates).toEqual([{ uid: 42, flags: ["\\Seen"] }]);
});

test.each([
  ["BASE64", "aMOpbGxv\r\nIPCfjI0=", "héllo 🌍"],
  ["QUOTED-PRINTABLE", "h=C3=A9llo=\r\n=20=F0=9F=8C=8D", "héllo 🌍"],
  ["7BIT", "plain text", "plain text"],
])("decodes %s across one-byte chunks", async (encoding, encoded, expected) => {
  const attachment = { partID: "2", encoding, params: { name: "text.txt" }, disposition: { type: "inline" } };
  const { result, parameters } = await execute({ saveAttachments: "true", attachmentFolder: "files" }, { withAttachment: true, attachment, encoded });
  expect(result).toBe("SUCCESS");
  expect(fs.readFileSync(path.join(directory, "files", parameters.messageId, "text.txt"), "utf8")).toBe(expected);
});

test.each(["../escape", "/tmp/escape", "..\\escape", "C:\\escape", "..", "bad\x00name"])(
  "rejects unsafe filename %p before modifying messages",
  async (filename) => {
    const attachment = { partID: "2", encoding: "BASE64", disposition: { type: "ATTACHMENT", params: { filename } } };
    const { result, parameters, updates } = await execute(
      { saveAttachments: true, attachmentFolder: "files", action: "DM" },
      { withAttachment: true, attachment },
    );
    expect(result).toBe("ERROR");
    expect(parameters.ExecutionMessage).toMatch(/Invalid attachment filename/);
    expect(updates).toEqual([]);
  },
);

test("filters using disposition filename and applies the save filter", async () => {
  const { result, parameters, fetches } = await execute(
    {
      checkAttachment: true,
      attachmentRegx: "\\.bin$",
      saveAttachments: true,
      attachmentFolder: "files",
      saveAttachmentUseRegEx: "true",
      saveAttachmentRegEx: "\\.txt$",
    },
    { withAttachment: true },
  );
  expect(result).toBe("SUCCESS");
  expect(parameters.uid).toBe(42);
  expect(fetches.map((fetch) => fetch.type)).toEqual(["header"]);
});

test("rejects messages with no attachments when an attachment filter is enabled", async () => {
  const { result, parameters, updates } = await execute({ checkAttachment: "true", attachmentRegx: ".", action: "MAR" });
  expect(result).toBe("SUCCESS");
  expect(parameters.uid).toBeUndefined();
  expect(updates).toEqual([]);
});

test("honors the maximum message count", async () => {
  const { result, fetches } = await execute({ checkMaxMessages: true, maxMessages: "1" }, { rows: [{ uid: 42 }, { uid: 43 }] });
  expect(result).toBe("SUCCESS");
  expect(fetches[0].uids).toEqual([42]);
});

test.each([0, -1, 1.5, "invalid"])("rejects invalid maximum %p", async (maxMessages) => {
  const { result, client } = await execute({ checkMaxMessages: "true", maxMessages });
  expect(result).toBe("ERROR");
  expect(client).toBeUndefined();
});

test("returns an action error for invalid regexes before connecting", async () => {
  const { result, client } = await execute({ checkSender: "true", senderRegx: "[" });
  expect(result).toBe("ERROR");
  expect(client).toBeUndefined();
});

test.each([
  { connectError: new Error("Connection failed") },
  { openError: new Error("Open failed") },
  { searchError: new Error("Search failed") },
  { empty: true },
  { fetchError: "header" },
  { streamError: "header" },
  { noAttributes: true },
  { noBody: true },
  { noFetchMessages: true },
  { disconnect: true },
  { closeError: new Error("Close failed") },
])("reports protocol failures %p and disconnects", async (scenario) => {
  const { result, parameters, client } = await execute({}, scenario);
  expect(result).toBe("ERROR");
  expect(parameters.ExecutionMessage).toBeTruthy();
  expect(client.ended).toBe(true);
});

test.each(["message", "attachment"])("propagates %s fetch and stream failures", async (type) => {
  for (const errorKind of ["fetchError", "streamError"]) {
    const { result, updates } = await execute(
      {
        saveMessages: type === "message",
        messageFolder: "messages",
        saveAttachments: type === "attachment",
        attachmentFolder: "files",
        action: "MAR",
      },
      { withAttachment: true, [errorKind]: type },
    );
    expect(result).toBe("ERROR");
    expect(updates).toEqual([]);
    // Use a fresh output directory for each pass.
    fs.rmSync(path.join(directory, "messages"), { recursive: true, force: true });
  }
});

test.each(["MAR", "DM", "MTF"])("awaits completion action %s and propagates errors", async (action) => {
  const successful = await execute({ action, actionBox: "Archive" });
  expect(successful.result).toBe("SUCCESS");
  expect(successful.updates).toHaveLength(1);
  if (action === "MTF") expect(successful.updates[0].box).toBe("Archive");
  if (action === "DM") expect(successful.updates[0].flags).toEqual(["\\Deleted"]);
  const failed = await execute({ action }, { updateError: new Error("Update failed") });
  expect(failed.result).toBe("ERROR");
  expect(failed.parameters.ExecutionMessage).toBe("Update failed");
});

test("reports file-system errors before updating messages", async () => {
  fs.writeFileSync(path.join(directory, "not-a-directory"), "data");
  const { result, updates } = await execute({ saveMessages: true, messageFolder: "not-a-directory", action: "MAR" });
  expect(result).toBe("ERROR");
  expect(updates).toEqual([]);
});

test("uses only declared properties", () => {
  const declared = new Set(properties.map((property) => property.name));
  for (const [, name] of source.matchAll(/actionParameters\.(\w+)/g)) expect(declared.has(name)).toBe(true);
});

test.each(["DN", "DM"])("expunges only selected UIDs for deletion, never on %s without deletion", async (action) => {
  const { result, client } = await execute({ action }, { uidplus: true });
  expect(result).toBe("SUCCESS");
  expect(client.expunged).toBe(action === "DM" ? 42 : undefined);
});
