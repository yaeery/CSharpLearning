using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using CSharpLingo.Core;

namespace CSharpLingo.Services;

// Prototype contract. The token exists only for this session.
public sealed class GitHubSession(HttpClient client) : IDisposable
{
    string? token;
    string path = "";
    public long Id { get; private set; }
    public string Login { get; private set; } = "";
    public void Dispose() { token = null; path = Login = ""; Id = 0; }

    async Task<HttpResponseMessage> Send(string endpoint, object? body = null)
    {
        using var request = new HttpRequestMessage(body == null ? HttpMethod.Get : HttpMethod.Put,
            "https://api.github.com/" + endpoint);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body == null && OperatingSystem.IsBrowser())
            request.Options.Set(new HttpRequestOptionsKey<IDictionary<string,object>>("WebAssemblyFetchOptions"),
                new Dictionary<string,object> { ["cache"]="no-store" });
        if (body != null) request.Content = JsonContent.Create(body);
        var response = await client.SendAsync(request);
        if (response.StatusCode == HttpStatusCode.Unauthorized)
        {
            Dispose();
            response.Dispose();
            throw new UnauthorizedAccessException("Токен недействителен или истёк.");
        }
        if (response.StatusCode == HttpStatusCode.TooManyRequests ||
            response.StatusCode == HttpStatusCode.Forbidden &&
            (response.Headers.RetryAfter != null || response.Headers.TryGetValues("X-RateLimit-Remaining",out var values) && values.Contains("0")))
        {
            response.Dispose();
            throw new HttpRequestException("Лимит GitHub. Повторите позже.");
        }
        return response;
    }

    public async Task Connect(string owner, string pat)
    {
        Dispose();
        if (!System.Text.RegularExpressions.Regex.IsMatch(owner, @"\A[A-Za-z0-9-]{1,39}\z") || string.IsNullOrWhiteSpace(pat))
            throw new ArgumentException();
        token = pat;
        try {
            using var user = await Send("user");
            var me = await user.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<JsonElement>();
            var repo = $"repos/{owner}/CSharpLearningData";
            using var access = await Send(repo);
            if (!access.IsSuccessStatusCode && access.StatusCode is not (HttpStatusCode.Forbidden or HttpStatusCode.NotFound))
                access.EnsureSuccessStatusCode();
            if (!access.IsSuccessStatusCode) throw Denied();
            var info = await access.Content.ReadFromJsonAsync<JsonElement>();
            if (!info.GetProperty("private").GetBoolean() || !info.TryGetProperty("permissions",out var permissions)
                || !permissions.GetProperty("push").GetBoolean()) throw Denied();
            Id = me.GetProperty("id").GetInt64();
            Login = me.GetProperty("login").GetString()!;
            path = $"{repo}/contents/users/{Id}.json";
        } catch { Dispose(); throw; }
    }
    static UnauthorizedAccessException Denied() => new("Нет доступа к приватному репозиторию. Обратитесь к администратору.");

    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { UnmappedMemberHandling=System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow };
    public int Conflicts { get; private set; }
    public async Task<(Profile? Value,string? Sha)> Read()
    {
        if(Id==0) throw Denied();
        using var read = await Send(path);
        if(read.StatusCode==HttpStatusCode.NotFound) return (null,null);
        var file = await read.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<JsonElement>();
        var sha = file.GetProperty("sha").GetString() ?? throw new InvalidDataException();
        var bytes = Convert.FromBase64String(file.GetProperty("content").GetString()!);
        // Reject unrelated or future formats before writing any changes.
        using var document = JsonDocument.Parse(bytes);
        var root = document.RootElement;
        foreach(var field in new[]{"lessons","rewards","attempts","schemaVersion"})
            if(!root.TryGetProperty(field,out _)) throw new InvalidDataException();
        var profile = JsonSerializer.Deserialize<Profile>(bytes,Json) ?? throw new InvalidDataException();
        return (new Profile(Id).Merge(profile),sha);
    }

    public async Task<Profile> Sync(Profile local,string? snapshotSha=null)
    {
        if (Id == 0 || Id != local.UserId || local.SchemaVersion != 1) throw Denied();
        for (int retry=0; retry<3; retry++)
        {
            if(retry==0) Conflicts=0;
            var merged = local;
            var sha = snapshotSha;
            if(retry>0 || sha==null)
            {
                var current = await Read();
                sha=current.Sha;
                if(current.Value!=null) merged=local.Merge(current.Value);
            }
            var body = new Dictionary<string,string> {
                ["message"]="Учебный прогресс", ["content"]=Convert.ToBase64String(JsonSerializer.SerializeToUtf8Bytes(merged,Json))
            };
            if (sha != null) body["sha"]=sha;
            using var write = await Send(path,body);
            if (write.StatusCode is HttpStatusCode.Conflict or HttpStatusCode.UnprocessableEntity) { Conflicts++; local=merged; continue; }
            write.EnsureSuccessStatusCode();
            return merged;
        }
        throw new IOException("Конфликт версий. Сохраните локальные изменения и повторите позже.");
    }
}