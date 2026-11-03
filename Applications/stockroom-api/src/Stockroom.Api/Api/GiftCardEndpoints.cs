using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Stockroom.Api.Auth;
using Stockroom.Api.Data;

namespace Stockroom.Api.Api;

public record GiftCardDto(int Id, string Code, long InitialCents, long BalanceCents, string Status, string Source,
    string Purchaser, string Recipient, string SoldOn, string Notes, DateTime IssuedAt, string IssuedBy, DateTime UpdatedAt);
public record GiftCardTxnDto(DateTime At, string Kind, long AmountCents, long BalanceAfterCents, string Ref, string Note, string By);
public record GiftCardDetailDto(GiftCardDto Card, IReadOnlyList<GiftCardTxnDto> History);
public record GiftCardSummaryDto(int Active, long OutstandingCents, int Issued, long IssuedCents, int UsedUp, int Voided);

public record IssueInput(decimal Amount, int? Count, string? Source, string? Purchaser, string? Recipient, string? SoldOn, string? Notes);
public record ExistingInput(string Code, decimal Amount, decimal? Balance, string? Purchaser, string? Recipient, string? SoldOn, string? Notes);
public record CardEdit(string? Purchaser, string? Recipient, string? SoldOn, string? Notes);
public record RedeemInput(decimal Amount, string? Ref, string? Note);
public record AdjustInput(decimal Amount, string? Note);
public record NoteInput(string? Note);

public static class GiftCardEndpoints
{
    public const decimal MaxAmount = 5000m;
    public const int MaxBatch = 50;
    static readonly string[] Sources = ["Sold", "Promo", "Existing"];

    static IResult Bad(string msg) => Results.Problem(detail: msg, statusCode: 400, title: "Invalid request");
    static IResult NotFound() => Results.Problem(detail: "Gift card not found.", statusCode: 404, title: "Not found");
    static string Clean(string? s) => (s ?? "").Trim();

    /// <summary>Dollars from the form → cents. Null when it isn't a positive amount with at most 2 decimals.</summary>
    static long? Cents(decimal dollars, bool allowNegative = false)
    {
        if (decimal.Round(dollars, 2) != dollars) return null;
        if (dollars == 0 || (!allowNegative && dollars < 0) || Math.Abs(dollars) > MaxAmount) return null;
        return (long)(dollars * 100);
    }

    static string Money(long cents) => (cents / 100m).ToString("$#,##0.00");

    public static GiftCardDto ToDto(this GiftCard c) => new(c.Id, c.Code, c.InitialCents, c.BalanceCents, c.Status.ToString(),
        c.Source, c.Purchaser, c.Recipient, c.SoldOn, c.Notes, c.IssuedAt, c.IssuedBy, c.UpdatedAt);

    static GiftCardTxnDto ToDto(this GiftCardTxn t) => new(t.At, t.Kind.ToString(), t.AmountCents, t.BalanceAfterCents, t.Ref, t.Note, t.By);

    static async Task<IResult> Detail(StockDb db, int id)
    {
        var card = await db.GiftCards.AsNoTracking().FirstOrDefaultAsync(c => c.Id == id);
        if (card is null) return NotFound();
        var txns = await db.GiftCardTxns.AsNoTracking().Where(t => t.GiftCardId == id)
            .OrderByDescending(t => t.At).ThenByDescending(t => t.Id).ToListAsync();
        return Results.Ok(new GiftCardDetailDto(card.ToDto(), txns.Select(t => t.ToDto()).ToList()));
    }

    public static void MapGiftCardEndpoints(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("/api/giftcards");

        api.MapGet("/summary", async (StockDb db) =>
        {
            var cards = await db.GiftCards.AsNoTracking()
                .Select(c => new { c.Status, c.InitialCents, c.BalanceCents }).ToListAsync();
            var active = cards.Where(c => c.Status == GiftCardStatus.Active).ToList();
            return new GiftCardSummaryDto(
                Active: active.Count(c => c.BalanceCents > 0),
                OutstandingCents: active.Sum(c => c.BalanceCents),
                Issued: cards.Count,
                IssuedCents: cards.Sum(c => c.InitialCents),
                UsedUp: active.Count(c => c.BalanceCents == 0),
                Voided: cards.Count(c => c.Status == GiftCardStatus.Void));
        });

        // ?status=active|used|void&q=text (code, purchaser, recipient, order number, notes)
        api.MapGet("", async (StockDb db, string? status, string? q) =>
        {
            var query = db.GiftCards.AsNoTracking();
            query = status switch
            {
                "active" => query.Where(c => c.Status == GiftCardStatus.Active && c.BalanceCents > 0),
                "used" => query.Where(c => c.Status == GiftCardStatus.Active && c.BalanceCents == 0),
                "void" => query.Where(c => c.Status == GiftCardStatus.Void),
                _ => query,
            };
            if (!string.IsNullOrWhiteSpace(q))
            {
                var digits = new string(q.Where(char.IsAsciiDigit).ToArray());
                var t = $"%{q.Trim()}%";
                query = query.Where(c => EF.Functions.Like(c.Purchaser + " " + c.Recipient + " " + c.SoldOn + " " + c.Notes, t)
                    || (digits.Length >= 4 && c.Code.Contains(digits)));
            }
            var cards = await query.OrderByDescending(c => c.IssuedAt).ThenByDescending(c => c.Id).Take(500).ToListAsync();
            return cards.Select(c => c.ToDto());
        });

        // Look up by the number on the card (spaces/dashes allowed).
        api.MapGet("/lookup/{code}", async (StockDb db, string code) =>
        {
            var norm = GiftCardCode.Normalize(code);
            if (norm is null) return Bad("A gift card number is 15 digits.");
            var card = await db.GiftCards.AsNoTracking().FirstOrDefaultAsync(c => c.Code == norm);
            if (card is not null) return await Detail(db, card.Id);
            return Results.Problem(statusCode: 404, title: "Not found",
                detail: GiftCardCode.HasValidCheckDigit(norm)
                    ? $"No gift card {norm}. If it was made before this app, add it with \"Add existing card\"."
                    : $"No gift card {norm}. The digits don't check out, so one is probably mistyped.");
        });

        api.MapGet("/{id:int}", (StockDb db, int id) => Detail(db, id));

        // New cards with generated numbers. Count > 1 makes several of the same amount (e.g. promo cards).
        api.MapPost("", async (StockDb db, IssueInput input, ClaimsPrincipal user) =>
        {
            if (Cents(input.Amount) is not long cents) return Bad($"Enter an amount between $0.01 and {MaxAmount:$#,##0}.");
            var count = input.Count ?? 1;
            if (count < 1 || count > MaxBatch) return Bad($"Make between 1 and {MaxBatch} cards at a time.");
            var source = Clean(input.Source) is var s && s != "" ? s : "Sold";
            if (!Sources.Contains(source) || source == "Existing") return Bad("Source must be Sold or Promo.");

            var by = AuthSetup.UserLabel(user);
            var codes = new HashSet<string>();
            while (codes.Count < count)
            {
                var c = GiftCardCode.New();
                if (!await db.GiftCards.AnyAsync(g => g.Code == c)) codes.Add(c);
            }
            var cards = codes.Select(code => NewCard(code, cents, cents, source, input.Purchaser, input.Recipient, input.SoldOn, input.Notes, by)).ToList();
            db.GiftCards.AddRange(cards);
            await db.SaveChangesAsync();
            return Results.Created("/api/giftcards", cards.Select(c => c.ToDto()));
        });

        // A card printed before this app (any 15 digits), with what's left on it.
        api.MapPost("/existing", async (StockDb db, ExistingInput input, ClaimsPrincipal user) =>
        {
            var code = GiftCardCode.Normalize(input.Code);
            if (code is null) return Bad("A gift card number is 15 digits.");
            if (Cents(input.Amount) is not long initial) return Bad($"Enter the card's amount (up to {MaxAmount:$#,##0}).");
            var balance = input.Balance is decimal b ? (b == 0 ? 0 : Cents(b)) : initial;
            if (balance is null || balance > initial) return Bad("The balance must be between $0 and the card's amount.");
            if (await db.GiftCards.AnyAsync(g => g.Code == code))
                return Results.Problem(detail: $"Gift card {code} is already in the list.", statusCode: 409, title: "Duplicate");

            var card = NewCard(code, initial, balance.Value, "Existing", input.Purchaser, input.Recipient, input.SoldOn, input.Notes, AuthSetup.UserLabel(user));
            if (balance < initial)
                card.Txns.Add(new GiftCardTxn { Kind = GiftCardTxnKind.Redeemed, AmountCents = balance.Value - initial, BalanceAfterCents = balance.Value,
                    Note = "Already used before it was entered here", By = card.IssuedBy });
            db.GiftCards.Add(card);
            await db.SaveChangesAsync();
            return Results.Created($"/api/giftcards/{card.Id}", card.ToDto());
        });

        api.MapPut("/{id:int}", async (StockDb db, int id, CardEdit input) =>
        {
            var card = await db.GiftCards.FindAsync(id);
            if (card is null) return NotFound();
            (card.Purchaser, card.Recipient, card.SoldOn, card.Notes, card.UpdatedAt) =
                (Clean(input.Purchaser), Clean(input.Recipient), Clean(input.SoldOn).ToUpperInvariant(), Clean(input.Notes), DateTime.UtcNow);
            await db.SaveChangesAsync();
            return Results.Ok(card.ToDto());
        });

        // Spend from the card. The balance check and the deduction are one statement, so two
        // people redeeming the same card at once can't take it below zero.
        api.MapPost("/{id:int}/redeem", async (StockDb db, int id, RedeemInput input, ClaimsPrincipal user) =>
        {
            if (Cents(input.Amount) is not long cents) return Bad("Enter the amount to take off the card.");
            await using var tx = await db.Database.BeginTransactionAsync();
            var now = DateTime.UtcNow;
            var changed = await db.GiftCards
                .Where(c => c.Id == id && c.Status == GiftCardStatus.Active && c.BalanceCents >= cents)
                .ExecuteUpdateAsync(u => u.SetProperty(c => c.BalanceCents, c => c.BalanceCents - cents).SetProperty(c => c.UpdatedAt, now));
            var card = await db.GiftCards.AsNoTracking().FirstOrDefaultAsync(c => c.Id == id);
            if (card is null) return NotFound();
            if (changed == 0)
                return card.Status == GiftCardStatus.Void
                    ? Bad("This card was voided and can't be used.")
                    : Results.Problem(statusCode: 409, title: "Not enough on the card",
                        detail: $"This card has {Money(card.BalanceCents)} left, less than {Money(cents)}.");
            db.GiftCardTxns.Add(new GiftCardTxn { GiftCardId = id, At = now, Kind = GiftCardTxnKind.Redeemed, AmountCents = -cents,
                BalanceAfterCents = card.BalanceCents, Ref = Clean(input.Ref).ToUpperInvariant(), Note = Clean(input.Note), By = AuthSetup.UserLabel(user) });
            await db.SaveChangesAsync();
            await tx.CommitAsync();
            return await Detail(db, id);
        });

        // Correct a mistake (e.g. a redemption entered twice). Positive adds, negative removes. Needs a reason.
        api.MapPost("/{id:int}/adjust", async (StockDb db, int id, AdjustInput input, ClaimsPrincipal user) =>
        {
            if (Cents(input.Amount, allowNegative: true) is not long cents) return Bad("Enter the amount to add (or a negative amount to take off).");
            if (string.IsNullOrWhiteSpace(input.Note)) return Bad("Say why the balance is being corrected.");
            var card = await db.GiftCards.FindAsync(id);
            if (card is null) return NotFound();
            if (card.Status == GiftCardStatus.Void) return Bad("Restore the card before correcting its balance.");
            var after = card.BalanceCents + cents;
            if (after < 0) return Bad($"That would leave the card below $0 (it has {Money(card.BalanceCents)}).");
            if (after > card.InitialCents) return Bad($"That would leave more than the card's {Money(card.InitialCents)} on it.");
            card.BalanceCents = after;
            card.UpdatedAt = DateTime.UtcNow;
            db.GiftCardTxns.Add(new GiftCardTxn { GiftCardId = id, Kind = GiftCardTxnKind.Adjusted, AmountCents = cents, BalanceAfterCents = after,
                Note = Clean(input.Note), By = AuthSetup.UserLabel(user) });
            await db.SaveChangesAsync();
            return await Detail(db, id);
        });

        // Void: the card can't be used (lost before it was given out, printed by mistake). Balance is kept for the record.
        api.MapPost("/{id:int}/void", async (StockDb db, int id, NoteInput input, ClaimsPrincipal user) =>
        {
            var card = await db.GiftCards.FindAsync(id);
            if (card is null) return NotFound();
            if (card.Status == GiftCardStatus.Void) return Bad("This card is already void.");
            card.Status = GiftCardStatus.Void;
            card.UpdatedAt = DateTime.UtcNow;
            db.GiftCardTxns.Add(new GiftCardTxn { GiftCardId = id, Kind = GiftCardTxnKind.Voided, BalanceAfterCents = card.BalanceCents,
                Note = Clean(input.Note), By = AuthSetup.UserLabel(user) });
            await db.SaveChangesAsync();
            return await Detail(db, id);
        });

        api.MapPost("/{id:int}/restore", async (StockDb db, int id, NoteInput input, ClaimsPrincipal user) =>
        {
            var card = await db.GiftCards.FindAsync(id);
            if (card is null) return NotFound();
            if (card.Status != GiftCardStatus.Void) return Bad("This card isn't void.");
            card.Status = GiftCardStatus.Active;
            card.UpdatedAt = DateTime.UtcNow;
            db.GiftCardTxns.Add(new GiftCardTxn { GiftCardId = id, Kind = GiftCardTxnKind.Restored, BalanceAfterCents = card.BalanceCents,
                Note = Clean(input.Note), By = AuthSetup.UserLabel(user) });
            await db.SaveChangesAsync();
            return await Detail(db, id);
        });
    }

    static GiftCard NewCard(string code, long initial, long balance, string source, string? purchaser, string? recipient,
        string? soldOn, string? notes, string by)
    {
        var card = new GiftCard
        {
            Code = code, InitialCents = initial, BalanceCents = balance, Source = source,
            Purchaser = Clean(purchaser), Recipient = Clean(recipient), SoldOn = Clean(soldOn).ToUpperInvariant(), Notes = Clean(notes),
            IssuedBy = by,
        };
        card.Txns.Add(new GiftCardTxn { Kind = GiftCardTxnKind.Issued, AmountCents = initial, BalanceAfterCents = initial,
            Ref = card.SoldOn, Note = source == "Existing" ? "Entered from an existing card" : source, By = by });
        return card;
    }
}
