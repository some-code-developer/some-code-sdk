const fs = require("fs");
const fetch = require("node-fetch");
const { URL } = require("node:url");
const util = require("util");
const streamPipeline = util.promisify(require("stream").pipeline);

//NOTE: cleanPath function prevents access to the files or folders outside files directory
const { cleanPath } = require("./utils");

function isChecked(value) {
  return value === true || value === "true" || value === 1 || value === "1";
}

actionParameters.ExecutionResult = SUCCESS;
try {
  const request = { method: actionParameters.method };

  let url = actionParameters.url;
  if (isChecked(actionParameters.addQuery)) {
    const parsedUrl = new URL(url);
    const query = actionParameters.query.replace(/^\?/, "");
    parsedUrl.search += (parsedUrl.search && query ? "&" : "") + query;
    url = parsedUrl.toString();
  }
  if (isChecked(actionParameters.addHeader))
    request.headers = typeof actionParameters.header === "string" ? JSON.parse(actionParameters.header) : actionParameters.header;
  if (isChecked(actionParameters.addBody)) request.body = actionParameters.body;

  const response = await fetch(url, request);
  actionParameters.responseStatus = response.status;
  actionParameters.responseStatusText = response.statusText;
  actionParameters.responseHeader = JSON.stringify(Object.fromEntries(response.headers));
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`.trim());

  if (isChecked(actionParameters.responseFileSave)) {
    const file = cleanPath(actionParameters.responseFile);
    if (actionParameters.responseType === "JSON") await fs.promises.writeFile(file, JSON.stringify(await response.json()));
    if (actionParameters.responseType === "TEXT") await fs.promises.writeFile(file, await response.text());
    if (actionParameters.responseType === "BINARY") await streamPipeline(response.body, fs.createWriteStream(file));
  } else {
    if (actionParameters.responseType === "JSON") actionParameters.responseBody = JSON.stringify(await response.json());
    if (actionParameters.responseType === "TEXT") actionParameters.responseBody = await response.text();
    if (actionParameters.responseType === "BINARY") actionParameters.responseBody = await response.buffer();
  }
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
