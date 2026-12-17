import {render,screen,fireEvent} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {expect,it,vi} from 'vitest';
const mock=vi.hoisted(()=>({get:vi.fn(),propose:vi.fn(),decide:vi.fn()}));
vi.mock('@tanstack/react-start',()=>({useServerFn:(f:unknown)=>f}));
vi.mock('@/lib/wafeq-documents.functions',()=>({getWafeqDocuments:mock.get,proposeWafeqDocumentScope:mock.propose,decideWafeqDocumentScope:mock.decide,inspectWafeqDocumentBranch:vi.fn()}));
vi.mock('@/lib/wafeq-phase2.functions',()=>({downloadWafeqStudentInvoice:vi.fn(),downloadWafeqStudentDocument:vi.fn()}));
vi.mock('@/lib/export',()=>({exportXlsx:vi.fn()}));
import {WafeqDocuments,WafeqDocumentDetails} from '@/components/integrations/wafeq-documents';
it('presents reliable derived paid and line totals without inventing source or branch',()=>{
 render(<WafeqDocumentDetails document={{resource:'invoices',amount:115,tax_amount:15,balance:65,status:'PARTIALLY_PAID',line_items:[{description:'خدمة اختبار',quantity:1,unit_amount:100,tax_amount:15,line_amount:115}]}}/>);
 expect(screen.getByText('50.00',{exact:true})).toBeVisible();expect(screen.getByText('65.00',{exact:true})).toBeVisible();expect(screen.getByText('مدفوعة جزئيًا',{exact:true})).toBeVisible();expect(screen.getByText('غير محدد',{exact:true})).toBeVisible();expect(screen.getByText('115',{exact:true})).toBeVisible();
});
it('proposal-only capability offers independent proposal, never approval or automatic mutation',async()=>{
 mock.get.mockResolvedValue(JSON.stringify({documents:[],owner:false,canPropose:true,canApprove:false,schools:[{id:'school',name:'مدرسة الاختبار'}]}));
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><WafeqDocuments orgId="org" connectionId="connection"/></QueryClientProvider>);
 const propose=await screen.findByRole('button',{name:/^اقتراح نطاق لمستند معلوم$/});fireEvent.click(propose);
 expect(screen.getByRole('heading',{name:'اقتراح نطاق عرض المستند'})).toBeVisible();expect(screen.queryByRole('button',{name:/^اعتماد نطاق العرض$/})).not.toBeInTheDocument();expect(mock.propose).not.toHaveBeenCalled();expect(mock.decide).not.toHaveBeenCalled();
});
