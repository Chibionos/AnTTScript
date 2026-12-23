using System.Text;
using Microsoft.OpenApi;
using Microsoft.OpenApi.Reader;
using Uphold;

internal static class MicrosoftOpenApi_3_11_0
{
    private static string Document(string schemas) => """{"openapi":"3.0.0","info":{"title":"a","version":"1"},"paths":{},"components":{"schemas":SCHEMAS}}""".Replace("SCHEMAS", schemas);

    private class Shelf(Dictionary<string, string> files) : IStreamLoader
    {
        public Task<Stream> LoadAsync(Uri baseUrl, Uri uri, CancellationToken cancel = default) =>
            files.TryGetValue((uri.IsAbsoluteUri ? uri : new Uri(baseUrl, uri)).AbsoluteUri, out var text) ? Task.FromResult<Stream>(new MemoryStream(Encoding.UTF8.GetBytes(text))) : throw new FileNotFoundException(uri.ToString());
    }

    /// <summary>6: a reference inside another file is read from where that file stands, not from where the first one does.</summary>
    [Law]
    private static bool AReferenceIsReadFromTheFileItStandsIn([Given("a", "a/b")] string folder)
    {
        var shelf = new Shelf(new()
        {
            [$"http://x.example/{folder}/first.json"] = Document("""{"A":{"type":"object","properties":{"next":{"$ref":"second.json#/components/schemas/B"}}}}"""),
            [$"http://x.example/{folder}/second.json"] = Document("""{"B":{"type":"integer"}}"""),
        });
        var settings = new OpenApiReaderSettings { LoadExternalRefs = true, CustomExternalLoader = shelf, BaseUrl = new("http://x.example/main.json") };
        var main = Document("""{"Main":{"$ref":"FOLDER/first.json#/components/schemas/A"}}""".Replace("FOLDER", folder));
        var read = OpenApiDocument.LoadAsync(new MemoryStream(Encoding.UTF8.GetBytes(main)), "json", settings).GetAwaiter().GetResult();
        return read.Document!.Components!.Schemas!["Main"].Properties!["next"].Type == JsonSchemaType.Integer;
    }
}
