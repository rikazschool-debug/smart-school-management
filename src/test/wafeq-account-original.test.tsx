// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
const mocks=vi.hoisted(()=>({connections:vi.fn(),documents:vi.fn(),detail:vi.fn(),download:vi.fn(),prepare:vi.fn(),print:vi.fn()}));
vi.mock('@tanstack/react-start',()=>({useServerFn:(f:unknown)=>f}));
vi.mock('@/lib/wafeq-phase2.functions',()=>({getWafeqStudentConnections:mocks.connections,readWafeqStudentDocuments:mocks.documents,readWafeqStudentDocumentDetail:mocks.detail,readWafeqStudentStatement:vi.fn(),downloadWafeqStudentDocument:mocks.download}));
vi.mock('@/lib/official-document-print',()=>({prepareOfficialDocumentPrint:mocks.prepare}));
vi.mock('@/lib/export',()=>({printPage:mocks.print,exportPagePdf:vi.fn(),exportXlsx:vi.fn()}));
import {WafeqAccountDocuments} from '@/components/student-finance/wafeq-account-documents';
afterEach(()=>{cleanup();vi.clearAllMocks();});
async function open(){
 mocks.connections.mockResolvedValue([{id:'connection',orgId:'org',name:'اتصال'}]);
 const payment={id:'payment',journal:'journal',contact:'contact',reference:'',amount:'500'};
 mocks.documents.mockResolvedValue(JSON.stringify({payments:[payment],invoices:[]}));mocks.detail.mockResolvedValue(JSON.stringify(payment));
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><WafeqAccountDocuments students={[{id:'nasser',name:'ناصر بدر'}]} mode="receipts" paymentId="payment" /></QueryClientProvider>);
 fireEvent.click(screen.getByRole('button',{name:'سندات القبض من وافق'}));
}
it('prints the original Wafeq receipt carrying its serial rather than reconstructing missing JSON fields',async()=>{
 mocks.download.mockResolvedValue({base64:'official-bytes',filename:'receipt.pdf',official:true});
 mocks.prepare.mockResolvedValue('<section>SYS-CUS-PAY-10 — ناصر بدر</section>');
 await open();await screen.findByTestId('wafeq-receipt-preview');
 expect(screen.getByTestId('wafeq-receipt-preview').textContent).toContain('SYS-CUS-PAY-10');
 expect(screen.queryByText(/حقول غير متاحة من المصدر/)).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'طباعة'}));
 expect(mocks.print).toHaveBeenCalledWith('receipt.pdf','<section>SYS-CUS-PAY-10 — ناصر بدر</section>');
 expect(mocks.download).toHaveBeenCalledWith({data:{studentId:'nasser',connectionId:'connection',orgId:'org',kind:'payment',documentId:'payment'}});
});
it('never offers a local print when the original Wafeq receipt cannot be read',async()=>{
 mocks.download.mockRejectedValue(new Error('unavailable'));await open();
 await screen.findByText('تعذر تجهيز سند وافق الأصلي؛ لا تُطبع نسخة محلية ناقصة بدلًا منه.');
 expect(screen.queryByRole('button',{name:'طباعة'})).toBeNull();
});
