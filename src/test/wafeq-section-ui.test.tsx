import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
const ask=vi.hoisted(()=>vi.fn());
vi.mock('@/components/confirm',()=>({ask}));
import {WafeqSection,WafeqEditor,WafeqRecords} from '@/components/integrations/wafeq-ui';
afterEach(cleanup);
it('remaining sections start closed and collapse without discarding draft inputs',()=>{
 render(<WafeqSection title="قسم اختبار"><label>بيانات غير محفوظة<input defaultValue=""/></label></WafeqSection>);
 const summary=screen.getByText('قسم اختبار');const section=summary.closest('details')!;expect(section.open).toBe(false);fireEvent.click(summary);expect(section.open).toBe(true);fireEvent.change(screen.getByLabelText('بيانات غير محفوظة'),{target:{value:'مسودة'}});fireEvent.click(summary);expect(section.open).toBe(false);fireEvent.click(summary);expect(screen.getByLabelText('بيانات غير محفوظة')).toHaveValue('مسودة');
});
it('heavy record content mounts only when requested',()=>{
 render(<WafeqRecords><table><tbody><tr><td>سجل اختبار</td></tr></tbody></table></WafeqRecords>);expect(screen.queryByRole('table')).not.toBeInTheDocument();fireEvent.click(screen.getByRole('button',{name:'عرض السجلات'}));expect(screen.getByRole('table')).toBeVisible();fireEvent.click(screen.getByRole('button',{name:'إخفاء السجلات'}));expect(screen.queryByRole('table')).not.toBeInTheDocument();
});
it('editor opening neither submits nor changes existing data',()=>{
 const save=vi.fn();render(<WafeqEditor title="تعديل اختبار"><form onSubmit={save}><label>القيمة<input defaultValue="مسودة"/></label><button type="submit">حفظ</button></form></WafeqEditor>);expect(screen.queryByRole('dialog')).not.toBeInTheDocument();fireEvent.click(screen.getByRole('button',{name:'تعديل اختبار'}));expect(screen.getByRole('dialog')).toBeVisible();expect(screen.getByLabelText('القيمة')).toHaveValue('مسودة');expect(save).not.toHaveBeenCalled();
});
