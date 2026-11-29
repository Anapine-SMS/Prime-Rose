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

const library=loader()(path.join(root,'lib/ict-exam.ts'));
const marking=loader()(path.join(root,'lib/server/ict-practical-marking.ts'));
const model='<!DOCTYPE html><html lang="en"><head><title>My school</title><style>h1 { color: blue; } body {padding:20px}</style></head><body><h1>Unicorn Cosmopolitan College</h1><p>I enjoy ICT.</p><ul><li>Learning</li><li>Friends</li><li>Sports</li></ul></body></html>';
test('HTML rubric awards full marks for the complete model answer',()=>{const result=marking.markHtmlPractical(model,library.defaultPracticalRubric());assert.equal(result.score,20);assert.equal(result.maximum,20);assert.ok(result.criteria.every(c=>c.passed));});
test('HTML rubric awards partial marks for actual completed requirements',()=>{const result=marking.markHtmlPractical('<title>My school</title><h1>Unicorn Cosmopolitan College</h1><p>ICT</p>',library.defaultPracticalRubric());assert.equal(result.score,8);assert.ok(result.criteria.find(c=>c.id==='document').earned===0);});
test('HTML matching ignores case, text whitespace, colour notation and attribute order',()=>{const result=marking.markHtmlPractical(model.replace('Unicorn Cosmopolitan College','  UNICORN   COSMOPOLITAN  COLLEGE ').replace('color: blue','color: rgb(0, 0, 255)'),library.defaultPracticalRubric());assert.equal(result.score,20);});
test('HTML comments, escaped markup and JavaScript strings earn no element marks',()=>{const fake='<!-- <h1>Unicorn Cosmopolitan College</h1> --><script>const code="<p>text</p><ul><li>A</li><li>B</li><li>C</li></ul>"</script>&lt;h1&gt;Unicorn Cosmopolitan College&lt;/h1&gt;';assert.equal(marking.markHtmlPractical(fake,library.defaultPracticalRubric()).score,0);});
test('Hidden dummy content does not satisfy visible text or list requirements',()=>{const fake='<div style="display:none"><h1>Unicorn Cosmopolitan College</h1><p>ICT</p><ul><li>A</li><li>B</li><li>C</li></ul></div>';assert.equal(marking.markHtmlPractical(fake,library.defaultPracticalRubric()).score,0);});
test('Empty elements and the wrong list item count do not earn full marks',()=>{const result=marking.markHtmlPractical('<h1></h1><p> </p><ul><li>A</li><li>B</li></ul>',library.defaultPracticalRubric());assert.equal(result.score,0);});
test('CSS checks use the resulting property value rather than stale declarations',()=>{const result=marking.markHtmlPractical(model.replace('color: blue;','color: blue; color: red;'),library.defaultPracticalRubric());assert.equal(result.score,17);assert.equal(result.criteria.find(c=>c.id==='colour').passed,false);});
test('HTML attribute checks inspect the actual selected element',()=>{const rubric=[{id:'image',label:'Descriptive alt text',kind:'attribute',points:5,selector:'body img',expected:'School crest',property:'alt',minCount:1}];assert.equal(marking.markHtmlPractical('<img src="data:," alt="school crest">',rubric).score,5);assert.equal(marking.markHtmlPractical('<p>alt="School crest"</p><img src="data:,">',rubric).score,0);});
test('Marking does not execute student scripts or load external resources',()=>{const {ResourceLoader}=require('jsdom');const original=ResourceLoader.prototype.fetch;let requests=0;ResourceLoader.prototype.fetch=function(){requests++;return null;};delete global.__ictUnsafe;try{marking.markHtmlPractical('<script>globalThis.__ictUnsafe=true</script><script src="https://example.invalid/a.js"></script><link rel="stylesheet" href="https://example.invalid/a.css"><iframe src="https://example.invalid/"></iframe><img src="https://example.invalid/a.png">',library.defaultPracticalRubric());assert.equal(global.__ictUnsafe,undefined);assert.equal(requests,0);}finally{ResourceLoader.prototype.fetch=original;}});
test('Rubric validation rejects bad selectors, invalid CSS, repeated IDs and mismatched totals',()=>{const rubric=library.defaultPracticalRubric();assert.throws(()=>marking.validatePracticalRubric(rubric,19),/add up/);assert.throws(()=>marking.validatePracticalRubric([{...rubric[1],selector:'div['}],2),/invalid HTML selector/);assert.throws(()=>marking.validatePracticalRubric([{...rubric[5],expected:'not-a-colour'}],3),/invalid CSS/);assert.throws(()=>marking.validatePracticalRubric([rubric[0],rubric[0]],8),/unique ID/);});
test('A valid rubric round trips with its declared total',()=>{assert.equal(marking.validatePracticalRubric(library.defaultPracticalRubric(),20).length,7);});
test('Legacy practical work without a rubric is not assigned an invented automatic score',()=>{const attempt={html:model,practicalScore:null,snapshot:{section:'SECONDARY'}};marking.automaticallyMarkPractical(attempt);assert.equal(attempt.practicalScore,null);});
test('Primary practical is physical and adds no online practical marks',()=>{const attempt={html:model,practicalScore:null,snapshot:{section:'PRIMARY',practicalMax:0}};marking.automaticallyMarkPractical(attempt);assert.equal(attempt.practicalScore,0);assert.equal(attempt.autoPractical,undefined);});

