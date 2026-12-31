// Profile and lesson bookmark are committed together. Never persist credentials.
window.learning = {
  async access(id, value) {
    const db = await new Promise((resolve,reject)=>{
      const req=indexedDB.open('CSharpLingo',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('progress');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>resolve(req.result);
    });
    try {
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction('progress',value?'readwrite':'readonly');
        const store=tx.objectStore('progress');
        const read=store.get(String(id));
        let result;
        read.onsuccess=()=>{
          const prior=read.result;
          if(!value){result=prior;return}
          if(prior){
            const a=prior.profile,b=value.profile;
            b.attempts={...a.attempts,...b.attempts};
            b.lessons=[...new Set([...a.lessons,...b.lessons])];
            for(const [key,xp] of Object.entries(a.rewards)) b.rewards[key]=Math.max(xp,b.rewards[key]||0);
          }
          store.put(value,String(id));
          result=value;
        };
        tx.oncomplete=()=>resolve(result||null);
        tx.onabort=()=>reject(tx.error);
      });
    } finally {db.close()}
  },
  top(){window.scrollTo(0,0);document.querySelector('main h1')?.focus({preventScroll:true})}
};