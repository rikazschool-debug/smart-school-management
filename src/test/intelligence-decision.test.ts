import {describe,it,expect} from 'vitest';
import {decisionSchema,rankDecision,sensitivity,syntheticDecision as p} from '@/lib/intelligence/decision';
describe('independent decision criteria',()=>{
 it('three alternatives and four criteria produce independent expected weighted values',()=>expect(rankDecision(p).map(x=>[x.id,x.total])).toEqual([['b',69],['baseline',67],['a',64]]));
 it('cost direction reduces utility while benefit increases it',()=>expect(rankDecision({...p,criteria:p.criteria.map(k=>({...k,direction:'benefit' as const}))}).find(x=>x.id==='a')?.total).toBe(84));
 it('sensitivity redistributes remaining weights proportionately and changes winner',()=>{const s=sensitivity(p,'quality',80);expect(s.ranking[0]?.id).toBe('a');expect(Object.values(s.weights).reduce((a,b)=>a+b,0)).toBeCloseTo(100);});
 it('unsupported alternative weight cannot pretend to affect score',()=>expect(decisionSchema.safeParse({...p,alternatives:p.alternatives.map(a=>({...a,weight:1}))}).success).toBe(false));
 it('missing criterion score refused',()=>expect(decisionSchema.safeParse({...p,alternatives:[{id:'baseline',name:'لا تغيير',scores:{quality:1}}]}).success).toBe(false));
 it('extra criterion score refused',()=>expect(decisionSchema.safeParse({...p,alternatives:p.alternatives.map(a=>({...a,scores:{...a.scores,hidden:1}}))}).success).toBe(false));
 it('duplicate criterion identity refused',()=>expect(decisionSchema.safeParse({...p,criteria:p.criteria.map(k=>({...k,id:'same'}))}).success).toBe(false));
 it('invalid direction refused',()=>expect(decisionSchema.safeParse({...p,criteria:p.criteria.map(k=>({...k,direction:'unknown'}))}).success).toBe(false));
 it('out of range score refused',()=>expect(decisionSchema.safeParse({...p,alternatives:p.alternatives.map(a=>({...a,scores:{...a.scores,quality:101}}))}).success).toBe(false));
 it('weights totaling 99 rejected',()=>expect(decisionSchema.safeParse({...p,criteria:p.criteria.map((k,i)=>({...k,weight:k.weight-(i===0?1:0)}))}).success).toBe(false));
 it('specialist templates remain unavailable',()=>expect(decisionSchema.safeParse({...p,template:0}).success).toBe(false));
 it('nonfinite sensitivity rejected',()=>expect(()=>sensitivity(p,'quality',Infinity)).toThrow());
});
