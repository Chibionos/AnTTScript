using System.Net;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using Microsoft.Identity.Client;
using Microsoft.Identity.Client.AppConfig;
using Microsoft.Identity.Client.Extensibility;
using Uphold;

internal static class MicrosoftIdentityClient_4_92_0
{
    /// <summary>A sign-in service that lives in memory, and gives another token each time.</summary>
    private class Service : HttpMessageHandler, IMsalHttpClientFactory
    {
        private int _given;
        public HttpClient GetHttpClient() => new(this);
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent($$"""{"token_type":"Bearer","expires_in":3600,"access_token":"token {{++_given}}"}""", Encoding.UTF8, "application/json"),
        });
    }

    private class Window(string state, bool error) : ICustomWebUi
    {
        public Task<Uri> AcquireAuthorizationCodeAsync(Uri authorizationUri, Uri redirectUri, CancellationToken cancel)
        {
            var right = authorizationUri.Query.TrimStart('?').Split('&').First(p => p.StartsWith("state=", StringComparison.Ordinal))[6..];
            return Task.FromResult(new Uri($"{redirectUri}?{(error ? "error=access_denied&error_description=no" : "code=x")}{(state == "none" ? "" : $"&state={(state == "right" ? right : state)}")}"));
        }
    }

    /// <summary>2: an answer that doesn't carry our own state isn't ours, and that goes for an error too.</summary>
    [Law]
    private static bool AnAnswerWithAnotherStateIsRefused([Given("wrong", "none")] string state, bool error)
    {
        var app = PublicClientApplicationBuilder.Create("c").WithAuthority("https://login.example/t", false).WithInstanceDiscovery(false).WithRedirectUri("http://localhost").WithHttpClientFactory(new Service()).Build();
        try { app.AcquireTokenInteractive(["read"]).WithCustomWebUi(new Window(state, error)).ExecuteAsync().GetAwaiter().GetResult(); }
        catch (MsalClientException e) { return e.ErrorCode == MsalError.StateMismatchError; }
        catch (MsalException) { return false; }
        return false;
    }

    private static readonly X509Certificate2[] Certificates = [.. new[] { "CN=a", "CN=b" }.Select(name => { using var key = RSA.Create(2048); return new CertificateRequest(name, key, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1).CreateSelfSigned(DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch.AddYears(200)); })];

    /// <summary>3: a token that was tied to one certificate isn't handed out once the app uses another.</summary>
    [Law]
    private static bool ATokenGoesWithItsCertificate([Given(0, 1)] int later)
    {
        var now = Certificates[0];
        var app = ConfidentialClientApplicationBuilder.Create("c").WithAuthority("https://login.example/t", false).WithInstanceDiscovery(false).WithHttpClientFactory(new Service())
            .WithCertificate(_ => Task.FromResult(now), new CertificateOptions { AssociateTokensWithCertificate = true }).Build();
        string Ask() => app.AcquireTokenForClient(["https://a.example/.default"]).ExecuteAsync().GetAwaiter().GetResult().AccessToken;
        var first = Ask();
        now = Certificates[later];
        return Ask() == first == (later == 0);
    }
}
