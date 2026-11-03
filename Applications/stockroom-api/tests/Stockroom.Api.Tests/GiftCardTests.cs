using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Stockroom.Api.Data;

namespace Stockroom.Api.Tests;

public class GiftCardTests
{
    static CancellationToken Ct => TestContext.Current.CancellationToken;
    const string Aaron = "aaron@bigfrogwestla.onmicrosoft.com";

    static async Task<JsonElement> Json(HttpResponseMessage r)
    {
        Assert.True(r.IsSuccessStatusCode, $"{(int)r.StatusCode}: {await r.Content.ReadAsStringAsync(Ct)}");
        return await r.Content.ReadFromJsonAsync<JsonElement>(Ct);
    }

    [Fact]
    public void New_codes_are_15_digits_with_a_check_digit()
    {
        var codes = Enumerable.Range(0, 2000).Select(_ => GiftCardCode.New()).ToList();
        Assert.All(codes, c =>
        {
            Assert.Equal(15, c.Length);
            Assert.True(c.All(char.IsAsciiDigit));
            Assert.NotEqual('0', c[0]);
            Assert.True(GiftCardCode.HasValidCheckDigit(c));
        });
        Assert.Equal(codes.Count, codes.Distinct().Count());
        // One wrong digit is always caught.
        var c0 = codes[0];
        var typo = c0[..5] + (char)('0' + (c0[5] - '0' + 1) % 10) + c0[6..];
        Assert.False(GiftCardCode.HasValidCheckDigit(typo));
        Assert.Equal("800211530731753", GiftCardCode.Normalize("80021 15307-31753"));
        Assert.Null(GiftCardCode.Normalize("12345"));
    }

    [Fact]
    public async Task Issue_lookup_redeem_and_history()
    {
        using var app = new StockroomApp();
        var c = app.As(Aaron);
        var made = await Json(await c.PostAsJsonAsync("/api/giftcards", new { amount = 150m, purchaser = "Jane", soldOn = "ord-1290" }, Ct));
        var card = made[0];
        var id = card.GetProperty("id").GetInt32();
        var code = card.GetProperty("code").GetString()!;
        Assert.Equal(15000, card.GetProperty("balanceCents").GetInt64());
        Assert.Equal("ORD-1290", card.GetProperty("soldOn").GetString());

        var spaced = string.Join(' ', code.Chunk(5).Select(x => new string(x)));
        var hit = await Json(await c.GetAsync($"/api/giftcards/lookup/{Uri.EscapeDataString(spaced)}", Ct));
        Assert.Equal(id, hit.GetProperty("card").GetProperty("id").GetInt32());

        var after = await Json(await c.PostAsJsonAsync($"/api/giftcards/{id}/redeem", new { amount = 42.50m, @ref = "ord-1301" }, Ct));
        Assert.Equal(10750, after.GetProperty("card").GetProperty("balanceCents").GetInt64());
        var top = after.GetProperty("history")[0];
        Assert.Equal("Redeemed", top.GetProperty("kind").GetString());
        Assert.Equal(-4250, top.GetProperty("amountCents").GetInt64());
        Assert.Equal("ORD-1301", top.GetProperty("ref").GetString());
        Assert.Equal(Aaron, top.GetProperty("by").GetString());

        var over = await c.PostAsJsonAsync($"/api/giftcards/{id}/redeem", new { amount = 200m }, Ct);
        Assert.Equal(HttpStatusCode.Conflict, over.StatusCode);
        Assert.Contains("$107.50", await over.Content.ReadAsStringAsync(Ct));

        Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsJsonAsync($"/api/giftcards/{id}/redeem", new { amount = 1.005m }, Ct)).StatusCode);

        var sum = await Json(await c.GetAsync("/api/giftcards/summary", Ct));
        Assert.Equal(10750, sum.GetProperty("outstandingCents").GetInt64());
        Assert.Equal(15000, sum.GetProperty("issuedCents").GetInt64());
    }

    [Fact]
    public async Task Simultaneous_redemptions_cannot_overdraw()
    {
        using var app = new StockroomApp();
        var c = app.As(Aaron);
        var id = (await Json(await c.PostAsJsonAsync("/api/giftcards", new { amount = 50m }, Ct)))[0].GetProperty("id").GetInt32();
        var tries = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ =>
            app.As(Aaron).PostAsJsonAsync($"/api/giftcards/{id}/redeem", new { amount = 20m }, Ct)));
        Assert.Equal(2, tries.Count(r => r.IsSuccessStatusCode));
        var card = await Json(await c.GetAsync($"/api/giftcards/{id}", Ct));
        Assert.Equal(1000, card.GetProperty("card").GetProperty("balanceCents").GetInt64());
        Assert.Equal(2, card.GetProperty("history").EnumerateArray().Count(h => h.GetProperty("kind").GetString() == "Redeemed"));
    }

    [Fact]
    public async Task Existing_card_batch_void_and_adjust()
    {
        using var app = new StockroomApp();
        var c = app.As(Aaron);

        // The example card from the PSD: no check digit, entered as an existing card with $30 already used.
        var old = await Json(await c.PostAsJsonAsync("/api/giftcards/existing", new { code = "800211530731753", amount = 150m, balance = 120m }, Ct));
        Assert.Equal(12000, old.GetProperty("balanceCents").GetInt64());
        Assert.Equal(HttpStatusCode.Conflict, (await c.PostAsJsonAsync("/api/giftcards/existing", new { code = "800211530731753", amount = 150m }, Ct)).StatusCode);

        var miss = await c.GetAsync("/api/giftcards/lookup/800211530731754", Ct);
        Assert.Equal(HttpStatusCode.NotFound, miss.StatusCode);

        var batch = await Json(await c.PostAsJsonAsync("/api/giftcards", new { amount = 25m, count = 5, source = "Promo" }, Ct));
        Assert.Equal(5, batch.GetArrayLength());
        var id = batch[0].GetProperty("id").GetInt32();

        await Json(await c.PostAsJsonAsync($"/api/giftcards/{id}/redeem", new { amount = 25m }, Ct));
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsJsonAsync($"/api/giftcards/{id}/adjust", new { amount = 5m }, Ct)).StatusCode); // no reason
        var adj = await Json(await c.PostAsJsonAsync($"/api/giftcards/{id}/adjust", new { amount = 5m, note = "charged twice" }, Ct));
        Assert.Equal(500, adj.GetProperty("card").GetProperty("balanceCents").GetInt64());
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsJsonAsync($"/api/giftcards/{id}/adjust", new { amount = 30m, note = "x" }, Ct)).StatusCode); // above face value

        await Json(await c.PostAsJsonAsync($"/api/giftcards/{id}/void", new { note = "lost" }, Ct));
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsJsonAsync($"/api/giftcards/{id}/redeem", new { amount = 1m }, Ct)).StatusCode);
        await Json(await c.PostAsJsonAsync($"/api/giftcards/{id}/restore", new { note = "" }, Ct));
        await Json(await c.PostAsJsonAsync($"/api/giftcards/{id}/redeem", new { amount = 5m }, Ct));

        var active = await Json(await c.GetAsync("/api/giftcards?status=active", Ct));
        Assert.Equal(5, active.GetArrayLength());   // old card + 4 untouched promo cards
        var found = await Json(await c.GetAsync("/api/giftcards?q=31753", Ct));
        Assert.Single(found.EnumerateArray());
    }

    [Fact]
    public async Task Gift_cards_require_sign_in()
    {
        using var app = new StockroomApp();
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.As(null).GetAsync("/api/giftcards", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.As(null).PostAsJsonAsync("/api/giftcards", new { amount = 25m }, Ct)).StatusCode);
    }
}
