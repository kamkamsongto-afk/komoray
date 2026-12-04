import { studioPage } from "@/lib/page-meta";

export const metadata = studioPage("My Logo");

export default function BrandLayout({ children }: { children: React.ReactNode }) {
	return children;
}
