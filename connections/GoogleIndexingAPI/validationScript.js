const { google } = require("googleapis");

const result = { status: SUCCESS, message: "Success" };
try {
  const client = new google.auth.JWT({
    email: connectionParameters.email,
    key: connectionParameters.password.split("\\n").join("\n"),
    scopes: ["https://www.googleapis.com/auth/indexing"],
  });
  await client.authorize();
} catch (error) {
  result.status = ERROR;
  result.message = error.message;
}
return result;
