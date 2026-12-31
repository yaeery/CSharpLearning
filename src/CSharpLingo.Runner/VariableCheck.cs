using System.Globalization;
using System.Text.Json;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Operations;

internal static class VariableCheck
{
    // Roslyn promotes small integral types to int for Console.WriteLine.
    static IOperation Unwrap(IOperation op)
    {
        while(op is IConversionOperation {IsImplicit:true} conversion) op=conversion.Operand;
        return op;
    }

    static bool IsBoundary(IOperation op,string type,string member) =>
        Unwrap(op) is IFieldReferenceOperation field && field.Field.Name==member &&
        field.Field.ContainingType.ToDisplayString(SymbolDisplayFormat.MinimallyQualifiedFormat)==type;

    static bool Matches(string type,object constant,string expected)
    {
        if(constant==null)return false;
        var culture=CultureInfo.InvariantCulture;
        // Compare in the declared type, including implicit conversions from integers.
        return type switch {
            "float"=>Convert.ToSingle(constant,culture)==float.Parse(expected,culture),
            "double"=>Convert.ToDouble(constant,culture)==double.Parse(expected,culture),
            "decimal"=>Convert.ToDecimal(constant,culture)==decimal.Parse(expected,culture),
            _=>Convert.ToString(constant,culture)==expected
        };
    }

    internal static string Validate(CSharpCompilation compilation,SyntaxTree tree,string rule)
    {
        using var doc=JsonDocument.Parse(rule);
        var spec=doc.RootElement;
        var legacy=spec.ValueKind!=JsonValueKind.Array;
        var rules=legacy ? Enumerable.Repeat(spec,spec.GetProperty("writes").GetInt32()).ToArray()
                         : spec.EnumerateArray().ToArray();
        var model=compilation.GetSemanticModel(tree);
        var console=compilation.GetTypeByMetadataName("System.Console");
        var symbols=SymbolEqualityComparer.Default;
        var calls=tree.GetRoot().DescendantNodes().OfType<InvocationExpressionSyntax>()
            .Select(node=>model.GetOperation(node) as IInvocationOperation)
            .Where(op=>op!=null && symbols.Equals(op.TargetMethod.ContainingType,console)
                && op.TargetMethod.Name is "Write" or "WriteLine").ToArray();
        if(calls.Length!=rules.Length || calls.Any(op=>op.TargetMethod.Name!="WriteLine" || op.Arguments.Length!=1))
            return $"Используй Console.WriteLine для каждой строки. Нужно строк: {rules.Length}.";

        var seen=new HashSet<ISymbol>(symbols);
        int lastPosition=int.MaxValue;
        ILocalSymbol first=null;
        for(int i=0;i<rules.Length;i++){
            var row=rules[i];
            var name=row.TryGetProperty("name",out var field)?field.GetString():null;
            var member=row.TryGetProperty("member",out var m)?m.GetString():null;
            var type=row.GetProperty("type").GetString();
            var value=row.GetProperty("value").ToString();
            var arg=Unwrap(calls[i].Arguments[0].Value);
            if(member!=null && name==null){
                if(!IsBoundary(arg,type,member))return $"В строке {i+1} выведи {type}.{member}.";
                continue;
            }
            if(arg is not ILocalReferenceOperation reference || reference.Local.IsConst)
                return $"В строке {i+1} выведи переменную по имени без кавычек, а не число.";
            var local=reference.Local;
            if(name!=null && local.Name!=name)return $"В строке {i+1} нужна переменная {name}.";
            if(legacy && i>0 && !symbols.Equals(first,local))return "Используй одну и ту же переменную.";
            first=local;
            var actual=local.Type.ToDisplayString(SymbolDisplayFormat.MinimallyQualifiedFormat);
            if(!type.Split('|').Contains(actual))
                return $"Для переменной {local.Name} нужен тип {type.Replace("|",", ")}.";
            if(!legacy && !seen.Add(local))return "Для каждого значения нужна своя переменная.";
            if(local.DeclaringSyntaxReferences.FirstOrDefault()?.GetSyntax() is not VariableDeclaratorSyntax declaration)
                return "Объяви переменную перед выводом.";
            if(row.TryGetProperty("reverse",out var reverse) && reverse.GetBoolean() && declaration.SpanStart>=lastPosition)
                return "Проверь порядок объявления. Значения нужно вывести в обратном порядке.";
            lastPosition=declaration.SpanStart;
            var expr=declaration.Initializer?.Value;
            if(expr==null){
                expr=tree.GetRoot().DescendantNodes().OfType<AssignmentExpressionSyntax>()
                    .Where(x=>x.SpanStart<calls[i].Syntax.SpanStart && x.IsKind(SyntaxKind.SimpleAssignmentExpression)
                        && symbols.Equals(model.GetSymbolInfo(x.Left).Symbol,local))
                    .Select(x=>x.Right).LastOrDefault();
            }
            if(expr==null || model.GetConstantValue(expr) is not {HasValue:true,Value:var constant}
                || !Matches(actual,constant,value))
                return $"Для переменной {local.Name} проверь значение {value}.";
            if(row.TryGetProperty("escape",out var escape) && escape.GetString() is string sequence &&
               (Unwrap(model.GetOperation(expr)).Syntax is not LiteralExpressionSyntax literal ||
                !literal.Token.Text.Contains(sequence)))
                return $"Запиши текст одним строковым литералом и используй {sequence}.";
            if(member!=null && !IsBoundary(model.GetOperation(expr),type,member))
                return $"Для переменной {local.Name} используй {type}.{member}.";
        }
        return null;
    }
}