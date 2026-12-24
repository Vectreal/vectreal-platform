import {
	Avatar,
	AvatarFallback,
	AvatarImage
} from '@shared/components/ui/avatar'
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger
} from '@shared/components/ui/dropdown-menu'
import {
	SidebarContent,
	SidebarFooter,
	SidebarGroup,
	SidebarGroupContent,
	SidebarGroupLabel,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarRail,
	useSidebar
} from '@shared/components/ui/sidebar'
import {
	ArrowRight,
	Bot,
	Building,
	ChevronsUpDown,
	CreditCard,
	HelpCircle,
	KeyRound,
	List,
	LogOut,
	Settings,
	Folder,
	FolderOpen,
	Gauge,
	ImageUp,
	LayoutDashboard,
	ArrowUpCircleIcon
} from 'lucide-react'
import { Link, useFetcher } from 'react-router'

import { DASHBOARD_ROUTES } from '../../constants/dashboard'
import { PLAN_DISPLAY_NAMES } from '../../constants/product-copy'
import { useIsClientMounted } from '../../hooks/use-is-client-mounted'

import type { Plan } from '../../constants/plan-config'
import type {
	DashboardActor,
	DashboardInternalPages
} from '../../lib/domain/dashboard/dashboard-types'

interface SidebarLinkItem {
	title: string
	url: string
	icon: typeof List
}

/*
	Things you tune occasionally, as opposed to the work itself.

	"Projects" used to lead this group and meant the list page, while the group
	directly above was also called Projects and listed three of them. One word,
	two meanings, adjacent - so the list page moved into that group as "All
	projects", where it reads as the rest of what is already there.

	Usage joins it rather than the account menu because of when it is needed: an
	upload refused for storage sends someone looking for it immediately, and
	hunting through a menu labelled with your own name is the wrong place to be
	sent. Billing, Organizations and Settings stay in that menu - they are
	account-level and that is where people look for account-level things.
*/
const manageLinks: SidebarLinkItem[] = [
	{
		title: 'Usage',
		url: '/dashboard/usage',
		icon: Gauge
	},
	{
		title: 'API Keys',
		url: '/dashboard/api-keys',
		icon: KeyRound
	}
]

/*
	Our own tools, not the product: shown only to someone the lab's gate lets
	in, and labelled "(internal)" so nobody mistakes it for a feature.
*/
function internalLinks(pages: DashboardInternalPages): SidebarLinkItem[] {
	return [
		...(pages.lab
			? [
					{
						title: 'Lab (internal)',
						url: DASHBOARD_ROUTES.LAB_GENERATIONS,
						icon: ImageUp
					}
				]
			: [])
	]
}

const quickLinks: SidebarLinkItem[] = [
	{
		title: 'Dashboard',
		url: '/dashboard',
		icon: LayoutDashboard
	},
	{
		title: 'Upload Model',
		url: '/publisher',
		icon: ArrowUpCircleIcon
	}
]

interface DashboardSidebarContentProps {
	actor: DashboardActor
	sidebarProjects: Array<{
		id: string
		name: string
		/** Null unless the person is in several organizations. */
		organizationName: string | null
	}>
	plan: Plan
	internalPages: DashboardInternalPages
}

const DashboardSidebarContent = ({
	actor,
	sidebarProjects,
	plan,
	internalPages
}: DashboardSidebarContentProps) => {
	const { submit } = useFetcher()
	const { toggleSidebar, openMobile } = useSidebar()
	const isClientMounted = useIsClientMounted()

	const handleSidebarClose = () => {
		if (openMobile) {
			toggleSidebar()
		}
	}

	/*
	  The `full_name ?? name ?? email` fallback used to be spelled here and again
	  in the layout's PostHog call, from the same raw metadata bag. It is resolved
	  once on the server now, so this reads a name rather than deriving one.
	*/
	const userImageSrc = actor.avatarUrl ?? ''
	const userName = actor.name
	const userInitial = userName.charAt(0).toUpperCase()
	// The plan's name as pricing says it, not its id: `business` is sold as Team.
	const accountTier = PLAN_DISPLAY_NAMES[plan]

	const handleLogout = () => {
		submit(null, {
			method: 'post',
			action: '/auth/logout'
		})
	}

	return (
		<>
			<SidebarContent>
				<SidebarGroup>
					<SidebarGroupLabel>Quick Links</SidebarGroupLabel>
					<SidebarGroupContent>
						<SidebarMenu>
							{quickLinks.map((item) => (
								<SidebarMenuItem key={item.title}>
									<SidebarMenuButton asChild>
										<Link
											viewTransition
											to={item.url ?? ''}
											onClick={handleSidebarClose}
											aria-label={`Go to ${item.title}`}
										>
											<item.icon />
											<span>{item.title}</span>
											<ArrowRight className="ml-auto h-4 w-4" />
										</Link>
									</SidebarMenuButton>
								</SidebarMenuItem>
							))}
						</SidebarMenu>
					</SidebarGroupContent>
				</SidebarGroup>

				<SidebarGroup>
					<SidebarGroupLabel>Projects</SidebarGroupLabel>
					<SidebarGroupContent>
						<SidebarMenu>
							{sidebarProjects.length > 0 ? (
								sidebarProjects.map((project) => (
									<SidebarMenuItem key={project.id}>
										<SidebarMenuButton
											asChild
											className={
												project.organizationName ? 'h-auto' : undefined
											}
										>
											<Link
												viewTransition
												to={`/dashboard/projects/${project.id}`}
												onClick={handleSidebarClose}
												aria-label={
													project.organizationName
														? `Go to project ${project.name} in ${project.organizationName}`
														: `Go to project ${project.name}`
												}
											>
												<Folder />
												<span className="grid min-w-0 leading-tight">
													<span className="truncate">{project.name}</span>
													{project.organizationName ? (
														<span className="text-muted-foreground truncate text-xs">
															{project.organizationName}
														</span>
													) : null}
												</span>
											</Link>
										</SidebarMenuButton>
									</SidebarMenuItem>
								))
							) : (
								<SidebarMenuItem aria-disabled>
									<SidebarMenuButton
										disabled
										className="pointer-events-none opacity-60"
									>
										<Folder />
										<span>No projects</span>
									</SidebarMenuButton>
								</SidebarMenuItem>
							)}

							<SidebarMenuItem>
								<SidebarMenuButton onClick={handleSidebarClose} asChild>
									<Link
										viewTransition
										to="/dashboard/projects"
										aria-label="Go to all projects"
									>
										<FolderOpen />
										<span>All projects</span>
									</Link>
								</SidebarMenuButton>
							</SidebarMenuItem>
						</SidebarMenu>
					</SidebarGroupContent>
				</SidebarGroup>

				<SidebarGroup>
					<SidebarGroupLabel>Manage</SidebarGroupLabel>
					<SidebarGroupContent>
						<SidebarMenu>
							{[...manageLinks, ...internalLinks(internalPages)].map((item) => (
								<SidebarMenuItem key={item.title}>
									<SidebarMenuButton onClick={handleSidebarClose} asChild>
										<Link
											viewTransition
											to={item.url}
											aria-label={`Go to ${item.title}`}
										>
											<item.icon />
											<span>{item.title}</span>
										</Link>
									</SidebarMenuButton>
								</SidebarMenuItem>
							))}
						</SidebarMenu>
					</SidebarGroupContent>
				</SidebarGroup>
			</SidebarContent>
			<SidebarRail />
			<SidebarFooter>
				<SidebarMenu>
					<SidebarMenuItem>
						{isClientMounted ? (
							<DropdownMenu>
								<DropdownMenuTrigger asChild>
									<SidebarMenuButton
										size="lg"
										className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
									>
										<Avatar className="h-8 w-8 rounded-lg">
											<AvatarImage src={userImageSrc} alt={userName} />
											<AvatarFallback className="rounded-lg">
												{userInitial}
											</AvatarFallback>
										</Avatar>
										<div className="grid flex-1 text-left text-sm leading-tight">
											<span className="truncate font-semibold">{userName}</span>
											<span className="text-muted-foreground truncate text-xs">
												{accountTier} Plan
											</span>
										</div>
										<ChevronsUpDown className="ml-auto size-4" />
									</SidebarMenuButton>
								</DropdownMenuTrigger>
								<DropdownMenuContent
									className="w-[--radix-dropdown-menu-trigger-width] min-w-56 rounded-lg"
									side="top"
									align="end"
									sideOffset={4}
								>
									<DropdownMenuLabel className="p-0 font-normal">
										<div className="flex items-center gap-2 px-2 py-1.5 text-left text-sm">
											<span className="text-foreground text-sm font-medium">
												More settings
											</span>
										</div>
									</DropdownMenuLabel>

									<DropdownMenuSeparator />

									<DropdownMenuItem onClick={handleSidebarClose} asChild>
										<Link
											to="/dashboard/organizations"
											viewTransition
											aria-label="Go to Organizations"
										>
											<Building />
											Organizations
										</Link>
									</DropdownMenuItem>
									<DropdownMenuItem onClick={handleSidebarClose} asChild>
										<Link
											to="/dashboard/billing"
											viewTransition
											aria-label="Go to Billing"
										>
											<CreditCard />
											Billing
										</Link>
									</DropdownMenuItem>
									<DropdownMenuItem onClick={handleSidebarClose} asChild>
										<Link
											to="/dashboard/settings"
											viewTransition
											aria-label="Go to Settings"
										>
											<Settings />
											Settings
										</Link>
									</DropdownMenuItem>
									<DropdownMenuItem onClick={handleSidebarClose} asChild>
										<Link
											to="/dashboard/connected-agents"
											viewTransition
											aria-label="Go to Connected agents"
										>
											<Bot />
											Connected agents
										</Link>
									</DropdownMenuItem>
									<DropdownMenuSeparator />
									<DropdownMenuItem onClick={handleSidebarClose} asChild>
										<Link
											to="/docs"
											viewTransition
											aria-label="Go to Documentation"
										>
											<HelpCircle />
											Documentation
										</Link>
									</DropdownMenuItem>
									<DropdownMenuSeparator />
									<DropdownMenuItem onClick={handleLogout}>
										<LogOut />
										Log Out
									</DropdownMenuItem>
								</DropdownMenuContent>
							</DropdownMenu>
						) : (
							<SidebarMenuButton
								size="lg"
								className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
								disabled
							>
								<Avatar className="h-8 w-8 rounded-lg">
									<AvatarImage src={userImageSrc} alt={userName} />
									<AvatarFallback className="rounded-lg">
										{userInitial}
									</AvatarFallback>
								</Avatar>
								<div className="grid flex-1 text-left text-sm leading-tight">
									<span className="truncate font-semibold">{userName}</span>
									<span className="text-muted-foreground truncate text-xs">
										{accountTier} Plan
									</span>
								</div>
								<ChevronsUpDown className="ml-auto size-4" />
							</SidebarMenuButton>
						)}
					</SidebarMenuItem>
				</SidebarMenu>
			</SidebarFooter>
		</>
	)
}

export default DashboardSidebarContent
