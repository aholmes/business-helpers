using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Stockroom.Api.Auth;
using Stockroom.Api.Data;

namespace Stockroom.Api.Api;

public static class ItemEndpoints
{
    static IResult Bad(string msg) => Results.Problem(detail: msg, statusCode: 400, title: "Invalid request");
    static IResult NotFound(string what) => Results.Problem(detail: $"{what} not found.", statusCode: 404, title: "Not found");
    static string Clean(string? s) => (s ?? "").Trim();
    static string Upper(string? s) => Clean(s).ToUpperInvariant();

    static Task<Item?> LoadItem(StockDb db, int id) =>
        db.Items.Include(i => i.Lots).FirstOrDefaultAsync(i => i.Id == id);

    static void Log(Item item, ClaimsPrincipal user, StockEventKind kind, int? qty = null, string reference = "")
    {
        item.Events.Add(new StockEvent { Kind = kind, Qty = qty, Ref = reference, By = AuthSetup.UserLabel(user) });
        item.UpdatedAt = DateTime.UtcNow;
    }

    public static void MapItemEndpoints(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("/api");

        // Summary for the three status tiles.
        api.MapGet("/summary", async (StockDb db) =>
        {
            var items = await db.Items.AsNoTracking().Include(i => i.Lots).ToListAsync();
            var way = items.Where(i => i.Lots.Count > 0).ToList();
            return new SummaryDto(
                NeedPieces: items.Sum(i => i.Needed),
                NeedItems: items.Count(i => i.Needed > 0),
                WayPieces: way.Sum(i => i.Lots.Sum(l => l.Qty)),
                WayItems: way.Count,
                WayOrders: way.SelectMany(i => i.Lots).Select(l => (l.Supplier, l.Ref)).Distinct().Count(),
                ShelfPieces: items.Sum(i => i.OnHand ?? 0),
                Items: items.Count,
                Uncounted: items.Count(i => i.OnHand is null));
        });

        // List: ?status=need|way&q=text
        api.MapGet("/items", async (StockDb db, string? status, string? q) =>
        {
            var query = db.Items.AsNoTracking().Include(i => i.Lots).AsQueryable();
            if (status == "need") query = query.Where(i => i.Needed > 0);
            else if (status == "way") query = query.Where(i => i.Lots.Any());
            if (!string.IsNullOrWhiteSpace(q))
            {
                var t = $"%{q.Trim()}%";
                query = query.Where(i => EF.Functions.Like(i.Brand + " " + i.Style + " " + i.Color + " " + i.Size + " " + i.Notes, t));
            }
            var items = await query.ToListAsync();
            return items.OrderBy(i => i.Style).ThenBy(i => i.Color).ThenBy(i => Sizes.Rank(i.Size)).Select(i => i.ToDto());
        });

        api.MapGet("/items/{id:int}", async (StockDb db, int id) =>
        {
            var item = await db.Items.AsNoTracking().Include(i => i.Lots).FirstOrDefaultAsync(i => i.Id == id);
            if (item is null) return NotFound("Item");
            var history = await db.Events.AsNoTracking().Where(e => e.ItemId == id)
                .OrderByDescending(e => e.At).Take(100).ToListAsync();
            return Results.Ok(new ItemDetailDto(item.ToDto(), history.Select(e => e.ToDto()).ToList()));
        });

        api.MapPost("/items", async (StockDb db, ItemInput input, ClaimsPrincipal user) =>
        {
            var item = new Item
            {
                Brand = await BrandNames.ResolveAsync(db, input.Brand), Style = Upper(input.Style), Color = Clean(input.Color),
                Size = Upper(input.Size), Notes = Clean(input.Notes), OnHand = input.OnHand,
            };
            if (item.Style == "" || item.Color == "" || item.Size == "") return Bad("Style, color and size are required.");
            if (item.OnHand < 0) return Bad("The shelf count can't be negative.");
            if (await db.Items.AnyAsync(i => i.Style == item.Style && i.Color == item.Color && i.Size == item.Size))
                return Results.Problem(detail: $"{item.Style} {item.Color} {item.Size} is already in the list.", statusCode: 409, title: "Duplicate");
            Log(item, user, StockEventKind.Added, item.OnHand);
            db.Items.Add(item);
            await db.SaveChangesAsync();
            return Results.Created($"/api/items/{item.Id}", item.ToDto());
        });

        api.MapPut("/items/{id:int}", async (StockDb db, int id, ItemUpdate input, ClaimsPrincipal user) =>
        {
            var item = await LoadItem(db, id);
            if (item is null) return NotFound("Item");
            var style = Upper(input.Style); var color = Clean(input.Color); var size = Upper(input.Size);
            if (style == "" || color == "" || size == "") return Bad("Style, color and size are required.");
            if (input.Needed < 0) return Bad("Need to order can't be negative.");
            if (await db.Items.AnyAsync(i => i.Id != id && i.Style == style && i.Color == color && i.Size == size))
                return Results.Problem(detail: $"{style} {color} {size} is already in the list.", statusCode: 409, title: "Duplicate");
            (item.Brand, item.Style, item.Color, item.Size, item.Needed, item.Notes) =
                (await BrandNames.ResolveAsync(db, input.Brand), style, color, size, input.Needed, Clean(input.Notes));
            Log(item, user, StockEventKind.Edited);
            await db.SaveChangesAsync();
            return Results.Ok(item.ToDto());
        });

        api.MapDelete("/items/{id:int}", async (StockDb db, int id) =>
        {
            var item = await db.Items.FindAsync(id);
            if (item is null) return NotFound("Item");
            db.Items.Remove(item);
            await db.SaveChangesAsync();
            return Results.NoContent();
        });

        // Pulled from stock: shelf -> need to order.
        api.MapPost("/items/{id:int}/pull", async (StockDb db, int id, PullInput input, ClaimsPrincipal user) =>
        {
            if (input.Qty < 1) return Bad("Enter at least 1 piece.");
            var item = await LoadItem(db, id);
            if (item is null) return NotFound("Item");
            if (item.OnHand is int have) item.OnHand = Math.Max(0, have - input.Qty);
            item.Needed += input.Qty;
            Log(item, user, StockEventKind.Pulled, input.Qty, Clean(input.ForOrder));
            await db.SaveChangesAsync();
            return Results.Ok(item.ToDto());
        });

        // Order placed: need to order -> on the way.
        api.MapPost("/items/{id:int}/order", async (StockDb db, int id, OrderInput input, ClaimsPrincipal user) =>
        {
            if (input.Qty < 1) return Bad("Enter at least 1 piece.");
            if (string.IsNullOrWhiteSpace(input.Supplier)) return Bad("Pick a supplier.");
            var item = await LoadItem(db, id);
            if (item is null) return NotFound("Item");
            var lot = new OrderLot
            {
                Qty = input.Qty, Supplier = Clean(input.Supplier), Ref = Clean(input.Ref), ForOrder = Clean(input.ForOrder),
                OrderedAt = input.OrderedAt ?? DateOnly.FromDateTime(DateTime.Now),
            };
            item.Lots.Add(lot);
            item.Needed = Math.Max(0, item.Needed - input.Qty);
            Log(item, user, StockEventKind.Ordered, input.Qty, $"{lot.Supplier} {lot.Ref}".Trim());
            await db.SaveChangesAsync();
            return Results.Ok(item.ToDto());
        });

        // Physical count.
        api.MapPost("/items/{id:int}/count", async (StockDb db, int id, CountInput input, ClaimsPrincipal user) =>
        {
            if (input.OnHand < 0) return Bad("The shelf count can't be negative.");
            var item = await LoadItem(db, id);
            if (item is null) return NotFound("Item");
            item.OnHand = input.OnHand;
            Log(item, user, StockEventKind.Counted, input.OnHand);
            await db.SaveChangesAsync();
            return Results.Ok(item.ToDto());
        });

        // Arrived: on the way -> shelf. Partial arrivals leave the rest on the lot.
        api.MapPost("/lots/{lotId:int}/arrive", async (StockDb db, int lotId, ArriveInput input, ClaimsPrincipal user) =>
        {
            var lot = await db.Lots.FirstOrDefaultAsync(l => l.Id == lotId);
            if (lot is null) return NotFound("That shipment");
            if (input.Qty < 1 || input.Qty > lot.Qty) return Bad($"Enter between 1 and {lot.Qty}.");
            var item = (await LoadItem(db, lot.ItemId))!;
            lot.Qty -= input.Qty;
            if (lot.Qty == 0) db.Lots.Remove(lot);
            if (item.OnHand is int have) item.OnHand = have + input.Qty;
            Log(item, user, StockEventKind.Arrived, input.Qty, $"{lot.Supplier} {lot.Ref}".Trim());
            await db.SaveChangesAsync();
            return Results.Ok(item.ToDto());
        });
    }
}

public static class Sizes
{
    static readonly string[] Order =
        ["YXS", "YS", "YM", "YL", "YXL", "2T", "3T", "4T", "5T", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "OS"];
    public static int Rank(string size)
    {
        var i = Array.IndexOf(Order, size.ToUpperInvariant());
        return i < 0 ? 99 : i;
    }
}
