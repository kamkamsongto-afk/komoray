import type { FaqItem } from "./faq";

// A first set for the admin to start from (coach 4 Dec), from docs/faq-draft.md of 2 Dec; the plan numbers were checked
// against lib/billing.ts on 4 Dec. All start as drafts: nothing shows on /faq until the admin has read it and published it.
const draft = (group: string, q: string, a: string): Omit<FaqItem, "id"> => ({ group, q, a, published: false });
export const FAQ_SEED = [
	draft("Getting started", "How do I start?", "Press **Start free** (or **New video**), sign in with Google and drop your MP4 or MOV on the page. Pick the language spoken in the video and press **Find silences**. Komoray listens, cuts the silences, writes your script, and opens the AI studio."),
	draft("Getting started", "Which languages work?", "Pick the language you speak when you upload. Komoray turns your speech into subtitles in that language; it does not translate."),
	draft("Getting started", "How are my minutes counted?", "By the length of the video you upload, once, when Komoray listens to it. Free gives 35 minutes in your first month, then 10 a month. Starter gives 10 hours a month, Pro 20 hours. See what is left by clicking your email at the top of any page (**Usage**)."),
	draft("Editing", "How do I cut a word or a sentence?", "Drag across the words in the script and press **Delete** (or Backspace). Cut words show crossed out; **Restore** brings them back. The video follows at once."),
	draft("Editing", "How do I undo?", "**Ctrl+Z** (⌘Z on a Mac). Redo with **Ctrl+Shift+Z** or **Ctrl+Y**."),
	draft("Plans, billing and files", "What does Free include?", "Every editing feature except Cutout, 5 GB of storage, and the Komoray watermark. 35 minutes your first month, then 10 a month."),
	draft("Plans, billing and files", "Why is there a watermark?", "The Free plan puts a small Komoray watermark on your video. Starter and Pro have none."),
	draft("Plans, billing and files", "How do I upgrade, cancel or get a receipt?", "Open **Pricing**, then **Manage billing**: you can change your card, see your invoices and cancel there. Your plan keeps working until the end of the period you paid for."),
	draft("Plans, billing and files", "Can I get a refund?", "Email info@komoray.com within 14 days of a payment for a full refund. No reason needed."),
	draft("Connect your AI", "Can I use my own Claude or ChatGPT with Komoray?", "Yes, on Starter and Pro. Open **Connect your AI**, make a key and follow the steps for your AI app.\n\nYour AI can read your video's script and add or change banners and Topics lists. You check and finish them in the AI studio. It works inside your plan."),
] as const;
