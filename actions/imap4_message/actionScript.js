const Imap = require("node-imap");
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { Buffer } = require("node:buffer");
const { cleanPath } = require("./utils");

actionParameters.ExecutionResult = SUCCESS;

function isChecked(value) {
  return value === true || value === "true" || value === 1 || value === "1";
}

function checkRegExpr(enabled, expression) {
  if (!isChecked(enabled)) return () => true;
  const regex = new RegExp(expression);
  return (value) => regex.test(value);
}

function attachmentName(part) {
  return part.disposition?.params?.filename || part.params?.filename || part.params?.name || "";
}

function findAttachmentParts(struct, attachments = []) {
  for (const part of struct || []) {
    if (Array.isArray(part)) findAttachmentParts(part, attachments);
    else if (part && ["INLINE", "ATTACHMENT"].includes(String(part.disposition?.type).toUpperCase())) attachments.push(part);
  }
  return attachments;
}

function attachmentPath(directory, filename) {
  if (
    typeof filename !== "string" ||
    !filename ||
    filename === "." ||
    filename === ".." ||
    /[\\/\x00]/.test(filename) ||
    path.win32.isAbsolute(filename)
  )
    throw new Error(`Invalid attachment filename: ${filename}`);
  const file = path.resolve(directory, filename);
  if (path.dirname(file) !== path.resolve(directory)) throw new Error(`Invalid attachment filename: ${filename}`);
  return file;
}

function createDecoder(encoding) {
  const type = String(encoding || "7BIT").toUpperCase();
  if (["7BIT", "8BIT", "BINARY"].includes(type)) return null;
  if (!["BASE64", "QUOTED-PRINTABLE"].includes(type)) throw new Error(`Unsupported attachment encoding: ${encoding}`);
  let remainder = "";
  function decode(data) {
    if (type === "BASE64") return Buffer.from(data, "base64");
    return Buffer.from(
      data.replace(/=\r?\n/g, "").replace(/=([\da-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))),
      "latin1",
    );
  }
  return new Transform({
    transform(chunk, encoding, callback) {
      let data = remainder + chunk.toString("latin1");
      let completeLength;
      if (type === "BASE64") {
        data = data.replace(/\s/g, "");
        completeLength = data.length - (data.length % 4);
      } else {
        const lastEquals = data.lastIndexOf("=");
        completeLength = lastEquals >= 0 && data.length - lastEquals < 3 ? lastEquals : data.length;
      }
      remainder = data.slice(completeLength);
      callback(null, decode(data.slice(0, completeLength)));
    },
    flush(callback) {
      callback(null, decode(remainder));
    },
  });
}

function callImap(imap, method, ...args) {
  return new Promise((resolve, reject) => {
    imap[method](...args, (error, result) => (error ? reject(error) : resolve(result)));
  });
}

// Register attributes and body listeners together; either event may arrive first.
function fetchMessages(imap, uids, bodies, readBody, activeStreams) {
  return new Promise((resolve, reject) => {
    const messages = [];
    const request = imap.fetch(uids, { bodies, struct: true });
    request.once("error", reject);
    request.on("message", (message, seq) => {
      const pending = new Promise((resolveMessage, rejectMessage) => {
        let attributes;
        const bodyTasks = [];
        message.on("attributes", (value) => {
          attributes = value;
        });
        message.once("error", rejectMessage);
        message.on("body", (stream, info) => {
          activeStreams.add(stream);
          stream.once("close", () => activeStreams.delete(stream));
          stream.once("error", rejectMessage);
          try {
            const task = Promise.resolve(readBody(stream, info));
            task.catch(rejectMessage);
            bodyTasks.push(task);
          } catch (error) {
            rejectMessage(error);
          }
        });
        message.once("end", () => {
          if (!bodyTasks.length) return rejectMessage(new Error("Message body is missing"));
          Promise.all(bodyTasks).then((values) => resolveMessage({ attributes, seq, bodies: values }), rejectMessage);
        });
      });
      pending.catch(reject);
      messages.push(pending);
    });
    request.once("end", () => {
      if (!messages.length) return reject(new Error("Fetch returned no messages"));
      Promise.all(messages).then(resolve, reject);
    });
  });
}

async function readHeader(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

async function processMessages(imap, activeStreams, filters) {
  await callImap(imap, "openBox", actionParameters.box, false);
  let uids = await callImap(imap, "search", [actionParameters.what]);
  if (!uids.length) throw new Error("Nothing to fetch");
  if (isChecked(actionParameters.checkMaxMessages)) uids = uids.slice(0, Number(actionParameters.maxMessages));
  const messages = await fetchMessages(
    imap,
    uids,
    ["HEADER.FIELDS (FROM TO SUBJECT DATE)", "TEXT"],
    async (stream, info) => ({
      section: String(info.which).toUpperCase(),
      text: await readHeader(stream),
    }),
    activeStreams,
  );

  for (const message of messages) {
    const attrs = message.attributes;
    if (attrs?.uid == null) throw new Error("Message UID is missing");
    const header = message.bodies.find((value) => value.section.startsWith("HEADER"));
    const text = message.bodies.find((value) => value.section === "TEXT");
    if (!header || !text) throw new Error("Message header or text section is missing");
    const body = text.text;
    const headers = Imap.parseHeader(header.text);
    const recipient = (headers.to || []).toString();
    const sender = (headers.from || []).toString();
    const subject = (headers.subject || []).toString();
    const date = (headers.date || []).toString();
    const attachments = findAttachmentParts(attrs.struct);
    if (
      !filters.sender(sender) ||
      !filters.subject(subject) ||
      !filters.recipient(recipient) ||
      (isChecked(actionParameters.checkAttachment) && !attachments.some((part) => filters.attachment(attachmentName(part))))
    )
      continue;

    const messageId = crypto.randomUUID();
    actionParameters.messageId = messageId;
    actionParameters.seq = message.seq;
    actionParameters.uid = attrs.uid;
    actionParameters.recipient = recipient;
    actionParameters.sender = sender;
    actionParameters.subject = subject;
    actionParameters.date = date;
    actionParameters.body = body;
    actionParameters.attachmentsCount = attachments.length;

    if (isChecked(actionParameters.saveMessages)) {
      const directory = cleanPath(actionParameters.messageFolder);
      await fs.promises.mkdir(directory, { recursive: true });
      const file = path.resolve(directory, `msg-${messageId}.eml`);
      await fetchMessages(imap, attrs.uid, [""], (stream) => pipeline(stream, fs.createWriteStream(file, { flags: "wx" })), activeStreams);
    }
    if (isChecked(actionParameters.saveAttachments)) {
      for (const attachment of attachments) {
        const filename = attachmentName(attachment);
        if (!filename || !filters.saveAttachment(filename)) continue;
        if (!attachment.partID) throw new Error(`Attachment part ID is missing: ${filename}`);
        const directory = path.resolve(cleanPath(actionParameters.attachmentFolder), messageId);
        const file = attachmentPath(directory, filename);
        const decoder = createDecoder(attachment.encoding);
        await fs.promises.mkdir(directory, { recursive: true });
        await fetchMessages(
          imap,
          attrs.uid,
          [attachment.partID],
          (stream) => {
            const output = fs.createWriteStream(file, { flags: "wx" });
            return decoder ? pipeline(stream, decoder, output) : pipeline(stream, output);
          },
          activeStreams,
        );
      }
    }
    // Apply destructive actions only after all files for this message are saved.
    if (actionParameters.action === "MAR") await callImap(imap, "addFlags", attrs.uid, ["\\Seen"]);
    else if (actionParameters.action === "DM") {
      await callImap(imap, "addFlags", attrs.uid, ["\\Deleted"]);
      if (typeof imap.serverSupports === "function" && imap.serverSupports("UIDPLUS")) await callImap(imap, "expunge", attrs.uid);
    } else if (actionParameters.action === "MTF") await callImap(imap, "move", attrs.uid, actionParameters.actionBox);
  }
  await callImap(imap, "closeBox", false);
}

async function getMessage(filters) {
  const activeStreams = new Set();
  const imap = new Imap({
    user: actionParameters.connection.user,
    password: actionParameters.connection.password,
    host: actionParameters.connection.host,
    port: actionParameters.connection.port,
    tls: isChecked(actionParameters.connection.usetls),
    autotls: "always",
    authTimeout: 3000,
  });
  try {
    await new Promise((resolve, reject) => {
      imap.on("error", reject);
      imap.once("end", () => reject(new Error("IMAP connection ended before processing completed")));
      imap.once("close", () => reject(new Error("IMAP connection closed before processing completed")));
      imap.once("ready", () => {
        processMessages(imap, activeStreams, filters).then(resolve, reject);
      });
      imap.connect();
    });
  } finally {
    for (const stream of activeStreams) stream.destroy();
    imap.end();
  }
}

try {
  if (
    isChecked(actionParameters.checkMaxMessages) &&
    (!Number.isSafeInteger(Number(actionParameters.maxMessages)) || Number(actionParameters.maxMessages) < 1)
  )
    throw new Error("Max Messages must be a positive integer");
  if (!["DN", "MAR", "DM", "MTF"].includes(actionParameters.action || "DN")) throw new Error("Invalid completion action");
  const filters = {
    sender: checkRegExpr(actionParameters.checkSender, actionParameters.senderRegx),
    subject: checkRegExpr(actionParameters.checkSubject, actionParameters.subjectRegx),
    recipient: checkRegExpr(actionParameters.checkRecipient, actionParameters.recipientRegx),
    attachment: checkRegExpr(actionParameters.checkAttachment, actionParameters.attachmentRegx),
    saveAttachment: checkRegExpr(actionParameters.saveAttachmentUseRegEx, actionParameters.saveAttachmentRegEx),
  };
  await getMessage(filters);
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
