import { z } from 'zod';
const id = z.string().trim().min(1).max(40);
export const criterionSchema = z.object({ id, name:z.string().trim().min(1).max(160), weight:z.number().finite().min(0).max(100), direction:z.enum(['benefit','cost']) }).strict();
export const alternativeSchema = z.object({ id, name:z.string().trim().min(1).max(160), scores:z.record(z.number().finite().min(0).max(100)) }).strict();
export const decisionSchema = z.object({
 title:z.string().trim().min(3).max(160), problem:z.string().trim().min(3).max(2000), goal:z.string().trim().min(3).max(2000),
 template:z.literal(16), start:z.string().regex(/^\d{4}-\d{2}-\d{2}$/), end:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
 assumptions:z.string().max(4000), missing:z.string().max(4000), constraints:z.string().max(4000), risks:z.string().max(4000),
 criteria:z.array(criterionSchema).min(1).max(20), alternatives:z.array(alternativeSchema).min(1).max(20),
}).strict().superRefine((p,c)=>{
 const fail=(message:string)=>c.addIssue({code:z.ZodIssueCode.custom,message});
 if(p.end<p.start || !Number.isFinite(Date.parse(p.start)) || !Number.isFinite(Date.parse(p.end)))fail('فترة الدراسة غير صالحة');
 if(Math.abs(p.criteria.reduce((s,x)=>s+x.weight,0)-100)>1e-8)fail('مجموع أوزان المعايير يجب أن يساوي 100%');
 if(new Set(p.criteria.map(x=>x.id)).size!==p.criteria.length || new Set(p.alternatives.map(x=>x.id)).size!==p.alternatives.length)fail('معرفات المعايير والبدائل يجب أن تكون فريدة');
 if(!p.alternatives.some(x=>x.name==='لا تغيير'))fail('بديل لا تغيير إلزامي');
 for(const a of p.alternatives)if(Object.keys(a.scores).length!==p.criteria.length || p.criteria.some(k=>a.scores[k.id]===undefined))fail('يجب تقييم كل بديل وفق جميع المعايير فقط');
});
export type Decision = z.infer<typeof decisionSchema>;
/** Explicit common scale: 0..100; costs are reversed, not min/max-normalized between alternatives. */
export function rankDecision(p:Decision,weights?:Record<string,number>) {
 const checked=decisionSchema.parse({...p,criteria:p.criteria.map(k=>({...k,weight:weights?.[k.id]??k.weight}))});
 return checked.alternatives.map(a=>({id:a.id,name:a.name,total:Math.round(checked.criteria.reduce((s,k)=>s+(k.direction==='benefit'?(a.scores[k.id]??0):100-(a.scores[k.id]??0))*k.weight/100,0)*1e6)/1e6})).sort((a,b)=>b.total-a.total||a.id.localeCompare(b.id));
}
export function sensitivity(p:Decision,criterion:string,weight:number){
 const target=p.criteria.find(k=>k.id===criterion);if(!target || !Number.isFinite(weight)||weight<0||weight>100)throw Error('وزن الحساسية غير صالح');
 const rest=p.criteria.filter(k=>k.id!==criterion);const sum=rest.reduce((s,k)=>s+k.weight,0);
 if(!rest.length && weight!==100)throw Error('المعيار الوحيد وزنه 100%');
 const weights=Object.fromEntries(p.criteria.map(k=>[k.id,k.id===criterion?weight:sum>0?k.weight*(100-weight)/sum:(100-weight)/rest.length]));
 return {weights,ranking:rankDecision(p,weights)};
}
export const syntheticDecision:Decision={title:'مقارنة ثلاثة بدائل',problem:'اختبار قرار اصطناعي',goal:'ترتيب موثق لا تنفيذ آلي',template:16,start:'2026-12-13',end:'2026-12-31',assumptions:'درجات اصطناعية على مقياس 0 إلى 100',missing:'',constraints:'لا تغيير سجلات التشغيل',risks:'ليست توقعًا مدرسيًا',criteria:[{id:'quality',name:'الجودة',weight:40,direction:'benefit'},{id:'cost',name:'التكلفة',weight:30,direction:'cost'},{id:'capacity',name:'الطاقة',weight:20,direction:'benefit'},{id:'risk',name:'المخاطر',weight:10,direction:'cost'}],alternatives:[{id:'baseline',name:'لا تغيير',scores:{quality:60,cost:20,capacity:50,risk:10}},{id:'a',name:'البديل أ',scores:{quality:90,cost:80,capacity:90,risk:60}},{id:'b',name:'البديل ب',scores:{quality:75,cost:40,capacity:70,risk:30}}]};
