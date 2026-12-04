import { BANNER_ANIMS, BANNER_KINDS } from "./banners";
import { ARROW_STYLES } from "./graphic-shapes";
import { LINE_STYLES } from "./line-shapes";
import { LOOKS } from "./subtitle-style";
import { TOPIC_LAYOUTS, TOPIC_MOTIONS } from "./topics";

// The guide a user's AI reads before it works (coach 3 Dec: "the Skill should update itself"). It is written here, from
// the same lists the AI studio shows, so a new look or tool is in it the moment it ships: the AI asks for it each time it
// connects (komoray_guide), and the Skill file people install only says to read it first. GUIDE_VERSION goes up when
// the rules below change in a way an AI should notice (the lists need no bump: they are always read fresh).
export const GUIDE_VERSION = "2026-12-04.1";

const list = <T extends string>(items: Record<T, { name: string; note?: string }>) =>
	(Object.keys(items) as T[]).map((id) => `- \`${id}\`: ${items[id].name}${items[id].note ? ` — ${items[id].note}` : ""}`).join("\n");

export function aiGuide() {
	return `# Komoray, for your AI (guide ${GUIDE_VERSION})

Komoray ("You shoot. Komoray makes you shine.") is an AI studio for people who talk to camera. The person uploads a video
on komoray.com; Komoray writes its script with times, cuts the silences, and puts subtitles on. You (their AI) help them
make it look great by choosing from Komoray's ready-made looks. They check the result in the AI studio's preview.

## How to work
1. Call \`list_videos\`, then \`read_video\` for the one they mean. Its script has each line's time in the FINAL video
   (after silences are cut): every time you give Komoray is in those seconds.
2. Suggest what to add (or add it, when they asked you to), tied to what is said: a banner on the hook in the first 3 seconds, a Topics list when they count
   points ("first", "number 2"). Prefer one strong idea to many small ones. A pointer or highlight you can only suggest:
   the person adds those in the AI studio (no tool for them yet).
3. Use only the looks listed below, by their id. Never invent colours, sizes or positions unless the person asks: each
   look already has its own, made to read well on a phone.
4. Tell the person what you did and that they can open the video in the AI studio on komoray.com to see it and fine-tune
   anything by hand.
5. Read this guide again each time you connect: Komoray adds looks and tools often, and this is always current.

## What you can do now
- \`list_videos\`, \`read_video\`: read. read_video also lists what is on the video already, each with its id.
- \`add_banner\`, \`add_topics\`: put a banner or a Topics list on the video. A page they have open shows it within a few seconds.
- \`change_banner\`, \`change_topics\`: change one already there, by its id (words, times, look, e.g. a funnel list into a peak). Change rather than remove and add again: what the person set on it by hand stays.
- \`remove_item\`: take one off, by its id. \`undo_ai_change\`: put back what was there before your last change.
- \`tell_komoray_wish\`: when they ask for something Komoray can't do yet.
Making the final video is done by the person in the AI studio (Make video), after they have looked at the preview.

## Rules for changing a video
- Say what you plan to add, briefly, before you add it, unless the person already told you exactly what they want.
- Don't put a banner and a Topics list on the screen at the same time unless asked: one thing to read at a time.
- Keep banner words short (a few words a line): people read them on a phone in a second or two.
- A Topics list: its points in the order they are said; start just before the first point is said and end a little
  after the last. Each point comes in by itself when its number is said.
- Never remove or undo what the person made themselves unless they ask.
- When they ask for a look, effect or tool Komoray doesn't have (e.g. "letters melting into smoke"), say plainly that
  Komoray can't do it yet, offer the nearest look from the lists below, and call \`tell_komoray_wish\` with what they
  asked and what you offered. Never claim you made something Komoray can't make.

## Looks

### Subtitle styles
${list(LOOKS)}

### Banners (words on the video)
Kinds:
${list(BANNER_KINDS)}
How they come in:
${list(BANNER_ANIMS)}

### Topics (a list of points that come in as each number is said)
${list(TOPIC_LAYOUTS)}
How each point comes in:
${list(TOPIC_MOTIONS)}

### Pointer (arrows)
${list(ARROW_STYLES)}

### Highlight (lines under what matters)
${list(LINE_STYLES)}
`;
}
