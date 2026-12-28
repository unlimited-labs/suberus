import type { ReactNode } from "react";
import { EmailVerificationBanner } from "@/shared/components/email-verification-banner";
import { MobileSidebar, Sidebar, type SidebarProps } from "./sidebar";

interface AppLayoutProps extends SidebarProps {
	children: ReactNode;
	footerText: string;
}

export function AppLayout({
	children,
	footerText,
	...sidebar
}: AppLayoutProps) {
	return (
		<div className="bg-sidebar flex h-screen">
			<Sidebar {...sidebar} />
			<div className="flex flex-1 flex-col overflow-hidden">
				<div className="flex h-14 items-center px-3 md:hidden">
					<MobileSidebar {...sidebar} />
				</div>
				<main className="bg-background flex flex-1 flex-col overflow-auto shadow-lg md:m-2 md:rounded-2xl">
					<EmailVerificationBanner />
					<div className="flex min-h-0 flex-1 flex-col overflow-auto">
						{children}
					</div>
					{footerText && (
						<footer className="text-muted-foreground border-t px-4 py-3 text-center text-xs">
							{footerText}
						</footer>
					)}
				</main>
			</div>
		</div>
	);
}
