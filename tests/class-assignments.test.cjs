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
    vm.runInNewContext('(function(require,module,exports){' + code + '\n})', { ...globals, console, setTimeout, clearTimeout, Date, Math, Set, Map, Promise, Event }, { filename: file })(localRequire, mod, mod.exports);
    return mod.exports;
  }
  return load;
}

function fixture(){
 const writes=[];const tx={classSubject:{findMany:async()=>[],deleteMany:async q=>{writes.push({remove:q.where});},upsert:async q=>{writes.push(q);return {id:'record',...q.create};}},teacher:{findUniqueOrThrow:async()=>({subjectIds:[]}),update:async()=>({})}};
 const prisma={classGroup:{findFirst:async()=>({id:'ss1-science',level:{section:'SECONDARY'}})},subject:{findMany:async q=>q.where.id.in.map(id=>({id,section:'SECONDARY'}))},teacher:{findFirst:async()=>({id:'abioye'})},$transaction:async fn=>fn(tx)};
 const helpers={can(){},str:v=>typeof v==='string'&&v?v:undefined,sectionsOfTeacher:async()=>['SECONDARY']};
 const module=loader({'@duga/core/server':{prisma,logAudit:async()=>{}},'../helpers':helpers,'../dbFilters':{ciEquals:v=>v}})(path.join(root,'lib/server/modules/classes.ts')).classesModule;
 return {writes,module,tx,prisma,helpers,ctx:{id:'ss1-science',session:{user:{id:'admin',schoolId:'school',role:'OWNER'}},body:{subjectIds:['biology'],teachers:{biology:'abioye'},replace:true}}};
}
test('subject assignment affects only the selected class and teacher-subject pair',async()=>{const f=fixture();await f.module.actions.assignSubject(f.ctx);const upsert=f.writes.find(row=>row.create);assert.equal(upsert.create.classGroupId,'ss1-science');assert.equal(upsert.create.subjectId,'biology');assert.equal(upsert.create.teacherId,'abioye');assert.equal(f.writes.filter(row=>row.create).length,1);assert.equal(f.writes[0].remove.classGroupId,'ss1-science');assert.deepEqual(Array.from(f.writes[0].remove.subjectId.notIn),['biology']);});
test('cross-class bulk assignment cannot spread subjects to unrelated classes',async()=>{const f=fixture();f.ctx.body.classGroupIds=['jss2'];await assert.rejects(f.module.actions.assignSubject(f.ctx),/individual class/);assert.equal(f.writes.length,0);});
test('one teacher can teach all chosen subjects in one class without affecting another class',async()=>{const f=fixture();f.ctx.body.subjectIds=['math','english','science'];f.ctx.body.teachers={};f.ctx.body.teacherId='abioye';await f.module.actions.assignSubject(f.ctx);const rows=f.writes.filter(row=>row.create);assert.equal(rows.length,3);assert.ok(rows.every(row=>row.create.classGroupId==='ss1-science'&&row.create.teacherId==='abioye'));});

test('removing every unchecked subject applies only to that class',async()=>{const f=fixture();f.ctx.body.subjectIds=[];await f.module.actions.assignSubject(f.ctx);assert.equal(f.writes.length,1);assert.equal(f.writes[0].remove.classGroupId,'ss1-science');assert.equal(f.writes[0].remove.subjectId.notIn.length,0);});
test('subjects with academic history cannot be silently deleted',async()=>{const f=fixture();f.tx.classSubject.findMany=async()=>[{_count:{examScores:1}}];await assert.rejects(f.module.actions.assignSubject(f.ctx),/academic records/);assert.equal(f.writes.length,0);});
test('primary subjects cannot be assigned to secondary classes',async()=>{const f=fixture();f.prisma.subject.findMany=async()=>[{id:'biology',section:'PRIMARY'}];await assert.rejects(f.module.actions.assignSubject(f.ctx),/Only secondary/);assert.equal(f.writes.length,0);});
test('a teacher must belong to the target class arm',async()=>{const f=fixture();f.helpers.sectionsOfTeacher=async()=>['PRIMARY'];await assert.rejects(f.module.actions.assignSubject(f.ctx),/not assigned to this school section/);assert.equal(f.writes.length,0);});
test('junior and senior subjects for the same teacher remain separate pairs',async()=>{const f=fixture();await f.module.actions.assignSubject(f.ctx);f.ctx.id='jss2';f.prisma.classGroup.findFirst=async()=>({id:'jss2',level:{section:'SECONDARY'}});f.ctx.body.subjectIds=['integrated-science'];f.ctx.body.teachers={'integrated-science':'abioye'};await f.module.actions.assignSubject(f.ctx);const rows=f.writes.filter(row=>row.create);assert.equal(rows.length,2);assert.equal(rows[0].create.classGroupId,'ss1-science');assert.equal(rows[0].create.subjectId,'biology');assert.equal(rows[1].create.classGroupId,'jss2');assert.equal(rows[1].create.subjectId,'integrated-science');});
const branding=loader()(path.join(root,'lib/school-brand.ts'));
test('secondary users get the college brand regardless of section casing',()=>{assert.equal(branding.schoolBrand(' Secondary ',['SECONDARY']),'secondary');assert.equal(branding.schoolBrand(null,['SECONDARY']),'secondary');assert.equal(branding.SCHOOL_NAMES.secondary,'Unicorn Cosmopolitan College');});
test('nursery and primary use Prime Rose Academy; families across arms see both',()=>{assert.equal(branding.schoolBrand('NURSERY',['NURSERY','PRIMARY']),'primary');assert.equal(branding.SCHOOL_NAMES.primary,'Prime Rose Academy');assert.equal(branding.schoolBrand(null,['PRIMARY','SECONDARY']),'combined');assert.equal(branding.schoolBrand('SECONDARY',['PRIMARY','SECONDARY']),'secondary');});

test('student API scope follows the current class even when an old profile says primary',async()=>{const helpers=loader({'@duga/core':{assertPermission(){}},'@duga/core/server':{prisma:{classGroup:{findFirst:async q=>{assert.equal(q.where.id,'jss2');assert.equal(q.where.schoolId,'school');return {level:{section:'SECONDARY'}};}}}}})(path.join(root,'lib/server/helpers.ts'));const section=await helpers.resolveSection({session:{user:{role:'STUDENT',schoolId:'school',student:{section:'PRIMARY',currentClassGroupId:'jss2'}}}});assert.equal(section,'SECONDARY');});
test('a primary teacher can teach every chosen subject in the selected primary class',async()=>{const f=fixture();f.ctx.id='primary3';f.ctx.body.subjectIds=['math','english','science'];f.ctx.body.teachers={};f.ctx.body.teacherId='abioye';f.prisma.classGroup.findFirst=async()=>({id:'primary3',level:{section:'PRIMARY'}});f.prisma.subject.findMany=async q=>q.where.id.in.map(id=>({id,section:'PRIMARY'}));f.helpers.sectionsOfTeacher=async()=>['PRIMARY'];await f.module.actions.assignSubject(f.ctx);const rows=f.writes.filter(row=>row.create);assert.equal(rows.length,3);assert.ok(rows.every(row=>row.create.classGroupId==='primary3'&&row.create.teacherId==='abioye'));});
