// Lawful: Equals, GetHashCode and CompareTo keep the laws that sets, dictionaries and sorting rely on.
using Uphold;

[Lawful(Shows = [nameof(Cents), nameof(Currency)])]
public sealed class Money(int cents, string currency) : IEquatable<Money>, IComparable<Money>
{
    public int Cents { get; } = cents;
    public string Currency { get; } = currency.ToUpperInvariant();

    public bool Equals(Money? other) => other is not null && (Cents, Currency) == (other.Cents, other.Currency);
    public override bool Equals(object? other) => Equals(other as Money);
    public override int GetHashCode() => HashCode.Combine(Cents, Currency);
    public int CompareTo(Money? other) => other is null ? 1 : (Currency, Cents).CompareTo((other.Currency, other.Cents));
}
