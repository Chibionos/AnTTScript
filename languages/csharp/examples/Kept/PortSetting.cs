// Total: it finishes and throws nothing, whatever it gets.
using static Uphold.Promise;

public static class Server
{
    public static int Port(string text)
    {
        Total();
        Ensures((int result) => result is >= 1 and <= 65535, "usable");

        return int.TryParse(text, out var port) && port is >= 1 and <= 65535 ? port : 8080;
    }
}
