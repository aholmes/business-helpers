using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Stockroom.Api.Tests;

/// <summary>Stands in for Microsoft sign-in: a request carrying X-Test-User is signed in as that address.</summary>
public class TestAuth(IOptionsMonitor<AuthenticationSchemeOptions> o, ILoggerFactory l, UrlEncoder e)
    : AuthenticationHandler<AuthenticationSchemeOptions>(o, l, e)
{
    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Headers.TryGetValue("X-Test-User", out var who)) return Task.FromResult(AuthenticateResult.NoResult());
        var id = new ClaimsIdentity([new Claim("name", "Test Person"), new Claim("preferred_username", who.ToString())], "Test");
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(id), "Test")));
    }
}

public class StockroomApp : WebApplicationFactory<Program>
{
    public string DbPath { get; } = Path.Combine(Path.GetTempPath(), $"stockroom-test-{Guid.NewGuid():N}.db");

    public StockroomApp(Action<string>? prepareDb = null)
    {
        prepareDb?.Invoke(DbPath);
    }

    // Per-app settings (not environment variables), so test classes running in parallel each get their own database.
    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder
            .UseSetting("AzureAd:ClientId", "11111111-2222-3333-4444-555555555555")
            .UseSetting("ConnectionStrings:Stockroom", $"Data Source={DbPath}")
            .ConfigureTestServices(s => s
            .AddAuthentication(o => { o.DefaultScheme = "Test"; o.DefaultChallengeScheme = "Test"; })
            .AddScheme<AuthenticationSchemeOptions, TestAuth>("Test", _ => { }));

    public HttpClient As(string? user)
    {
        var c = CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        if (user is not null) c.DefaultRequestHeaders.Add("X-Test-User", user);
        return c;
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        SqliteConnection.ClearAllPools();
        try { File.Delete(DbPath); } catch { }
    }
}

public class StockroomTests
{
    static CancellationToken Ct => TestContext.Current.CancellationToken;

    static async Task<JsonElement> Json(HttpResponseMessage r)
    {
        Assert.True(r.IsSuccessStatusCode, $"{(int)r.StatusCode}: {await r.Content.ReadAsStringAsync(Ct)}");
        return await r.Content.ReadFromJsonAsync<JsonElement>(Ct);
    }

    [Fact]
    public async Task Api_requires_sign_in()
    {
        using var app = new StockroomApp();
        var anon = app.As(null);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/items", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.PostAsJsonAsync("/api/items", new { style = "X", color = "Y", size = "M" }, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await app.As("aaron@bigfrogwestla.onmicrosoft.com").GetAsync("/api/items", Ct)).StatusCode);
    }

    [Fact]
    public async Task Page_redirects_to_sign_in_but_assets_load()
    {
        using var app = new StockroomApp();
        var anon = app.As(null);
        var page = await anon.GetAsync("/", Ct);
        Assert.Equal(HttpStatusCode.Redirect, page.StatusCode);
        Assert.StartsWith("/signin", page.Headers.Location!.ToString());
        Assert.Equal(HttpStatusCode.Redirect, (await anon.GetAsync("/giftcards.html", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anon.GetAsync("/img/giftcard-template.png", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anon.GetAsync("/app.js", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anon.GetAsync("/signed-out.html", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await app.As("a@bigfrogwestla.onmicrosoft.com").GetAsync("/", Ct)).StatusCode);
    }

    [Fact]
    public async Task Me_returns_the_signed_in_account()
    {
        using var app = new StockroomApp();
        var me = await Json(await app.As("lizzy@bigfrogwestla.onmicrosoft.com").GetAsync("/api/me", Ct));
        Assert.Equal("Test Person", me.GetProperty("name").GetString());
        Assert.Equal("lizzy@bigfrogwestla.onmicrosoft.com", me.GetProperty("email").GetString());
    }

    [Fact]
    public async Task Full_cycle_records_who_did_each_step()
    {
        using var app = new StockroomApp();
        var aaron = app.As("aaron@bigfrogwestla.onmicrosoft.com");
        var lizzy = app.As("lizzy@bigfrogwestla.onmicrosoft.com");

        var item = await Json(await aaron.PostAsJsonAsync("/api/items", new { brand = "Gildan", style = "5000", color = "Black", size = "m", onHand = 10 }, Ct));
        var id = item.GetProperty("id").GetInt32();

        var pulled = await Json(await aaron.PostAsJsonAsync($"/api/items/{id}/pull", new { qty = 3, forOrder = "ORD-1" }, Ct));
        Assert.Equal(7, pulled.GetProperty("onHand").GetInt32());
        Assert.Equal(3, pulled.GetProperty("needed").GetInt32());

        var ordered = await Json(await lizzy.PostAsJsonAsync($"/api/items/{id}/order", new { qty = 3, supplier = "S&S", @ref = "123" }, Ct));
        Assert.Equal(0, ordered.GetProperty("needed").GetInt32());
        var lotId = ordered.GetProperty("lots")[0].GetProperty("id").GetInt32();

        var arrived = await Json(await aaron.PostAsJsonAsync($"/api/lots/{lotId}/arrive", new { qty = 3 }, Ct));
        Assert.Equal(10, arrived.GetProperty("onHand").GetInt32());
        Assert.Equal(0, arrived.GetProperty("onOrder").GetInt32());

        var detail = await Json(await aaron.GetAsync($"/api/items/{id}", Ct));
        var history = detail.GetProperty("history").EnumerateArray()
            .Select(h => (h.GetProperty("kind").GetString(), h.GetProperty("by").GetString())).ToList();
        Assert.Contains(("Ordered", "lizzy@bigfrogwestla.onmicrosoft.com"), history);
        Assert.Contains(("Pulled", "aaron@bigfrogwestla.onmicrosoft.com"), history);
        Assert.Contains(("Arrived", "aaron@bigfrogwestla.onmicrosoft.com"), history);
    }

    [Fact]
    public async Task Older_database_gets_the_new_column()
    {
        // A database made by the version before sign-in: Events has no "By" column.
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
                  "At" TEXT NOT NULL, "Kind" TEXT NOT NULL, "Qty" INTEGER NULL, "Ref" TEXT NOT NULL);
                INSERT INTO "Items" VALUES (1,'Gildan','3000','Black','S',4,0,'','2026-10-30','2026-10-30');
                INSERT INTO "Events" VALUES (1,1,'2026-10-30','Added',4,'');
                """;
            cmd.ExecuteNonQuery();
        });
        var c = app.As("aaron@bigfrogwestla.onmicrosoft.com");
        await Json(await c.PostAsJsonAsync("/api/items/1/count", new { onHand = 5 }, Ct));
        var history = (await Json(await c.GetAsync("/api/items/1", Ct))).GetProperty("history").EnumerateArray().ToList();
        Assert.Equal(2, history.Count);
        Assert.Equal("aaron@bigfrogwestla.onmicrosoft.com", history[0].GetProperty("by").GetString());
        Assert.Equal("", history[1].GetProperty("by").GetString());   // old row keeps an empty "who"
        // and gift cards work on it (tables added on startup)
        await Json(await c.PostAsJsonAsync("/api/giftcards", new { amount = 25m }, Ct));
    }
}
