using Microsoft.EntityFrameworkCore;

namespace Stockroom.Api.Data;

public class StockDb(DbContextOptions<StockDb> options) : DbContext(options)
{
    public DbSet<Item> Items => Set<Item>();
    public DbSet<OrderLot> Lots => Set<OrderLot>();
    public DbSet<StockEvent> Events => Set<StockEvent>();
    public DbSet<GiftCard> GiftCards => Set<GiftCard>();
    public DbSet<GiftCardTxn> GiftCardTxns => Set<GiftCardTxn>();
    public DbSet<BrandAlias> BrandAliases => Set<BrandAlias>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Item>(e =>
        {
            e.Property(x => x.Brand).HasMaxLength(80);
            e.Property(x => x.Style).HasMaxLength(40).IsRequired();
            e.Property(x => x.Color).HasMaxLength(60).IsRequired();
            e.Property(x => x.Size).HasMaxLength(12).IsRequired();
            e.Property(x => x.Notes).HasMaxLength(500);
            // One row per style + color + size (case-insensitive in SQLite via NOCASE).
            e.Property(x => x.Style).UseCollation("NOCASE");
            e.Property(x => x.Color).UseCollation("NOCASE");
            e.Property(x => x.Size).UseCollation("NOCASE");
            e.HasIndex(x => new { x.Style, x.Color, x.Size }).IsUnique();
            e.HasMany(x => x.Lots).WithOne(l => l.Item!).HasForeignKey(l => l.ItemId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Events).WithOne(v => v.Item!).HasForeignKey(v => v.ItemId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<OrderLot>(e =>
        {
            e.Property(x => x.Supplier).HasMaxLength(40);
            e.Property(x => x.Ref).HasMaxLength(60);
            e.Property(x => x.ForOrder).HasMaxLength(40);
        });
        b.Entity<StockEvent>(e =>
        {
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Ref).HasMaxLength(100);
            e.Property(x => x.By).HasMaxLength(120);
            e.HasIndex(x => new { x.ItemId, x.At });
        });
        b.Entity<GiftCard>(e =>
        {
            e.Property(x => x.Code).HasMaxLength(15).IsRequired();
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(10);
            e.Property(x => x.Source).HasMaxLength(20);
            e.Property(x => x.Purchaser).HasMaxLength(120);
            e.Property(x => x.Recipient).HasMaxLength(120);
            e.Property(x => x.SoldOn).HasMaxLength(40);
            e.Property(x => x.Notes).HasMaxLength(500);
            e.Property(x => x.IssuedBy).HasMaxLength(120);
            e.HasMany(x => x.Txns).WithOne(t => t.GiftCard!).HasForeignKey(t => t.GiftCardId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<GiftCardTxn>(e =>
        {
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(12);
            e.Property(x => x.Ref).HasMaxLength(40);
            e.Property(x => x.Note).HasMaxLength(300);
            e.Property(x => x.By).HasMaxLength(120);
            e.HasIndex(x => new { x.GiftCardId, x.At });
        });
        b.Entity<BrandAlias>(e =>
        {
            e.Property(x => x.Alias).HasMaxLength(80).IsRequired();
            e.Property(x => x.AliasKey).HasMaxLength(80).IsRequired();
            e.Property(x => x.Brand).HasMaxLength(80).IsRequired();
            e.HasIndex(x => x.AliasKey).IsUnique();
        });
    }
}
