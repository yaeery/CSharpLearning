using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CSharpLingo.Services;
using CSharpLingo.Core;

var server = new Repository();
using var client = new HttpClient(server);
using var session = new GitHubSession(client);
foreach (int status in new[]{401,403,429})
{
    server.Error=status;
    try { await session.Connect("owner","test"); throw new Exception(); }
    catch (UnauthorizedAccessException) when(status!=429) {}
    catch (HttpRequestException) when(status==429) {}
    if(session.Id!=0) throw new Exception();
}
server.Error=0;
await session.Connect("owner","test");
Profile Device(string lesson) {
    var p=new Profile(7);
    p.Lessons.Add(lesson);
    var id=Guid.NewGuid();
    p.Attempts[id]=new(id,"ex",true,DateTimeOffset.UtcNow);
    p.Rewards["ex"]=10;
    return p;
}
await session.Sync(Device("a"));
server.Concurrent=Device("c");
var result=await session.Sync(Device("b"));
result=await session.Sync(result);
if(!result.Lessons.SetEquals(["a","b","c"]) || result.Experience!=10 || result.Attempts.Count!=3 || server.Version!=4) throw new Exception();
try { await session.Sync(new(8)); throw new Exception(); } catch(UnauthorizedAccessException){}
Console.WriteLine("OK: 401 403 429, create, update, conflict, merge, XP, identity");
class Repository : HttpMessageHandler
{
    public int Error,Version;
    public Profile? Concurrent;
    Profile? stored;
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req,CancellationToken ct)
    {
        if(req.Headers.Authorization?.Parameter!="test")throw new Exception();
        HttpResponseMessage Reply(object data)=>new(){Content=JsonContent.Create(data)};
        switch(req.RequestUri!.AbsolutePath){
            case "/user":return Error==401?new(HttpStatusCode.Unauthorized):Reply(new{id=7,login="student"});
            case "/repos/owner/CSharpLearningData":return Error!=0?new((HttpStatusCode)Error):Reply(new{@private=true,permissions=new{push=true}});
            case "/repos/owner/CSharpLearningData/contents/users/7.json":break;
            default:throw new Exception();
        }
        if(req.Method==HttpMethod.Get)return stored==null?new(HttpStatusCode.NotFound):Reply(new{
            sha=Version.ToString(),content=Convert.ToBase64String(JsonSerializer.SerializeToUtf8Bytes(stored,JsonSerializerOptions.Web),Base64FormattingOptions.InsertLineBreaks)});
        var body=await req.Content!.ReadFromJsonAsync<JsonElement>(ct);
        if(Concurrent!=null){stored=stored!.Merge(Concurrent); Concurrent=null; Version++;}
        if(Version>0 && body.GetProperty("sha").GetString()!=Version.ToString())return new(HttpStatusCode.Conflict);
        stored=JsonSerializer.Deserialize<Profile>(body.GetProperty("content").GetBytesFromBase64(),JsonSerializerOptions.Web);
        Version++;
        return new(HttpStatusCode.OK);
    }
}