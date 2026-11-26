const fs = require("fs");
const { createHash } = require("node:crypto");

async function hashFile(file, algo = "md5") {
  const hashFunc = createHash(algo); // you can also sha256, sha512 etc

  const contentStream = fs.createReadStream(file);
  for await (const chunk of contentStream) hashFunc.update(chunk);
  return hashFunc.digest("hex"); // will return hash, formatted to HEX
}

//NOTE: cleanPath function prevents access to the files or folders outside files directory
const { cleanPath } = require("./utils");

actionParameters.ExecutionResult = SUCCESS;
actionParameters.md5 = "";
try {
  const file = cleanPath(actionParameters.file);
  if (fs.existsSync(file)) actionParameters.md5 = await hashFile(file);
  else throw new Error(`File: ${file} does not exists`);
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
