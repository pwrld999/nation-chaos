#!/usr/bin/env node
// Support digest: open messages with their drafted replies, oldest first, for the owner to review and send.
import { adminClient, today, writeReport } from './lib.mjs';
const api = await adminClient();
if (!api) { console.log('support-digest: no store database found.'); process.exit(0); }
const { tickets } = await api.get('tickets'), open = tickets.filter(t => t.status === 'open').reverse();
const age = t => Math.round((Date.now() - new Date(t.created_at)) / 36e5);
const md = `# Support digest — ${today()}\n\n${open.length} open message(s). Replies below are drafts: read, edit, then send from your own email.\n\n` + (open.map(t => `## ${t.ref} · ${t.name || 'No name'} <${t.email}> · ${age(t)} h old${age(t) > 48 ? ' · OVERDUE' : ''}\n\nClassified as **${(t.intent || 'other').replace(/_/g, ' ')}** (${Math.round((t.confidence || 0) * 100)}% confidence)${t.order_ref ? ` · order ${t.order_ref}` : ''}\n\n> ${t.message.replace(/\n/g, '\n> ')}\n\n${(t.draft?.flags || []).map(f => `- Check: ${f}`).join('\n')}\n\n\`\`\`\n${t.draft?.text || ''}\n\`\`\`\n`).join('\n') || 'Nothing waiting.\n');
const by = {}; for (const t of tickets) by[t.intent || 'other'] = (by[t.intent || 'other'] || 0) + 1;
console.log(`support-digest: ${open.length} open, ${open.filter(t => age(t) > 48).length} overdue; by type ${JSON.stringify(by)}; report ${writeReport(`support-${today()}.md`, md)}`);
