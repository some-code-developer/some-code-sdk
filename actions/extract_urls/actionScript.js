// Documentation
// https://www.npmjs.com/package/cheerio

const cheerio = require("cheerio");
const { URL } = require("node:url");

function extractUniqueUrlsFromHtml(htmlString, baseUrl) {
  const urlsSet = new Set();

  // Load the HTML string into a Cheerio instance
  const $ = cheerio.load(htmlString);

  // Find all anchor elements (a) with href attribute
  const anchorElements = $("a[href]");

  // Extract and add valid, unique URLs to the Set
  anchorElements.each((index, element) => {
    const href = $(element).attr("href");
    if (href) {
      try {
        const url = new URL(href, baseUrl);
        if (url.protocol === "http:" || url.protocol === "https:") urlsSet.add(url.toString());
      } catch {
        // Ignore malformed links.
      }
    }
  });

  return Array.from(urlsSet);
}

actionParameters.ExecutionResult = SUCCESS;
try {
  actionParameters.urls = extractUniqueUrlsFromHtml(actionParameters.html, actionParameters.baseUrl);
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
