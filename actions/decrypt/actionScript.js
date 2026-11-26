const crypto = require("node:crypto");
const fs = require("node:fs");
const { Buffer } = require("node:buffer");
const { cleanPath } = require("./utils");

actionParameters.ExecutionResult = SUCCESS;
try {
  if (typeof actionParameters.password !== "string" || !actionParameters.password) throw new Error("Missing password");
  const source = cleanPath(actionParameters.source);
  const target = cleanPath(actionParameters.target);
  const input = await fs.promises.readFile(source, "utf8");
  if (/^[\da-f]{32}:/i.test(input)) throw new Error("Legacy CTR encryption has no authentication and is not supported by secure decryption");
  const encrypted = JSON.parse(input);
  if (
    !encrypted ||
    encrypted.version !== 2 ||
    encrypted.algorithm !== "aes-256-gcm" ||
    !/^[\da-f]{32}$/i.test(encrypted.salt) ||
    !/^[\da-f]{24}$/i.test(encrypted.iv) ||
    !/^[\da-f]{32}$/i.test(encrypted.tag) ||
    typeof encrypted.ciphertext !== "string"
  )
    throw new Error("Invalid encrypted file format");
  const ciphertext = Buffer.from(encrypted.ciphertext, "base64");
  if (ciphertext.toString("base64") !== encrypted.ciphertext) throw new Error("Invalid ciphertext encoding");
  const key = crypto.scryptSync(actionParameters.password, Buffer.from(encrypted.salt, "hex"), 32);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(encrypted.iv, "hex"));
  decipher.setAuthTag(Buffer.from(encrypted.tag, "hex"));
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  await fs.promises.writeFile(target, plaintext);
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
