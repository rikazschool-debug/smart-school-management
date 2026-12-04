CREATE OR REPLACE FUNCTION private._sv_spec_ok(_spec jsonb)
 RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $function$
declare f jsonb; keys text[] := '{}'; codes text[]; it jsonb; w jsonb;
begin
  if jsonb_typeof(_spec->'sections') is distinct from 'array' or jsonb_array_length(_spec->'sections')=0 then raise exception 'النموذج يحتاج قسمًا واحدًا على الأقل'; end if;
  if exists(select 1 from jsonb_array_elements(_spec->'sections') s where coalesce(btrim(s->>'title'),'')='') then raise exception 'كل قسم يحتاج عنوانًا'; end if;
  if exists(select 1 from jsonb_array_elements(_spec->'sections') s where jsonb_typeof(s->'fields') is distinct from 'array' or jsonb_array_length(s->'fields')=0) then raise exception 'كل قسم يحتاج حقلًا واحدًا على الأقل'; end if;
  if _spec ? 'steps' and jsonb_typeof(_spec->'steps')<>'boolean' then raise exception 'إعداد الخطوات غير صالح'; end if;
  if _spec ? 'print' and jsonb_typeof(_spec->'print')<>'object' then raise exception 'إعدادات الطباعة غير صالحة'; end if;
  for f in select x from jsonb_array_elements(_spec->'sections') s, jsonb_array_elements(s->'fields') x loop
    if coalesce(f->>'key','')='' or coalesce(btrim(f->>'label'),'')='' then raise exception 'كل حقل يحتاج مفتاحًا وتسمية'; end if;
    if f->>'key' !~ '^[a-z][a-z0-9_]{0,39}$' then raise exception 'مفتاح الحقل «%» يقبل حروفًا لاتينية صغيرة وأرقامًا فقط', f->>'label'; end if;
    if f->>'key' = any(keys) then raise exception 'مفتاح حقل مكرر: %', f->>'key'; end if;
    if f->>'type' not in ('text','textarea','date','datetime','number','select','goals','actions','recs','list','indicators','checks','table','participation','signature') then raise exception 'نوع حقل غير معروف: %', f->>'type'; end if;
    if f->>'type'='select' and (jsonb_typeof(f->'options') is distinct from 'array' or jsonb_array_length(f->'options')<2) then raise exception 'حقل الاختيار «%» يحتاج خيارين على الأقل', f->>'label'; end if;
    if f->>'type'='checks' and (jsonb_typeof(f->'options') is distinct from 'array' or jsonb_array_length(f->'options')<1) then raise exception 'حقل الاختيارات المتعددة «%» يحتاج خيارًا واحدًا على الأقل', f->>'label'; end if;
    if f->>'type'='table' and (jsonb_typeof(f->'columns') is distinct from 'array' or jsonb_array_length(f->'columns')<1 or exists(select 1 from jsonb_array_elements_text(f->'columns') c where btrim(c)='')) then raise exception 'الجدول «%» يحتاج عمودًا مسمّى واحدًا على الأقل', f->>'label'; end if;
    if f->>'type'='participation' and (coalesce(f->>'rows','') !~ '^\d{1,2}$' or coalesce(f->>'cols','') !~ '^\d{1,2}$' or (f->>'rows')::int not between 1 and 12 or (f->>'cols')::int not between 1 and 12) then raise exception 'مخطط المشاركات «%» يحتاج صفوفًا وأعمدة من ١ إلى ١٢', f->>'label'; end if;
    if f->>'type'='indicators' then
      if jsonb_typeof(f->'items') is distinct from 'array' or jsonb_array_length(f->'items')=0 then raise exception 'حقل المؤشرات «%» يحتاج بندًا واحدًا على الأقل', f->>'label'; end if;
      if jsonb_typeof(f->'levels') is distinct from 'array' or jsonb_array_length(f->'levels')<2 then raise exception 'حقل المؤشرات «%» يحتاج مستويين على الأقل', f->>'label'; end if;
      if exists(select 1 from jsonb_array_elements_text(f->'levels') l where btrim(l)='' or l in ('nl','na','لم يُلاحظ','لا ينطبق')) then raise exception '«لم يُلاحظ» و«لا ينطبق» متاحان تلقائيًا ولا يُكتبان مستوى'; end if;
      if coalesce((f->>'total')::boolean,false) and exists(select 1 from jsonb_array_elements_text(f->'levels') l where l !~ '^\d+(\.\d+)?$') then raise exception 'الإجمالي في «%» يحتاج مستويات رقمية', f->>'label'; end if;
      codes := '{}';
      for it in select * from jsonb_array_elements(f->'items') loop
        if coalesce(it->>'code','')='' or coalesce(btrim(it->>'label'),'')='' then raise exception 'كل بند مؤشر يحتاج رمزًا ونصًا'; end if;
        if it->>'code' = any(codes) then raise exception 'رمز بند مكرر: %', it->>'code'; end if; codes := codes || (it->>'code');
        if it ? 'weight' and (jsonb_typeof(it->'weight')<>'number' or (it->>'weight')::numeric < 0) then raise exception 'وزن البند «%» يجب أن يكون رقمًا غير سالب', it->>'label'; end if;
      end loop;
      if f ? 'level_desc' and (jsonb_typeof(f->'level_desc')<>'object' or exists(select 1 from jsonb_object_keys(f->'level_desc') k where not ((f->'levels') ? k))) then raise exception 'وصف مستوى غير موجود في سلّم «%»', f->>'label'; end if;
    end if;
    if f ? 'evidence' and (f->>'type'<>'indicators' or f->>'evidence' not in ('required','optional')) then raise exception 'ربط الشاهد بالبند متاح لحقول المؤشرات فقط'; end if;
    if f ? 'private' and jsonb_typeof(f->'private')<>'boolean' then raise exception 'إعداد الخصوصية غير صالح'; end if;
    w := f->'when';
    if w is not null then
      if jsonb_typeof(w)<>'object' or not ((w->>'field') = any(keys)) then raise exception 'شرط ظهور «%» يجب أن يعتمد على حقل سابق', f->>'label'; end if;
      if not (w ? 'eq' or (w ? 'in' and jsonb_typeof(w->'in')='array' and jsonb_array_length(w->'in')>0)) then raise exception 'شرط ظهور «%» يحتاج قيمة', f->>'label'; end if;
    end if;
    keys := keys || (f->>'key');
  end loop; end $function$;

CREATE OR REPLACE FUNCTION private._sv_missing_stage2(_spec jsonb, _data jsonb)
 RETURNS text[] LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $function$
declare s jsonb; f jsonb; k text; v jsonb; out text[] := '{}'; it jsonb; i int; w jsonb; shown boolean; lab text; code text; e jsonb;
begin
  for s in select * from jsonb_array_elements(coalesce(_spec->'sections','[]')) loop
    for f in select * from jsonb_array_elements(coalesce(s->'fields','[]')) loop
      k := f->>'key'; lab := f->>'label'; v := _data->k; w := f->'when'; shown := true;
      if w is not null then
        shown := case when w ? 'in' then coalesce(_data->>(w->>'field'),'') in (select jsonb_array_elements_text(w->'in')) else coalesce(_data->>(w->>'field'),'') = w->>'eq' end;
      end if;
      continue when not shown or not coalesce((f->>'required')::boolean,false);
      case f->>'type'
      when 'goals' then
        if jsonb_typeof(v) is distinct from 'array' or jsonb_array_length(v)=0 then out := out || lab; else
          i := 0; for it in select * from jsonb_array_elements(v) loop i := i+1;
            if coalesce(btrim(it->>'goal'),'')='' or coalesce(btrim(it->>'indicator'),'')='' or coalesce(btrim(it->>'baseline'),'')='' or coalesce(btrim(it->>'target'),'')='' then
              out := out || (lab||' '||i||': الهدف والمؤشر وخط الأساس والمستهدف'); end if; end loop; end if;
      when 'actions' then
        if jsonb_typeof(v) is distinct from 'array' or jsonb_array_length(v)=0 then out := out || lab; else
          i := 0; for it in select * from jsonb_array_elements(v) loop i := i+1;
            if coalesce(btrim(it->>'action'),'')='' or coalesce(btrim(it->>'owner'),'')='' or coalesce(it->>'due','')='' or coalesce(btrim(it->>'evidence'),'')='' then
              out := out || (lab||' '||i||': الإجراء والمسؤول والموعد والشاهد'); end if; end loop; end if;
      when 'recs' then
        if jsonb_typeof(v) is distinct from 'array' or jsonb_array_length(v)=0 then out := out || lab; else
          i := 0; for it in select * from jsonb_array_elements(v) loop i := i+1;
            if coalesce(btrim(it->>'text'),'')='' or coalesce(it->>'follow_due','')='' then out := out || (lab||' '||i||': التوصية وموعد متابعتها'); end if; end loop; end if;
      when 'list' then
        if jsonb_typeof(v) is distinct from 'array' or not exists(select 1 from jsonb_array_elements_text(v) x where btrim(x)<>'') then out := out || lab; end if;
      when 'checks' then
        if not ((jsonb_typeof(v->'picked')='array' and jsonb_array_length(v->'picked')>0) or coalesce(btrim(v->>'other'),'')<>'') then out := out || lab; end if;
      when 'table' then
        if jsonb_typeof(v) is distinct from 'array' or not exists(select 1 from jsonb_array_elements(v) r, jsonb_each_text(r) c where btrim(c.value)<>'') then out := out || lab; end if;
      when 'participation' then
        if jsonb_typeof(v->'cells') is distinct from 'array' or not exists(select 1 from jsonb_array_elements_text(v->'cells') c where c ~ '^\d+$' and c::int>0) then out := out || lab; end if;
      when 'signature' then
        if coalesce(btrim(v->>'name'),'')='' then out := out || lab; end if;
      when 'indicators' then
        for it in select * from jsonb_array_elements(coalesce(f->'items','[]')) loop
          code := it->>'code'; e := v->code;
          if e is null or (coalesce(e->>'level','')='' and coalesce(e->>'state','') not in ('nl','na')) then out := out || (lab||': '||(it->>'label'));
          elsif e->>'state'='na' and coalesce(btrim(e->>'reason'),'')='' then out := out || (lab||': سبب «لا ينطبق» في '||(it->>'label')); end if;
        end loop;
      else
        if v is null or jsonb_typeof(v)='null' or btrim(v #>> '{}')='' then out := out || lab; end if;
      end case;
    end loop;
  end loop;
  return out; end $function$;

insert into public.sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,published_at)
select null,null,'teacher_followup_card',1,'بطاقة متابعة أداء المعلم','زيارة صفية لمتابعة أداء المعلم وتقويمه ببنود ودرجات ١–٥ مع ملاحظات، ومخطط مشاركات الطلاب، والنتائج والتوصيات ومتابعتها.','observation','{"type": "internal", "note": "بطاقة مبنية بمنشئ النماذج على مرجع قدّمه المستخدم (صفحتان)؛ حُذفت بيانات الجهة الأصلية وأسماؤها وقيمها المعبأة."}'::jsonb,'{"ack": true, "teacher": true, "steps": true, "create": ["supervisor"], "approve": "principal", "autofill": ["الفرع", "المعلم", "المشرف"], "print": {"section_breaks": false, "layout": "card"}, "sections": [{"title": "بيانات الحصة", "fields": [{"key": "visit_day", "type": "select", "label": "اليوم", "options": ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس"], "required": true}, {"key": "visit_date", "type": "date", "label": "التاريخ", "required": true}, {"key": "class_name", "type": "text", "label": "الفصل", "required": true}, {"key": "period", "type": "select", "label": "الحصة", "options": ["الأولى", "الثانية", "الثالثة", "الرابعة", "الخامسة", "السادسة", "السابعة", "الثامنة"], "required": true}, {"key": "subject", "type": "text", "label": "المادة", "required": true}, {"key": "lesson_title", "type": "text", "label": "عنوان الدرس", "required": true}]}, {"title": "الحضور والزيارة", "fields": [{"key": "students_count", "type": "number", "label": "عدد الطلاب"}, {"key": "present", "type": "number", "label": "الحضور"}, {"key": "absent", "type": "number", "label": "الغياب"}, {"key": "visit_no", "type": "number", "label": "رقم الزيارة"}, {"key": "visit_purpose", "type": "checks", "label": "الغرض من الزيارة", "options": ["متابعة وتقويم الأداء"], "other": true, "required": true}, {"key": "visit_mode", "type": "select", "label": "نوع الزيارة", "options": ["حضوري", "عن بعد"], "required": true}]}, {"title": "التقويم", "fields": [{"key": "evaluation", "type": "indicators", "label": "عناصر التقويم", "levels": ["5", "4", "3", "2", "1"], "level_desc": {"5": "ممتاز", "4": "جيد جدًا", "3": "جيد", "2": "مقبول", "1": "ضعيف"}, "items": [{"code": "e1", "label": "تطبيق قواعد السلوك الوظيفي وأخلاقيات مهنة التعليم", "group": "المسؤولية", "weight": 1}, {"code": "e2", "label": "التعاون الإيجابي في بيئة العمل", "group": "التواصل والتعاون", "weight": 1}, {"code": "e3", "label": "الالتزام بآداب الحوار شفهيًا وكتابيًا", "group": "التواصل والتعاون", "weight": 1}, {"code": "e4", "label": "الالتزام بخطة التطوير المهني", "group": "التطور المهني", "weight": 1}, {"code": "e5", "label": "تبادل الخبرات المهنية والتخصصية مع زملائه وتفعيل مجتمعات التعلم المهنية", "group": "التطور المهني", "weight": 1}, {"code": "e6", "label": "تقديم إنتاج معرفي وتوظيف تطبيقات الذكاء الاصطناعي في الدرس", "group": "التطور المهني", "weight": 1}, {"code": "e7", "label": "تصميم خطة فصلية للمقرر", "group": "التخطيط وإعداد الدرس", "weight": 1}, {"code": "e8", "label": "التخطيط للدرس وفق منهجية علمية واضحة", "group": "التخطيط وإعداد الدرس", "weight": 1}, {"code": "e9", "label": "التهيئة المناسبة لدعم أهداف التعلم", "group": "تطبيق استراتيجيات التعلم", "weight": 1}, {"code": "e10", "label": "تنفيذ درس يحقق أهداف التعلم", "group": "تطبيق استراتيجيات التعلم", "weight": 1}, {"code": "e11", "label": "توظيف تقنيات ووسائل تعليمية تحقق أهداف الدرس", "group": "تطبيق استراتيجيات التعلم", "weight": 1}, {"code": "e12", "label": "توظيف المنصة التعليمية وتنفيذ التعلم المدمج لخدمة الطلاب", "group": "تطبيق استراتيجيات التعلم", "weight": 1}, {"code": "e13", "label": "تقديم مادة علمية صحيحة ترتبط بأهداف التعلم وتناسب خبرات الطلاب", "group": "تطبيق استراتيجيات التعلم", "weight": 1}, {"code": "e14", "label": "تطبيق استراتيجيات تعليمية متنوعة تحقق أهداف التعلم بما يناسب أنماط طلاب مختلفة", "group": "تطبيق استراتيجيات التعلم", "weight": 1}, {"code": "e15", "label": "ربط الدرس بواقع الحياة وتكامله مع المواد الأخرى", "group": "تطبيق استراتيجيات التعلم", "weight": 1}, {"code": "e16", "label": "طرح أسئلة صفية مناسبة مع مراعاتها للفروق الفردية", "group": "تطبيقات التعلم", "weight": 1}, {"code": "e17", "label": "إشراك الطلاب في أنشطة الدرس بما يحقق العدالة بينهم", "group": "تطبيقات التعلم", "weight": 1}, {"code": "e18", "label": "تشخيص مستويات الطلاب بأساليب متنوعة", "group": "تقويم التعلم", "weight": 1}, {"code": "e19", "label": "بناء خطة متكاملة لتعزيز الطلاب وفق احتياجاتهم مع مراعاة التميز ومعالجة الضعف", "group": "تقويم التعلم", "weight": 1}, {"code": "e20", "label": "متابعة الواجبات المنزلية والكتاب وأوراق العمل بدقة التصحيح واكتماله", "group": "تقويم التعلم", "weight": 1}, {"code": "e21", "label": "تهيئة بيئة تعليمية مناسبة بنائية ومعززة ومحفزة للتعلم", "group": "بيئة التعلم", "weight": 1}, {"code": "e22", "label": "إدارة مشاركات واستفسارات الطالب الصوتية والمكتوبة بفاعلية", "group": "بيئة التعلم", "weight": 1}, {"code": "e23", "label": "إدارة واستثمار وقت التعلم بكفاءة عالية", "group": "بيئة التعلم", "weight": 1}, {"code": "e24", "label": "مستوى تفاعل الطالب خلال الدرس", "group": "التحصيل الدراسي", "weight": 1}, {"code": "e25", "label": "مستوى تحصيل الطلاب العلمي", "group": "التحصيل الدراسي", "weight": 1}], "notes": true, "total": true, "required": true}]}, {"title": "أساليب الزيارة", "fields": [{"key": "methods", "type": "checks", "label": "الأساليب المتبعة", "options": ["الزيارة الصفية والاجتماع بالمعلم", "الاطلاع على مدى مشاركته في النشاطات الخارجية للمادة", "الاطلاع على الإعداد للدرس", "إجراء اختبار قصير للطلاب", "الاطلاع على الواجبات والتطبيقات", "الاطلاع على التقويم والاختبارات", "المعلم جديد على المادة"], "other": true, "other_label": "أساليب أخرى اتبعها المشرف"}]}, {"title": "نتائج الزيارة", "fields": [{"key": "results", "type": "textarea", "label": "نتائج الزيارة"}, {"key": "prev_recs", "type": "textarea", "label": "مستوى تنفيذ التوصيات السابقة", "example": "ينفذ التعليمات والتوصيات"}, {"key": "strengths", "type": "textarea", "label": "مواطن القوة والتميز"}, {"key": "support", "type": "textarea", "label": "الدعم والخبرات من المشرف / جلسة المداولة"}, {"key": "recs", "type": "recs", "label": "التوصيات", "required": true}]}, {"title": "مخطط مشاركات الطلاب بالفصل", "fields": [{"key": "participation", "type": "participation", "label": "مخطط مشاركات الطلاب بالفصل", "rows": 5, "cols": 6, "help": "اضغط على المقعد لإضافة مشاركة، وزر «−» للإنقاص."}, {"key": "participation_eval", "type": "checks", "label": "تقييم مشاركات الطلاب وفق توزيع الطلاب بالفصل", "options": ["يوزع المشاركات بعدالة بين الطلاب", "يركز على طلاب بعينهم طوال الحصة", "يهمل أغلب الطلاب لحساب آخرين", "يراعي الفروق الفردية بين الطلاب"]}, {"key": "participation_rec", "type": "textarea", "label": "التوصية"}]}, {"title": "التوقيعات", "fields": [{"key": "teacher_sign", "type": "signature", "label": "المعلم"}, {"key": "supervisor_sign", "type": "signature", "label": "المشرف"}]}]}'::jsonb,'{"create": "المشرف المسند إليه المعلم", "review": "المعلم يطّلع ويعقّب", "approve": "المدير يعتمد التقرير أو يعيده", "view": "المعلم والمدير والمالك", "export": "المشرف والمدير"}'::jsonb,'كل بند له درجة من ١ إلى ٥ أو «لم يُلاحظ»/«لا ينطبق» بسبب؛ والتوصيات بموعد متابعة.','بطاقة زيارة مطبوعة وتقرير أسبوعي','published',now()
where not exists(select 1 from public.sv_forms where org_id is null and key='teacher_followup_card');