import { HomeLogo } from "@/components/HomeLogo";
import { FaqText } from "@/components/FaqText";
import { loadFaq } from "@/lib/faq";
import { publicPage } from "@/lib/page-meta";

export const metadata = publicPage("FAQ · Komoray", "Answers to the questions people ask about Komoray, the AI studio for talking-head videos.", "/faq");
// Read from R2 on every visit: the admin changes the questions on the site and the page follows at once.
export const dynamic = "force-dynamic";

export default async function FaqPage() {
	const items = (await loadFaq()).filter((i) => i.published);
	const groups = [...new Set(items.map((i) => i.group))];
	// Search engines and AI assistants read this to know each question and its answer.
	const data = {
		"@context": "https://schema.org",
		"@type": "FAQPage",
		mainEntity: items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a.replace(/\*\*/g, "") } })),
	};
	return (
		<main className="font-sans mx-auto flex max-w-2xl flex-col gap-4 px-4 py-12 leading-relaxed sm:px-8 [&_a]:underline [&_li]:ml-5 [&_li]:list-disc">
			<HomeLogo href="/" className="mb-4 self-start" />
			<h1 className="text-3xl font-bold tracking-tight">FAQ</h1>
			{items.length === 0 && <p className="text-foreground/70">Questions and answers are coming soon. Meanwhile, write to <a href="mailto:info@komoray.com">info@komoray.com</a>.</p>}
			{groups.map((group) => (
				<section key={group} className="flex flex-col gap-5">
					<h2 className="mt-6 text-xl font-semibold">{group}</h2>
					{items
						.filter((i) => i.group === group)
						.map((i) => (
							<div key={i.id} id={i.id} className="flex flex-col gap-1.5">
								<h3 className="font-semibold">{i.q}</h3>
								<div className="flex flex-col gap-2 text-foreground/85">
									<FaqText text={i.a} />
								</div>
							</div>
						))}
				</section>
			))}
			{items.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\u003c") }} />}
		</main>
	);
}
