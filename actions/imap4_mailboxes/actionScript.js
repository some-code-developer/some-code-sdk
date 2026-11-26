const Imap = require("node-imap");
actionParameters.ExecutionResult = SUCCESS;
let imap;
function call(method, ...args) {
  return new Promise((resolve, reject) => imap[method](...args, (error, value) => (error ? reject(error) : resolve(value))));
}
try {
  actionParameters.boxes = [];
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
        const boxes = await call("getBoxes");
        const result = [];
        function collect(boxes, prefix = "") {
          for (const [name, box] of Object.entries(boxes || {})) {
            const selectable = !(box.attribs || []).some((flag) => String(flag).replace(/^\\/, "").toUpperCase() === "NOSELECT");
            if (selectable) result.push(prefix + name);
            if (box.children) collect(box.children, prefix + name + (box.delimiter || "/"));
          }
        }
        collect(boxes);
        actionParameters.boxes = result;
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
