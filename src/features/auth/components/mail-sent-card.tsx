import { IconArrowLeft, IconMailCheck } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AuthCard } from "@/features/auth/components/auth-card";

interface MailSentCardProps {
	children: ReactNode;
	onRetry: () => void;
}

export function MailSentCard({ children, onRetry }: MailSentCardProps) {
	return (
		<AuthCard centered>
			<div className="w-full max-w-sm space-y-4 text-center">
				<div className="bg-primary/10 mx-auto flex size-14 items-center justify-center rounded-full">
					<IconMailCheck className="text-primary-ink size-7" />
				</div>
				<div>
					<h1 className="text-xl font-semibold tracking-tight">
						Check your email
					</h1>
					<p className="text-muted-foreground mt-1 text-sm">{children}</p>
				</div>
				<p className="text-muted-foreground text-sm">
					Didn't receive the email? Check your spam folder or{" "}
					<button
						className="text-primary-ink hover:underline"
						onClick={onRetry}
						type="button"
					>
						try again
					</button>
				</p>
				<Link
					className="text-muted-foreground hover:text-foreground inline-flex items-center gap-2 text-sm"
					to="/login"
				>
					<IconArrowLeft className="size-4" />
					Back to login
				</Link>
			</div>
		</AuthCard>
	);
}
