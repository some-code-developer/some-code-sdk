const Database = require("better-sqlite3");
const { execute, temporaryDirectory, fs, path, SUCCESS, ERROR } = require("../helpers/integration");
const fixture = temporaryDirectory();
let database, connection, sourceFile;
beforeEach(async () => {
  database = path.join(fixture.directory, "data.sqlite");
  connection = { type: "sqlite", database };
  const db = new Database(database);
  try {
    db.exec("CREATE TABLE target (name TEXT, quantity INTEGER)");
  } finally {
    db.close();
  }
  sourceFile = path.join(fixture.directory, "source.csv");
  await fs.writeFile(sourceFile, 'name,quantity\n"café, quoted",0\n"multi\nline",2\n');
});
function parameters() {
  return {
    targetConnection: connection,
    targetTable: "target",
    sourceFile,
    sourceFormat: "Delimited",
    sourceDelimiter: ",",
    sourceQuote: '"',
    linesToSkip: 1,
    maxLinesToRead: 0,
    mapping: {
      fieldNames: ["name", "quantity"],
      mapping: [
        { mappingType: "1", fieldName: "name" },
        { mappingType: "1", fieldName: "quantity" },
      ],
    },
  };
}
test("imports quoted CSV into SQLite and reads committed rows using sql_data", async () => {
  const input = parameters();
  expect(await execute("sql_import", input)).toBe(SUCCESS);
  expect(input.recordsImported).toBe(2);
  const query = { connection, sql: "SELECT * FROM target ORDER BY rowid" };
  expect(await execute("sql_data", query)).toBe(SUCCESS);
  expect(query.data).toEqual([
    { name: "café, quoted", quantity: 0 },
    { name: "multi\nline", quantity: 2 },
  ]);
});
test("reports a missing source and releases the database", async () => {
  const input = { ...parameters(), sourceFile: path.join(fixture.directory, "missing.csv") };
  expect(await execute("sql_import", input)).toBe(ERROR);
  const db = new Database(database);
  try {
    expect(db.prepare("SELECT count(*) AS n FROM target").get().n).toBe(0);
  } finally {
    db.close();
  }
});
