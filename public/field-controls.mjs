// Physical CAD pixels; displayed button and floor hit-test share this diameter.
export const FLOOR_CONFIRM_DIAMETER = 680;

export function displayHand(hand) {
  if (!hand?.labels?.length) return [];
  const rank=label=>{const face=label.replace(/[♠♥♦♣]/g,'');return ({A:14,K:13,Q:12,J:11,T:10})[face] ?? Number(face);};
  const cards=hand.labels.map(label=>({label,rank:rank(label)})).sort((a,b)=>a.rank-b.rank);
  const counts=new Map();for(const c of cards)counts.set(c.rank,(counts.get(c.rank)??0)+1);
  const group=({'一對':2,'三條':3,'鐵支':4,'四條':4})[hand.name];
  return cards.map(c=>({...c,highlight:hand.name==='高牌'?c.rank===cards.at(-1).rank:group?counts.get(c.rank)===group:true}));
}
