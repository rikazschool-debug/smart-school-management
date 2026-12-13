import { createFileRoute } from '@tanstack/react-router';
import { IntelligenceWorkspace, type IeSearch } from '@/components/intelligence/workspace';
import { ErrorState } from '@/components/states';
export const Route=createFileRoute('/_authenticated/app/intelligence')({
 validateSearch:(s:Record<string,unknown>):IeSearch=>Object.fromEntries(['tab','domain','scope','run','study','scenario'].filter(k=>typeof s[k]==='string').map(k=>[k,s[k]])),
 head:()=>({meta:[{title:'الذكاء والتحليل — ركاز'},{name:'description',content:'محرك الخوارزميات والمؤشرات ودراسات القرار والمحاكاة المعزولة في ركاز.'},{property:'og:title',content:'الذكاء والتحليل — ركاز'},{property:'og:description',content:'نتائج محلية موثقة ضمن الصلاحيات؛ دون تعديل السجلات التشغيلية.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex'}]}),
 errorComponent:({error,reset})=><ErrorState message={error instanceof Error?error.message:'تعذر فتح الذكاء والتحليل'} onRetry={reset}/>,
 component:function Page(){return <IntelligenceWorkspace search={Route.useSearch()}/>;},
});
