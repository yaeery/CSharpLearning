using System.Reflection;
using System.Runtime.InteropServices.JavaScript;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;

public static partial class Runner
{
    sealed class Output : TextWriter
    {
        readonly System.Text.StringBuilder buffer=new();
        public override System.Text.Encoding Encoding=>System.Text.Encoding.UTF8;
        public override void Write(char c)
        {
            if(buffer.Length>=8192) throw new IOException("Превышен лимит вывода (8192 символа).");
            buffer.Append(c);
        }
        public override string ToString()=>buffer.ToString();
    }
    static void Main() {}
    [JSExport]
    public static string Run(string source)
    {
        try
        {
            var refs = new[] {"System.Runtime", "System.Console", "System.Collections", "System.Linq"}
                .Select(name => MetadataReference.CreateFromStream(typeof(Runner).Assembly.GetManifestResourceStream(name + ".dll")!));
            var compilation = CSharpCompilation.Create("Exercise",
                [CSharpSyntaxTree.ParseText(source)], refs,
                new CSharpCompilationOptions(OutputKind.ConsoleApplication, concurrentBuild:false));
            using var stream = new MemoryStream();
            var result = compilation.Emit(stream);
            if (!result.Success) return string.Join("\n", result.Diagnostics.Take(10));
            var entry = Assembly.Load(stream.ToArray()).EntryPoint!;
            using var output = new Output();
            Console.SetOut(output);
            Console.SetError(output);
            entry.Invoke(null, entry.GetParameters().Length == 0 ? null : [Array.Empty<string>()]);
            return output.ToString();
        }
        catch(Exception e) { return e.GetBaseException().ToString(); }
    }
}
