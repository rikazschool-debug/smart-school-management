-- Supervision library: الخطة الشاملة لتحسين مستوى التحصيل الدراسي (العلاجي والإثرائي)
-- Reference: pages 14-32 of the user-provided supervision reference. Internal model, no official approval.
-- Additive only: eight new base templates (org_id null). No existing row, table, policy or grant is changed.

insert into public.sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,published_at)
select null,null,'achievement_plan',1,
'الخطة الشاملة لتحسين مستوى التحصيل الدراسي',
'خطة فصلية للمعلم تجمع المسار العلاجي والمسار الإثرائي: تشخيص واقع التحصيل، تصنيف الطلاب، تدخلات علاجية وإثرائية، قياس أثر، ومسؤوليات التنفيذ.',
'plan',
'{"type":"internal","note":"مبنية على الصفحات ١٤–٢٣ من مرجع قدّمه المستخدم؛ نموذج داخلي لا يحمل اعتمادًا رسميًا."}',
'{"steps":true,"create":["supervisor","teacher"],"approve":"principal","print":{"section_breaks":false},"sections":[
{"title":"التعريف والمدة","fields":[
{"key":"plan_teacher","label":"اسم المعلم","type":"text","required":true},
{"key":"plan_subject","label":"المادة والصف","type":"text","required":true},
{"key":"plan_school","label":"المدرسة / الفرع","type":"text"},
{"key":"plan_from","label":"بداية التنفيذ","type":"date","required":true},
{"key":"plan_to","label":"نهاية التنفيذ","type":"date"},
{"key":"plan_extend","label":"قابلة للتمديد وفق نتائج المتابعة","type":"select","options":["نعم","لا"]}]},
{"title":"الرؤية والرسالة","fields":[
{"key":"plan_vision","label":"الرؤية","type":"textarea","required":true,"example":"تحقيق بيئة تعليمية محفزة تضمن تحسن مستويات التحصيل الدراسي لجميع الطلاب، وتنمية قدراتهم وفق إمكاناتهم واستعداداتهم"},
{"key":"plan_mission","label":"الرسالة","type":"textarea","required":true,"example":"تقديم برامج علاجية وإثرائية مبنية على نتائج التقويم والتشخيص، وتوظيف استراتيجيات تعليمية متنوعة، ومتابعة أثرها بصورة دورية"}]},
{"title":"الأهداف العامة","fields":[
{"key":"plan_goals","label":"الأهداف العامة للخطة","type":"goals","required":true,"help":"أهداف قابلة للقياس مثل: رفع تحصيل منخفضي الأداء، معالجة الفجوات التعليمية، إتقان المهارات الأساسية، تنمية المتفوقين، توظيف نتائج التقويم في القرارات"}]},
{"title":"المرحلة الأولى — تشخيص واقع التحصيل","fields":[
{"key":"plan_diagnosis","label":"الإجراءات التشخيصية المتبعة","type":"checks","required":true,"other":true,"options":["تحليل نتائج الاختبارات السابقة والفصلية","تنفيذ اختبار تشخيصي في المهارات والمعارف الأساسية","تحليل إجابات الطلاب وتحديد الأخطاء المتكررة","ملاحظة أداء الطلاب أثناء الحصة","متابعة الواجبات والأنشطة والتكليفات","مراجعة معدلات المشاركة والتفاعل الصفي","إجراء مقابلات فردية مع الطلاب عند الحاجة","التواصل مع الأسرة عند وجود عوامل مؤثرة في التعلم","تحديد المهارات التي لم يتم إتقانها لدى كل طالب"]}]},
{"title":"تصنيف الطلاب وفق مستويات الأداء","fields":[
{"key":"plan_classes","label":"الفئات الثلاث — التصنيف مرن ينتقل وفق التقويم المستمر","type":"table","required":true,"columns":["الفئة","الوصف","عدد الطلاب","أسماء الطلاب"],"help":"الفئة الأولى منخفضو التحصيل، الثانية متوسطو التحصيل، الثالثة مرتفعو التحصيل والمتفوقون"}]},
{"title":"المسار الأول — برنامج العلاج","fields":[
{"key":"plan_remedial","label":"الإجراءات العلاجية المقررة","type":"checks","required":true,"other":true,"options":["تحديد المهارات الأساسية غير المتقنة","إعداد خطة علاجية فردية","التغذية الراجعة الفورية","إعادة التقويم بعد التدخل"]},
{"key":"plan_remedial_notes","label":"تفصيل الإجراءات العلاجية وزمنها","type":"textarea","required":true}]},
{"title":"المسار الثاني — برنامج الإثراء","fields":[
{"key":"plan_enrichment","label":"الإجراءات الإثرائية المقررة","type":"checks","required":true,"other":true,"options":["التعلم القائم على المشروعات","مهام التحدي المتدرج"]},
{"key":"plan_enrichment_notes","label":"تفصيل الأنشطة الإثرائية وزمنها","type":"textarea","required":true}]},
{"title":"آلية رصد التغير وقياس الأثر","fields":[
{"key":"plan_measure","label":"القياسات المعتمدة","type":"checks","required":true,"options":["القياس القبلي","القياس التكويني المرحلي","القياس البعدي"]},
{"key":"plan_measure_notes","label":"أدوات القياس ومؤشراته","type":"textarea","required":true}]},
{"title":"مسؤوليات المعلم أثناء التنفيذ","fields":[
{"key":"plan_duties","label":"المسؤوليات المتعهد بها","type":"list","required":true,"help":"مثل: إجراء التشخيص وتحليل النتائج، تحديد الاحتياجات، إعداد الخطط، اختيار الاستراتيجيات، توثيق الأثر"}]}]}',
'{"create":"المشرف أو المعلم","review":"المدير يراجع","approve":"المدير يعتمد","view":"المعنيون ضمن الفرع","export":"المخولون"}',
'مدة ورؤية ورسالة وأهداف وتشخيص مصنف ومسارين موثقين وآلية قياس أثر ومسؤوليات',
'خطة معتمدة بمسارين وآلية قياس أثر','published',now()
where not exists(select 1 from public.sv_forms where org_id is null and key='achievement_plan');

insert into public.sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,published_at)
select null,null,'achievement_diagnosis',1,
'سجل التشخيص وتصنيف الطلاب',
'سجل تشخيصي يوثّق لكل طالب درجته القبلية والمهارات غير المتقنة ومستواه ونوع التدخل المناسب، نقطة البداية لأي خطة علاجية أو إثرائية.',
'analysis',
'{"type":"internal","note":"مبنية على النموذج (١) في الصفحة ٢٦ من مرجع قدّمه المستخدم؛ ٢٣ صفًا في المرجع والجدول هنا قابل للإضافة."}',
'{"steps":true,"create":["supervisor","teacher"],"approve":"none","print":{"section_breaks":false},"sections":[
{"title":"بيانات السجل","fields":[
{"key":"diag_subject","label":"المادة","type":"text","required":true},
{"key":"diag_class","label":"الفصل / الشعبة","type":"text","required":true},
{"key":"diag_teacher","label":"المعلم","type":"text"},
{"key":"diag_date","label":"تاريخ التشخيص","type":"date","required":true}]},
{"title":"سجل التشخيص وتصنيف الطلاب","fields":[
{"key":"diag_table","label":"الطلاب","type":"table","required":true,"columns":["اسم الطالب","الدرجة القبلية","المهارات غير المتقنة","مستوى الطالب","نوع التدخل"],"help":"مستوى الطالب: منخفض أو متوسط أو مرتفع. نوع التدخل: علاجي أو تعزيز أو إثرائي"}]},
{"title":"قراءة السجل","fields":[
{"key":"diag_summary","label":"خلاصة التشخيص والفجوات الأكثر تكرارًا","type":"textarea","required":true}]}]}',
'{"create":"المشرف أو المعلم","review":"لا يحتاج مراجعة","approve":"لا يحتاج اعتماد","view":"المعنيون ضمن الفرع","export":"المخولون"}',
'صف واحد على الأقل لكل طالب بدرجة قبلية ومهارة غير متقنة ومستوى وتدخل، وخلاصة تشخيصية',
'سجل تشخيص مصنف يصلح أساسًا للخطة العلاجية والإثرائية','published',now()
where not exists(select 1 from public.sv_forms where org_id is null and key='achievement_diagnosis');

insert into public.sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,published_at)
select null,null,'enrichment_tracking',1,
'سجل متابعة البرنامج الإثرائي',
'متابعة الطلاب مرتفعي التحصيل: النشاط الإثرائي لكل طالب، المهارة المستهدفة، مستوى الإنجاز، وملاحظات المعلم.',
'analysis',
'{"type":"internal","note":"مبنية على النموذج (٢) في الصفحة ٢٧ من مرجع قدّمه المستخدم."}',
'{"steps":true,"create":["supervisor","teacher"],"approve":"none","print":{"section_breaks":false},"sections":[
{"title":"بيانات السجل","fields":[
{"key":"enr_subject","label":"المادة","type":"text","required":true},
{"key":"enr_class","label":"الفصل / الشعبة","type":"text","required":true},
{"key":"enr_teacher","label":"المعلم","type":"text"},
{"key":"enr_period","label":"الفترة","type":"text"}]},
{"title":"سجل متابعة البرنامج الإثرائي","fields":[
{"key":"enr_table","label":"الطلاب","type":"table","required":true,"columns":["اسم الطالب","النشاط الإثرائي","المهارة المستهدفة","مستوى الإنجاز","ملاحظات المعلم"],"help":"أمثلة من المرجع: بحث علمي في البحث والاستقصاء، حل مشكلة في التفكير الناقد، مشروع تطبيقي في الإبداع"}]},
{"title":"ملاحظات عامة","fields":[
{"key":"enr_notes","label":"ملاحظات على التنفيذ","type":"textarea"}]}]}',
'{"create":"المشرف أو المعلم","review":"لا يحتاج مراجعة","approve":"لا يحتاج اعتماد","view":"المعنيون ضمن الفرع","export":"المخولون"}',
'صف واحد على الأقل باسم طالب ونشاط ومهارة مستهدفة ومستوى إنجاز',
'سجل متابعة إثرائي موثق لكل طالب','published',now()
where not exists(select 1 from public.sv_forms where org_id is null and key='enrichment_tracking');

insert into public.sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,published_at)
select null,null,'remedial_student_card',1,
'بطاقة متابعة الطالب في البرنامج العلاجي',
'بطاقة لطالب واحد في المسار العلاجي: المهارات المستهدفة، مستواه قبل التدخل، الإجراء العلاجي، مستواه بعده، والملاحظات.',
'analysis',
'{"type":"internal","note":"مبنية على بطاقة متابعة الطالب في البرنامج العلاجي في الصفحة ٢٨ من مرجع قدّمه المستخدم."}',
'{"steps":true,"create":["supervisor","teacher"],"approve":"none","print":{"section_breaks":false},"sections":[
{"title":"بيانات الطالب","fields":[
{"key":"rem_student","label":"اسم الطالب","type":"text","required":true},
{"key":"rem_class","label":"الفصل / الشعبة","type":"text","required":true},
{"key":"rem_subject","label":"المادة","type":"text","required":true}]},
{"title":"بطاقة المتابعة العلاجية","fields":[
{"key":"rem_table","label":"المهارات والتدخلات","type":"table","required":true,"columns":["المهارة المستهدفة","مستوى الطالب قبل التدخل","الإجراء العلاجي","مستوى الأداء بعد التدخل","ملاحظات"]}]},
{"title":"ملاحظات","fields":[
{"key":"rem_notes","label":"ملاحظات المعلم","type":"textarea"}]}]}',
'{"create":"المشرف أو المعلم","review":"لا يحتاج مراجعة","approve":"لا يحتاج اعتماد","view":"المعنيون ضمن الفرع","export":"المخولون"}',
'صف واحد على الأقل بمهارة مستهدفة ومستوى قبل التدخل وإجراء علاجي ومستوى بعده',
'بطاقة متابعة علاجية لطالب واحد','published',now()
where not exists(select 1 from public.sv_forms where org_id is null and key='remedial_student_card');

insert into public.sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,published_at)
select null,null,'achievement_change_card',1,
'بطاقة رصد التغير في مستوى التحصيل',
'رصد تغيّر مستوى الطالب عبر الخطة: درجة قبلية، متابعتان مرحليتان، درجة بعدية، مقدار التحسن، والملاحظات.',
'analysis',
'{"type":"internal","note":"مبنية على النموذج (٣) في الصفحة ٢٩ من مرجع قدّمه المستخدم."}',
'{"steps":true,"create":["supervisor","teacher"],"approve":"none","print":{"section_breaks":false},"sections":[
{"title":"بيانات البطاقة","fields":[
{"key":"chg_subject","label":"المادة","type":"text","required":true},
{"key":"chg_class","label":"الفصل / الشعبة","type":"text","required":true},
{"key":"chg_period","label":"الفترة","type":"text"}]},
{"title":"بطاقة رصد التغير","fields":[
{"key":"chg_table","label":"الطلاب","type":"table","required":true,"columns":["اسم الطالب","قبلي","متابعة أولى","متابعة ثانية","بعدي","مقدار التحسن","ملاحظات"]}]},
{"title":"ملاحظات","fields":[
{"key":"chg_notes","label":"ملاحظات على التغير","type":"textarea"}]}]}',
'{"create":"المشرف أو المعلم","review":"لا يحتاج مراجعة","approve":"لا يحتاج اعتماد","view":"المعنيون ضمن الفرع","export":"المخولون"}',
'صف واحد على الأقل بدرجة قبلية ودرجة بعدية ومقدار تحسن',
'بطاقة رصد تغير موثقة لطلاب الخطة','published',now()
where not exists(select 1 from public.sv_forms where org_id is null and key='achievement_change_card');

insert into public.sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,published_at)
select null,null,'results_decision_log',1,
'سجل تفسير النتائج واتخاذ القرار',
'تفسير كل حالة مرصودة في نتائج الطلاب وتحديد الإجراء المقترح لها، حتى لا يُتخذ قرار تعليمي دون تفسير موثق.',
'analysis',
'{"type":"internal","note":"مبنية على النموذج (٤) في الصفحة ٣٠ من مرجع قدّمه المستخدم؛ الحالات الأربع من المرجع نفسه."}',
'{"steps":true,"create":["supervisor","teacher"],"approve":"none","print":{"section_breaks":false},"sections":[
{"title":"الحالات المرصودة","fields":[
{"key":"dec_cases","label":"الحالات الأربع في المرجع","type":"checks","required":true,"other":true,"options":["تحسن واضح — فاعلية التدخل التعليمي — الاستمرار والانتقال لمستوى أعلى","تحسن محدود — الحاجة إلى مزيد من التدريب — تعديل الأنشطة وزيادة الممارسة","ثبات المستوى — عدم كفاية التدخل أو عدم ملاءمته — إعادة التشخيص وتغيير الاستراتيجية","تراجع المستوى — وجود صعوبة جديدة أو عوامل مؤثرة — دراسة الحالة ووضع تدخل مناسب"]}]},
{"title":"سجل التفسير والقرار","fields":[
{"key":"dec_table","label":"الحالات وتفسيراتها","type":"table","required":true,"columns":["الحالة المرصودة","التفسير المحتمل","الإجراء المقترح"]}]},
{"title":"القرار","fields":[
{"key":"dec_decision","label":"ما تقرر فعله بعد ذلك","type":"textarea","required":true}]}]}',
'{"create":"المشرف أو المعلم","review":"لا يحتاج مراجعة","approve":"لا يحتاج اعتماد","view":"المعنيون ضمن الفرع","export":"المخولون"}',
'حالة مرصودة واحدة على الأقل بتفسير وإجراء مقترح، وقرار مكتوب',
'سجل تفسير نتائج وقرار متخذ','published',now()
where not exists(select 1 from public.sv_forms where org_id is null and key='results_decision_log');

insert into public.sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,published_at)
select null,null,'achievement_final_report',1,
'نموذج التقرير الختامي لقياس أثر الخطة',
'تقرير ختامي يقيس أثر الخطة: أعداد المستهدفين علاجيا وإثرائيا، نتائج كل مسار، أبرز التغيرات والصعوبات، والتوصيات، بتوقيع المعلم واعتماد قائد المدرسة.',
'report',
'{"type":"internal","note":"مبنية على نموذج التقرير الختامي في الصفحة ٣٠ من مرجع قدّمه المستخدم."}',
'{"steps":true,"create":["supervisor","teacher"],"approve":"principal","print":{"section_breaks":false},"sections":[
{"title":"بيانات التقرير","fields":[
{"key":"fr_teacher","label":"اسم المعلم","type":"text","required":true},
{"key":"fr_subject","label":"المادة والصف","type":"text","required":true},
{"key":"fr_remedial_count","label":"عدد الطلاب المستهدفين علاجيا","type":"number","required":true},
{"key":"fr_enrichment_count","label":"عدد الطلاب المستهدفين إثرائيا","type":"number","required":true},
{"key":"fr_period","label":"الفترة الزمنية للتنفيذ","type":"text","required":true}]},
{"title":"أولا — نتائج البرنامج العلاجي","fields":[
{"key":"fr_remedial","label":"نتائج المسار العلاجي","type":"textarea","required":true,"help":"عدد الطلاب الذين تحسن مستواهم، عدد الذين أتقنوا المهارات المستهدفة، عدد الذين يحتاجون استمرار التدخل"}]},
{"title":"ثانيا — نتائج البرنامج الإثرائي","fields":[
{"key":"fr_enrichment","label":"نتائج المسار الإثرائي","type":"textarea","required":true,"help":"عدد المشاركين، عدد المشروعات والأنشطة المنفذة، أبرز المهارات التي تم تنميتها"}]},
{"title":"ثالثا — أبرز التغيرات والصعوبات","fields":[
{"key":"fr_changes","label":"أبرز التغيرات الملحوظة","type":"textarea","required":true},
{"key":"fr_difficulties","label":"الصعوبات التي واجهت التنفيذ","type":"textarea"}]},
{"title":"رابعا — التوصيات","fields":[
{"key":"fr_recs","label":"التوصيات والإجراءات المستقبلية","type":"textarea","required":true}]},
{"title":"التوقيعات","fields":[
{"key":"fr_teacher_sign","label":"اسم المعلم وتوقيعه","type":"signature","required":true},
{"key":"fr_principal_sign","label":"اعتماد قائد المدرسة","type":"signature","required":true}]}]}',
'{"create":"المشرف أو المعلم","review":"المدير يراجع","approve":"المدير يعتمد","view":"المعنيون ضمن الفرع","export":"المخولون"}',
'أعداد المستهدفين ونتائج المسارين والتغيرات والصعوبات والتوصيات وتوقيعان',
'تقرير ختامي معتمد بقياس أثر الخطة','published',now()
where not exists(select 1 from public.sv_forms where org_id is null and key='achievement_final_report');

insert into public.sv_forms(org_id,school_id,key,version,title,purpose,kind,source,spec,roles,acceptance,outputs,status,published_at)
select null,null,'trip_report',1,
'تقرير فني لرحلة',
'تقرير يملأه الطالب بمساعدة ولي الأمر عن رحلة تعليمية: ما شاهده، وما استفاده وتعلمه، وما يحتاج تعديلا في الرحلة القادمة.',
'report',
'{"type":"internal","note":"مبنية على الصفحتين ٣١–٣٢ من مرجع قدّمه المستخدم؛ حُذف اسم الجهة والمركز الأصلي."}',
'{"steps":true,"create":["supervisor","teacher"],"approve":"none","print":{"section_breaks":false},"sections":[
{"title":"بيانات الطالب والرحلة","fields":[
{"key":"tr_student","label":"اسم الطالب","type":"text","required":true},
{"key":"tr_class","label":"الفصل","type":"text","required":true},
{"key":"tr_trip","label":"اسم الرحلة وجهة她","type":"text","required":true},
{"key":"tr_date","label":"تاريخ الرحلة","type":"date"}]},
{"title":"ما شاهده الطالب","fields":[
{"key":"tr_saw","label":"شاهدت أثناء الرحلة","type":"textarea","required":true,"help":"ثلاثة عناصر مرقمة كما في المرجع"}]},
{"title":"ما استفاده","fields":[
{"key":"tr_learned","label":"استفدت وتعلمت من الرحلة","type":"textarea","required":true,"help":"ثلاثة عناصر مرقمة"}]},
{"title":"ما يحتاج تعديلا","fields":[
{"key":"tr_adjust","label":"نحتاج تعديلا في الرحلة القادمة","type":"textarea","required":true,"help":"ثلاثة عناصر مرقمة"}]},
{"title":"التوقيع","fields":[
{"key":"tr_sign","label":"توقيع الطالب أو ولي الأمر","type":"signature","required":true}]}]}',
'{"create":"المشرف أو المعلم","review":"لا يحتاج مراجعة","approve":"لا يحتاج اعتماد","view":"المعنيون ضمن الفرع","export":"المخولون"}',
'ثلاثة أقسام مكتوبة وتوقيع واحد',
'تقرير رحلة موثق من الطالب وولي الأمر','published',now()
where not exists(select 1 from public.sv_forms where org_id is null and key='trip_report');