// Detached ZekNova adapter for the same bounded vote used by ASCII v8.
// No imports from the evaluation harness or from the live campaign.
export const plannerId='zeknova-utilities-v8';
const value=x=>x.now+x.future-x.risk;

// Immediate return comes from Prime's sampled public proxy. Subtract it from
// the joint nine-expert score before blending so it isn't counted twice.
export function arbitrate(options,nine,budget){
  const scores=new Map(nine.scores.map(s=>[s.id,s.score-s.immediate]));
  const merit=x=>{
    const learned=scores.get(x.action.id);
    if(!Number.isFinite(learned)) throw Error('Incomplete expert evidence');
    const prior=Math.tanh(learned/50000);
    const support=Number(x.action.id===nine.proposedActionId);
    return value(x)+budget*(.5*support+.25*prior);
  };
  return options.reduce((best,x)=>merit(x)>merit(best)?x:best);
}

// There are only three services. Enumerate the remaining legal continuations
// on private snapshots. Among equal terminal returns, restore service sooner.
export function planUtility(state,adapter,nine,observerId){
  function branches(s){
    return adapter.legalActions(s,observerId).map(action=>{
      const {state:next,terminal}=adapter.step(s,action,{observerId});
      if(terminal) return {id:action.actionId,net:next.total,coverage:next.value};
      const best=branches(next).sort(compare)[0];
      return {id:action.actionId,net:best.net,coverage:next.value+best.coverage};
    });
  }
  const compare=(a,b)=>b.net-a.net || b.coverage-a.coverage;
  const choices=branches(state).sort(compare);
  const leaders=choices.filter(x=>compare(x,choices[0])===0);
  const proposed=choices.find(x=>x.id===nine.proposedActionId);
  if(!proposed) throw Error('Unrecognized expert proposal');
  const incomplete=['REVIEW_FAILED','INCOMPLETE_SEARCH'].includes(nine.status);
  // Only compare tied continuations. A vote cannot sacrifice terminal value.
  const menu=leaders.map(action=>({action,now:0,future:0,risk:0}));
  const chosen=incomplete ? proposed : menu.length===1 ? leaders[0] : arbitrate(menu,nine,.18).action;
  return {advice:chosen.id,proposal:proposed.id,choices,
    basis:incomplete?'fallback':menu.length>1?'expert-tiebreak':'lookahead'};
}
