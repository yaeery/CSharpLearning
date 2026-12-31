using CSharpLingo.Core;
using CSharpLingo.Services;
using Microsoft.AspNetCore.Components;
using Microsoft.JSInterop;
using System.Net.Http.Json;

namespace CSharpLingo.Pages;

public partial class Home : IDisposable
{
    [Inject] private HttpClient Http {get;set;}=null!;
    [Inject] private IJSRuntime JS {get;set;}=null!;
    private GitHubSession github=null!;
    private Course course=null!;
    private readonly Dictionary<string,Material> materials=[];
    private Lesson lesson=null!;
    private LocalData data=new(new Profile(0),[],false);
    private Profile Profile=>data.Profile;
    private Bookmark? preview;
    private Bookmark Run=>preview??data.Marks[lesson.Id];
    private Material Book=>materials[lesson.Id];
    private Step Step=>Book.Steps[Run.Index];
    private int Done=>course.Lessons.Count(l=>Profile.Lessons.Contains(l.Id));
    private int Solved=>Book.Steps.Take(Run.Index).Count(s=>s.Id!=null)+(Run.Passed?1:0);
    private string screen="login", error="",feedback="",output="";
    private bool busy,wrong,awarded,focus,localError;
    private bool Open(Lesson item)=>item.File!=null && course.Lessons.TakeWhile(l=>l!=item).All(l=>Profile.Lessons.Contains(l.Id));
    private bool Active(Lesson item){
        if(!Open(item))return false;
        if(Profile.Lessons.Contains(item.Id))return data.Marks.TryGetValue(item.Id,out var repeat)&&repeat.Replay&&!repeat.Finished;
        return data.Marks.ContainsKey(item.Id)||materials[item.Id].FirstUnsolved(Profile)>0;
    }
    private bool CanCheck=>!busy && !string.IsNullOrWhiteSpace(Run.Input) && (Step.Type!="order" || Run.Parts.Count==Step.Options!.Length);
    protected override void OnInitialized()=>github=new(Http);
    public void Dispose()=>github.Dispose();
    protected override async Task OnAfterRenderAsync(bool firstRender){
        if(focus){focus=false;await JS.InvokeVoidAsync("learning.top");}
    }
    private void Show(string name){
        if(name!="lesson")preview=null;
        screen=name; focus=true; ResetFeedback();
    }
    private void ResetFeedback(){wrong=awarded=false;feedback=output="";}
    private async Task LoadCourse(){
        course=await Http.GetFromJsonAsync<Course>("content/course.json")??throw new InvalidDataException();
        materials.Clear();
        var ids=new HashSet<string>{"probe"};
        foreach(var item in course.Lessons){
            if(item.File==null) continue;
            var book=await Http.GetFromJsonAsync<Material>("content/"+item.File)??throw new InvalidDataException();
            book.Validate(ids);
            materials.Add(item.Id,book);
        }
    }
    private async Task Login(){
        if(busy)return;
        busy=true;error="";
        try{
            var token=await JS.InvokeAsync<string>("takePassword");
            if(token.Length==0){error="Введите персональный токен GitHub.";return;}
            await github.Connect("yaeery",token);
            token="";
            await LoadCourse();
            var remote=await github.Read();
            var local=await JS.InvokeAsync<LocalData?>("learning.access",github.Id.ToString());
            data=local??new(new Profile(github.Id),[],false);
            data=data with {Profile=new Profile(github.Id).Merge(Profile).Merge(remote.Value??new Profile(github.Id))};
            if(remote.Value==null || data.Dirty || Profile.Attempts.Count!=remote.Value.Attempts.Count)
                await Sync();
            else await Save();
            if(github.Id==0) throw new UnauthorizedAccessException("Войдите снова с действующим токеном.");
            Show("map");
        }
        catch(Exception ex){
            Logout();
            error=ex switch {
                UnauthorizedAccessException => ex.Message,
                InvalidDataException or System.Text.Json.JsonException => "Не удалось прочитать данные. Проверьте формат профиля и курса.",
                JSException => "Не удалось открыть IndexedDB. Разрешите хранение данных в браузере.",
                HttpRequestException e when e.StatusCode!=null => $"Ошибка GitHub · HTTP {(int)e.StatusCode}",
                _ => "Вход не удался. Проверьте токен, доступ к репозиторию и соединение."
            };
        }
        finally{busy=false;}
    }
    private void Logout(){
        github.Dispose(); data=new(new Profile(0),[],false);
        lesson=null!;error="";localError=false;Show("login");
    }
    private async Task Save(){
        try{
            var saved=await JS.InvokeAsync<LocalData>("learning.access",Profile.UserId.ToString(),data);
            data=saved;localError=false;
        }catch(JSException){localError=true;}
    }
    private async Task Sync(){
        data=data with {Dirty=true};
        await Save();
        try{
            if(github.Id==0)throw new UnauthorizedAccessException();
            var synced=await github.Sync(Profile);
            data=data with {Profile=synced,Dirty=false};
            error="";
            await Save();
        }catch(Exception){
            error=github.Id==0?"Срок действия токена истёк. Войдите снова для синхронизации.":
                "GitHub не подтвердил запись. Повторите синхронизацию.";
        }
    }
    private async Task Retry(){
        if(busy)return;
        busy=true;await Sync();busy=false;
    }
    private async Task Start(Lesson item,bool restart=false){
        if(busy || !Open(item))return;
        busy=true; lesson=item; preview=null;
        var completed=Profile.Lessons.Contains(item.Id);
        if(restart || !data.Marks.TryGetValue(item.Id,out var mark) || mark.Finished ||
           mark.Version!=Book.Version || mark.Index>=Book.Steps.Length || (completed && !mark.Replay))
            data.Marks[item.Id]=mark=new(){Replay=completed,Version=Book.Version};
        if(!restart && !completed && Book.FirstUnsolved(Profile)>mark.Index+(mark.Passed?1:0)){
            mark.Index=Math.Min(Book.FirstUnsolved(Profile),Book.Steps.Length-1);
            mark.Passed=false;mark.Input="";mark.Parts.Clear();
        }
        Book.RestoreTotals(Profile,mark);
        if(mark.Input.Length==0 && Step.Type=="fix")mark.Input=Step.Code!;
        Show("lesson");await Save();busy=false;
    }
    private void Choose(string answer){
        if(busy||Run.Passed)return;
        ResetFeedback();Run.Input=answer;
    }
    private void SelectOption(string option){
        if(Step.Type!="multi"){Choose(option);return;}
        var selected=Run.Input.Split('|').ToHashSet();
        if(!selected.Add(option))selected.Remove(option);
        Choose(string.Join("|",Step.Options!.Where(selected.Contains)));
    }
    private void Part(int index,bool remove){
        if(busy||Run.Passed)return;
        if(remove)Run.Parts.Remove(index);
        else if(!Run.Parts.Contains(index)) Run.Parts.Add(index);
        Choose(string.Join(Step.Separator,Run.Parts.Select(i=>Step.Options![i])));
    }
    private async Task Check(){
        if(!CanCheck||Run.Passed)return;
        busy=true;ResetFeedback();
        try{
            var answer=Run.Input;
            if(Step.Program){
                try{
                    output=await JS.InvokeAsync<string>("checkLessonCode",answer,(object?)Step.Rules??Step.Variable);
                    if(output is null)throw new InvalidOperationException("Missing compiler response");
                }catch(Exception ex){
                    Console.Error.WriteLine($"CSharpLingo Runner: {ex}");
                    feedback="Техническая ошибка приложения. Попытка не засчитана. Повторите запуск или обновите страницу.";
                    return;
                }
                answer=output;
            }
            wrong=!Step.Check(answer);
            if(preview!=null){preview.Passed=!wrong;return;}
            awarded=Run.Record(Profile,Step,!wrong);
            data=data with {Dirty=true};
            if(Run.Passed && Run.Index==Book.Steps.Length-1){
                Profile.Lessons.Add(lesson.Id);
                await Sync();
            }else await Save();
        }
        finally{busy=false;}
    }
    private async Task Skip(){
        if(preview==null && Run.Index==Book.Steps.Length-1)await ExitLesson();
        else Preview(Run.Index+1);
    }
    private void Preview(int index){
        if(busy)return;
        preview=index<=data.Marks[lesson.Id].Index || index>=Book.Steps.Length
            ? null : new Bookmark{Index=index};
        if(preview!=null && Step.Type=="fix")preview.Input=Step.Code!;
        Show("lesson");
    }
    private async Task Next(){
        if(busy || (Step.Type!="theory" && !Run.Passed))return;
        if(preview!=null){Preview(Run.Index+1);return;}
        busy=true;
        if(Run.Index==Book.Steps.Length-1){
            Book.RestoreTotals(Profile,Run);
            Run.Finished=true;
            Show("result");
            await Save();
        }else{
            Run.Index++;Run.Passed=false;Run.Parts.Clear();
            Run.Input=Step.Type=="fix"?Step.Code!:"";
            Show("lesson");await Save();
        }
        busy=false;
    }
    private async Task ExitLesson(){
        if(busy)return;
        busy=true;await Save();if(data.Dirty)await Sync();Show("map");busy=false;
    }
}