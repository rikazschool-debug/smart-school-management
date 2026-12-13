import { describe, expect, it } from 'vitest';
import { canRecommend, forecastSchema, simulationSchema, studySchema } from '@/lib/intelligence/model';
import { syntheticDecision as study } from '@/lib/intelligence/decision';
describe('intelligence foundation governance',()=>{
 it('missing and synthetic data never authorize real recommendations',()=>{expect(canRecommend('missing','actual')).toBe(false);expect(canRecommend('qualified','synthetic')).toBe(false);expect(canRecommend('qualified','actual')).toBe(true);});
 it('unclassified source is not actual',()=>expect(canRecommend('qualified','unclassified')).toBe(false));
 it('null is not a zero simulation input',()=>expect(simulationSchema.safeParse({fixed:null,price:100,variable:60,capacity:300,seed:42}).success).toBe(false));
 it('negative fixed costs refused',()=>expect(simulationSchema.safeParse({fixed:-1,price:100,variable:60,capacity:300,seed:42}).success).toBe(false));
 it('non-finite history refused',()=>expect(forecastSchema.safeParse({series:[1,2,3,4,5,Infinity],seed:42}).success).toBe(false));
 it('insufficient history refused',()=>expect(forecastSchema.safeParse({series:[1,2,3],seed:42}).success).toBe(false));
 it('approved fifty-thousand-point history remains accepted',()=>expect(forecastSchema.parse({series:Array.from({length:50_000},(_,i)=>i),seed:42}).series).toHaveLength(50_000));
 it('history above the approved limit is refused, not truncated',()=>expect(forecastSchema.safeParse({series:Array.from({length:50_001},(_,i)=>i),seed:42}).success).toBe(false));
 it('bounded simulation accepted',()=>expect(simulationSchema.parse({fixed:10000,price:100,variable:60,capacity:300,seed:42}).fixed).toBe(10000));
 it('no change is mandatory',()=>expect(studySchema.safeParse({...study,alternatives:[{id:'a',name:'تغيير',scores:{quality:60,cost:20,capacity:50,risk:10}}]}).success).toBe(false));
 it('criterion weights must total 100 percent',()=>expect(studySchema.safeParse({...study,criteria:study.criteria.map(c=>({...c,weight:1}))}).success).toBe(false));
 it('period end cannot precede start',()=>expect(studySchema.safeParse({...study,end:'2026-11-30'}).success).toBe(false));
 it('well-formed study accepted',()=>expect(studySchema.parse(study).template).toBe(16));
 it('untrusted arbitrary fields refused',()=>expect(studySchema.safeParse({...study,sql:'select secret'}).success).toBe(false));
});
