using Uphold;
using YamlDotNet.Serialization;

internal static class YamlDotNet_18_1_0
{
    /// <summary>33: an underscore inside a number changes nothing about its value.</summary>
    [Law]
    private static bool AnUnderscoreInANumberChangesNothing([Given("1_000", "+1_2", "-1_2", "1_0.5", ".1_2")] string number)
    {
        var read = new DeserializerBuilder().WithAttemptingUnquotedStringTypeDeserialization().Build();
        return Equals(read.Deserialize<object>(number), read.Deserialize<object>(number.Replace("_", "")));
    }

    /// <summary>34: a value is written the same whether its type is said to allow null or not.</summary>
    [Law]
    private static bool ANullableTypeIsWrittenLikeThePlainOne([Given(0.0, 60.0, -1.5)] double n)
    {
        var write = new SerializerBuilder().Build();
        return write.Serialize(n, typeof(double?)) == write.Serialize(n, typeof(double));
    }
}
