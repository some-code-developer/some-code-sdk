// Documentation
// https://googleapis.dev/nodejs/googleapis/latest/docs/

const fetch = require("node-fetch");
const { google } = require("googleapis");

actionParameters.ExecutionResult = SUCCESS;
try {
  const client = new google.auth.JWT({
    email: actionParameters.connection.email,
    key: actionParameters.connection.password.split("\\n").join("\n"),
    scopes: ["https://www.googleapis.com/auth/indexing"],
  });
  const tokens = await client.authorize();

  const url = "https://indexing.googleapis.com/v3/urlNotifications:publish";

  const b = {
    url: actionParameters.url,
    type: actionParameters.type,
  };

  const request = {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${tokens.access_token}`,
    },
    body: JSON.stringify(b),
  };

  const response = await fetch(url, request);
  const rsp = await response.json();
  actionParameters.responseBody = JSON.stringify(rsp, null, 4);
  if (!response.ok || rsp.error) throw new Error(rsp.error?.message || `${response.status} ${response.statusText}`);
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
