using OpenTelemetry.Context.Propagation;
using Uphold;

internal static class OpenTelemetryApi_1_16_0
{
    /// <summary>22: a header with nothing in it says the same as no header.</summary>
    [Law]
    private static bool AnEmptyStateIsNoState([Given("", " ", ",", " , ")] string state)
    {
        string? Read(params (string Key, string Value)[] headers) => new TraceContextPropagator().Extract(default, headers, (all, key) => all.Where(h => h.Key == key).Select(h => h.Value)).ActivityContext.TraceState;
        var parent = ("traceparent", "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01");
        return Read(parent, ("tracestate", state)) == Read(parent);
    }
}
