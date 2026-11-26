const { xml2js } = require("xml-js");
const run = require("../helpers/run_action");

const xml = "<items><item>Alpha &amp; Beta</item><item>最後</item></items>";
const xslt = `<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">
  <xsl:output method="xml" omit-xml-declaration="yes"/>
  <xsl:template match="/">
    <result>
      <count><xsl:value-of select="count(items/item)"/></count>
      <xsl:for-each select="items/item"><name><xsl:value-of select="."/></name></xsl:for-each>
    </result>
  </xsl:template>
</xsl:stylesheet>`;

test("transforms XML with the installed library and returns resolved text", async () => {
  const { result, parameters } = await run("xslt_processor", { xml, xslt });
  expect(result).toBe("SUCCESS");
  expect(typeof parameters.result).toBe("string");
  expect(xml2js(parameters.result, { compact: true })).toEqual({
    result: { count: { _text: "2" }, name: [{ _text: "Alpha & Beta" }, { _text: "最後" }] },
  });
});

test.each([{ xml: undefined }, { xml: "  " }, { xml: 42 }, { xslt: undefined }, { xslt: "\n" }, { xslt: {} }])(
  "rejects missing or invalid input %p",
  async (overrides) => {
    const { result, parameters } = await run("xslt_processor", { xml, xslt, ...overrides });
    expect(result).toBe("ERROR");
    expect(parameters.ExecutionMessage).toMatch(/Missing XML|Missing XSLT/);
  },
);

test("waits for asynchronous transformation completion", async () => {
  let complete;
  let started;
  const processing = new Promise((resolve) => {
    complete = resolve;
  });
  const entered = new Promise((resolve) => {
    started = resolve;
  });
  const xmlParse = jest.fn((value) => value);
  const modules = {
    "xslt-processor": {
      XmlParser: class {
        xmlParse = xmlParse;
      },
      Xslt: class {
        xsltProcess() {
          started();
          return processing;
        }
      },
    },
  };
  let settled = false;
  const execution = run("xslt_processor", { xml, xslt }, { modules }).then((value) => {
    settled = true;
    return value;
  });
  await entered;
  await new Promise((resolve) => setImmediate(resolve));
  expect(settled).toBe(false);
  complete("<result>done</result>");
  const { result, parameters } = await execution;
  expect(result).toBe("SUCCESS");
  expect(parameters.result).toBe("<result>done</result>");
  expect(xmlParse.mock.calls.map(([value]) => value)).toEqual([xml, xslt]);
});

test.each(["parse", "transform"])("reports %s errors through action outputs", async (stage) => {
  const modules = {
    "xslt-processor": {
      XmlParser: class {
        xmlParse(value) {
          if (stage === "parse") throw new Error("Parse failed");
          return value;
        }
      },
      Xslt: class {
        async xsltProcess() {
          throw new Error("Transform failed");
        }
      },
    },
  };
  const { result, parameters, context } = await run("xslt_processor", { xml, xslt }, { modules });
  expect(result).toBe("ERROR");
  expect(parameters.ExecutionMessage).toBe(stage === "parse" ? "Parse failed" : "Transform failed");
  expect(context.stepExecutionInfo.message).toBe(parameters.ExecutionMessage);
});
