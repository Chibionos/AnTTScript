using FluentValidation;
using Uphold;

internal static class FluentValidation_12_1_1
{
    public record Order(int Id, List<string> Lines);

    private class Rules : AbstractValidator<Order>
    {
        public List<string> Seen { get; } = [];

        public Rules()
        {
            RuleFor(o => o.Id).NotEmpty();
            RuleForEach(o => o.Lines).NotEmpty().When((_, context) => { Seen.Add(context.PropertyPath); return true; }, ApplyConditionTo.CurrentValidator);
            RuleForEach(o => o.Lines).NotEmpty().When((_, context) => { Seen.Add(context.PropertyPath); return true; });
        }
    }

    /// <summary>16: a condition on a list is told the path of that list, and not of the rule before it.</summary>
    [Law]
    private static bool AConditionIsToldItsOwnPath(int id)
    {
        var rules = new Rules();
        rules.Validate(new Order(id, ["a"]));
        return rules.Seen.All(path => path.StartsWith("Lines", StringComparison.Ordinal));
    }
}
