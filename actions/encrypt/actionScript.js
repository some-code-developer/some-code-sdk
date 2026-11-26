const crypto = require("node:crypto");
const fs = require("node:fs");
const { Buffer } = require("node:buffer");
const { cleanPath } = require("./utils");

actionParameters.ExecutionResult = SUCCESS;
try {
  if (typeof actionParameters.password !== "string" || !actionParameters.password) throw new Error("Missing password");
  const source = cleanPath(actionParameters.source);
  const target = cleanPath(actionParameters.target);
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(actionParameters.password, salt, 32);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const input = await fs.promises.readFile(source);
  const ciphertext = Buffer.concat([cipher.update(input), cipher.final()]);
  const encrypted = {
    version: 2,
    algorithm: "aes-256-gcm",
    salt: salt.toString("hex"),
    iv: iv.toString("hex"),
    tag: cipher.getAuthTag().toString("hex"),
    ciphertext: ciphertext.toString("base64"),
  };
  await fs.promises.writeFile(target, JSON.stringify(encrypted), "utf8");
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
