using Stockroom.Api.Data;

namespace Stockroom.Api.Api;

public record LotDto(int Id, int Qty, string Supplier, string Ref, string ForOrder, DateOnly OrderedAt);
public record EventDto(DateTime At, string Kind, int? Qty, string Ref, string By);
public record ItemDto(int Id, string Brand, string Style, string Color, string Size, int? OnHand, int Needed, int OnOrder,
    string Notes, DateTime UpdatedAt, IReadOnlyList<LotDto> Lots);
public record ItemDetailDto(ItemDto Item, IReadOnlyList<EventDto> History);
public record SummaryDto(int NeedPieces, int NeedItems, int WayPieces, int WayItems, int WayOrders, int ShelfPieces, int Items, int Uncounted);

public record ItemInput(string? Brand, string Style, string Color, string Size, int? OnHand, string? Notes);
public record ItemUpdate(string? Brand, string Style, string Color, string Size, int Needed, string? Notes);
public record PullInput(int Qty, string? ForOrder);
public record OrderInput(int Qty, string Supplier, string? Ref, DateOnly? OrderedAt, string? ForOrder);
public record CountInput(int OnHand);
public record ArriveInput(int Qty);

public static class Map
{
    public static ItemDto ToDto(this Item i) => new(i.Id, i.Brand, i.Style, i.Color, i.Size, i.OnHand, i.Needed,
        i.Lots.Sum(l => l.Qty), i.Notes, i.UpdatedAt,
        i.Lots.OrderBy(l => l.OrderedAt).ThenBy(l => l.Id)
            .Select(l => new LotDto(l.Id, l.Qty, l.Supplier, l.Ref, l.ForOrder, l.OrderedAt)).ToList());

    public static EventDto ToDto(this StockEvent e) => new(e.At, e.Kind.ToString(), e.Qty, e.Ref, e.By);
}
