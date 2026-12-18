const fs = require('fs');
const { z } = require('zod');
const config = require('../config');
const { HttpError } = require('../middleware/errors');

let anthropic;
function claude() {
  if (!process.env.ANTHROPIC_API_KEY) throw new HttpError(503, 'الذكاء الاصطناعي غير مُعدّ (ANTHROPIC_API_KEY)');
  if (!anthropic) {
    const Anthropic = require('@anthropic-ai/sdk');
    anthropic = new Anthropic();
  }
  return anthropic;
}

// ---------------- Speech to text ----------------
async function transcribe(filePath, mimeType) {
  if (config.transcribeUrl) {
    // Self-hosted Whisper fine-tuned on Hassaniya: POST the audio, expect { text }.
    const form = new FormData();
    form.append('file', new Blob([fs.readFileSync(filePath)], { type: mimeType || 'audio/m4a' }), 'audio.m4a');
    const res = await fetch(config.transcribeUrl, { method: 'POST', body: form });
    if (!res.ok) throw new HttpError(502, 'فشل تحويل الصوت إلى نص');
    return (await res.json()).text || '';
  }
  if (!process.env.OPENAI_API_KEY) throw new HttpError(503, 'تحويل الصوت غير مُعدّ (OPENAI_API_KEY أو TRANSCRIBE_URL)');
  const { default: OpenAI } = require('openai');
  const openai = new OpenAI();
  const result = await openai.audio.transcriptions.create({
    file: fs.createReadStream(filePath),
    model: config.transcribeModel,
    language: 'ar',
    prompt: 'دكان موريتاني، كلام بالحسانية عن ديون الزبائن: خذا، خذات، خلّص، زيد، نقّص، أوقية، خبزة، أتاي، بن.',
  });
  return result.text || '';
}

// ---------------- Understanding what the merchant said ----------------
const ParsedSchema = z.object({
  entries: z.array(
    z.object({
      customer_said: z.string().describe('The name or nickname exactly as the merchant said it'),
      customer_id: z.string().nullable().describe('ID from the customer list, or null if not sure'),
      type: z.enum(['debt', 'payment']),
      items: z.array(
        z.object({
          text: z.string().describe('What was taken, in the merchant\'s own words'),
          amount: z.number().int().nullable().describe('Amount in old ouguiya ONLY if the merchant said it for this item, else null'),
          amount_words: z.string().nullable().describe('The exact words of the transcript that state this amount, or null'),
        })
      ),
      total_stated: z.number().int().nullable().describe('A total the merchant said explicitly, else null'),
      total_words: z.string().nullable().describe('The exact words that state that total, or null'),
    })
  ),
  unknown_names: z.array(z.string()).describe('Names or nicknames that match no customer'),
});

const SYSTEM_PROMPT = `You turn what a Mauritanian shopkeeper says (Hassaniya Arabic, sometimes French words) into ledger entries for his credit notebook.

Absolute rule about money: an amount exists ONLY if the shopkeeper said it. Never guess a price, never use a "usual" price, never infer a price from another item. If an item has no amount that he said, its amount is null. Copy into amount_words the exact words from the transcript that state each amount.
You may add up amounts he said (e.g. "نص خبزة بـ50 وجبن بـ75" gives two items, 50 and 75). For "خبزة ونص، الخبزة بـ100" the item amount is 150 because he gave the unit price and the quantity.
All amounts are in OLD ouguiya. If the merchant's currency setting is MRU (new ouguiya) and he says a number, multiply it by 10.
Words: "خذا/خذات/زيد" = debt. "خلّص/دفع/عطا" = payment. Use the merchant dictionary for nicknames and his own words.
Match each person to the customer list by name or nickname. If two customers could match, or none does, set customer_id to null and put the name in unknown_names. Never pick at random.`;

async function parseUtterance({ transcript, customers, dictionary, currencyDisplay }) {
  const customerList = customers.map((c) => ({ id: String(c._id), name: c.name, nicknames: c.nicknames }));
  const response = await claude().messages.parse({
    model: config.anthropicModel,
    max_tokens: 4000,
    output_config: { effort: 'low', format: zodOutputFormatLazy(ParsedSchema) },
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: 'user',
        content: JSON.stringify({ currency_setting: currencyDisplay, customers: customerList, dictionary, transcript }),
      },
    ],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) throw new HttpError(502, 'لم أفهم، أعد من فضلك');
  return enforceNoInventedAmounts(response.parsed_output, transcript, customerList);
}

/**
 * Server-side safety net for the rule "no amount from the merchant = no amount".
 * An amount is kept only if the words quoted for it really appear in the transcript.
 */
function enforceNoInventedAmounts(parsed, transcript, customerList) {
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const t = norm(transcript);
  const ids = new Set(customerList.map((c) => c.id));
  const entries = parsed.entries.map((e) => {
    const items = e.items.map((i) => {
      const quoted = norm(i.amount_words);
      const ok = i.amount !== null && Number.isInteger(i.amount) && i.amount > 0 && quoted && t.includes(quoted);
      return { text: i.text, amount: ok ? i.amount : null };
    });
    const totalOk = e.total_stated !== null && norm(e.total_words) && t.includes(norm(e.total_words));
    const itemsSum = items.every((i) => i.amount !== null) && items.length ? items.reduce((s, i) => s + i.amount, 0) : null;
    const amount = totalOk ? e.total_stated : itemsSum;
    return {
      customerSaid: e.customer_said,
      customerId: e.customer_id && ids.has(e.customer_id) ? e.customer_id : null,
      type: e.type,
      items,
      amount,
      needsPrice: amount === null,
      // Shown on the confirmation screen when the stated total and the parts disagree.
      totalMismatch: totalOk && itemsSum !== null && itemsSum !== e.total_stated,
    };
  });
  return { entries, unknownNames: parsed.unknown_names };
}

// ---------------- Reading a photo of the old paper notebook ----------------
const NotebookSchema = z.object({
  lines: z.array(
    z.object({
      name: z.string(),
      text: z.string().describe('What is written on the line'),
      amount: z.number().int().nullable().describe('The amount written, or null if it cannot be read with certainty'),
      readable: z.boolean().describe('false if any part of the amount is unclear'),
    })
  ),
});

async function readNotebookPage(imageBase64, mediaType) {
  const response = await claude().messages.parse({
    model: config.anthropicModel,
    max_tokens: 8000,
    output_config: { effort: 'medium', format: zodOutputFormatLazy(NotebookSchema) },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: imageBase64 } },
          {
            type: 'text',
            text: 'This is a page of a Mauritanian shop credit notebook. List each line: customer name, what is written, and the amount. If a digit is unclear, set amount to null and readable to false. Never guess a digit.',
          },
        ],
      },
    ],
  });
  if (!response.parsed_output) throw new HttpError(502, 'لم أستطع قراءة الصفحة');
  // Nothing from this goes into the books here: the merchant confirms each line in the app.
  return response.parsed_output.lines.map((l) => ({ ...l, amount: l.readable ? l.amount : null }));
}

function zodOutputFormatLazy(schema) {
  const { zodOutputFormat } = require('@anthropic-ai/sdk/helpers/zod');
  return zodOutputFormat(schema);
}

module.exports = { transcribe, parseUtterance, enforceNoInventedAmounts, readNotebookPage, ParsedSchema };
