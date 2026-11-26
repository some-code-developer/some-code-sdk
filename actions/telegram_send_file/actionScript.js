const fetch = require("node-fetch");
const fs = require("node:fs");
const FormData = require("form-data");
const path = require("node:path");

//NOTE: cleanPath function prevents access to the files or folders outside files directory
const { cleanPath } = require("./utils");

actionParameters.ExecutionResult = SUCCESS;
let fileStream;
try {
  const apiUrl = `https://api.telegram.org/bot${actionParameters.connection.password}/sendDocument`;
  const fileName = cleanPath(actionParameters.file);
  const fileHandle = await fs.promises.open(fileName, "r");
  fileStream = fileHandle.createReadStream();

  const formData = new FormData();
  formData.append("chat_id", String(actionParameters.chatId));
  formData.append("document", fileStream, { filename: path.basename(fileName) });

  const response = await fetch(apiUrl, {
    method: "POST",
    body: formData,
    headers: formData.getHeaders(),
  });
  const result = await response.json();
  if (!response.ok || result.ok !== true)
    throw new Error(result.description || `Failed to send file to Telegram: ${response.status} ${response.statusText}`);
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
} finally {
  if (fileStream) fileStream.destroy();
}

return actionParameters.ExecutionResult;
