// Drag this to your bookmarks bar:
// Name: "Grab Page"
// URL: javascript:(function(){const d={url:location.href,title:document.title,text:document.body.innerText.slice(0,50000),tables:[...document.querySelectorAll('table')].map(t=>t.innerText).slice(0,5)};const w=window.open('','_blank');w.document.write('<pre>'+JSON.stringify(d,null,2)+'</pre>');w.document.close();})();

console.log("Copy this bookmarklet URL and add to your browser bookmarks:");
console.log("");
console.log("javascript:(function(){const d={url:location.href,title:document.title,text:document.body.innerText.slice(0,50000)};navigator.clipboard.writeText(JSON.stringify(d,null,2)).then(()=>alert('Page data copied to clipboard!')).catch(()=>{const w=window.open('','_blank');w.document.write('<pre>'+JSON.stringify(d,null,2)+'</pre>');});})();");
