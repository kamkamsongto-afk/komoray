// Our reminder before a yearly plan renews (coach 30 Nov; Terms "Payments"): Polar emails 30 days before, we send a
// second one 7 days before. Called once a day by api/cron/storage. Who and when comes from Polar each time; we keep
// only a mark that one renewal's reminder went (access/billing/renewal-mail/<subscription>/<day>.json), no email.
// Sent once 7 days or less remain, so a day the daily job missed is made up the next. The mark is made before the
// email goes (two runs at once can't both send) and taken back if it didn't go, to be tried again.
import { PLANS, type PaidPlan } from "@/lib/billing";
import { sendMail } from "@/lib/mail";
import { type PolarEnv, polarSetup, polarYearlyRenewals } from "@/lib/payments/polar";
import { deleteObject, putIfAbsent } from "@/lib/r2";

export const REMIND_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

// Counts only: the report is kept in the logs, so it names nobody.
export type RenewalReport = { due: number; sent: number; already: number; failed: number; wouldSend: number } | "Polar not set up" | "Polar couldn't be asked";

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

// site: our own address, for the link. cents: the plan's price before tax in US cents, or null (then not said).
export function renewalMail(plan: PaidPlan, renews: string, cents: number | null, site: string) {
	const day = new Date(renews).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
	const name = PLANS[plan].name;
	const price = cents === null ? "the price of your plan" : `$${(cents / 100).toFixed(2)}`;
	const link = `${site}/pricing`;
	const subject = `Your Komoray ${name} plan renews on ${day}`;
	const charge = `Your Komoray ${name} yearly plan renews on ${day} (UTC). Polar, our reseller, will then charge ${price}, plus any sales tax or VAT, for another year.`;
	const keep = "There is nothing to do if you want to keep your plan.";
	const cancel = "To cancel, do it before that day: sign in on the Pricing page and choose Manage billing. Your plan keeps working until the end of the period you paid for.";
	const text = ["Hi,", "", charge, "", keep, cancel, link, "", "Questions? Just reply to this email.", "", "The Komoray team"].join("\n");
	const html = `<div style="font-family:sans-serif;font-size:16px;line-height:1.5;color:#111">
<p>Hi,</p>
<p>${escape(charge)}</p>
<p>${escape(keep)}<br>${escape(cancel)}</p>
<p><a href="${link}">${link}</a></p>
<p>Questions? Just reply to this email.</p>
<p>The Komoray team</p>
</div>`;
	return { subject, text, html };
}

// send false: only counts who would get one (a run by hand that didn't ask to act).
export async function renewalReminders(env: PolarEnv, site: string, send: boolean, now = Date.now()): Promise<RenewalReport> {
	const setup = polarSetup(env); // whichever seller new buyers get: plans already sold through Polar still renew there
	if (!setup) return "Polar not set up";
	const renewals = await polarYearlyRenewals(setup, now, REMIND_DAYS * DAY);
	if (!renewals) return "Polar couldn't be asked";
	const report = { due: renewals.length, sent: 0, already: 0, failed: 0, wouldSend: 0 };
	for (const one of renewals) {
		if (!send) {
			report.wouldSend++;
			continue;
		}
		try {
			const mark = `access/billing/renewal-mail/${one.subscriptionId}/${one.renews.slice(0, 10)}.json`;
			if (!(await putIfAbsent(mark, JSON.stringify({ at: new Date(now).toISOString() }), "application/json"))) {
				report.already++;
				continue;
			}
			const mail = renewalMail(one.plan, one.renews, one.cents, site);
			const result = await sendMail(one.email, mail.subject, mail.text, mail.html).catch(() => "failed" as const);
			if (result === "sent") report.sent++;
			else {
				report.failed++;
				await deleteObject(mark);
			}
		} catch (error) {
			console.error("renewal reminder: left one for the next run:", error);
			report.failed++;
		}
	}
	return report;
}
