/** Build a shared 3+2 puzzle with a chosen best available category, never a chosen winner. */
export function variedPokerDeal(deck, randomInt, weights, evaluate, memoryCards = 16) {
  const shuffled = values => {
    const copy = [...values];
    for (let i = copy.length - 1; i > 0; i--) { const j = randomInt(i + 1); [copy[i], copy[j]] = [copy[j], copy[i]]; }
    return copy;
  };
  let ticket = randomInt(weights.reduce((sum, weight) => sum + weight, 0));
  const target = weights.findIndex(weight => (ticket -= weight) < 0);
  const ranks = Array.from({ length: 13 }, (_, i) => i + 2);
  const suits = [...new Set(deck.map(card => card.suit))];
  const byRank = rank => shuffled(deck.filter(card => card.rank === rank));
  for (let attempt = 0; attempt < 100; attempt++) {
    const order = shuffled(ranks), suit = suits[randomInt(suits.length)];
    let hand;
    if (target === 4 || target === 8) {
      const high = 5 + randomInt(10);
      const sequence = high === 5 ? [14, 2, 3, 4, 5] : Array.from({ length: 5 }, (_, i) => high - 4 + i);
      hand = sequence.map(rank => target === 8 ? deck.find(c => c.rank === rank && c.suit === suit) : byRank(rank)[0]);
    } else if (target === 5) hand = order.slice(0, 5).map(rank => deck.find(c => c.rank === rank && c.suit === suit));
    else {
      const counts = { 2: [2, 2, 1], 3: [3, 1, 1], 6: [3, 2], 7: [4, 1] }[target];
      if (!counts) throw new Error('不支援的撲克牌型出題權重');
      hand = counts.flatMap((count, i) => byRank(order[i]).slice(0, count));
    }
    if (evaluate(hand).category !== target) continue;
    hand = shuffled(hand);
    const community = hand.slice(0, 3), cards = hand.slice(3);
    const used = new Set(hand.map(card => card.label));
    // Do not add a distractor that makes a stronger category than the sampled target.
    for (const card of shuffled(deck.filter(card => !used.has(card.label)))) {
      if (cards.some(other => evaluate([...community, other, card]).category > target)) continue;
      cards.push(card);
      if (cards.length === memoryCards) return { cards: shuffled(cards), community };
    }
  }
  throw new Error('無法產生符合牌型分布的記憶撲克題目');
}
