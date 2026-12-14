export function makeDraft(input){
 const fields=['need','location','budget','details']
 if(!input || typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!fields.includes(k))) throw Error('Yalnızca talep alanlarını gönderin.')
 const data={}
 for(const k of fields){
   const v=input[k]===undefined?'':input[k]
   if(typeof v!=='string'||v.length>(k==='need'||k==='details'?600:90))throw Error('Alan türünü ve uzunluğunu kontrol edin.')
   if(/@|https?:|www\.|(?:\d[ ().+-]*){10}|TR\s*\d{2}\s*\d{4}/i.test(v))throw Error('İletişim veya hesap bilgilerini çıkarın.')
   if(/[\u202a-\u202e\u2066-\u2069]/u.test(v))throw Error("Geçersiz metin.")
   data[k]=v.trim().replace(/\s+/g," ")
 }
 if(data.need.length<5)throw Error('İhtiyacınızı yazın.')
 const missing=['location','budget'].filter(k=>!data[k])
 return {mode:'local_preview',data,missing,canPublish:false}
}
