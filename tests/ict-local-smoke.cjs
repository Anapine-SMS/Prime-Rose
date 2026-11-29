// Run after npm run dev:ict -w @prime-rose/portal. Uses disposable local papers.
const assert = require('node:assert/strict');
const path = require('node:path');
const base = 'http://localhost:3010';
const created = [];
async function request(route, body, cookie, headers = {}) {
  const response = await fetch(base + route, { method: body ? 'POST' : 'GET', headers: { ...(body ? {'content-type':'application/json',origin:base}:{}), ...(cookie?{cookie}:{}), ...headers }, ...(body?{body:JSON.stringify(body)}:{}) });
  const text = await response.text(); let json;
  try { json = JSON.parse(text); } catch { throw Error(route+' returned '+response.status+' instead of JSON'); }
  return { status:response.status, json, cookie:response.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ') };
}
async function login(identifier, role) {
  const result = await request('/api/auth/login',{identifier,password:'IctPractice!2026',role,portal:'family'});
  assert.equal(result.status,200,JSON.stringify(result.json));
  assert.equal(result.json.user.schoolId,'ict-local-school','Smoke test refuses to run against any other school');
  return result.cookie;
}
(async()=>{
  const teacher = await login('ict.teacher@local.test','TEACHER');
  const student = await login('ICT-001','STUDENT');
  const page = await fetch(base+'/ict'); assert.equal(page.status,200); await page.text();
  for (const route of ['/ict/login','/editor/vs/loader.js','/editor/vs/editor/editor.main.js','/editor/vs/editor/editor.main.css']) {
    const response=await fetch(base+route);assert.equal(response.status,200,route);
  }
  const guest=await request('/api/ict');assert.equal(guest.status,401);
  const crossSite=await request('/api/ict',{action:'start',examId:'local-html-practice'},student,{origin:'https://unrelated.example'});assert.equal(crossSite.status,403);
  const bootstrap=await request('/api/ict',null,teacher);assert.equal(bootstrap.status,200);
  const paper={title:'Local verification — disposable',instructions:'Local verification only.',durationMinutes:10,classIds:['ict-local-class'],questionText:'1. Which tag is a paragraph?\nA. <p>\nB. <h1>\nAnswer: A\n\n2. What is HTML?\nA. A web browser\nB. A markup language\nAnswer: B',practicalTask:'Create a heading and paragraph.',practicalMax:20,section:'SECONDARY',practicalRubric:[{id:'heading',label:'School heading',kind:'text',points:10,selector:'body h1',expected:'Unicorn Cosmopolitan College',property:'',minCount:1},{id:'paragraph',label:'Paragraph',kind:'text',points:10,selector:'body p',expected:'',property:'',minCount:1}],starterHtml:'',status:'DRAFT'};
  const create=await request('/api/ict',{action:'saveExam',exam:paper},teacher);assert.equal(create.status,200,JSON.stringify(create.json));const exam=create.json.data.exam;created.push(exam.id);
  const draft=await request('/api/ict',{action:'start',examId:exam.id},student);assert.equal(draft.status,403);
  const publish=await request('/api/ict',{action:'saveExam',exam:{...paper,id:exam.id,status:'PUBLISHED'}},teacher);assert.equal(publish.status,200);
  const assigned=await request('/api/ict',null,student);assert.equal(assigned.status,200);assert.doesNotMatch(JSON.stringify(assigned.json),/"answer":|"snapshot":/);
  const started=await request('/api/ict',{action:'start',examId:exam.id},student);assert.equal(started.status,200,JSON.stringify(started.json));assert.equal(started.json.data.exam.questions.length,2);assert.doesNotMatch(JSON.stringify(started.json),/"answer":|"snapshot":/);
  const attempt=started.json.data.attempt;
  const html='<!DOCTYPE html><html><head><title>My school</title></head><body><h1>Unicorn Cosmopolitan College</h1><p>My ICT practical.</p></body></html>';
  const saved=await request('/api/ict',{action:'save',examId:exam.id,revision:0,answers:{q1:'A',q2:'B'},html},student);assert.equal(saved.status,200,JSON.stringify(saved.json));assert.equal(saved.json.data.attempt.revision,1);
  const resumed=await request('/api/ict',{action:'start',examId:exam.id},student);assert.equal(resumed.json.data.attempt.deadline,attempt.deadline);assert.equal(resumed.json.data.attempt.html,html);
  const stale=await request('/api/ict',{action:'save',examId:exam.id,revision:0,answers:{},html:'stale'},student);assert.equal(stale.status,409);
  const locked=await request('/api/ict',{action:'saveExam',exam:{...paper,id:exam.id,status:'PUBLISHED'}},teacher);assert.equal(locked.status,409);
  const forbidden=await request('/api/ict',{action:'results',examId:exam.id},student);assert.equal(forbidden.status,403);
  const done=await request('/api/ict',{action:'submit',examId:exam.id,revision:1,answers:{q1:'A',q2:'B'},html},student);assert.equal(done.status,200);assert.ok(done.json.data.attempt.submittedAt);
  const result=await request('/api/ict',{action:'results',examId:exam.id},teacher);assert.equal(result.status,200);assert.equal(result.json.data.attempts[0].objectiveScore,2);assert.equal(result.json.data.attempts[0].practicalScore,20);assert.equal(result.json.data.attempts[0].autoPractical.score,20);
  const studentId=result.json.data.attempts[0].studentId;
  const grade=await request('/api/ict',{action:'grade',examId:exam.id,studentId,practicalScore:18,feedback:'Well structured HTML.'},teacher);assert.equal(grade.status,200);assert.equal(grade.json.data.attempts[0].practicalScore,18);
  const restart=await request('/api/ict',{action:'start',examId:exam.id},student);assert.equal(restart.json.data.attempt.id,attempt.id);assert.ok(restart.json.data.attempt.submittedAt);
  console.log('PASS: normal login, paper publication, hidden keys, autosave, resume, stale-tab protection, submission, objective marking, practical grading, no retakes');
  const timed=await request('/api/ict',{action:'saveExam',exam:{...paper,title:'Local verification — expiry',status:'PUBLISHED',closesAt:new Date(Date.now()+9000).toISOString()}},teacher);assert.equal(timed.status,200);const timedId=timed.json.data.exam.id;created.push(timedId);
  const timedStart=await request('/api/ict',{action:'start',examId:timedId},student);assert.equal(timedStart.status,200);
  const timedSave=await request('/api/ict',{action:'save',examId:timedId,revision:0,answers:{q1:'A'},html:'<p>Saved before expiry</p>'},student);assert.equal(timedSave.status,200);
  await new Promise(resolve=>setTimeout(resolve,10000));
  const expired=await request('/api/ict',{action:'submit',examId:timedId,revision:1,answers:{q1:'A',q2:'B'},html:'late edit'},student);assert.equal(expired.status,200);assert.ok(expired.json.data.attempt.submittedAt);assert.equal(expired.json.data.attempt.html,'<p>Saved before expiry</p>');
  const expiredResults=await request('/api/ict',{action:'results',examId:timedId},teacher);assert.equal(expiredResults.json.data.attempts[0].objectiveScore,1);assert.equal(expiredResults.json.data.attempts[0].practicalScore,10);
  console.log('PASS: real server timer expiry submits saved work and rejects late changes');
  const primaryStudent=await login('ICT-P001','STUDENT');
  const primaryBootstrap=await request('/api/ict',null,primaryStudent);assert.equal(primaryBootstrap.status,200);assert.equal(primaryBootstrap.json.data.actor.section,'PRIMARY');assert.ok(primaryBootstrap.json.data.exams.every(view=>view.exam.section==='PRIMARY'));
  const primaryCreate=await request('/api/ict',{action:'saveExam',exam:{...paper,title:'Local verification — primary objectives',section:'PRIMARY',classIds:['ict-local-primary-class'],practicalTask:'',practicalMax:0,practicalRubric:[],status:'PUBLISHED'}},teacher);assert.equal(primaryCreate.status,200,JSON.stringify(primaryCreate.json));const primaryId=primaryCreate.json.data.exam.id;created.push(primaryId);
  const primaryStart=await request('/api/ict',{action:'start',examId:primaryId},primaryStudent);assert.equal(primaryStart.status,200);
  const primarySubmit=await request('/api/ict',{action:'submit',examId:primaryId,revision:0,answers:{q1:'A',q2:'B'},html:''},primaryStudent);assert.equal(primarySubmit.status,200);
  const primaryMarks=await request('/api/ict',{action:'results',examId:primaryId},teacher);assert.equal(primaryMarks.json.data.attempts[0].objectiveScore,2);assert.equal(primaryMarks.json.data.attempts[0].practicalScore,0);
  console.log('PASS: primary branding, objective-only assignment and automatic theory marks');
  console.log('LOCAL ICT SMOKE CHECKS PASSED');
})().catch(error=>{console.error(error.message);process.exitCode=1;}).finally(async()=>{
  if(!created.length)return;
  const portal=path.resolve(__dirname,'../apps/portal');
  process.env.DATABASE_URL='file:'+path.join(portal,'.ict-local/dev.db').replaceAll('\\','/');
  const {PrismaClient}=require(path.join(portal,'.ict-local/client'));const db=new PrismaClient();
  try {await db.schoolSetting.deleteMany({where:{schoolId:'ict-local-school',OR:created.flatMap(id=>[{key:'ict.exam.'+id},{key:{startsWith:'ict.attempt.'+id+'.'}}])}});console.log('Disposable verification papers cleaned up; practice exam retained.');}finally{await db.$disconnect();}
});
