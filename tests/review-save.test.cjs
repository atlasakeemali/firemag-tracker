// Offline regression tests: no tokens, live submissions, or network requests.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const source=html.match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(/\nbuildStatusChips\(\);\nload\(\);\s*$/,'');

function harness(overrides={}){
  const elements=new Map(),requests=[],timers=[],windowEvents={};
  function element(id){
    if(!elements.has(id)) elements.set(id,{
      value:'',textContent:'',innerHTML:'',hidden:true,disabled:false,attributes:{},events:{},
      setAttribute(k,v){this.attributes[k]=v;},
      getAttribute(k){return this.attributes[k];},
      addEventListener(k,fn){this.events[k]=fn;},
      reportValidity(){return true;},
      querySelectorAll(){return [];},
    });
    return elements.get(id);
  }
  const context={
    console,Math,Error,Date,JSON,Array,Number,String,Object,isFinite,encodeURIComponent,
    document:{getElementById:element},
    window:{confirm:()=>false,addEventListener:(name,fn)=>{windowEvents[name]=fn;}},
    localStorage:{getItem:()=>null},
    setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length;},
    clearTimeout:()=>{},
  };
  vm.createContext(context);
  vm.runInContext(source,context);
  context.cfg=()=>({url:'https://example.invalid/exec',token:'test-only'});
  context.render=()=>{};
  context.populateFilterOptions=()=>{};
  context.jsonp=(url,params,cb,timeout)=>requests.push({url,params,cb,timeout});
  const row={
    id:'message-id-123',name:'Synthetic test submission',status:'New',reviewer:'',
    have_piece:'',notes:'Original notes',decision_date:'',rate:'',contract:'',payment_status:'',
    word_count:'',deadline:'',...overrides,
  };
  context.state.data=[row];
  context.openDrawer(row.id);
  return {
    context,element,requests,timers,row,windowEvents,
    respond(index,err,data){requests[index].cb(err,data);},
    nextTimer(){const timer=timers.shift();assert.ok(timer,'expected a retry timer');timer.fn();return timer.ms;},
    patch(index=0){return JSON.parse(requests[index].params.patch);},
  };
}

test('captured ID is non-null; saving never optimistically mutates or closes the profile',()=>{
  const h=harness();
  h.element('eNotes').value='Reviewed text';
  h.context.saveDrawer();
  assert.equal(h.requests.length,1);
  assert.equal(h.requests[0].params.id,'message-id-123');
  assert.equal(h.requests[0].params.action,'update');
  assert.equal(h.requests[0].timeout,30000);
  assert.equal(h.row.notes,'Original notes');
  assert.equal(h.element('drawer').hidden,false);
  assert.equal(h.element('btnSave').disabled,true);
  h.context.closeDrawer();
  h.context.openDrawer('other-id');
  h.context.saveDrawer();
  h.context.load();
  assert.equal(h.context.state.activeId,'message-id-123');
  assert.equal(h.requests.length,1,'double clicks and refresh cannot repeat a pending write');
});

test('acknowledgement alone is not success; saved values must be read back',()=>{
  const h=harness();
  h.element('eNotes').value='Reviewed text';
  h.context.saveDrawer();
  h.respond(0,null,{ok:true});
  assert.equal(h.requests.length,2);
  assert.equal(h.requests[1].params.action,undefined,'verification must be read-only');
  assert.equal(h.context.review.saving,true);
  assert.equal(h.row.notes,'Original notes');
  h.respond(1,null,[{...h.row,notes:'Reviewed text'}]);
  assert.equal(h.context.state.data[0].notes,'Reviewed text');
  assert.equal(h.context.review.saving,false);
  assert.equal(h.context.reviewHasChanges(),false);
  assert.equal(h.element('saveStatus').getAttribute('data-kind'),'saved');
  assert.match(h.element('saveStatus').textContent,/Saved and verified/);
  assert.equal(h.element('drawer').hidden,false);
});

test('lost write response is reconciled by a read without a duplicate write',()=>{
  const h=harness();
  h.element('eNotes').value='Server received this';
  h.context.saveDrawer();
  h.respond(0,new Error('Request timed out'));
  h.respond(1,null,[{...h.row,notes:'Server received this'}]);
  assert.equal(h.requests.filter(r=>r.params.action==='update').length,1);
  assert.equal(h.element('saveStatus').getAttribute('data-kind'),'saved');
});

test('explicit rejection preserves all draft fields and shows an error',()=>{
  const h=harness();
  h.element('eNotes').value='Keep this draft';
  h.element('eReviewer').value='Atlas';
  h.context.saveDrawer();
  h.respond(0,null,{ok:false,error:'ID not found'});
  assert.equal(h.requests.length,1);
  assert.equal(h.element('eNotes').value,'Keep this draft');
  assert.equal(h.element('eReviewer').value,'Atlas');
  assert.equal(h.context.reviewHasChanges(),true);
  assert.equal(h.element('drawer').hidden,false);
  assert.equal(h.element('btnSave').disabled,false);
  assert.match(h.element('saveStatus').textContent,/Save rejected: ID not found/);
});

test('a success reply with unchanged server data cannot claim persistence',()=>{
  const h=harness();
  h.element('eNotes').value='Not actually stored';
  h.context.saveDrawer();
  h.respond(0,null,{ok:true});
  h.respond(1,null,[h.row]);
  assert.equal(h.nextTimer(),1000);
  h.respond(2,null,[h.row]);
  assert.equal(h.nextTimer(),2500);
  h.respond(3,null,[h.row]);
  assert.equal(h.requests.filter(r=>r.params.action==='update').length,1);
  assert.equal(h.element('saveStatus').getAttribute('data-kind'),'error');
  assert.match(h.element('saveStatus').textContent,/Save not confirmed/);
  assert.equal(h.element('eNotes').value,'Not actually stored');
  assert.equal(h.context.reviewHasChanges(),true);
});

test('three failed verification reads preserve the draft with an unknown-status warning',()=>{
  const h=harness();
  h.element('eNotes').value='Retain me';
  h.context.saveDrawer();
  h.respond(0,new Error('network'));
  for(let index=1;index<=3;index++){
    h.respond(index,new Error('network'));
    if(index<3) h.nextTimer();
  }
  assert.match(h.element('saveStatus').textContent,/Save status unknown/);
  assert.equal(h.element('eNotes').value,'Retain me');
  assert.equal(h.context.review.saving,false);
  assert.equal(h.requests.filter(r=>r.params.action==='update').length,1);
});

test('only changed fields are sent; zero values, dates, and legacy statuses are preserved',()=>{
  const h=harness({status:'YES',rate:0,word_count:0,deadline:'2026-10-01T07:00:00.000Z'});
  assert.equal(h.element('eStatus').value,'YES');
  assert.equal(h.element('eRate').value,'0');
  assert.equal(h.element('eWordCount').value,'0');
  assert.equal(h.element('eDeadline').value,'2026-10-01');
  h.element('eNotes').value='Only notes changed';
  h.context.saveDrawer();
  assert.deepEqual(h.patch(),{notes:'Only notes changed'});
});

test('all ten review fields round-trip with date and numeric normalization',()=>{
  const h=harness();
  const changes={
    status:'In review',reviewer:'Atlas',have_piece:'REQUESTED',notes:'Line one\n\nUnicode: café 火',
    decision_date:'2026-09-05',rate:'250',contract:'Sent',payment_status:'Unpaid',
    word_count:'1200',deadline:'2026-10-01',
  };
  for(const [key,value] of Object.entries(changes))h.element(h.context.REVIEW_INPUTS[key]).value=value;
  h.context.saveDrawer();
  assert.deepEqual(h.patch(),changes);
  h.respond(0,null,{ok:true});
  h.respond(1,null,[{...h.row,...changes,rate:250,word_count:1200,decision_date:'2026-09-05T07:00:00.000Z',deadline:'2026-10-01T07:00:00.000Z'}]);
  assert.equal(h.element('saveStatus').getAttribute('data-kind'),'saved');
  assert.equal(h.element('eDecisionDate').value,'2026-09-05');
  assert.equal(h.element('eDeadline').value,'2026-10-01');
  assert.equal(h.context.reviewHasChanges(),false);
});

test('a concurrent change in an untouched field is not overwritten and is shown after verification',()=>{
  const h=harness();
  h.element('eNotes').value='My notes';
  h.context.saveDrawer();
  assert.deepEqual(h.patch(),{notes:'My notes'});
  h.respond(0,null,{ok:true});
  h.respond(1,null,[{...h.row,notes:'My notes',reviewer:'Blair'}]);
  assert.equal(h.element('eReviewer').value,'Blair');
  assert.equal(h.context.reviewHasChanges(),false);
});

test('no-change saves do not write; empty ID is never synthesized',()=>{
  const h=harness();
  h.context.saveDrawer();
  assert.equal(h.requests.length,0);
  h.context.closeDrawer();
  h.context.saveDrawer();
  assert.equal(h.requests.length,0);
});

test('dirty close and browser reload warn rather than silently losing drafts',()=>{
  const h=harness();
  h.element('eNotes').value='Unsaved work';
  h.context.closeDrawer();
  assert.equal(h.element('drawer').hidden,false);
  let warned=false;
  h.windowEvents.beforeunload({preventDefault(){warned=true;}});
  assert.equal(warned,true);
  h.context.window.confirm=()=>true;
  h.context.closeDrawer();
  assert.equal(h.element('drawer').hidden,true);
});

test('a read started before saving cannot overwrite verified saved data',()=>{
  const h=harness();
  h.context.load();
  h.element('eNotes').value='New authoritative notes';
  h.context.saveDrawer();
  h.respond(1,null,{ok:true});
  h.respond(2,null,[{...h.row,notes:'New authoritative notes'}]);
  h.respond(0,null,[h.row]);
  assert.equal(h.context.state.data[0].notes,'New authoritative notes');
});

test('invalid input stops before sending an update',()=>{
  const h=harness();
  h.element('eRate').value='-1';
  h.element('eRate').reportValidity=()=>false;
  h.context.saveDrawer();
  assert.equal(h.requests.length,0);
  assert.equal(h.context.review.saving,false);
});

test('a legacy invalid unchanged field does not prevent saving a different field',()=>{
  const h=harness({rate:30});
  h.element('eRate').reportValidity=()=>false;
  h.element('eNotes').value='New review only';
  h.context.saveDrawer();
  assert.equal(h.requests.length,1);
  assert.deepEqual(h.patch(),{notes:'New review only'});
});

test('retry after an uncertain write includes an intentional revert to the old baseline',()=>{
  const h=harness();
  h.element('eNotes').value='First write may have committed';
  h.element('eReviewer').value='Atlas';
  h.context.saveDrawer();
  h.respond(0,new Error('lost response'));
  for(let index=1;index<=3;index++){
    h.respond(index,new Error('verification offline'));
    if(index<3) h.nextTimer();
  }
  h.element('eNotes').value='Original notes';
  h.element('eReviewer').value='Blair';
  h.context.saveDrawer();
  assert.deepEqual(h.patch(4),{notes:'Original notes',reviewer:'Blair'});
  h.respond(4,null,{ok:true});
  h.respond(5,null,[{...h.row,notes:'Original notes',reviewer:'Blair'}]);
  assert.equal(h.element('eNotes').value,'Original notes');
  assert.equal(h.element('saveStatus').getAttribute('data-kind'),'saved');
  assert.equal(h.context.reviewHasChanges(),false);
});

test('reverting an uncertain draft to the old baseline still warns and permits an explicit correcting save',()=>{
  const h=harness();
  h.element('eNotes').value='Possibly stored';
  h.context.saveDrawer();
  h.respond(0,new Error('lost response'));
  for(let index=1;index<=3;index++){
    h.respond(index,new Error('offline'));
    if(index<3) h.nextTimer();
  }
  h.element('eNotes').value='Original notes';
  assert.equal(h.context.reviewHasChanges(),true);
  h.context.closeDrawer();
  assert.equal(h.element('drawer').hidden,false);
  h.context.saveDrawer();
  assert.deepEqual(h.patch(4),{notes:'Original notes'});
});

test('a definite initial rejection does not mark baseline values as potentially stored',()=>{
  const h=harness();
  h.element('eNotes').value='Rejected';
  h.context.saveDrawer();
  h.respond(0,null,{ok:false});
  h.element('eNotes').value='Original notes';
  assert.equal(h.context.reviewHasChanges(),false);
  h.context.saveDrawer();
  assert.equal(h.requests.length,1);
});

test('piece-received status saves alone and is verified on readback',()=>{
  const h=harness();
  h.element('eHavePiece').value='YES';
  h.context.saveDrawer();
  assert.deepEqual(h.patch(),{have_piece:'YES'});
  h.respond(0,null,{ok:true});
  h.respond(1,null,[{...h.row,have_piece:'YES'}]);
  assert.equal(h.element('saveStatus').getAttribute('data-kind'),'saved');
  assert.equal(h.element('eHavePiece').value,'YES');
});

test('a backend that ignores the piece field cannot claim a verified save',()=>{
  const h=harness();
  h.element('eHavePiece').value='REQUESTED';
  h.context.saveDrawer();
  h.respond(0,null,{ok:true});
  for(let index=1;index<=3;index++){
    h.respond(index,null,[h.row]);
    if(index<3) h.nextTimer();
  }
  assert.match(h.element('saveStatus').textContent,/Save not confirmed/);
  assert.equal(h.element('eHavePiece').value,'REQUESTED');
});

test('legacy piece values are preserved and the filter matches case-insensitively',()=>{
  const h=harness({have_piece:'Yes'});
  assert.equal(h.element('eHavePiece').value,'Yes');
  h.context.state.data=[
    {id:'a',have_piece:'Yes'},{id:'b',have_piece:'REQUESTED'},{id:'c',have_piece:'N/A'},{id:'d'},
  ];
  const ids=f=>{h.context.state.filters.piece=f;return h.context.filtered().map(r=>r.id);};
  assert.deepEqual(ids('YES'),['a']);
  assert.deepEqual(ids('REQUESTED'),['b']);
  assert.deepEqual(ids('N/A'),['c']);
  assert.deepEqual(ids('__none'),['d']);
  assert.deepEqual(ids(''),['a','b','c','d']);
});
