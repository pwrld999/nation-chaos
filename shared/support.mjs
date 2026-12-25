// Customer-support triage: classify a message and draft a reply for a human to approve. Rule-based, no external services.
const INTENTS = [
  { id: 'where_is_order', words: ['where is', 'not arrived', "hasn't arrived", 'hasnt arrived', 'tracking', 'track', 'when will', 'delivery', 'dispatch', 'dispatched', 'late', 'still waiting', 'not received'] },
  { id: 'damaged', words: ['damaged', 'creased', 'crease', 'torn', 'bent', 'crushed', 'wet', 'faulty', 'misprint', 'wrong print', 'smudge', 'scratched'] },
  { id: 'change_order', words: ['change', 'amend', 'typo', 'spelling', 'spelt', 'wrong date', 'wrong name', 'edit', 'update my order', 'mistake'] },
  { id: 'cancel_refund', words: ['cancel', 'refund', 'money back', 'return', 'send it back', 'changed my mind'] },
  { id: 'download_help', words: ['download', 'file', 'pdf', 'png', 'svg', 'link', "can't open", 'cant open', 'print it myself', 'resolution'] },
  { id: 'custom_hill', words: ['another hill', 'different hill', 'not listed', 'do you have', 'can you make', 'can you do', 'can you draw', 'could you draw', 'could you make', 'could you do', 'would you draw', 'custom', 'bespoke', 'request', 'add a hill', 'my local hill'] },
  { id: 'product_question', words: ['paper', 'size', 'frame', 'framed', 'colour', 'color', 'gsm', 'quality', 'dimensions', 'accurate', 'scale'] },
  { id: 'wholesale', words: ['wholesale', 'stockist', 'trade', 'bulk', 'shop owner', 'gift shop', 'collaborat'] },
];

export function classify(message) {
  const text = ` ${String(message).toLowerCase()} `;
  let best = { intent: 'other', hits: 0 };
  for (const i of INTENTS) {
    const hits = i.words.filter(w => text.includes(w)).length;
    if (hits > best.hits) best = { intent: i.id, hits };
  }
  return { intent: best.intent, confidence: best.hits === 0 ? 0.2 : Math.min(0.95, 0.45 + 0.2 * best.hits) };
}

const STATUS_TEXT = {
  pending_payment: 'is waiting for payment to complete',
  paid: 'has been paid for and is queued for printing',
  paid_test: 'is a test order (the store is in preview mode, so nothing will be printed or posted)',
  in_production: 'is being printed',
  dispatched: 'has been dispatched',
  delivered: 'is marked as delivered',
  fulfilled: 'is complete and the download is available on your order page',
  cancelled: 'has been cancelled',
  refunded: 'has been refunded',
};

export function draftReply({ name, message, order, cfg }) {
  const { intent, confidence } = classify(message);
  const hi = `Hi ${name ? String(name).split(' ')[0] : 'there'},`;
  const sign = `\n\nBest wishes,\n${cfg.brand.name}`;
  const o = order ? `Your order ${order.ref} ${STATUS_TEXT[order.status] || 'is in progress'}${order.tracking ? ` (tracking: ${order.tracking})` : ''}.` : null;
  const needRef = 'Could you send me your order reference (it starts with TT-) so I can look into it?';
  let body, flags = [];
  switch (intent) {
    case 'where_is_order':
      body = o ? `${o} ${cfg.shipping.leadTime.split('.')[0]}, so I'll keep an eye on it and write again if anything slips.` : `Thanks for getting in touch. ${needRef}`;
      break;
    case 'damaged':
      body = `I'm sorry it arrived in that state. That's on us to put right. Please reply with a photo of the print and the packaging, and I'll arrange a free reprint or a full refund, whichever you prefer.${o ? ` (${o})` : ''}`;
      flags.push('Consumer Rights Act: faulty goods. Offer reprint or refund; do not ask the customer to pay return postage.');
      break;
    case 'change_order':
      body = order && ['paid', 'paid_test', 'pending_payment'].includes(order.status)
        ? `No problem. Your order hasn't gone to print yet, so I can change it. Tell me exactly how the line should read and I'll update it and confirm.`
        : order ? `${o} Because each print is made to order, I can't change it once printing has started, but tell me what's wrong and I'll see what can be done.` : `Happy to help with a change. ${needRef}`;
      break;
    case 'cancel_refund':
      body = order && ['paid', 'paid_test', 'pending_payment'].includes(order.status)
        ? `I can cancel that for you, as it hasn't gone to print. Reply to confirm and I'll cancel and refund it in full.`
        : `Thanks for your message. Our prints are personalised and made to order, so they can't be returned for a change of mind once printing has started, but if anything is wrong with the print itself I'll replace or refund it. ${o || needRef} What's the reason for the return?`;
      flags.push('Check order status before promising anything. Personalised goods: no change-of-mind right once made; faulty goods always covered.');
      break;
    case 'download_help':
      body = `Your download lives on your order page, which you can reach from the link in your confirmation or by entering your order reference and email on the Help page. The vector file prints sharply at any size; the PNG option is sized for A3 at 300 dpi.${o ? ` ${o}` : ''} If the link doesn't work, tell me which device and browser you're using.`;
      break;
    case 'custom_hill':
      body = `Yes, we can usually draw a hill that isn't listed yet, as every print is plotted from elevation data. Which hill is it (a grid reference or a map link helps)? I'll check the data is good enough to do it justice and come back to you.`;
      flags.push('Log as a product request: it feeds the new-product ranking.');
      break;
    case 'product_question':
      body = `Thanks for asking. Sizes are A4 (210 × 297 mm), A3 (297 × 420 mm) and A2 (420 × 594 mm), all unframed, and they fit standard off-the-shelf frames. ${cfg.paperSpec} Heights on the ridgeline prints are exaggerated so the shape of the hill reads clearly; the contour prints are true plan views. Is there anything specific I can check for you?`;
      break;
    case 'wholesale':
      body = `Thanks for thinking of us. We're not set up for trade orders yet, but I'd like to hear what you have in mind: which hills, roughly how many, and where they'd be sold?`;
      flags.push('Commercial enquiry: owner decision required.');
      break;
    default:
      body = `Thanks for your message. I want to make sure I answer the right question: could you tell me a little more about what you need?${o ? ` ${o}` : ''}`;
      flags.push('Could not classify: write a personal reply.');
  }
  if (confidence < 0.6) flags.push('Low confidence in the classification: read the message carefully before sending.');
  return { intent, confidence, draft: `${hi}\n\n${body}${sign}`, flags };
}
