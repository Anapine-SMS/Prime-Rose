const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const root = path.resolve(__dirname, '../apps/portal');
function loader(overrides = {}, globals = {}) {
  const cache = new Map();
  function load(file) {
    file = path.resolve(file); if (cache.has(file)) return cache.get(file).exports;
    const mod = { exports: {} }; cache.set(file, mod);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const localRequire = id => { if (id in overrides) return overrides[id]; if (id.startsWith('@/')) return load(path.join(root, id.slice(2)) + '.ts'); if (id.startsWith('.')) return load(path.resolve(path.dirname(file), id) + '.ts'); return require(id); };
    vm.runInNewContext('(function(require,module,exports){' + code + '\n})', { console, setTimeout, clearTimeout, Date, Math, Set, Map, Promise, Event, ...globals }, { filename: file })(localRequire, mod, mod.exports);
    return mod.exports;
  }
  return load;
}

const examLib = loader()(path.join(root, 'lib/ict-exam.ts'));
function fixture() {
  let now = Date.parse('2026-11-26T09:00:00Z');
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }
  const records = new Map();
  const classes = [{id:'class-1',name:'JSS2',session:{name:'2026/2027'},level:{name:'JSS2',section:'SECONDARY'}}];
  let session = {user:{id:'examiner',schoolId:'school',role:'OWNER',firstName:'Exam',lastName:'Teacher',mustChangePassword:false}};
  const prisma = {schoolSetting:{
    findUnique:async q => {const v=records.get(q.where.schoolId_key.schoolId+':'+q.where.schoolId_key.key);return v?structuredClone(v):null;},
    findMany:async q => [...records.values()].filter(v=>v.schoolId===q.where.schoolId&&v.key.startsWith(q.where.key.startsWith)).map(v=>structuredClone(v)),
    count:async q => (await prisma.schoolSetting.findMany(q)).length,
    upsert:async q => {const id=q.where.schoolId_key.schoolId+':'+q.where.schoolId_key.key;const existing=records.get(id);const row=existing?{...existing,...q.update}:q.create;records.set(id,structuredClone(row));return row;},
  },student:{findFirst:async()=>null},classGroup:{findMany:async()=>classes,findFirst:async q=>classes.find(c=>c.id===q.where.id),findUnique:async q=>classes.find(c=>c.id===q.where.id)},$transaction:async fn=>{const before=structuredClone(records);try{return await fn(prisma);}catch(e){records.clear();for(const[k,v]of before)records.set(k,v);throw e;}}};
  const service=loader({'@duga/core/server':{prisma,getSession:async()=>session},'./dbFilters':{ciEquals:v=>v},'./helpers':{sectionsOfAdmin:async()=>['SECONDARY']}},{Date:Clock})(path.join(root,'lib/server/ict-exam.ts'));
  const student = (classId='class-1',schoolId='school',id='student-1') => ({user:{id,schoolId,role:'STUDENT',firstName:'A',lastName:'Student',mustChangePassword:false,student:{id,admissionNumber:'UCC-001',status:'ACTIVE',section:'SECONDARY',currentClassGroupId:classId}}});
  const input={title:'ICT Exam',instructions:'Read all questions.',classIds:['class-1'],durationMinutes:30,practicalMax:20,questionText:examLib.QUESTION_FORMAT_EXAMPLE,practicalTask:'Build an HTML page',starterHtml:'',status:'PUBLISHED',section:'SECONDARY',practicalRubric:examLib.defaultPracticalRubric()};
  return {service,prisma,records,classes,student,input,owner:session,advance:ms=>{now+=ms;},setSession:s=>{session=s;},create:async()=>{const r=await service.ictAction(session,{action:'saveExam',exam:input});return r.exam;}};
}

test('ICT bulk paste extracts all questions, HTML options and correct answer keys',()=>{const q=examLib.parseObjectiveQuestions(examLib.QUESTION_FORMAT_EXAMPLE.replaceAll('\n','\r\n'));assert.equal(q.length,2);assert.equal(q[0].answer,'A');assert.equal(q[1].options[1].text,'<p>');assert.equal(q[1].answer,'B');});
test('ICT paste rejects missing answer keys and repeated or nonconsecutive options',()=>{assert.throws(()=>examLib.parseObjectiveQuestions('1. Test\nA. One\nB. Two'),/valid answer/);assert.throws(()=>examLib.parseObjectiveQuestions('1. Test\nA. One\nA. Two\nAnswer: A'),/consecutive/);assert.throws(()=>examLib.parseObjectiveQuestions('1. Test\nA. One\nB. Two\nAnswer: C'),/valid answer/);});
test('ICT permits multiline question text and option text',()=>{const [q]=examLib.parseObjectiveQuestions('1) Pick the best answer\nfor this example.\nA) Option one\nwith another line\nB) Option two\nCorrect answer: A');assert.match(q.text,/for this example/);assert.match(q.options[0].text,/another line/);});
test('ICT does not expose answer keys or objectives before the student starts',async()=>{const f=fixture();await f.create();const data=await f.service.ictBootstrap(f.student());assert.equal(data.exams.length,1);assert.equal(data.exams[0].exam.questionCount,2);assert.equal(data.exams[0].exam.questions,undefined);assert.doesNotMatch(JSON.stringify(data),/"answer":|"snapshot":|"createdBy":/);});
test('ICT class assignment and tenant boundaries are enforced server side',async()=>{const f=fixture();const exam=await f.create();await assert.rejects(f.service.ictAction(f.student('other-class'),{action:'start',examId:exam.id}),/not assigned/);await assert.rejects(f.service.ictAction(f.student('class-1','another-school'),{action:'start',examId:exam.id}),/not found/);assert.equal((await f.service.ictBootstrap(f.student('other-class'))).exams.length,0);});
test('ICT draft and scheduled papers cannot be started early',async()=>{const f=fixture();f.input.status='DRAFT';let exam=await f.create();await assert.rejects(f.service.ictAction(f.student(),{action:'start',examId:exam.id}),/not open/);f.input.status='PUBLISHED';f.input.opensAt='2026-11-26T10:00:00Z';exam=await f.create();await assert.rejects(f.service.ictAction(f.student(),{action:'start',examId:exam.id}),/not open/);});
test('ICT resume preserves the same attempt and server deadline after reload',async()=>{const f=fixture();const exam=await f.create();const first=await f.service.ictAction(f.student(),{action:'start',examId:exam.id});f.advance(300000);const resumed=await f.service.ictAction(f.student(),{action:'start',examId:exam.id});assert.equal(resumed.attempt.id,first.attempt.id);assert.equal(resumed.attempt.deadline,first.attempt.deadline);assert.doesNotMatch(JSON.stringify(resumed),/"answer":|"snapshot":/);});
test('ICT deadline never exceeds the paper closing time',async()=>{const f=fixture();f.input.closesAt='2026-11-26T09:05:00Z';const exam=await f.create();const view=await f.service.ictAction(f.student(),{action:'start',examId:exam.id});assert.equal(Date.parse(view.attempt.deadline),Date.parse(f.input.closesAt));});
test('ICT autosave persists HTML and answers and rejects stale tab writes',async()=>{const f=fixture();const exam=await f.create();const actor=f.student();await f.service.ictAction(actor,{action:'start',examId:exam.id});const saved=await f.service.ictAction(actor,{action:'save',examId:exam.id,revision:0,answers:{q1:'A'},html:'<h1>School</h1>'});assert.equal(saved.attempt.revision,1);assert.equal(saved.attempt.html,'<h1>School</h1>');await assert.rejects(f.service.ictAction(actor,{action:'save',examId:exam.id,revision:0,answers:{},html:'stale'}),/another tab/);const current=await f.service.ictAction(actor,{action:'start',examId:exam.id});assert.equal(current.attempt.html,'<h1>School</h1>');});
test('ICT rejects answers to other questions and oversized practical work',()=>{const exam={questions:examLib.parseObjectiveQuestions(examLib.QUESTION_FORMAT_EXAMPLE)};assert.throws(()=>examLib.validateAttemptInput(exam,{answers:{q999:'A'},html:''}),/does not match/);assert.throws(()=>examLib.validateAttemptInput(exam,{answers:{q1:'Z'},html:''}),/does not match/);assert.throws(()=>examLib.validateAttemptInput(exam,{answers:{},html:'x'.repeat(200001)}),/200,000/);});
test('ICT submit auto-marks objectives and permanently closes the attempt',async()=>{const f=fixture();const exam=await f.create();const actor=f.student();await f.service.ictAction(actor,{action:'start',examId:exam.id});const done=await f.service.ictAction(actor,{action:'submit',examId:exam.id,revision:0,answers:{q1:'A',q2:'B'},html:'<h1>Done</h1>'});assert.ok(done.attempt.submittedAt);assert.equal(done.attempt.objectiveScore,undefined);await f.service.ictAction(actor,{action:'save',examId:exam.id,revision:1,answers:{},html:'changed'});const results=await f.service.ictAction(f.owner,{action:'results',examId:exam.id});assert.equal(results.attempts[0].objectiveScore,2);assert.equal(results.attempts[0].html,'<h1>Done</h1>');});
test('ICT expiration submits saved work and ignores answers sent after the deadline',async()=>{const f=fixture();const exam=await f.create();const actor=f.student();await f.service.ictAction(actor,{action:'start',examId:exam.id});await f.service.ictAction(actor,{action:'save',examId:exam.id,revision:0,answers:{q1:'A'},html:'saved'});f.advance(31*60000);const late=await f.service.ictAction(actor,{action:'submit',examId:exam.id,revision:1,answers:{q1:'A',q2:'B'},html:'too late'});assert.ok(late.attempt.submittedAt);assert.equal(late.attempt.html,'saved');const results=await f.service.ictAction(f.owner,{action:'results',examId:exam.id});assert.equal(results.attempts[0].objectiveScore,1);});
test('ICT submitted or expired attempts cannot be restarted as new attempts',async()=>{const f=fixture();const exam=await f.create();const first=await f.service.ictAction(f.student(),{action:'start',examId:exam.id});f.advance(31*60000);const second=await f.service.ictAction(f.student(),{action:'start',examId:exam.id});assert.equal(second.attempt.id,first.attempt.id);assert.ok(second.attempt.submittedAt);});
test('ICT freezes paper edits once any student has started',async()=>{const f=fixture();const exam=await f.create();await f.service.ictAction(f.student(),{action:'start',examId:exam.id});await assert.rejects(f.service.ictAction(f.owner,{action:'saveExam',exam:{...f.input,id:exam.id,title:'Changed'}}),/already started/);});
test('ICT students cannot create papers, view class results, or grade',async()=>{const f=fixture();const exam=await f.create();for(const action of ['saveExam','results','grade','preparedPapers'])await assert.rejects(f.service.ictAction(f.student(),{action,examId:exam.id,exam:f.input}),/cannot manage/);});
test('ICT practical marking validates bounds and records examiner feedback',async()=>{const f=fixture();const exam=await f.create();const actor=f.student();await f.service.ictAction(actor,{action:'start',examId:exam.id});await assert.rejects(f.service.ictAction(f.owner,{action:'grade',examId:exam.id,studentId:actor.user.student.id,practicalScore:5}),/Wait/);await f.service.ictAction(actor,{action:'submit',examId:exam.id,revision:0,answers:{q1:'A'},html:'<h1>Work</h1>'});await assert.rejects(f.service.ictAction(f.owner,{action:'grade',examId:exam.id,studentId:actor.user.student.id,practicalScore:21}),/between 0 and 20/);const result=await f.service.ictAction(f.owner,{action:'grade',examId:exam.id,studentId:actor.user.student.id,practicalScore:0,feedback:'Please add a paragraph.'});assert.equal(result.attempts[0].practicalScore,0);assert.equal(result.attempts[0].feedback,'Please add a paragraph.');});
test('ICT teacher cannot edit another examiner paper or assign an unrelated class',async()=>{const f=fixture();const exam=await f.create();const teacher={user:{...f.owner.user,id:'other-teacher',role:'TEACHER',teacher:{id:'teacher-id'}}};await assert.rejects(f.service.ictAction(teacher,{action:'saveExam',exam:{...f.input,id:exam.id}}),/cannot manage/);await assert.rejects(f.service.ictAction(f.owner,{action:'saveExam',exam:{...f.input,classIds:['unknown']}}),/Choose classes/);});
test('ICT authentication rejects missing session, password-change accounts and withdrawn students',async()=>{const f=fixture();f.setSession(null);await assert.rejects(f.service.ictSession(),/Sign in/);f.setSession({user:{...f.student().user,mustChangePassword:true}});await assert.rejects(f.service.ictSession(),/personal password/);const actor=f.student();actor.user.student.status='WITHDRAWN';f.setSession(actor);await assert.rejects(f.service.ictSession(),/active class/);});
test('ICT preview starts with restrictive policy and removes redirect meta and base tags',()=>{const html=examLib.previewDocument('<meta http-equiv="refresh" content="0;url=https://example.com"><base href="https://example.com"><h1>Hello</h1>');assert.match(html,/default-src 'none'/);assert.doesNotMatch(html,/http-equiv="refresh"|<base/i);assert.match(html,/<h1>Hello<\/h1>/);});

test('Secondary submission automatically marks objectives and practical from the saved rubric',async()=>{const f=fixture();const exam=await f.create();const actor=f.student();await f.service.ictAction(actor,{action:'start',examId:exam.id});await f.service.ictAction(actor,{action:'submit',examId:exam.id,revision:0,answers:{q1:'A',q2:'B'},html:'<title>School</title><h1>Unicorn Cosmopolitan College</h1><p>ICT</p>',practicalScore:100});const result=await f.service.ictAction(f.owner,{action:'results',examId:exam.id});assert.equal(result.attempts[0].objectiveScore,2);assert.equal(result.attempts[0].practicalScore,8);assert.equal(result.attempts[0].autoPractical.score,8);});
test('Secondary expiry automatically marks the last saved practical',async()=>{const f=fixture();const exam=await f.create();const actor=f.student();await f.service.ictAction(actor,{action:'start',examId:exam.id});await f.service.ictAction(actor,{action:'save',examId:exam.id,revision:0,answers:{q1:'A'},html:'<title>School</title><h1>Unicorn Cosmopolitan College</h1><p>ICT</p>'});f.advance(31*60000);const result=await f.service.ictAction(f.owner,{action:'results',examId:exam.id});assert.equal(result.attempts[0].practicalScore,8);assert.ok(result.attempts[0].submittedAt);});
test('Primary publishes without an online practical and automatically marks objectives only',async()=>{const f=fixture();f.classes[0].level.section='PRIMARY';Object.assign(f.input,{section:'PRIMARY',practicalTask:'',practicalMax:0,practicalRubric:[],starterHtml:''});const exam=await f.create();assert.equal(exam.practicalMax,0);const actor=f.student();actor.user.student.section='PRIMARY';await f.service.ictAction(actor,{action:'start',examId:exam.id});const data=await f.service.ictAction(actor,{action:'submit',examId:exam.id,revision:0,answers:{q1:'A',q2:'B'},html:'ignored HTML'});assert.equal(data.attempt.html,'');const result=await f.service.ictAction(f.owner,{action:'results',examId:exam.id});assert.equal(result.attempts[0].objectiveScore,2);assert.equal(result.attempts[0].practicalScore,0);assert.equal((await f.service.ictBootstrap(actor)).actor.section,'PRIMARY');await assert.rejects(f.service.ictAction(f.owner,{action:'grade',examId:exam.id,studentId:actor.user.student.id,practicalScore:10}),/no online practical/);});
test('An exam cannot be assigned to a class from the wrong school arm',async()=>{const f=fixture();f.input.section='PRIMARY';await assert.rejects(f.create(),/selected school arm/);});
test('Students never receive the private rubric or automatic score breakdown',async()=>{const f=fixture();const exam=await f.create();const actor=f.student();await f.service.ictAction(actor,{action:'start',examId:exam.id});const result=await f.service.ictAction(actor,{action:'submit',examId:exam.id,revision:0,answers:{q1:'A'},html:'<title>School</title>'});assert.doesNotMatch(JSON.stringify(result),/practicalRubric|autoPractical|practicalOverrides|gradedBy/);});
test('Automatic practical overrides require a reason and preserve the original automatic mark',async()=>{const f=fixture();const exam=await f.create();const actor=f.student();await f.service.ictAction(actor,{action:'start',examId:exam.id});await f.service.ictAction(actor,{action:'submit',examId:exam.id,revision:0,answers:{q1:'A'},html:'<title>School</title>'});await assert.rejects(f.service.ictAction(f.owner,{action:'grade',examId:exam.id,studentId:actor.user.student.id,practicalScore:18}),/reason/);const result=await f.service.ictAction(f.owner,{action:'grade',examId:exam.id,studentId:actor.user.student.id,practicalScore:18,feedback:'Equivalent work verified by examiner.'});assert.equal(result.attempts[0].autoPractical.score,2);assert.equal(result.attempts[0].practicalScore,18);assert.equal(result.attempts[0].practicalOverrides[0].reason,'Equivalent work verified by examiner.');});


test('ICT student details use the saved student photo and current class, with only the signed-in profile queried',async()=>{const f=fixture();const actor=f.student();f.prisma.student.findFirst=async q=>{assert.equal(q.where.id,actor.user.student.id);assert.equal(q.where.userId,actor.user.id);assert.equal(q.where.schoolId,'school');return {photoUrl:'/student-photo.jpg',admissionNumber:'UCC-NEW',user:{firstName:'Current',lastName:'Student',avatarUrl:'/avatar.jpg'}};};const data=await f.service.ictBootstrap(actor);assert.equal(data.actor.photoUrl,'/student-photo.jpg');assert.equal(data.actor.name,'Current Student');assert.equal(data.actor.admissionNumber,'UCC-NEW');assert.equal(data.actor.academicSession,'2026/2027');assert.equal(data.actor.className,'JSS2');});
test('ICT profile falls back to the portal avatar and allows a missing photo',async()=>{const f=fixture();const user={firstName:'A',lastName:'Student',avatarUrl:'/avatar.jpg'};f.prisma.student.findFirst=async()=>({photoUrl:null,admissionNumber:'UCC-001',user});assert.equal((await f.service.ictBootstrap(f.student())).actor.photoUrl,'/avatar.jpg');user.avatarUrl=null;assert.equal((await f.service.ictBootstrap(f.student())).actor.photoUrl,null);});


test('ICT groups custom junior/senior sections under college and nursery/preparatory under academy',()=>{
 for(const section of ['Secondary','Junior Secondary','Senior Secondary','Junior','Senior','College','Unicorn Cosmopolitan College','JSS','SSS','SS1']) assert.equal(examLib.schoolArm(section),'SECONDARY',section);
 for(const section of ['Primary','Nursery','Preparatory','Prime Rose Academy','Reception','Junior Primary','Senior Nursery']) assert.equal(examLib.schoolArm(section),'PRIMARY',section);
 assert.equal(examLib.schoolArm('Science','SSS 1'),'SECONDARY');
 assert.equal(examLib.schoolArm('Nursery','Nursery 1'),'PRIMARY');
});

test('ICT returns full class names and school sections for both assignment lists',async()=>{
 const f=fixture();f.classes[0].name='Science';f.classes[0].level={name:'SSS 1',section:'Senior Secondary'};
 f.classes.push({id:'nursery',name:'A',level:{name:'Preparatory Class',section:'Nursery'},session:{name:'2026/2027'}});
 const data=await f.service.ictBootstrap(f.owner);
 assert.equal(data.actor.section,'MIXED');
 assert.equal(data.classes.find(c=>c.id==='class-1').name,'SSS 1 Science');
 assert.equal(data.classes.find(c=>c.id==='class-1').section,'SECONDARY');
 assert.equal(data.classes.find(c=>c.id==='nursery').name,'Preparatory Class A');
 assert.equal(data.classes.find(c=>c.id==='nursery').section,'PRIMARY');
 assert.equal(data.classes.find(c=>c.id==='nursery').schoolSection,'Nursery');
 assert.equal(examLib.examClassName('JSS 2','JSS 2 A'),'JSS 2 A');
});

test('ICT publishes custom-section primary and secondary papers to their own classes only',async()=>{
 const f=fixture();f.classes[0].level={name:'SS1',section:'Senior Secondary'};
 f.classes.push({id:'primary-class',name:'A',level:{name:'Primary 4',section:'Primary'},session:{name:'2026/2027'}});
 const secondary=await f.create();assert.equal(secondary.section,'SECONDARY');
 const primaryInput={...f.input,section:'PRIMARY',classIds:['primary-class'],practicalMax:0,practicalTask:'',practicalRubric:[]};
 const primary=(await f.service.ictAction(f.owner,{action:'saveExam',exam:primaryInput})).exam;
 assert.equal((await f.service.ictBootstrap(f.student())).exams[0].exam.id,secondary.id);
 const primaryView=await f.service.ictBootstrap(f.student('primary-class'));
 assert.equal(primaryView.actor.section,'PRIMARY');assert.equal(primaryView.exams.length,1);assert.equal(primaryView.exams[0].exam.id,primary.id);
 await assert.rejects(f.service.ictAction(f.owner,{action:'saveExam',exam:{...primaryInput,classIds:['class-1']}}),/selected school arm/);
});

test('ICT class queries preserve tenant and explicit teacher/admin access restrictions',async()=>{
 const f=fixture();let query;f.prisma.classGroup.findMany=async q=>{query=q;return f.classes;};
 await f.service.ictBootstrap({user:{...f.owner.user,role:'TEACHER',teacher:{id:'teacher-1'}}});
 assert.equal(query.where.schoolId,'school');assert.equal(query.where.OR[0].classSubjects.some.teacherId,'teacher-1');
 assert.equal(query.select.level.select.name,true);
 await f.service.ictBootstrap({user:{...f.owner.user,role:'ADMIN',admin:{id:'admin-1'}}});
 assert.deepEqual(Array.from(query.where.level.section.in),['SECONDARY']);
});
