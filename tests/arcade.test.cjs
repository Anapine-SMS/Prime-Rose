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
const load = loader(), rules = load(path.join(root, 'lib/arcade-match.ts')), arcade = load(path.join(root, 'lib/arcade.ts'));
const dictionary = new Set(['CAT', 'AT', 'CA', 'IT']);
const move = (state, actor, from, to) => rules.advanceMatch('chess', state, actor, actor, { type: 'move', from, to }, dictionary);
test('chess rejects illegal moves and moves out of turn', () => {
  assert.throws(() => move({ history: [] }, 0, 'e2', 'e5'));
  assert.throws(() => rules.advanceMatch('chess', { history: [] }, 0, 1, { type: 'move', from: 'e7', to: 'e5' }, dictionary), /turn/);
});
test('chess checkmate awards the actual winning player', () => {
  let state = { history: [] }, result;
  for (const [actor, from, to] of [[0,'f2','f3'],[1,'e7','e5'],[0,'g2','g4'],[1,'d8','h4']]) { result = move(state, actor, from, to); state = result.state; }
  assert.equal(result.finished, true); assert.equal(result.scores[1], 100); assert.equal(result.scores[0], 0);
});
test('earned chess undo restores the requester’s previous turn', () => {
  let state = move({ history: [] }, 0, 'e2','e4').state; state = move(state,1,'e7','e5').state;
  const result = rules.advanceMatch('chess',state,0,0,{type:'undo'},dictionary);
  assert.equal(result.state.history.length,0); assert.equal(result.turn,0);
});
test('chess castling and en passant use legal chess rules', () => {
  const { Chess } = require('chess.js'); const game = new Chess();
  for (const san of ['e4','e5','Nf3','Nc6','Bc4','Nf6']) game.move(san);
  const castle = move({history:game.history()},0,'e1','g1'); assert.equal(castle.state.history.at(-1),'O-O');
  const ep = new Chess(); for (const san of ['e4','a6','e5','d5']) ep.move(san);
  assert.match(move({history:ep.history()},0,'e5','d6').state.history.at(-1), /^exd6/);
});
const wordState = () => ({ board:[], bag:[], racks:[[{letter:'C',points:3},{letter:'A',points:1},{letter:'T',points:1}],[{letter:'I',points:1}]], scores:[0,0],passes:0,message:'' });
test('Scrabble scores from server-owned tiles and rejects rack reuse', () => {
  const action = {type:'word',tiles:[{cell:111,rack:0},{cell:112,rack:1},{cell:113,rack:2}]};
  const original = wordState(); const result = rules.advanceMatch('scrabble',original,0,0,action,dictionary);
  assert.equal(result.state.board.length,3); assert.equal(result.state.scores[0],11); assert.equal(original.board.length,0);
  assert.throws(() => rules.advanceMatch('scrabble',wordState(),0,0,{type:'word',tiles:[{cell:111,rack:0},{cell:112,rack:0}]},dictionary), /different/);
});
test('Scrabble enforces centre star, connected words, dictionary and turns', () => {
  const state = wordState();
  assert.throws(() => rules.advanceMatch('scrabble',state,0,1,{type:'pass'},dictionary), /turn/);
  assert.throws(() => rules.advanceMatch('scrabble',state,0,0,{type:'word',tiles:[{cell:0,rack:0},{cell:1,rack:1}]},dictionary), /centre/);
  assert.throws(() => rules.advanceMatch('scrabble',state,0,0,{type:'word',tiles:[{cell:112,rack:2},{cell:113,rack:0}]},dictionary), /word list/);
});
test('blank tiles retain zero points and cannot become multiple letters', () => {
  const state = wordState(); state.racks[0] = [{letter:'?',points:0},{letter:'T',points:1}];
  const result = rules.advanceMatch('scrabble',state,0,0,{type:'word',tiles:[{cell:112,rack:0,letter:'A'},{cell:113,rack:1}]},dictionary);
  assert.equal(result.state.board[0].points,0);
  assert.throws(() => rules.advanceMatch('scrabble',state,0,0,{type:'word',tiles:[{cell:112,rack:0,letter:'CAT'}]},dictionary), /blank/);
});
test('invalid multiplayer request payloads are rejected', () => {
  for (const value of [null,{}, {type:'hack'}, {type:'move',from:'x1',to:'e4'}, {type:'word',tiles:[{rack:0,cell:999}]}, {type:'word',tiles:[null]}]) assert.throws(() => rules.parseMatchAction(value));
});
test('reward costs increase then cap at 100 without exhausting small banks', () => {
  assert.equal(arcade.arcadeQuestionCount('line',0),2); assert.equal(arcade.arcadeQuestionCount('line',1),4); assert.equal(arcade.arcadeQuestionCount('line',2),8); assert.equal(arcade.arcadeQuestionCount('line',100),100);
});
test('offline scores coalesce, preserve permits and isolate student accounts', async () => {
  const values = new Map(), uploads = []; let online = false;
  const localStorage = { getItem:k=>values.get(k)??null, setItem:(k,v)=>values.set(k,v) };
  const navigator = { get onLine(){return online;} }, window = {dispatchEvent(){}};
  const offline = loader({'./api':{api:async (_path,opts)=>{uploads.push(opts.body);}}},{localStorage,navigator,window,fetch:async()=>({ok:true,json:async()=>({user:{studentId:'student-a'}})})})(path.join(root,'lib/client/arcade-offline.ts'));
  offline.queueGameScore('student-a','line',10,'permit-a',123); offline.queueGameScore('student-a','line',20,'permit-b',456); offline.queueGameScore('student-a','line',15,'permit-c',789); offline.queueGameScore('student-b','chess',100);
  await offline.syncGameScores(); assert.equal(uploads.length,0); assert.equal(offline.pendingGameScores().length,2);
  online=true; await Promise.all([offline.syncGameScores(),offline.syncGameScores()]); assert.equal(uploads.length,1); assert.equal(uploads[0].score,20); assert.equal(uploads[0].permit,'permit-b'); assert.equal(uploads[0].earnedAt,456); assert.equal(offline.pendingGameScores()[0].studentId,'student-b');
});
test('failed uploads retain offline scores for retry', async () => {
  let stored=null;
  const offline=loader({'./api':{api:async()=>{throw Error('network lost')}}},{localStorage:{getItem:()=>stored,setItem:(_k,v)=>{stored=v}},navigator:{onLine:true},window:{dispatchEvent(){}},fetch:async()=>({ok:true,json:async()=>({user:{studentId:'a'}})})})(path.join(root,'lib/client/arcade-offline.ts'));
  offline.queueGameScore('a','blocks',50); await assert.rejects(offline.syncGameScores(),/network lost/); assert.equal(offline.pendingGameScores()[0].score,50);
});

function roomFixture(kind = 'scrabble') {
 const bank = {id:'bank',schoolId:'school',kind,endsAt:new Date(Date.now()+3600000)};
 const room = {id:'room',schoolId:'school',bankId:'bank',kind,hostStudentId:'host',guestStudentId:'guest',guestIdentity:null,hostName:'Host H.',guestName:'Guest G.',status:'PLAYING',state:rules.initialMatch(kind),revision:0,turn:0,expiresAt:new Date(Date.now()+3600000)};
 const assigned=new Set(['host','guest']);
 const core={prisma:{arcadeRoom:{findFirst:async()=>room},arcadeChallenge:{count:async()=>0,findMany:async()=>[]}},checkRateLimit:()=>({allowed:true})};
 const access={studentAssignment:async(_school,student)=>{if(!assigned.has(student)) throw Object.assign(Error('Not assigned'),{status:403});return bank;},arcadeError:(message,status=400)=>{throw Object.assign(Error(message),{status});}};
 const rooms=loader({'@duga/core/server':core,'./arcade-access':access})(path.join(root,'lib/server/arcade-rooms.ts'));
 return {rooms,room,assigned,bank};
}
test('live Scrabble view never exposes the bag or opponent rack', async()=>{
 const {rooms,room}=roomFixture(); const view=await rooms.getRoom({id:'guest',studentId:'guest',schoolId:'school',name:'Guest'},'room');
 assert.equal(view.side,1);assert.equal(view.scrabble.rack.length,7);assert.equal(view.scrabble.opponentTiles,7);assert.equal(view.scrabble.bagCount,86);
 assert.equal('bag' in view.scrabble,false);assert.equal('racks' in view.scrabble,false);assert.equal('state' in view,false);assert.equal(view.scrabble.rack[0].letter,room.state.racks[1][0].letter);
});
test('school player without an active assignment cannot join or read a match', async()=>{
 const {rooms,assigned}=roomFixture('chess'); assigned.delete('guest');
 await assert.rejects(rooms.joinRoom({id:'guest',studentId:'guest',schoolId:'school',name:'Guest'},'room'),/Not assigned/);
 await assert.rejects(rooms.getRoom({id:'guest',studentId:'guest',schoolId:'school',name:'Guest'},'room'),/Not assigned/);
});
test('invitations expire and outsiders cannot read another match', async()=>{
 const {rooms,room}=roomFixture();
 await assert.rejects(rooms.getRoom({id:'other',schoolId:'school',name:'Guest'},'room','other-bank'),/not found/);
 await assert.rejects(rooms.getRoom({id:'other',schoolId:'school',name:'Guest'},'room','bank'),/other players/);
 room.expiresAt=new Date(Date.now()-1000);
 await assert.rejects(rooms.getRoom({id:'guest',studentId:'guest',schoolId:'school',name:'Guest'},'room'),/ended/);
});
test('a stale move cannot overwrite a newer live position', async()=>{
 const {rooms,room}=roomFixture('chess');room.revision=2;
 await assert.rejects(rooms.roomAction({id:'host',studentId:'host',schoolId:'school',name:'Host'},'room',1,{type:'move',from:'e2',to:'e4'}),/board changed/);
});

test('offline permits are signed, scoped to their purpose and outlive the play window for upload', async()=>{
 const end=new Date(Date.now()+60000);
 const access=loader({'@duga/core/server':{prisma:{}},'./features':{featureEnabled:async()=>true}},{process:{env:{JWT_SECRET:'test-only-key-'.repeat(4)}},TextEncoder})(path.join(root,'lib/server/arcade-access.ts'));
 const permit=await access.playPermit({id:'bank',kind:'line',schoolId:'school',endsAt:end},'student');
 const claims=await access.readArcadeToken(permit,'arcade-play');assert.equal(claims.studentId,'student');assert.equal(claims.bankId,'bank');assert.equal(claims.validUntil,end.getTime());assert.ok(claims.exp*1000>end.getTime());
 assert.equal(await access.readArcadeToken(permit,'arcade-visitor'),null);assert.equal(await access.readArcadeToken(permit.slice(0,-8)+'tampered','arcade-play'),null);
});
test('a valid offline score can upload after its assignment ends', async()=>{
 const earnedAt=Date.now()-120000,validUntil=Date.now()-60000;const saved=[];
 const core={prisma:{student:{findFirst:async()=>({currentClassGroupId:'class'})},arcadeBank:{findFirst:async()=>({id:'bank'})},arcadeScore:{createMany:async row=>{saved.push(row)},updateMany:async()=>({count:1})}},checkRateLimit:()=>({allowed:true})};
 let claims={schoolId:'school',studentId:'student',game:'line',bankId:'bank',iat:Math.floor((earnedAt-10000)/1000),validUntil};
 const access={readArcadeToken:async()=>claims,recipientAssignment:()=>({}),playPermit:async()=>''};
 const module=loader({'@duga/core/server':core,'../arcade-access':access,'../arcade-rooms':{},'../helpers':{can(){},str:value=>typeof value==='string'?value:undefined}})(path.join(root,'lib/server/modules/arcade.ts')).arcadeModule;
 const ctx={session:{user:{role:'STUDENT',schoolId:'school',student:{id:'student',currentClassGroupId:'class'}}},body:{kind:'line',studentId:'student',score:25,permit:'signed-permit',earnedAt}};
 await module.actions.saveScore(ctx);assert.equal(saved.length,1);
 ctx.body.earnedAt=validUntil+1000;await assert.rejects(module.actions.saveScore(ctx),/valid assignment permit/);
 ctx.body.earnedAt=earnedAt;claims={...claims,studentId:'different-student'};await assert.rejects(module.actions.saveScore(ctx),/valid assignment permit/);
});
