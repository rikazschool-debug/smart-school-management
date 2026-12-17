import {phase2Read} from './wafeq-phase2.server';
import {issuedRepairFields} from './wafeq/issued-repair';
import type {JsonRow} from './wafeq/financial';

/** Standard source invoices must use actual SALES IDs, just like the finance preview. */
export async function applyInvoiceGuardianFields(actor:string,org:string,connection:string,preview:{operation:string;source:JsonRow;payload:JsonRow;blockers:string[]}){
 const current=preview.payload['custom_fields'] as JsonRow|undefined;
 if(preview.operation!=='invoice.create'||!current||!('اسم ولي الأمر' in current||'رقم هوية ولي الأمر' in current))return;
 try{
  const definitions=await phase2Read(actor,org,connection,'custom-fields','customers',{},undefined,{student:String(preview.source['student_id']),action:'preview'});
  const guardian=Object.fromEntries(Object.entries(current).filter(([k])=>k==='اسم ولي الأمر'||k==='رقم هوية ولي الأمر'));
  const {values}=issuedRepairFields(definitions,{custom_fields:guardian});
  preview.payload['custom_fields']={...Object.fromEntries(Object.entries(current).filter(([k])=>k!=='اسم ولي الأمر'&&k!=='رقم هوية ولي الأمر')),...values};
 }catch{preview.blockers.push('guardian_sales_fields_unverified');}
}