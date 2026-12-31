namespace CSharpLingo.Core;

public record Course(string Title, Lesson[] Lessons);
public record Lesson(string Id,string Title,string? File,string? Section=null);
public record BoxExample(string Type,string Name,string Value,string Description);
public record VariableBox(string Name,string Value);
public record VariableRule(string Type,string? Name,int Value,int Writes);
public record OutputRule(string Type,string? Name,string Value,string? Member,string? Escape=null,bool Reverse=false);
public record CodeSample(string Label,string Code,string Output);
public record RangeRow(string Type,int Bytes,string Min,string Max);
public record Material(Step[] Steps,int Version=1)
{
    public int Count => Steps.Count(s=>s.Type!="theory");
    public int FirstUnsolved(Profile profile)
    {
        int position=0;
        for(int i=0;i<Steps.Length;i++)
            if(Steps[i].Id is string key){
                if(profile.Rewards.ContainsKey(key)) position=i+1;
                else {
                    if(profile.Attempts.Values.Any(a=>a.Exercise==key))position=i;
                    break;
                }
            }
        return position;
    }
    public void RestoreTotals(Profile profile,Bookmark mark)
    {
        if(mark.Replay)return;
        var ids=Steps.Where(s=>s.Id!=null).Select(s=>s.Id!).ToHashSet();
        mark.Errors=profile.Attempts.Values.Count(a=>ids.Contains(a.Exercise) && !a.Correct);
        mark.Earned=profile.Rewards.Where(pair=>ids.Contains(pair.Key)).Sum(pair=>pair.Value);
    }
    public void Validate(HashSet<string> ids)
    {
        if(Count==0 || Steps.Last().Type=="theory") throw new InvalidDataException();
        foreach(var step in Steps)
        {
            if(string.IsNullOrWhiteSpace(step.Title)) throw new InvalidDataException();
            if(step.Type=="theory"){
                if(step.Id!=null || string.IsNullOrWhiteSpace(step.Text))throw new InvalidDataException();
                continue;
            }
            if(step.Type is not ("multi" or "choice" or "output" or "blank" or "order" or "fix" or "write")
                || string.IsNullOrWhiteSpace(step.Id) || !ids.Add(step.Id)
                || (string.IsNullOrEmpty(step.Answer) && step.Rules is not [{Type:"string",Value:""}]) || string.IsNullOrEmpty(step.Explanation)
                || string.IsNullOrEmpty(step.Hint)) throw new InvalidDataException();
            if(step.Rules is {} rules && (!step.Program || rules.Length==0 ||
                step.Answer!=string.Join("\n",rules.Select(x=>x.Value))))throw new InvalidDataException();
            if(step.Variable is {} rule && (!step.Program || rule.Writes<1 || rule.Type!="int" ||
                step.Answer!=string.Join("\n",Enumerable.Repeat(rule.Value.ToString(),rule.Writes))))
                throw new InvalidDataException();
            if(step.Type is "choice" or "output" && step.Options?.Contains(step.Answer)!=true)
                throw new InvalidDataException();
            if(step.Type=="order" && !(step.Options?.Length>1)) throw new InvalidDataException();
        }
    }
}
public record Step(string Type,string Title,string? Id,string? Text,string? Code,string? Output,
    string[]? Options,string? Answer,string? Explanation,string? Hint,VariableRule? Variable=null, VariableBox? Box=null, Dictionary<string,string>? Parts=null, BoxExample[]? Examples=null, OutputRule[]? Rules=null, RangeRow[]? Ranges=null, string? Diagram=null,string[][]? Table=null,string? Cells=null,CodeSample[]? Samples=null)
{
    public bool Program => Type is "fix" or "write";
    public string Separator => Answer?.Contains('\n')==true ? "\n" : "";
    public bool Check(string input)
    {
        if(!Program)return (Type=="blank" ? input.Trim() : input)==Answer;
        var text=input.Replace("\r\n","\n");
        if(Answer=="")return text=="\n";
        if(text==Answer || text==Answer+"\n")return true;
        if(Rules==null || !Rules.Any(r=>r.Type.Contains("decimal")))return false;
        // Decimal output retains scale. Ignore only insignificant numeric zeroes.
        var lines=(text.EndsWith('\n')?text[..^1]:text).Split('\n');
        return lines.Length==Rules.Length && Rules.Zip(lines).All(pair=>
            pair.First.Value==pair.Second || (pair.First.Type.Contains("decimal")
            && Number(pair.First.Value,out var expected) && Number(pair.Second,out var actual) && expected==actual));
        static bool Number(string s,out decimal value)=>decimal.TryParse(s,
            System.Globalization.NumberStyles.AllowLeadingSign|System.Globalization.NumberStyles.AllowDecimalPoint,
            System.Globalization.CultureInfo.InvariantCulture,out value);
    }
}

public sealed class Bookmark
{
    public int Version {get;set;}=1;
    public int Index {get;set;}
    public int Errors {get;set;}
    public int Earned {get;set;}
    public bool Passed {get;set;}
    public bool Replay {get;set;}
    public bool Finished {get;set;}
    public string Input {get;set;}="";
    public List<int> Parts {get;set;}=[];
    public bool Record(Profile profile,Step step,bool correct)
    {
        if(Passed || Finished || step.Id==null) throw new InvalidOperationException();
        var id=Guid.NewGuid();
        profile.Attempts.Add(id,new Attempt(id,step.Id,correct,DateTimeOffset.UtcNow));
        Passed=correct;
        if(!correct) Errors++;
        if(!correct || !profile.Rewards.TryAdd(step.Id,10))return false;
        Earned+=10;
        return true;
    }
}