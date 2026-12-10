"""Evidence-led 100-row acceptance, preserves prior results and never promotes blocked items."""
import re,json,pathlib,collections,sys
root=pathlib.Path(__file__).resolve().parents[1];resumed='--resume' in sys.argv
out=root/('docs/banking-phase8-evidence/p89-resume' if resumed else 'docs/banking-phase8-evidence/p89');out.mkdir(exist_ok=True)
guide=(root/'docs/RIKAZ-BANKING-ENGINEERING-EXECUTION-GUIDE.md').read_text();req=dict(re.findall(r'\| (A\d{3}) \| ([^|]+) \|',guide));assert len(req)==100
rows=[]
for i in range(1,101):
 aid=f'A{i:03}';status='ناجح';env='اختبار اصطناعي / دليل سابق محفوظ';version='8.5–8.8؛ غير متأثر أو أعيد التحقق في 8.9';note='';evidence=[]
 if i<=15:
  evidence=['docs/RIKAZ-BANKING-PHASE-08-5-CONNECTION-INFRASTRUCTURE.md','scripts/bank-connections-e2e.ts','docs/banking-phase8-evidence/p85-logs/connections-journey.txt']
  if i in [1,5]:status='جزئي';note='الرحلة السابقة تغطي الإعداد والحقول؛ لا يوجد دليل محفوظ مستقل على إنشاء MOCK كامل من الواجهة لكل هذا البند.'
  if i==3:evidence=['src/lib/banking/adapters.ts','src/test/bank-connections.test.ts'];note='عقد المحولات العام واختبارات MOCK/PendingSpec؛ لا محول بنك حقيقي.'
  if i in [4,9,10]:status='جزئي';note='اختبارات نوع/تذاكر/عزل محفوظة، لكن لا دليل مستقل يغطي جميع صيغ هذا البند بالكامل؛ لا ترقية بناءً على الكود فقط.'
  if i in [12,13]:evidence=['docs/banking-phase8-evidence/p86-acceptance.json#CERT','src/test/bank-inbound.test.ts','scripts/bank-connections-e2e.ts'];note='شهادة ومفتاح اصطناعيان؛ لا شهادة بنك حقيقية.'
 elif i<=30:evidence=[f'docs/banking-phase8-evidence/p86-acceptance.json#{aid}','src/test/bank-vps.test.ts'];note='الاختبار السابق الحقيقي لمسار HTTP محفوظ؛ حد stream أعيد في Full Regression، لا إعادة حزمة غير متأثرة.'
 elif i<=45:evidence=[f'docs/banking-phase8-evidence/p89/sync-acceptance.json#{aid}'];env='قاعدة الاختبار المعتمدة 8.9';version='8.9 بعد ترحيل الاستدراك';note='فحص A031–A045 الحالي 20/20؛ هوية العامل المحدودة اختبرت إضافيًا.'
 elif i<=60:
  evidence=['docs/banking-phase8-evidence/p83/access-checks.json','docs/RIKAZ-BANKING-PHASE-08-3-SECURITY-AUDIT.md','docs/banking-phase8-evidence/p86-acceptance.json#SEC','docs/banking-phase8-evidence/p89/security-role.log']
  if i==54:status='جزئي';note='عدم إرجاع القيم ودليل مسح الحقول محفوظ؛ لا فحص حديث شامل لجميع مخازن المتصفح لقيم الأسرار.'
  if i==56:evidence=['docs/banking-phase8-evidence/p89/identity.json','src/test/bank-vps-identity.test.ts'];note='وجهة VPS/قاعدة الاختبار وTLS ممنوعة خارج القائمة؛ بنك فعلي غير مفعّل.'
  if i==57:status='جزئي';evidence=['docs/banking-phase8-evidence/p89/security-role.log','docs/banking-phase8-evidence/p89/sync-extra.json','docs/banking-phase8-evidence/p89/identity.json'];note='الدور له ثماني وظائف فقط وبلا جداول أو BYPASSRLS، ورفض مفتاح الإدارة؛ لا LOGIN مستقل أو VPS فعلي. service_role العام ما زال لازمًا لوظائف التطبيق ولا ندعي تقليصه عالميًا.'
 elif i<=74:
  evidence=['docs/banking-phase7-evidence/acceptance-160-final-completion.json','docs/banking-phase7-evidence/fullstack-checks.json','docs/RIKAZ-BANKING-PHASE-08-4-CLOSURE-OPERATIONAL-TESTS.md']
  if i in [61,62,63,64,65,66,67,68]:evidence+=['scripts/bank-access-e2e.ts','scripts/bank-phase4-e2e.ts','scripts/bank-phase5-e2e.ts','scripts/bank-phase6-engine-e2e.ts'];note='دليل الاختبار المعتمد السابق محفوظ؛ Full Regression الحالي لا يعيد تلقائيًا scripts DB.'
  if i in [69,70,71,72,73,74]:status='جزئي';note='متثبت في نسخة مالية محلية وبالرحلات السابقة؛ SQL المالية المتقدمة لم تُفعّل على المصدر المشترك. لا إثبات مالي إنتاجي أو بنكي فعلي.'
 elif i==75:evidence=['docs/banking-phase8-evidence/p89/fp-before.json','docs/banking-phase8-evidence/p89/fp-after.json','docs/banking-phase8-evidence/p89/fp-cleanup.json'];env='قراءة فقط من قاعدة الاختبار';version='8.9';note='نطاق خام ثابت مطابق حرفيًا قبل/بعد/تنظيف ومع 8.8، بلا استبعاد جديد.'
 elif i<=83:
  evidence=['docs/banking-phase8-evidence/p89/performance-paged.json','docs/banking-phase8-evidence/p89/sync-extra.json','docs/banking-phase8-evidence/p89/sync-acceptance.json','docs/banking-phase8-evidence/concurrency-checks.json'];env='قاعدة الاختبار وحسابات اصطناعية';version='8.9'
  if i==79:status='جزئي';note='8.1 تقيس المطابقة المحلية، و8.9 يقيس الاستقبال والحفظ؛ نطاقان غير متكافئين، فلا ادعاء تحسن مقارن.'
  if i==83:status='جزئي';note='حد 256KB/500 حركة وموارد وحدات VPS متثبتة؛ معاملة 10000 دفعة واحدة فشلت max_locks، ونجحت صفحات العامل الفعلية. لا قياس RSS لخادم VPS حقيقي.'
 elif i in [84,85]:evidence=['docs/banking-phase8-evidence/p89/package-build.log','docs/banking-phase8-evidence/p89/package-types.log','docs/banking-phase8-evidence/p89/regression-summary.json','docs/banking-phase8-evidence/p89/app-build.log'];env='sandbox';version='8.9';note='تجميع الحزمة وفحص أنواعها مستقلان؛ التطبيق فحصه التلقائي. Full Regression ناجح؛ 8 خارجية متخطاة لا تحسب ناجحة.'
 elif i<=89:evidence=['docs/RIKAZ-BANKING-VPS-CODEX-RUNBOOK.md','docs/banking-phase8-evidence/p88-package-acceptance.json'];note='تجهيز/تراجع معزول سابق محفوظ؛ التراجع لا يجوز أن يعيد مسار service_role الواسع بعد تعديل 8.9.'
 elif i==90:status='جزئي';evidence=['docs/banking-phase8-evidence/p82-full-recovery.json','docs/banking-phase8-evidence/p82-dr-restore.json','docs/banking-phase8-evidence/p82-auth-password-restore.json','docs/banking-phase8-evidence/p82-vault-reentry.json','docs/banking-phase8-evidence/p89/backup.json'];note='استعادة 8.2 السابقة محفوظة؛ أرشيف جديد سليم لا يعادل إعادة إثبات الاستعادة الكاملة بعد الترقيات.'
 elif i in [91,92,93,95]:status='محجوب';evidence=['docs/RIKAZ-BANKING-PHASE-08-8-DEPLOYMENT-ROLLBACK.md','docs/RIKAZ-BANKING-VPS-CODEX-RUNBOOK.md'];note={91:'الاستعادة السحابية غير مثبتة ولا إذن مورد جديد.',92:'PITR وسلسلة WAL وRPO/RTO الفعليان غير مثبتة.',93:'ممنوع تعديل VPS الحقيقي؛ المحاكي المحلي ليس إثباته.',95:'لا محول أو قبول بنك حقيقي؛ الاتصال ممنوع.'}[i]
 elif i==94:status='جزئي';evidence=['ops/banking-vps/UAT.csv'];note='قائمة جمع متطلبات متكاملة؛ مستندات البنك والحسابات والشهادات الحقيقية غير متاحة.'
 elif i in [96,97]:evidence=['docs/banking-phase8-evidence/p89/browser.json','docs/banking-phase8-evidence/p85-logs/connections-journey.txt'];note='رحلة مدير النظام الحالية: مزامنة جديدة وسجل مقروء، 390px دون تجاوز. إعداد الاتصال موثق سابقًا.'
 else:evidence=['docs/banking-phase7-evidence/fullstack-checks.json','docs/banking-phase7-evidence/fullstack-downloads/receipt.pdf','docs/banking-phase7-evidence/fullstack-downloads/bank-operations.xlsx'];note='رحلات المحاسب وولي الأمر وPDF/Excel السابقة فعليًا مع Auth/Storage محفوظة؛ لا تغيير UI أو مالية في 8.9.'
 rows.append({'id':aid,'requirement':req[aid].strip(),'status':status,'environment':env,'version':version,'evidence':evidence,'note':note})
if resumed:
 browser=json.loads((out/'connection-browser.json').read_text())
 verified={r['id'] for r in browser['results'] if r['pass']}
 assert {'A001','A005','A054'} <= verified
 unit_log=re.sub(r'\x1b\[[0-9;]*m','',(out/'affected-unit.log').read_text())
 assert re.search(r'Tests\s+33 passed',unit_log)
 for row in rows:
  aid=row['id']
  if aid in verified:
   row.update(status='ناجح',environment='قاعدة الاختبار / مؤسسة اصطناعية مسجلة',version='استئناف 8.9',evidence=[f'docs/banking-phase8-evidence/p89-resume/connection-browser.json#{aid}','scripts/bank-phase89-connection-journey.py'],note='رحلة فعلية: إنشاء MOCK وحفظ سر اصطناعي واختبار وقراءة بعد إعادة التحميل؛ A054 يغطي سر API الاختباري فقط، لا كل الأسرار مستقبلًا.')
  if aid=='A004':
   row.update(status='ناجح',version='استئناف 8.9',evidence=['src/test/bank-connections.test.ts','src/test/bank-sync.test.ts','docs/banking-phase8-evidence/p89-resume/affected-unit.log'],note='أصلح رفض أنواع API/SFTP/file غير المدعومة بواسطة MOCK؛ اختبار الاتصال والعامل يرفضان دون حفظ أو إعادة محاولة. المحولات الحقيقية تبقى محجوبة.')
  if aid=='A057':
   row['evidence']+=['docs/banking-phase8-evidence/p89-resume/membership.json','docs/banking-phase8-evidence/p89-resume/affected-unit.log']
   row['note']+=' استئناف 8.9 أصلح عضويات SET ROLE المباشرة وغير المباشرة حتى مع NOINHERIT؛ 4/4 PostgreSQL محلي؛ غياب LOGIN/VPS الفعلي يبقي البند جزئيًا.'
  if aid=='A075':
   row.update(version='استئناف 8.9',evidence=[f'docs/banking-phase8-evidence/p89-resume/fp-{p}.json' for p in ['before','after','cleanup']],note='بصمات خام مطابقة للإغلاق السابق وقبل/بعد/تنظيف الجولة؛ دون استبعاد جديد أو حذف قيد مالي.')
  if aid in ['A084','A085']:
   row['evidence']+=['docs/banking-phase8-evidence/p89-resume/package-build.log','docs/banking-phase8-evidence/p89-resume/package-types.log','docs/banking-phase8-evidence/p89-resume/affected-unit.log']
   row['note']='تجميع وأنواع الحزمة المستقلة نجحا بعد الإصلاح؛ 33/33 اختبارات متأثرة. Full Regression السابق 1235/0/8 محفوظ، لم يعد كاملًا دون داع.'
  if aid=='A090':
   row.update(status='ناجح',environment='قاعدة PostgreSQL محلية مستقلة، أدلة 8.2 محفوظة',version='اعتماد تصحيح 8.2/8.3 أثناء استئناف 8.9',note='30/30 DB؛ 1031 حسابًا وبصماته و1033 هوية؛ 395/395 ملفًا في 8 حاويات؛ Vault 6/6 VERIFIED وmissing_owner_inputs=[] وcleanup=true. يثبت الاستعادة المعزولة التاريخية فقط؛ ليس Restore to new project أو PITR أو تحديث استعادة بعد ترقيات 8.9.')
  if aid=='A100':
   row.update(status='جزئي',note='PDF/Excel والرحلات المحددة مثبتة تاريخيًا؛ لا أدلة مباشرة شاملة لواجهات جميع التقارير وعزلها وإخفاء البيانات الحساسة في كل تقرير. لذلك لا يعد البند الشامل ناجحًا؛ تصحيح متسق مع 8.2/8.3.')
 missing=sorted({p.split('#')[0] for row in rows for p in row['evidence'] if not (root/p.split('#')[0]).is_file()})
 assert not missing,missing
counts=dict(collections.Counter(r['status'] for r in rows));(out/'acceptance-A001-A100.json').write_text(json.dumps({'counts':counts,'rows':rows},ensure_ascii=False,indent=2)+'\n')
text='| المعيار | المتطلب | الحالة | الدليل | النطاق والتحفظ |\n|---|---|---|---|---|\n'
for r in rows:text+=f"| {r['id']} | {r['requirement']} | {r['status']} | {'؛ '.join(r['evidence'])} | {r['environment']}؛ {r['version']}؛ {r['note']} |\n"
(out/'acceptance-A001-A100.md').write_text(text);print(counts)
