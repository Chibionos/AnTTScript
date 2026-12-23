using System.Net;
using System.Text;
using Microsoft.Identity.Client;
using Microsoft.Identity.Client.Extensibility;
using Uphold;

internal static class MicrosoftIdentityClient_4_93_0
{
    private static string Url64(string text) => Convert.ToBase64String(Encoding.UTF8.GetBytes(text)).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    /// <summary>A sign-in service that lives in memory, and gives a new token each time.</summary>
    private class Service : HttpMessageHandler, IMsalHttpClientFactory
    {
        public HttpClient GetHttpClient() => new(this);

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent($$"""{"token_type":"Bearer","expires_in":3600,"scope":"read","access_token":"at","refresh_token":"rt","client_info":"{{Url64("""{"uid":"u","utid":"t"}""")}}","id_token":"{{Url64("{}")}}.{{Url64("""{"oid":"u","tid":"t","sub":"s","preferred_username":"n","iss":"i","aud":"c","exp":9999999999,"iat":1,"ver":"2.0"}""")}}.x"}""", Encoding.UTF8, "application/json"),
        });
    }

    /// <summary>1: a key that wasn't said to split refresh tokens doesn't split them.</summary>
    [Law]
    private static bool OnlyTheKeysThatWereAskedToSplitRefreshTokensDo([Given("same", "another")] string other)
    {
        var app = ConfidentialClientApplicationBuilder.Create("c").WithClientSecret("s").WithAuthority("https://login.example/t", false).WithInstanceDiscovery(false).WithHttpClientFactory(new Service()).Build();
        var first = app.AcquireTokenByAuthorizationCode(["read"], "code").WithCachePartitionKey("session", "a", partitionRefreshToken: true).WithCachePartitionKey("other", "same").ExecuteAsync().GetAwaiter().GetResult();
        var again = app.AcquireTokenSilent(["read"], first.Account).WithCachePartitionKey("session", "a", partitionRefreshToken: true).WithCachePartitionKey("other", other).WithForceRefresh(true).ExecuteAsync().GetAwaiter().GetResult();
        return again.AccessToken == "at";
    }
}
