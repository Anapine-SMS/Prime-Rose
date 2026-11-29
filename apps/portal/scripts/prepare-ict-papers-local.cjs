// Prepare only the isolated localhost school, never a production school.
const fs=require('node:fs'),path=require('node:path');
const base='http://localhost:3010';let cookie='';
async function api(body){const response=await fetch(base+'/api/ict',{method:body?'POST':'GET',headers:{cookie,...(body?{'content-type':'application/json',origin:base}:{})},...(body?{body:JSON.stringify(body)}:{})});const json=await response.json();if(!response.ok||!json.ok)throw Error(json.error||'ICT request failed');return json.data;}
(async()=>{
 const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({identifier:'ict.teacher@local.test',password:'IctPractice!2026',role:'TEACHER',portal:'family'})});
 const auth=await login.json();if(!login.ok||auth.user?.schoolId!=='ict-local-school')throw Error('Local practice examiner login is required.');
 cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
 const bootstrap=await api();const {papers}=await api({action:'preparedPapers'});
 const output=path.resolve(__dirname,'../../../../outputs/ICT-exam-papers');fs.mkdirSync(output,{recursive:true});
 const saved=[];
 for(const paper of papers){
  const classIds=bootstrap.classes.filter(c=>c.section===paper.section).map(c=>c.id);if(!classIds.length)throw Error('Missing local classes for '+paper.section);
  const existing=bootstrap.exams.find(exam=>exam.title===paper.title);
  const exam=existing??(await api({action:'saveExam',exam:{...paper,classIds,status:'PUBLISHED'}})).exam;
  saved.push({id:exam.id,title:exam.title,section:exam.section,questions:exam.questions.length,minutes:exam.durationMinutes});
  fs.writeFileSync(path.join(output,paper.section.toLowerCase()+'-objective-questions-and-answers.txt'),paper.title+'\nTime: 1 hour 15 minutes (75 minutes)\n\n'+paper.questionText+'\n');
  if(paper.section==='SECONDARY'){fs.writeFileSync(path.join(output,'secondary-practical-instructions.txt'),paper.practicalTask+'\n');fs.writeFileSync(path.join(output,'secondary-practical-marking-scheme.json'),JSON.stringify(paper.practicalRubric,null,2)+'\n');}
 }
 fs.writeFileSync(path.join(output,'local-papers.json'),JSON.stringify(saved,null,2)+'\n');
 console.log(JSON.stringify({prepared:saved,teacherCopies:output}));
})().catch(error=>{console.error(error.message);process.exitCode=1;});
