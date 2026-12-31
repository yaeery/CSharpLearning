namespace CSharpLingo.Core;

public record LocalData(Profile Profile, Dictionary<string,Bookmark> Marks, bool Dirty);