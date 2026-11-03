using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace Stockroom.Api.Data;

/// <summary>Loads Data/seed.json into an empty database (first run only).</summary>
public static class Seed
{
    record SeedLot(int Qty, string Supplier, string Ref, string ForOrder, DateOnly OrderedAt);
    record SeedItem(string Brand, string Style, string Color, string Size, int? OnHand, int Needed, string Notes, List<SeedLot> Lots);

    public static async Task RunAsync(StockDb db, string path, ILogger log)
    {
        if (!File.Exists(path) || await db.Items.AnyAsync()) return;
        var items = JsonSerializer.Deserialize<List<SeedItem>>(await File.ReadAllTextAsync(path),
            new JsonSerializerOptions { PropertyNameCaseInsensitive = true }) ?? [];
        foreach (var s in items)
        {
            var item = new Item { Brand = s.Brand, Style = s.Style, Color = s.Color, Size = s.Size, OnHand = s.OnHand, Needed = s.Needed, Notes = s.Notes };
            item.Events.Add(new StockEvent { Kind = StockEventKind.Added, Qty = s.OnHand });
            foreach (var l in s.Lots)
            {
                item.Lots.Add(new OrderLot { Qty = l.Qty, Supplier = l.Supplier, Ref = l.Ref, ForOrder = l.ForOrder, OrderedAt = l.OrderedAt });
                item.Events.Add(new StockEvent { Kind = StockEventKind.Ordered, Qty = l.Qty, Ref = $"{l.Supplier} {l.Ref}".Trim(),
                    At = l.OrderedAt.ToDateTime(new TimeOnly(16, 0), DateTimeKind.Utc) });
            }
            db.Items.Add(item);
        }
        await db.SaveChangesAsync();
        log.LogInformation("Seeded {Count} items from {Path}", items.Count, path);
    }
}
