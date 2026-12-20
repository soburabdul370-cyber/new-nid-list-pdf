import { GoogleGenAI } from '@google/genai';
import type { SearchResultItem } from '../src/types.ts';

function getClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function isAiConfigured(): boolean {
  return Boolean((process.env.GEMINI_API_KEY || '').trim());
}

export async function analyzeSearchMatches(params: {
  query: string;
  results: SearchResultItem[];
  language?: 'bn' | 'en';
}): Promise<{
  summary: string;
  highlights: string[];
  disclaimer: string;
  modelUsed: string;
}> {
  const ai = getClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }

  const snippets = params.results.slice(0, 8).map((r, i) => {
    const loc = [r.district, r.upazila, r.union, r.village].filter(Boolean).join(', ');
    return `[#${i + 1}] File: ${r.pdfFileName} | Page: ${r.pageNumber} | Ref: ${r.refCode} | Name: ${r.primaryName} | Type: ${r.recordType} | Location: ${loc || 'Not specified'} | Status: ${r.verificationStatus} | Text: ${r.rawText}`;
  });

  if (snippets.length === 0) {
    return {
      summary:
        params.language === 'en'
          ? 'No indexed records matched this query in the available PDF files. I cannot infer or create information that is not inside the PDF.'
          : 'অনুমোদিত PDF ফাইলগুলোর সার্চ ইনডেক্সে এই অনুসন্ধানের কোনো তথ্য পাওয়া যায়নি। PDF-তে নেই এমন কোনো তথ্য অনুমান বা তৈরি করা হয়নি।',
      highlights: [],
      disclaimer:
        params.language === 'en'
          ? 'Strict grounding mode: only text extracted directly from uploaded PDF files is reported.'
          : 'যাচাইযোগ্য তথ্য নীতি: শুধুমাত্র আপলোডকৃত PDF ফাইল থেকে প্রাপ্ত তথ্যই দেখানো হচ্ছে।',
      modelUsed: 'gemini-helium',
    };
  }

  const systemInstruction = `You are the verification assistant for MOMIN PDF SEARCH, a database-free PDF archive search system.
STRICT RULES:
1. ONLY summarize facts explicitly present in the provided PDF search snippets below.
2. NEVER invent, guess, or fabricate any name, ID number, page number, district, upazila, union, village, or date.
3. NEVER claim 100% accuracy. Always remind users to verify against the original PDF page number.
4. Flag any record marked "needs_review" or "duplicate_flagged" so the user knows to double check.
5. Respond in ${params.language === 'en' ? 'clear concise English' : 'clear concise Bengali (বাংলা)'}.
Return valid JSON matching the requested schema.`;

  const prompt = `Search Query: "${params.query}"
Verified Indexed PDF Snippets:
${snippets.join('\n')}

Summarize what was found, list 2-4 factual highlights with exact page numbers, and give a short verification disclaimer.`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          highlights: {
            type: 'array',
            items: { type: 'string' },
          },
          disclaimer: { type: 'string' },
        },
        required: ['summary', 'highlights', 'disclaimer'],
      },
    },
  });

  const raw = (interaction.output_text || '').trim();
  const parsed = JSON.parse(raw) as {
    summary: string;
    highlights: string[];
    disclaimer: string;
  };

  return {
    summary: parsed.summary || '',
    highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
    disclaimer:
      parsed.disclaimer ||
      'এই সারাংশ শুধুমাত্র PDF ইনডেক্সের তথ্য থেকে তৈরি; মূল PDF পৃষ্ঠা দেখে চূড়ান্ত যাচাই করুন।',
    modelUsed: 'gemini-helium',
  };
}
