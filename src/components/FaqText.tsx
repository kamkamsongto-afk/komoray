import type { ReactNode } from "react";

// An FAQ answer (lib/faq.ts): a blank line starts a paragraph, lines starting "- " are bullets, **bold** marks a button name.
// Plain text in, React elements out: nothing the admin types can become markup.
const bold = (line: string): ReactNode[] => line.split("**").map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));

export function FaqText({ text }: { text: string }) {
	return (
		<>
			{text.split(/\n{2,}/).map((block, i) => {
				const lines = block.split("\n");
				return lines.every((l) => l.startsWith("- ")) ? (
					<ul key={i}>
						{lines.map((l, j) => (
							<li key={j}>{bold(l.slice(2))}</li>
						))}
					</ul>
				) : (
					<p key={i}>{lines.flatMap((l, j) => (j ? [<br key={`b${j}`} />, ...bold(l)] : bold(l)))}</p>
				);
			})}
		</>
	);
}
