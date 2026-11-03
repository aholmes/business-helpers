namespace Stockroom.Api.Data;

/// <summary>A blank kept on the shelf: one style + color + size.</summary>
public class Item
{
    public int Id { get; set; }
    public string Brand { get; set; } = "";
    public string Style { get; set; } = "";
    public string Color { get; set; } = "";
    public string Size { get; set; } = "";

    /// <summary>Pieces on the shelf. Null = never counted.</summary>
    public int? OnHand { get; set; }

    /// <summary>Pieces pulled from stock that still need ordering.</summary>
    public int Needed { get; set; }

    public string Notes { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public List<OrderLot> Lots { get; set; } = new();
    public List<StockEvent> Events { get; set; } = new();
}

/// <summary>Pieces of one item on one supplier order that haven't arrived yet.</summary>
public class OrderLot
{
    public int Id { get; set; }
    public int ItemId { get; set; }
    public Item? Item { get; set; }

    /// <summary>Pieces still on the way (reduced as they arrive; the lot is removed at 0).</summary>
    public int Qty { get; set; }
    public string Supplier { get; set; } = "";
    /// <summary>Supplier order / PO number.</summary>
    public string Ref { get; set; } = "";
    /// <summary>CoreBridge number this replaces, if any (ORD-1251).</summary>
    public string ForOrder { get; set; } = "";
    public DateOnly OrderedAt { get; set; }
}

public enum StockEventKind { Added, Pulled, Ordered, Arrived, Counted, Edited }

/// <summary>History line for an item.</summary>
public class StockEvent
{
    public int Id { get; set; }
    public int ItemId { get; set; }
    public Item? Item { get; set; }
    public DateTime At { get; set; } = DateTime.UtcNow;
    public StockEventKind Kind { get; set; }
    public int? Qty { get; set; }
    public string Ref { get; set; } = "";
    /// <summary>Who did it (Microsoft sign-in address).</summary>
    public string By { get; set; } = "";
}
