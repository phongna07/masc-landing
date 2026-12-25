import LanguageSwitcher from "@/components/language-switcher";
import SiteBrand from "@/components/site-brand";
import UserMenu from "@/components/user-menu";

/** The header of the dashboard, ticket and admin pages. */
export default function AppNavbar({ className, homeLabel, menuButton, children }: {
	className?: string;
	homeLabel: string;
	/** Shown last, after the account menu. */
	menuButton?: React.ReactNode;
	/** Links shown before the language and account menus. */
	children?: React.ReactNode;
}) {
	return <header className={className ? `dashboard-navbar ${className}` : "dashboard-navbar"}>
		<SiteBrand label={homeLabel} />
		<div className="dashboard-nav-actions">{children}<LanguageSwitcher /><UserMenu />{menuButton}</div>
	</header>;
}
