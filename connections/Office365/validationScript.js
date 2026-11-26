const fetch = require("node-fetch");
const { URLSearchParams } = require("node:url");

const result = { status: SUCCESS, message: "Success" };
try {
  for (const name of ["email", "clientId", "tenantID", "clientSecret"])
    if (typeof connectionParameters[name] !== "string" || !connectionParameters[name].trim()) throw new Error(`Missing ${name}`);
  const body = new URLSearchParams({
    client_id: connectionParameters.clientId,
    client_secret: connectionParameters.clientSecret,
    grant_type: "client_credentials",
    scope: "https://graph.microsoft.com/.default",
  });
  const response = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(connectionParameters.tenantID)}/oauth2/v2.0/token`, {
    method: "POST",
    body,
    timeout: 10000,
  });
  const token = await response.json();
  if (!response.ok || typeof token.access_token !== "string" || !token.access_token)
    throw new Error(token.error_description || token.error || `Microsoft authentication failed: ${response.status}`);
  result.message = "Application credentials authenticated; mailbox permissions were not tested";
} catch (error) {
  result.status = ERROR;
  result.message = error.message;
}
return result;
