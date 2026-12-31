using Microsoft.EntityFrameworkCore;

namespace Stockroom.Api.Data;

/// <summary>
/// Creates the database on first run and applies small additive upgrades to databases
/// created by earlier versions (EnsureCreated never alters an existing schema).
/// </summary>
public static class Schema
{
    public static async Task EnsureAsync(StockDb db)
    {
        if (await db.Database.EnsureCreatedAsync())   // brand new: already current
        {
            await BrandNames.SeedDefaultsAsync(db);
            return;
        }

        // v2: who did each action.
        if (!await ColumnExists(db, "Events", "By"))
            await db.Database.ExecuteSqlRawAsync("ALTER TABLE \"Events\" ADD COLUMN \"By\" TEXT NOT NULL DEFAULT ''");

        // v3: gift cards (same SQL EF Core generates for a new database).
        if (!await TableExists(db, "GiftCards"))
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE "GiftCards" (
                    "Id" INTEGER NOT NULL CONSTRAINT "PK_GiftCards" PRIMARY KEY AUTOINCREMENT,
                    "Code" TEXT NOT NULL, "InitialCents" INTEGER NOT NULL, "BalanceCents" INTEGER NOT NULL,
                    "Status" TEXT NOT NULL, "Source" TEXT NOT NULL, "Purchaser" TEXT NOT NULL, "Recipient" TEXT NOT NULL,
                    "SoldOn" TEXT NOT NULL, "Notes" TEXT NOT NULL, "IssuedAt" TEXT NOT NULL, "IssuedBy" TEXT NOT NULL,
                    "UpdatedAt" TEXT NOT NULL);
                CREATE UNIQUE INDEX "IX_GiftCards_Code" ON "GiftCards" ("Code");
                CREATE TABLE "GiftCardTxns" (
                    "Id" INTEGER NOT NULL CONSTRAINT "PK_GiftCardTxns" PRIMARY KEY AUTOINCREMENT,
                    "GiftCardId" INTEGER NOT NULL, "At" TEXT NOT NULL, "Kind" TEXT NOT NULL,
                    "AmountCents" INTEGER NOT NULL, "BalanceAfterCents" INTEGER NOT NULL,
                    "Ref" TEXT NOT NULL, "Note" TEXT NOT NULL, "By" TEXT NOT NULL,
                    CONSTRAINT "FK_GiftCardTxns_GiftCards_GiftCardId" FOREIGN KEY ("GiftCardId") REFERENCES "GiftCards" ("Id") ON DELETE CASCADE);
                CREATE INDEX "IX_GiftCardTxns_GiftCardId_At" ON "GiftCardTxns" ("GiftCardId", "At");
                """);

        // v4: brand aliases ("B+C" = "Bella+Canvas"), seeded with the defaults the first time.
        if (!await TableExists(db, "BrandAliases"))
        {
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE "BrandAliases" (
                    "Id" INTEGER NOT NULL CONSTRAINT "PK_BrandAliases" PRIMARY KEY AUTOINCREMENT,
                    "Alias" TEXT NOT NULL, "AliasKey" TEXT NOT NULL, "Brand" TEXT NOT NULL);
                CREATE UNIQUE INDEX "IX_BrandAliases_AliasKey" ON "BrandAliases" ("AliasKey");
                """);
            await BrandNames.SeedDefaultsAsync(db);
        }
    }

    static async Task<bool> TableExists(StockDb db, string table)
    {
        var conn = db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync();
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = $"SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = '{table}'";
        return Convert.ToInt32(await cmd.ExecuteScalarAsync()) > 0;
    }

    static async Task<bool> ColumnExists(StockDb db, string table, string column)
    {
        var conn = db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync();
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = $"SELECT COUNT(*) FROM pragma_table_info('{table}') WHERE name = '{column}'";
        return Convert.ToInt32(await cmd.ExecuteScalarAsync()) > 0;
    }
}
