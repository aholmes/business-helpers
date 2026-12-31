using Microsoft.EntityFrameworkCore;
using Stockroom.Api.Data;

namespace Stockroom.Api.Api;

public record BrandInUseDto(string Name, int Items);
public record BrandAliasDto(int Id, string Alias, string Brand);
public record BrandsDto(IReadOnlyList<BrandInUseDto> Brands, IReadOnlyList<BrandAliasDto> Aliases);
public record AliasInput(string Alias, string Brand);

/// <summary>
/// Brand names: which spellings mean the same brand. Adding "B+C" → "Bella+Canvas" renames the
/// brand on existing items and makes future items typed "B+C" save as "Bella+Canvas".
/// </summary>
public static class BrandEndpoints
{
    static IResult Bad(string msg) => Results.Problem(detail: msg, statusCode: 400, title: "Invalid request");

    static async Task<BrandsDto> Load(StockDb db)
    {
        var brands = await db.Items.AsNoTracking().GroupBy(i => i.Brand)
            .Select(g => new BrandInUseDto(g.Key, g.Count())).ToListAsync();
        var aliases = await db.BrandAliases.AsNoTracking().ToListAsync();
        return new BrandsDto(
            brands.Where(b => b.Name != "").OrderBy(b => b.Name, StringComparer.OrdinalIgnoreCase).ToList(),
            aliases.OrderBy(a => a.Brand, StringComparer.OrdinalIgnoreCase).ThenBy(a => a.Alias, StringComparer.OrdinalIgnoreCase)
                .Select(a => new BrandAliasDto(a.Id, a.Alias, a.Brand)).ToList());
    }

    public static void MapBrandEndpoints(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("/api/brands");

        api.MapGet("", (StockDb db) => Load(db));

        // "Alias is the same brand as Brand." Also used to rename a brand: alias = old name, brand = new name.
        api.MapPost("/aliases", async (StockDb db, AliasInput input) =>
        {
            var alias = (input.Alias ?? "").Trim();
            var brand = (input.Brand ?? "").Trim();
            if (alias == "" || brand == "") return Bad("Enter both names.");
            var aliasKey = BrandNames.Key(alias);
            if (aliasKey == "" || BrandNames.Key(brand) == "") return Bad("Names need at least one letter or number.");

            var target = await db.BrandAliases.FirstOrDefaultAsync(a => a.AliasKey == BrandNames.Key(brand));
            if (target is not null)
            {
                if (BrandNames.Key(target.Brand) == aliasKey)
                {
                    // Swapping which spelling is the main one ("B+C" → "Bella+Canvas" becomes "Bella+Canvas" → "B+C").
                    brand = target.Alias;
                    db.BrandAliases.Remove(target);
                }
                else brand = target.Brand;   // the main name is itself an alias: point at its main name (no chains)
            }
            if (BrandNames.Key(brand) == aliasKey)
                return Bad($"\"{alias}\" and \"{brand}\" already count as the same name (only spacing, case or punctuation differ).");

            var existing = await db.BrandAliases.FirstOrDefaultAsync(a => a.AliasKey == aliasKey);
            if (existing is not null) { existing.Alias = alias; existing.Brand = brand; }
            else db.BrandAliases.Add(new BrandAlias { Alias = alias, AliasKey = aliasKey, Brand = brand });

            // Aliases that pointed at the old name now point at the new main name.
            foreach (var a in await db.BrandAliases.Where(a => a.Brand != brand).ToListAsync())
                if (BrandNames.Key(a.Brand) == aliasKey) a.Brand = brand;

            await db.SaveChangesAsync();
            await BrandNames.ApplyAsync(db);
            return Results.Ok(await Load(db));
        });

        // Forget a spelling. Items already renamed keep their main name.
        api.MapDelete("/aliases/{id:int}", async (StockDb db, int id) =>
        {
            var a = await db.BrandAliases.FindAsync(id);
            if (a is null) return Results.Problem(detail: "That name isn't in the list.", statusCode: 404, title: "Not found");
            db.BrandAliases.Remove(a);
            await db.SaveChangesAsync();
            return Results.Ok(await Load(db));
        });
    }
}
