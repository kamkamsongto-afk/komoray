import { ChevronDown, ChevronRight, CirclePlus } from "lucide-react";
import { type CSSProperties, type ReactNode, useState } from "react";

// A group of settings in a tool box (coach 22 Nov: the menus got long): a tinted card with a short title (the coloured dot
// before it went, coach 30 Nov).
// Three blues, from pale to deep (coach's own picks), taken in turn down the box, so where one group ends and the next
// begins is clear at a glance and nothing reads as an error (red was tried and dropped). The tints are see-through, so
// they sit on both themes. `mainButton` marks the button people press most in a group.
export type Tone = 1 | 2 | 3;

export const TONES: Record<Tone, string> = { 1: "#BFDDF0", 2: "#97D7FF", 3: "#4D8DBA" };
// The look of a button that is not the main one of its group, and of the main one.
export const PLAIN_BUTTON = "g-btn inline-flex items-center gap-1 rounded-md border border-foreground/20 px-2 py-0.5 text-xs hover:bg-foreground/5";
export const MAIN_BUTTON = "g-main inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium hover:brightness-95";
export const mainStyle = (tone: Tone): CSSProperties => ({ background: `${TONES[tone]}55`, borderColor: TONES[tone] });
// A choice that is picked (a segment, a transition): the deep blue as a ring over a light fill.
export const PICKED = "g-picked bg-[#4D8DBA]/20 font-medium ring-1 ring-inset ring-[#4D8DBA]";

export function ToolGroup({ tone, title, header, children }: { tone: Tone; title?: string; header?: ReactNode; children: ReactNode }) {
	return (
		<section className="g-card flex flex-col gap-1.5 rounded-lg border p-2" style={{ background: `${TONES[tone]}33`, borderColor: `${TONES[tone]}99` }}>
			{header ?? (
				<h3 className="text-sm leading-tight font-semibold text-foreground/90">{title}</h3>
			)}
			{children}
		</section>
	);
}

// Folder tabs over one card (coach 22 Nov): the picked tab rises out of the card's top line, outlined, the others sit in
// grey on the line, and the whole card changes with the tab, so it is plain which part is open. Solid under the tint
// (var(--background)), so the picked tab hides the line below it.
// add: a + on the tab's right side (coach 2 Dec, Banners): the tab shows what there is, its + makes a new one.
export type TabAdd = { label: string; disabled?: boolean; busy?: boolean; onClick: () => void };
export function TabGroup<T extends string>({ tone, tabs, value, onChange, children }: { tone: Tone; tabs: { id: T; label: string; icon: ReactNode; add?: TabAdd }[]; value: T; onChange: (id: T) => void; children: ReactNode }) {
	const line = TONES[tone];
	const solid: CSSProperties = { backgroundImage: `linear-gradient(${line}33, ${line}33)`, backgroundColor: "var(--background)" };
	const at = tabs.findIndex((t) => t.id === value);
	return (
		<div className="flex flex-col">
			<div role="tablist" className="g-tabs flex items-end">
				{tabs.map((t) => {
					const on = t.id === value;
					return (
						<div key={t.id} className="relative flex flex-1">
							<button
								role="tab"
								aria-selected={on}
								onClick={() => onChange(t.id)}
								className={`g-tab relative flex flex-1 items-center justify-center gap-1.5 rounded-t-lg border border-b-0 px-3 py-1.5 text-[15px] leading-tight font-semibold ${t.add ? "pr-8" : ""} ${on ? "-mb-px" : "border-transparent text-foreground/55 hover:text-foreground/80"}`}
								style={on ? { ...solid, borderColor: line, color: line } : undefined}
							>
								{t.icon}
								{t.label}
							</button>
							{t.add && (
								<button
									type="button"
									onClick={t.add.onClick}
									disabled={t.add.disabled}
									aria-label={t.add.label}
									title={t.add.label}
									className={`g-tab-add absolute top-1/2 right-1.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-foreground hover:bg-foreground/10 disabled:opacity-30 ${t.add.busy ? "animate-pulse" : ""}`}
								>
									<CirclePlus className="h-[18px] w-[18px]" strokeWidth={1.6} aria-hidden />
								</button>
							)}
						</div>
					);
				})}
			</div>
			<section
				role="tabpanel"
				className="g-tabpanel flex flex-col gap-1.5 rounded-lg border p-2"
				style={{ ...solid, borderColor: line, borderTopLeftRadius: at === 0 ? 0 : undefined, borderTopRightRadius: at === tabs.length - 1 ? 0 : undefined }}
			>
				{children}
			</section>
		</div>
	);
}

// Fine-tune (coach 3 Dec: the boxes had grown so full that people gave up): every tool box shows what most people change
// (what it is, its look, how it comes in, when) and folds the rest under this, shut at first. Open in one box, it opens in
// the next one too while the page is open: someone who likes fine-tuning isn't made to open it each time.
let fineOpen = false;
export function FineTune({ note, children }: { note: string; children: ReactNode }) {
	const [open, setOpen] = useState(fineOpen);
	return (
		<section className="g-card flex flex-col gap-2 rounded-lg border border-dashed border-foreground/30 p-2">
			<button
				type="button"
				aria-expanded={open}
				onClick={() => {
					fineOpen = !open;
					setOpen(!open);
				}}
				className="flex items-center gap-1.5 text-left text-sm font-semibold text-foreground/80"
			>
				{open ? <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />}
				<span className="shrink-0">Fine-tune</span>
				{!open && <span className="min-w-0 truncate text-xs font-normal text-foreground/55">{note}</span>}
			</button>
			{open && <div className="flex flex-col gap-2">{children}</div>}
		</section>
	);
}
// One part of Fine-tune: a small heading over its settings.
export function FinePart({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="flex flex-col gap-1.5 border-t border-foreground/10 pt-1.5 first:border-t-0 first:pt-0">
			<h4 className="text-xs font-semibold text-foreground/70">{title}</h4>
			{children}
		</div>
	);
}
