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

const {htmlSuggestions}=loader()(path.join(root,'lib/ict-html-completions.ts'));
function accept(text,offset,label){const item=htmlSuggestions(text,offset).find(item=>item.label===label);assert.ok(item,`${label} suggestion missing`);return {item,text:text.slice(0,item.start)+item.insertText.replace('$0','')+text.slice(item.end)};}
test('accepting head or p creates the opening and closing tags',()=>{for(const tag of ['head','p']){const result=accept('<'+tag,tag.length+1,tag);assert.equal(result.text,`<${tag}></${tag}>`);assert.equal(result.item.insertText,`<${tag}>$0</${tag}>`);}});
test('tag completion preserves the surrounding HTML',()=>{const text='<body><p</body>';assert.equal(accept(text,8,'p').text,'<body><p></p></body>');});
test('completion consumes an existing greater-than character',()=>{assert.equal(accept('<p>',2,'p').text,'<p></p>');});
test('completion does not duplicate a closing tag that already exists',()=>{assert.equal(accept('<p></p>',2,'p').text,'<p></p>');});
test('completion replaces the rest of a partially typed tag',()=>{assert.equal(accept('<head>',3,'head').text,'<head></head>');});
test('HTML void elements have no fabricated closing tags',()=>{for(const tag of ['img','input','br','meta'])assert.equal(accept('<'+tag,tag.length+1,tag).text,`<${tag}>`);});
test('attribute and closing-tag suggestions are retained',()=>{const attrs=htmlSuggestions('<img ',5);assert.ok(attrs.some(item=>item.label==='src'));assert.ok(attrs.some(item=>item.label==='alt'));const closes=htmlSuggestions('<p>Text</',9);assert.ok(closes.some(item=>item.label==='/p'));});
test('HTML comments do not offer paired element snippets',()=>{assert.equal(htmlSuggestions('<!-- <p',7).length,0);});


const quick=loader()(path.join(root,'lib/ict-quick-completions.ts'));
test('phone editor pairs tags and positions the cursor between them',()=>{const item=quick.quickHtmlCompletions('<p',2).find(x=>x.label==='p');const result=quick.insertQuickCompletion('<p',item);assert.equal(result.value,'<p></p>');assert.equal(result.cursor,3);});
test('phone editor supplies a complete blueprint and keeps existing work around insertions',()=>{const value='<p>Saved work</p>\n!';const item=quick.quickHtmlCompletions(value,value.length)[0];const result=quick.insertQuickCompletion(value,item);assert.ok(result.value.startsWith('<p>Saved work</p>\n<!DOCTYPE html>'));assert.match(result.value,/<head>/);assert.match(result.value,/<body>/);assert.doesNotMatch(result.value,/\$0/);});
test('phone editor handles void tags, existing closing tags and partial names',()=>{for(const [value,tag,expected] of [['<img','img','<img>'],['<p></p>','p','<p></p>'],['<head>','head','<head></head>']]){const offset=value==='<'?'1':value.indexOf('>')<0?value.length:value.indexOf('>');const item=quick.quickHtmlCompletions(value,Number(offset)).find(x=>x.label===tag);assert.equal(quick.insertQuickCompletion(value,item).value,expected);}});

test('phone editor suggests src, href and taught inline CSS without modifying values',()=>{for(const [value,label] of [['<img ','src'],['<a h','href'],['<h1 style="back','background-color'],['<p style="color: blue; font','font-size']])assert.ok(quick.quickHtmlCompletions(value,value.length).some(x=>x.label===label),value);assert.equal(quick.quickHtmlCompletions('<p style="color: red',20).length,0);assert.equal(quick.quickHtmlCompletions('<!-- <p',7).length,0);});
