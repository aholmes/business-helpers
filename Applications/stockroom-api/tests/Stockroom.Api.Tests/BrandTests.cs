using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Data.Sqlite;

namespace Stockroom.Api.Tests;

public class BrandTests
{
    static CancellationToken Ct => TestContext.Current.CancellationToken;
    const string Aaron = "aaron@bigfrogwestla.onmicrosoft.com";

    static async Task<JsonElement> Json(HttpResponseMessage r)
    {
        Assert.True(r.IsSuccessStatusCode, $"{(int)r.StatusCode}: {await r.Content.ReadAsStringAsync(Ct)}");
        return await r.Content.ReadFromJsonAsync<JsonElement>(Ct);
    }
    // A new test database starts with the items in Data/seed.json, so these tests use a colour the seed doesn't have
    // and only look at the styles they add.
    static async Task<string> Add(HttpClient c, string brand, string style, string color = "Heather Mauve", string size = "M") =>
        (await Json(await c.PostAsJsonAsync("/api/items", new { brand, style, color, size }, Ct))).GetProperty("brand").GetString()!;
    static async Task<List<string>> BrandsOnItems(HttpClient c, params string[] styles) =>
        (await Json(await c.GetAsync("/api/items", Ct))).EnumerateArray()
            .Where(i => styles.Length == 0 || styles.Contains(i.GetProperty("style").GetString()))
            .Select(i => i.GetProperty("brand").GetString()!).Distinct().OrderBy(x => x).ToList();

    [Fact]
    public async Task Default_aliases_and_spelling_variants_save_under_one_name()
    {
        using var app = new StockroomApp();
        var c = app.As(Aaron);
        Assert.Equal("Bella+Canvas", await Add(c, "B+C", "3001"));
        Assert.Equal("Bella+Canvas", await Add(c, "BELLA + CANVAS", "3001", size: "L"));   // same key as the main name
        Assert.Equal("Gildan", await Add(c, "Gildan", "3000"));
        Assert.Equal("Gildan", await Add(c, "GILDAN", "3000", size: "L"));                 // matches the brand already in use
        Assert.Equal(["Bella+Canvas", "Gildan"], await BrandsOnItems(c, "3001", "3000"));
    }

    [Fact]
    public async Task New_alias_renames_existing_items_and_can_be_swapped()
    {
        using var app = new StockroomApp();
        var c = app.As(Aaron);
        await Add(c, "Comfort Colors", "1717");
        await Add(c, "CC", "1717", size: "L");
        var r = await Json(await c.PostAsJsonAsync("/api/brands/aliases", new { alias = "CC", brand = "Comfort Colors" }, Ct));
        Assert.Contains(r.GetProperty("aliases").EnumerateArray(), a => a.GetProperty("alias").GetString() == "CC");
        Assert.Equal(["Comfort Colors"], await BrandsOnItems(c, "1717"));

        // Make the short name the main one instead.
        await Json(await c.PostAsJsonAsync("/api/brands/aliases", new { alias = "Comfort Colors", brand = "CC" }, Ct));
        Assert.Equal(["CC"], await BrandsOnItems(c, "1717"));
        Assert.Equal("CC", await Add(c, "comfort colors", "1717", size: "S"));

        // B+C defaults: renaming the main name repoints the other aliases too.
        await Add(c, "Bella+Canvas", "3001");
        await Json(await c.PostAsJsonAsync("/api/brands/aliases", new { alias = "Bella+Canvas", brand = "B+C" }, Ct));
        var all = await Json(await c.GetAsync("/api/brands", Ct));
        Assert.All(all.GetProperty("aliases").EnumerateArray().Where(a => a.GetProperty("alias").GetString() is "Bella+Canvas"),
            a => Assert.Equal("B+C", a.GetProperty("brand").GetString()));
        Assert.Equal("B+C", await Add(c, "Bella + Canvas", "3001", size: "L"));

        Assert.Equal(HttpStatusCode.BadRequest,
            (await c.PostAsJsonAsync("/api/brands/aliases", new { alias = "gildan", brand = "GILDAN" }, Ct)).StatusCode);
        var id = all.GetProperty("aliases")[0].GetProperty("id").GetInt32();
        await Json(await c.DeleteAsync($"/api/brands/aliases/{id}", Ct));
    }

    [Fact]
    public async Task Older_database_gets_aliases_and_its_items_renamed()
    {
        using var app = new StockroomApp(path =>
        {
            using var c = new SqliteConnection($"Data Source={path}");
            c.Open();
            using var cmd = c.CreateCommand();
            cmd.CommandText = """
                CREATE TABLE "Items" ("Id" INTEGER PRIMARY KEY AUTOINCREMENT, "Brand" TEXT NOT NULL, "Style" TEXT NOT NULL COLLATE NOCASE,
                  "Color" TEXT NOT NULL COLLATE NOCASE, "Size" TEXT NOT NULL COLLATE NOCASE, "OnHand" INTEGER NULL, "Needed" INTEGER NOT NULL,
                  "Notes" TEXT NOT NULL, "CreatedAt" TEXT NOT NULL, "UpdatedAt" TEXT NOT NULL);
                CREATE TABLE "Lots" ("Id" INTEGER PRIMARY KEY AUTOINCREMENT, "ItemId" INTEGER NOT NULL REFERENCES "Items"("Id") ON DELETE CASCADE,
                  "Qty" INTEGER NOT NULL, "Supplier" TEXT NOT NULL, "Ref" TEXT NOT NULL, "ForOrder" TEXT NOT NULL, "OrderedAt" TEXT NOT NULL);
                CREATE TABLE "Events" ("Id" INTEGER PRIMARY KEY AUTOINCREMENT, "ItemId" INTEGER NOT NULL REFERENCES "Items"("Id") ON DELETE CASCADE,
                  "At" TEXT NOT NULL, "Kind" TEXT NOT NULL, "Qty" INTEGER NULL, "Ref" TEXT NOT NULL, "By" TEXT NOT NULL);
                INSERT INTO "Items" VALUES (1,'B+C','3001','White','S',4,0,'','2026-10-30','2026-10-30');
                INSERT INTO "Items" VALUES (2,'BELLA+CANVAS','3001','White','M',4,0,'','2026-10-30','2026-10-30');
                """;
            cmd.ExecuteNonQuery();
        });
        Assert.Equal(["Bella+Canvas"], await BrandsOnItems(app.As(Aaron)));
    }
}
