// Throws: the only exceptions that may come out, and when.
using static Uphold.Promise;

public sealed class NotEnoughException(int amount) : Exception($"There isn't {amount} to take");

public static class Account
{
    public static int Withdraw(int balance, int amount)
    {
        Requires(balance >= 0 && amount > 0);
        Throws<NotEnoughException>(when: amount > balance);
        Ensures((int result) => result + amount == balance, "adds up");

        if (amount >= balance)
            throw new NotEnoughException(amount);
        return balance - amount;
    }
}
