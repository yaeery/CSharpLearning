namespace CSharpLingo.Core;

public record Attempt(Guid Id, string Exercise, bool Correct, DateTimeOffset Time);
public record Profile(long UserId)
{
    public int SchemaVersion { get; init; } = 1;
    public HashSet<string> Lessons { get; init; } = [];
    public Dictionary<string,int> Rewards { get; init; } = [];
    public Dictionary<Guid,Attempt> Attempts { get; init; } = [];
    [System.Text.Json.Serialization.JsonIgnore]
    public int Experience => Rewards.Where(pair=>pair.Key!="probe").Sum(pair=>pair.Value);

    public Profile Merge(Profile other)
    {
        if (UserId != other.UserId || other.SchemaVersion != 1 || SchemaVersion != 1)
            throw new InvalidDataException("Проверьте профиль и версию данных.");
        var result = new Profile(UserId) {
            Lessons = [..Lessons, ..other.Lessons], Rewards = new(Rewards), Attempts = new(Attempts)
        };
        foreach (var (key,value) in other.Rewards)
            result.Rewards[key] = Math.Max(value, result.Rewards.GetValueOrDefault(key));
        foreach (var (key,value) in other.Attempts)
            if (key != value.Id || !result.Attempts.TryAdd(key,value) && result.Attempts[key] != value)
                throw new InvalidDataException("Конфликт попыток");
        return result;
    }
}