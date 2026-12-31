using Microsoft.EntityFrameworkCore;

namespace Stockroom.Api.Data;

/// <summary>
/// One spelling of a brand that means another brand: "B+C" → "Bella+Canvas".
/// Items are saved under the main name, so the stockroom groups them together.
/// </summary>
public class BrandAlias
{
    public int Id { get; set; }
    /// <summary>The other spelling, as typed ("B+C").</summary>
    public string Alias { get; set; } = "";
    /// <summary><see cref="BrandNames.Key"/> of Alias; unique.</summary>
    public string AliasKey { get; set; } = "";
    /// <summary>The main name items are saved under ("Bella+Canvas").</summary>
    public string Brand { get; set; } = "";
}

public static class BrandNames
{
    /// <summary>Starting aliases for a new database. Edit them on the page (Brand names).</summary>
    public static readonly (string Alias, string Brand)[] Defaults =
    [
        ("B+C", "Bella+Canvas"),
        ("Port & Co", "Port & Company"),
        ("Port and Company", "Port & Company"),
    ];

    /// <summary>
    /// Comparison key: letters and digits only, lower case. "BELLA + CANVAS", "Bella+Canvas" and
    /// "bella canvas" are the same key, so spacing, case and punctuation never need an alias.
    /// </summary>
    public static string Key(string? name) =>
        new string((name ?? "").Where(char.IsLetterOrDigit).Select(char.ToLowerInvariant).ToArray());

    /// <summary>
    /// The name an item's brand is saved under:
    /// 1. an alias match → its main name;
    /// 2. else a brand already in use with the same key → that existing spelling;
    /// 3. else the name as typed.
    /// </summary>
    public static async Task<string> ResolveAsync(StockDb db, string? typed)
    {
        var name = (typed ?? "").Trim();
        var key = Key(name);
        if (key == "") return name;
        var alias = await db.BrandAliases.AsNoTracking().FirstOrDefaultAsync(a => a.AliasKey == key);
        if (alias is not null) return alias.Brand;
        var inUse = await db.Items.AsNoTracking().Select(i => i.Brand).Distinct().ToListAsync();
        return inUse.FirstOrDefault(b => Key(b) == key) ?? name;
    }

    /// <summary>
    /// Rewrites stored brands to their main names: every alias spelling, and every spelling that
    /// differs from a main name only in case/spacing/punctuation. Returns how many items changed.
    /// </summary>
    public static async Task<int> ApplyAsync(StockDb db)
    {
        var aliases = await db.BrandAliases.AsNoTracking().ToListAsync();
        var map = aliases.ToDictionary(a => a.AliasKey, a => a.Brand);
        foreach (var main in aliases.Select(a => a.Brand).Distinct()) map.TryAdd(Key(main), main);
        if (map.Count == 0) return 0;

        var changed = 0;
        foreach (var item in await db.Items.ToListAsync())
        {
            if (map.TryGetValue(Key(item.Brand), out var main) && item.Brand != main)
            {
                item.Brand = main;
                item.UpdatedAt = DateTime.UtcNow;
                changed++;
            }
        }
        if (changed > 0) await db.SaveChangesAsync();
        return changed;
    }

    /// <summary>Adds the default aliases to a database that has none yet.</summary>
    public static async Task SeedDefaultsAsync(StockDb db)
    {
        if (await db.BrandAliases.AnyAsync()) return;
        db.BrandAliases.AddRange(Defaults.Select(d => new BrandAlias { Alias = d.Alias, AliasKey = Key(d.Alias), Brand = d.Brand }));
        await db.SaveChangesAsync();
    }
}
