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


function rosterFixture(active=11,withdrawn=6){
 const group={id:'prep-a',name:'Class A',level:{id:'prep',name:'Preparatory',section:'PRIMARY'},classSubjects:[],session:{name:'2026/2027'}};
 const records=Array.from({length:active+withdrawn},(_,i)=>({id:String(i),schoolId:'school',status:i<active?'ACTIVE':'WITHDRAWN',currentClassGroupId:'prep-a',section:'PRIMARY',classGroup:group,user:{firstName:'Student',lastName:String(i)},parentLinks:[]}));
 const matches=(where,row)=>!where?.status||typeof where.status==='string'?(!where?.status||row.status===where.status):row.status!==where.status.not;
 const prisma={student:{findMany:async q=>{const rows=records.filter(row=>matches(q.where,row));return q.take?rows.slice(0,q.take):rows;}},classGroup:{findMany:async q=>[{...group,_count:{students:records.filter(row=>matches(q.include?._count?.select?.students?.where,row)).length}}]},academicSession:{findMany:async()=>[]},user:{findMany:async()=>[]},classLevel:{findMany:async()=>[]},subject:{findMany:async()=>[]},schoolSection:{findMany:async()=>[]},feeOverride:{findMany:async()=>[]},invoice:{findMany:async()=>[]}};
 const helpers={str:v=>typeof v==='string'?v:undefined,can(){},resolveSection:async()=>undefined,hasPermission:()=>true,feeInfoOf:()=>({})};
 const load=loader({'@duga/core/server':{prisma,schoolFeeLedgerFor:async()=>new Map(),logAudit:async()=>{}},'@duga/core':{hasPermission:()=>true},'../helpers':helpers,'../dbFilters':{ciEquals:v=>v},'./admissionNumbers':{}});
 return {records,prisma,classes:load(path.join(root,'lib/server/modules/classes.ts')).classesModule,students:load(path.join(root,'lib/server/modules/students.ts')).studentsModule,ctx:{session:{user:{schoolId:'school',id:'admin',role:'OWNER'}},query:new URLSearchParams(),body:{}}};
}
test('11 current and 6 archived pupils produce 11 on both class cards and student lists',async()=>{const f=rosterFixture();const list=await f.students.list(f.ctx),classes=await f.classes.list(f.ctx);assert.equal(list.items.length,11);assert.equal(classes.items[0]._count.students,11);assert.equal(f.records.length,17);});
test('archive listing retains withdrawn pupils without affecting normal counts',async()=>{const f=rosterFixture();f.ctx.query.set('archived','true');const result=await f.students.list(f.ctx);assert.equal(result.items.length,6);assert.ok(result.items.every(row=>row.status==='WITHDRAWN'));});
test('student rosters do not silently stop at 300 pupils',async()=>{const f=rosterFixture(351,0);const result=await f.students.list(f.ctx);assert.equal(result.items.length,351);});
const rules=loader()(path.join(root,'lib/student-roster.ts'));
test('section scope uses current placement and remains independent of search OR filters',()=>{const where=rules.currentRosterWhere('school','SECONDARY');assert.equal(where.schoolId,'school');assert.equal(where.status.not,'WITHDRAWN');assert.equal(where.AND[0].OR[0].classGroup.level.section,'SECONDARY');assert.equal(where.AND[0].OR[1].currentClassGroupId,null);});

test('moving a pupil saves the new class, matching arm and history in one transaction',async()=>{const f=rosterFixture();const saved=[];f.prisma.student.findFirst=async()=>({id:'student',currentClassGroupId:'prep-a'});f.prisma.classGroup.findFirst=async()=>({id:'jss1',level:{section:'SECONDARY'}});f.prisma.$transaction=async fn=>{const staged=[];await fn({student:{update:async q=>staged.push(q)},placementHistory:{create:async q=>staged.push(q)}});saved.push(...staged);};f.ctx.id='student';f.ctx.body={classGroupId:'jss1'};await f.students.actions.promote(f.ctx);assert.equal(saved[0].data.currentClassGroupId,'jss1');assert.equal(saved[0].data.section,'SECONDARY');assert.equal(saved[1].data.fromClassGroupId,'prep-a');assert.equal(saved[1].data.toClassGroupId,'jss1');});
test('a failed placement-history write does not commit a class move',async()=>{const f=rosterFixture();const saved=[];f.prisma.student.findFirst=async()=>({id:'student',currentClassGroupId:'prep-a'});f.prisma.classGroup.findFirst=async()=>({id:'jss1',level:{section:'SECONDARY'}});f.prisma.$transaction=async fn=>{const staged=[];await fn({student:{update:async q=>staged.push(q)},placementHistory:{create:async()=>{throw Error('History save failed');}}});saved.push(...staged);};f.ctx.id='student';f.ctx.body={classGroupId:'jss1'};await assert.rejects(f.students.actions.promote(f.ctx),/History save failed/);assert.equal(saved.length,0);});
