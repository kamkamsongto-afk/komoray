import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Terms of Service · Komoray" };

const CONTACT = "info@komoray.com";
// Who runs Komoray, as a seller's check needs to see it: the name the seller account is in (coach, 18 Nov).
const OPERATOR = "Kampon Ulanwiriyo, Thailand";

// Paid plans (coach 18 Nov; the money promises in the decided pricing doc). Approved by the coach on staging, 18 Nov,
// with the 14-day refund as written (a lawyer may read it later: pricing doc, promise 7).
// The seller named here is Polar (coach, 27 Nov). Selling through another (lib/payments/seller.ts) means changing this
// page, the Privacy and Refund pages and the Pricing page's small print first.
export default function TermsPage() {
	return (
		<LegalPage title="Terms of Service" updated="December 4, 2026">
			<p>
				By using Komoray, you agree to these terms. They are short on purpose. Komoray is run by {OPERATOR}{" "}
				(&ldquo;we&rdquo;).
			</p>

			<h2>Your content</h2>
			<ul>
				<li>You own the videos you upload and the videos we make from them.</li>
				<li>You give us permission to store and process your videos only to provide Komoray to you.</li>
				<li>You must have the right to upload everything you upload.</li>
			</ul>

			<h2>Plans</h2>
			<ul>
				<li>
					Komoray has a Free plan and paid plans. What each plan includes and costs is on our <Link href="/pricing">Pricing page</Link>.
				</li>
				<li>Videos made on the Free plan carry a small Komoray watermark.</li>
				<li>
					Each plan comes with minutes each month. Minutes are counted from the length of the videos you upload. Making a video
					again, editing it and downloading it use no minutes. If a job fails, its minutes come back automatically.
				</li>
				<li>Unused minutes don&apos;t carry over to the next month. We never charge you more automatically when you run out.</li>
				<li>
					Plans are for your own videos, by a person using Komoray themselves. If use looks automated, shared between many people
					or resold, we may limit it, and we will tell you first. Your own AI, connected as described under Connecting your own AI,
					acts on your behalf.
				</li>
			</ul>

			{/* The refund and cancel lines are repeated on app/refund/page.tsx: change both together. */}
			<h2>Payments</h2>
			<p>
				Our order process is conducted by our online reseller Polar (Polar Software, Inc.). Polar is the Merchant of Record for
				all our orders: it takes your payment, adds the right tax, sends your receipts and handles billing questions and
				returns. Polar&apos;s <a href="https://polar.sh/legal/checkout-buyer-terms">Checkout Buyer Terms</a> also apply to your
				purchase.
			</p>
			<ul>
				<li>Prices are in US dollars. Sales tax or VAT for your country is added at checkout.</li>
				<li>
					Paid plans are billed in advance, monthly or yearly, and renew automatically, with a new charge each time, until you
					cancel. For yearly plans, you get an email 30 days before the renewal, and we send you a second one 7 days before.
				</li>
				<li>
					Paid features start once your payment is received. If a renewal payment fails, they pause until it goes through; your
					files are kept as described under Storage below.
				</li>
				<li>
					You can cancel online at any time with Manage billing on the Pricing page. No reason needed. Your plan keeps working
					until the end of the period you paid for.
				</li>
				<li>
					Refunds: if you are not happy, email us within 14 days of a payment and we will refund it in full.
				</li>
				<li>We will not raise the price of a plan you already have without telling you at least 30 days before.</li>
			</ul>

			<h2>Storage: how much you can keep, and when files are deleted</h2>
			<p>Everything in your projects counts toward your storage: the videos you upload, the smaller copies we make of them, the finished videos and the pictures and clips you import.</p>
			<ul>
				<li>
					<strong>Free plan: 5 GB.</strong> If you don&apos;t open Komoray while signed in for 30 days in a row, we delete the files in
					your storage. We email you 7 days before. Your account, your words (My words), your Logos and your Templates stay.
				</li>
				<li>
					<strong>Starter: 200 GB. Pro: 800 GB.</strong> While your plan is active, we never delete your files. You decide what to
					keep. When your storage is full, delete videos on the My projects page to upload new ones.
				</li>
				<li>
					<strong>If your plan ends</strong> (you cancel, or a payment fails and isn&apos;t fixed), we keep all your files for 90 days
					after the end of the period you paid for, even if they are more than the Free plan&apos;s 5 GB. During those 90 days you can
					open and download everything, and new uploads follow the Free plan. From 20 days before the 90 days are up, we show you a
					countdown and email you. After 90 days we delete the files. Your account, your words, your Logos and your Templates stay. If you start a
					plan again before then, everything stays.
				</li>
				<li>You can delete any video, and everything made from it, at any time on the My projects page.</li>
			</ul>

			<h2>Fair use</h2>
			<p>Please don&apos;t upload illegal content, content you don&apos;t have rights to, or anything meant to harm others, and don&apos;t try to break or overload the service. We may suspend accounts that do.</p>

			{/* Wording approved by the coach, 4 Dec 2026. The Privacy page's "AI Connection & Privacy" says what the AI is given. */}
			<h2>Connecting your own AI</h2>
			<ul>
				<li>
					You can choose to connect an AI assistant you already use (such as Claude or ChatGPT) with a key from your Komoray
					account, so it can help with your videos on your instructions.
				</li>
				<li>
					Any actions taken by your connected AI through Komoray are treated as actions taken under your account and on your behalf,
					subject to these Terms and your plan&apos;s limits. Please keep your keys private. You can turn one off any time on the AI page.
				</li>
				<li>
					Your AI assistant is a separate service that you choose and connect yourself. It runs under its own terms and privacy
					policy, and any fees for it are between you and its provider. Because Komoray doesn&apos;t provide or control it, we
					can&apos;t take responsibility for that service, including what it suggests or decides, how it handles your data, or any
					mistakes it makes.
				</li>
				<li>
					On our side, we look after what we can: Komoray checks each change your AI asks for, lets it reach only your own videos,
					and keeps a way to undo its changes. It&apos;s always a good idea to check the preview before you Make video.
				</li>
				<li>
					The same goes for any AI or automated tool you connect, including ones that work on their own: you choose it, so it&apos;s
					yours to look after. If a key harms Komoray or other people, or goes against these Terms, we may slow it down or turn it
					off.
				</li>
			</ul>

			<h2>No guarantees</h2>
			<p>
				We work hard to make Komoray good, but it is provided &quot;as is&quot;. Automatic cuts and subtitles can contain
				mistakes, so please check your video before you publish it. Speech-to-text may miss or misread words, in any language.
				You can correct the script and type in missing words before you make your video. Always keep your own copy of your
				original videos. As far as the law allows, we are not liable for lost content or indirect losses.
			</p>

			<h2>Privacy</h2>
			<p>
				How we handle your data is explained in our <Link href="/privacy">Privacy Policy</Link>.
			</p>

			<h2>Changes</h2>
			<p>We may update these terms. If we make important changes, we will tell you before they apply.</p>

			<h2>Contact</h2>
			<p>
				Questions? Email <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
			</p>
		</LegalPage>
	);
}
