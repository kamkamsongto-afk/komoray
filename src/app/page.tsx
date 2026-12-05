import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { AfterVideo, HeroDrop, LoopVideo } from "@/components/HomeMedia";
import { CutoutCard, FrameCard, HelloWord, LayoutCard, LooksCard, PaceCard, ScriptDemo, ShapeCard, WordsDemo } from "@/components/LandingDemos";
import { Doodle, HomeMotion } from "@/components/HomeMotion";
import { AiRelay } from "@/components/AiRelay";
import { RayGlide } from "@/components/RayGlide";
import { StudioPanel3D } from "@/components/StudioPanel3D";
import type { CSSProperties, ReactNode } from "react";
import { SITE_DESCRIPTION, SITE_TITLE, shareCard } from "@/lib/page-meta";
import "./landing.css";
import "./landing-frame.css";

const STEPS: [string, string, string][] = [
	["01", "Shoot", "Upload from your computer, or send it from your phone with a QR code."],
	["02", "Review", "Silences and repeated takes are marked. Your script and subtitles are ready. Undo anything."],
	["03", "Make video", "Preview it, press Make video, and download the file. You make the final call."],
];

// What the studio does, one line each (4 Dec redesign). Only what it really does today.
const MANIFESTO: [string, string][] = [
	["Your take is good.", "take"],
	["Cutting it is the slow part.", "slow"],
	["So the studio makes the first cut.", "first cut"],
	["You make the final call.", "final call"],
];

const BAND = "Silences cut · Repeats marked · Script · Subtitles · Zoom · Banners · Frame Me · Cutout · Layout · ";
// The Focus tools as cards in The studio, each with the coach's own clip (5 Dec).
const FOCUS: ["ftopics" | "fpointer" | "fhighlight", string, string][] = [
	["ftopics", "Topics", "Your points as a list, a pyramid or a funnel. Each one lights up as you say it."],
	["fpointer", "Pointer", "Hand-drawn arrows that point at what you hold up."],
	["fhighlight", "Highlight line", "Mark the line that matters, as if you drew it yourself."],
];

// Big words split into letters, so each letter can move on its own (the cursor near them, or the scroll).
// The letters are hidden from screen readers; the real words sit next to them.
const SCATTER = [[-60, -14], [40, 10], [-90, 8], [70, -12], [-40, 16], [90, -8], [-70, 12]];
function Letters({ text, className, scatter = false }: { text: string; className: string; scatter?: boolean }) {
	return (
		<span className={className} aria-hidden>
			{[...text].map((c, i) => (
				<span
					key={i}
					className="f-ch"
					style={scatter ? ({ "--dy": `${SCATTER[i % SCATTER.length][0]}%`, "--rot": `${SCATTER[i % SCATTER.length][1]}deg` } as CSSProperties) : undefined}
				>
					{c === " " ? "\u00a0" : c}
				</span>
			))}
		</span>
	);
}

// A section's head: its number, its name and the big headline, each in its own cell of the grid.
function Pillar({ n, name, children, light = false }: { n: string; name: string; children: ReactNode; light?: boolean }) {
	return (
		<div className={`f-pillar ${light ? "f-pillar-light" : ""}`} data-scroll="pillar">
			<div className="f-cell f-num">
				<span className="k-mono" data-scramble="">{`${n} / 04`}</span>
				<b>{n}</b>
			</div>
			<div className="f-cell f-name k-mono" data-scramble="">
				{name}
			</div>
			<div className="f-cell f-head f-reveal">{children}</div>
		</div>
	);
}

// The home page's own address, so its copies (www, the workers.dev one) count as one page.
export const metadata: Metadata = { alternates: { canonical: "/" }, ...shareCard(SITE_TITLE, SITE_DESCRIPTION, "/") };

// Only what the product really does today: no numbers until they are measured with real creators.
// Every picture and clip here was filmed by the coach (20 Nov, for Paddle's review: no AI-made pictures).
// Look (coach 4 Dec): a page drawn on a visible grid, big type in cells, brand colours black 50%, white 35%, teal 15%.
export default function Home() {
	return (
		<main className="k-root">
			<HomeMotion />
			<div className="k-top" id="top">
				<nav className="k-nav f-bar" aria-label="Main">
					<a className="k-logo f-cell" href="#top">
						<Image src="/logo-white.svg" alt="Komoray" width={322} height={70} unoptimized priority />
					</a>
					<div className="k-navlinks">
						<a className="f-cell" href="#script">Script</a>
						<a className="f-cell" href="#words">My words</a>
						<a className="f-cell" href="#effects">Effects</a>
						<a className="f-cell" href="#studio">Studio</a>
						<Link className="f-cell" href="/pricing">Pricing</Link>
						<Link className="k-pill" href="/upload">
							Start free
						</Link>
					</div>
				</nav>
				{/* Left: drop a video to try it. Right: the coach's raw take, and the same take cut with Komoray (20 Nov). */}
				<section className="k-hero f-hero" data-scroll="hero">
					<div className="f-spot" aria-hidden />
					<div className="f-side" aria-hidden>
						<span className="k-mono">AI studio · for people who talk to camera</span>
					</div>
					<div className="f-cell f-herohead">
						<p className="k-mono f-ticker" data-ticker aria-hidden>
							[----------------] Finding silences
						</p>
						<h1 className="k-herohead">
							<span className="f-sr">You shoot.</span>
							<Letters text="You shoot." className="f-big" />
							<span className="f-mid">
								Komoray makes you <span className="f-mark">shine.<Doodle kind="underline" /></span>
							</span>
						</h1>
						<Doodle kind="spark" className="f-spark" />
					</div>
					<div className="f-cell k-herotext">
						<p className="k-herolead">The AI studio for people who talk to camera. Your raw take goes in. A clean first cut, script and subtitles come out, ready for your final call.</p>
						<HeroDrop />
						<Link className="k-herolink" href="/pricing">
							See pricing
						</Link>
					</div>
					<div className="f-cell k-heroclips" data-par="1">
						<figure className="k-clip k-clip-before">
							<div className="k-clipbox">
								<LoopVideo name="before" />
							</div>
							<figcaption className="k-mono">Before · raw take</figcaption>
						</figure>
						<figure className="k-clip k-clip-after">
							<Doodle kind="arrow" className="f-arrow" />
							<div className="k-clipbox">
								<AfterVideo />
							</div>
							<figcaption className="k-mono">After · cut with Komoray</figcaption>
						</figure>
					</div>
				</section>
			</div>

			<section className="f-manifesto" aria-label="What Komoray does" data-scroll="lines">
				{MANIFESTO.map(([line, word], i) => {
					const at = line.indexOf(word);
					return (
						<p key={line} className="f-line f-reveal">
							<span className="k-mono">{`0${i + 1}`}</span>
							<span>
								{line.slice(0, at)}
								<em>{word}</em>
								{line.slice(at + word.length)}
							</span>
						</p>
					);
				})}
			</section>

			<div className="f-marquee" aria-hidden data-scroll="band">
				<div className="f-track">{BAND}</div>
				<div className="f-track f-track-back">{BAND}</div>
			</div>

			{/* The real AI studio (Dark, brand teal, 5 Dec) as a panel to turn by hand (coach 5 Dec). */}
			<section className="f-studio3d" aria-label="The AI studio">
				<RayGlide />
				<div className="k-wrap f-s3head">
					<h2 className="k-h2 f-reveal">
						The AI studio,
						<br />
						<span className="k-lime">in your hands.</span>
					</h2>
					<p className="k-mono" data-scramble="">
						Drag it to turn it
					</p>
				</div>
				<StudioPanel3D />
			</section>

			<section className="k-sec k-light f-sec" id="script">
				<Pillar n="01" name="Script" light>
					<p className="k-mono k-eyebrow">Try it. Tap any word.</p>
					<h2 className="k-h2">
						Change the words.
						<br />
						The video follows.
					</h2>
				</Pillar>
				<div className="k-wrap">
					<ScriptDemo />
				</div>
			</section>

			{/* "Your face. Your room. Your voice." is hidden (coach 20 Nov): its pictures were AI-made. */}
			<section className="k-sec f-sec" id="words">
				<Pillar n="02" name="My words">
					<h2 className="k-h2">
						Fix it <span className="f-mark">once.<Doodle kind="circle" /></span>
					</h2>
				</Pillar>
				<div className="k-wrap k-words">
					<p className="k-lead2">Names, brands, the words only you use. Correct one, and Komoray remembers it for your next video. Your words stay yours.</p>
					<WordsDemo />
				</div>
			</section>

			<section className="k-sec f-sec f-pin" id="effects" data-scroll="pin">
				<div className="f-pinstage">
				<Pillar n="03" name="Effects">
					<p className="k-mono k-eyebrow">New in the studio</p>
					<h2 className="k-h2">
						Step out of
						<br />
						the <span className="k-lime">rectangle.</span>
					</h2>
				</Pillar>
				<div className="k-wrap">
					<div className="k-grid f-pintrack">
						<FrameCard />
						<CutoutCard />
						<LayoutCard />
						{/* Counts as the cards above say them: FRAME_SHAPES, the three Cutout motions, the two Layout kinds. */}
						<div className="f-pinend">
							<b>7</b> shapes
							<br />
							<b>3</b> motions
							<br />
							<b>2</b> layouts
						</div>
					</div>
				</div>
				</div>
			</section>

			{/* Connect your AI, the same picture as on /ai (coach 5 Dec), right after the Layout card */}
			<div className="f-relay">
				<AiRelay />
			</div>

			<section className="k-sec f-sec" id="studio" data-scroll="studio">
				<Pillar n="04" name="Studio">
					<p className="k-mono k-eyebrow">The studio</p>
					<h2 className="k-h2">
						Made for people
						<br />
						who talk to camera.
					</h2>
				</Pillar>
				<div className="k-wrap">
					<div className="k-grid">
						<LooksCard />
						<PaceCard />
						<ShapeCard />
						<article className="k-card">
							<div className="k-vis k-zoom">
								<div className="k-frame">
									<LoopVideo name="zoom" />
								</div>
							</div>
							<h3>A second camera feel</h3>
							<p>Slow zooms or jump cuts, framed around your face.</p>
						</article>
						<article className="k-card">
							<div className="k-vis">
								<div className="k-frame k-frame-full">
									<LoopVideo name="fbanner" />
								</div>
							</div>
							<h3>Banners with motion</h3>
							<p>Price, call to action or follow, in your brand.</p>
						</article>
						<article className="k-card">
							<div className="k-vis">
								<HelloWord />
							</div>
							{/* Translation is hidden (coach 18 Nov), so only what comes from the voice: LANGUAGES in lib/languages.ts. */}
							<h3>Subtitles from your own voice</h3>
							<p>Made from what you say, in 16 languages. Download them as .srt too.</p>
						</article>
						{/* Topics, Pointer and Highlight line, as Komoray made them (coach 5 Dec). */}
						{FOCUS.map(([clip, title, text]) => (
							<article key={clip} className="k-card">
								<div className="k-vis">
									<div className="k-frame k-frame-full">
										<LoopVideo name={clip} />
									</div>
								</div>
								<h3>{title}</h3>
								<p>{text}</p>
							</article>
						))}
					</div>
				</div>
			</section>

			<section className="k-sec k-light f-steps" data-scroll="steps">
				<div className="k-wrap">
					<h2 className="k-h2 f-reveal">
						From raw take
						<br />
						to your final call.
					</h2>
					<div className="k-steps">
						{STEPS.map(([number, title, text]) => (
							<div key={title} className="k-step f-reveal">
								<div className="k-mono">{number}</div>
								<h3>{title}</h3>
								<p>{text}</p>
							</div>
						))}
					</div>
				</div>
			</section>

			<section className="k-final" id="access">
				<div className="k-wrap">
					<h2 className="k-h1 f-reveal">
						Your next take
						<br />
						is <span className="k-lime">waiting.</span>
					</h2>
					<div className="k-finalform">
						{/* Open to everyone since PLANS_LIVE (coach 2 Dec): a way in, not a waiting list. */}
						<p className="k-promise">Your videos stay yours. We never sell your data, and we never use your videos to train AI models.</p>
						<Link className="k-cta" href="/upload">
							Start free
						</Link>
					</div>
				</div>
				<div className="f-word" aria-hidden data-scroll="word">
					<Letters text="Komoray" className="f-wordtext" scatter />
					<Doodle kind="loop" className="f-loop" />
				</div>
				<div className="k-wrap">
					<footer className="k-foot">
						<div>
							<Link href="/pricing">Pricing</Link>
							<Link href="/faq">FAQ</Link>
							<Link href="/refund">Refund Policy</Link>
							<Link href="/privacy">Privacy</Link>
							<Link href="/terms">Terms</Link>
							<a href="mailto:info@komoray.com">info@komoray.com</a>
						</div>
						<div style={{ display: "flex", alignItems: "center" }}>Built in public from Thailand</div>
					</footer>
				</div>
			</section>
		</main>
	);
}
