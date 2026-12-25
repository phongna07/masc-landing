"use client";

import { Button } from "@masc-landing/ui/components/button";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheetIcon, RefreshCwIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import AdminTicketHeading from "@/components/tickets/admin-ticket-heading";
import { TicketEmpty, TicketError, TicketLoading } from "@/components/tickets/ticket-ui";
import { trpc } from "@/utils/trpc";
import { AdminPagination, AdminSearch, useListControls } from "../admin-list-controls";
import { columnGroups, columnKeys, entranceRows, exportEntranceExcel, visibleColumns } from "./entrance-info-data";

const sources = ["purchased", "gifted", "sales-log"] as const;

export default function EntranceInfo({ seesTicketAdminColumns }: { seesTicketAdminColumns: boolean }) {
	const queryClient = useQueryClient();
	const t = useTranslations("EntranceInfo");
	const locale = useLocale();
	const { text, setText, search, page, setPage } = useListControls();
	const [source, setSource] = useState<(typeof sources)[number]>();
	const [isExporting, setIsExporting] = useState(false);
	const tickets = useQuery({
		...trpc.tickets.entranceInfo.queryOptions({ search, page, source }), placeholderData: keepPreviousData, staleTime: 0, refetchOnMount: "always" as const,
	});
	const rows = useMemo(() => entranceRows(tickets.data?.items ?? [], t, locale), [tickets.data, t, locale]);
	const groups = Object.entries(columnGroups).map(([group, keys]) => ({ group, keys: visibleColumns(keys, seesTicketAdminColumns) }));

	async function exportExcel() {
		setIsExporting(true);
		try {
			const all = await queryClient.fetchQuery({ ...trpc.tickets.entranceInfoExport.queryOptions(), staleTime: 0, gcTime: 0 });
			await exportEntranceExcel(entranceRows(all, t, locale), visibleColumns(columnKeys, seesTicketAdminColumns), t);
			toast.success(t("exportSuccess", { count: all.length }), { position: "bottom-right" });
		} catch {
			toast.error(t("exportError"), { position: "bottom-right" });
		} finally {
			setIsExporting(false);
		}
	}

	return <>
		<AdminTicketHeading title={t("title")} description={t("description")} />
		<div className="ticket-panel">
			<div className="ticket-toolbar">
				<AdminSearch label={t(seesTicketAdminColumns ? "searchPlaceholder" : "searchPlaceholderStaff")} value={text} onChange={setText} />
				<select className="preference-select entrance-source-filter" aria-label={t("sourceFilter")} value={source ?? ""}
					onChange={event => { setSource(sources.find(item => item === event.target.value)); setPage(0); }}>
					<option value="">{t("allSources")}</option>
					{sources.map(item => <option key={item} value={item}>{t(`sources.${item}`)}</option>)}
				</select>
			</div>
			<div className="ticket-toolbar">
				<Button type="button" variant="outline" className="ticket-button-utility" disabled={tickets.isFetching} aria-busy={tickets.isFetching} onClick={() => void tickets.refetch()}><RefreshCwIcon aria-hidden="true" />{t("refresh")}</Button>
				<Button type="button" variant="outline" className="ticket-button-utility" disabled={!tickets.data?.total || isExporting} aria-busy={isExporting} onClick={() => void exportExcel()}><FileSpreadsheetIcon aria-hidden="true" />{t(isExporting ? "exporting" : "exportExcel")}</Button>
				<p>{t("exportHelp")}</p>
			</div>
		</div>
		<TicketError error={tickets.error} />
		{tickets.isPending && <TicketLoading />}
		{tickets.data && <>
			<p role="status">{t("counts", { matching: tickets.data.matching, total: tickets.data.total })}</p>
			{tickets.data.total === 0 ? <TicketEmpty message={t("empty")} /> : rows.length === 0 ? <TicketEmpty message={t("noMatches")} /> : <><div className="ticket-scroll" aria-busy={tickets.isFetching}>
				<table className="admin-table ticket-table entrance-info-table">
					<caption className="sr-only">{t("title")}</caption>
					<thead><tr>{groups.map(({ group }) => <th scope="col" key={group}>{t(`groups.${group}`)}</th>)}</tr></thead>
					<tbody>{rows.map(row => <tr key={row.id}>{groups.map(({ group, keys }) => <td key={group}>{keys.map(key => {
						const value = row.values[key];
						if (value == null || value === "") return null;
						return <span className="entrance-info-field" key={key}><small>{t(`columns.${key}`)}: </small>{key === "validity" ? <strong className={`admin-badge ${value === t("validities.valid") ? "is-success" : "is-danger"}`}>{value}</strong> : value}</span>;
					})}</td>)}</tr>)}</tbody>
				</table>
			</div>
			<AdminPagination page={page} pageSize={tickets.data.pageSize} total={tickets.data.matching} onChange={setPage} /></>}
		</>}
	</>;
}
