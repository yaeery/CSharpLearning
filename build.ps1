$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
if(Test-Path .dotnet/dotnet.exe){
    $env:DOTNET_ROOT="$PWD\.dotnet"
    $env:PATH="$env:DOTNET_ROOT;$env:PATH"
}
$output=Join-Path $PSScriptRoot 'out'
foreach($dir in @('runner','ui')){
    $target=Join-Path $output $dir
    if(Test-Path -LiteralPath $target){
        if((Resolve-Path -LiteralPath $target).Path -ne $target -or
           (Get-Item -LiteralPath $output).LinkType -or (Get-Item -LiteralPath $target).LinkType){ throw 'Unsafe output directory' }
        Remove-Item -LiteralPath $target -Recurse -Force
    }
}
dotnet clean src/CSharpLingo -c Release -v:q
if($LASTEXITCODE){throw 'Clean failed'}
dotnet run --project tests/Sync -c Release
if($LASTEXITCODE){throw 'Sync tests failed'}
foreach($pair in @(@('CSharpLingo.Runner','runner'),@('CSharpLingo','ui'))){
    dotnet publish "src/$($pair[0])" -o "out/$($pair[1])" -c Release -p:CompressionEnabled=false "-p:PathMap=$PSScriptRoot=/_/" -p:DebugType=None -p:DebugSymbols=false
    if($LASTEXITCODE){throw 'Publish failed'}
}
$web="$PWD/out/ui/wwwroot"
$index="$web/index.html"
$runnerHash=(Get-FileHash "$web/runner.js" -Algorithm SHA256).Hash
[IO.File]::WriteAllText($index,([IO.File]::ReadAllText($index).Replace('href="/"','href="/CSharpLearning/"').Replace('src="runner.js"', ('src="runner.js?v='+$runnerHash+'"'))))
New-Item -ItemType Directory -Force "$web/runner" | Out-Null
$assets=Get-ChildItem out/runner/wwwroot/_framework -File | Where-Object Extension -In '.wasm','.js'
$assets | Copy-Item -Destination "$web/runner"
[IO.File]::WriteAllText("$web/runner/files.json", (ConvertTo-Json -InputObject $assets.Name))
New-Item -ItemType Directory -Force "$web/compiler" | Out-Null
Copy-Item -LiteralPath $index -Destination "$web/compiler/index.html"
Copy-Item -LiteralPath $index -Destination "$web/404.html"
