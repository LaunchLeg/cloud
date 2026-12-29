import { BackupList, type BackupSource } from "../components/backups.tsx";
import { PageTitle, Usage } from "../components/ui.tsx";
import { api, read } from "../lib/api.ts";
import { useMe } from "../lib/session.tsx";

const mine: BackupSource = {
	load: () => read(api.backups.$get()),
	fileUrl: (id) => `/api/panel/backups/${id}/content`,
	lock: (id, locked) =>
		read(api.backups[":id"].$patch({ param: { id }, json: { locked } })),
	remove: (id) => read(api.backups[":id"].$delete({ param: { id } })),
	removeGame: (app) => read(api.backups.$delete({ query: { app } })),
};

export const SavesPage = () => {
	const { me, refresh } = useMe();
	return (
		<>
			<PageTitle>Saves</PageTitle>
			{/* The sidebar shows it on wide screens */}
			<div className="lg:hidden">
				<Usage used={me.storage.usedBytes} total={me.storage.quotaBytes} />
			</div>
			<BackupList
				source={mine}
				empty="A connected launcher uploads a game's saves after you play it."
				onChanged={refresh}
			/>
		</>
	);
};
