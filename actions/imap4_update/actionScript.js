const Imap = require("node-imap");
actionParameters.ExecutionResult = SUCCESS;
let imap;
function call(method, ...args) {
  return new Promise((resolve, reject) => imap[method](...args, (error, value) => (error ? reject(error) : resolve(value))));
}
try {
  if (!["MAR", "DM", "MTF"].includes(actionParameters.action)) throw new Error("Invalid completion action");
  if (actionParameters.uid == null || String(actionParameters.uid).trim() === "") throw new Error("Missing message UID");
  if (actionParameters.action === "MTF" && !actionParameters.actionBox) throw new Error("Missing destination mailbox");
  const connection = actionParameters.connection;
  imap = new Imap({
    user: connection.user,
    password: connection.password,
    host: connection.host,
    port: connection.port,
    tls: [true, "true", 1, "1"].includes(connection.usetls),
    autotls: "always",
    authTimeout: 3000,
  });
  await new Promise((resolve, reject) => {
    imap.on("error", reject);
    imap.once("end", () => reject(new Error("IMAP connection ended before processing completed")));
    imap.once("close", () => reject(new Error("IMAP connection closed before processing completed")));
    imap.once("ready", () => {
      (async () => {
        await call("openBox", actionParameters.box, false);
        if (actionParameters.action === "MAR") await call("addFlags", actionParameters.uid, ["\\Seen"]);
        else if (actionParameters.action === "DM") {
          await call("addFlags", actionParameters.uid, ["\\Deleted"]);
          if (imap.serverSupports("UIDPLUS")) await call("expunge", actionParameters.uid);
        } else await call("move", actionParameters.uid, actionParameters.actionBox);
        await call("closeBox", false);
      })().then(resolve, reject);
    });
    imap.connect();
  });
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
} finally {
  if (imap) imap.end();
}
return actionParameters.ExecutionResult;
