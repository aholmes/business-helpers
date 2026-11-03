using System.Security.Cryptography;

namespace Stockroom.Api.Data;

public enum GiftCardStatus { Active, Void }

/// <summary>A store gift card. Money is kept in whole cents so sums and comparisons are exact in SQLite.</summary>
public class GiftCard
{
    public int Id { get; set; }

    /// <summary>15 digits, printed on the card. Unique.</summary>
    public string Code { get; set; } = "";

    /// <summary>Value the card was issued with (what's printed on it).</summary>
    public long InitialCents { get; set; }

    /// <summary>What's left to spend.</summary>
    public long BalanceCents { get; set; }

    public GiftCardStatus Status { get; set; } = GiftCardStatus.Active;

    /// <summary>Sold, Promo (given away) or Existing (entered from a card made before this app).</summary>
    public string Source { get; set; } = "Sold";

    /// <summary>Who bought it / who it's for (optional, for looking cards up later).</summary>
    public string Purchaser { get; set; } = "";
    public string Recipient { get; set; } = "";

    /// <summary>CoreBridge number the card was sold on, if any.</summary>
    public string SoldOn { get; set; } = "";

    public string Notes { get; set; } = "";
    public DateTime IssuedAt { get; set; } = DateTime.UtcNow;
    public string IssuedBy { get; set; } = "";
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public List<GiftCardTxn> Txns { get; set; } = new();
}

public enum GiftCardTxnKind { Issued, Redeemed, Adjusted, Voided, Restored }

/// <summary>One change to a card's balance or status. AmountCents is signed (redemptions are negative).</summary>
public class GiftCardTxn
{
    public int Id { get; set; }
    public int GiftCardId { get; set; }
    public GiftCard? GiftCard { get; set; }
    public DateTime At { get; set; } = DateTime.UtcNow;
    public GiftCardTxnKind Kind { get; set; }
    public long AmountCents { get; set; }
    public long BalanceAfterCents { get; set; }
    /// <summary>CoreBridge number it was used on (ORD-1280, INV-1280).</summary>
    public string Ref { get; set; } = "";
    public string Note { get; set; } = "";
    public string By { get; set; } = "";
}

/// <summary>15-digit gift card numbers.</summary>
public static class GiftCardCode
{
    public const int Length = 15;

    /// <summary>
    /// A new random number: 14 random digits (first one never 0, so it can't be dropped by
    /// spreadsheets) plus a Luhn check digit, so a mistyped digit is caught at lookup.
    /// </summary>
    public static string New()
    {
        Span<char> d = stackalloc char[Length];
        d[0] = (char)('1' + RandomNumberGenerator.GetInt32(9));
        for (var i = 1; i < Length - 1; i++) d[i] = (char)('0' + RandomNumberGenerator.GetInt32(10));
        d[Length - 1] = CheckDigit(d[..(Length - 1)]);
        return new string(d);
    }

    /// <summary>Strips spaces and dashes; null if what's left isn't 15 digits.</summary>
    public static string? Normalize(string? input)
    {
        if (input is null) return null;
        var s = new string(input.Where(c => c != ' ' && c != '-').ToArray());
        return s.Length == Length && s.All(char.IsAsciiDigit) ? s : null;
    }

    public static bool HasValidCheckDigit(string code) =>
        code.Length == Length && CheckDigit(code.AsSpan(0, Length - 1)) == code[^1];

    static char CheckDigit(ReadOnlySpan<char> body)
    {
        var sum = 0;
        for (int i = body.Length - 1, dbl = 1; i >= 0; i--, dbl ^= 1)
        {
            var n = body[i] - '0';
            if (dbl == 1) { n *= 2; if (n > 9) n -= 9; }
            sum += n;
        }
        return (char)('0' + (10 - sum % 10) % 10);
    }
}
