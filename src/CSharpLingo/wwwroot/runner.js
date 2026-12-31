window.takePassword = () => {
    const input=document.getElementById('pat');
    const value=input.value.trim();
    input.value='';
    return value;
};
let runnerAssets;
async function loadRunner(){
    const base = 'runner/';
    const manifest = await (await fetch(base+'files.json')).json();
    const files = Object.fromEntries(await Promise.all(manifest.map(async name => {
        const response = await fetch(base+name);
        if (!response.ok) throw Error(name);
        return [name, await response.arrayBuffer()];
    })));
    return files;
}
window.executeCode = async source => {
    runnerAssets ??= loadRunner().catch(error=>{runnerAssets=null;throw error});
    const files=await runnerAssets;
    return new Promise(resolve => {
        const frame = document.createElement('iframe');
        frame.hidden = true;
        frame.sandbox = 'allow-scripts';
        function isolated(){
            onmessage = event => {
                if(event.source!==parent) return;
                onmessage=null;
                const {files,source}=event.data;
                const js = code => URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
                const urls = {};
                // Blob URLs cannot resolve relative paths. Supply a virtual base for the SDK loader.
                for(const name in files) if(name.endsWith('.js')) urls[name]=js(
                    new TextDecoder().decode(files[name]).replaceAll('import.meta.url', JSON.stringify('https://runner.invalid/'+name)));
                const worker = new Worker(js('('+bootstrap.toString()+')()'));
                let timer;
                function finish(value){
                    worker.terminate();
                    clearTimeout(timer);
                    parent.postMessage(String(value).slice(0,8192),'*');
                }
                worker.onerror = e => finish('Worker: '+e.message);
                worker.onmessage = ({data}) => {
                    if(data?.ready && !timer) timer=setTimeout(()=>finish('Время истекло'),5000);
                    else if(typeof data?.value==='string') finish(data.value);
                };
                worker.postMessage({files,source,urls});
                async function bootstrap(){
                    onmessage = async ({data:{files,urls,source}}) => {
                        try {
                            // The SDK recognizes a standalone worker only if onmessage is unset at import.
                            self.onmessage=null;
                            const {dotnet} = await import(urls["dotnet.js"]);
                            const runtime = await dotnet.withResourceLoader((type,name,url)=>{
                                const file = url.split('/').pop();
                                if(urls[file]) return urls[file];
                                if(files[file]) return Promise.resolve(new Response(files[file],{headers:{'Content-Type':'application/wasm'}}));
                                throw Error('Нет ресурса '+name+' '+url);
                            }).create();
                            const api = await runtime.getAssemblyExports('CSharpLingo.Runner.dll');
                            postMessage({ready:true});
                            postMessage({value:api.Runner.Run(source)});
                        }catch(e){postMessage({value:String(e)+' '+e?.stack})}
                    };
                }
            };
        }
        frame.srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; connect-src 'none'"><script>(${isolated.toString()})()</script>`;
        function finish(value){
            clearTimeout(limit);
            window.removeEventListener('message',receive);
            frame.remove();
            resolve(value);
        }
        function receive(e){if(e.origin==='null' && e.source===frame.contentWindow && typeof e.data==='string') finish(e.data)}
        const limit=setTimeout(()=>finish('Тайм-аут запуска'),30000);
        window.addEventListener('message', receive);
        frame.onload=()=>frame.contentWindow.postMessage({files,source},'*');
        document.body.append(frame);
    });
};
