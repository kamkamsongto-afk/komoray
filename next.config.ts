import type { NextConfig } from "next";

// One stamp per build, so an open page can tell a release happened (lib/new-version.ts). Kept in process.env: Next may
// read this file again in its workers, which must get the same stamp.
process.env.KOMORAY_BUILD ||= Date.now().toString(36);

const nextConfig: NextConfig = {
	env: { KOMORAY_BUILD: process.env.NODE_ENV === "development" ? "dev" : process.env.KOMORAY_BUILD },
	// No other site can show ours in a frame (to trick clicks) or see /edit?key=… in where its visitors came from.
	async headers() {
		return [
			{
				source: "/:path*",
				headers: [
					{ key: "X-Frame-Options", value: "DENY" },
					{ key: "X-Content-Type-Options", value: "nosniff" },
					{ key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
					// The test site stays out of Google.
					...(process.env.NEXT_PUBLIC_KOMORAY_STAGE === "staging" ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] : []),
				],
			},
		];
	},
};

export default nextConfig;

// Enable calling `getCloudflareContext()` in `next dev`.
// See https://opennext.js.org/cloudflare/bindings#local-access-to-bindings.
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
initOpenNextCloudflareForDev();
