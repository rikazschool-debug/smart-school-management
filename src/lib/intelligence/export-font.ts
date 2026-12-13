/** Embed the existing Cairo font without reading cross-origin CSSStyleSheet rules. */
export async function intelligenceFontCss(): Promise<string> {
 const response=await fetch('https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&display=swap');
 if(!response.ok)throw new Error('تعذر تحميل خط التصدير');
 const css=await response.text();const urls=[...new Set([...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map(m=>m[1]).filter((u):u is string=>!!u))];
 if(urls.length>24)throw new Error('خط التصدير خارج الحد المسموح');
 let embedded=css;
 for(const url of urls){const r=await fetch(url);if(!r.ok)throw new Error('تعذر تضمين خط التصدير');const blob=await r.blob();if(blob.size>2_000_000)throw new Error('ملف خط كبير');const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('تعذر قراءة الخط'));reader.readAsDataURL(blob);});embedded=embedded.replaceAll(url,data);}
 return embedded;
}
