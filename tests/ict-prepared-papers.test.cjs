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
    vm.runInNewContext('(function(require,module,exports){' + code + '\n})', { console, setTimeout, clearTimeout, Date, Math, Set, Map, Promise, Event, URL, ...globals }, { filename: file })(localRequire, mod, mod.exports);
    return mod.exports;
  }
  return load;
}

const load=loader();
const papers=load(path.join(root,'lib/server/ict-prepared-papers.ts'));
const common=load(path.join(root,'lib/ict-exam.ts'));
const grader=load(path.join(root,'lib/server/ict-practical-marking.ts'));
const {socialModelAnswer}=load(path.join(root,'lib/server/ict-social-model.ts'));
test('Both prepared papers contain 30 objective questions and last 75 minutes',()=>{for(const paper of papers.preparedPapers()){assert.equal(paper.durationMinutes,75);const questions=common.parseObjectiveQuestions(paper.questionText);assert.equal(questions.length,30);assert.equal(new Set(questions.map(q=>q.id)).size,30);assert.ok(questions.every(q=>q.options.length===4&&q.options.some(o=>o.label===q.answer)));}});
test('Prepared secondary paper uses taught HTML and inline styles without IDs or alt requirements',()=>{const paper=papers.preparedPapers().find(p=>p.section==='SECONDARY');assert.equal(paper.practicalMax,40);assert.equal(paper.practicalRubric.reduce((n,r)=>n+r.points,0),40);assert.match(paper.practicalTask,/Do NOT use <ul>, <ol> or <li>/);assert.match(paper.practicalTask,/INLINE STYLING/);assert.match(paper.practicalTask,/\/ict-assets\/social-club.svg/);assert.doesNotMatch(paper.practicalTask,/\bid=|\balt\b/);assert.doesNotMatch(paper.questionText,/\bid=|purpose of the alt/);assert.ok(paper.practicalRubric.some(r=>r.kind==='inline-style'));grader.validatePracticalRubric(paper.practicalRubric,40);});
test('Prepared primary exam is objective-only with real block diagrams',()=>{const paper=papers.preparedPapers().find(p=>p.section==='PRIMARY');assert.equal(paper.practicalMax,0);assert.equal(paper.practicalTask,'');assert.equal(paper.practicalRubric.length,0);const questions=common.parseObjectiveQuestions(paper.questionText);assert.ok(questions.filter(q=>q.image).length>=13);for(const q of questions.filter(q=>q.image)){assert.match(q.image.src,/^\/ict-assets\/pictoblox\/[a-z0-9-]+\.svg$/);assert.ok(fs.existsSync(path.join(root,'public',q.image.src)));}});
test('Guided model answer earns all 40 practical marks without IDs or alt',()=>{const result=grader.markHtmlPractical(socialModelAnswer,papers.socialRubric);assert.equal(result.score,40,JSON.stringify(result.criteria.filter(r=>!r.passed)));assert.ok(result.criteria.every(r=>r.passed));assert.doesNotMatch(socialModelAnswer,/\bid=|\balt=/);});
test('Using lists for navigation or adding extra paragraphs loses the associated marks',()=>{const list=grader.markHtmlPractical(socialModelAnswer.replace('</body>','<ul><li>Home</li></ul></body>'),papers.socialRubric);assert.equal(list.score,39);const extra=grader.markHtmlPractical(socialModelAnswer.replace('</body>','<p>Extra</p></body>'),papers.socialRubric);assert.equal(extra.score,39);});
test('Unstyled answers and stylesheet-only answers lose all thirteen inline style marks',()=>{const plain=socialModelAnswer.replace(/ style="[^"]*"/g,'');assert.equal(grader.markHtmlPractical(plain,papers.socialRubric).score,27);const sheet=plain.replace('</head>','<style>body{background-color:lightyellow}h1{text-align:center;color:blue;font-size:32px;font-weight:bold}h2{text-align:center;color:green}p{font-size:18px}</style></head>');assert.equal(grader.markHtmlPractical(sheet,papers.socialRubric).score,27);});
test('Equivalent colour notation works and both paragraphs need their own font-size',()=>{assert.equal(grader.markHtmlPractical(socialModelAnswer.replace('color: blue','color: #0000ff'),papers.socialRubric).score,40);const one=socialModelAnswer.replace('font-size: 18px;', '');assert.equal(grader.markHtmlPractical(one,papers.socialRubric).score,39);});
test('An incorrect inline declaration cannot earn credit through a stylesheet override',()=>{const html=socialModelAnswer.replace('color: white','color: black').replace('</head>','<style>h1{color:white!important}</style></head>');assert.equal(grader.markHtmlPractical(html,papers.socialRubric).score,39);});
test('Horizontal rules and navigation links are marked',()=>{assert.equal(grader.markHtmlPractical(socialModelAnswer.replace('<hr>',''),papers.socialRubric).score,39);assert.equal(grader.markHtmlPractical(socialModelAnswer.replace(/<a\b[^>]*>About<\/a>/,''),papers.socialRubric).score,37);});
test('Block SVGs contain XML-safe spacing rather than HTML-only named entities',()=>{for(const file of fs.readdirSync(path.join(root,'public/ict-assets/pictoblox')).filter(f=>f.endsWith('.svg'))){const svg=fs.readFileSync(path.join(root,'public/ict-assets/pictoblox',file),'utf8');assert.doesNotMatch(svg,/&nbsp;/,file);}});
test('Full local image URL is accepted but a different external host is not',()=>{const good=grader.markHtmlPractical(socialModelAnswer.replace('src="/ict-assets','src="http://localhost:3010/ict-assets'),papers.socialRubric);assert.equal(good.score,40);const bad=grader.markHtmlPractical(socialModelAnswer.replace('src="/ict-assets','src="https://unrelated.example/ict-assets'),papers.socialRubric);assert.equal(bad.score,37);});
test('Image annotations round trip without changing question text or correct answers',()=>{const text=common.objectiveQuestionsToText(papers.primaryQuestions);const q=common.parseObjectiveQuestions(text);assert.equal(q[12].text,papers.primaryQuestions[12].text);assert.equal(q[12].image.src,papers.primaryQuestions[12].image.src);assert.equal(q[12].answer,papers.primaryQuestions[12].answer);});
test('Image annotations cannot point to external hosts or traverse directories',()=>{assert.throws(()=>common.parseObjectiveQuestions('1. Test\n[Image: https://example.com/a.svg | test]\nA. Yes\nB. No\nAnswer: A'),/valid local block image/);assert.throws(()=>common.parseObjectiveQuestions('1. Test\n[Image: /ict-assets/pictoblox/../a.svg | test]\nA. Yes\nB. No\nAnswer: A'),/valid local block image/);});

