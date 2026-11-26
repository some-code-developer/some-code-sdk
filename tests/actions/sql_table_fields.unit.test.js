describe("sql_table_fields", () => {
  const suiteFixture = require("../helpers/sql_metadata_fixtures");
  const { execute, path, Database, utils } = suiteFixture;

  describe.each(["sql_table_fields"])("%s", (action) => {
    test("returns metadata and closes the connection", async () => {
      const rows = [
        {
          table_name: "example",
          field: "id",
        },
      ];
      const { result, parameters, dataSource } = await execute(
        action,
        {},
        {
          rows,
        },
      );
      expect(result).toBe("SUCCESS");
      if (action === "sql_tables") expect(parameters.tables).toEqual(["example"]);
      else expect(parameters.fields).toEqual(rows);
      expect(dataSource.destroy).toHaveBeenCalledTimes(1);
    });
    test("supports empty metadata results", async () => {
      const { result, parameters } = await execute(action);
      expect(result).toBe("SUCCESS");
      expect(action === "sql_tables" ? parameters.tables : parameters.fields).toEqual([]);
    });
    test("closes connections when the query fails", async () => {
      const { result, parameters, dataSource, stepExecutionInfo } = await execute(
        action,
        {},
        {
          queryError: true,
        },
      );
      expect(result).toBe("ERROR");
      expect(parameters.ExecutionMessage).toBe("Query failed");
      expect(stepExecutionInfo.message).toBe("Query failed");
      expect(dataSource.destroy).toHaveBeenCalledTimes(1);
    });
    test("handles initialization failure without destroying an unopened connection", async () => {
      const { result, parameters, dataSource } = await execute(
        action,
        {},
        {
          connectError: true,
        },
      );
      expect(result).toBe("ERROR");
      expect(parameters.ExecutionMessage).toBe("Connection failed");
      expect(dataSource.destroy).not.toHaveBeenCalled();
    });
    test("reports cleanup failures through action outputs", async () => {
      const { result, parameters } = await execute(
        action,
        {},
        {
          cleanupError: true,
        },
      );
      expect(result).toBe("ERROR");
      expect(parameters.ExecutionMessage).toBe("Cleanup failed");
    });
    test.each([
      undefined,
      {},
      {
        type: "unsupported",
      },
    ])("rejects invalid connection %p before initializing", async (connection) => {
      const { result, DataSource } = await execute(action, {
        connection,
      });
      expect(result).toBe("ERROR");
      expect(DataSource).not.toHaveBeenCalled();
    });
    test("keeps optional ports undefined and passes SQL Server instance settings", async () => {
      const { result, DataSource } = await execute(action, {
        connection: {
          type: "mssql",
          instanceName: "SQLEXPRESS",
        },
      });
      expect(result).toBe("SUCCESS");
      expect(DataSource.mock.calls[0][0]).toMatchObject({
        port: undefined,
        options: {
          instanceName: "SQLEXPRESS",
        },
      });
    });
    test("reads metadata from a real SQLite database using the installed driver", async () => {
      const database = path.join(suiteFixture.directory, "example.db");
      const db = new Database(database);
      db.exec("CREATE TABLE example (id INTEGER PRIMARY KEY, label TEXT NOT NULL DEFAULT 'hello')");
      db.close();
      const { result, parameters } = await execute(
        action,
        {
          connection: {
            type: "sqlite",
            database,
          },
        },
        {
          realSqlite: true,
        },
      );
      expect(result).toBe("SUCCESS");
      if (action === "sql_tables") expect(parameters.tables).toEqual(["example"]);
      else {
        expect(parameters.fields.map((field) => field.field)).toEqual(["id", "label"]);
        expect(parameters.fields[1]).toMatchObject({
          data_type: "TEXT",
          not_null: "Yes",
          db_default: "'hello'",
        });
      }
    });
  });
  test.each([undefined, "", "   ", 42])("sql_table_fields rejects missing or invalid table %p", async (table) => {
    const { result, DataSource } = await execute("sql_table_fields", {
      table,
    });
    expect(result).toBe("ERROR");
    expect(DataSource).not.toHaveBeenCalled();
  });
  test("sql_table_fields safely handles apostrophes in table names", async () => {
    const database = path.join(suiteFixture.directory, "quoted.db");
    const db = new Database(database);
    db.exec('CREATE TABLE "O\'Brien" (id INTEGER)');
    db.close();
    const found = await execute(
      "sql_table_fields",
      {
        connection: {
          type: "sqlite",
          database,
        },
        table: "O'Brien",
      },
      {
        realSqlite: true,
      },
    );
    expect(found.result).toBe("SUCCESS");
    expect(found.parameters.fields.map((field) => field.field)).toEqual(["id"]);
    const injected = await execute(
      "sql_table_fields",
      {
        connection: {
          type: "sqlite",
          database,
        },
        table: "' OR 1=1 --",
      },
      {
        realSqlite: true,
      },
    );
    expect(injected.result).toBe("SUCCESS");
    expect(injected.parameters.fields).toEqual([]);
  });
  test("Oracle queries preserve lowercase aliases and quoted table selectors", async () => {
    expect(utils.getTablesSql("oracle")).toContain('as "table_name"');
    const { result, dataSource } = await execute("sql_table_fields", {
      connection: {
        type: "oracle",
      },
      table: 'OWNER."MY TABLE"',
    });
    expect(result).toBe("SUCCESS");
    expect(dataSource.query.mock.calls[0][0]).toContain('as "db_default"');
    expect(dataSource.query.mock.calls[0][0]).toContain("TC.Table_Name='OWNER.MY TABLE'");
  });
});
