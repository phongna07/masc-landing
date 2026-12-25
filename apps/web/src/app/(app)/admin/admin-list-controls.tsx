"use client";

import { Button } from "@masc-landing/ui/components/button";
import { Input } from "@masc-landing/ui/components/input";
import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { useDebouncedValue } from "@/hooks/use-debounced-value";

/** Search text and page number for a server-side list. Searching always starts again at the first page. */
export function useListControls() {
	const [text, setText] = useState("");
	const [page, setPage] = useState(0);
	const search = useDebouncedValue(text.trim());
	return { text, search, page, setPage, setText: (value: string) => { setText(value); setPage(0); } };
}

export function AdminSearch({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
	return <Input className="admin-list-search" type="search" maxLength={100} value={value} placeholder={label} aria-label={label}
		onChange={(event) => onChange(event.target.value)} />;
}

export function AdminPagination({ page, pageSize, total, onChange }: {
	page: number; pageSize: number; total: number; onChange: (page: number) => void;
}) {
	const t = useTranslations("Admin.pagination");
	const pages = Math.max(1, Math.ceil(total / pageSize));
	return <nav className="admin-activity-pagination" aria-label={t("label")}>
		<Button type="button" variant="outline" disabled={page === 0} onClick={() => onChange(page - 1)}><ArrowLeftIcon aria-hidden="true" />{t("previous")}</Button>
		<span aria-live="polite">{t("page", { page: page + 1, pages, total })}</span>
		<Button type="button" variant="outline" disabled={page + 1 >= pages} onClick={() => onChange(page + 1)}>{t("next")}<ArrowRightIcon aria-hidden="true" /></Button>
	</nav>;
}
