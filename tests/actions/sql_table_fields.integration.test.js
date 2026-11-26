const Database = require("better-sqlite3");
const { execute, temporaryDirectory, path, SUCCESS, ERROR } = require("../helpers/integration");
const fixture = temporaryDirectory();
test("returns actual SQLite column metadata through TypeORM", async () => {
  const database = path.join(fixture.directory, "metadata.sqlite");
  const db = new Database(database);
  try {
    db.exec("CREATE TABLE target (id INTEGER PRIMARY KEY, name TEXT NOT NULL)");
  } finally {
    db.close();
  }
  const parameters = { connection: { type: "sqlite", database }, table: "target" };
  expect(await execute("sql_table_fields", parameters)).toBe(SUCCESS);
  expect(parameters.fields).toEqual(expect.arrayContaining([expect.objectContaining({ field: "id" }), expect.objectContaining({ field: "name" })]));
});
test("rejects unsupported drivers", async () => {
  expect(await execute("sql_table_fields", { connection: { type: "unsupported" }, table: "target" })).toBe(ERROR);
});
